import type { OrderEmailData, OrderEmailItem } from "../modules/resend-notification/templates"

/**
 * Fields the order emails read through Query.
 *
 * Items and shipping methods are requested with wildcards, as Medusa's own
 * store order route does: an order item's quantity and its line item's price
 * live in two tables, and the order module only merges both for the wildcard.
 * Asking for single columns (`items.quantity`, `items.unit_price`) left them
 * empty, so every computed total came out as 0. Asking for any order total
 * makes the order module compute the order totals and each item's `total`.
 */
export const ORDER_EMAIL_FIELDS = [
  "id",
  "display_id",
  "email",
  "currency_code",
  "total",
  "subtotal",
  "item_subtotal",
  "shipping_total",
  "discount_total",
  "tax_total",
  "items.*",
  "items.tax_lines.*",
  "items.adjustments.*",
  "shipping_methods.*",
  "shipping_methods.tax_lines.*",
  "shipping_methods.adjustments.*",
  "shipping_address.*",
]

/**
 * Converts a Medusa amount to a plain number. Query usually returns numbers, but
 * computed totals can surface as BigNumber-like objects exposing `numeric`.
 */
export function toAmount(value: unknown): number {
  if (value && typeof value === "object" && "numeric" in value) {
    return Number((value as { numeric: unknown }).numeric) || 0
  }

  return Number(value) || 0
}

/**
 * Parses ORDER_NOTIFICATION_EMAIL: one or more comma-separated addresses,
 * trimmed, empties dropped.
 */
export function parseRecipients(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function buildOrderEmailData(order: any): OrderEmailData {
  const address = order.shipping_address
  const items: OrderEmailItem[] = (order.items ?? []).map((item: any) => {
    const quantity = Number(item.quantity) || 0
    const unitPrice = toAmount(item.unit_price)
    return {
      title: item.product_title || item.title || "",
      variant_title: item.variant_title ?? null,
      quantity,
      unit_price: unitPrice,
      // The computed line total; unit price × quantity if it is missing.
      total: item.total != null ? toAmount(item.total) : unitPrice * quantity,
    }
  })

  return {
    id: order.id ?? null,
    display_id: order.display_id ?? order.id,
    email: order.email ?? "",
    currency_code: order.currency_code ?? "mxn",
    items,
    // `item_subtotal` is the products alone; `subtotal` also counts shipping.
    subtotal:
      order.item_subtotal != null
        ? toAmount(order.item_subtotal)
        : items.reduce((sum, item) => sum + item.total, 0),
    shipping_total: toAmount(order.shipping_total),
    discount_total: toAmount(order.discount_total),
    tax_total: toAmount(order.tax_total),
    total: toAmount(order.total),
    shipping_address: address
      ? {
          first_name: address.first_name ?? null,
          last_name: address.last_name ?? null,
          address_1: address.address_1 ?? null,
          address_2: address.address_2 ?? null,
          city: address.city ?? null,
          province: address.province ?? null,
          postal_code: address.postal_code ?? null,
          phone: address.phone ?? null,
        }
      : null,
    shipping_method: order.shipping_methods?.[0]?.name ?? null,
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
