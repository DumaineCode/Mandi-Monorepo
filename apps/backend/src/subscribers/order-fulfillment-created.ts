import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { parseRecipients } from "../lib/order-email"
import { buildShipmentEmails, SHIPMENT_EMAIL_FIELDS } from "../lib/shipment-email"

type FulfillmentCreatedEvent = {
  order_id: string
  fulfillment_id: string
  no_notification?: boolean
}

/**
 * Emails a new Skydropx label: the PDF link to the store owner(s) listed in
 * ORDER_NOTIFICATION_EMAIL, and the tracking number to the customer once the
 * label exists. Runs for automatic and manual (admin) fulfillments alike.
 *
 * Each email is sent independently and nothing here throws: the label is
 * already bought, and a retried event would only duplicate the emails that
 * did go out.
 */
export async function sendShipmentEmails(
  container: MedusaContainer,
  event: FulfillmentCreatedEvent
): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const notificationService = container.resolve(Modules.NOTIFICATION)

  const {
    data: [order],
  } = await query.graph({
    entity: "order",
    fields: SHIPMENT_EMAIL_FIELDS,
    filters: { id: event.order_id },
  })
  if (!order) {
    logger.warn(`[shipment-email] order ${event.order_id} not found; no emails sent`)
    return
  }

  const sends = buildShipmentEmails(
    order,
    event.fulfillment_id,
    parseRecipients(process.env.ORDER_NOTIFICATION_EMAIL),
    { notifyCustomer: event.no_notification !== true }
  )

  for (const send of sends) {
    try {
      await notificationService.createNotifications({
        to: send.to,
        channel: "email",
        template: send.template,
        data: send.data as Record<string, unknown>,
      })
    } catch (error) {
      logger.error(
        `[shipment-email] failed to send "${send.template}" for order #${order.display_id}: ${(error as Error).message}`
      )
    }
  }
}

export default async function orderFulfillmentCreatedHandler({
  event: { data },
  container,
}: SubscriberArgs<FulfillmentCreatedEvent>) {
  await sendShipmentEmails(container, data)
}

export const config: SubscriberConfig = {
  event: "order.fulfillment_created",
}
