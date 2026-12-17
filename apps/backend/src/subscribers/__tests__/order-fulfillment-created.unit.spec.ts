import { sendShipmentEmails } from "../order-fulfillment-created"
import {
  SHIPMENT_LABEL_ADMIN_TEMPLATE,
  SHIPMENT_SENT_CUSTOMER_TEMPLATE,
} from "../../modules/resend-notification/templates"

const order = {
  id: "order_1",
  display_id: 12,
  email: "buyer@example.com",
  shipping_address: { first_name: "Ana" },
  fulfillments: [
    {
      id: "ful_1",
      data: {
        shipment_id: "shp_1",
        tracking_number: "TRK1",
        label_url: "https://labels.example/1.pdf",
        carrier: "dhl",
      },
      labels: [],
    },
  ],
}

const makeContainer = (found: unknown, createNotifications = jest.fn()) => {
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  const query = { graph: jest.fn().mockResolvedValue({ data: found ? [found] : [] }) }
  const notification = { createNotifications }
  const container = {
    resolve: jest.fn((key: string) =>
      key === "logger" ? logger : key === "query" ? query : notification
    ),
  }
  return { container, logger, createNotifications }
}

describe("sendShipmentEmails", () => {
  const OLD_ENV = process.env.ORDER_NOTIFICATION_EMAIL
  beforeEach(() => {
    process.env.ORDER_NOTIFICATION_EMAIL = "owner@mandi.mx"
  })
  afterAll(() => {
    process.env.ORDER_NOTIFICATION_EMAIL = OLD_ENV
  })

  it("emails the label to the owner and the tracking number to the customer", async () => {
    const { container, createNotifications } = makeContainer(order)

    await sendShipmentEmails(container as any, {
      order_id: "order_1",
      fulfillment_id: "ful_1",
    })

    expect(createNotifications.mock.calls.map(([n]) => [n.to, n.template, n.channel])).toEqual([
      ["owner@mandi.mx", SHIPMENT_LABEL_ADMIN_TEMPLATE, "email"],
      ["buyer@example.com", SHIPMENT_SENT_CUSTOMER_TEMPLATE, "email"],
    ])
  })

  it("skips the customer email when the fulfillment was created with no_notification", async () => {
    const { container, createNotifications } = makeContainer(order)

    await sendShipmentEmails(container as any, {
      order_id: "order_1",
      fulfillment_id: "ful_1",
      no_notification: true,
    })

    expect(createNotifications.mock.calls.map(([n]) => n.to)).toEqual(["owner@mandi.mx"])
  })

  it("keeps sending the other email when one fails, and never throws", async () => {
    const createNotifications = jest
      .fn()
      .mockRejectedValueOnce(new Error("resend down"))
      .mockResolvedValueOnce({})
    const { container, logger } = makeContainer(order, createNotifications)

    await expect(
      sendShipmentEmails(container as any, { order_id: "order_1", fulfillment_id: "ful_1" })
    ).resolves.toBeUndefined()

    expect(createNotifications).toHaveBeenCalledTimes(2)
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("resend down"))
  })

  it("leaves the owner email to order.placed for an automatic label, but still tells the customer", async () => {
    const automatic = {
      ...order,
      fulfillments: [{ ...order.fulfillments[0], metadata: { auto_label: true } }],
    }
    const { container, createNotifications } = makeContainer(automatic)

    await sendShipmentEmails(container as any, { order_id: "order_1", fulfillment_id: "ful_1" })

    expect(createNotifications.mock.calls.map(([n]) => [n.to, n.template])).toEqual([
      ["buyer@example.com", SHIPMENT_SENT_CUSTOMER_TEMPLATE],
    ])
  })

  it("sends nothing for a missing order", async () => {
    const { container, createNotifications } = makeContainer(null)

    await sendShipmentEmails(container as any, { order_id: "order_x", fulfillment_id: "ful_1" })

    expect(createNotifications).not.toHaveBeenCalled()
  })
})
