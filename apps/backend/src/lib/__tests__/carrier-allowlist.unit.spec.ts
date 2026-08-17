/**
 * TA1 (RED) — carrier allowlist canonicalisation, format rules and the
 * read-time fail-open guard (design §4 row A1; D2, D6, D8, D11).
 *
 * `lib/carrier-allowlist.ts` is the ONE place the carrier token rules live for
 * the backend bundle: the upsert schema, the public-config projection, the seed
 * and (in PR C) the quote path all read from here. It ships NO carrier
 * vocabulary — only format rules, which are account-independent (spec A5, R11).
 * Tokens appearing below are test fixtures, not a shipped option set.
 */
import {
  activeAllowlist,
  ALLOWED_CARRIERS_FIELD,
  canonicalizeCarrierTokens,
  findCarrierTokenViolations,
  parseCarrierCsv,
  sortCarrierTokens,
} from "../carrier-allowlist"

describe("canonicalizeCarrierTokens", () => {
  it("trims, lowercases, drops empties, de-duplicates and sorts", () => {
    expect(
      canonicalizeCarrierTokens(["DHL", " dhl ", "Fedex", "", "estafeta"])
    ).toEqual(["dhl", "estafeta", "fedex"])
  })

  it("yields nothing when every entry is blank (the D6 drop case)", () => {
    // Empty BECAUSE the production rule dropped all five inputs — the sibling
    // test above proves the same function returns a non-empty canonical list.
    expect(canonicalizeCarrierTokens([" ", "", "\t", "\n", "  "])).toEqual([])
  })

  it("does not mutate its input", () => {
    const input = ["Fedex", "dhl"]
    canonicalizeCarrierTokens(input)
    expect(input).toEqual(["Fedex", "dhl"])
  })
})

describe("parseCarrierCsv", () => {
  it("splits a CSV and canonicalises it (trim, lowercase, dedupe, sort)", () => {
    expect(parseCarrierCsv("FEDEX, dhl ,estafeta,dhl")).toEqual([
      "dhl",
      "estafeta",
      "fedex",
    ])
  })

  it("returns undefined — never [] — when nothing survives (D6, design §0.5)", () => {
    // `[]` here would make the seed persist an empty array, which spec A4
    // forbids: absent is the only shape byte-identical to a pre-change row.
    expect(parseCarrierCsv("")).toBeUndefined()
    expect(parseCarrierCsv(" , , ")).toBeUndefined()
  })
})

describe("sortCarrierTokens", () => {
  it("sorts ascending without mutating its input", () => {
    const input = ["fedex", "dhl", "estafeta"]

    expect(sortCarrierTokens(input)).toEqual(["dhl", "estafeta", "fedex"])
    expect(input).toEqual(["fedex", "dhl", "estafeta"])
  })
})

describe("ALLOWED_CARRIERS_FIELD", () => {
  it("is the single string literal for the field name", () => {
    expect(ALLOWED_CARRIERS_FIELD).toBe("allowedCarriers")
  })
})

/**
 * D8 — every violation is collected, not just the first, so a hostile paste
 * takes ONE save to diagnose instead of one save per problem. Each violation
 * must name the offending entry AND the rule it broke (spec A2).
 */
describe("findCarrierTokenViolations", () => {
  it("rejects an uppercase entry, naming it and the lowercase rule", () => {
    const [violation, ...rest] = findCarrierTokenViolations(["DHL"])

    expect(rest).toEqual([])
    expect(violation).toMatchObject({ entry: "DHL", rule: "lowercase" })
    expect(violation.message).toContain("DHL")
    expect(violation.message).toMatch(/lowercase/i)
  })

  it("rejects a mixed-case entry among valid ones, naming only the offender", () => {
    const violations = findCarrierTokenViolations(["dhl", "Fedex"])

    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({ entry: "Fedex", rule: "lowercase" })
    expect(violations[0].message).toContain("Fedex")
  })

  it("rejects an untrimmed entry, naming the trim rule", () => {
    const violations = findCarrierTokenViolations([" dhl "])

    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({ entry: " dhl ", rule: "untrimmed" })
    expect(violations[0].message).toMatch(/whitespace/i)
  })

  it("rejects an empty entry, identifying it by position", () => {
    const violations = findCarrierTokenViolations(["dhl", ""])

    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({ entry: "", rule: "empty", index: 1 })
    // The entry itself names nothing when it is empty — the index must.
    expect(violations[0].message).toContain("[1]")
    expect(violations[0].message).toMatch(/empty/i)
  })

  it("rejects a duplicated entry, naming the token", () => {
    const violations = findCarrierTokenViolations(["dhl", "dhl"])

    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({ entry: "dhl", rule: "duplicate" })
    expect(violations[0].message).toContain("dhl")
    expect(violations[0].message).toMatch(/duplicate/i)
  })

  it("collects EVERY violation in a multi-problem paste, not just the first", () => {
    const violations = findCarrierTokenViolations([
      "DHL",
      " fedex ",
      "",
      "dhl",
      "dhl",
    ])

    expect(violations.map((v) => v.rule)).toEqual([
      "lowercase",
      "untrimmed",
      "empty",
      "duplicate",
    ])
    expect(violations.map((v) => v.index)).toEqual([0, 1, 2, 4])
  })

  it("accepts the merchant's canonical list with no violations", () => {
    // Empty BECAUSE all four rules passed on real input — the seven tests
    // above prove the same function reports violations when they exist.
    expect(findCarrierTokenViolations(["dhl", "estafeta", "fedex"])).toEqual([])
  })

  it("does not police ORDER — sorting is normalised at the write path, not rejected", () => {
    expect(findCarrierTokenViolations(["fedex", "dhl", "estafeta"])).toEqual([])
  })
})

/**
 * D11 — the read-time guard. It NEVER repairs and NEVER partially sends: a
 * value that is not byte-identical to its own canonical form degrades to "no
 * restriction" (today's behaviour) instead of reaching the wire.
 *
 * `MEASURED` C1 Q3/P13: `["DHL"]` and `[" dhl "]` return HTTP 201 with an EMPTY
 * `rates` array in ~0.4s — a silent, total checkout outage. A predicate that
 * admits them is a fail-open label on a fail-closed path.
 */
describe("activeAllowlist", () => {
  it.each([
    ["a bare string", "dhl"],
    ["a number", 42],
    ["null", null],
    ["undefined", undefined],
    ["an empty array", []],
    ["an array with a non-string entry", ["dhl", 7]],
  ])("fails open on %s (F1a — structurally malformed)", (_label, value) => {
    expect(activeAllowlist(value)).toBeUndefined()
  })

  it.each([
    ["uppercase", ["DHL"]],
    ["untrimmed", [" dhl "]],
    ["unsorted", ["fedex", "dhl"]],
    ["duplicated", ["dhl", "dhl"]],
  ])("fails open on a %s stored list (F1b — D11)", (_label, value) => {
    expect(activeAllowlist(value)).toBeUndefined()
  })

  it("returns a canonical list verbatim, by reference, never repaired", () => {
    const stored = ["dhl", "estafeta", "fedex"]

    // `toBe`, not `toEqual`: proving the SAME array comes back is what proves
    // the guard did not rewrite merchant intent (spec C1, amended in r2).
    expect(activeAllowlist(stored)).toBe(stored)
  })

  it("returns a single-entry canonical list", () => {
    expect(activeAllowlist(["estafeta"])).toEqual(["estafeta"])
  })
})
