import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { ORDER_PLACED_CUSTOMER_TEMPLATE } from "../modules/resend-notification/templates"
import { ORDER_EMAIL_FIELDS, buildOrderEmailData } from "../lib/order-email"

/**
 * Sends the order confirmation to the customer.
 *
 * The store owner's notice is sent by order-placed-skydropx-label.ts instead,
 * once the Skydropx label was bought (or failed), so it arrives with the label.
 *
 * Nothing here throws: the order already exists, and retrying the event would
 * only duplicate the email.
 */
export default async function orderPlacedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const notificationService = container.resolve(Modules.NOTIFICATION)

  const {
    data: [order],
  } = await query.graph({
    entity: "order",
    fields: ORDER_EMAIL_FIELDS,
    filters: { id: data.id },
  })

  if (!order) {
    logger.warn(`[order-placed] order ${data.id} not found; no confirmation sent`)
    return
  }

  const emailData = buildOrderEmailData(order)
  if (!emailData.email) {
    logger.warn(`[order-placed] order ${data.id} has no email; customer confirmation skipped`)
    return
  }

  try {
    await notificationService.createNotifications({
      to: emailData.email,
      channel: "email",
      template: ORDER_PLACED_CUSTOMER_TEMPLATE,
      data: emailData,
    })
  } catch (error) {
    logger.error(
      `[order-placed] failed to send "${ORDER_PLACED_CUSTOMER_TEMPLATE}" for order ${data.id}: ${(error as Error).message}`
    )
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
