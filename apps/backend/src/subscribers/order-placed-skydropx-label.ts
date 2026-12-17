import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createOrderFulfillmentWorkflow } from "@medusajs/medusa/core-flows"
import {
  AUTO_LABEL_FIELDS,
  planAutoLabel,
  type AutoLabelSkipReason,
} from "../lib/auto-label"

/**
 * Buys the Skydropx label as soon as a paid order is placed.
 *
 * Openpay and Mercado Pago capture when the charge is created, so a paid
 * order is already captured at `order.placed` (see the feature document
 * odd/tasks/skydropx-shipping-categories.md, L5). Creating the order
 * fulfillment runs the Skydropx provider's `createFulfillment`, which buys the
 * label in the category the customer paid for.
 *
 * Never throws: the order already exists, and a retried event would only risk
 * a second label. A failure is logged; the label can then be bought from the
 * admin by creating the fulfillment by hand.
 */

export type CreateFulfillmentRunner = (
  container: MedusaContainer,
  input: { order_id: string; items: { id: string; quantity: number }[] }
) => Promise<any>

export type BuyLabelResult =
  | { status: "created"; fulfillment: any }
  | { status: "skipped"; reason: AutoLabelSkipReason | "not-found" }
  | { status: "failed"; error: string }

const runCreateOrderFulfillment: CreateFulfillmentRunner = async (container, input) => {
  const { result } = await createOrderFulfillmentWorkflow(container).run({ input })
  return result
}

/** Skip reasons that mean "a paid Skydropx order did not get its label". */
const WARN_REASONS: ReadonlySet<AutoLabelSkipReason> = new Set(["not-paid", "no-items"])

export async function buyLabelForPlacedOrder(
  container: MedusaContainer,
  orderId: string,
  createFulfillment: CreateFulfillmentRunner = runCreateOrderFulfillment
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
    })
    logger.info(
      `[skydropx-auto-label] bought a ${plan.category} label for order #${order.display_id}`
    )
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

export default async function orderPlacedSkydropxLabelHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  await buyLabelForPlacedOrder(container, data.id)
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
