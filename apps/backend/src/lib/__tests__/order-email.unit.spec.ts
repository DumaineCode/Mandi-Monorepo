import { buildOrderEmailData, parseRecipients, toAmount } from "../order-email"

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
      display_id: 5,
      email: "c@x.com",
      total: 250,
      items: [{ title: "Jarabe", variant_title: "1 L", quantity: 1, total: 200 }],
      shipping_address: { first_name: "Ana", city: "CDMX" },
      shipping_method: "Estándar",
    })
  })
})
