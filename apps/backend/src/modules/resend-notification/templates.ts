/**
 * Email templates rendered by the Resend notification provider.
 *
 * Kept as plain string builders (no React Email / MJML) so the backend gains no
 * runtime dependency for a handful of transactional emails. Every value that
 * comes from the order (names, addresses, product titles) is HTML-escaped: it
 * is customer input and ends up inside markup.
 *
 * Two styles on purpose:
 * - Owner emails are minimal and grayscale: only what is needed to ship the
 *   order, with the label status first.
 * - Customer emails follow the storefront's look (cream, paper, plum ink and
 *   the coral accent from apps/storefront/tailwind.config.js).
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
  /** Medusa's order id, for the admin link. */
  id?: string | null
  display_id: number | string
  email: string
  currency_code: string
  items: OrderEmailItem[]
  /** Products alone, before shipping. */
  subtotal: number
  shipping_total: number
  discount_total: number
  tax_total: number
  total: number
  shipping_address?: OrderEmailAddress | null
  shipping_method?: string | null
}

/** What happened with the Skydropx label when the order was placed. */
export type OrderLabelOutcome =
  | {
      status: "ready"
      label_url: string
      tracking_number?: string | null
      carrier?: string | null
    }
  | { status: "pending"; tracking_number?: string | null; carrier?: string | null }
  | { status: "failed"; reason: string }
  /** No label bought here: store pickup, or one created by other means. */
  | { status: "none"; note?: string | null }

export type OrderAdminEmailData = OrderEmailData & {
  label?: OrderLabelOutcome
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

/** Only http(s) URLs become links; anything else is never rendered as a href. */
const safeHttpUrl = (url?: string | null): string | null =>
  typeof url === "string" && /^https?:\/\//i.test(url) ? url : null

const carrierLabel = (carrier?: string | null): string =>
  carrier ? escapeHtml(carrier.toUpperCase()) : ""

function addressLines(address?: OrderEmailAddress | null): string[] {
  if (!address) {
    return []
  }

  const name = [address.first_name, address.last_name].filter(Boolean).join(" ")
  const cityLine = [address.city, address.province, address.postal_code]
    .filter(Boolean)
    .join(", ")
  return [name, address.address_1, address.address_2, cityLine, address.phone ? `Tel. ${address.phone}` : null]
    .filter((line): line is string => Boolean(line))
    .map(escapeHtml)
}

/** The public storefront; the logo and the "Ver mi pedido" links point here. */
export const STOREFRONT_URL = "https://mandioficial.com"
export const LOGO_URL = `${STOREFRONT_URL}/Logo_Crema_trim.png`
/**
 * The storefront's tilted logo watermark, baked into a flat cream PNG tile
 * (apps/storefront/public/email-watermark.png, 2x): email clients cannot do
 * the CSS mask the site uses. Clients without background images (Outlook
 * desktop) fall back to plain cream.
 */
export const WATERMARK_URL = `${STOREFRONT_URL}/email-watermark.png`
const ORDERS_URL = `${STOREFRONT_URL}/account/orders`
/** The Medusa admin's orders page; a label is bought by hand from an order there. */
export const ADMIN_ORDERS_URL = "https://backend.mandioficial.com/app/orders"

/** The order's page in the Medusa admin, or the orders list without an id. */
const adminOrderUrl = (id?: string | null): string =>
  id ? `${ADMIN_ORDERS_URL}/${encodeURIComponent(id)}` : ADMIN_ORDERS_URL

/* ------------------------------------------------------------------------ */
/* Owner emails: minimal and grayscale, built to be read at a glance.        */
/* ------------------------------------------------------------------------ */

const GRAY = {
  page: "#f4f4f5",
  card: "#ffffff",
  border: "#e4e4e7",
  soft: "#fafafa",
  muted: "#71717a",
  text: "#18181b",
}

const FONT_SYSTEM = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"

function ownerLayout(options: { kicker: string; title: string; aside?: string; body: string }): string {
  const aside = options.aside
    ? `<td style="text-align:right;vertical-align:bottom;font-size:20px;font-weight:600;color:${GRAY.text};white-space:nowrap">${options.aside}</td>`
    : ""

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${GRAY.page};font-family:${FONT_SYSTEM};color:${GRAY.text}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${GRAY.page}">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${GRAY.card};border:1px solid ${GRAY.border};border-radius:14px">
<tr><td style="padding:28px 28px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:12px;font-weight:700;letter-spacing:3px;color:${GRAY.text}">MANDI</td>
<td style="text-align:right;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${GRAY.muted}">${options.kicker}</td>
</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;border-bottom:1px solid ${GRAY.border}"><tr>
<td style="padding-bottom:18px;font-size:26px;font-weight:700;letter-spacing:-0.5px">${options.title}</td>${aside}
</tr></table>
</td></tr>
<tr><td style="padding:4px 28px 28px">
${options.body}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}

const ownerLabel = (title: string): string =>
  `<p style="margin:24px 0 8px;font-size:11px;font-weight:600;letter-spacing:1.5px;text-transform:uppercase;color:${GRAY.muted}">${title}</p>`

const ownerText = (lines: string[]): string =>
  `<p style="margin:0;font-size:15px;line-height:1.6">${lines.join("<br>")}</p>`

function ownerButton(href: string, text: string, inverted = false): string {
  const bg = inverted ? "#ffffff" : GRAY.text
  const fg = inverted ? GRAY.text : "#ffffff"
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:14px"><tr><td style="background:${bg};border-radius:8px">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:10px 18px;font-size:14px;font-weight:600;color:${fg};text-decoration:none">${text}</a>
</td></tr></table>`
}

function trackingText(tracking?: string | null, carrier?: string | null): string {
  if (!tracking) {
    return ""
  }
  return `<p style="margin:6px 0 0;font-size:14px;color:${GRAY.muted}">Rastreo <span style="font-family:Menlo,Consolas,monospace;color:${GRAY.text}">${escapeHtml(
    tracking
  )}</span>${carrier ? ` · ${carrierLabel(carrier)}` : ""}</p>`
}

const statusBox = (inner: string, dark = false): string =>
  `<div style="margin-top:20px;padding:16px 18px;border-radius:10px;${
    dark ? `background:${GRAY.text};color:#ffffff` : `background:${GRAY.soft};border:1px solid ${GRAY.border}`
  }">${inner}</div>`

const statusTitle = (text: string, dark = false): string =>
  `<p style="margin:0;font-size:16px;font-weight:700;${dark ? "color:#ffffff" : ""}">${text}</p>`

function labelStatus(label: OrderLabelOutcome, order: OrderEmailData): string {
  switch (label.status) {
    case "ready": {
      const url = safeHttpUrl(label.label_url)
      return statusBox(
        `${statusTitle("✓ Guía lista")}${trackingText(label.tracking_number, label.carrier)}${
          url ? ownerButton(url, "Descargar guía (PDF)") : ""
        }`
      )
    }
    case "pending":
      return statusBox(
        `${statusTitle("Guía comprada · PDF en proceso")}<p style="margin:6px 0 0;font-size:14px;color:${GRAY.muted}">Descárgalo en unos minutos desde el panel de Skydropx.</p>${trackingText(
          label.tracking_number,
          label.carrier
        )}`
      )
    case "failed":
      return statusBox(
        `${statusTitle("No se pudo comprar la guía", true)}<p style="margin:6px 0 0;font-size:14px;line-height:1.5;color:#ffffff">Hazlo manualmente: abre el pedido en el admin y usa «Crear envío».</p><p style="margin:8px 0 0;font-size:13px;color:#a1a1aa">Motivo: ${escapeHtml(
          label.reason
        )}</p>${ownerButton(adminOrderUrl(order.id), "Comprar guía en el admin", true)}`,
        true
      )
    case "none":
      return statusBox(statusTitle(label.note ? escapeHtml(label.note) : "No requiere guía"))
  }
}

function adminSubjectStatus(label: OrderLabelOutcome): string {
  switch (label.status) {
    case "ready":
      return "guía lista"
    case "pending":
      return "guía comprada, PDF pendiente"
    case "failed":
      return "NO se pudo comprar la guía"
    case "none":
      return "sin guía"
  }
}

function ownerItems(order: OrderEmailData): string {
  const rows = order.items
    .map(
      (item) => `<tr>
<td style="padding:8px 0;border-bottom:1px solid ${GRAY.border};font-size:15px;width:36px;color:${GRAY.muted}">${escapeHtml(item.quantity)}×</td>
<td style="padding:8px 0;border-bottom:1px solid ${GRAY.border};font-size:15px">${escapeHtml(item.title)}${
        item.variant_title ? ` <span style="color:${GRAY.muted}">· ${escapeHtml(item.variant_title)}</span>` : ""
      }</td>
<td style="padding:8px 0;border-bottom:1px solid ${GRAY.border};font-size:15px;text-align:right;white-space:nowrap">${escapeHtml(
        formatMoney(item.total, order.currency_code)
      )}</td>
</tr>`
    )
    .join("\n")

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows}
<tr><td></td><td style="padding:8px 0 0;font-size:14px;color:${GRAY.muted}">Envío${
    order.shipping_method ? ` · ${escapeHtml(order.shipping_method)}` : ""
  }</td><td style="padding:8px 0 0;font-size:14px;text-align:right;color:${GRAY.muted}">${escapeHtml(
    formatMoney(order.shipping_total, order.currency_code)
  )}</td></tr>
</table>`
}

export function renderOrderPlacedAdmin(order: OrderAdminEmailData): RenderedEmail {
  const label = order.label ?? { status: "none" }
  const address = addressLines(order.shipping_address)
  const customer = order.email
    ? `<a href="mailto:${escapeHtml(order.email)}" style="color:${GRAY.text}">${escapeHtml(order.email)}</a>`
    : "Sin correo"

  return {
    subject: `Pedido #${order.display_id} (${formatMoney(order.total, order.currency_code)}): ${adminSubjectStatus(label)}`,
    html: ownerLayout({
      kicker: "Nuevo pedido",
      title: `Pedido #${escapeHtml(order.display_id)}`,
      aside: escapeHtml(formatMoney(order.total, order.currency_code)),
      body: `${labelStatus(label, order)}
${address.length ? `${ownerLabel("Enviar a")}${ownerText(address)}` : ""}
${ownerLabel("Productos")}${ownerItems(order)}
${ownerLabel("Cliente")}${ownerText([customer])}
<p style="margin:24px 0 0;font-size:13px"><a href="${escapeHtml(adminOrderUrl(order.id))}" style="color:${GRAY.muted}">Ver pedido en el admin →</a></p>`,
    }),
  }
}

export function renderShipmentLabelAdmin(data: ShipmentLabelEmailData): RenderedEmail {
  const url = safeHttpUrl(data.label_url)
  const status = url
    ? statusBox(`${statusTitle("✓ Guía lista")}${trackingText(data.tracking_number, data.carrier)}${ownerButton(url, "Descargar guía (PDF)")}`)
    : statusBox(
        `${statusTitle("Guía comprada · PDF en proceso")}<p style="margin:6px 0 0;font-size:14px;color:${GRAY.muted}">Descárgalo en unos minutos desde el panel de Skydropx.</p>${trackingText(
          data.tracking_number,
          data.carrier
        )}`
      )
  const customer = data.email
    ? `${ownerLabel("Cliente")}${ownerText([
        `<a href="mailto:${escapeHtml(data.email)}" style="color:${GRAY.text}">${escapeHtml(data.email)}</a>`,
      ])}`
    : ""

  return {
    subject: url ? `Guía lista: pedido #${data.display_id}` : `Guía pendiente: pedido #${data.display_id}`,
    html: ownerLayout({
      kicker: "Envío",
      title: `Pedido #${escapeHtml(data.display_id)}`,
      body: `${status}\n${customer}`,
    }),
  }
}

/* ------------------------------------------------------------------------ */
/* Customer emails: the storefront's look.                                   */
/* ------------------------------------------------------------------------ */

const BRAND = {
  cream: "#F4EFE4",
  paper: "#FCFAF3",
  ink: "#3a1645",
  inkMuted: "#6e4a72",
  coral: "#9d6e9f",
  coralForeground: "#fcf5dd",
  line: "#E4DCCB",
}

const FONT_DISPLAY = "'Bricolage Grotesque',Arial,Helvetica,sans-serif"
const FONT_BODY = "Arial,Helvetica,sans-serif"
const FONT_MONO = "'SFMono-Regular',Menlo,Consolas,monospace"

function brandHeader(): string {
  // Logo_Crema_trim.png is 802×220; 240 px wide keeps it sharp on retina.
  return `<tr><td align="center" style="background:${BRAND.ink};padding:36px 32px;border-radius:16px 16px 0 0">
<a href="${STOREFRONT_URL}" style="text-decoration:none"><img src="${LOGO_URL}" alt="MANDI" width="240" height="66" style="display:block;width:240px;height:auto;border:0"></a>
</td></tr>`
}

function brandButton(href: string, text: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 0"><tr><td style="background:${BRAND.coral};border-radius:12px">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:13px 24px;font-family:${FONT_BODY};font-size:15px;font-weight:bold;color:${BRAND.coralForeground};text-decoration:none">${text}</a>
</td></tr></table>`
}

function brandLayout(options: { eyebrow: string; heading: string; intro: string; content: string }): string {
  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${BRAND.cream};font-family:${FONT_BODY};color:${BRAND.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" background="${WATERMARK_URL}" bgcolor="${BRAND.cream}" style="background-color:${BRAND.cream};background-image:url('${WATERMARK_URL}');background-repeat:repeat;background-size:264px auto">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
${brandHeader()}
<tr><td style="background:${BRAND.paper};padding:32px;border:1px solid ${BRAND.line};border-top:0;border-radius:0 0 16px 16px">
<p style="margin:0;font-family:${FONT_MONO};font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${BRAND.inkMuted}">${options.eyebrow}</p>
<h1 style="margin:8px 0 12px;font-family:${FONT_DISPLAY};font-size:28px;line-height:1.15;font-weight:800;letter-spacing:-0.5px;color:${BRAND.ink}">${options.heading}</h1>
<p style="margin:0;font-size:15px;line-height:1.6;color:${BRAND.ink}">${options.intro}</p>
${options.content}
</td></tr>
<tr><td style="padding:20px 8px 0;font-size:12px;line-height:1.6;color:${BRAND.inkMuted};text-align:center">
¿Dudas con tu pedido? Responde a este correo y te ayudamos.<br>MANDI · <a href="${STOREFRONT_URL}" style="color:${BRAND.inkMuted}">mandioficial.com</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}

const sectionTitle = (title: string): string =>
  `<p style="margin:28px 0 10px;font-family:${FONT_MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${BRAND.inkMuted}">${title}</p>`

function brandItems(order: OrderEmailData): string {
  const rows = order.items
    .map((item) => {
      const variant = item.variant_title
        ? `<br><span style="font-size:13px;color:${BRAND.inkMuted}">${escapeHtml(item.variant_title)}</span>`
        : ""
      return `<tr>
<td style="padding:12px 0;border-bottom:1px solid ${BRAND.line};font-size:15px;line-height:1.4"><strong>${escapeHtml(item.title)}</strong>${variant}</td>
<td style="padding:12px 8px;border-bottom:1px solid ${BRAND.line};font-size:14px;color:${BRAND.inkMuted};text-align:center;white-space:nowrap">× ${escapeHtml(item.quantity)}</td>
<td style="padding:12px 0;border-bottom:1px solid ${BRAND.line};font-size:15px;text-align:right;white-space:nowrap">${escapeHtml(formatMoney(item.total, order.currency_code))}</td>
</tr>`
    })
    .join("\n")

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows}</table>`
}

function brandTotals(order: OrderEmailData): string {
  const money = (amount: number) => escapeHtml(formatMoney(amount, order.currency_code))
  const rows: Array<[string, string]> = [["Subtotal", money(order.subtotal)]]
  if (order.discount_total > 0) {
    rows.push(["Descuento", `-${money(order.discount_total)}`])
  }
  rows.push(["Envío", order.shipping_total > 0 ? money(order.shipping_total) : "Gratis"])
  if (order.tax_total > 0) {
    rows.push(["Impuestos", money(order.tax_total)])
  }

  const body = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 0;font-size:14px;color:${BRAND.inkMuted}">${label}</td><td style="padding:4px 0;font-size:14px;text-align:right">${value}</td></tr>`
    )
    .join("\n")

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:12px">
${body}
<tr><td style="padding:12px 0 0;font-family:${FONT_DISPLAY};font-size:18px;font-weight:800">Total</td><td style="padding:12px 0 0;font-family:${FONT_DISPLAY};font-size:18px;font-weight:800;text-align:right">${money(order.total)}</td></tr>
</table>`
}

function brandShipping(order: OrderEmailData): string {
  const lines = addressLines(order.shipping_address)
  const method = order.shipping_method
    ? `<p style="margin:${lines.length ? "10px" : "0"} 0 0;font-size:14px;color:${BRAND.inkMuted}">${escapeHtml(order.shipping_method)}</p>`
    : ""
  if (!lines.length && !method) {
    return ""
  }

  return `${sectionTitle("Envío")}
<div style="background:${BRAND.cream};border-radius:12px;padding:16px 18px">
${lines.length ? `<p style="margin:0;font-size:14px;line-height:1.6">${lines.join("<br>")}</p>` : ""}
${method}
</div>`
}

export function renderOrderPlacedCustomer(order: OrderEmailData): RenderedEmail {
  const name = order.shipping_address?.first_name

  return {
    subject: `Confirmación de tu pedido #${order.display_id}`,
    html: brandLayout({
      eyebrow: `Pedido #${escapeHtml(order.display_id)}`,
      heading: name ? `¡Gracias por tu compra, ${escapeHtml(name)}!` : "¡Gracias por tu compra!",
      intro:
        "Recibimos tu pago y ya estamos preparando tu pedido. Te escribiremos de nuevo con tu número de rastreo en cuanto salga.",
      content: `${sectionTitle("Tu pedido")}
${brandItems(order)}
${brandTotals(order)}
${brandShipping(order)}
${brandButton(ORDERS_URL, "Ver mi pedido")}`,
    }),
  }
}

export function renderShipmentSentCustomer(data: ShipmentSentEmailData): RenderedEmail {
  const carrier = data.carrier ? carrierLabel(data.carrier) : ""

  return {
    subject: `Tu pedido #${data.display_id} fue enviado`,
    html: brandLayout({
      eyebrow: `Pedido #${escapeHtml(data.display_id)}`,
      heading: "Tu pedido va en camino",
      intro: `${data.first_name ? `Hola ${escapeHtml(data.first_name)}, tu` : "Tu"} pedido ya salió${
        carrier ? ` por ${carrier}` : ""
      }. Con este número puedes seguirlo en el sitio de la paquetería.`,
      content: `${sectionTitle("Número de rastreo")}
<div style="background:${BRAND.cream};border-left:4px solid ${BRAND.coral};border-radius:12px;padding:16px 18px">
<p style="margin:0;font-family:${FONT_MONO};font-size:20px;font-weight:bold;letter-spacing:1px;color:${BRAND.ink}">${escapeHtml(
        data.tracking_number
      )}</p>
${carrier ? `<p style="margin:6px 0 0;font-size:13px;color:${BRAND.inkMuted}">Paquetería: ${carrier}</p>` : ""}
</div>
${brandButton(ORDERS_URL, "Ver mi pedido")}`,
    }),
  }
}

export function renderTemplate(
  template: string,
  data: Record<string, unknown> | null | undefined
): RenderedEmail {
  switch (template) {
    case ORDER_PLACED_CUSTOMER_TEMPLATE:
      return renderOrderPlacedCustomer(data as unknown as OrderEmailData)
    case ORDER_PLACED_ADMIN_TEMPLATE:
      return renderOrderPlacedAdmin(data as unknown as OrderAdminEmailData)
    case SHIPMENT_LABEL_ADMIN_TEMPLATE:
      return renderShipmentLabelAdmin(data as unknown as ShipmentLabelEmailData)
    case SHIPMENT_SENT_CUSTOMER_TEMPLATE:
      return renderShipmentSentCustomer(data as unknown as ShipmentSentEmailData)
    default:
      throw new Error(`Unknown email template "${template}"`)
  }
}
