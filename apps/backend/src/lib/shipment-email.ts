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
  "fulfillments.metadata",
  "fulfillments.labels.tracking_number",
  "fulfillments.labels.label_url",
]

/**
 * Marks a fulfillment the `order.placed` subscriber created on its own. Its
 * owner email already carries the label, so the fulfillment_created
 * subscriber does not send a second one.
 */
export const AUTO_LABEL_METADATA_KEY = "auto_label"

export type ShipmentEmailSend = {
  to: string
  template: string
  data: ShipmentLabelEmailData | ShipmentSentEmailData
}

export type FulfillmentLabel = {
  shipment_id: string | null
  tracking_number: string | null
  /** Null while Skydropx is still generating the PDF. */
  label_url: string | null
  carrier: string | null
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value : null

/** The Skydropx label a fulfillment carries, read from its data or its labels. */
export function labelOf(fulfillment: any): FulfillmentLabel {
  const data = fulfillment?.data ?? {}
  const label = (fulfillment?.labels ?? [])[0] ?? {}
  return {
    shipment_id: text(data.shipment_id),
    tracking_number: text(data.tracking_number) ?? text(label.tracking_number),
    label_url:
      data.label_pending === true ? null : text(data.label_url) ?? text(label.label_url),
    carrier: text(data.carrier),
  }
}

/**
 * The emails for one newly created fulfillment. Only Skydropx shipments (their
 * data carries `shipment_id`) produce any; store pickup produces none.
 *
 * The owner gets the label email (or a "pending" notice while Skydropx is
 * still generating the PDF), except for an automatic label: the order.placed
 * owner email already carries it. The customer gets the tracking number only
 * once the label exists, so a shipment that later fails was never announced.
 */
export function buildShipmentEmails(
  order: any,
  fulfillmentId: string,
  ownerRecipients: string[],
  options: { notifyCustomer: boolean }
): ShipmentEmailSend[] {
  const fulfillment = (order?.fulfillments ?? []).find((f: any) => f?.id === fulfillmentId)
  const label = labelOf(fulfillment)
  if (!fulfillment || !label.shipment_id) {
    return []
  }

  const automatic = fulfillment.metadata?.[AUTO_LABEL_METADATA_KEY] === true
  const sends: ShipmentEmailSend[] = automatic
    ? []
    : ownerRecipients.map((to) => ({
        to,
        template: SHIPMENT_LABEL_ADMIN_TEMPLATE,
        data: {
          display_id: order.display_id,
          email: order.email,
          tracking_number: label.tracking_number,
          label_url: label.label_url,
          carrier: label.carrier,
        },
      }))

  const customerEmail = text(order?.email)
  if (options.notifyCustomer && customerEmail && label.label_url && label.tracking_number) {
    sends.push({
      to: customerEmail,
      template: SHIPMENT_SENT_CUSTOMER_TEMPLATE,
      data: {
        display_id: order.display_id,
        first_name: text(order?.shipping_address?.first_name),
        tracking_number: label.tracking_number,
        carrier: label.carrier,
      },
    })
  }
  return sends
}
