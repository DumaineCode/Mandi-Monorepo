import ResendNotificationProviderService, { RESEND_API_URL } from "../service"
import {
  ORDER_PLACED_ADMIN_TEMPLATE,
  ORDER_PLACED_CUSTOMER_TEMPLATE,
  SHIPMENT_LABEL_ADMIN_TEMPLATE,
  SHIPMENT_SENT_CUSTOMER_TEMPLATE,
  OrderEmailData,
  renderTemplate,
} from "../templates"

const order: OrderEmailData = {
  display_id: 42,
  email: "cliente@example.com",
  currency_code: "mxn",
  items: [
    { title: "Jarabe <Mango>", variant_title: "1 L", quantity: 2, unit_price: 150, total: 300 },
  ],
  subtotal: 300,
  shipping_total: 99,
  discount_total: 0,
  tax_total: 0,
  total: 399,
  shipping_address: { first_name: "Ana", last_name: "López", city: "CDMX", postal_code: "01000" },
  shipping_method: "Skydropx Estándar",
}

const logger = { warn: jest.fn(), error: jest.fn(), info: jest.fn() } as any

function makeService(options: Record<string, unknown>) {
  return new ResendNotificationProviderService({ logger }, options)
}

describe("renderTemplate", () => {
  it("renders the customer confirmation with order number, items and total", () => {
    const { subject, html } = renderTemplate(ORDER_PLACED_CUSTOMER_TEMPLATE, order as any)

    expect(subject).toBe("Confirmación de tu pedido #42")
    expect(html).toContain("1 L")
    expect(html).toContain("$399.00")
    expect(html).toContain("Skydropx Estándar")
  })

  it("renders the customer confirmation in the storefront's colors, linking to the orders page", () => {
    const { html } = renderTemplate(ORDER_PLACED_CUSTOMER_TEMPLATE, order as any)

    expect(html).toContain("#F4EFE4")
    expect(html).toContain("#9d6e9f")
    expect(html).toContain('src="https://mandioficial.com/Logo_Crema_trim.png"')
    expect(html).toContain("url('https://mandioficial.com/email-watermark.png')")
    expect(html).toContain('href="https://mandioficial.com/account/orders"')
    expect(html).toContain("$300.00")
    expect(html).toContain("$99.00")
  })

  it("renders a grayscale owner notice with the label, where to ship and what to ship", () => {
    const { subject, html } = renderTemplate(ORDER_PLACED_ADMIN_TEMPLATE, {
      ...order,
      label: {
        status: "ready",
        label_url: "https://labels.example/1.pdf",
        tracking_number: "TRK1",
        carrier: "dhl",
      },
    } as any)

    expect(subject).toBe("Pedido #42 ($399.00): guía lista")
    expect(html).toContain('href="https://labels.example/1.pdf"')
    expect(html).toContain("TRK1")
    expect(html).toContain("DHL")
    expect(html).toContain("Ana López")
    expect(html).toContain("Jarabe &lt;Mango&gt;")
    expect(html).toContain("2×")
    expect(html).toContain("mailto:cliente@example.com")
    // Grayscale only: none of the storefront's brand colors.
    expect(html).not.toMatch(/#9d6e9f|#3a1645|#F4EFE4/i)
  })

  it("tells the owner to buy the label by hand when the purchase failed", () => {
    const { subject, html } = renderTemplate(ORDER_PLACED_ADMIN_TEMPLATE, {
      ...order,
      id: "order_01ABC",
      label: { status: "failed", reason: "Skydropx label purchase failed: <boom>" },
    } as any)

    expect(subject).toBe("Pedido #42 ($399.00): NO se pudo comprar la guía")
    expect(html).toContain("No se pudo comprar la guía")
    expect(html).toContain("Hazlo manualmente")
    expect(html).toContain("&lt;boom&gt;")
    expect(html).toContain('href="https://backend.mandioficial.com/app/orders/order_01ABC"')
    expect(html).toContain("Comprar guía en el admin")
  })

  it("escapes customer-provided values", () => {
    const { html } = renderTemplate(ORDER_PLACED_CUSTOMER_TEMPLATE, order as any)

    expect(html).toContain("Jarabe &lt;Mango&gt;")
    expect(html).not.toContain("<Mango>")
  })

  it("rejects an unknown template", () => {
    expect(() => renderTemplate("nope", order as any)).toThrow('Unknown email template "nope"')
  })
})

describe("shipment templates", () => {
  const label = {
    display_id: 42,
    email: "cliente@example.com",
    tracking_number: "TRK1",
    label_url: "https://labels.example/1.pdf",
    carrier: "dhl",
  }

  it("renders the owner label email with the PDF link and tracking number", () => {
    const { subject, html } = renderTemplate(SHIPMENT_LABEL_ADMIN_TEMPLATE, label)

    expect(subject).toBe("Guía lista: pedido #42")
    expect(html).toContain('href="https://labels.example/1.pdf"')
    expect(html).toContain("TRK1")
    expect(html).toContain("DHL")
  })

  it("tells the owner when the label PDF is still pending", () => {
    const { subject, html } = renderTemplate(SHIPMENT_LABEL_ADMIN_TEMPLATE, {
      ...label,
      label_url: null,
    })

    expect(subject).toBe("Guía pendiente: pedido #42")
    expect(html).toContain("Skydropx")
    expect(html).not.toContain("href=\"null\"")
  })

  it("renders the customer shipped email with the tracking number", () => {
    const { subject, html } = renderTemplate(SHIPMENT_SENT_CUSTOMER_TEMPLATE, {
      display_id: 42,
      first_name: "Ana <b>",
      tracking_number: "TRK1",
      carrier: "dhl",
    })

    expect(subject).toBe("Tu pedido #42 fue enviado")
    expect(html).toContain("TRK1")
    expect(html).toContain("DHL")
    expect(html).toContain("Ana &lt;b&gt;")
  })

  it("only links http(s) label URLs", () => {
    const { html } = renderTemplate(SHIPMENT_LABEL_ADMIN_TEMPLATE, {
      ...label,
      label_url: "javascript:alert(1)",
    })

    expect(html).not.toContain("javascript:")
  })
})

describe("ResendNotificationProviderService.send", () => {
  const fetchMock = jest.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    logger.warn.mockReset()
    global.fetch = fetchMock as any
  })

  it("posts the rendered email to Resend and returns its id", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ id: "em_1" }) })
    const service = makeService({ api_key: "re_test", from: "MANDI <pedidos@mandioficial.com>" })

    const result = await service.send({
      to: "owner@example.com",
      channel: "email",
      template: ORDER_PLACED_ADMIN_TEMPLATE,
      data: { ...order, reply_to: "cliente@example.com" },
    } as any)

    expect(result).toEqual({ id: "em_1" })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(RESEND_API_URL)
    expect(init.headers.Authorization).toBe("Bearer re_test")
    const body = JSON.parse(init.body)
    expect(body).toMatchObject({
      from: "MANDI <pedidos@mandioficial.com>",
      to: ["owner@example.com"],
      subject: "Pedido #42 ($399.00): sin guía",
      reply_to: "cliente@example.com",
    })
  })

  it("omits reply_to when none is given", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ id: "em_2" }) })
    const service = makeService({ api_key: "re_test", from: "pedidos@mandioficial.com" })

    await service.send({
      to: "cliente@example.com",
      channel: "email",
      template: ORDER_PLACED_CUSTOMER_TEMPLATE,
      data: order,
    } as any)

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty("reply_to")
  })

  it("skips and warns when the API key is missing", async () => {
    const service = makeService({ from: "pedidos@mandioficial.com" })

    const result = await service.send({
      to: "cliente@example.com",
      channel: "email",
      template: ORDER_PLACED_CUSTOMER_TEMPLATE,
      data: order,
    } as any)

    expect(result).toEqual({})
    expect(fetchMock).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalledTimes(1)
  })

  it("throws with the status when Resend rejects the request", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 422, text: async () => "invalid from" })
    const service = makeService({ api_key: "re_test", from: "pedidos@mandioficial.com" })

    await expect(
      service.send({
        to: "cliente@example.com",
        channel: "email",
        template: ORDER_PLACED_CUSTOMER_TEMPLATE,
        data: order,
      } as any)
    ).rejects.toThrow("HTTP 422")
  })
})
