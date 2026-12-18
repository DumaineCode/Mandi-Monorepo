import {
  buyLabelForPlacedOrder,
  labelOutcome,
  notifyOwnerOfPlacedOrder,
} from "../order-placed-skydropx-label"
import { ORDER_PLACED_ADMIN_TEMPLATE } from "../../modules/resend-notification/templates"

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
    const createShipment = jest.fn().mockResolvedValue(undefined)

    const result = await buyLabelForPlacedOrder(
      container as any,
      "order_1",
      createFulfillment,
      createShipment
    )

    expect(createFulfillment).toHaveBeenCalledWith(container, {
      order_id: "order_1",
      items: [{ id: "li_1", quantity: 2 }],
      metadata: { auto_label: true },
    })
    expect(result).toEqual({ status: "created", fulfillment: { id: "ful_1", labels: [] } })
  })

  it("marks the new fulfillment as shipped, so the order reads as on its way", async () => {
    const { container } = makeContainer(paidOrder)
    const createShipment = jest.fn().mockResolvedValue(undefined)

    await buyLabelForPlacedOrder(
      container as any,
      "order_1",
      jest.fn().mockResolvedValue({ id: "ful_1", labels: [] }),
      createShipment
    )

    expect(createShipment).toHaveBeenCalledWith(container, {
      order_id: "order_1",
      fulfillment_id: "ful_1",
      items: [{ id: "li_1", quantity: 2 }],
      no_notification: true,
    })
  })

  it("keeps the bought label when marking it shipped fails, and logs the order", async () => {
    const { container, logger } = makeContainer(paidOrder)
    const createShipment = jest.fn().mockRejectedValue(new Error("shipment boom"))

    const result = await buyLabelForPlacedOrder(
      container as any,
      "order_1",
      jest.fn().mockResolvedValue({ id: "ful_1", labels: [] }),
      createShipment
    )

    expect(result).toEqual({ status: "created", fulfillment: { id: "ful_1", labels: [] } })
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("#12"))
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("shipment boom"))
  })

  it("does not mark anything shipped when the label purchase fails", async () => {
    const { container } = makeContainer(paidOrder)
    const createShipment = jest.fn()

    await buyLabelForPlacedOrder(
      container as any,
      "order_1",
      jest.fn().mockRejectedValue(new Error("boom")),
      createShipment
    )

    expect(createShipment).not.toHaveBeenCalled()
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

    await buyLabelForPlacedOrder(
      container as any,
      "order_1",
      jest.fn().mockResolvedValue({}),
      jest.fn().mockResolvedValue(undefined)
    )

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

describe("labelOutcome", () => {
  const withLabel = (data: Record<string, unknown>) => ({
    fulfillments: [{ id: "ful_1", data: { shipment_id: "shp_1", ...data }, labels: [] }],
  })

  it("is ready with the PDF link and tracking number once the label exists", () => {
    const outcome = labelOutcome(
      { status: "created", fulfillment: { id: "ful_1" } },
      withLabel({ label_url: "https://labels.example/1.pdf", tracking_number: "TRK1", carrier: "dhl" })
    )

    expect(outcome).toEqual({
      status: "ready",
      label_url: "https://labels.example/1.pdf",
      tracking_number: "TRK1",
      carrier: "dhl",
    })
  })

  it("is pending while Skydropx still generates the PDF", () => {
    const outcome = labelOutcome(
      { status: "created", fulfillment: { id: "ful_1" } },
      withLabel({ label_pending: true, tracking_number: "TRK1" })
    )

    expect(outcome).toMatchObject({ status: "pending", tracking_number: "TRK1" })
  })

  it("asks for a manual label when the purchase failed or the order was not paid", () => {
    expect(labelOutcome({ status: "failed", error: "boom" }, {})).toEqual({
      status: "failed",
      reason: "boom",
    })
    expect(labelOutcome({ status: "skipped", reason: "not-paid" }, {})).toMatchObject({
      status: "failed",
    })
  })

  it("needs no label for store pickup", () => {
    expect(labelOutcome({ status: "skipped", reason: "not-skydropx" }, {})).toEqual({
      status: "none",
    })
  })
})

describe("notifyOwnerOfPlacedOrder", () => {
  const OLD_ENV = process.env.ORDER_NOTIFICATION_EMAIL
  afterAll(() => {
    process.env.ORDER_NOTIFICATION_EMAIL = OLD_ENV
  })

  const makeNotifyContainer = (order: unknown) => {
    const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
    const query = { graph: jest.fn().mockResolvedValue({ data: order ? [order] : [] }) }
    const createNotifications = jest.fn()
    const container = {
      resolve: jest.fn((key: string) =>
        key === "logger" ? logger : key === "query" ? query : { createNotifications }
      ),
    }
    return { container, query, createNotifications }
  }

  const placed = {
    id: "order_1",
    display_id: 12,
    email: "buyer@example.com",
    currency_code: "mxn",
    total: 399,
    item_subtotal: 300,
    shipping_total: 99,
    items: [{ product_title: "Jarabe", quantity: 2, unit_price: 150, total: 300 }],
    fulfillments: [],
  }

  it("sends the owner one email carrying the label outcome and the order prices", async () => {
    process.env.ORDER_NOTIFICATION_EMAIL = "owner@mandi.mx"
    const { container, query, createNotifications } = makeNotifyContainer(placed)

    await notifyOwnerOfPlacedOrder(container as any, "order_1", { status: "failed", error: "boom" })

    expect(query.graph).toHaveBeenCalledWith(
      expect.objectContaining({ fields: expect.arrayContaining(["items.*", "fulfillments.data"]) })
    )
    expect(createNotifications).toHaveBeenCalledTimes(1)
    const [notification] = createNotifications.mock.calls[0]
    expect(notification).toMatchObject({
      to: "owner@mandi.mx",
      template: ORDER_PLACED_ADMIN_TEMPLATE,
      data: {
        total: 399,
        subtotal: 300,
        items: [{ quantity: 2, total: 300 }],
        label: { status: "failed", reason: "boom" },
        reply_to: "buyer@example.com",
      },
    })
  })

  it("sends nothing when no owner address is configured", async () => {
    process.env.ORDER_NOTIFICATION_EMAIL = ""
    const { container, createNotifications } = makeNotifyContainer(placed)

    await notifyOwnerOfPlacedOrder(container as any, "order_1", { status: "skipped", reason: "not-skydropx" })

    expect(createNotifications).not.toHaveBeenCalled()
  })
})
