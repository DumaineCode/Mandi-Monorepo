/**
 * Carrier allowlist rules — the ONE place they live for the backend bundle
 * (design §4 row A1).
 *
 * ZERO IMPORTS, on purpose (design D2 / §0.1). `apps/backend/tsconfig.json`
 * excludes `src/admin`, which is a separate Vite bundle, so the admin form model
 * carries its own copy of the canonicaliser pinned by a contract test. Keeping
 * this module import-free is what makes that duplication collapsible later.
 *
 * Five exports rather than one normaliser, because five callers need DIFFERENT
 * behaviour on the same input (§9.10): the seed needs `undefined` when nothing
 * survives, the upsert schema needs the violations rather than a repaired value,
 * the projection needs sorting only, and the quote path needs a guard.
 *
 * NO carrier vocabulary is defined here, ever (spec A5 / R11). Format rules are
 * account-independent and therefore shippable; membership rules are not.
 */

/** The single string literal for the stored/validated field name. */
export const ALLOWED_CARRIERS_FIELD = "allowedCarriers"

export type CarrierTokenRule = "empty" | "lowercase" | "untrimmed" | "duplicate"

export interface CarrierTokenViolation {
  /** Position in the submitted list — the only identifier an empty entry has. */
  index: number
  /** The offending entry, exactly as submitted. */
  entry: string
  rule: CarrierTokenRule
  /** Operator-facing text naming the entry and the rule it broke (spec A2). */
  message: string
}

/** Sorts ascending without mutating the input. */
export function sortCarrierTokens(tokens: readonly string[]): string[] {
  return [...tokens].sort()
}

/**
 * trim → lowercase → drop empty → de-duplicate → sort.
 *
 * A stored value is "canonical" exactly when it is byte-identical to its own
 * result here — which is what `activeAllowlist` checks at read time (D11).
 */
export function canonicalizeCarrierTokens(tokens: readonly string[]): string[] {
  const unique = new Set<string>()
  for (const token of tokens) {
    const canonical = token.trim().toLowerCase()
    if (canonical.length > 0) {
      unique.add(canonical)
    }
  }
  return sortCarrierTokens([...unique])
}

/**
 * Splits an operator/env CSV into a canonical list. Returns `undefined` — never
 * `[]` — when nothing survives (D6): `[]` would make the seed persist an empty
 * array, and spec A4 requires "absent", the only shape byte-identical to a row
 * that never had the key.
 */
export function parseCarrierCsv(raw: string): string[] | undefined {
  const tokens = canonicalizeCarrierTokens(raw.split(","))
  return tokens.length > 0 ? tokens : undefined
}

/**
 * Collects EVERY format violation, not just the first (D8), so a hostile paste
 * takes one save to diagnose instead of one save per problem.
 *
 * Order is deliberately NOT policed: sorting is normalised at the write path, so
 * a `curl` or seed writer never 400s on a correct-but-unsorted list (spec A3).
 */
export function findCarrierTokenViolations(
  tokens: readonly string[]
): CarrierTokenViolation[] {
  const violations: CarrierTokenViolation[] = []
  const seen = new Set<string>()

  tokens.forEach((entry, index) => {
    const at = `${ALLOWED_CARRIERS_FIELD}[${index}]`

    if (entry.trim().length === 0) {
      violations.push({
        index,
        entry,
        rule: "empty",
        message: `${at} must not be empty.`,
      })
      return
    }

    if (entry !== entry.toLowerCase()) {
      violations.push({
        index,
        entry,
        rule: "lowercase",
        message: `${at} "${entry}" must be lowercase — Skydropx matches carrier tokens exactly.`,
      })
    }

    if (entry !== entry.trim()) {
      violations.push({
        index,
        entry,
        rule: "untrimmed",
        message: `${at} "${entry}" must not have leading or trailing whitespace — Skydropx does not trim.`,
      })
    }

    if (seen.has(entry)) {
      violations.push({
        index,
        entry,
        rule: "duplicate",
        message: `${at} "${entry}" is a duplicate entry.`,
      })
    }

    seen.add(entry)
  })

  return violations
}

/**
 * Read-time fail-open guard (D11). Returns the stored list ONLY when it is
 * byte-identical to its own canonical form; otherwise `undefined`, meaning "no
 * restriction" — today's behaviour.
 *
 * It is a GUARD, not a transform: it never repairs and never partially sends.
 * `MEASURED` C1 Q3/P13 — an uppercased or untrimmed token is accepted by
 * Skydropx with HTTP 201 and an EMPTY rates array in ~0.4s, i.e. a silent total
 * checkout outage. Declining to send such a list degrades to unrestricted
 * quoting instead, the same class of degradation the module already chooses on
 * every other credential-resolution failure.
 *
 * The upsert schema is not the only writer (hand-written rows, the seed, revert
 * orphans), so this validates the VALUE rather than trusting the path. Note the
 * deliberate asymmetry with `findCarrierTokenViolations`: loud at write time,
 * where a human is watching; quiet on the checkout hot path, where a throw costs
 * sales.
 */
export function activeAllowlist(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    return undefined
  }
  // `Array.from` FIRST, because `Array.prototype.every` SKIPS holes while the
  // canonicaliser's `for…of` does not: a sparse array would pass the element
  // check untouched and then hit `.trim()` on `undefined`. Materialising holes
  // as `undefined` makes them fail that check like any other non-string, so the
  // guard degrades instead of throwing.
  const entries: unknown[] = Array.from(value)
  if (!entries.every((entry) => typeof entry === "string")) {
    return undefined
  }

  // `Array.from` above already produced an owned array. That matters twice
  // over: the value handed in is the one living inside
  // `CredentialResolver.cache_` for the whole TTL, so returning it live would
  // let a `.sort()`/`.push()` downstream rewrite the credential set for every
  // later request in that window.
  const tokens = entries as string[]
  const canonical = canonicalizeCarrierTokens(tokens)
  if (canonical.length !== tokens.length) {
    return undefined
  }

  return tokens.every((token, index) => token === canonical[index])
    ? tokens
    : undefined
}
