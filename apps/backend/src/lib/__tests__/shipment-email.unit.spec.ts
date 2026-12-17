import { buildShipmentEmails } from "../shipment-email"
import {
  SHIPMENT_LABEL_ADMIN_TEMPLATE,
  SHIPMENT_SENT_CUSTOMER_TEMPLATE,
} from "../../modules/resend-notification/templates"

const order = (fulfillmentData: Record<string, unknown>, labels: unknown[] = []) => ({
  id: "order_1",
  display_id: 12,
  email: "buyer@example.com",
  shipping_address: { first_name: "Ana" },
  fulfillments: [
    { id: "ful_other", data: { shipment_id: "shp_0" }, labels: [] },
    { id: "ful_1", data: fulfillmentData, labels },
  ],
})

const ready = {
  shipment_id: "shp_1",
  tracking_number: "TRK1",
  label_url: "https://labels.example/1.pdf",
  carrier: "dhl",
  label_pending: false,
}

describe("buildShipmentEmails", () => {
  it("sends the label to every owner and the tracking number to the customer", () => {
    const sends = buildShipmentEmails(order(ready), "ful_1", ["owner@mandi.mx", "ops@mandi.mx"], {
      notifyCustomer: true,
    })

    expect(sends).toEqual([
      {
        to: "owner@mandi.mx",
        template: SHIPMENT_LABEL_ADMIN_TEMPLATE,
        data: {
          display_id: 12,
          email: "buyer@example.com",
          tracking_number: "TRK1",
          label_url: "https://labels.example/1.pdf",
          carrier: "dhl",
        },
      },
      {
        to: "ops@mandi.mx",
        template: SHIPMENT_LABEL_ADMIN_TEMPLATE,
        data: {
          display_id: 12,
          email: "buyer@example.com",
          tracking_number: "TRK1",
          label_url: "https://labels.example/1.pdf",
          carrier: "dhl",
        },
      },
      {
        to: "buyer@example.com",
        template: SHIPMENT_SENT_CUSTOMER_TEMPLATE,
        data: {
          display_id: 12,
          first_name: "Ana",
          tracking_number: "TRK1",
          carrier: "dhl",
        },
      },
    ])
  })

  it("falls back to the fulfillment label row for tracking and PDF", () => {
    const sends = buildShipmentEmails(
      order({ shipment_id: "shp_1" }, [
        { tracking_number: "TRK9", label_url: "https://labels.example/9.pdf" },
      ]),
      "ful_1",
      ["owner@mandi.mx"],
      { notifyCustomer: true }
    )

    expect(sends[0].data).toMatchObject({
      tracking_number: "TRK9",
      label_url: "https://labels.example/9.pdf",
    })
    expect(sends[1].data).toMatchObject({ tracking_number: "TRK9" })
  })

  it("tells the owner the label is pending and does not email the customer yet", () => {
    const sends = buildShipmentEmails(
      order({ shipment_id: "shp_1", tracking_number: "TRK1", label_pending: true }),
      "ful_1",
      ["owner@mandi.mx"],
      { notifyCustomer: true }
    )

    expect(sends).toHaveLength(1)
    expect(sends[0]).toMatchObject({
      to: "owner@mandi.mx",
      template: SHIPMENT_LABEL_ADMIN_TEMPLATE,
      data: { label_url: null },
    })
  })

  it("does not email the customer when the fulfillment asked for no notification", () => {
    const sends = buildShipmentEmails(order(ready), "ful_1", ["owner@mandi.mx"], {
      notifyCustomer: false,
    })

    expect(sends.map((s) => s.template)).toEqual([SHIPMENT_LABEL_ADMIN_TEMPLATE])
  })

  it("sends nothing for a fulfillment that is not a Skydropx shipment (store pickup)", () => {
    expect(
      buildShipmentEmails(order({}), "ful_1", ["owner@mandi.mx"], { notifyCustomer: true })
    ).toEqual([])
  })

  it("sends nothing when the fulfillment is not on the order", () => {
    expect(
      buildShipmentEmails(order(ready), "ful_missing", ["owner@mandi.mx"], { notifyCustomer: true })
    ).toEqual([])
  })
})
