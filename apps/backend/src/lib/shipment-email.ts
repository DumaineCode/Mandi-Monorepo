import {
  SHIPMENT_LABEL_ADMIN_TEMPLATE,
  SHIPMENT_SENT_CUSTOMER_TEMPLATE,
  type ShipmentLabelEmailData,
  type ShipmentSentEmailData,
} from "../modules/resend-notification/templates"

/**
 * Fields the order.fulfillment_created subscriber reads through Query to email
 * the Skydropx label to the store owner and the tracking number to the customer.
 */
export const SHIPMENT_EMAIL_FIELDS = [
  "id",
  "display_id",
  "email",
  "shipping_address.first_name",
  "fulfillments.id",
  "fulfillments.data",
  "fulfillments.labels.tracking_number",
  "fulfillments.labels.label_url",
]

export type ShipmentEmailSend = {
  to: string
  template: string
  data: ShipmentLabelEmailData | ShipmentSentEmailData
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value : null

/**
 * The emails for one newly created fulfillment. Only Skydropx shipments (their
 * data carries `shipment_id`) produce any; store pickup produces none.
 *
 * The owner always gets the label email (or a "pending" notice while Skydropx
 * is still generating the PDF). The customer gets the tracking number only
 * once the label exists, so a shipment that later fails was never announced.
 */
export function buildShipmentEmails(
  order: any,
  fulfillmentId: string,
  ownerRecipients: string[],
  options: { notifyCustomer: boolean }
): ShipmentEmailSend[] {
  const fulfillment = (order?.fulfillments ?? []).find((f: any) => f?.id === fulfillmentId)
  const data = fulfillment?.data ?? {}
  if (!fulfillment || !text(data.shipment_id)) {
    return []
  }

  const label = (fulfillment.labels ?? [])[0] ?? {}
  const trackingNumber = text(data.tracking_number) ?? text(label.tracking_number)
  const labelUrl = data.label_pending === true ? null : text(data.label_url) ?? text(label.label_url)
  const carrier = text(data.carrier)

  const sends: ShipmentEmailSend[] = ownerRecipients.map((to) => ({
    to,
    template: SHIPMENT_LABEL_ADMIN_TEMPLATE,
    data: {
      display_id: order.display_id,
      email: order.email,
      tracking_number: trackingNumber,
      label_url: labelUrl,
      carrier,
    },
  }))

  const customerEmail = text(order?.email)
  if (options.notifyCustomer && customerEmail && labelUrl && trackingNumber) {
    sends.push({
      to: customerEmail,
      template: SHIPMENT_SENT_CUSTOMER_TEMPLATE,
      data: {
        display_id: order.display_id,
        first_name: text(order?.shipping_address?.first_name),
        tracking_number: trackingNumber,
        carrier,
      },
    })
  }
  return sends
}
