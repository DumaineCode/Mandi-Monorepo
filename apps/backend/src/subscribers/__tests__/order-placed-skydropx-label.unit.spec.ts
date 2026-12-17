import { buyLabelForPlacedOrder } from "../order-placed-skydropx-label"

const paidOrder = {
  id: "order_1",
  display_id: 12,
  items: [{ id: "li_1", quantity: 2 }],
  fulfillments: [],
  shipping_methods: [{ data: { id: "skydropx-standard" } }],
  payment_collections: [{ payments: [{ captured_at: "2026-12-16T10:00:00Z" }] }],
}

const makeContainer = (order: unknown) => {
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  const query = { graph: jest.fn().mockResolvedValue({ data: order ? [order] : [] }) }
  const container = {
    resolve: jest.fn((key: string) => (key === "logger" ? logger : query)),
  }
  return { container, logger, query }
}

describe("buyLabelForPlacedOrder", () => {
  it("creates the fulfillment for every item of a paid Skydropx order", async () => {
    const { container } = makeContainer(paidOrder)
    const createFulfillment = jest.fn().mockResolvedValue({ id: "ful_1", labels: [] })

    const result = await buyLabelForPlacedOrder(container as any, "order_1", createFulfillment)

    expect(createFulfillment).toHaveBeenCalledWith(container, {
      order_id: "order_1",
      items: [{ id: "li_1", quantity: 2 }],
    })
    expect(result).toEqual({ status: "created", fulfillment: { id: "ful_1", labels: [] } })
  })

  it("does not buy a label for an order that is not paid", async () => {
    const { container, logger } = makeContainer({
      ...paidOrder,
      payment_collections: [{ payments: [{ captured_at: null }] }],
    })
    const createFulfillment = jest.fn()

    const result = await buyLabelForPlacedOrder(container as any, "order_1", createFulfillment)

    expect(createFulfillment).not.toHaveBeenCalled()
    expect(result).toEqual({ status: "skipped", reason: "not-paid" })
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("#12"))
  })

  it("does not buy a label for store pickup, and logs nothing alarming", async () => {
    const { container, logger } = makeContainer({
      ...paidOrder,
      shipping_methods: [{ data: {} }],
    })
    const createFulfillment = jest.fn()

    const result = await buyLabelForPlacedOrder(container as any, "order_1", createFulfillment)

    expect(createFulfillment).not.toHaveBeenCalled()
    expect(result).toEqual({ status: "skipped", reason: "not-skydropx" })
    expect(logger.warn).not.toHaveBeenCalled()
    expect(logger.error).not.toHaveBeenCalled()
  })

  it("never throws when the label purchase fails, so the event is not retried into a second purchase", async () => {
    const { container, logger } = makeContainer(paidOrder)
    const createFulfillment = jest.fn().mockRejectedValue(new Error("Skydropx label purchase failed: boom"))

    const result = await buyLabelForPlacedOrder(container as any, "order_1", createFulfillment)

    expect(result).toEqual({ status: "failed", error: "Skydropx label purchase failed: boom" })
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("#12"))
  })

  it("queries every order item column, as Medusa's own fulfillment workflow does", async () => {
    const { container, query } = makeContainer(paidOrder)

    await buyLabelForPlacedOrder(container as any, "order_1", jest.fn().mockResolvedValue({}))

    expect(query.graph).toHaveBeenCalledWith(
      expect.objectContaining({ fields: expect.arrayContaining(["items.*"]) })
    )
  })

  it("names each item's shipping flag and quantity when nothing is left to ship", async () => {
    const { container, logger } = makeContainer({
      ...paidOrder,
      items: [{ id: "li_1", quantity: 2, requires_shipping: false }],
    })

    const result = await buyLabelForPlacedOrder(container as any, "order_1", jest.fn())

    expect(result).toEqual({ status: "skipped", reason: "no-items" })
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("li_1 requires_shipping=false quantity=2")
    )
  })

  it("reports a missing order without throwing", async () => {
    const { container } = makeContainer(null)

    const result = await buyLabelForPlacedOrder(container as any, "order_x", jest.fn())

    expect(result).toEqual({ status: "skipped", reason: "not-found" })
  })
})
