import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  ORDER_PLACED_ADMIN_TEMPLATE,
  ORDER_PLACED_CUSTOMER_TEMPLATE,
} from "../modules/resend-notification/templates"
import {
  ORDER_EMAIL_FIELDS,
  buildOrderEmailData,
  parseRecipients,
} from "../lib/order-email"

/**
 * Sends the order confirmation to the customer and a "new sale" notice to the
 * store owner(s) listed in ORDER_NOTIFICATION_EMAIL.
 *
 * Each email is sent independently: a failure on one (bad address, Resend
 * outage) is logged and never prevents the other from going out. Nothing here
 * throws, because the order already exists — retrying the event would only
 * duplicate the email that did succeed.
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
    logger.warn(`[order-placed] order ${data.id} not found; no emails sent`)
    return
  }

  const emailData = buildOrderEmailData(order)
  const sends: Array<{ to: string; template: string; data: Record<string, unknown> }> = []

  if (emailData.email) {
    sends.push({ to: emailData.email, template: ORDER_PLACED_CUSTOMER_TEMPLATE, data: emailData })
  } else {
    logger.warn(`[order-placed] order ${data.id} has no email; customer confirmation skipped`)
  }

  for (const to of parseRecipients(process.env.ORDER_NOTIFICATION_EMAIL)) {
    sends.push({
      to,
      template: ORDER_PLACED_ADMIN_TEMPLATE,
      // Replying to the owner notice goes straight to the customer.
      data: { ...emailData, reply_to: emailData.email || undefined },
    })
  }

  for (const send of sends) {
    try {
      await notificationService.createNotifications({
        to: send.to,
        channel: "email",
        template: send.template,
        data: send.data,
      })
    } catch (error) {
      logger.error(
        `[order-placed] failed to send "${send.template}" for order ${data.id}: ${(error as Error).message}`
      )
    }
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
