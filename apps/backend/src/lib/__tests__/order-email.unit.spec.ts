import {
  ORDER_EMAIL_FIELDS,
  buildOrderEmailData,
  parseRecipients,
  toAmount,
} from "../order-email"

describe("parseRecipients", () => {
  it("splits, trims and drops empty entries", () => {
    expect(parseRecipients(" a@x.com, ,b@x.com ")).toEqual(["a@x.com", "b@x.com"])
  })

  it("returns an empty list when unset", () => {
    expect(parseRecipients(undefined)).toEqual([])
  })
})

describe("toAmount", () => {
  it("accepts numbers, numeric strings and BigNumber-like objects", () => {
    expect(toAmount(10)).toBe(10)
    expect(toAmount("12.5")).toBe(12.5)
    expect(toAmount({ numeric: 7 })).toBe(7)
    expect(toAmount(undefined)).toBe(0)
  })
})

describe("buildOrderEmailData", () => {
  it("maps a Query order into email data", () => {
    const data = buildOrderEmailData({
      id: "order_1",
      display_id: 5,
      email: "c@x.com",
      currency_code: "mxn",
      total: { numeric: 250 },
      subtotal: 200,
      shipping_total: 50,
      discount_total: 0,
      tax_total: 0,
      items: [
        { title: "Default", product_title: "Jarabe", variant_title: "1 L", quantity: 1, unit_price: 200, total: 200 },
      ],
      shipping_address: { first_name: "Ana", city: "CDMX" },
      shipping_methods: [{ name: "Estándar" }],
    })

    expect(data).toMatchObject({
      id: "order_1",
      display_id: 5,
      email: "c@x.com",
      total: 250,
      items: [{ title: "Jarabe", variant_title: "1 L", quantity: 1, total: 200 }],
      shipping_address: { first_name: "Ana", city: "CDMX" },
      shipping_method: "Estándar",
    })
  })
})

describe("ORDER_EMAIL_FIELDS", () => {
  it("asks for whole items and shipping methods, so quantities and prices are not 0", () => {
    expect(ORDER_EMAIL_FIELDS).toEqual(expect.arrayContaining(["items.*", "shipping_methods.*", "total"]))
    expect(ORDER_EMAIL_FIELDS).not.toContain("items.quantity")
    expect(ORDER_EMAIL_FIELDS).not.toContain("items.unit_price")
  })
})

describe("buildOrderEmailData prices", () => {
  it("uses the products subtotal and falls back to unit price × quantity for a line", () => {
    const data = buildOrderEmailData({
      display_id: 7,
      currency_code: "mxn",
      subtotal: 399,
      item_subtotal: 300,
      total: 399,
      items: [{ product_title: "Jarabe", quantity: 2, unit_price: 150 }],
    })

    expect(data.subtotal).toBe(300)
    expect(data.items[0].total).toBe(300)
  })
})

