# Provider Settings — Delta

Change: `skydropx-carrier-allowlist` · Slice **A** · Scope: `apps/backend` only.
Inputs: [`proposal.md`](../../proposal.md) (§2 as amended by the A+C cut), [`c1-carrier-vocabulary.md`](../../c1-carrier-vocabulary.md) (measurement gate).
Tree: `main` @ `b84602a` — every `file:line` below re-verified against the working tree in this session.

## Baseline

`openspec/specs/` does not exist in this repo. The de-facto current spec for this domain is
`openspec/changes/admin-provider-settings/specs/provider-settings/spec.md`. Every requirement below is
`ADDED`: this change introduces new behaviour and does not make any existing requirement false, so no
`MODIFIED` block is needed and none is written.

## Conventions

| Class | Meaning |
|---|---|
| `AUTO` | Verifiable by `pnpm --filter @dtc/backend test:unit` (jest, `testEnvironment: "node"`, `moduleFileExtensions: ["js","ts","json"]`, `**/src/**/__tests__/**/*.unit.spec.ts`). |
| `MANUAL QA` | **No node-runnable runner can collect it.** `.tsx` is structurally uncollectable — the jest config lists no `tsx` extension. Requires a written script executed by a human against a running admin. |
| `MEASURED` | Observed in C1 against Skydropx sandbox. |
| `INFERRED` | Reasoning from measured rows + current code. Never presented as observation. |

Terminology used throughout: **allowlist** = the ordered, canonical `string[]` stored at
`public_config.allowedCarriers` for provider `skydropx`. **Carrier token** = one entry of that list.

---

## ADDED Requirements

### Requirement: Skydropx Carrier Allowlist Is a Stored, Non-Secret, Admin-Audience List

The system MUST persist an optional `allowedCarriers` list of carrier tokens for the `skydropx` provider
inside the existing `public_config` JSON column (`modules/provider-settings/models/provider-setting.ts:25`).
It MUST be **one global list for the whole store** — there MUST be no per-region, per-zone, per-product, or
per-shipping-option variant.

The field MUST be treated as non-secret (`PROVIDER_PUBLIC_FIELDS.skydropx`,
`workflows/steps/validate-provider-payload.ts:104-113`) and MUST NOT appear in `PROVIDER_SECRET_FIELDS`
(`:86-91`) — a secret field is made mandatory again on every mode switch (`:167-186`), which would break
saves for every merchant who never sets an allowlist.

"Non-secret" is not "publicly servable". The field MUST NOT be served by the public store config endpoint
(`api/store/provider-config/`). Its audience is the admin only.

No database migration is permitted: the field reuses the existing JSON column, and `public_config` is
rebuilt from scratch on every upsert (`validate-provider-payload.ts:188-193`).

`AUTO`

#### Scenario: Allowlist round-trips through save and resolve

- GIVEN an admin saves skydropx settings including `allowedCarriers: ["dhl","estafeta","fedex"]`
- WHEN the stored row's `public_config` is read back and resolved credentials are requested
- THEN `public_config.allowedCarriers` equals `["dhl","estafeta","fedex"]`
- AND the resolved config exposes the same value on the skydropx config shape

#### Scenario: The allowlist is never encrypted and never mandatory

- GIVEN a stored skydropx row with an allowlist and mode `sandbox`
- WHEN the admin switches the form to `production` and re-enters both secrets
- THEN the save succeeds without the allowlist being re-entered
- AND `encrypted_secrets` contains no carrier token

#### Scenario: The allowlist never reaches the storefront

- GIVEN skydropx is configured with an allowlist
- WHEN the public store provider-config endpoint responds
- THEN the response body contains no `allowedCarriers` key and no carrier token

---

### Requirement: Carrier Token Format Is Validated at the Upsert Boundary

Skydropx matching is **exact-string, lowercase-only, and untrimmed** (`MEASURED`, C1 Q3: `"DHL"`, `"Dhl"`,
`"FEDEX"`, `"Fedex"` and `" dhl "` are all rejected by the carrier as unknown tokens, each returning HTTP
201 with `rates: []` in ~0.4–0.55s). A malformed token is therefore not a cosmetic defect — it is a silent,
fast, error-free checkout outage. Format validation is consequently a hard requirement, not hygiene.

The skydropx upsert schema (`workflows/steps/validate-provider-payload.ts:44-71`) MUST reject a save when
any of the following holds, and the rejection MUST name the offending entry and the rule it broke:

| Rule | Rejected input | Why |
|---|---|---|
| Each entry MUST be lowercase | `"DHL"`, `"Dhl"` | `MEASURED` C1 P3/P4 — behaves as a completely unknown carrier |
| Each entry MUST equal its own trimmed value | `" dhl "` | `MEASURED` C1 P13 — the server does not trim |
| Each entry MUST be non-empty | `""` | An empty token can only ever be `not_found` |
| The list MUST contain no duplicate entries | `["dhl","dhl"]` | Fragments the fingerprint for no behavioural gain |

Both HTTP body schemas MUST accept the field (`api/middlewares.ts` — `UpsertProviderSettingsBody` `:29-57`
and `TestProviderConnectionBody` `:74-102`). `validateAndTransformBody` forces `.strict()` on the body schema
(`api/middlewares.ts:21-27`); omitting the field from either schema makes the entire skydropx save fail with
"Unrecognized fields". The two schemas MUST NOT diverge in what they accept.

`AUTO`

#### Scenario: Uppercase token is rejected

- GIVEN an upsert body with `allowedCarriers: ["DHL"]`
- WHEN the skydropx payload is validated
- THEN the save is rejected with an `INVALID_DATA` error naming `DHL` and stating that tokens must be lowercase
- AND no row is written or modified

#### Scenario: Mixed-case token is rejected

- GIVEN an upsert body with `allowedCarriers: ["dhl","Fedex"]`
- WHEN the skydropx payload is validated
- THEN the save is rejected with an error naming `Fedex`
- AND the previously stored settings remain unchanged and active

#### Scenario: Untrimmed token is rejected

- GIVEN an upsert body with `allowedCarriers: [" dhl "]`
- WHEN the skydropx payload is validated
- THEN the save is rejected with an error naming the untrimmed entry

#### Scenario: Empty-string entry is rejected

- GIVEN an upsert body with `allowedCarriers: ["dhl",""]`
- WHEN the skydropx payload is validated
- THEN the save is rejected with an error identifying the empty entry

#### Scenario: Duplicate entries are rejected

- GIVEN an upsert body with `allowedCarriers: ["dhl","dhl"]`
- WHEN the skydropx payload is validated
- THEN the save is rejected with an error naming the duplicated token

#### Scenario: The merchant's list is accepted

- GIVEN an upsert body with `allowedCarriers: ["dhl","estafeta","fedex"]`
- WHEN the skydropx payload is validated
- THEN the save succeeds and `public_config.allowedCarriers` is persisted

#### Scenario: Both HTTP schemas accept the field symmetrically

- GIVEN a request body carrying `allowedCarriers`
- WHEN it is validated against the upsert body schema, and separately against the test-connection body schema
- THEN neither rejects it as an unrecognized field
- AND a value accepted by one is accepted by the other

---

### Requirement: The Stored Allowlist Is Canonically Ordered

The persisted allowlist MUST be sorted in ascending lexicographic order at the single write path
(`validate-provider-payload.ts:188-193`), regardless of the order the client sent. Ordering MUST NOT cause
a rejection — it is normalized, not policed, so a `curl` or seed writer cannot accidentally 400 on a
correct list.

Canonical order is a **correctness** concern, not cosmetics: `credentialFingerprint`
(`lib/provider-credentials.ts:111-119`) hashes every key of the resolved config, and `getClient_`
(`modules/skydropx-fulfillment/service.ts:761-774`) re-keys its client cache on that hash. Two logically
identical lists in different orders would fragment every cache keyed on the fingerprint.

The admin form model MUST additionally canonicalise operator input — trim, lowercase, drop empty entries,
de-duplicate, sort — **once**, before the value can reach the upsert body
(`admin/routes/provider-settings/form-model.ts`, `buildUpsertBody` field loop `:274-283` and
`buildTestCandidate` field loop `:304-315`). Canonicalisation at the form layer is a producer convenience;
the schema rules above remain the enforcement boundary for every other client.

`AUTO`

#### Scenario: Unsorted input is stored sorted

- GIVEN an upsert body with `allowedCarriers: ["fedex","dhl","estafeta"]`
- WHEN the payload is validated and projected into `public_config`
- THEN the stored value is `["dhl","estafeta","fedex"]`

#### Scenario: The admin form cannot emit a value the schema would reject

- GIVEN an operator enters `DHL, dhl , Fedex,,estafeta` in the admin allowlist field
- WHEN the upsert body is built from the form state
- THEN the body carries `allowedCarriers: ["dhl","estafeta","fedex"]`
- AND the same canonicalisation applies to the test-connection candidate

#### Scenario: The allowlist discriminates the credential fingerprint

- GIVEN two resolved skydropx configs identical except for `allowedCarriers`
- WHEN `credentialFingerprint` is computed for each
- THEN the two fingerprints differ

---

### Requirement: Empty or Unset Allowlist Means All Carriers

An absent `allowedCarriers` key MUST mean **no restriction** — every carrier the account can quote.
An `allowedCarriers: []` submitted by any client MUST be treated as "unset": it MUST NOT be written to
`public_config`, so clearing the field returns the row to a state byte-identical to a row that never had one.

This is what makes the change backwards compatible with zero migration risk: every pre-existing
`provider_setting` row has no such key, and MUST keep working untouched. `MEASURED` (C1 Q5b / P10):
`requested_carriers: []` behaves exactly like an omitted key on the wire, so the empty case is known-safe
rather than assumed-safe — but the stored shape is still normalized to "absent" because "absent" is the only
shape that guarantees an unchanged row.

`AUTO`

#### Scenario: A pre-existing row is unaffected

- GIVEN a stored skydropx row saved before this change, with no `allowedCarriers` key
- WHEN credentials are resolved for that provider
- THEN the resolved config has no `allowedCarriers` property
- AND no migration, backfill, or schema change was required to read it

#### Scenario: Clearing the field removes the key

- GIVEN a stored row whose `public_config.allowedCarriers` is `["dhl"]`
- WHEN an upsert arrives with `allowedCarriers: []`
- THEN the save succeeds
- AND the resulting `public_config` contains no `allowedCarriers` key

#### Scenario: Omitting the field preserves nothing and adds nothing

- GIVEN a stored row with no allowlist
- WHEN an upsert omits `allowedCarriers` entirely
- THEN the resulting `public_config` still contains no `allowedCarriers` key

---

### Requirement: Seed Maps the Allowlist From Env Without Shipping a Carrier Vocabulary

The provider-settings seed (`scripts/seed-provider-settings.core.ts`, skydropx entry `:101-126`) MUST accept
the allowlist as an optional environment variable mapped through `publicEnv`, split from a comma-separated
value by a `coerce` function — reusing the mechanism already established for `taxInclusive` (`:121-125`).
The coerced value MUST be canonicalised by the same rules as the admin form (trim, lowercase, drop empties,
de-duplicate, sort). An absent or blank env value MUST produce **no key at all**, not an empty array.

The seed MUST NOT add the allowlist to `requiredEnv` — a deploy with no allowlist configured MUST still seed
skydropx exactly as it does today.

**No carrier vocabulary may be hard-coded anywhere in the codebase** as a constant, enum, union type,
validation set, or option list. C1's 19-token catalogue and 16-token account-enabled set were observed in
**sandbox only** (`sb-pro.skydropx.com`); the production account may enable a different set. Format rules are
account-independent and therefore shippable; membership rules are not.

`AUTO`

#### Scenario: CSV env value is split and canonicalised

- GIVEN the allowlist env var is set to `FEDEX, dhl ,estafeta,dhl`
- WHEN the seed builds the skydropx public config
- THEN it produces `allowedCarriers: ["dhl","estafeta","fedex"]`

#### Scenario: Absent env var seeds no key

- GIVEN the allowlist env var is unset (or set to an empty/whitespace string)
- WHEN the seed runs with a complete skydropx env set
- THEN skydropx is seeded exactly as before and the public config contains no `allowedCarriers` key

#### Scenario: No carrier token is a source constant

- GIVEN the implemented change
- WHEN the backend source is searched for the carrier tokens observed in C1
- THEN no token appears in any constant, enum, union type, validation set, or option list
- AND any token appearing in operator-facing copy is an explicitly labelled example (see the helper-text requirement)

---

### Requirement: Admin Allowlist Field States Its Exact Semantics

The skydropx admin form MUST expose the allowlist as an editable field whose definition lives in
`admin/routes/provider-settings/form-model.ts` (`FieldType` `:17`, `ProviderFormState` `:49-56`,
`PROVIDER_FORMS.skydropx` `:79-155`, `initialFormState` field loop `:196-204`). Presentation logic MUST stay
in the form model so it is node-testable; the panel component (`components/provider-panel.tsx`) MUST remain a
renderer with no allowlist rule of its own.

The field's operator-facing helper text MUST state all of the following (items 1–4 are the original four
semantics; items 5–6 are added by the r2 amendment below):

1. the restriction applies to the **customer checkout quotation only**;
2. the **label purchase is deliberately unrestricted** and may buy from a carrier outside the list;
3. tokens are **lowercase, exact-match, and not trimmed** by the carrier;
4. **empty means all carriers**.

The helper text MAY name the carriers this store currently uses as an **explicitly labelled example**
(e.g. `dhl`, `estafeta`, `fedex`). It MUST NOT present any list as authoritative, exhaustive, or validated,
and MUST NOT be consumed by code as an option set or validation source.

**AMENDED in r2 — the original wording described the opposite of measured behaviour.** This requirement
previously read: *"the helper text MUST also state that a correctly formatted token this Skydropx account does
not recognise will silently produce zero rates."* That is false for the case that actually costs the merchant
money. `MEASURED` (C1 Q5, `c1-carrier-vocabulary.md:20`): Skydropx applies **partial tolerance** — an
unrecognised token is **dropped** and the recognised tokens quote normally. Zero rates occur **only when every
token in the list is unrecognised** (`MEASURED`, C1 Q4/P15, 5 reproductions).

The real failure mode is quieter and worse than the one the original text described. A typo in **one** carrier
produces no error, no broken checkout, and no log — the checkout keeps working, and that carrier simply never
appears again. Since the merchant's entire reason for this feature is free pickup from three specific
carriers, a silently-dropped `estafeta` costs him money **invisibly and permanently**. A merchant warned about
"zero rates" would watch for an outage that never comes and miss the leak that does.

The helper text MUST therefore state, because this change ships **no** membership validation:

5. a correctly formatted token this Skydropx account does not recognise is **silently ignored** — that carrier
   stops appearing in the checkout with no error and no warning; and
6. if **every** token in the list is unrecognised, the checkout gets **no carrier rates at all**.

`AUTO` for the field definition and the helper-text content (assertions against `form-model.ts`).
`MANUAL QA` for rendering, entry, and visual layout in the admin panel — `.tsx` is structurally
uncollectable by the unit runner and MUST NOT be claimed as covered.

**Delivery**: this requirement ships in **PR C**, not PR A. The copy asserts that the restriction applies to
the customer checkout quotation; PR A does not restrict anything. See the `skydropx-fulfillment` delta and
design D12 — the promise and the behaviour ship in the same PR.

#### Scenario: Helper text carries all four semantics

- GIVEN the skydropx provider form definition
- WHEN the allowlist field's helper text is read
- THEN it states checkout-quotation-only scope, unrestricted label purchase, lowercase exact matching, and empty-means-all

#### Scenario: Helper text describes the measured drop behaviour, not a zero-rate outage

- GIVEN the allowlist field's helper text
- WHEN it is read for the unrecognised-token warning
- THEN it states that an unrecognised token is silently ignored and that carrier stops appearing
- AND it states that zero carrier rates occur only when every token in the list is unrecognised
- AND it does NOT claim that a single unrecognised token produces zero rates

#### Scenario: Example tokens are labelled as examples

- GIVEN the allowlist field's helper text names one or more carrier tokens
- WHEN that text is inspected
- THEN each occurrence is presented as an example, not as the set of valid values

#### Scenario: Operator can configure the allowlist end to end — MANUAL QA

- GIVEN a configured skydropx provider in a running admin
- WHEN the operator enters three carriers in the allowlist field and saves
- THEN the panel reports success and re-reads the field showing the canonical list
- AND clearing the field and saving again shows an empty field

---

### Requirement: Allowlist Changes Take Effect Without a Restart

Editing the allowlist MUST become effective for new checkout quotations within the existing propagation
window, with no backend restart, by the mechanism already in place: the upsert workflow invalidates the
credential cache, and the changed resolved config yields a new `credentialFingerprint`
(`lib/provider-credentials.ts:111-119`) which rebuilds the cached Skydropx client (`getClient_`,
`modules/skydropx-fulfillment/service.ts:761-774`).

`INFERRED` (from existing measured behaviour): a rebuilt client discards its cached OAuth token, so the first
quotation after an allowlist edit pays one cold token fetch. This is a one-off per save and is accepted.

`AUTO`

#### Scenario: A saved allowlist reaches the next quotation

- GIVEN skydropx is quoting with no allowlist
- WHEN an admin saves an allowlist
- THEN a quotation issued after the propagation window carries the new restriction
- AND the backend process was not restarted

---

## Accepted Residual Risks (not requirements — recorded for design, verify, and the runbook)

### AR-1 — A well-formed but non-existent carrier token is silently accepted

**This change validates token FORMAT, never token EXISTENCE.** A token that is lowercase, trimmed, unique
and non-empty but that this Skydropx account cannot resolve is accepted by every layer, stored, sent, and
produces HTTP 201 with `rates: []` in ~0.4s (`MEASURED`, C1 Q4/P15, reproduced 5×). Partial tolerance
(`MEASURED`, C1 Q5) means one bad token inside an otherwise-valid list degrades **invisibly and
permanently** — the checkout keeps working while quietly excluding that carrier forever.

This hole is **knowingly accepted**, on this basis: the merchant's three tokens — `dhl`, `fedex`, `estafeta` —
were verified by the C1 measurement gate to exist in the catalogue, to be lowercase, and to be outside the
three tokens this account rejects (`carssa`, `quiken`, `redpack`). Risk **R2 for the concrete configuration
is closed by measurement, not by code.** The exposure is future, not present.

Mitigation actually shipped: format validation (kills the entire class C1 Q3 measured) plus the diagnostic
log specified in the `skydropx-fulfillment` delta, which names the active allowlist whenever a restricted
quotation yields zero usable rates.

**Trigger conditions that reopen the deferred slices B and D:**

| Trigger | Why it reopens B/D |
|---|---|
| The merchant changes the allowlist to a token not verified by C1 | The measurement that closes R2 no longer covers the configuration |
| A second operator, or anyone without the C1 artifact, edits the field | Nothing in the product prevents a plausible-but-dead token |
| Deployment against a different Skydropx account, including production | The account-enabled set is unmeasured outside sandbox (R11) |
| The single flat shipping option is removed (see AR-2) | Silent zero stops being a degraded sale and becomes a revenue stopper |

### AR-2 — The single flat shipping option is the entire safety net

Exactly one flat option exists in the live catalogue (`so_01KYBF4E55TFK49S2S8TMNDDMR`, "Gratis",
`manual_manual` — `m0-measurements.md:146`). When a restricted quotation yields zero usable rates, that flat
option is what keeps the sale alive; without it the shopper sees no shipping options at all
(`selectQuoteStatus`, `apps/storefront/src/modules/checkout/state/checkout-reducer.ts:922`, `not_serviceable`
at `:940`). Nothing in the code links the two decisions, and detecting the option's removal would require a
shipping-option catalogue read this change does not build. Recorded here, in the admin helper text, and in
the runbook as an operational constraint — **not implemented as a runtime guard.**

### AR-3 — R1/R1a ship as declared accepted risks (OQ-C7)

No coverage probe runs before implementation. `MEASURED` (C1 P1 vs P8) that FedEx coverage is a
**(destination × parcel dimensions)** property and not a destination property, which makes `toParcelItems`
(`modules/skydropx-fulfillment/service.ts:689`) load-bearing for which carriers can quote at all. The
merchant's set of three can therefore behave as two or fewer for a given cart shape. Accepted by explicit
merchant decision; no coverage measurement is a requirement or a gate in this change.

## Verification summary

| Requirement | Class | Runner / evidence |
|---|---|---|
| Stored, non-secret, admin-audience list | `AUTO` | `validate-provider-payload.unit.spec.ts`, `public-config.unit.spec.ts` |
| Carrier token format validation | `AUTO` | `validate-provider-payload.unit.spec.ts`, `middlewares.unit.spec.ts` |
| Canonical ordering | `AUTO` | `validate-provider-payload.unit.spec.ts`, `form-model.unit.spec.ts`, `provider-credentials.unit.spec.ts` |
| Empty/unset means all carriers | `AUTO` | `validate-provider-payload.unit.spec.ts` |
| Seed env mapping, no hard-coded vocabulary | `AUTO` | `seed-provider-settings.unit.spec.ts` + source search |
| Admin field semantics (definition + copy) | `AUTO` | `form-model.unit.spec.ts` |
| Admin field rendering and entry | `MANUAL QA` | Written script; `.tsx` is uncollectable by the unit runner |
| Effective without restart | `AUTO` | `provider-credentials.unit.spec.ts`, `modules/provider-settings/__tests__/service.unit.spec.ts` |
