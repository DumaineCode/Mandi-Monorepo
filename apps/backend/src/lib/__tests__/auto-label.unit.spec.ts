import { planAutoLabel } from "../auto-label"

const paidSkydropxOrder = (overrides: Record<string, unknown> = {}) => ({
  id: "order_1",
  display_id: 12,
  items: [
    { id: "li_1", quantity: 2 },
    { id: "li_2", quantity: 1 },
  ],
  fulfillments: [],
  shipping_methods: [{ data: { id: "skydropx-express" } }],
  payment_collections: [{ payments: [{ captured_at: "2026-12-16T10:00:00Z" }] }],
  ...overrides,
})

describe("planAutoLabel", () => {
  it("creates a fulfillment with every item of a paid Skydropx order", () => {
    expect(planAutoLabel(paidSkydropxOrder())).toEqual({
      action: "create",
      category: "express",
      items: [
        { id: "li_1", quantity: 2 },
        { id: "li_2", quantity: 1 },
      ],
    })
  })

  it("buys standard labels too", () => {
    const plan = planAutoLabel(
      paidSkydropxOrder({ shipping_methods: [{ data: { id: "skydropx-standard" } }] })
    )
    expect(plan).toMatchObject({ action: "create", category: "standard" })
  })

  it("skips an order that already has a fulfillment, so a label is never bought twice", () => {
    expect(planAutoLabel(paidSkydropxOrder({ fulfillments: [{ id: "ful_1" }] }))).toEqual({
      action: "skip",
      reason: "already-fulfilled",
    })
  })

  it("skips store pickup and any other non-Skydropx shipping method", () => {
    expect(
      planAutoLabel(paidSkydropxOrder({ shipping_methods: [{ data: { id: "manual-fulfillment" } }] }))
    ).toEqual({ action: "skip", reason: "not-skydropx" })
    expect(planAutoLabel(paidSkydropxOrder({ shipping_methods: [{ data: null }] }))).toEqual({
      action: "skip",
      reason: "not-skydropx",
    })
  })

  it("skips an order whose payment is not captured yet", () => {
    expect(
      planAutoLabel(
        paidSkydropxOrder({ payment_collections: [{ payments: [{ captured_at: null }] }] })
      )
    ).toEqual({ action: "skip", reason: "not-paid" })
    expect(planAutoLabel(paidSkydropxOrder({ payment_collections: [] }))).toEqual({
      action: "skip",
      reason: "not-paid",
    })
  })

  it("leaves out items that do not require shipping", () => {
    const plan = planAutoLabel(
      paidSkydropxOrder({
        items: [
          { id: "li_1", quantity: 2, requires_shipping: true },
          { id: "li_gift", quantity: 1, requires_shipping: false },
        ],
      })
    )
    expect(plan).toMatchObject({ action: "create", items: [{ id: "li_1", quantity: 2 }] })
  })

  it("skips an order with nothing to ship", () => {
    expect(planAutoLabel(paidSkydropxOrder({ items: [{ id: "li_1", quantity: 0 }] }))).toEqual({
      action: "skip",
      reason: "no-items",
    })
  })
})
