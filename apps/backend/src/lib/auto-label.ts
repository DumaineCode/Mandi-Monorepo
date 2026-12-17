/**
 * Decides whether a placed order gets its Skydropx label bought automatically.
 *
 * Pure: the `order.placed` subscriber queries `AUTO_LABEL_FIELDS`, asks this
 * for a plan, and only then runs the fulfillment workflow. A label is bought
 * only for a paid Skydropx order with nothing fulfilled yet, so a replayed
 * event or an admin who already fulfilled the order never buys a second label.
 */
import { categoryForOption, type ShippingCategory } from "./service-category"

export const AUTO_LABEL_FIELDS = [
  "id",
  "display_id",
  // `items.*`, as Medusa's own createOrderFulfillmentWorkflow queries it: an
  // order item's quantity and its line item's columns live in two tables, and
  // the order module only merges both reliably for the wildcard.
  "items.*",
  "fulfillments.id",
  "shipping_methods.data",
  "payment_collections.payments.captured_at",
]

export type AutoLabelSkipReason =
  | "already-fulfilled"
  | "not-skydropx"
  | "not-paid"
  | "no-items"

export type AutoLabelPlan =
  | { action: "skip"; reason: AutoLabelSkipReason }
  | {
      action: "create"
      category: ShippingCategory
      items: { id: string; quantity: number }[]
    }

export function planAutoLabel(order: any): AutoLabelPlan {
  if ((order?.fulfillments ?? []).length > 0) {
    return { action: "skip", reason: "already-fulfilled" }
  }

  const category = (order?.shipping_methods ?? [])
    .map((method: any) => categoryForOption(method?.data?.id))
    .find((found: ShippingCategory | undefined) => found !== undefined)
  if (!category) {
    return { action: "skip", reason: "not-skydropx" }
  }

  const paid = (order?.payment_collections ?? []).some((collection: any) =>
    (collection?.payments ?? []).some((payment: any) => Boolean(payment?.captured_at))
  )
  if (!paid) {
    return { action: "skip", reason: "not-paid" }
  }

  // Only items that ship go on the label; a non-shipping item (a gift card,
  // say) would make the fulfillment workflow reject the whole order.
  const items = (order?.items ?? [])
    .filter((item: any) => item?.requires_shipping !== false)
    .map((item: any) => ({ id: String(item.id), quantity: Number(item.quantity) }))
    .filter((item: { quantity: number }) => item.quantity > 0)
  if (!items.length) {
    return { action: "skip", reason: "no-items" }
  }

  return { action: "create", category, items }
}
