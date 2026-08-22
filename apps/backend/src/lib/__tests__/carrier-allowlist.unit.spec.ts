/**
 * TA1 (RED) — carrier allowlist canonicalisation, format rules and the
 * read-time fail-open guard (design §4 row A1; D2, D6, D8, D11).
 *
 * Carrier tokens below are test fixtures, never a shipped option set (R11).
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
    const input = ["DHL", " dhl ", "Fedex", "", "estafeta"]

    expect(canonicalizeCarrierTokens(input)).toEqual([
      "dhl",
      "estafeta",
      "fedex",
    ])
    expect(input).toEqual(["DHL", " dhl ", "Fedex", "", "estafeta"])
  })

  it("yields nothing when every entry is blank (the D6 drop case)", () => {
    // Empty BECAUSE the rule dropped all five inputs — the sibling test above
    // proves the same function returns a non-empty canonical list.
    expect(canonicalizeCarrierTokens([" ", "", "\t", "\n", "  "])).toEqual([])
  })

  it("drops a token carrying a character outside the token charset", () => {
    // The seed's CSV path has no validation layer, so this drop is the only
    // thing between an invisible character and a stored token. Dropping (rather
    // than keeping) is also what lets `activeAllowlist` notice the length
    // mismatch and fail open instead of shipping a narrowed list.
    expect(
      canonicalizeCarrierTokens(["dhl", "dhl\u200b", "fedex"])
    ).toEqual(["dhl", "fedex"])
  })
})

describe("parseCarrierCsv", () => {
  it("splits a CSV and canonicalises it", () => {
    expect(parseCarrierCsv("FEDEX, dhl ,estafeta,dhl")).toEqual([
      "dhl",
      "estafeta",
      "fedex",
    ])
  })

  it("returns undefined — never [] — when nothing survives (D6)", () => {
    // `[]` would make the seed persist an empty array; spec A4 requires absent,
    // the only shape byte-identical to a row that never had the key.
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

it("exposes ALLOWED_CARRIERS_FIELD as the single field-name literal", () => {
  expect(ALLOWED_CARRIERS_FIELD).toBe("allowedCarriers")
})

/**
 * D8 — every violation is collected, not just the first, so a hostile paste
 * takes ONE save to diagnose. Each violation names the offending entry AND the
 * rule it broke; an empty entry names nothing, so its index must (spec A2).
 */
describe("findCarrierTokenViolations", () => {
  it.each([
    ["uppercase", ["DHL"], "lowercase", /lowercase/i, "DHL"],
    ["mixed case among valid", ["dhl", "Fedex"], "lowercase", /lowercase/i, "Fedex"],
    ["untrimmed", [" dhl "], "untrimmed", /whitespace/i, "allowedCarriers[0]"],
    ["empty string", ["dhl", ""], "empty", /empty/i, "allowedCarriers[1]"],
    ["duplicate", ["dhl", "dhl"], "duplicate", /duplicate/i, "dhl"],
    // Confusables. Each of the three below survives trim + lowercase + the
    // duplicate check untouched, so before the charset rule they stored
    // "canonical" and narrowed the merchant's carrier set invisibly and
    // permanently (Skydropx drops an unknown token silently — C1 Q5).
    // The expected substring is the ESCAPED form: an error message that
    // reprints an invisible character is not an error message.
    ["zero-width space", ["dhl\u200b"], "charset", /only lowercase/i, "\\u200b"],
    ["Cyrillic lookalike", ["dh\u0430"], "charset", /only lowercase/i, "\\u0430"],
    ["internal space", ["dhl fedex"], "charset", /only lowercase/i, "dhl fedex"],
  ])(
    "rejects a %s entry, naming it and the rule",
    (_label, tokens, rule, rulePattern, named) => {
      const violations = findCarrierTokenViolations(tokens as string[])

      expect(violations).toHaveLength(1)
      expect(violations[0].rule).toBe(rule)
      expect(violations[0].message).toContain(named as string)
      expect(violations[0].message).toMatch(rulePattern as RegExp)
    }
  )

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

  it("rejects BOTH halves of an NFC/NFD pair that looks like one token", () => {
    // The two render identically and are distinct strings, so the duplicate
    // rule cannot see them and the list would store two tokens for one carrier.
    const violations = findCarrierTokenViolations(["caf\u00e9", "cafe\u0301"])

    expect(violations.map((v) => v.rule)).toEqual(["charset", "charset"])
    expect(violations.map((v) => v.index)).toEqual([0, 1])
  })

  it("accepts a canonical list, and does not police ORDER", () => {
    // Empty BECAUSE all four rules passed on real input — the cases above prove
    // the same function reports violations when they exist. Sorting is
    // normalised at the write path, so an unsorted list must not be rejected.
    expect(findCarrierTokenViolations(["dhl", "estafeta", "fedex"])).toEqual([])
    expect(findCarrierTokenViolations(["fedex", "dhl", "estafeta"])).toEqual([])
    // Real token SHAPES observed in C1 — underscores and long runs are legal.
    // The charset rule must never be narrower than the vocabulary this module
    // deliberately refuses to define (R11).
    expect(
      findCarrierTokenViolations(["coordi_mx", "ninetynineminutes"])
    ).toEqual([])
  })
})

/**
 * D11 — the read-time guard NEVER repairs and NEVER partially sends. A value
 * that is not byte-identical to its own canonical form degrades to "no
 * restriction" (today's behaviour) instead of reaching the wire.
 *
 * `MEASURED` C1 Q3/P13: `["DHL"]` and `[" dhl "]` return HTTP 201 with an EMPTY
 * rates array in ~0.4s — a silent, total checkout outage. A predicate that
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
    ["an uppercase list", ["DHL"]],
    ["an untrimmed list", [" dhl "]],
    ["an unsorted list", ["fedex", "dhl"]],
    ["a duplicated list", ["dhl", "dhl"]],
    ["a list carrying a zero-width space", ["dhl\u200b"]],
    ["a list carrying a Cyrillic lookalike", ["dh\u0430"]],
  ])("fails open on %s", (_label, value) => {
    expect(activeAllowlist(value)).toBeUndefined()
  })

  it("fails open on a sparse array instead of throwing", () => {
    // `Array.prototype.every` SKIPS holes; the canonicaliser's `for…of` does
    // not, so a hole reaches `.trim()` on `undefined` and the guard throws.
    // A function whose entire contract is "never throws, always degrades to
    // unrestricted" must not be the thing that throws. Unreachable from the DB
    // today — `JSON.parse` yields no holes — so this is defence in depth for a
    // hand-built or programmatically assembled value.
    const sparse = ["dhl"]
    sparse[3] = "fedex"

    expect(() => activeAllowlist(sparse)).not.toThrow()
    expect(activeAllowlist(sparse)).toBeUndefined()
  })

  it("returns a canonical list verbatim, never repaired", () => {
    const stored = ["dhl", "estafeta", "fedex"]

    // `toEqual`, not `toBe`: equality is what proves the guard did not rewrite
    // merchant intent (spec C1, amended in r2). Identity is deliberately NOT
    // pinned — see the copy test below for why returning `stored` is unsafe.
    expect(activeAllowlist(stored)).toEqual(stored)
    expect(activeAllowlist(["estafeta"])).toEqual(["estafeta"])
  })

  it("returns a COPY, so a caller cannot mutate the cached credential set", () => {
    // The value handed in lives inside `CredentialResolver.cache_` for the
    // whole TTL — `mergeResolvedConfig` shallow-spreads `public_config`, so the
    // array is shared. Returning it live would let one caller's `.sort()`,
    // `.push()` or `.splice()` rewrite the allowlist for every later request in
    // that window.
    const stored = ["dhl", "estafeta", "fedex"]

    const active = activeAllowlist(stored)
    expect(active).not.toBe(stored)

    active!.push("mutated-by-caller")
    expect(stored).toEqual(["dhl", "estafeta", "fedex"])
    expect(activeAllowlist(stored)).toEqual(["dhl", "estafeta", "fedex"])
  })
})
