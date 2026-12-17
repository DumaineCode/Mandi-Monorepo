/**
 * Email templates rendered by the Resend notification provider.
 *
 * Kept as plain string builders (no React Email / MJML) so the backend gains no
 * runtime dependency for two transactional emails. Every value that comes from
 * the order (names, addresses, product titles) is HTML-escaped: it is customer
 * input and ends up inside markup.
 */

export const ORDER_PLACED_CUSTOMER_TEMPLATE = "order-placed-customer"
export const ORDER_PLACED_ADMIN_TEMPLATE = "order-placed-admin"
export const SHIPMENT_LABEL_ADMIN_TEMPLATE = "shipment-label-admin"
export const SHIPMENT_SENT_CUSTOMER_TEMPLATE = "shipment-sent-customer"

export type ShipmentLabelEmailData = {
  display_id: number | string
  email?: string | null
  tracking_number?: string | null
  /** Null while Skydropx is still generating the PDF. */
  label_url?: string | null
  carrier?: string | null
}

export type ShipmentSentEmailData = {
  display_id: number | string
  first_name?: string | null
  tracking_number: string
  carrier?: string | null
}

export type OrderEmailItem = {
  title: string
  variant_title?: string | null
  quantity: number
  unit_price: number
  total: number
}

export type OrderEmailAddress = {
  first_name?: string | null
  last_name?: string | null
  address_1?: string | null
  address_2?: string | null
  city?: string | null
  province?: string | null
  postal_code?: string | null
  phone?: string | null
}

export type OrderEmailData = {
  display_id: number | string
  email: string
  currency_code: string
  items: OrderEmailItem[]
  subtotal: number
  shipping_total: number
  discount_total: number
  tax_total: number
  total: number
  shipping_address?: OrderEmailAddress | null
  shipping_method?: string | null
}

export type RenderedEmail = {
  subject: string
  html: string
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export function formatMoney(amount: number, currencyCode: string): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: currencyCode.toUpperCase(),
  }).format(Number(amount) || 0)
}

function renderItems(order: OrderEmailData): string {
  return order.items
    .map((item) => {
      const variant = item.variant_title
        ? `<br><span style="color:#6b7280;font-size:13px">${escapeHtml(item.variant_title)}</span>`
        : ""

      return `<tr>
  <td style="padding:8px 0;border-bottom:1px solid #e5e7eb">${escapeHtml(item.title)}${variant}</td>
  <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:center">${escapeHtml(item.quantity)}</td>
  <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right">${escapeHtml(formatMoney(item.total, order.currency_code))}</td>
</tr>`
    })
    .join("\n")
}

function renderTotals(order: OrderEmailData): string {
  const money = (amount: number) => escapeHtml(formatMoney(amount, order.currency_code))
  const rows: Array<[string, string]> = [["Subtotal", money(order.subtotal)]]

  if (order.discount_total > 0) {
    rows.push(["Descuento", `-${money(order.discount_total)}`])
  }

  rows.push(["Envío", money(order.shipping_total)])

  if (order.tax_total > 0) {
    rows.push(["Impuestos", money(order.tax_total)])
  }

  const body = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 0">${label}</td><td style="padding:4px 0;text-align:right">${value}</td></tr>`
    )
    .join("\n")

  return `${body}
<tr><td style="padding:8px 0;font-weight:bold;border-top:1px solid #111827">Total</td><td style="padding:8px 0;text-align:right;font-weight:bold;border-top:1px solid #111827">${money(order.total)}</td></tr>`
}

function renderAddress(address?: OrderEmailAddress | null): string {
  if (!address) {
    return ""
  }

  const name = [address.first_name, address.last_name].filter(Boolean).join(" ")
  const cityLine = [address.city, address.province, address.postal_code]
    .filter(Boolean)
    .join(", ")
  const lines = [name, address.address_1, address.address_2, cityLine, address.phone]
    .filter(Boolean)
    .map(escapeHtml)

  return lines.join("<br>")
}

function layout(heading: string, intro: string, order: OrderEmailData): string {
  const address = renderAddress(order.shipping_address)
  const shippingBlock = address
    ? `<h3 style="margin:24px 0 8px;font-size:15px">Dirección de envío</h3>
<p style="margin:0;line-height:1.5">${address}</p>`
    : ""
  const methodBlock = order.shipping_method
    ? `<p style="margin:8px 0 0;color:#6b7280">Método de envío: ${escapeHtml(order.shipping_method)}</p>`
    : ""

  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f9fafb;font-family:Arial,Helvetica,sans-serif;color:#111827">
<div style="max-width:560px;margin:0 auto;background:#ffffff;padding:24px;border-radius:8px">
<h1 style="margin:0 0 4px;font-size:22px">MANDI</h1>
<h2 style="margin:16px 0 8px;font-size:18px">${heading}</h2>
<p style="margin:0 0 16px;line-height:1.5">${intro}</p>
<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">
<thead><tr>
  <th style="text-align:left;padding-bottom:8px">Producto</th>
  <th style="text-align:center;padding-bottom:8px">Cant.</th>
  <th style="text-align:right;padding-bottom:8px">Importe</th>
</tr></thead>
<tbody>
${renderItems(order)}
</tbody>
</table>
<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px;margin-top:12px">
${renderTotals(order)}
</table>
${shippingBlock}
${methodBlock}
</div>
</body>
</html>`
}

export function renderOrderPlacedCustomer(order: OrderEmailData): RenderedEmail {
  const id = escapeHtml(order.display_id)

  return {
    subject: `Confirmación de tu pedido #${order.display_id}`,
    html: layout(
      `¡Gracias por tu compra! Pedido #${id}`,
      "Recibimos tu pago y ya estamos preparando tu pedido. Te avisaremos cuando sea enviado.",
      order
    ),
  }
}

export function renderOrderPlacedAdmin(order: OrderEmailData): RenderedEmail {
  const id = escapeHtml(order.display_id)

  return {
    subject: `Nueva venta: pedido #${order.display_id} (${formatMoney(order.total, order.currency_code)})`,
    html: layout(
      `Nueva venta: pedido #${id}`,
      `Cliente: <a href="mailto:${escapeHtml(order.email)}">${escapeHtml(order.email)}</a>`,
      order
    ),
  }
}

function simpleLayout(heading: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f9fafb;font-family:Arial,Helvetica,sans-serif;color:#111827">
<div style="max-width:560px;margin:0 auto;background:#ffffff;padding:24px;border-radius:8px">
<h1 style="margin:0 0 4px;font-size:22px">MANDI</h1>
<h2 style="margin:16px 0 8px;font-size:18px">${heading}</h2>
${body}
</div>
</body>
</html>`
}

const carrierLabel = (carrier?: string | null): string =>
  carrier ? escapeHtml(carrier.toUpperCase()) : ""

/** Only http(s) URLs become links; anything else is never rendered as a href. */
const safeHttpUrl = (url?: string | null): string | null =>
  typeof url === "string" && /^https?:\/\//i.test(url) ? url : null

const trackingLine = (tracking?: string | null, carrier?: string | null): string =>
  tracking
    ? `<p style="margin:0 0 8px">Número de rastreo: <strong>${escapeHtml(tracking)}</strong>${
        carrier ? ` (${carrierLabel(carrier)})` : ""
      }</p>`
    : ""

export function renderShipmentLabelAdmin(data: ShipmentLabelEmailData): RenderedEmail {
  const id = escapeHtml(data.display_id)
  const url = safeHttpUrl(data.label_url)
  const customer = data.email
    ? `<p style="margin:0 0 8px">Cliente: <a href="mailto:${escapeHtml(data.email)}">${escapeHtml(data.email)}</a></p>`
    : ""

  if (!url) {
    return {
      subject: `Guía pendiente: pedido #${data.display_id}`,
      html: simpleLayout(
        `Guía pendiente: pedido #${id}`,
        `<p style="margin:0 0 16px;line-height:1.5">Se compró el envío en Skydropx, pero el PDF de la guía todavía se está generando. Descárgalo desde el panel de Skydropx.</p>
${trackingLine(data.tracking_number, data.carrier)}${customer}`
      ),
    }
  }

  return {
    subject: `Guía lista: pedido #${data.display_id}`,
    html: simpleLayout(
      `Guía lista: pedido #${id}`,
      `<p style="margin:0 0 16px;line-height:1.5">La guía de envío ya está lista para imprimir.</p>
<p style="margin:0 0 16px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:10px 16px;background:#111827;color:#ffffff;text-decoration:none;border-radius:6px">Descargar guía (PDF)</a></p>
${trackingLine(data.tracking_number, data.carrier)}${customer}`
    ),
  }
}

export function renderShipmentSentCustomer(data: ShipmentSentEmailData): RenderedEmail {
  const id = escapeHtml(data.display_id)
  const greeting = data.first_name ? `Hola ${escapeHtml(data.first_name)}, tu` : "Tu"

  return {
    subject: `Tu pedido #${data.display_id} fue enviado`,
    html: simpleLayout(
      `Tu pedido #${id} va en camino`,
      `<p style="margin:0 0 16px;line-height:1.5">${greeting} pedido ya fue enviado${
        data.carrier ? ` por ${carrierLabel(data.carrier)}` : ""
      }. Con este número puedes seguirlo en el sitio de la paquetería.</p>
${trackingLine(data.tracking_number, data.carrier)}`
    ),
  }
}

export function renderTemplate(
  template: string,
  data: Record<string, unknown> | null | undefined
): RenderedEmail {
  const order = data as unknown as OrderEmailData

  switch (template) {
    case ORDER_PLACED_CUSTOMER_TEMPLATE:
      return renderOrderPlacedCustomer(order)
    case ORDER_PLACED_ADMIN_TEMPLATE:
      return renderOrderPlacedAdmin(order)
    case SHIPMENT_LABEL_ADMIN_TEMPLATE:
      return renderShipmentLabelAdmin(data as unknown as ShipmentLabelEmailData)
    case SHIPMENT_SENT_CUSTOMER_TEMPLATE:
      return renderShipmentSentCustomer(data as unknown as ShipmentSentEmailData)
    default:
      throw new Error(`Unknown email template "${template}"`)
  }
}
