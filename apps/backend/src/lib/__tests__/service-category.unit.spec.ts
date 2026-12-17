import {
  activeServiceList,
  canonicalizeServiceTokens,
  categoryForOption,
  findServiceTokenViolations,
  keepRateForCategory,
} from "../service-category"

const rate = (provider: string, code?: string) => ({
  provider_name: provider,
  provider_service_code: code,
})

describe("service category tokens", () => {
  it("canonicalises to trimmed, lowercase, de-duplicated, sorted carrier:service tokens", () => {
    expect(
      canonicalizeServiceTokens([" FedEx:Standard_Overnight ", "dhl:express", "dhl:express"])
    ).toEqual(["dhl:express", "fedex:standard_overnight"])
  })

  it("drops tokens without a carrier:service shape", () => {
    expect(canonicalizeServiceTokens(["dhl", "dhl express", "dhl:", ":express", "dhl:express"])).toEqual([
      "dhl:express",
    ])
  })

  it("reports every malformed token with its position", () => {
    const messages = findServiceTokenViolations(["dhl:express", "dhl express", ""]).map(
      (v) => v.index
    )
    expect(messages).toEqual([1, 2])
  })

  it("accepts a valid list with no violations", () => {
    expect(findServiceTokenViolations(["dhl:express", "FedEx:Standard_Overnight"])).toEqual([])
  })

  it("reads a stored list only when it is already canonical, otherwise treats it as unset", () => {
    expect(activeServiceList(["dhl:express", "fedex:standard_overnight"])).toEqual([
      "dhl:express",
      "fedex:standard_overnight",
    ])
    expect(activeServiceList(["DHL:express"])).toBeUndefined()
    expect(activeServiceList([])).toBeUndefined()
    expect(activeServiceList("dhl:express")).toBeUndefined()
    expect(activeServiceList(undefined)).toBeUndefined()
  })
})

describe("categoryForOption", () => {
  it("maps the two Skydropx option ids and rejects anything else", () => {
    expect(categoryForOption("skydropx-standard")).toBe("standard")
    expect(categoryForOption("skydropx-express")).toBe("express")
    expect(categoryForOption("other")).toBeUndefined()
    expect(categoryForOption(undefined)).toBeUndefined()
  })
})

describe("keepRateForCategory", () => {
  const lists = {
    standard: ["dhl:standard"],
    express: ["dhl:express", "fedex:standard_overnight"],
  }

  it("express keeps only rates on the express list, matching case-insensitively", () => {
    const keep = keepRateForCategory("express", lists)
    expect(keep(rate("DHL", "Express"))).toBe(true)
    expect(keep(rate("fedex", "standard_overnight"))).toBe(true)
    expect(keep(rate("dhl", "standard"))).toBe(false)
  })

  it("standard keeps only rates on the standard list when one is configured", () => {
    const keep = keepRateForCategory("standard", lists)
    expect(keep(rate("dhl", "standard"))).toBe(true)
    expect(keep(rate("fedex", "fedex_ground"))).toBe(false)
  })

  it("standard keeps every rate that is not express when no standard list is configured", () => {
    const keep = keepRateForCategory("standard", { express: lists.express })
    expect(keep(rate("fedex", "fedex_ground"))).toBe(true)
    expect(keep(rate("dhl", "express"))).toBe(false)
  })

  it("standard keeps every rate when nothing is configured (pre-change behavior)", () => {
    const keep = keepRateForCategory("standard", {})
    expect(keep(rate("dhl", "express"))).toBe(true)
  })

  it("express keeps nothing when no express list is configured", () => {
    const keep = keepRateForCategory("express", {})
    expect(keep(rate("dhl", "express"))).toBe(false)
  })

  it("never matches a rate that has no service code", () => {
    expect(keepRateForCategory("express", lists)(rate("dhl"))).toBe(false)
    expect(keepRateForCategory("standard", lists)(rate("dhl"))).toBe(false)
  })
})
