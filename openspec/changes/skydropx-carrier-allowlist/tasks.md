# Tasks: skydropx-carrier-allowlist (slices A + C)

Authoritative source: `design.md` (**r2**, 1024 lines, post-adversarial-review). Delta specs
`specs/provider-settings/spec.md` (A) and `specs/skydropx-fulfillment/spec.md` (C) are co-equal authority.
`proposal.md` §2 only. Slices **B and D are OUT** (phase 2) — no task here may create work for them.

Delivery: **2 chained PRs, `stacked-to-main`** — **PR A → `main`, then PR C → `main`**. Ceiling **600 changed
lines per PR** (`additions + deletions`).

**Strict TDD is ACTIVE for backend.** Runner: `pnpm --filter @dtc/backend test:unit`. Every implementation task
is ordered **RED → GREEN**. `.tsx` is **structurally uncollectable** (`moduleFileExtensions: ["js","ts","json"]`,
design §6) — every `.tsx` item is **MANUAL QA** and must never be claimed as automated coverage.

### Three ID namespaces — do not conflate them

| Namespace | Range | Meaning |
|---|---|---|
| **Task ID** | `TA*` / `TC*` | The checkboxes below. `TA` = PR A, `TC` = PR C. |
| **Spec requirement** | `A1–A7`, `C1–C6` | Delta-spec requirements. Cited as `→ req A3`. |
| **File-plan row** | `A1–A6`, `C1–C7` | Rows of design §4. Cited as `row A2`. |

Design §6.1 states this collision explicitly. Every task below carries a `→ req` tag for traceability.

---

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines — **PR A** | **~401** (119 prod + 282 tests) · honest range 370–450 · **67%** of the 600 ceiling |
| Estimated changed lines — **PR C** | **~452** (105 prod + 347 tests) · honest range 410–510 · **75%** of the 600 ceiling |
| Estimated changed lines — combined | ~853 |
| 400-line budget risk | Medium |
| 600-line budget risk (this change's agreed ceiling) | **Low** — both PRs, with ≥25% headroom |
| Chained PRs recommended | Yes |
| Suggested split | PR A → PR C (2 stacked PRs) |
| Delivery strategy | force-chained (settled at preflight) |
| Chain strategy | stacked-to-main |

Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: Medium

**Reading of the risk line.** Both PRs individually exceed the generic **400**-line default, which is why the
line reads `Medium` — that is the literal guard contract. Against **this change's agreed 600-line ceiling**,
both are **Low** with real headroom (A 67%, C 75%). Neither PR is within 100 lines of the ceiling, so **no
sub-split line is pre-agreed for either**. The r1 A-i/A-ii split is **withdrawn** (design §4, D12) — it existed
only because r1's PR A was forecast at ~587/600; after D12 moved the admin surface to PR C, PR A lands at ~401
and a split would cost a stacked rebase and buy nothing.

**No decision is outstanding before apply.** Design §8 closes both open budget/scoping questions. Mode is
`auto`; proceed with PR A.

### Suggested Work Units

| Unit | Goal | PR | Base | Notes |
|------|------|----|------|-------|
| A | Storage, canonicalisation, format validation, seed. **Backend only. Not threaded. No admin surface.** Behavioural diff **empty** | PR A | `main` | Reverts as a plain revert. No migration, no backfill, **operator-invisible** |
| C | Checkout threading + 2 diagnostic logs + admin field/panel/copy | PR C | `main` (after A merges) | Strict superset dependency on A (reads `config.allowedCarriers`, typed in A). **C must not merge before A** |

```
main ──► PR A (storage)  ──merge──►  main ──► PR C 📍(threading + admin)  ──merge──► main
```

---

## PR-to-branch map

| PR | Branch | Base | Merges to | Rollback boundary |
|---|---|---|---|---|
| **A** | `feat/skydropx-allowlist-storage` | `main` @ `b84602a` | `main` | **Plain revert.** No column, no migration, no backfill — `public_config` is rebuilt from scratch on every upsert. An `allowedCarriers` key orphaned by the revert is copied onto the resolved config by `mergeResolvedConfig` and **read by nobody** — inert, no cleanup. After D12 the revert is also **operator-invisible**: PR A renders nothing, so reverting it cannot surprise anyone mid-configuration |
| **C** | `feat/skydropx-allowlist-checkout` | `main` (rebased after A merges) | `main` | **Plain revert, symmetric with the promise** — removes the restriction *and* the field that claims it, together. Three stated consequences: (1) a list configured before the revert stays in `public_config`, inert, no cleanup; (2) an operator **cannot clear** that stored list from the admin while C is reverted — the correct recovery is **re-apply C, then clear**, never a `psql` edit; (3) **C6 and C7 revert as a PAIR** — C7's `helpText` renderer is generic but C6 is its only producer; reverting C6 alone leaves dead render code, reverting C7 alone leaves a field whose entire safety story is copy that no longer renders |

**Why PR A ships no admin surface (D12 / F10) — do not re-order this.** r1 put the admin field, the helper text
and spec requirement **A6** in PR A, whose behavioural diff is *empty*. In the A→C window an operator would open
the panel, type `dhl, fedex, estafeta`, watch it round-trip canonically, read copy stating the restriction
applies to the checkout quotation — **and nothing whatsoever would be restricted**, with no error, no log, and
no way to tell. **Any task ordering that puts the admin field back into PR A is WRONG.**

---

## PR A — storage, canonicalisation, format validation, seed

**Backend only.** Behavioural diff **empty**: both quotation bodies are byte-identical to `main` whatever is
stored. Zero admin files. Zero storefront files. Zero `.tsx`. **No MANUAL QA at all** — PR A renders nothing.

Acceptance command for every task in this PR: `pnpm --filter @dtc/backend test:unit`

### Phase TA0 — Preconditions (no code)

- [x] **TA0.1** Cut `feat/skydropx-allowlist-storage` from `main` @ `b84602a`. Confirm the only untracked path is `openspec/changes/skydropx-carrier-allowlist/`. Do **not** touch `openspec/changes/checkout-shipping-quote-reliability/`.
- [x] **TA0.2** Confirm the scope contract before the first line: PR A touches **no** file under `apps/backend/src/admin/`, **no** file under `apps/storefront/`, and **not** `modules/skydropx-fulfillment/service.ts`. Any diff in those paths means the slice is wrong — stop and re-cut. → D12

### Phase TA1 — `lib/carrier-allowlist.ts`, the one place the rules live (row A1 · ~60 prod / ~85 test)

> **Note on `activeAllowlist` (resolves a §4 row A1 ↔ row C1 tension, does not re-open it).** Row A1 exports
> `activeAllowlist(unknown) → string[] | undefined` from the **lib**; row C1 shows a module-level
> `activeAllowlist(config)` in `service.ts`. The lib is **zero-import** (D2) and therefore cannot see
> `SkydropxCredentials`. So: the **guard on the raw value ships and is tested in PR A** (TA1.5/TA1.6); PR C adds
> only the thin service-local adapter that reads `config.allowedCarriers` and delegates (TC2.2). Resolve the
> name collision inside `service.ts` mechanically (import alias or distinct local name) — both readings of D11
> are satisfied either way.

- [x] **TA1.1 RED** — create `apps/backend/src/lib/__tests__/carrier-allowlist.unit.spec.ts`: `canonicalizeCarrierTokens` does trim → lowercase → drop empty → dedupe → **sort**. `["DHL"," dhl ","Fedex","","estafeta"]` → `["dhl","estafeta","fedex"]`. Run → RED. → req A3
- [x] **TA1.2 RED** — same file: `parseCarrierCsv("FEDEX, dhl ,estafeta,dhl")` → `["dhl","estafeta","fedex"]`; `parseCarrierCsv("")` and `parseCarrierCsv(" , , ")` → **`undefined`**, never `[]` (D6, design §0.5). Run → RED. → req A5
- [x] **TA1.3 RED** — same file: `findCarrierTokenViolations` collects **every** violation, not first-only (D8). Six cases — `["DHL"]`, `["dhl","Fedex"]`, `[" dhl "]`, `["dhl",""]`, `["dhl","dhl"]`, and a multi-violation paste — each asserting the result **names the offending entry AND the rule it broke**; one clean acceptance returns `[]`. Run → RED. → req A2
- [x] **TA1.4 RED** — same file: `sortCarrierTokens` sorts without mutating its input; `ALLOWED_CARRIERS_FIELD` is the **single** string literal for the field name. Run → RED. → req A3
- [x] **TA1.5 RED** — same file: `activeAllowlist` fail-open matrix. Structural (F1a): `"dhl"`, `42`, `null`, `undefined`, `[]`, `["dhl", 7]` → `undefined`. **Non-canonical (F1b, D11)**: `["DHL"]`, `[" dhl "]`, `["fedex","dhl"]`, `["dhl","dhl"]` → `undefined`. Canonical: `["dhl","estafeta","fedex"]` → returned **verbatim by value and never repaired — an owned COPY, not the live reference**. Run → RED. → req C1 (guard shipped in A, consumed in C) *(**Text corrected during the TC1–TC7 batch.** This task previously said "same reference semantics". Commit `f7b73db`/`547a6cc` deliberately changed `activeAllowlist` to return a copy: the value handed in is the one living inside `CredentialResolver.cache_` for the whole TTL, so returning it live let a downstream `.sort()`/`.push()` rewrite the allowlist inside the credential cache for every later request in that window. Value semantics — `toEqual`, byte-identical contents, no repair, no reorder — are what spec C1's "exactly the resolved canonical list" requires, and they are preserved. **The code is right; this task's wording was stale.**)*
- [x] **TA1.6 GREEN** — create `apps/backend/src/lib/carrier-allowlist.ts` with **zero imports** (D2 — pure string/array operations only): `ALLOWED_CARRIERS_FIELD`, `canonicalizeCarrierTokens`, `parseCarrierCsv`, `findCarrierTokenViolations`, `sortCarrierTokens`, `activeAllowlist`. Five distinct exports because five callers need **different** behaviour on the same input (§9.10) — do **not** collapse them behind one `normalizeCarrierList`. Tests → green.

### Phase TA2 — Upsert schema, public-field set, projection (row A2 · ~27 prod / ~90 test)

- [x] **TA2.1 RED** — `apps/backend/src/workflows/steps/__tests__/validate-provider-payload.unit.spec.ts`: `allowedCarriers` is present in `PROVIDER_PUBLIC_FIELDS.skydropx` and **absent** from `PROVIDER_SECRET_FIELDS`. **UPDATE the existing exact `.toEqual([...])` at `:152-161` by adding the token to the expected array.** Do **NOT** loosen it to `toContain` — that assertion is the only thing in the suite that catches a *silent addition* to the public-field set (design §6.1 callout; this is the single most likely shortcut in slice A). Run → RED. → req A1
- [x] **TA2.2 RED** — same file: the six rejection cases of TA1.3 driven through `skydropxUpsertSchema`, each asserting the error message names the entry and the rule; one acceptance case parses clean. Run → RED. → req A2
- [x] **TA2.3 RED** — same file: the projection **sorts** (`["fedex","dhl","estafeta"]` → stored `["dhl","estafeta","fedex"]`); unsorted input is **normalised, not rejected**; upsert with `[]` → **no key**; upsert omitting the field → **no key**. Run → RED. → req A3, A4
- [x] **TA2.4 GREEN** — `apps/backend/src/workflows/steps/validate-provider-payload.ts`: (a) append `allowedCarriers: z.array(z.string()).optional()` **LAST** inside `.extend({})` `:44-59`; (b) add a **NEW chained `.refine`** *after* the existing baseUrl refine `:63-71` calling `findCarrierTokenViolations` — **never edit the existing refine** (§7.1 rule 3: Zod composes chained refines; folding them guarantees a future conflict); (c) append `"allowedCarriers"` **LAST** to `PROVIDER_PUBLIC_FIELDS.skydropx` `:104-113`; (d) the projection loop `:188-193` consults a new declarative `PROVIDER_PUBLIC_TRANSFORMS` map (`{ skydropx: { allowedCarriers: sortCarrierTokens } }`) — **not** an inline `if (field === "allowedCarriers")` (D6 posture / m-6). Tests → green.

### Phase TA3 — HTTP schemas, both of them (row A3 · ~6 prod / ~30 test)

- [x] **TA3.1 RED** — `apps/backend/src/api/admin/provider-settings/__tests__/middlewares.unit.spec.ts`: **schema symmetry** — ONE body object carrying `allowedCarriers` is parsed against **both** `UpsertProviderSettingsBody` and `TestProviderConnectionBody` and **neither rejects**; a body **omitting** the key still passes both under `validateAndTransformBody`'s forced `.strict()` (`:21-27`). Run → RED. → req A2
- [x] **TA3.2 GREEN** — `apps/backend/src/api/middlewares.ts`: append `allowedCarriers: z.array(z.string()).optional()` to the skydropx block of **both** `UpsertProviderSettingsBody` `:29-57` and `TestProviderConnectionBody` `:74-102`. **Bare array, no token rules** — deliberate (design §4, m-9): duplicating the rule across two schemas is exactly how spec A2's "the two must never diverge" gets violated. Enforcement lives once, in `skydropxUpsertSchema`. Tests → green.

### Phase TA4 — Resolved-config plumbing (rows A4 + A5 · ~16 prod / ~18 test)

- [x] **TA4.1 RED** — `apps/backend/src/modules/provider-settings/__tests__/service.unit.spec.ts`: round-trip `prepareProviderSettingRow` → `mergeResolvedConfig` carries `allowedCarriers` onto the resolved config; a **pre-existing row with no key** resolves with **no property** (not `[]`, not `undefined`-valued); a mode-switch save succeeds **without re-entering** the list; `encrypted_secrets` carries no carrier token. Run → RED. → req A1, A4
- [x] **TA4.2 GREEN** — append the optional prop **LAST** in both interfaces, each with one doc line: `modules/provider-settings/types.ts` → `SkydropxResolvedConfig.allowedCarriers?: string[]` (`:62-80`); `modules/skydropx-fulfillment/types.ts` → `SkydropxCredentials.allowedCarriers?: string[]` (`:19-46`). **Both land in PR A on purpose** (§9.6) so PR C's diff is purely behavioural and PR A stays a pure-storage revert. Tests → green.

### Phase TA5 — Seed (row A6 · ~10 prod / ~30 test)

- [x] **TA5.1 RED** — `apps/backend/src/scripts/__tests__/seed-provider-settings.unit.spec.ts`: `SKYDROPX_ALLOWED_CARRIERS="FEDEX, dhl ,estafeta,dhl"` → stored `["dhl","estafeta","fedex"]`; **unset** → no key; **`" , , "` → no key** (this is the D6 gap — today's `buildPublicConfig` would persist `[]`); `allowedCarriers` is **NOT** in `requiredEnv`. Run → RED. → req A5
- [x] **TA5.2 GREEN** — `apps/backend/src/scripts/seed-provider-settings.core.ts`: add `publicEnv.allowedCarriers: "SKYDROPX_ALLOWED_CARRIERS"` (`:112-118`); `coerce.allowedCarriers` (`:121-125`) → `parseCarrierCsv`; make `buildPublicConfig` (`:167`) **skip `undefined`** — a **generic, provider-agnostic** two-line change, no carrier knowledge in the seed loop (D6). Do **NOT** add it to `requiredEnv` `:103-107`. Tests → green.

### Phase TA6 — Regression pins (0 production lines — do not budget any)

> These two are **PINS, not RED→GREEN pairs**. They pass on `main` the moment the types allow them to compile.
> Stated honestly so `sdd-verify` does not read a green pin as evidence of new behaviour.

- [x] **TA6.1 PIN** — `apps/backend/src/lib/__tests__/provider-credentials.unit.spec.ts`: two configs differing **only** in `allowedCarriers` produce **different** `credentialFingerprint`s; two differing only in **array order** also differ (`:111-119` sorts keys but not array values — design §0.4). This is what makes `getClient_`'s cache rebuild on an allowlist change, and what F7 depends on. → req A3, A7
- [x] **TA6.2 PIN** — `apps/backend/src/api/store/provider-config/__tests__/public-config.unit.spec.ts`: `buildPublicProviderConfig` output has **no skydropx key at all**, therefore no `allowedCarriers` (design §0.3 — the projection returns only `openpay`/`mercadopago`). **Zero production lines**; A1 scenario 3 ships as a pin. → req A1

### Phase TA7 — Acceptance and STATIC gates (PR A)

- [x] **TA7.1 Acceptance** — `pnpm --filter @dtc/backend test:unit` green, all 8 touched spec files. **RESULT: 547 passed / 548, 27 of 28 suites green.** The single failure is `openpay-payment › authorizePayment — fresh charge` (`service.unit.spec.ts:363`, `use_3d_secure` expected `true`, received `false`) — **pre-existing on clean `main` @ `b84602a`**, verified against the baseline run before any file was touched (baseline: 497 passed / 498, same single failure). Not caused by and not in scope for this change.
- [x] **TA7.2 STATIC gate 1 — storefront freeze** — `git diff --stat b84602a -- apps/storefront` prints **nothing**. **PASS — empty.**
- [x] **TA7.3 STATIC — no admin surface (D12)** — `git diff --stat b84602a -- apps/backend/src/admin` prints **nothing**. **PASS — empty.** (Note: `src/api/admin/provider-settings/__tests__/` IS touched — that is the admin *HTTP API* tree, not the admin *UI* tree this gate names. No `.tsx`, nothing rendered.)
- [x] **TA7.4 STATIC — behavioural freeze** — `git diff --stat b84602a -- apps/backend/src/modules/skydropx-fulfillment/service.ts` prints **nothing**. **PASS — empty.** Both quotation bodies are byte-identical to `main`; nothing sends `requested_carriers`.
- [x] **TA7.5 STATIC gate 5 — no carrier vocabulary (R11)** — **PASS — zero production hits.** Searched `apps/backend/src` excluding `**/__tests__/**`, word-boundary case-insensitive, for all 18 distinct C1 tokens (`afimex ampm coordi_mx coordinadora dhl estafeta fedex imile jtexpress ninetynineminutes paquetexpress punto_post sendex tresguerras yaslan carssa quiken redpack`). One hit was found and removed during the gate: a doc comment in `lib/carrier-allowlist.ts` cited the measured malformed values verbatim. It was not a constant, enum, union, validation set or option list — so not an R11 violation in substance — but PR A's bar is literally *zero* production hits, so the comment was reworded to keep the citation without the literals. Gate is now unambiguous rather than arguable. **REGRESSED then RE-FIXED.** `verify-report.md` §3 caught 3 fresh hits at `lib/carrier-allowlist.ts:34,35,133`, all doc comments reintroduced by `77927da` after this gate was signed off. Reworded again in `7f673c3` (comment-only, zero behaviour change, `carrier-allowlist.unit.spec.ts` 33/33 green). **Re-run at the head of the TC1–TC7 batch: zero production hits. PASS.**
- [ ] **TA7.6 Budget check** — ⚠️ **EXCEEDED — REPORTED, NOT SILENTLY SPLIT.** Real number: **826 changed lines** of code (`git diff --shortstat main -- apps/` → 823 insertions + 3 deletions, 13 files). Ceiling is **600**; forecast was **~401**. Split into **271 production** (forecast 119) and **555 test** (forecast 282). 107 lines were already removed in a dedicated trim pass (`1bb6dcc`) by table-ising repeated cases and compressing prose; reaching 600 from here would require deleting spec-mandated scenarios, not prose. **The forecast was wrong, not the implementation bloated** — see the arithmetic in `apply-progress.md` §Budget. Decision is the orchestrator's: accept `size:exception`, or split PR A (the r1 A-i/A-ii line was withdrawn only because PR A was forecast at 401 — that premise no longer holds). *(Whole-tree `git diff --shortstat main` reads 4462 because this change's own `openspec/changes/skydropx-carrier-allowlist/` planning artifacts were untracked at `b84602a` and are committed on this branch; they are 3639 of those lines and are not code review surface.)*

---

## PR C — thread the checkout quotation, instrument the divergence, and expose the field

Three production files: one backend (`service.ts`), one admin `.ts` (`form-model.ts`), one admin `.tsx`
(`provider-panel.tsx`). `apps/storefront` shows **zero** changed lines. This is the PR where the promise and the
behaviour ship **atomically** (D12). **All four MANUAL QA items land here** — they moved with the field.

Acceptance command for every automated task in this PR: `pnpm --filter @dtc/backend test:unit`

### Phase TC0 — Preconditions (no code)

- [~] **TC0.1 WAIVED by the maintainer** — the PR-A-merged-first precondition does not apply. The maintainer is the sole developer on this repo and is opening **no pull requests at all**; nothing is being merged to `main`. PR A's code is already on `feat/skydropx-allowlist-storage` and stays there, so slice C's superset dependency (reads `config.allowedCarriers` typed by TA4.2, calls the lib guard from TA1.6) is satisfied *on the branch* rather than *through `main`*. The dependency itself is intact and was verified: `tsc --noEmit` clean, guard imported and exercised.
- [~] **TC0.2 SUPERSEDED by the waiver** — `feat/skydropx-allowlist-checkout` was **not** cut. Slice C lands as commits on `feat/skydropx-allowlist-storage`. The scope contract still held and was checked: **zero** files under `apps/storefront/`, **zero** `.tsx` (TC10.1 is a later batch), `openspec/changes/checkout-shipping-quote-reliability/` untouched. **All STATIC gates re-based from `b84602a` to `91892e0`** — the branch was rebased and every gate in this file is written against the stale base.

### Phase TC1 — Test harness first: the `bodiesOf` helper (M-5 · ~8 test lines)

> **Test infrastructure, not production behaviour — it has no RED of its own. It is the enabler of TC3.1's RED,
> which is silently vacuous without it.** `STATIC` — `service.unit.spec.ts:568-570`'s `bodyOf` is `.find()`-based
> and returns the **FIRST** matching POST. In a run that issues a checkout quotation *and* a label quotation —
> exactly what spec C2 scenario 2 requires — `bodyOf("/quotations")` returns the **checkout** body for **both**
> assertions. The "label body has no `requested_carriers`" assertion is then evaluated against the checkout body:
> it fails if the checkout is correct, or passes vacuously if both are broken. Either way the test does not test
> what it claims. **If TC1.1 is skipped, spec C2 scenario 2 is silently unmet.**

- [x] **TC1.1 HARNESS** — in `apps/backend/src/modules/skydropx-fulfillment/__tests__/service.unit.spec.ts`, add an **indexed sibling** `bodiesOf(fragment)` next to `bodyOf` (`filter` + `map`, returns an array of parsed bodies). **Leave `bodyOf` untouched** so its three existing call sites do not move — nothing is migrated. → enables req C2 **DONE** — `bodiesOf` added immediately after `bodyOf`; `bodyOf` and all its call sites are byte-identical. *(Deviation, recorded: the slice-C tests are nested inside the `createFulfillment` describe rather than a new top-level one, because `bodiesOf`, `order`, `fulfillment`, `fulfillmentItems`, `quoteRates` and `successShipment` all live at that scope and TC3.1 needs every one of them in a single run. Hoisting them would be churn against a merge surface §7.1 rule 2 requires kept minimal.)*

### Phase TC2 — The checkout quotation carries the allowlist (row C1 · ~16 prod)

- [x] **TC2.1 RED** — `service.unit.spec.ts`: with a stored canonical list, `bodyOf("/quotations").quotation.requested_carriers` deep-equals it in the **same order**. With **no** property, `Object.keys(body.quotation)` deep-equals **`["address_from","address_to","parcels"]`** — a real byte-identity assertion, **not** a `toMatchObject` that would pass with extra keys present. With `[]`, same three keys. Run → RED. → req C1
- [x] **TC2.2 RED** — `service.unit.spec.ts`: **D11 fail-open matrix.** `describe.each` over `["DHL"]`, `[" dhl "]`, `["fedex","dhl"]`, `["dhl","dhl"]`, `"dhl"`, `42`, `null`, `["dhl", 7]` → **every one** yields `Object.keys(body.quotation)` deep-equal to the three-key list, `calculatePrice` does **not** throw, and an explicit `expect(body.quotation).not.toHaveProperty("requested_carriers")` so a **"helpfully canonicalised" implementation FAILS**. The four *non-canonical* cases are the ones r1's D9 would have sent to the wire — `MEASURED` C1 Q3/P13: HTTP 201, `is_completed:true`, `rates: []`, a silent total checkout outage. Run → RED. → req C1
- [x] **TC2.3 GREEN** — `apps/backend/src/modules/skydropx-fulfillment/service.ts`: add the module-level `activeAllowlist(config)` adapter delegating to the lib guard from TA1.6 (see the TA1 note on the name collision). In `calculatePrice` — `config` is already in scope (`:801`) — append the **conditional spread LAST** inside the `quotation` object literal `:845-849`: `...(allowed ? { requested_carriers: allowed } : {})`. Spreading `{}` contributes **no key**; appending last preserves key **order**, so byte identity is a property of the construction, not of a reviewer's attention. **Rejected**: `requested_carriers: allowed` with a possibly-`undefined` value — `JSON.stringify` drops it so the bytes match, **but the in-memory object gains a key** that every `Object.keys` / logging / cache-key consumer sees (D3). Tests → green. **DONE** — adapter added next to `isUsableRate` as `activeAllowlist(config)`, delegating to the lib guard imported as `canonicalAllowlist` (import alias resolves the name collision). Conditional spread appended LAST. The rejected alternative stayed rejected.

### Phase TC3 — The label body stays byte-identical (row C2 · 0 prod)

- [x] **TC3.1 RED** — `service.unit.spec.ts`, **one run, both bodies**, using **`bodiesOf`, NOT `bodyOf`**: assert `bodiesOf("/quotations").length === 2` **first** (so a future refactor that collapses or reorders the two quotations fails loudly instead of silently re-pointing index `1` at something else), then `[0]` (checkout) **has** `requested_carriers` and `[1]` (label) **does not**; the shipment body is unchanged. Run → RED. → req C2
- [x] **TC3.2 GREEN by construction — NO production edit.** `service.ts:950-963` (label quotation) and `:993-1016` (shipment body) are **not touched**. The guarantee is proven by TC3.1 plus STATIC gate 2 (TC12.3), not by a promise. → req C2

### Phase TC4 — Restriction changes the input set only (row C5 · 0 prod)

- [x] **TC4.1 RED** — `service.unit.spec.ts`: zero usable rates under an active restriction throws the **existing** `UNEXPECTED_STATE` **and** issues **exactly one** `POST /quotations` in `fetchMock.mock.calls`. **No unrestricted fallback re-quote** — it would silently quote an excluded carrier and double worst-case latency (F4). Cheapest-rate tie-break unchanged. Run → RED. → req C3 **Landed as a PIN, not a RED — stated honestly.** With no unrestricted-fallback code anywhere in `fetchUsableRates_`, this assertion passes on the untouched tree; it is a regression pin against a future re-quote, exactly like TA6.1/TA6.2. `sdd-verify` must not read its green as newly-observed behaviour.
- [x] **TC4.2 GREEN by construction — NO production edit.** `selectCheapestRate` `:672-683`, `isUsableRate` `:662-665`, and the budget constants `:275` / `:288` are **not touched**. No latency claim is made or relied upon (§8). → req C3

### Phase TC5 — C4 diagnostic, and the frozen throw literal (row C3 · ~14 prod)

- [x] **TC5.1 RED** — `service.unit.spec.ts`, logger spy: a **restricted** zero-rate **checkout** call logs the applied tokens, **and** the thrown `error.message` is byte-identical to **`"Skydropx returned no usable rates for this shipment."`** and contains **no token and no list length**. Run → RED. → req C4
- [x] **TC5.2 RED** — `service.unit.spec.ts`: an **unrestricted** zero-rate call logs **no** annotation. Run → RED. → req C4
- [x] **TC5.3 RED** — `service.unit.spec.ts`: a **label-path** zero-rate call logs **no** annotation **even with a configured allowlist**. This is the test that catches the naive implementation keying on the *configured* list — per spec C2 the label quotation carries **no** `requested_carriers`, so such a log would blame a restriction that was never applied and send an operator to edit a field that had nothing to do with the failure (D4). Run → RED. → req C4
- [x] **TC5.4 GREEN** — `service.ts`: `fetchUsableRates_`'s declaration `:1479-1482` gains a third **optional** param `appliedAllowlist?: string[]`. The **checkout** call site `:853` passes it; the **label** call site `:962` passes **nothing**, so the label path is *structurally* incapable of producing the annotation. Inside `if (!usable.length)` `:1505`, **before** the existing throw, add an **ungated** `this.logger_.warn` naming the applied tokens. **The `MedusaError` message literal at `:1508` is NOT edited.** Tests → green. **DONE.** Anchors re-located and confirmed un-drifted: declaration `:1479-1482`, checkout call site `:853`, label call site `:962`, throw `:1504-1510` — all exactly where `tasks.md` says, at merge-base `91892e0`.
- [x] **TC5.5 STATIC gate 4 — D10 throw-literal freeze (explicit gate, not a footnote)** — `git diff b84602a -- apps/backend/src/modules/skydropx-fulfillment/service.ts` shows **NO hunk intersecting `:1504-1510`**. **Why this gate exists**: under strict TDD the cheapest mechanical way to green a RED assertion that names a literal is to **edit the literal**, and `:1508` is on the **public** `POST /store/shipping-options/:id/calculate` path (`:1492-1497` documents verbatim pass-through to the storefront) — in a PR whose stated contract is that the storefront diff is empty. Note `:1499` (`"Skydropx could not quote this shipment."`) is the **catch** branch and *is* audience-split; `:1505` is the **zero-usable-rates** branch and is **not**. r1 asserted the wrong one of the two. **Gates 2 and 3 do not cover this region. This one does.** → req C4 **PASS at `91892e0`.** `git diff 91892e0 HEAD -- .../service.ts` contains **zero deleted lines** anywhere in `:1504-1510`; the only two deletions in the whole file diff are `-      "storefront"` (the checkout call site, TC5.4's own edit) and `-    audience: RateAudience` (the declaration, TC5.4's own edit). The `:1505-1510` statement was extracted from both revisions and `diff`ed: **byte-identical**. *(Gate wording note: the new `logger_.warn` is an insertion after old `:1505`, so a `git` hunk header unavoidably abuts the region — no placement of a log inside the zero-rate branch can avoid that. The operative bar, per the maintainer, is that no CHANGED line touches the throw literal. It does not.)*

### Phase TC6 — C5 divergence trace, appended never edited (row C4 · ~14 prod)

- [x] **TC6.1 RED** — `service.unit.spec.ts`: a purchase with `provider_name: "ampm"` under a stored `["dhl","estafeta","fedex"]` emits a `logger_.warn` naming the order `display_id`, the purchased carrier and the list — **and the purchase completes**. C5 is visibility-only by construction; a `provider_name` casing drift produces a **spurious log**, never a blocked purchase (F8). Run → RED. → req C5
- [x] **TC6.2 RED** — `service.unit.spec.ts`: an order with **absent or non-numeric** `shipping_methods[0].amount` **still emits** the new entry (it does not inherit the `Number.isFinite(quotedAmount)` gate) **AND** the existing quote-vs-label delta log is **byte-identical to its pre-change form**. Run → RED. → req C5
- [x] **TC6.3 RED** — `service.unit.spec.ts`: an **in-list** purchase emits **no** new entry; with **no allowlist configured**, nothing new is emitted at all. Run → RED. → req C5
- [x] **TC6.4 GREEN** — `service.ts`: append a **new statement immediately AFTER** the untouched `:1019-1029` block. `config` is in scope (`:977`, `:1001-1003`). It fires when the resolved allowlist is active **and** `!allowlist.includes(rate.provider_name)`; `logger_.warn`; never blocks the purchase. **`:1019-1029` is NOT edited, byte for byte** (D5 / §9.2): the launch brief's *"remove the `Number.isFinite(quotedAmount)` gate at `:1022`"* is **rejected in favour of the spec** — removing it would make the existing log fire on non-finite amounts and print `quoted=NaN … delta=NaN MXN`, which is neither "exactly as before" nor byte-identical, and would break two of spec C5's own scenarios. **"Not inherited" is satisfied by not being inside the `if`.** Tests → green. **DONE** — pure insertion, `@@ -1030,0 +1058,21 @@`, zero old lines consumed. The launch brief's gate-removal stayed rejected.
- [x] **TC6.5 STATIC gate 3 — existing delta-log freeze (D5)** — the same diff shows **no hunk intersecting `:1019-1029`**. This also removes that block from the merge surface with S4a/S4b entirely (§7.1 rule 4). → req C5 **PASS at `91892e0`.** Zero deletions in the region; `:1019-1029` extracted from both revisions and `diff`ed → **byte-identical** (it now sits at `:1046-1056`).

### Phase TC7 — Audience split stays frozen (row C5 · 0 prod)

- [x] **TC7.1 RED** — `service.unit.spec.ts`: the `storefront`-audience message is exactly `"Skydropx could not quote this shipment."` with **no token and no list length**; the `admin` audience keeps upstream detail. Run → RED (or PIN if already covered — state which). → req C6 **Landed as a PIN** — the audience split is already covered by the two pre-existing tests at `service.unit.spec.ts:276-311` (storefront) and `:313-359` (admin). The new test adds what those do not: the same split **under an active allowlist**, asserting the storefront message carries no carrier token and no list length.
- [x] **TC7.2 GREEN by construction — NO production edit.** `service.ts:1484-1502` and `:1492-1500` are **not touched**. *(r1 wrote the freeze as `:1479-1502`, which overlaps the `:1479-1482` declaration TC5.4 **does** edit — corrected in r2 to `:1484-1502`.)* → req C6 **CONFIRMED** — `:1484-1502` extracted from both revisions: byte-identical.

### Phase TC8 — Admin form-model: the field, the copy, the canonicaliser (row C6 · ~55 prod / ~75 test)

- [x] **TC8.1 RED** — `apps/backend/src/admin/routes/provider-settings/__tests__/form-model.unit.spec.ts`: the form CSV `DHL, dhl , Fedex,,estafeta` produces `["dhl","estafeta","fedex"]` in **both** `buildUpsertBody` **and** `buildTestCandidate`; `initialFormState` hydrates a stored array into a **display CSV**. Run → RED. → req A3 (admin half)
- [x] **TC8.2 RED** — same file: the new `FieldDef` carries **`optional: true`** (D13). `STATIC` — `provider-panel.tsx:195` computes `required = field.secret ? … : !field.optional`, so omitting the flag renders a required `*` on a field whose entire semantic is **"empty means all carriers"**; an operator seeing that either invents a value he does not want — restricting his own checkout by accident — or concludes the form is broken. **Asserted here because `.tsx` cannot be.** Run → RED. → req A4, A6
- [x] **TC8.3 RED** — same file: the `helpText` copy carries semantics **1–4 plus §9.8's corrected 5–6** — an unrecognised token is **silently ignored and that carrier simply stops appearing**, and zero rates occur **only when every token is unrecognised** (`MEASURED` C1 Q5 partial tolerance; C1 Q4/P15, 5 reproductions). **Plus a NEGATIVE assertion that the copy does NOT claim a single bad token yields zero rates** — without it the r1 wording would still pass. Assert every carrier token appears **only** inside the `Ejemplo:` clause. Run → RED. → req A6
- [x] **TC8.4 GREEN** — `apps/backend/src/admin/routes/provider-settings/form-model.ts`: `FieldType` `:17` += `"list"`; `FieldDef` `:19-26` += `helpText?: string`; add the local `canonicalizeCarrierInput` (the **D2 admin-bundle copy** — `src/admin` is excluded from the backend `tsconfig` and is a separate Vite bundle, so the rule is satisfiable once **per bundle**, not once globally); append the field **LAST** to `PROVIDER_FORMS.skydropx.fields` `:84-154` **with `optional: true`** and the §4.1 Spanish copy; add `"list"` branches to `initialFormState` `:196-204`, `buildUpsertBody` `:274-283`, `buildTestCandidate` `:304-315`. **Append at the tail** — D14 accepts the two costs (the allowlist renders below Client ID/Secret; a public field lands after two secret ones) because inserting mid-list collides with S4a's `originColonia` and **a worse-ordered field is cheaper than a mis-merged one** (§7.1 rule 1). Reordering is a zero-risk follow-up once S4a lands. Tests → green.

### Phase TC9 — Contract test, three legs (M-3 / §6.6 · ~64 test lines)

- [x] **TC9.1 PIN (drift detector — RED only if the canonicalisers already disagree)** — create `apps/backend/src/admin/routes/provider-settings/__tests__/carrier-allowlist-contract.unit.spec.ts` with **ONE shared `describe.each` input table** driving all three legs, so a hostile CSV added once hardens three paths. **Leg 1**: `canonicalizeCarrierInput` (admin copy) ≡ `canonicalizeCarrierTokens` (backend) — catches bundle-boundary drift, which no unit test could otherwise see and only `medusa build` would surface (D2, §0.1; precedent: `origin-contract.unit.spec.ts`). **Leg 2**: every form output `safeParse`s clean against `skydropxUpsertSchema`. **Leg 3 (M-3 — DO NOT SKIP)**: `skydropxUpsertSchema.safeParse({ ...validBase, allowedCarriers: parseCarrierCsv(csv) }).success === true`. Leg 3 exists because **the seed bypasses every validation layer** — `seedFromEnv` → `buildPublicConfig` → `prepareProviderSettingRow` → `createProviderSettings` never touches `skydropxUpsertSchema`, `api/middlewares.ts`, or the workflow. **D11 stops the outage; leg 3 stops the lie** (F11): without it, an operator sets `SKYDROPX_ALLOWED_CARRIERS`, the deploy reports success, and the store quotes **every** carrier forever. → req A2, A3, A5

### Phase TC10 — The one `.tsx` edit in the entire change (row C7 · ~6 prod)

- [x] **TC10.1 GREEN — NO AUTOMATED COVERAGE IS POSSIBLE** — `apps/backend/src/admin/routes/provider-settings/components/provider-panel.tsx`: add a **generic** `{field.helpText ? <Text size="small" className="text-ui-fg-subtle">…</Text> : null}` inside the non-boolean branch `:198-219`. The panel gains **no allowlist rule of its own** (spec A6). **No input change is needed** (D7): the render loop branches on `field.type === "boolean"` `:175` and otherwise renders `<Input type={field.type === "password" ? "password" : "text"}>` `:206`, so a new `"list"` variant renders as a plain text input with **zero** `.tsx` change and no exhaustive switch to break. **This file is `.tsx` — outside `moduleFileExtensions`. The runner cannot see it. Verification is TC11 (MANUAL), never the test suite.** → req A6

### Phase TC11 — MANUAL QA — NOT covered by the runner, must never be claimed as covered

> **`sdd-verify` MUST NOT claim automated coverage of M1–M4.** These are separated from every automated task
> above on purpose. After D12 all four land in PR C, because the field they exercise ships in PR C. **PR A has
> no manual QA at all** — it renders nothing.

- [ ] **TC11.1 MANUAL (M1)** — In a running admin, the allowlist field **renders**, **accepts input**, and **shows its helper text**. Not automatable: `provider-panel.tsx` is `.tsx`.
- [ ] **TC11.2 MANUAL (M2)** — Operator enters three carriers → save → panel reports success → **re-read shows the canonical list**; then clear → save → **the field is empty and no key is stored**. Needs a running admin + backend. → req A6 (MANUAL scenario)
- [ ] **TC11.3 MANUAL (M3)** — **Skydropx actually honours `requested_carriers`.** **No unit test can prove this.** It is `MEASURED` in C1 — sandbox, one destination, one account. The AUTO tests prove the **request body carries the key** and **nothing more**. Conflating the two is the single most likely false claim in this change's verification.
- [ ] **TC11.4 MANUAL (M4)** — The restriction is effective end-to-end **within the propagation window with no restart** (req A7's live behaviour). The unit tests prove the fingerprint/cache **mechanism** (TA6.1), not the live window. Expect **one cold OAuth token fetch (~0.8–1.0s)** on the first quotation after a save — a new fingerprint rebuilds the client, discarding its cached token. One-off per save, **accepted** (§8).

### Phase TC12 — Acceptance, STATIC gates and budget (PR C)

- [ ] **TC12.1 Acceptance** — `pnpm --filter @dtc/backend test:unit` green: `service.unit.spec.ts`, `form-model.unit.spec.ts`, `carrier-allowlist-contract.unit.spec.ts`. **INTERIM (TC1–TC7 batch): `service.unit.spec.ts` 109/109 green.** Full suite **590 passed / 591, 28 of 29 suites** — baseline before this batch was **569 / 570, 28 of 29**, so **+21 tests, zero new failures**. The sole failure is `openpay-payment › authorizePayment — fresh charge`, proven **environmental** by `verify-report.md` §2 (untracked `apps/backend/.env:22` sets `OPENPAY_DISABLE_3DS=true`; reproduces on clean `main` with zero allowlist code, and the branch is 591/591 with the var unset). `tsc --noEmit` **exit 0**. Box stays open: `form-model.unit.spec.ts` and `carrier-allowlist-contract.unit.spec.ts` are TC8/TC9, a later batch. **BATCH 3 (TC8–TC10) RE-RUN — box now fully satisfiable:** full suite **642 passed / 643, 29 of 30 suites** (baseline for this batch **590 / 591, 28 of 29**) → **+52 tests, +1 suite, zero new failures**. `form-model.unit.spec.ts` **29/29**, `carrier-allowlist-contract.unit.spec.ts` **41/41** (new suite), `service.unit.spec.ts` **109/109** unchanged. Same single environmental `openpay-payment` failure. `tsc --noEmit` exit 0 **and** `pnpm --filter @dtc/backend build` succeeded (backend 4.40s, frontend 19.82s) — the only gate that can see a `.tsx` or admin-bundle type error.
- [ ] **TC12.2 STATIC gate 1 — storefront freeze (verifiable acceptance task)** — `git diff --stat b84602a -- apps/storefront` prints **nothing**. Required in **both** PRs (TA7.2 and here). **INTERIM PASS** — `git diff --stat 91892e0 HEAD -- apps/storefront` prints nothing. (Merge-base substituted: `b84602a` → **`91892e0`**, the branch was rebased.) **BATCH 3 RE-ASSERTED against the final diff** — `git diff --stat 91892e0 HEAD -- apps/storefront` prints nothing.
- [ ] **TC12.3 STATIC gate 2 — label-body freeze** — `git diff b84602a -- apps/backend/src/modules/skydropx-fulfillment/service.ts` shows **no hunk intersecting `:950-963` or `:993-1016`**. This is the single most load-bearing promise in slice C; it is proven by a diff assertion **plus** TC3.1's same-run test, not by a promise. **INTERIM PASS at `91892e0`** — label quotation `:950-963` and shipment body `:993-1016` both extracted from base and head and `diff`ed: **byte-identical** (now `:977-990` and `:1020-1043`). Corroborated by TC3.1's same-run, position-indexed test. **BATCH 3 RE-ASSERTED against the final diff** — label quotation and shipment body re-extracted from `91892e0` and `HEAD` and `diff`ed: **byte-identical** (14 and 24 lines, now `:977-990` and `:1020-1043`). This batch touched **zero** lines of `service.ts` (`git diff --stat 69e02fb HEAD -- …/service.ts` empty).
- [ ] **TC12.4 STATIC gates 3 and 4 — re-run at PR-open time** — re-assert TC6.5 (`:1019-1029` untouched) and **TC5.5 (`:1504-1510` untouched)** against the final diff, not just at the moment of writing. **INTERIM PASS** — both re-asserted against the final diff of this batch; see TC5.5 and TC6.5. Must be re-run once TC8–TC10 land. **BATCH 3 RE-ASSERTED against the final diff** — delta log `:1019-1029` → `:1046-1056` byte-identical (11 lines). Throw statement `:1506-1510` → `:1575-1579` byte-identical (5 lines); `git diff 91892e0 HEAD -- apps/backend/src ':!*__tests__*' | grep 'no usable rates for this shipment'` returns **nothing** — every changed line carrying that literal is a test assertion.
- [ ] **TC12.5 STATIC gate 5 — no carrier vocabulary (R11)** — search `apps/backend/src` **excluding `**/__tests__/**`** for the 19 C1 tokens. In PR C the **only permitted hits** are inside the `helpText` string in `form-model.ts`, each in an explicitly example-labelled sentence. C1's 19-token catalogue and 16-token account set are **sandbox only** — **do NOT hard-code them as a code constant** anywhere. The requirement is about constants, enums, unions, validation sets and option lists, not about the characters appearing anywhere. **INTERIM PASS — zero production hits.** 18 tokens, `apps/backend/src`, excluding `**/__tests__/**`, word-boundary case-insensitive. Re-run after the `lib/carrier-allowlist.ts` comment cleanup in `7f673c3` that repaired the `77927da` regression. **BATCH 3 RE-RUN — PASS, and the box now has its first permitted hits.** 19 tokens, word-boundary, case-insensitive, `apps/backend/src` minus `**/__tests__/**`: **exactly 3 hits — `dhl`, `estafeta`, `fedex`, all on `form-model.ts:223`, all inside the single `Ejemplo:` clause of the `helpText` string.** No constant, enum, union, validation set or option list anywhere. **Method note:** the first run of this scan reported a false zero because `for t in $TOKENS` does not word-split in zsh — it ran once with the whole 19-token string as one pattern. Re-run under `bash`. Any future runner must confirm the loop actually iterates.
- [ ] **TC12.6 Budget check** — `git diff --shortstat main` ≤ **600** changed lines (forecast ~452). If it exceeds, stop and report — do **not** silently split. **REPORTED, NOT SILENTLY SPLIT.** Slice C alone (this batch, `77927da..HEAD` in `apps/backend/src`): **403 changed lines** — 3 files, 395 insertions / 8 deletions, of which **81 production** (`service.ts` +73, `carrier-allowlist.ts` +8/−6 comment-only) and **316 test**. That is **inside** the maintainer's 800-line review budget for this delegation and inside the 600 ceiling, against a ~452 forecast. Cumulative `apps/backend/src` from `91892e0` (PR A + slice C, since nothing was merged to `main`): **1349** lines. **BATCH 3:** `git diff --shortstat 69e02fb HEAD -- apps/backend/src` → **5 files, 467 insertions / 1 deletion = 468 changed lines**, of which **107 production** (`form-model.ts` +94, `provider-panel.tsx` +13) and **361 test**. Slice C total (batches 2+3): **871**. Cumulative `apps/backend/src` from `91892e0`: **19 files, 1811 insertions / 6 deletions = 1817**. Batch 3 alone is inside the maintainer's 800-line review budget for this delegation; **slice C as a whole now EXCEEDS the 600 ceiling — reported, not silently split.**

### Phase TC13 — Merge-time collision re-check with `checkout-shipping-quote-reliability` (design §7)

> Ordering is settled (proposal D6): **this change lands first, the other rebases on top of it.** These tasks are
> **re-checks at merge time**, not work to do now. **Do NOT edit that change's artifacts** — relay only.

- [ ] **TC13.1 RE-CHECK (S4a — `originColonia`)** — confirm the minimisation rules held, file by file: `validate-provider-payload.ts` (same two hunks, different positions — clean 3-way merge **iff** S4a inserts mid-list and we appended at the tail; the projection loop is ours alone); `api/middlewares.ts` (same two blocks, different positions); `provider-settings/types.ts` and `skydropx-fulfillment/types.ts` (same interfaces, different positions); `form-model.ts` (`FieldType`/`FieldDef` are **ours alone**; the `fields` array collides only if S4a also appends at the tail — it will not, `originColonia` belongs beside the other origin fields); `service.ts` (**adjacent but disjoint** — S4a does not touch the body literal). The four commitments that make this merge cleanly: **append at the tail always**, **zero incidental churn**, **the carrier `.refine` is a new chained call not an edit**, **`:1019-1029` untouched**.
- [ ] **TC13.2 RELAY to `checkout-shipping-quote-reliability`'s owner (two items, neither ours to fix)** — (a) **S4a.3 omits `api/middlewares.ts`**. It needs `originColonia` in **both** schemas or the whole skydropx save fails with "Unrecognized fields" under the forced `.strict()` at `:21-27`. (b) `checkout-shipping-quote-reliability/tasks.md:101` cites `withOriginZip_` at `service.ts:1435-1448`; `STATIC` — it is actually at **`:1460-1473`**. A 25-line drift is enough to make a task author edit the wrong block or a reviewer conclude the anchor is gone. Cheap to relay, expensive to hit at merge time.
- [ ] **TC13.3 RE-CHECK (S5 — quote cache; the collision r1 missed)** — S5 adds `quoteCacheSource_`, a `credentialFingerprint` segment in the cache key, a `Promise.race` timeout, in-flight single-flight, and **cache read/write around `fetchUsableRates_`** — the exact function TC5.4 re-signatures. Confirm at merge that **C3's third parameter and C4's log sit INSIDE the cached region**. This is forced, not preferred: `appliedAllowlist` describes *the quotation that was issued* and C4's log asserts *a wire call returned zero usable rates*, so hoisting either above the cache would make them fire on requests where **no quotation happened** — the same class of lie D4 exists to prevent. **State in the PR body**: once S5 lands, **a cache hit bypasses the C4 diagnostic entirely** — C4 fires at most once per (cache key × TTL) instead of once per failing checkout, and under AR-1 C4 is the **only** runtime signal between a bad token and a permanently degraded checkout. S5's optional-parameter call sites still compile against the two-parameter form, so **merge-conflict risk is low; the semantic risk above is the real one**.
- [ ] **TC13.4 RELAY to S5's owner (two lines this change cannot enforce)** — (1) **Do not cache zero-usable-rate outcomes**, or if you must, **re-emit the annotation on replay**: a cached *failure* is a cached blind spot. (2) **Record that S5's cache-key correctness depends on `credentialFingerprint` covering `public_config`** (§0.4) **and on `allowedCarriers` being stored sorted** (req A3). Had the sort not existed, `["dhl","fedex"]` and `["fedex","dhl"]` would hash apart and fragment S5's cache; had the fingerprint not covered `public_config`, S5 would replay an **unrestricted** rate set under a restriction. **That dependency is invisible from S5's own files.** Ordering unchanged: this change lands first, S5 rebases.

---

## Out of scope — do not create tasks for these

- **Slices B and D** (catalogue route, `quotation_scope`, bounded multi-select, save-time validation) are **phase 2**.
- **AR-1 stays open**: F3 (a bad token inside an otherwise-valid list) produces **no** zero-rate event, so **C4 cannot fire on it**. The only shipped defence is that the merchant's tokens were verified by the C1 gate. **Slice D** closes it.
- **AR-2 is not a runtime guard**: deleting the single flat option turns an over-restrictive allowlist into "no shipping options at all". Detecting it needs a shipping-option catalogue read this change does not build (F5). Recorded in the admin helper copy and the runbook.
- **`probes/skydropx.ts:20-25` carries a stale comment** claiming the probe posts secrets to `${base}/quotations`; it posts only to `/oauth/token`. Harmless, **out of scope**, flagged for a future touch-up.
- **Collapsing the D2 duplication** to a single `src/lib/` import is a recorded future simplification. Only `pnpm --filter @dtc/backend build` can decide it. The contract test (TC9.1) is what makes the duplication safe meanwhile.
