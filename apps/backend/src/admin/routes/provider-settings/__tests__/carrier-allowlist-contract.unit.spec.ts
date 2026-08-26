/**
 * Cross-layer contract for the carrier allowlist — three write paths, one
 * shared input table (design §6.6 / M-3).
 *
 * The rule that turns operator text into a stored list exists in THREE places
 * that no single unit test would otherwise compare:
 *
 *   1. `form-model.canonicalizeCarrierInput` — the ADMIN bundle. `tsconfig`
 *      excludes `src/admin` and Vite builds it separately (design D2 / §0.1),
 *      so the admin cannot import `src/lib/carrier-allowlist`. Drift between
 *      the two copies is invisible to every other test and would only surface
 *      at `medusa build` — or, worse, not at all.
 *   2. `skydropxUpsertSchema` — the HTTP write path.
 *   3. `parseCarrierCsv` — the SEED, which bypasses every validation layer:
 *      `seedFromEnv` → `buildPublicConfig` → `prepareProviderSettingRow` →
 *      `createProviderSettings` never touches the schema, `api/middlewares.ts`,
 *      or the workflow. It writes `public_config` directly.
 *
 * Leg 3 exists specifically because of (3). The read-time guard (D11) already
 * stops a non-canonical seeded list from reaching the wire — but it degrades it
 * to "no restriction", SILENTLY. So without leg 3 the residual failure is not
 * an outage, it is a LIE: the operator sets `SKYDROPX_ALLOWED_CARRIERS`, the
 * deploy reports success, and the store quotes every carrier forever while the
 * env var says otherwise. D11 stops the outage; leg 3 stops the lie.
 *
 * ALL THREE LEGS RUN OVER THE SAME `describe.each` TABLE. That is the property
 * that makes the pin worth its lines: a hostile CSV added once hardens three
 * paths. Precedent in this folder: `origin-contract.unit.spec.ts`.
 *
 * Carrier tokens appear here as test data, which R11 explicitly permits — the
 * requirement forbids a vocabulary in PRODUCTION source (constants, enums,
 * unions, validation sets, option lists), not the characters existing.
 */
import {
  canonicalizeCarrierTokens,
  parseCarrierCsv,
} from "../../../../lib/carrier-allowlist"
import { skydropxUpsertSchema } from "../../../../workflows/steps/validate-provider-payload"
import {
  PROVIDER_FORMS,
  buildTestCandidate,
  buildUpsertBody,
  canonicalizeCarrierInput,
  type ProviderFormState,
} from "../form-model"

/**
 * The shared hostile-input table. The last four are the confusables PR A's
 * charset rule was written for: each one survives trim, lowercase and the
 * duplicate check untouched, so before that rule they stored as "canonical"
 * and narrowed the merchant's carrier set invisibly and permanently — Skydropx
 * drops an unrecognised token silently and quotes the rest (MEASURED, C1 Q5).
 */
const CARRIER_CSV_CASES: ReadonlyArray<readonly [string, string]> = [
  ["a plain three-carrier list", "dhl, fedex, estafeta"],
  ["an unsorted list", "fedex,estafeta,dhl"],
  ["uppercase, padding, duplicates and a hole", "DHL, dhl , Fedex,,estafeta"],
  ["an empty string", ""],
  ["separators and whitespace only", " , , "],
  ["underscore and long tokens", "coordi_mx, ninetynineminutes"],
  ["a zero-width space (U+200B)", "dhl\u200b, fedex"],
  ["a Cyrillic lookalike (U+0430)", "dh\u0430, fedex"],
  ["an NFC/NFD pair", "caf\u00e9, cafe\u0301, dhl"],
  ["an internal space", "dhl fedex, estafeta"],
]

/** A complete, otherwise-valid skydropx form carrying `entered` in the field. */
const skydropxForm = (entered: string): ProviderFormState => ({
  mode: "sandbox",
  isEnabled: true,
  values: {
    originZip: "01000",
    originEmail: "ops@mandi.mx",
    clientId: "cid_abc",
    clientSecret: "csecret_abcdefgh",
    allowedCarriers: entered,
  },
  booleans: { taxInclusive: false },
})

/** The minimum body the schema accepts, with no allowlist of its own. */
const validBase = {
  mode: "sandbox" as const,
  originZip: "01000",
  clientId: "cid_abc",
  clientSecret: "csecret_abcdefgh",
}

describe.each(CARRIER_CSV_CASES)(
  "carrier allowlist contract — %s",
  (_label, csv) => {
    /**
     * LEG 1 — bundle-boundary drift. The admin copy must agree with the backend
     * rule on every input, or the form writes a value the module then refuses
     * to send (D11 falls open) with nothing anywhere reporting why.
     */
    it("leg 1: the admin copy agrees with the backend canonicaliser", () => {
      const fromAdmin = canonicalizeCarrierInput(csv)
      const fromBackend = canonicalizeCarrierTokens(csv.split(","))

      expect(fromAdmin).toEqual(fromBackend)
      // Not a mutual tautology: both sides must also BE canonical, so two
      // copies that drifted in the same direction still fail here.
      expect(fromAdmin).toEqual(canonicalizeCarrierTokens(fromAdmin))
      expect(fromAdmin).toEqual([...fromAdmin].sort())
      expect(new Set(fromAdmin).size).toBe(fromAdmin.length)
    })

    /**
     * LEG 2 — a form that can emit a value its own schema rejects. Both form
     * outputs are covered, because `buildTestCandidate` feeds the same
     * validation on the test-connection path.
     */
    it("leg 2: both form outputs parse clean against the upsert schema", () => {
      const { body } = buildUpsertBody(PROVIDER_FORMS.skydropx, null, skydropxForm(csv))
      const candidate = buildTestCandidate(PROVIDER_FORMS.skydropx, skydropxForm(csv))

      expect(skydropxUpsertSchema.safeParse(body).success).toBe(true)
      expect(skydropxUpsertSchema.safeParse(candidate).success).toBe(true)
      // The form must never emit `[]`; spec A4 requires the key ABSENT when
      // nothing survives, which is the only shape a never-configured row has.
      expect(body.allowedCarriers).not.toEqual([])
      expect(candidate.allowedCarriers).not.toEqual([])
    })

    /**
     * LEG 3 (M-3) — the seed. It never reaches the schema at runtime, so this
     * is the ONLY place the two are compared. See the header note on why the
     * failure this catches is a lie rather than an outage.
     */
    it("leg 3: the seed's parsed value parses clean against the upsert schema", () => {
      const seeded = parseCarrierCsv(csv)

      expect(
        skydropxUpsertSchema.safeParse({ ...validBase, allowedCarriers: seeded })
          .success
      ).toBe(true)
      // `undefined`, never `[]` (design D6) — `[]` would make the seed persist
      // an empty array where spec A4 requires the key absent.
      expect(seeded === undefined || seeded.length > 0).toBe(true)
    })

    /**
     * All three paths must land on the SAME list, not merely on three lists
     * their own schema tolerates. This is what makes "one rule, three writers"
     * a fact rather than a hope.
     */
    it("all three write paths agree on the resulting list", () => {
      const { body } = buildUpsertBody(PROVIDER_FORMS.skydropx, null, skydropxForm(csv))
      const fromForm = (body.allowedCarriers as string[] | undefined) ?? undefined

      expect(fromForm).toEqual(parseCarrierCsv(csv))
    })
  }
)

/**
 * Non-vacuity guard for the table above. Several rows canonicalise to nothing
 * by design, so the per-case assertions must not be passing merely because
 * every input is empty. At least one case has to produce a real list.
 */
describe("contract table sanity", () => {
  it("contains cases that produce a non-empty canonical list", () => {
    const nonEmpty = CARRIER_CSV_CASES.map(([, csv]) =>
      canonicalizeCarrierInput(csv)
    ).filter((tokens) => tokens.length > 0)

    expect(nonEmpty.length).toBeGreaterThanOrEqual(6)
    expect(canonicalizeCarrierInput("DHL, dhl , Fedex,,estafeta")).toEqual([
      "dhl",
      "estafeta",
      "fedex",
    ])
  })
})
