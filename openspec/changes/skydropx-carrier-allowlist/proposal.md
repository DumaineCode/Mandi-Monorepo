# Proposal — `skydropx-carrier-allowlist`

**Phase**: SDD propose · **Mode**: interactive · **Artifact store**: both (file + Engram `sdd/skydropx-carrier-allowlist/proposal`)
**Tree**: `main` @ `b84602a` · every `file:line` below re-verified against the current tree in this session.
**Inputs**: `explore.md` (7 layers, R1–R9, OQ-C1…OQ-C5) · `c1-carrier-vocabulary.md` (measurement gate, closed OQ-C1).
**Evidence discipline**: **MEASURED** = observed in C1/M0. **DERIVED** = computed from measured rows by applying current code. **INFERRED** = reasoning only.

---

## 1. Intent — why now

The merchant restricts carriers for a **logistics reason, not a cost reason and not a blacklist**:

> *"solo dhl fedex y estafeta quedan cerca de mi ubicación y por lo tanto recolección gratuita"*

DHL, FedEx and Estafeta are the only carriers with a pickup point near his location, so only those three collect the package for free. Every other carrier means he personally drives the parcel to a drop-off.

Today the store sells shipping on whatever carrier is cheapest across the **16 carriers his account can quote** (MEASURED, C1 Q1). So the checkout routinely commits him to a manual drop-off he never agreed to. This change aligns **what the store sells** with **the pickup operation that actually exists**. Selection stays auto-cheapest (`selectCheapestRate`, `service.ts:672-683`) — only the input set narrows.

### Customer-visible consequence of getting it wrong

| Failure | What the customer sees | Evidence |
|---|---|---|
| Allowlist narrows the set but rates still exist | **Shipping gets more expensive.** DERIVED from C1 P1 (n=1 destination `06700`, n=1 parcel): unrestricted cheapest usable = `ampm/standard_ll` **35.47**; restricted to the merchant's 3 = `estafeta/estafeta_standard` **157.32**. **+121.85 MXN, 4.4×.** | `c1:120-161` rows × `isUsableRate` (`service.ts:662-665`) × `selectCheapestRate` |
| Allowlist yields zero usable rates | Calculated option loses its price → the flat "Gratis" option plus a *"carrier rates unavailable"* note. Sale survives. | `classifyQuoteResult` `shipping-quote.ts:373-377`; `selectCarrierRatesUnavailable` `checkout-reducer.ts:1036-1045` |
| …and the single flat option is gone | **"No shipping options." Revenue stopper.** | `selectQuoteStatus` `checkout-reducer.ts:935-937`; exactly ONE flat option exists (`so_01KYBF4E55TFK49S2S8TMNDDMR` "Gratis", `manual_manual`, `m0-measurements.md:146`) |
| A typo / an account-disabled token | HTTP **201**, `is_completed:true`, `rates:[]` in **~0.4s**. No error anywhere. Same stopper, reached from configuration. | MEASURED, C1 Q4, reproduced 5× |

The tradeoff is real and the merchant should own it explicitly: **he trades a higher quoted shipping price for free pickup.** This is not a cost-optimisation feature.

---

## 2. Scope

> **AMENDED at spec phase — the merchant cut this change to slices A + C.** Slices **B** and **D** are
> deferred to phase 2. The rest of this document was written against the four-slice plan and is preserved
> as the original record; §2 is the authoritative scope. See "Sections the cut invalidates" below.

### In scope — slices A + C only
1. **One global allowlist** on skydropx `public_config` — `allowedCarriers?: string[]`. No per-region/per-zone model. *(A)*
2. **Applies to the customer checkout quote ONLY** (`calculatePrice`, body literal `service.ts:845-849`). The label body (`service.ts:953-959`) stays byte-identical. *(C)*
3. **Empty/unset ⇒ ALL carriers.** The key is omitted from the wire body. Byte-identical body for every pre-existing row; no migration, no backfill. *(A + C)*
4. **Format validation in the upsert schema** (`validate-provider-payload.ts:44-71`) — lowercase-only, trimmed, non-empty, no duplicates; canonical sort at the write path. This is the replacement mitigation for B/D and it kills exactly the failure class C1 Q3 measured (`"DHL"`, `"Dhl"`, `" dhl "` each silently yield zero rates). *(A)*
5. **Admin helper text** on the allowlist field naming the semantics and, as an explicitly labelled *example*, the tokens this store uses — **without any hard-coded carrier vocabulary as a code constant** (R11). *(A)*
6. **Admin-side visibility that the label path is unrestricted** *(C)*: a server-log annotation when a purchased label's `provider_name` falls outside the active allowlist, plus a diagnostic log naming the active allowlist whenever a restricted quotation yields zero usable rates. Both compare `rate.provider_name` against the resolved allowlist and therefore need **no** `quotation_scope`.

### Deferred to phase 2 (slices B and D)
| Deferred | What it was for | Trigger that reopens it |
|---|---|---|
| **B** — `quotation_scope` modelling, `client.listCarrierServices()`, admin catalogue route | Supplying a bounded, real option set and a machine-readable `not_found_carriers` signal | The allowlist changes to a token C1 never verified; deployment against a different Skydropx account (R11) |
| **D** — bounded multi-select widget, save-time validation against `not_found_carriers` | Preventing a catalogue-valid / account-disabled token (C1 P15: `carssa`, `quiken`, `redpack`) | A second operator edits the field without the C1 artifact; the single flat shipping option is removed |

**Why the cut is defensible.** B and D exist to protect against **R2** — a token that is well-formed but
unresolvable returns HTTP 201 with `rates: []` in ~0.4s, no error anywhere (MEASURED, C1 Q4, 5 reproductions).
The merchant's three tokens are **already verified by the C1 measurement gate**: `dhl`, `fedex` and `estafeta`
exist in the catalogue, are lowercase, and are not among the three this account rejects. **R2 for the concrete
configuration is closed by measurement, not by code.** The exposure is *future* — when the list changes, when
another operator configures it, or when this ships against a different Skydropx account.

**What the cut knowingly does NOT cover.** A well-formed but non-existent token is still accepted at every
layer and still yields silent zero rates. That hole is an explicitly accepted residual risk, recorded with its
trigger conditions as **AR-1** in `specs/provider-settings/spec.md`.

### Out of scope
- **Slice W — the PRO webhook endpoint.** Stays in `skydropx-webhook-and-carrier-selection`. Zero shared files, zero shared runtime path.
- Per-region / per-zone / per-product allowlists.
- Customer-facing carrier choice in checkout; operator per-label rate picking.
- **Restricting the admin label purchase.** Deliberate (D2).
- **Any storefront copy change.** `service.ts:1492-1497` documents why the storefront message must stay generic; that reasoning is untouched here. `apps/storefront` must show **zero** changed lines.
- **Any budget constant.** C1's latency signal (1 carrier ≈1.9s vs 16 ≈9.6s) is n=3/cohort, one destination — a signal, not a gate. `explore.md:570-574` stands.
- **Any coverage probe.** OQ-C7 is an ACCEPTED RISK by merchant decision; R1/R1a ship declared. No coverage measurement is a requirement or a blocking gate.
- Runtime vocabulary derivation from observed `provider_name` (explore §11 option C) — future enhancement.

### Sections the cut invalidates (preserved but no longer authoritative)
- **§4 D4** (bounded multi-select + save-time validation) — not shipped; replaced by in-scope item 4.
- **§4 D5** — `FieldType` still widens, but the field is a canonicalising free-text list, **not** a bounded option set. D5's premise that "free text is dead" is knowingly relaxed and defended by format validation alone (AR-1).
- **§5 layer 7** and the §5 correction bullet claiming `client.ts` must gain a scope-returning path — moot. Under A + C the client needs no change, which restores `explore.md:272-278` for this scope.
- **§6** slice table rows B and D, and the "chain A → B → C → D" / feature-branch-chain shape. Delivery is **two PRs, each stacked to `main`**: A merges to `main`, then C merges to `main`. Revised estimate: A ≈ 515, C ≈ 320 changed lines.
- **§7 R2** mitigation column — the bounded multi-select and save-time validation are not shipped. Actual mitigation is format validation + the two diagnostic logs.
- **§8 OQ-C6** and **OQ-C8** — moot; both existed only to cost slice D. **OQ-C9** — resolved: server-log annotation, per order, no `quotation_scope` dependency.
- **§11 success criteria 3 and 4** ("tells the merchant which token was rejected", "the multi-select cannot express a token the live catalogue does not contain") — **not achievable in this change.** They move to phase 2 with slices B and D.

---

## 3. Capabilities

### New capabilities
- None.

### Modified capabilities
- `provider-settings`: a new non-secret skydropx list field with a bounded option set, canonical normalization, and save-time carrier validation that reports account-rejected selections.
- `skydropx-fulfillment`: the checkout quotation body carries `requested_carriers` when configured; `quotation_scope` is modelled and drives admin-audience diagnostics; the label path stays unrestricted and instrumented.

---

## 4. Settled product decisions (input, not open)

| # | Decision | Consequence for design |
|---|---|---|
| D1 | One global list | `public_config` JSON column (`provider-setting.ts:25`) — no new data model, no migration |
| D2 | Checkout quote only; **label path keeps all carriers** but the divergence must be **surfaced** | **Overrides `explore.md:310-328`**, which argued both paths must restrict. R6 becomes an accepted, instrumented escape hatch — see §7 |
| D3 | Empty/unset ⇒ ALL | Omit the key. C1 Q5b MEASURED that `[]` ≡ omitted, so this default is known-safe, not assumed-safe |
| D4 | Bounded multi-select **plus** save-time validation | Catalogue alone does not stop the `carssa`/`quiken`/`redpack` class (C1 P15) |
| D5 | Widen `FieldType` (explore Option B) | Free text is dead: matching is exact-string, untrimmed (C1 Q3), and tokens are unguessable — `ninetynineminutes`; `coordinadora` ≠ `coordi_mx` |
| D6 | This change lands **before** `checkout-shipping-quote-reliability` S4a/S4b/S5 | The `tasks.md:44` ordering claim is discharged (S1 landed); no remaining phase touches the quotation body literal |
| D7 | OQ-C3 resolved admin-side only | Admin-audience message may name `not_found_carriers`; storefront wording unchanged |

---

## 5. Approach — the seven layers, corrected by C1

| # | Layer | File · verified location | Change |
|---|---|---|---|
| 1 | Admin form model | `admin/routes/provider-settings/form-model.ts` — `FieldType` `:17`, `ProviderFormState` `:49-56`, `PROVIDER_FORMS.skydropx` `:79-155`, `initialFormState` loop `:196-204`, `buildUpsertBody` loop `:274-283`, `buildTestCandidate` loop `:304-315` | `+ "list"`, new `lists` bucket, 3rd branch ×3, canonical `normalizeCarrierList` (trim → lowercase → dedupe → sort) |
| 2 | HTTP schemas ×2 | `api/middlewares.ts` — `UpsertProviderSettingsBody` `:29-57`, `TestProviderConnectionBody` `:74-102` | `allowedCarriers: z.array(z.string()).optional()` in **both**. Non-negotiable: `validateAndTransformBody` forces `.strict()` (`:21-27`) — omit it here and the whole skydropx save 400s |
| 3 | Workflow schema + projection | `workflows/steps/validate-provider-payload.ts` — `skydropxUpsertSchema` `:44-71`, `PROVIDER_PUBLIC_FIELDS.skydropx` `:104-113`, projection loop `:188-193` | Add to both. Omit from `PROVIDER_PUBLIC_FIELDS` and the field validates then silently vanishes. **Never** `PROVIDER_SECRET_FIELDS` (`:88`) — `:167-186` makes secrets mandatory on a mode switch |
| 4 | Resolved-config types ×2 | `provider-settings/types.ts` `SkydropxResolvedConfig` `:62-80`; `skydropx-fulfillment/types.ts` `SkydropxCredentials` `:19-46` | `allowedCarriers?: string[]`. Both quote paths already read one resolved `config` — no new plumbing |
| 5 | Seed | `scripts/seed-provider-settings.core.ts` — skydropx entry `:101-126` | `publicEnv` + a `coerce` CSV split; the `coerce` mechanism already exists for `taxInclusive` `:121-125` |
| 6 | Wire body — **checkout only** | `skydropx-fulfillment/service.ts:845-849` | `requested_carriers` when non-empty, key omitted otherwise. **`service.ts:953-959` (label) is deliberately NOT changed** (D2) |
| 7 | `quotation_scope` + catalogue | `skydropx-fulfillment/types.ts:121-125`, `client.ts` | New `SkydropxQuotationScope` on `SkydropxQuotation`; new `listCarrierServices()`; a scope-returning quote path |

**Corrections C1 forces on the explore's plan:**
- ✅ `requested_carriers?: string[]` **already exists, unused**, at `skydropx-fulfillment/types.ts:95`. `createQuotation`/`quoteAndPoll_` forward the body verbatim (`client.ts:428-454`) — adding a key is transparent.
- ❌ **`explore.md:272-278` ("the client needs no change at all") is now WRONG.** `quoteAndPoll_` returns `quotation.rates ?? []` (`client.ts:453`) and **discards `quotation_scope`**. D4 and D7 both need it, so `client.ts` gains a scope-returning path. This is new work the explore did not cost.
- ⚠️ **Canonical ordering is a correctness requirement, not cache hygiene.** `credentialFingerprint` (`lib/provider-credentials.ts:111-119`) hashes *every* key of the resolved config, and `getClient_` (`service.ts:761-774`) re-keys the client cache on it. Unsorted lists fragment the cache; an **untrimmed** `" dhl "` is a silent checkout outage (MEASURED, C1 P13).
- ℹ️ Editing the allowlist drops the cached OAuth token → one cold token fetch, ~0.8–1.0s (`m0-measurements.md:75-80`). One-off per save. Accepted, documented.

---

## 6. Changed-line estimate and slice boundaries

The explore's **~280–400** predates the save-time validation probe, the catalogue endpoint + client method, the `quotation_scope` model, and D2's visibility requirement. Honest recomputation: **≈1250–1500 changed lines.** Budget is **600/PR**, so **four chained PRs**, each independently revertible.

| Slice | Content | Prod | Tests | Total | Verification | Rollback boundary |
|---|---|---|---|---|---|---|
| **A** — storage + layer parity, **not threaded** | Layers 1–5. `service.ts` and `provider-panel.tsx` untouched. Field persists and round-trips via API/seed; quotation bodies byte-identical | ~150 | ~245 | **~395** | `pnpm --filter @dtc/backend test:unit`; pinned test that an absent field ⇒ byte-identical body; pinned assertion that two configs differing only in `allowedCarriers` yield different fingerprints | Revert. Zero behaviour change either way; no migration, existing rows never touched |
| **B** — catalogue read + `quotation_scope` | `SkydropxQuotationScope`; `client.listCarrierServices()` (3-page pagination); admin `GET` route for the catalogue. Purely additive read; nothing consumes it yet | ~153 | ~140 | **~293** | Unit tests + one authenticated `curl` against the new admin route | Revert. No consumer exists yet |
| **C** — thread the checkout quote | `requested_carriers` into `service.ts:845-849` only; omit-when-empty; admin-audience message names `not_found_carriers`; allowlist annotation on the quote-vs-label delta log (`service.ts:1019-1029`) | ~77 | ~155 | **~232** | Unit tests: checkout body carries the list; **label body does NOT**; omit-when-absent; zero-rates-under-restriction; delta-log annotation | Revert ⇒ restriction stops applying, storage stays and is harmless |
| **D** — Admin widget + save-time validation | `provider-panel.tsx` 3rd render branch (multi-select fed by B) + warning display + `api.ts` wrapper (**~149 lines MANUAL QA, structurally untestable**); save-time validation step + warning channel (node-testable) | ~264 | ~110 | **~374** | Unit tests for the validation step; **documented MANUAL QA script** for the widget — never claimed as covered | Revert ⇒ field becomes API/seed-only again; C keeps working |

**Chain**: A → B → C → D. Hard dependency: C's admin message needs B's `quotation_scope`; D's multi-select needs B's catalogue route.
Chain shape: PR-A targets the feature branch; each later PR targets the previous PR's branch.

**Test harness reality.** Strict TDD ACTIVE for backend; runner `pnpm --filter @dtc/backend test:unit`. `.tsx` is **structurally uncollectable** — `jest.config.js` transforms only `^.+\.[jt]s$`, `testEnvironment: "node"`, `moduleFileExtensions: ["js","ts","json"]`. Every rule stays in `form-model.ts` (node-testable); `provider-panel.tsx` stays a dumb renderer. The wire-body idiom already exists at `service.unit.spec.ts:978`/`:1052`/`:1190` and extends to `bodyOf("/quotations").quotation.requested_carriers`.

---

## 7. Risks

| # | Risk | Severity (C1-updated) | Evidence | Mitigation |
|---|---|---|---|---|
| **R1** | Over-restriction reintroduces the revenue stopper | **HIGH** (unchanged, better quantified) | M0's 0/40 no-rate destinations rests on 5–8 carrier redundancy; the allowlist removes exactly that redundancy. One flat option is the whole net (`m0:146`) | Save-time validation (D4) + `not_found_carriers` in the admin message; the coverage probe in §8 is what would actually bound it |
| **R1a** | **NEW — FedEx contributed ZERO usable rates at the probed destination, and coverage is parcel-dependent** | **HIGH** | MEASURED, C1 **P1** (`06700`, L=20): `fedex_express_saver` + `standard_overnight` = `no_coverage`; `ltl_1_day` + `ltl_2_day` = `not_applicable` — FedEx yielded **nothing**. Only Estafeta (157.32/182.70) and DHL (292.71/340.41) priced. **BUT C1 P8** (same destination, unrestricted control, L=26) returns `fedex_express_saver` **508.21** and `standard_overnight` **109.98** — MEASURED. So "FedEx has no coverage there" is **false as a destination property**; it is a **(destination × parcel)** property | See §8. n=1 destination, n=2 parcels — do not overstate. What IS established: the merchant's set of **3 can behave as 2 or fewer for a given cart**, and a postal code served by neither DHL nor Estafeta yields an empty rate set caused by *configuration*, not a bug |
| **R2** | Wrong/unavailable token ⇒ silent zero | **HIGH → CONFIRMED DANGEROUS** (was "unknown") | MEASURED C1 Q4: HTTP **201**, `rates:[]`, ~0.4s, 5 reproductions. Partial tolerance (Q5) means one typo in a 3-carrier list degrades **invisibly and permanently** | Bounded multi-select kills typos/casing; save-time validation on `not_found_carriers` kills the catalogue-valid/account-disabled class (C1 P15: `{carssa,quiken,redpack}`). Never branch on `carriers_scoped_to` — it reports `ALL_AVAILABLE` while returning zero rates |
| **R4** | Non-canonical list order/whitespace | **MEDIUM → correctness, not hygiene** | `credentialFingerprint` `provider-credentials.ts:111-119`; MEASURED C1 P13 `" dhl "` ⇒ `not_found` ⇒ zero rates | Normalize (trim/lowercase/dedupe/sort) **once**, at the model layer, before it can reach the wire; pin with tests |
| **R6** | Quoted carrier ≠ purchased carrier | **MEDIUM — now an ACCEPTED divergence (D2), so it must be instrumented** | `service.ts:1019-1029` logs the delta today; the label path re-quotes unrestricted at `service.ts:953-959`. **Tension worth naming:** the label escape hatch can silently buy from a carrier that offers no free pickup — the exact operational cost this feature exists to remove | Minimum: annotate the delta log when the purchased `provider_name` is outside the allowlist. Plus admin copy stating that label purchase is intentionally unrestricted. Which surface carries it is a design call (§8) |
| **R10** | The parcel-dimension seam decides which carriers can quote at all | **MEDIUM → newly load-bearing** | `toParcelItems` `service.ts:689` is the ONLY place cart/order items become parcel inputs; C1 P1 vs P8 proves L=20 → L=26 flips FedEx from `no_coverage` to priced | Any coverage probe must sweep **parcel profiles as well as postal codes**, or it measures one cart shape and calls it national coverage |
| **R11** | Treating C1's 16-token list as production truth | **MEDIUM** | C1 "What was NOT measured" §2: SANDBOX only (`sb-pro.skydropx.com`). The production account may enable a different set | **Never hard-code the vocabulary.** Options come from the live catalogue at runtime; validity comes from the account's own probe. Both work unchanged if production differs |
| R3 | A skipped layer validates at one layer and is stripped at the next | MEDIUM | `middlewares.ts:21-27` forced `.strict()`; projection loop `:188-193` | Slice A does all five plumbing layers together and pins each with a test |
| R5 | S5's quote cache lands later without covering the allowlist | MEDIUM | S5 cache-key segment 4 is reserved for `requested_carriers` | Because `allowedCarriers` lives on the resolved config, segment 0 (`credentialFingerprint`) already discriminates. Slice A's fingerprint assertion is what makes that provable rather than asserted |

---

## 8. Open questions — what still needs the merchant / a measurement

| ID | Question | Status | How to close |
|---|---|---|---|
| **OQ-C6** | **NEW, UNMEASURED.** Does the `POST /quotations` response carry `quotation_scope.not_found_carriers` **before** `is_completed`? C1 proves it does when **all** tokens are bad (P3/P4/P5/P11/P12/P13/P15: 0 poll rounds). For mixed lists (P2/P6/P7/P14) the scope was only read **after** polling — so we do not know | **Blocks D's cost model.** If yes, save-time validation costs ~0.6s. If no, it can cost a full cycle (C1 P14 = 6470ms) | One probe: POST with `["dhl","mandi_not_a_carrier"]` and inspect the **POST response body only**, before any GET |
| **OQ-C7** | **R1a.** Do DHL/Estafeta/FedEx actually cover the country for real cart shapes? Run a coverage probe, or accept the risk? | **Merchant decision.** Precondition, or explicit accepted risk recorded in the spec | Probe the 40 M0 destinations × 2–3 parcel profiles with `requested_carriers:["dhl","fedex","estafeta"]`; report the count of (destination × parcel) pairs yielding **zero** usable rates. ~120 cycles, ~10 min at ~1 req/s |
| **OQ-C8** | Where does the save-time warning live? (a) reuse `test-connection`'s existing `{ok, detail}` channel — the `MISSING_ORIGIN_EMAIL_DETAIL` precedent (`probes/skydropx.ts:59-68`), already rendered at `provider-panel.tsx:222+`, ~40 lines; or (b) a true save-time hook, which needs a new warnings field on the upsert response + panel display, ~+90 lines | Merchant said *"saving triggers a validation"*. (a) is 90 lines cheaper and fully in-pattern but fires on **Test connection**, not **Save** | Merchant confirms whether validation-on-Test-connection satisfies the intent |
| **OQ-C9** | Which surface shows the label-path divergence (R6/D2)? Server log annotation only (~25 lines), provider-panel copy (~15, MANUAL QA), or an order-detail widget (~90, MANUAL QA)? | Design can pick if the merchant states whether he needs this **per order** or only **once, as a policy note** | One-line answer from the merchant |
| — | **The free-shipping option is the entire safety net.** If it is ever deleted, an over-restrictive allowlist turns straight into "no shipping options". Nothing in the code links the two decisions | Cannot be fixed inside this change (it is catalogue data, not code) | Record it in the spec as an operational constraint and in the runbook |

**CLOSED**: OQ-C1 (C1 gate) · OQ-C2 → warn at configuration time, now with a measured signal · OQ-C3 → admin-audience only · OQ-C4 → this change first · OQ-C5 → Option B.

---

## 9. Non-goals

1. No latency claim, and no budget constant touched.
2. No storefront copy change, ever, in this change.
3. No restriction of the admin label purchase (D2) — only visibility.
4. No per-region/zone/product allowlist; no new data model or migration.
5. No hard-coded carrier vocabulary anywhere (R11).
6. No unrestricted fallback re-quote when the restricted quote yields nothing — it would silently quote a carrier the merchant excluded and double the worst-case latency against an 18s budget.
7. No fix to `checkout-shipping-quote-reliability`'s artifacts, and no work on slice W.
8. No claim of test coverage for any `.tsx` file.

---

## 10. Rollback plan

- **Per slice**: revert the PR. Nothing in this change adds a column, a migration, or a backfill — `public_config` is an existing JSON column (`provider-setting.ts:25`) and it is rebuilt from scratch on every upsert (`validate-provider-payload.ts:188-193`).
- **After D ships, to disable the feature without a deploy**: clear the multi-select and save. `buildUpsertBody` (`:274-283`) omits empty fields, the projection copies only present fields, so the key disappears and the store returns to all-carriers immediately (bounded by the credential cache TTL).
- **After C ships, to disable via revert**: reverting C leaves the stored list in place and inert.
- **Orphaned data**: an `allowedCarriers` key left in `public_config` after a full revert is ignored by `mergeResolvedConfig` (`provider-settings/service.ts:108-127`) and by both quote paths. No cleanup required.

---

## 11. Success criteria

- [ ] With no `allowedCarriers` stored, both quotation bodies are **byte-identical to today** — pinned by a test, not by inspection.
- [ ] With `["dhl","fedex","estafeta"]` stored, the **checkout** body carries exactly that, sorted/trimmed/lowercased/de-duplicated, and the **label** body carries no `requested_carriers` — both pinned.
- [ ] Saving a carrier the account rejects tells the merchant **which token** was rejected, by name, before he leaves the page.
- [ ] The multi-select cannot express a token the live catalogue does not contain — no casing or typo path exists.
- [ ] Two resolved configs differing only in `allowedCarriers` produce different `credentialFingerprint` values — pinned.
- [ ] Storefront-facing wording is unchanged; `service.ts:1492-1497` still holds.
- [ ] A label bought from a carrier outside the allowlist leaves an unambiguous admin-visible trace.
- [ ] OQ-C7 is either measured or recorded as an explicitly accepted risk with the merchant's decision attached.
- [ ] `pnpm --filter @dtc/backend test:unit` green; every `.tsx` change listed as MANUAL QA with a written script.

---

## 12. Ready for next phase?

**Yes, with two caveats to relay to the merchant before `sdd-design` finalises Slice D.**

Slices **A**, **B** and **C** are fully specified and unblocked — all internal facts verified, all external behaviour measured. **OQ-C6** changes only Slice D's cost model, not its shape, and is one probe away. **OQ-C7** is the one that deserves a decision rather than a default: R1a is the sharpest risk in the change, and shipping the allowlist without knowing DHL+Estafeta's real coverage means accepting that a configuration change can empty a customer's shipping list in postal codes nobody has checked.
