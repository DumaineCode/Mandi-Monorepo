import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createOrderFulfillmentWorkflow,
  createOrderShipmentWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  AUTO_LABEL_FIELDS,
  planAutoLabel,
  type AutoLabelSkipReason,
} from "../lib/auto-label"
import { ORDER_EMAIL_FIELDS, buildOrderEmailData, parseRecipients } from "../lib/order-email"
import { AUTO_LABEL_METADATA_KEY, labelOf } from "../lib/shipment-email"
import {
  ORDER_PLACED_ADMIN_TEMPLATE,
  type OrderLabelOutcome,
} from "../modules/resend-notification/templates"

/**
 * Buys the Skydropx label as soon as a paid order is placed, then sends the
 * store owner one email with the order and the label (or with the reason it
 * could not be bought, so it is bought by hand).
 *
 * Openpay and Mercado Pago capture when the charge is created, so a paid
 * order is already captured at `order.placed` (see the feature document
 * odd/tasks/skydropx-shipping-categories.md, L5). Creating the order
 * fulfillment runs the Skydropx provider's `createFulfillment`, which buys the
 * label in the category the customer paid for.
 *
 * Once the label is bought the fulfillment is also marked as shipped: the
 * customer is emailed the tracking number at that moment, so the order should
 * read "En camino" in their account rather than stay "Preparado" until the
 * admin marks it by hand.
 *
 * Never throws: the order already exists, and a retried event would only risk
 * a second label. A failure is logged and emailed; the label can then be
 * bought from the admin by creating the fulfillment by hand.
 */

export type CreateFulfillmentRunner = (
  container: MedusaContainer,
  input: {
    order_id: string
    items: { id: string; quantity: number }[]
    metadata?: Record<string, unknown>
  }
) => Promise<any>

export type CreateShipmentRunner = (
  container: MedusaContainer,
  input: {
    order_id: string
    fulfillment_id: string
    items: { id: string; quantity: number }[]
    no_notification?: boolean
  }
) => Promise<unknown>

export type BuyLabelResult =
  | { status: "created"; fulfillment: any }
  | { status: "skipped"; reason: AutoLabelSkipReason | "not-found" }
  | { status: "failed"; error: string }

const runCreateOrderFulfillment: CreateFulfillmentRunner = async (container, input) => {
  const { result } = await createOrderFulfillmentWorkflow(container).run({ input })
  return result
}

const runCreateOrderShipment: CreateShipmentRunner = async (container, input) => {
  await createOrderShipmentWorkflow(container).run({ input })
}

/** Skip reasons that mean "a paid Skydropx order did not get its label". */
const WARN_REASONS: ReadonlySet<AutoLabelSkipReason> = new Set(["not-paid", "no-items"])

const SKIP_REASON_TEXT: Record<AutoLabelSkipReason, string> = {
  "already-fulfilled": "",
  "not-skydropx": "",
  "not-paid": "el pago no aparece como cobrado.",
  "no-items": "ningún producto del pedido quedó para enviar.",
}

export async function buyLabelForPlacedOrder(
  container: MedusaContainer,
  orderId: string,
  createFulfillment: CreateFulfillmentRunner = runCreateOrderFulfillment,
  createShipment: CreateShipmentRunner = runCreateOrderShipment
): Promise<BuyLabelResult> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const {
    data: [order],
  } = await query.graph({
    entity: "order",
    fields: AUTO_LABEL_FIELDS,
    filters: { id: orderId },
  })
  if (!order) {
    logger.warn(`[skydropx-auto-label] order ${orderId} not found; no label bought`)
    return { status: "skipped", reason: "not-found" }
  }

  const plan = planAutoLabel(order)
  if (plan.action === "skip") {
    if (WARN_REASONS.has(plan.reason)) {
      const itemsSeen =
        plan.reason === "no-items"
          ? ` Items: ${
              (order.items ?? [])
                .map(
                  (item: any) =>
                    `${item?.id} requires_shipping=${item?.requires_shipping} quantity=${Number(item?.quantity)}`
                )
                .join("; ") || "none"
            }.`
          : ""
      logger.warn(
        `[skydropx-auto-label] order #${order.display_id} uses Skydropx but no label ` +
          `was bought (${plan.reason}).${itemsSeen} Create the fulfillment from the admin.`
      )
    }
    return { status: "skipped", reason: plan.reason }
  }

  try {
    const fulfillment = await createFulfillment(container, {
      order_id: order.id,
      items: plan.items,
      metadata: { [AUTO_LABEL_METADATA_KEY]: true },
    })
    logger.info(
      `[skydropx-auto-label] bought a ${plan.category} label for order #${order.display_id}`
    )
    await markShipped(container, order, fulfillment, plan.items, createShipment)
    return { status: "created", fulfillment }
  } catch (error) {
    const message = (error as Error)?.message ?? String(error)
    logger.error(
      `[skydropx-auto-label] label purchase failed for order #${order.display_id}: ${message}. ` +
        "Create the fulfillment from the admin to retry."
    )
    return { status: "failed", error: message }
  }
}

/**
 * Never throws: the label is already bought, so a failure here only leaves the
 * order "Preparado" until the admin marks it as shipped by hand.
 */
async function markShipped(
  container: MedusaContainer,
  order: any,
  fulfillment: any,
  items: { id: string; quantity: number }[],
  createShipment: CreateShipmentRunner
): Promise<void> {
  if (!fulfillment?.id) {
    return
  }
  try {
    // The tracking email already went out from the fulfillment.created
    // subscriber; Medusa must not send a second one.
    await createShipment(container, {
      order_id: order.id,
      fulfillment_id: fulfillment.id,
      items,
      no_notification: true,
    })
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `[skydropx-auto-label] label bought for order #${order.display_id} but marking it shipped failed: ` +
          `${(error as Error)?.message ?? String(error)}. Mark it as shipped from the admin.`
      )
  }
}

/** What the owner email says about the label, given the purchase result. */
export function labelOutcome(result: BuyLabelResult, order: any): OrderLabelOutcome {
  if (result.status === "failed") {
    return { status: "failed", reason: result.error }
  }
  if (result.status === "skipped") {
    if (result.reason === "not-paid" || result.reason === "no-items") {
      return { status: "failed", reason: SKIP_REASON_TEXT[result.reason] }
    }
    if (result.reason === "already-fulfilled") {
      return { status: "none", note: "El pedido ya tenía un envío; la guía llega en otro correo." }
    }
    return { status: "none" }
  }

  const fulfillment =
    (order?.fulfillments ?? []).find((f: any) => f?.id === result.fulfillment?.id) ??
    result.fulfillment
  const label = labelOf(fulfillment)
  return label.label_url
    ? {
        status: "ready",
        label_url: label.label_url,
        tracking_number: label.tracking_number,
        carrier: label.carrier,
      }
    : { status: "pending", tracking_number: label.tracking_number, carrier: label.carrier }
}

export async function notifyOwnerOfPlacedOrder(
  container: MedusaContainer,
  orderId: string,
  result: BuyLabelResult
): Promise<void> {
  const recipients = parseRecipients(process.env.ORDER_NOTIFICATION_EMAIL)
  if (!recipients.length || (result.status === "skipped" && result.reason === "not-found")) {
    return
  }

  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const notificationService = container.resolve(Modules.NOTIFICATION)

  const {
    data: [order],
  } = await query.graph({
    entity: "order",
    fields: [
      ...ORDER_EMAIL_FIELDS,
      "fulfillments.id",
      "fulfillments.data",
      "fulfillments.labels.tracking_number",
      "fulfillments.labels.label_url",
    ],
    filters: { id: orderId },
  })
  if (!order) {
    logger.warn(`[order-placed] order ${orderId} not found; owner notice not sent`)
    return
  }

  const emailData = buildOrderEmailData(order)
  const data = {
    ...emailData,
    label: labelOutcome(result, order),
    // Replying to the owner notice goes straight to the customer.
    reply_to: emailData.email || undefined,
  }

  for (const to of recipients) {
    try {
      await notificationService.createNotifications({
        to,
        channel: "email",
        template: ORDER_PLACED_ADMIN_TEMPLATE,
        data,
      })
    } catch (error) {
      logger.error(
        `[order-placed] failed to send "${ORDER_PLACED_ADMIN_TEMPLATE}" for order #${order.display_id}: ${(error as Error).message}`
      )
    }
  }
}

export default async function orderPlacedSkydropxLabelHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const result = await buyLabelForPlacedOrder(container, data.id)
  try {
    await notifyOwnerOfPlacedOrder(container, data.id, result)
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`[order-placed] owner notice for order ${data.id} failed: ${(error as Error).message}`)
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
