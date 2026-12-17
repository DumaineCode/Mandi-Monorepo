import type { OrderEmailData } from "../modules/resend-notification/templates"

/**
 * Fields the order.placed subscriber reads through Query. Totals are listed
 * explicitly because `items.*` does not include the computed line totals.
 */
export const ORDER_EMAIL_FIELDS = [
  "id",
  "display_id",
  "email",
  "currency_code",
  "total",
  "subtotal",
  "shipping_total",
  "discount_total",
  "tax_total",
  "items.title",
  "items.product_title",
  "items.variant_title",
  "items.quantity",
  "items.unit_price",
  "items.total",
  "shipping_address.*",
  "shipping_methods.name",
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

  return {
    display_id: order.display_id ?? order.id,
    email: order.email ?? "",
    currency_code: order.currency_code ?? "mxn",
    items: (order.items ?? []).map((item: any) => ({
      title: item.product_title || item.title || "",
      variant_title: item.variant_title ?? null,
      quantity: Number(item.quantity) || 0,
      unit_price: toAmount(item.unit_price),
      total: toAmount(item.total),
    })),
    subtotal: toAmount(order.subtotal),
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
