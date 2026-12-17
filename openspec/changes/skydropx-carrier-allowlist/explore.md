# Explore — `skydropx-carrier-allowlist`

**Phase**: SDD explore · **Mode**: interactive · **Artifact store**: both (file + Engram `sdd/skydropx-carrier-allowlist/explore`)
**Date**: 2026-08-12 · **Tree**: `main` @ `b84602a`, clean working tree
**Scope**: slice **C ONLY** of the previously-explored `skydropx-webhook-and-carrier-selection`.

**Business goal**: the merchant selects, from Medusa Admin, which Skydropx carriers are allowed.
Checkout selection stays **auto-cheapest**, but only *within* the allowed set.

**Explicitly out of scope**: the PRO webhook endpoint (slice W — deferred, blocked on an unresolved
external question), customer-facing carrier choice in storefront checkout, operator per-label rate
picking in admin.

---

## 0. Provenance and the staleness correction

`openspec/changes/skydropx-webhook-and-carrier-selection/explore.md` (577 lines) contains a slice-C
section (§8, lines 434–486). It was read in full. **Its line references are stale** because
`checkout-shipping-quote-reliability` slices S0–S3 landed in between. Every reference below was
re-read against the current tree. `apps/backend/src/modules/skydropx-fulfillment/service.ts` is now
**1518 lines** (verified via `wc -l`).

| Prior explore §8 claim | Cited as | **Actually at (re-verified)** |
|---|---|---|
| `calculatePrice` quote body | `service.ts:816–829` | `service.ts:841–854`; body literal `:845–849` |
| `createFulfillment` fresh quote | `service.ts:925–938` | `service.ts:950–963`; body literal `:953–959` |
| `fetchUsableRates_` | `service.ts:1454–1487` | `service.ts:1479–1512` |
| no-usable-rates throw | inside the above | `service.ts:1506–1509` |
| `isUsableRate` | `service.ts:640–643` | `service.ts:662–665` |
| `quoteAndPoll_` | `client.ts:302` | `client.ts:428–454` |
| `createQuotation` | `client.ts:341–367` | `client.ts:388–399` |
| quote-vs-label delta log | `service.ts:1000–1006` | `service.ts:1019–1029` |
| `withOriginZip_` (S4a's mirror target) | `service.ts:1435–1448` (per `tasks.md:101`) | `service.ts:1460–1473` |

**One prior-art claim is not merely shifted — it is FALSE today.** Prior explore §8.1 (`explore.md:446`)
lists a **third** quotation call site: `probeSkydropx` "best-effort quotation". The probe no longer
issues a quotation. `apps/backend/src/workflows/steps/probes/skydropx.ts:1–9` states it performs only
the `POST /oauth/token` exchange and "issues **no quotation**, so it does not depend on carrier
availability or address data." Confirmed by grep: no `quotation`/`quoteAndPoll_`/`parcels` token exists
in that file. **There are exactly TWO quotation call sites, not three.** Anything downstream that plans
work against a probe call site is planning against something that does not exist.

Other corrections confirmed by the orchestrator and re-verified independently: `label_pending` is at
`service.ts:1135` (not `:1075/:1082`); `cancelFulfillment` is at `service.ts:1193` (not `:1168-1171`);
`SKYDROPX_QUOTE_CYCLE_BUDGET_MS` is imported at `service.ts:40` and used at `service.ts:840`.

---

## 1. Q1 — Where the allowlist is stored

### 1.1 VERIFIED — the persistence chain today

One row per provider. `apps/backend/src/modules/provider-settings/models/provider-setting.ts:20–29`:

```ts
const ProviderSetting = model.define("provider_setting", {
  id: model.id().primaryKey(),
  provider: model.text().unique(),
  mode: model.text().default("sandbox"),
  is_enabled: model.boolean().default(true),
  public_config: model.json().nullable(),      // ← line 25
  encrypted_secrets: model.text().nullable(),
  secret_hints: model.json().nullable(),
  last_verified_at: model.dateTime().nullable(),
})
```

`public_config` is a **JSON column**. An array is storable **with no migration**. This is the single
most important storage fact for this change.

The secret/non-secret split for skydropx is fixed in two constants in
`apps/backend/src/workflows/steps/validate-provider-payload.ts`:

- `PROVIDER_SECRET_FIELDS.skydropx = ["clientId", "clientSecret"]` (`:88`) — AES-256-GCM envelope.
- `PROVIDER_PUBLIC_FIELDS.skydropx` (`:104–113`) — `baseUrl`, `originZip`, `taxInclusive`,
  `consignmentNote`, `packageType`, `originEmail`, `originCompany`, `originPhone`.

The `public_config` object is rebuilt from scratch on every upsert — `validate-provider-payload.ts:188–193`:

```ts
const publicConfig: Record<string, unknown> = {}
for (const field of PROVIDER_PUBLIC_FIELDS[provider]) {
  if (data[field] !== undefined) { publicConfig[field] = data[field] }
}
```

**Implication (verified, and it decides Q5):** a field absent from the request body is absent from
`public_config`. There is no merge-with-previous. Clearing the allowlist in the admin form therefore
genuinely removes the restriction — it does not leave a stale value behind.

`public_config` round-trips back to the admin read verbatim:
`apps/backend/src/api/admin/provider-settings/helpers.ts:66` → `public_config: row.public_config ?? null`.
So whatever shape is stored is exactly what the form re-hydrates from.

Resolution merges public + secrets — `apps/backend/src/modules/provider-settings/service.ts:108–127`
(`mergeResolvedConfig`), `{ ...publicConfig, ...secrets }` at `:115`, with a skydropx `baseUrl` default
at `:117–119`. There is **no per-field parsing hook** in that function today.

The encrypted-secrets vs plain-settings split has a clean answer for this change: **a carrier allowlist
is not a secret.** It is operator configuration, not credential material. It belongs in `public_config`
alongside `originZip`/`packageType`. Concretely, putting it in `encrypted_secrets` would be actively
harmful — `validate-provider-payload.ts:167–186` treats every secret field as **required on a mode
switch**, so a carrier list stored as a secret would force the operator to re-type it whenever they
flipped sandbox↔production.

> **Note (not a leak risk):** "non-secret" here means "not encrypted at rest", not "publicly servable"
> — the docstring at `validate-provider-payload.ts:93–101` says so explicitly. The storefront
> projection is a separate allowlist, and skydropx is **entirely excluded** from it: asserted at
> `apps/backend/src/api/store/provider-config/__tests__/public-config.unit.spec.ts:99` — *"never
> includes skydropx in the output, even when configured"*. An allowlist in skydropx `public_config`
> cannot reach the storefront.

### 1.2 VERIFIED — the form layer supports scalars ONLY

`apps/backend/src/admin/routes/provider-settings/form-model.ts:17`:

```ts
export type FieldType = "text" | "password" | "boolean"
```

Every consumer branches on exactly those three, and every one splits `boolean` from "everything else":

| Consumer | Location | Branching |
|---|---|---|
| `initialFormState` | `form-model.ts:196–204` | `boolean` → `booleans[]`; else `values[]` as `string` |
| `buildUpsertBody` | `form-model.ts:274–283` | `boolean` → always emitted; else emitted only if non-empty after `.trim()` |
| `buildTestCandidate` | `form-model.ts:304–307+` | same split |
| `ProviderPanel` render | `provider-panel.tsx:174–220` | `boolean` → `Switch` (`:184–189`); else `Input` with `type={field.type === "password" ? "password" : "text"}` (`:204–212`) |

`ProviderFormState` (`form-model.ts:49–56`) carries exactly two buckets:
`values: Record<string, string>` and `booleans: Record<string, boolean>`. **There is no array bucket
and no list widget anywhere in this surface.**

**Answer to Q1:** storage is a solved problem (JSON column, no migration). The form layer is the
constraint: it expresses scalars only, and a list requires either a lossy string encoding or a real
widening of `FieldType` plus a third render branch.

### 1.3 The two shapes, re-costed against the CURRENT tree

The prior explore's comparison table (`explore.md:250–261`) is directionally right but was costed
before S0–S3 and before the probe stopped quoting. Re-costed:

| | **A — scalar CSV `text` field** | **B — widen `FieldType` with `"list"`** |
|---|---|---|
| `FieldType` (`form-model.ts:17`) | unchanged | `+ "list"` |
| `form-model.ts` functions | unchanged (3 functions) | 3rd branch in `initialFormState`, `buildUpsertBody`, `buildTestCandidate` |
| `ProviderFormState` | unchanged | new `lists: Record<string, string[]>` bucket |
| `provider-panel.tsx` | unchanged | new render branch — **MANUAL QA only** (see §6) |
| Zod (`skydropxUpsertSchema` `:44–71`, `middlewares.ts` ×2) | `z.string().optional()` | `z.array(z.string()).optional()` ×3 |
| Where the split/trim/lowercase lives | a new parse layer (service or `mergeResolvedConfig`) | nowhere — it is already an array |
| Seed (`seed-provider-settings.core.ts:112–125`) | natural (env is a string) | needs a `coerce` entry — the mechanism **already exists** for `taxInclusive` at `:121–125` |
| Old rows | absent → no restriction | absent → no restriction |
| Type honesty | type says `string`, meaning is `string[]` | type says what it is |
| Est. lines | ~250–300 incl. tests | ~400–450 incl. tests |

**Recommendation (a recommendation, not a decision — it is blocked on Q2):** **B**, with one caveat.
This codebase writes multi-paragraph comments specifically to prevent a type from lying about its
meaning — see WARNING 4 at `form-model.ts:123–128` and the `.email()` symmetry note at
`middlewares.ts:49–50`. A `string` that means `string[]` is exactly the class of dishonesty those
comments exist to stop, and it also creates a *fifth* place the parse rules could drift from the other
four. The caveat: **the input widget for B cannot be chosen until Q2 is answered** — free-text chips,
checkbox group, and multi-select are three different components and only one of them is legal without a
known vocabulary.

**Decoupling that unblocks design:** the storage contract (`allowedCarriers?: string[]` in
`SkydropxCredentials` and `SkydropxResolvedConfig`, an array in the `public_config` JSON column) is
correct under **both** A and B. Only the form-layer encoding differs. Design can settle storage now and
settle the widget after Q2.

---

## 2. Q2 — Where the carrier catalogue comes from

### 2.1 VERIFIED — there is no catalogue, in this repo or in the reference

`openspec/changes/skydropx-pro-oauth-migration/pro-api-reference.md` was read in full (101 lines). It
enumerates every PRO endpoint the migration needed:

| § | Endpoint |
|---|---|
| 1 (`:14–21`) | `POST /oauth/token`, `/oauth/revoke`, `/oauth/introspect` |
| 2 (`:23–33`) | `POST /quotations` |
| 3 (`:38–39`) | `GET /quotations/{id}` |
| 4 (`:64–79`) | `POST /shipments`, `POST /rate/shipments` |
| 5 (`:84–85`) | `POST /shipments/{id}/cancellations` |
| 6 (`:87–89`) | `GET /shipments/tracking`, webhooks |
| 7 (`:91–93`) | error envelopes |

**No carrier-enumeration endpoint exists in that reference.** Confirmed by a repo-wide search for
`carrier`/`carriers` across `openspec/`: the only hits are `requested_carriers` prose and the single
literal at `pro-api-reference.md:30`.

The **entire** published evidence about the vocabulary is one line — `pro-api-reference.md:30`:

```json
"requested_carriers": ["fedex","dhl"]   // optional
```

Two lowercase strings. No enum, no schema, no length rule, no case rule.

`grep -rn requested_carriers apps/` returns exactly **one** hit — the type declaration at
`apps/backend/src/modules/skydropx-fulfillment/types.ts:95`. Nothing in the running system ever
produces, stores, or consumes a carrier identifier for a *request*.

### 2.2 VERIFIED — a plausible source exists, but the link is UNPROVEN

Every quote response already carries carrier identities. `types.ts:100–118`:

```ts
export interface SkydropxRate {
  id: string
  success?: boolean
  status?: string
  provider_name: string          // ← line 104
  provider_service_name?: string
  ...
}
```

and `pro-api-reference.md:47` documents `provider_name  // e.g. "fedex"` — the **same token** as the
`requested_carriers` sample at `:30`.

**But that identity is an inference, not a documented contract.** Nothing states that the value PRO
returns in `provider_name` is a value PRO accepts in `requested_carriers`. This is exactly the kind of
assumption that fails silently: §2.1's own reference warns nothing, and a wrong token yields **zero
rates**, not an error (see §4).

### 2.3 OPEN QUESTION **OQ-C1** — the vocabulary, and how to close it

> **This is the gating unknown for the whole change.** It cannot be resolved from the repository.

**Concrete resolution — two sandbox API calls, ~25 seconds, zero code change:**

1. `POST /quotations` against a known-good MX destination **unrestricted**; poll to `is_completed`;
   collect the distinct `rates[].provider_name` values. This yields the observed vocabulary.
   The `m0-measurements.md` harness already did precisely this shape of call (`m0-measurements.md:21–27`)
   and reported **38 rate rows, 5–8 usable, per destination** (`:54`) — so the sample will be rich.
2. `POST /quotations` for the **same** destination with `requested_carriers` set to **one** token
   echoed from step 1. If the response narrows to that carrier, the two namespaces are the same and
   the vocabulary is discoverable at runtime. If it returns everything, the field is being ignored.
   If it returns nothing, the namespaces differ.

Sub-questions that fall out of the answer and must be recorded with it: **is matching
case-sensitive?** and **what does an unknown token do — ignore, error, or empty result?** Step 2 with a
deliberate typo (`"fedexx"`) answers the last one for one extra call.

**Do not design the admin widget before OQ-C1 is closed.** A multi-select and a free-text box are not
interchangeable, and picking wrong costs a rewrite of the one file this change cannot unit-test (§6).

---

## 3. Q3 — Where `requested_carriers` is threaded

### 3.1 VERIFIED — the wire type already has the field, unused

`apps/backend/src/modules/skydropx-fulfillment/types.ts:90–97`:

```ts
export interface SkydropxQuotationRequest {
  quotation: {
    address_from: SkydropxQuoteAddress
    address_to: SkydropxQuoteAddress
    parcels: SkydropxParcel[]
    requested_carriers?: string[]        // ← line 95
  }
}
```

Confirmed optional on the wire by `pro-api-reference.md:30` (`// optional`).

### 3.2 VERIFIED — the client needs no change at all

`client.ts:388–399` `createQuotation(body: SkydropxQuotationRequest, deadline?)` forwards `body`
verbatim to `POST /quotations`. `client.ts:428–454` `quoteAndPoll_(body, deadline)` passes `body`
straight through at `:432`. **Neither inspects the body.** Adding a key to the literal is transparent
to the entire client layer.

### 3.3 VERIFIED — exactly two call sites construct a quotation body

**(a) Checkout quote — `calculatePrice`, `service.ts:796`.** Deadline anchored at `:840`
(`Date.now() + SKYDROPX_QUOTE_CYCLE_BUDGET_MS`), then `:841–854`:

```ts
const rates = await this.fetchUsableRates_(
  () =>
    client.quoteAndPoll_(
      {
        quotation: {
          address_from: addressFrom,      // :846
          address_to: addressTo,          // :847
          parcels: [parcel],              // :848
        },
      },
      deadline
    ),
  "storefront"
)
const rate = selectCheapestRate(rates)   // :856
```

**(b) Label-purchase fresh quote — inside `createFulfillment`, `service.ts:950–963.`** Documented at
`:940` as *"D4: fresh quotation at fulfillment time → deterministic cheapest rate"*. Same body shape
(`:953–959`), audience `"admin"` (`:962`), `selectCheapestRate` at `:964`.

Both funnel into the same `selectCheapestRate` (`service.ts:672–683`) — cheapest `total`, ties broken
by fewest `days`, then `provider_name` alphabetically. **The auto-cheapest rule requires no change
whatsoever**; restricting the input set is sufficient to satisfy the business goal.

### 3.4 DECISION INPUT — the allowlist MUST apply to BOTH paths

This is not a preference. `service.ts:1019–1029` logs the quote-vs-label delta:

```ts
`Skydropx quote-vs-label rate delta for order #${order?.display_id}: ` +
  `quoted=${quotedAmount} label=${labelAmount} delta=… MXN (carrier=${rate.provider_name})`
```

If checkout restricts and the label path does not, the shopper is quoted carrier X and the merchant
buys a label from cheaper carrier Y — and the only evidence is a delta log line that reads as a
mystery after the fact. Worse, it silently defeats the merchant's stated intent at exactly the moment
money is spent. **Both literals get the same list, resolved from the same `config` object.** The prior
explore reached the same conclusion (`explore.md:451–454`) and it survives re-verification.

Both paths already read the same resolved config: `calculatePrice` via `requireConfig_` before `:820`,
`createFulfillment` via `config` used at `:977–978`/`:1001–1003`. So one field on `SkydropxCredentials`
serves both with no new plumbing.

### 3.5 VERIFIED, non-obvious — `credentialFingerprint` already folds the allowlist in

`apps/backend/src/lib/provider-credentials.ts:111–118`:

```ts
export function credentialFingerprint(value: object): string {
  const record = value as Record<string, unknown>
  const canonical = JSON.stringify(
    Object.keys(record).sort().map((key) => [key, record[key]])
  )
  return createHash("sha256").update(canonical).digest("hex").slice(0, 16)
}
```

It hashes **every key** of the resolved config. Two consequences, both real:

1. **Changing the allowlist rebuilds the HTTP client.** `service.ts:761–766` re-keys `clientCache_` on
   the fingerprint, so a new client is constructed — and with it a fresh, **empty OAuth token cache**.
   The next quote after an allowlist edit pays a cold token fetch. `m0-measurements.md:75–80` measures
   that overhead at **~0.8–1.0s**. One-off per edit, acceptable, but it must be written down rather
   than discovered.
2. **List ORDER changes the fingerprint.** `["dhl","fedex"]` and `["fedex","dhl"]` are different
   fingerprints for an identical restriction — fragmenting the client cache and (see §8) the future
   quote cache. **The list must be canonically ordered (sorted, trimmed, de-duplicated, case-normalized)
   at the moment it enters the resolved config**, not at the point of use. This is a design constraint,
   not an optimization.

---

## 4. Q4 — Failure mode when the allowlist yields nothing

### 4.1 VERIFIED — the exact chain, end to end

**Backend.** `fetchUsableRates_` (`service.ts:1479–1512`) filters and then throws — `:1504–1510`:

```ts
const usable = rates.filter(isUsableRate)
if (!usable.length) {
  throw new MedusaError(
    MedusaError.Types.UNEXPECTED_STATE,
    "Skydropx returned no usable rates for this shipment."
  )
}
```

`isUsableRate` (`service.ts:662–665`) requires `success === true`, finite `Number(total)`, and `status`
outside `UNPRICED_STATUSES` = `{no_coverage, tariff_price_not_found, not_applicable, pending}`
(`service.ts:293–298`).

The audience split at `service.ts:1490–1501` is already correct and **must be preserved**: the
`"storefront"` audience gets the generic `"Skydropx could not quote this shipment."` because
`calculatePrice` is reached from the public unauthenticated
`POST /store/shipping-options/:id/calculate` and Medusa passes `UNEXPECTED_STATE` messages through
verbatim; `"admin"` gets full detail; both always log detail server-side (`:1489`).

**Storefront.** `apps/storefront/src/lib/data/fulfillment.ts:175`
`calculatePriceForShippingOption` catches at `:205` and returns `null` at `:229`. That `null` reaches
`readPresentableAmount` (`apps/storefront/src/lib/util/shipping-quote.ts:279–287`), which returns
`null` for that option.

**Then the S0 rescue decides everything.** `classifyQuoteResult` (`shipping-quote.ts:345–378`)
returns `"priced"` if **any** option is presentable — including a **flat** option's own finite
`amount` (`:373–377`). So:

| Cart state | Outcome |
|---|---|
| A presentable flat option exists | round is `"priced"` → `selectQuoteStatus` = `"quoted"` (`checkout-reducer.ts:939–940`) → `selectCarrierRatesUnavailable` (`checkout-reducer.ts:1036–1045`) is `true` → the customer sees the flat option **plus** the "carrier rates unavailable" annotation. **Sale survives.** |
| No presentable flat option | round is `"unpriceable"` → `QUOTE_FAILED` → `selectQuoteStatus` = `"failed"` (`checkout-reducer.ts:935–937`) → **the "no shipping options" revenue stopper is back.** |

### 4.2 The honest risk statement

**Yes — the allowlist can reintroduce the revenue stopper.** The S0 rescue is a *configuration-dependent*
safety net, not a code guarantee. `m0-measurements.md:146` records that the live catalogue currently has
exactly one flat option (`so_01KYBF4E55TFK49S2S8TMNDDMR` "Gratis", `manual_manual`) alongside one
calculated option. That single flat option is the only thing standing between an over-restrictive
allowlist and a dead checkout. **If the merchant ever removes the free-shipping option, the net goes
with it — and nothing in the code links the two decisions.**

**The M0 data bounds the risk and also explains it.** `m0-measurements.md:54`: across 40 destinations
including Mulegé, Doctor Arroyo and Xul-Há, **zero** returned no usable rates; every destination
returned **at least 5** usable rates out of 38 rate rows. That 0/40 result is *produced by carrier
redundancy* — and restricting the allowlist removes exactly that redundancy. A merchant who allows one
carrier converts a robust 5-of-38 into a 1-of-1 coin flip per destination.

**This is the single largest product risk in the change, and it is a merchant-configuration risk, not
a bug.** Design must choose a posture. Three candidates, none decided here:

1. **Do nothing** — honest, matches the merchant's explicit instruction, and the annotation already
   tells the shopper something is wrong. Cheapest. Accepts the stopper.
2. **Warn at configuration time** — mirrors the established WARNING-4 precedent
   (`probes/skydropx.ts:59–68`, `MISSING_ORIGIN_EMAIL_DETAIL`): the test-connection result *succeeds*
   but carries a warning that a narrow allowlist can leave destinations unserviceable. Cheap, in-pattern,
   does not fight the merchant.
3. **Fall back to an unrestricted re-quote when the restricted quote yields nothing** — protects revenue
   but **silently violates the merchant's stated intent** and would quote a carrier they excluded. It
   also doubles the worst-case latency against an 18s budget. Named for completeness; I would argue
   against it, and it is a decision for the human, not for design.

**OQ-C2** — which posture? (2) is my recommendation: it is the repo's own established pattern for
"valid configuration that cannot actually complete the job".

**OQ-C3** — should the **admin-audience** message name the restriction (e.g. *"no usable rates among
the allowed carriers: fedex, dhl"*)? Carried forward from the prior explore's OQ-11
(`explore.md:478–481`) and still open. **The storefront wording must not change** — `service.ts:1492–1497`
documents exactly why, and that reasoning is untouched by this change.

---

## 5. Q5 — Empty-allowlist semantics

### DECIDED, with the evidence

**An absent or empty allowlist means "all carriers". `requested_carriers` is OMITTED from the body
entirely — not sent as `[]`.**

Three independent verified reasons, in order of force:

1. **Old rows leave no choice.** Every existing `provider_setting` row has no such key. At
   `validate-provider-payload.ts:190` the loop only copies fields where `data[field] !== undefined`, so
   the key is simply absent from `public_config`; `mergeResolvedConfig` (`service.ts:115`) spreads that
   object, so `config.allowedCarriers` resolves to `undefined`. Reading `undefined` as "nothing allowed"
   would send `requested_carriers: []` on **every existing installation** at deploy time. Per §4 that is
   a checkout-wide revenue stopper triggered by a deploy — the worst possible failure mode for a change
   whose sibling change exists to *fix* a revenue stopper.
2. **Clearing must be expressible, and it already is.** `buildUpsertBody` (`form-model.ts:279–282`)
   only emits a text field when it is non-empty after `.trim()`, and `public_config` is rebuilt from
   scratch each upsert (§1.1). So emptying the box in the admin form removes the key, which restores
   "all carriers". That is the behavior an operator will expect, and it costs nothing.
3. **`[]` is unverified wire behavior.** `pro-api-reference.md:30` marks the field optional but says
   nothing about an empty array. Sending an untested value to a carrier API on the checkout hot path is
   not a defensible default. Omitting an optional field is.

**What old rows must do: nothing.** Absent field → omitted key → byte-identical quotation body to
today. This change is a **strict no-op** for every row saved before it, with no migration and no
backfill. That property should be pinned by a test.

---

## 6. Q6 — Admin UI surface

### 6.1 VERIFIED — the surface

There is exactly one admin page and one panel component:

- `apps/backend/src/admin/routes/provider-settings/page.tsx` — the UI route.
- `apps/backend/src/admin/routes/provider-settings/components/provider-panel.tsx` (**280 lines**) —
  renders one provider's form. Field loop at `:174–220`.

The render loop has exactly two branches (`provider-panel.tsx:174–220`): `boolean` → `Switch`
(`:184–189`); everything else → `Input` with `type={field.type === "password" ? "password" : "text"}`
(`:204–212`). **There is no multi-select, no checkbox group, and no `Select` used for field values**
anywhere in this surface — the only `Select` is the sandbox/production mode picker at `:157–165`.

### 6.2 What the admin-dashboard skill says about the widget

Per `building-admin-dashboard-customizations/SKILL.md` §"Selection Patterns":

- `select-small-datasets` — `Select` for **2–10 options**. A Mexican carrier list is squarely in this
  range, so `select-large-datasets` (DataTable + FocusModal) is **overkill** and should be rejected.
- But `@medusajs/ui`'s `Select` is single-value. A multi-select needs either a **checkbox group** built
  from Medusa UI primitives (the panel already imports `Label`, `Switch`, `Text`) or repeated
  single-selects. A checkbox group is the closest fit and reuses components already on the page.
- Every widget rule that applies is already respected by this panel and must stay: `design-medusa-components`
  (no raw HTML), `design-button-size` (`size="small"`), `typo-text-component`, `typo-labels`
  (`<Text size="small" weight="plus">`), `form-disable-pending` (`disabled={pending}`, already threaded
  through every field at `:188`/`:211`).

**A checkbox group requires a known option set. That is OQ-C1.** Until it is closed, the widget cannot
be chosen. This is the concrete coupling between Q2 and Q6.

### 6.3 MANUAL QA — and it is stronger than "no runner"

`apps/backend/jest.config.js`:

```js
transform: { "^.+\\.[jt]s$": ["@swc/jest", …] },   // .tsx does not match
testEnvironment: "node",                            // no jsdom
moduleFileExtensions: ["js", "ts", "json"],         // .tsx is not even resolvable
```

and for unit runs: `testMatch: ["**/src/**/__tests__/**/*.unit.spec.[jt]s"]`.

**`.tsx` is not merely untested — it is structurally uncollectable by this harness.** A `.tsx` spec
cannot be matched, and a `.tsx` module cannot be resolved even if imported. This matches the repo's own
convention: `checkout-shipping-quote-reliability/tasks.md:3` states "`.tsx`-only rules are marked
`MANUAL`", and tasks S0.4, S2.3 and S3.7 are all marked `MANUAL` for exactly this reason.

**Consequence for strict TDD (which is ACTIVE for backend, runner
`pnpm --filter @dtc/backend test:unit`):**

| Layer | Node-testable? | How |
|---|---|---|
| `form-model.ts` — `PROVIDER_FORMS`, `initialFormState`, `buildUpsertBody`, `buildTestCandidate`, `deriveSecretState` | **YES** | extend `provider-settings/__tests__/form-model.unit.spec.ts` |
| `validate-provider-payload.ts` — schema + public-field projection | **YES** | `workflows/steps/__tests__/validate-provider-payload.unit.spec.ts` |
| `middlewares.ts` — both HTTP schemas | **YES** | `api/admin/provider-settings/__tests__/middlewares.unit.spec.ts` |
| `service.ts` — the two wire bodies | **YES** | `skydropx-fulfillment/__tests__/service.unit.spec.ts` — the `bodyOf("/quotations").quotation.…` idiom already exists at `:978`, `:1052`, `:1190` |
| `seed-provider-settings.core.ts` | **YES** | `scripts/__tests__/seed-provider-settings.unit.spec.ts` |
| `provider-panel.tsx` render branch | **NO — MANUAL QA** | boot `pnpm dev`, open `http://localhost:9000/app`, navigate to Provider Settings, exercise the widget |

**Push the rules into `form-model.ts` and keep `provider-panel.tsx` a dumb renderer.** That is what the
existing code already does — `form-model.unit.spec.ts` and `origin-contract.unit.spec.ts` test the model
precisely because the component cannot be tested — and it is what keeps the MANUAL surface small.

---

## 7. Q7 — Budget interaction

### 7.1 VERIFIED — where the time actually goes

`m0-measurements.md:52`:

> The POST is fast and stable (~0.6s). **Essentially all the latency is carrier fan-out during polling**
> — 4 to 7 rounds at 1s each. No quotation ever completed on the POST itself.

Distribution (`m0-measurements.md:32–41`, n=40): min **8163ms**, median **9903ms**, p95 **11574ms**,
max **12252ms**. App-level derived (`:82`): median ≈10.9s, p95 ≈12.6s, max ≈13.3s.
Rate rows returned: **38 per destination, 5–8 usable** (`:54`).

Current constants (`client.ts`): `QUOTE_POLL_INTERVAL_MS = 1_000` (`:63`),
`SKYDROPX_COLD_QUOTE_P95_MS = 12_600` (`:76`), `SKYDROPX_COLD_QUOTE_MAX_MS = 13_300` (`:78`),
`MIN_VIABLE_QUOTE_BUDGET_MS = 14_300` (`:86–87`), `DERIVED_QUOTE_CYCLE_BUDGET_MS = 18_000` (`:99–100`),
`SKYDROPX_QUOTE_CYCLE_BUDGET_MS = readQuoteCycleBudget()` (`:135`) — floor-clamped at 14_300
(`:117–130`).

### 7.2 The answer, with the line between fact and guess drawn hard

**PLAUSIBLE, and explicitly SPECULATIVE:** since virtually all latency is carrier fan-out during
polling, asking for fewer carriers *could* mean fewer upstream calls to wait on and therefore fewer poll
rounds.

**MEASURED: nothing.** Every one of the 40 M0 samples was **unrestricted** — the harness parcel and
address construction is documented at `m0-measurements.md:21–27` and contains no `requested_carriers`.
There is **zero** evidence in this repository about restricted-quotation latency. The mechanism is also
not obviously ours to exploit: PRO may fan out to its full carrier set internally and filter the
response, in which case restriction changes **nothing** about completion time.

**VERIFIED, and it settles the practical question:** no budget constant adapts to carrier count.
`SKYDROPX_QUOTE_CYCLE_BUDGET_MS` is a static env-read constant resolved once at module load
(`client.ts:135`) with a hard floor at `MIN_VIABLE_QUOTE_BUDGET_MS` (`client.ts:117–130`). Even a real
speed-up would be invisible to the code.

**Recommendation: do NOT touch any budget constant in this change, and do NOT claim a latency benefit
in the proposal.** If design wants the latency argument, it needs its own measurement gate mirroring
M0(a) — same harness, same destinations, `requested_carriers` set — and until that exists, any latency
sentence in a proposal or PR body would be speculation dressed as measurement. That is precisely the
failure mode `m0-measurements.md:135–143` ("INFERRED — what I did NOT measure") was written to prevent.

---

## 8. Collision analysis with `checkout-shipping-quote-reliability` S4a/S4b/S5

### 8.1 VERIFIED — S4a/S4b/S5 are NOT implemented

`grep -rn "originColonia|withOriginColonia_|readColonia" apps/` → **no files found**.
`tasks.md:99–118` — every S4a, S4b and S5 checkbox is `[ ]`. S0–S3 are all `[x]`, and that is
independently corroborated in the tree: `readPresentableAmount` exists at `shipping-quote.ts:279` (S0.2),
`address_2` is in `QuoteRelevantAddress` at `:59` (S3.2), and `SKYDROPX_QUOTE_CYCLE_BUDGET_MS` is
imported at `service.ts:40` / used at `:840` (S1.3).

### 8.2 File-by-file collision map

S4a's exact task text is `tasks.md:101`. Mapped against what a carrier allowlist must touch:

| File | S4a/S4b adds | Allowlist adds | Collision |
|---|---|---|---|
| `admin/routes/provider-settings/form-model.ts` — `PROVIDER_FORMS.skydropx.fields` (`:84–154`) | `originColonia` entry | allowlist entry | **TEXTUAL** — two appends to one array literal; trivial resolve |
| `admin/routes/provider-settings/form-model.ts` — `FieldType` (`:17`) | no | **only under Option B** | **TEXTUAL** (Option B only) |
| `workflows/steps/validate-provider-payload.ts` — `skydropxUpsertSchema` (`:44–71`) | `originColonia: z.string().optional()` | `allowedCarriers: …optional()` | **TEXTUAL** — adjacent lines in one `.extend({})` |
| `workflows/steps/validate-provider-payload.ts` — `PROVIDER_PUBLIC_FIELDS.skydropx` (`:104–113`) | **must, but S4a.3 does not say so — see §8.4** | must | **TEXTUAL** |
| `modules/provider-settings/types.ts` — `SkydropxResolvedConfig` (`:62–80`) | `originColonia?` | `allowedCarriers?: string[]` | **TEXTUAL** |
| `modules/skydropx-fulfillment/types.ts` — `SkydropxCredentials` (`:19–46`) | `originColonia?` | `allowedCarriers?: string[]` | **TEXTUAL** |
| `api/middlewares.ts` — both schemas (`:38–53`, `:83–97`) | **must, but S4a.3 does not say so — see §8.4** | must | **TEXTUAL** |
| `modules/skydropx-fulfillment/service.ts` — quote body literals (`:845–849`, `:953–959`) | **NO** — S4a.3 says *"No `toAddress` change, no guard wired"*; S4b changes `toAddress` internals and the `missing*Fields` guards, never the body literal | adds a sibling `requested_carriers` key | **NONE** |
| `modules/skydropx-fulfillment/service.ts` — helper region `:1452–1512` | S4a adds `withOriginColonia_` mirroring `withOriginZip_` (`:1460–1473`) | a list-normalization helper would land nearby | **TEXTUAL** if both target that neighborhood |
| `__tests__/service.unit.spec.ts`, `__tests__/form-model.unit.spec.ts` | heavy (S4a.1/.2, S4b.1/.2) | moderate | **TEXTUAL** |
| `scripts/seed-provider-settings.core.ts` (`:112–125`) | not mentioned by S4a | `publicEnv` + possibly `coerce` | **NONE** |
| **`modules/skydropx-fulfillment/quote-cache.ts` (S5, does not exist yet)** | S5 creates it | — | **SEMANTIC — see §8.3** |

**Summary: every collision is TEXTUAL except one, and that one is with S5, not S4a/S4b.** The textual
ones are the ordinary "two changes append a field to the same list" kind: mechanical to resolve, but
each one is a place where a resolver can silently drop a layer and produce a field that validates at one
layer and is stripped at the next.

### 8.3 The one SEMANTIC collision — S5's quote cache

`design.md:479–485` defines the S5 cache key. Segment **4** is *"(reserved) — `requested_carriers`,
sorted + joined — **empty string today**"*. `design.md:494–498` states the contingency, and
`tasks.md:44` restates it: *"If that change lands first instead, S5 must populate cache-key segment 4
(`requested_carriers`) and bump `QUOTE_CACHE_VERSION`."* The hazard if it is missed is named at
`proposal.md:123` and `specs/skydropx-fulfillment/spec.md:209–211` — *"a restricted quote and an
unrestricted one collide on the same key and we sell a price for carriers we did not offer."*

**Genuinely new finding that softens this — and must be verified by design, not assumed:** segment
**0** of that key is `credentialFingerprint(config)` (`design.md:481`), and per §3.5 that function
hashes **every key of the resolved config** (`provider-credentials.ts:111–118`). If `allowedCarriers`
lives on the resolved config — which §1.1 argues it must — then **segment 0 already discriminates two
different allowlists**, and segment 4 is redundant for correctness.

**This does NOT excuse S5 from its contingency.** Two caveats, both load-bearing:

- It only holds if the list is **canonically ordered** before it reaches the config (§3.5). An
  unsorted list produces different fingerprints for the same restriction — not a correctness bug for
  the cache, but a silent cache-fragmentation bug.
- It is an argument from reading two functions, not from a test. Design should **pin it with an
  assertion** (two configs differing only in `allowedCarriers` produce different fingerprints) rather
  than rely on the reasoning above.

### 8.4 Two real gaps discovered in S4a's task text — reported, NOT fixed

While mapping the collision I found that `tasks.md:101` (S4a.3) omits two layers that
`originColonia` demonstrably needs. **I am reporting these; I have not modified
`checkout-shipping-quote-reliability/` and will not.**

1. **`api/middlewares.ts` is not listed.** The docstring at `middlewares.ts:21–27` states that Medusa's
   `validateAndTransformBody` **forces `.strict()`**, so *"the middleware schema MUST explicitly list
   every candidate field across providers, or a valid save is rejected with 'Unrecognized fields'."*
   The admin form emits every non-empty rendered field (`middlewares.ts:46–48`). So adding
   `originColonia` to `PROVIDER_FORMS.skydropx` without adding it to `UpsertProviderSettingsBody`
   **breaks the entire skydropx save**, not just that field.
2. **`PROVIDER_PUBLIC_FIELDS.skydropx` (`validate-provider-payload.ts:104–113`) is not listed.** The
   projection loop at `:188–193` copies only listed fields into `public_config`, so `originColonia`
   would pass validation and then never be persisted — the field would appear to save and silently
   vanish on reload.

The carrier allowlist hits **the same two layers**, so both changes need the same fix. This strengthens
the case for landing them sequentially rather than in parallel.

*(Related pre-existing drift, out of scope for both changes: `seed-provider-settings.core.ts:112–117`
maps only `originZip`, `baseUrl`, `taxInclusive`, `consignmentNote`, `packageType` — it does **not**
seed `originEmail`/`originCompany`/`originPhone` even though they are in `PROVIDER_PUBLIC_FIELDS`.
Noted for the record; not this change's problem.)*

### 8.5 Ordering recommendation — **the allowlist lands FIRST**

`tasks.md:44` asserts *"This change lands first"* for `checkout-shipping-quote-reliability`. **That
assertion is now discharged and should not be treated as binding.** It was written about a collision at
`service.ts:816–829` — the `calculatePrice` quote region that S1.3 was going to rewrite. **S1 has
landed** (`SKYDROPX_QUOTE_CYCLE_BUDGET_MS` is live at `service.ts:840`), and per §8.2 **none** of the
remaining unlanded phases touches the quote body literal. The specific conflict that motivated the
ordering no longer exists.

Positive reasons to land the allowlist first:

1. **S4a/S4b are gated on a runtime measurement that does not exist yet.** `tasks.md:39` and
   `tasks.md:106` (S4b.0): the open/unfulfilled-order `address_2` count *"MUST be known … Do not ship
   S4b until this count is known."* The allowlist has no such gate.
2. **S5 is gated too, and is explicitly disposable.** `tasks.md:40` (MAJ-4 warm-path measurement) and
   `tasks.md:46`: *"S5 is FIRST TO DROP if budget runs out."*
3. **Landing the allowlist first makes S5's contingency the cheap path it was designed to be** —
   `design.md:496`: *"one component, one integer."* The reverse order is the dangerous one: S5 shipping
   first and the allowlist arriving later **without** populating segment 4 is exactly the
   "sell a price for carriers we did not offer" hazard.
4. **S4a's two missing layers (§8.4) get fixed by the allowlist work anyway**, leaving S4a a smaller,
   safer diff.

**Constraint that must be carried into the allowlist's `tasks.md`:** *If `checkout-shipping-quote-reliability`
S5 has not landed when this change ships, add an apply-time precondition to S5 requiring segment 4 to be
populated (or a pinned assertion that segment 0 already covers it — §8.3) and `QUOTE_CACHE_VERSION`
bumped.*

---

## 9. Is slice C separable from slice W?

**Yes, cleanly. I checked specifically for a reason to say otherwise and did not find one.**

- The two share **no files**. Slice W's surface is a new API route, a webhook-verification module, and a
  fulfillment-update workflow step (prior explore `explore.md:519–522`). Slice C's surface is
  provider-settings + the two quotation body literals.
- They share **no runtime path**. W is inbound (Skydropx → us, post-label). C is outbound (us →
  Skydropx, pre-quote).
- W's blocker (whether the PRO webhook payload carries `shipment_id`) has **no bearing** on C.
- The prior explore already treats them as independent slices (`explore.md:16`).

**However — slice C is materially bigger than "add a field and thread it".** Being explicit, because
the brief asked me to be:

- It is a **seven-layer** change (form model → HTTP middleware schemas ×2 → workflow Zod schema →
  public-field projection → resolved-config types ×2 → seed → service wire bodies ×2), and this repo
  has an established, tested discipline of layer parity — see `origin-contract.unit.spec.ts` and the
  `.email()` symmetry note at `middlewares.ts:49–50`. Skipping a layer is not a cosmetic miss; §8.4
  shows two ways it produces a silently broken save.
- It carries a **real product risk** (§4) that the "thread a field" framing completely hides.
- It is **blocked on an external unknown** (OQ-C1) that cannot be answered from the repository.

That is still one change, and it still fits the review budget (§10). It is not a one-line change.

---

## 10. Slicing and review budget

Review budget: **600 changed lines per PR** (session preflight; matches `openspec/config.yaml`
`review_budget_changed_lines_per_pr: 600`). Chain strategy: **chained PRs**.

Recommended split — **two slices, mirroring the S4a/S4b "plumbing then wire" pattern this repo already
uses**, so each PR is independently revertible:

| Slice | Content | Est. lines | vs 600 |
|---|---|---|---|
| **C1 — storage + layer parity, NOT threaded** | `FieldType`/`PROVIDER_FORMS` (or the Option-A text field), both `middlewares.ts` schemas, `skydropxUpsertSchema`, `PROVIDER_PUBLIC_FIELDS`, both `*ResolvedConfig`/`SkydropxCredentials` types, seed mapping, canonical normalization + its fingerprint assertion; **`service.ts` untouched**. The field persists and round-trips; behavior is byte-identical. | ~280–400 (Option A ~280, Option B ~400) | OK |
| **C2 — thread into both quote paths** | `requested_carriers` into `service.ts:845–849` and `:953–959`; omit-when-empty; zero-rates-under-restriction cases; OQ-C3 admin messaging if accepted | ~180–260 | OK |

Total ≈ 460–660 across two PRs. Both individually well under 600. **No slice needs sub-splitting.**

**Strict TDD is ACTIVE for backend.** Runner: `pnpm --filter @dtc/backend test:unit`. RED test named
before every behavioral task. Test surfaces are enumerated in §6.3; the wire-body assertion idiom
already exists at `service.unit.spec.ts:978`, `:1052`, `:1190`
(`bodyOf("/quotations").quotation.address_from…`) and extends directly to
`bodyOf("/quotations").quotation.requested_carriers`.

**MANUAL QA (not node-testable):** `provider-panel.tsx` render branch — see §6.3 for why this is
structural, not incidental.

---

## 11. Approaches compared

### Storage/edit shape

1. **A — scalar CSV `text` field.** *Pros:* zero UI work; no `FieldType` change; seed is natural;
   ~250–300 lines. *Cons:* the type says `string` and means `string[]`; adds a fifth place parse rules
   can drift; free text means a typo yields zero rates silently (§4). *Effort:* **Low.**
2. **B — widen `FieldType` with `"list"`.** *Pros:* honest types end-to-end; no parse layer; a bounded
   widget can prevent typos entirely. *Cons:* 3 form-model branches + a `provider-panel.tsx` branch that
   is MANUAL-QA-only; **widget choice blocked on OQ-C1**; ~400–450 lines. *Effort:* **Medium.**
3. **C — derive the vocabulary at runtime from observed `provider_name` values.** *Pros:* solves OQ-C1
   from inside the product; the data already arrives on every quote (`types.ts:104`). *Cons:* a whole
   subsystem — storage, staleness, empty-on-first-run, admin refresh; balloons slice C well past its
   intent. *Effort:* **High. Recommend AGAINST for this change; record as a future enhancement.**

**Recommendation: B, gated on OQ-C1** — with the storage contract (`allowedCarriers?: string[]`,
array in the JSON column) settled now because it is identical under A and B, and the widget decided
after OQ-C1.

### Empty-allowlist semantics
**Decided in §5** — absent/empty ⇒ omit the key ⇒ all carriers. Not a fork; the alternative breaks
every existing installation on deploy.

### Zero-rates posture
**Three options in §4.2.** Recommendation: **(2) warn at configuration time**, matching the WARNING-4
precedent. **OQ-C2** — needs a human.

---

## 12. Affected areas

- `apps/backend/src/admin/routes/provider-settings/form-model.ts` — `FieldType` `:17`, `PROVIDER_FORMS.skydropx` `:79–155`, `initialFormState` `:196–204`, `buildUpsertBody` `:274–283`, `buildTestCandidate` `:304+`
- `apps/backend/src/admin/routes/provider-settings/components/provider-panel.tsx` — render loop `:174–220` (**MANUAL QA**)
- `apps/backend/src/api/middlewares.ts` — `UpsertProviderSettingsBody` `:38–53`, `TestProviderConnectionBody` `:83–97`
- `apps/backend/src/workflows/steps/validate-provider-payload.ts` — `skydropxUpsertSchema` `:44–71`, `PROVIDER_PUBLIC_FIELDS` `:104–113`, projection loop `:188–193`
- `apps/backend/src/modules/provider-settings/types.ts` — `SkydropxResolvedConfig` `:62–80`
- `apps/backend/src/modules/provider-settings/service.ts` — `mergeResolvedConfig` `:108–127` (normalization site candidate)
- `apps/backend/src/modules/skydropx-fulfillment/types.ts` — `SkydropxCredentials` `:19–46`; `SkydropxQuotationRequest.requested_carriers` `:95` (**already present**)
- `apps/backend/src/modules/skydropx-fulfillment/service.ts` — checkout body `:845–849`, label body `:953–959`; unchanged but load-bearing: `selectCheapestRate` `:672–683`, `fetchUsableRates_` `:1479–1512`, `getClient_` `:761–766`
- `apps/backend/src/scripts/seed-provider-settings.core.ts` — skydropx mapping `:101–126`, `coerce` precedent `:121–125`
- `apps/backend/src/lib/provider-credentials.ts` — `credentialFingerprint` `:111–118` (**read-only; behavior changes because its input changes**)
- **Tests:** `provider-settings/__tests__/form-model.unit.spec.ts`, `api/admin/provider-settings/__tests__/middlewares.unit.spec.ts`, `workflows/steps/__tests__/validate-provider-payload.unit.spec.ts`, `skydropx-fulfillment/__tests__/service.unit.spec.ts`, `scripts/__tests__/seed-provider-settings.unit.spec.ts`
- **Unchanged, must stay unchanged:** `client.ts` (§3.2), storefront wording (`service.ts:1492–1497`), `api/store/provider-config/public-config.ts`

---

## 13. Risks

| # | Risk | Severity | Evidence |
|---|---|---|---|
| R1 | An over-restrictive allowlist reintroduces the "no shipping options" revenue stopper on carts with no presentable flat option | **HIGH** | §4; `m0-measurements.md:54` (0/40 unrestricted rests on 5–8 carrier redundancy), `:146` (exactly one flat option exists) |
| R2 | OQ-C1 unresolved → carrier tokens are guesses; a wrong token silently yields zero rates rather than an error | **HIGH** | §2; `pro-api-reference.md:30` is the entire published vocabulary |
| R3 | A skipped layer produces a field that validates at one layer and is stripped/rejected at the next | **MEDIUM** | §8.4; `middlewares.ts:21–27` forced `.strict()`; `validate-provider-payload.ts:188–193` |
| R4 | Non-canonical list order fragments the client cache and the future quote cache | **MEDIUM** | §3.5; `provider-credentials.ts:111–118` |
| R5 | S5 lands after the allowlist without populating segment 4 / bumping the version | **MEDIUM** | §8.3; `design.md:494–498`, `proposal.md:123` |
| R6 | Threading only the checkout path → quoted carrier ≠ purchased carrier | **MEDIUM** | §3.4; `service.ts:1019–1029` |
| R7 | Textual merge conflicts with S4a on 6+ files if developed in parallel | **LOW** | §8.2 |
| R8 | The admin widget cannot be unit-tested; a regression there is invisible to CI | **LOW** | §6.3; `jest.config.js` |
| R9 | Downstream phases inherit the prior explore's stale references (incl. the non-existent probe call site) | **LOW** | §0 — mitigated by this document |

---

## 14. Open questions a human MUST answer before `sdd-propose`

| ID | Question | Why it blocks | How to close |
|---|---|---|---|
| **OQ-C1** | What is the `requested_carriers` vocabulary? Is `SkydropxRate.provider_name` the same namespace? Case-sensitive? What does an unknown token do? | Blocks the widget choice (§6.2) **and** the free-text-vs-bounded-set decision (§1.3). Everything downstream branches on it. | 2–3 sandbox `POST /quotations` calls, ~25s, no code change — recipe in §2.3 |
| **OQ-C2** | Zero-rates-under-restriction posture: do nothing / warn at config time / unrestricted fallback? | Decides whether R1 is accepted, mitigated, or designed around. The fallback option *contradicts the merchant's stated intent* — not a call design can make alone. | Product decision. §4.2 recommends "warn", matching `probes/skydropx.ts:59–68` |
| **OQ-C3** | Should the **admin-audience** error name the restriction (e.g. *"no usable rates among the allowed carriers: fedex, dhl"*)? Storefront wording must NOT change. | Small but it is operator-facing copy. Carried from prior OQ-11. | Product decision; storefront constraint is fixed by `service.ts:1492–1497` |
| **OQ-C4** | Confirm ordering: allowlist lands **before** S4a/S4b/S5? | §8.5 argues yes and shows `tasks.md:44` is discharged, but that file asserts the opposite and a human owns the delivery plan. | Confirm, then record the S5 segment-4 precondition in the allowlist `tasks.md` |
| **OQ-C5** | Field shape — A (CSV `text`) or B (widen `FieldType`)? | ~150 lines and one MANUAL-QA surface. Storage is identical either way, so this can be deferred until after OQ-C1 — but not past design. | Depends on OQ-C1; §1.3 recommends B |

---

## 15. Ready for proposal?

**NO — blocked on OQ-C1.**

Everything internal is verified and settled: storage location (§1.1), the wire field (§3.1), both call
sites (§3.3), both-paths necessity (§3.4), empty semantics (§5, decided), the failure chain (§4.1), the
collision map and ordering (§8), and the slice plan (§10). The change is separable from slice W (§9)
and fits the 600-line budget in two chained PRs.

What is **not** settled is external and cheap: the carrier vocabulary. Proposing an admin picker for a
set nobody can enumerate would bake a guess into a spec. **Run the §2.3 sandbox probe first** — two API
calls — then `sdd-propose` can run with OQ-C2/OQ-C3/OQ-C4 answered inline by the human.
