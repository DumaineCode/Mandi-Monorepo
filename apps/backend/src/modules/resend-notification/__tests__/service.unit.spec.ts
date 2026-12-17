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

  it("renders the admin notice with the customer email and total in the subject", () => {
    const { subject, html } = renderTemplate(ORDER_PLACED_ADMIN_TEMPLATE, order as any)

    expect(subject).toBe("Nueva venta: pedido #42 ($399.00)")
    expect(html).toContain("mailto:cliente@example.com")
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
      subject: "Nueva venta: pedido #42 ($399.00)",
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
