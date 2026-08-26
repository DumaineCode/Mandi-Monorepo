# Apply Progress — `skydropx-carrier-allowlist` · **PR A (TA0→TA7) + slice C (TC0→TC7)**

> **Batch 2 appended below (§9–§14).** Everything in §1–§8 is the PR A record,
> preserved verbatim except where a figure is explicitly superseded and marked so.

**Phase**: SDD apply · **Mode**: `auto` · **Artifact store**: both (this file + Engram `sdd/skydropx-carrier-allowlist/apply-progress`)
**Branch**: `feat/skydropx-allowlist-storage`, cut from `main` @ `b84602a`
**Runner**: `pnpm --filter @dtc/backend test:unit` · **Mode: STRICT TDD** (active, never downgraded)
**Not pushed. No PR opened. No merge.** Local `main` is 31 commits ahead of `origin/main`; resolving that is the orchestrator's call.

**Status**: **26 / 26 PR-A tasks complete.** All acceptance and STATIC gates pass **except TA7.6 (budget)**, which is reported, not silently resolved.

---

## 1. Commits (5 work units, in order)

| # | SHA | Work unit |
|---|---|---|
| 1 | `157af94` | `feat(backend): add carrier allowlist canonicalisation and read-time guard` — TA0, TA1 |
| 2 | `dc5563b` | `feat(backend): validate and canonicalise the carrier allowlist on upsert` — TA2 |
| 3 | `f27aa12` | `feat(backend): accept the carrier allowlist in both provider-settings bodies` — TA3 |
| 4 | `88fadc1` | `feat(backend): type the carrier allowlist on both resolved skydropx shapes` — TA4 |
| 5 | `1bb6dcc` | `refactor(backend): tighten carrier allowlist tests and docs for review budget` — budget trim (−107 lines) |
| 6 | `7d8de1c` | `feat(backend): map the carrier allowlist from env in the provider seed` — TA5, TA6 |

Each is independently revertable and leaves the tree green.

---

## 2. Task ledger

| Task | State | Evidence |
|---|---|---|
| TA0.1 / TA0.2 | ✅ | Branch cut at `b84602a`; only untracked path was this change's own folder |
| TA1.1–TA1.5 RED | ✅ | Suite failed to run — `Cannot find module '../carrier-allowlist'` |
| TA1.6 GREEN | ✅ | 24 tests green; zero imports verified by grep |
| TA2.1–TA2.3 RED | ✅ | **11 failing** in `validate-provider-payload.unit.spec.ts` |
| TA2.4 GREEN | ✅ | 32/32 green |
| TA3.1 RED | ✅ | **3 failing** in `middlewares.unit.spec.ts` |
| TA3.2 GREEN | ✅ | 17/17 green |
| TA4.1 | ✅ **as a PIN, not a RED** | See §4 finding 1 |
| TA4.2 GREEN | ✅ **verified by `tsc`, not jest** | See §4 finding 1 |
| TA5.1 RED | ✅ | **1 failing** (CSV mapping) |
| TA5.2 GREEN | ✅ | 18/18 green; drop-undefined guard proven load-bearing (§3) |
| TA6.1 / TA6.2 PIN | ✅ | Labelled pins in the test prose; no production lines |
| TA7.1–TA7.5 | ✅ PASS | See tasks.md, annotated with results |
| TA7.6 | ⚠️ **EXCEEDED** | 826 vs 600 — §5 |

---

## 3. TDD Cycle Evidence

| Task | Test file | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|---|---|---|---|---|---|---|---|
| TA1.1–1.6 | `lib/__tests__/carrier-allowlist.unit.spec.ts` | Unit | N/A (new file) | ✅ module absent | ✅ 24/24 | ✅ 5-case violation table + 10-case fail-open matrix | ✅ tabled in `1bb6dcc` |
| TA2.1–2.4 | `workflows/steps/__tests__/validate-provider-payload.unit.spec.ts` | Unit | ✅ 20/20 before edit | ✅ 11 failing | ✅ 32/32 | ✅ 5 rejection cases + hostile paste + 4 projection cases | ✅ tabled in `1bb6dcc` |
| TA3.1–3.2 | `api/admin/provider-settings/__tests__/middlewares.unit.spec.ts` | Unit | ✅ 14/14 before edit | ✅ 3 failing | ✅ 17/17 | ✅ present / omitted / empty / non-array | ✅ tightened |
| TA4.1–4.2 | `modules/provider-settings/__tests__/service.unit.spec.ts` | Unit + `tsc` | ✅ 19/19 before edit | ⚠️ **no jest RED possible** — see §4 | ✅ 23/23 + `tsc` clean | ✅ stored / absent | ✅ helper extracted |
| TA5.1–5.2 | `scripts/__tests__/seed-provider-settings.unit.spec.ts` | Unit | ✅ 17/17 before edit | ✅ 1 failing | ✅ 18/18 | ✅ CSV / unset / blank / separators-only / not-required | ➖ none needed |
| TA6.1 | `lib/__tests__/provider-credentials.unit.spec.ts` | Unit | ✅ 12/12 before edit | ➖ **PIN — passes on `main`** | ✅ 13/13 | ✅ 4 distinct fingerprints incl. order | ➖ |
| TA6.2 | `api/store/provider-config/__tests__/public-config.unit.spec.ts` | Unit | ✅ 13/13 before edit | ➖ **PIN — zero production lines** | ✅ 13/13 | ➖ single scenario | ➖ |

**Non-vacuity checks performed** (a GREEN that passes for the wrong reason is not a GREEN):

- TA5.2's drop-undefined guard was **temporarily reverted** and the suite re-run: **2 tests failed** (`blank`, `separators only`). The guard is load-bearing, not decorative.
- TA4.2's type widening was **temporarily stashed** with a probe file reading `config.allowedCarriers`: **TS2339 on both interfaces** without it, clean with it. The type is load-bearing.

### Test totals

- Baseline before any edit: **497 passed / 498**, 26 of 27 suites.
- Final: **547 passed / 548**, 27 of 28 suites. **+50 tests, one new suite.**
- The single failure is identical in both runs — see §6.

---

## 4. Where the design or tasks turned out to be wrong against the real code

**1. TA4.1 cannot be a RED. It is a PIN, and `tasks.md` labels it "RED".**
`apps/backend/jest.config.js` transforms with `@swc/jest`, which **strips types without checking them**. Design §0.4 already established that `mergeResolvedConfig` does `{...publicConfig, ...secrets}`, so `allowedCarriers` reaches the resolved config *with no production change at all*. Both facts were known upstream; the consequence was not carried into the RED→GREEN labelling. All four TA4.1 assertions pass on the untouched tree. TA4.2's change is **purely type-level and structurally invisible to the unit runner**. Handled by: writing the tests as explicitly-labelled regression pins, and verifying TA4.2 with `tsc --noEmit` plus the stash/probe experiment above. **`sdd-verify` must not read TA4's green as newly-observed runtime behaviour.**

**2. Zod is 4.2.0, not 3.x. The v3 `.refine(check, (val) => ({message, path}))` form is gone.**
Design §4 row A2 specifies a chained `.refine` carrying a dynamic message naming every violation. In Zod 4 that is spelled `.refine(check, { path, error: (issue) => string })`, where `issue.input` is the parsed object. Verified empirically before implementing. The design's *shape* (a new chained call, never an edit to the existing baseUrl refine — §7.1 rule 3) is honoured exactly; only the parameter spelling differs.

**3. D6's illustrative transform map cannot express what §4 row A2 requires of it.**
D6 shows `PROVIDER_PUBLIC_TRANSFORMS = { skydropx: { allowedCarriers: sortCarrierTokens } }`. But §4 row A2 requires the projection to do "**sort + drop-empty** for that field only", and `sortCarrierTokens` alone cannot drop. Resolved by keeping the map declarative and letting a transform returning `undefined` mean "omit the key" — which is *the same posture D6 itself chose for the seed's `coerce` hook*, so the two extension points now behave identically. The domain rule still lives in `lib/carrier-allowlist.ts`; the generic loop stays generic.

**4. The line forecast was substantially wrong.** §5.

**5. Not a defect, but worth recording:** `PROVIDER_PUBLIC_FIELDS.skydropx` is iterated by `resolve-probe-credentials.ts` to build the probe overlay, so `allowedCarriers` now lands on `creds` there. Design §0.2 predicted this and called it inert — confirmed: `SkydropxProbeCredentials` does not declare it and `probeSkydropx` never reads it. Full suite green corroborates.

---

## 5. Budget — ⚠️ the one failed gate

| | Forecast | Actual | Δ |
|---|---|---|---|
| Production | 119 | **271** | +152 |
| Tests | 282 | **555** | +273 |
| **Total (code)** | **401** | **826** | **+425** |
| Ceiling | 600 | — | **over by 226** |

`git diff --shortstat main -- apps/` → `13 files changed, 823 insertions(+), 3 deletions(-)`.

**Why the forecast missed, stated as arithmetic rather than apology:**

- `lib/carrier-allowlist.ts` is **161** against a 60 forecast. D8 requires violations to be *collected* and to *name the entry and the rule*, which means a structured `CarrierTokenViolation` return type and a 5-line object literal per branch — four branches is 20 lines before any prose. D8 costed this as "~3 extra lines", which is the cost of not short-circuiting, not the cost of the structured return.
- Tests are **555** against 282. The tasks mandate ~35 distinct scenarios (6 rejection cases at *two* layers, a 10-case fail-open matrix, 4 projection cases, 4 schema-symmetry cases, 5 seed cases, 2 pins). 282 implies ~8 lines per scenario; this repo's assertion style runs ~12–15.
- Comment density matches the surrounding files (`validate-provider-payload.ts` carries a 10-line header for 233 lines; `middlewares.ts` an 11-line block for one schema). The forecast assumed sparser prose than the code it was forecasting for.

**Already done**: commit `1bb6dcc` removed **107 lines** by converting repeated `it` blocks to `it.each` tables and compressing prose — with **zero** loss of scenarios. Getting from 826 to 600 requires deleting spec-mandated scenarios, which is precisely the "downgrade the assertion to make your own change pass" failure design §6.1 warns about. **Not done. Reported instead, per TA7.6.**

**Options for the orchestrator** (none taken unilaterally):
1. Accept `size:exception` for PR A. Argument: 67% of the diff is tests, one coherent concern, 13 files, and the production surface is 271 lines.
2. Re-instate a split. The r1 A-i/A-ii line was withdrawn by D12 **solely because PR A re-forecast to 401**; that premise is now false. A natural cut is A-i = TA1+TA2+TA3 (lib, schema, HTTP ≈ 466) and A-ii = TA4+TA5+TA6 (types, seed, pins ≈ 360).

---

## 6. Pre-existing failure — not mine, not masked

```
● OpenpayPaymentProviderService › authorizePayment — fresh charge
  › creates a charge with authorize-time amount and maps completed → captured
  apps/backend/src/modules/openpay-payment/__tests__/service.unit.spec.ts:363
  - "use_3d_secure": true      (expected)
  + "use_3d_secure": false     (received)
```

Present in the **baseline run taken before the first file was touched** (497/498) and unchanged at the end (547/548). Same test, same assertion, same values. Untouched by this change and out of scope.

---

## 7. Scope contract — held

| Contract | Result |
|---|---|
| `apps/storefront` diff | **empty** |
| `apps/backend/src/admin` diff (D12) | **empty** — no field, no panel, no copy, no `.tsx` |
| `modules/skydropx-fulfillment/service.ts` diff | **empty** — not threaded, both quotation bodies byte-identical |
| Carrier vocabulary in production source (R11) | **zero hits** |
| Other changes' artifacts touched | **none** |
| Slices B / D | **not implemented** |
| MANUAL QA claimed | **none** — PR A renders nothing, so there is none to claim |

Every list, object and interface was **appended at the tail** and no line was reformatted that was not functionally changed, per design §7.1 rules 1 and 2, so `checkout-shipping-quote-reliability` S4a's `originColonia` merges cleanly over this.

---

## 8. Next recommended

`sdd-verify` for PR A — **after** the orchestrator rules on the budget overage, since a split would re-cut the commits that verify would be checking.

*(Superseded by batch 2: verify ran, returned **FAIL on TA7.5 only**, and that gate is now repaired — see §9.)*

---
---

# Batch 2 — cleanup + slice C phases TC1 → TC7

**Phase**: SDD apply · **Mode**: `interactive` · **Artifact store**: both (this file + Engram `sdd/skydropx-carrier-allowlist/apply-progress`)
**Branch**: `feat/skydropx-allowlist-storage` — **unchanged**, no new branch cut
**Merge-base for every STATIC gate**: **`91892e0`**, NOT `b84602a`. The branch was rebased; every gate in `tasks.md` is written against the stale base and was substituted.
**Runner**: `pnpm --filter @dtc/backend test:unit` · **Mode: STRICT TDD** (active, never downgraded)
**Not pushed. No PR opened. No merge.**

**Status**: cleanup done + **20 / 20 TC0–TC7 tasks resolved** (18 completed, 2 waived). TC8 → TC13 remain.

## 9. The waiver and the cleanup — why this batch exists

**TC0.1 is WAIVED by the maintainer.** It required PR A merged to `main` before slice C was cut. The
maintainer is the sole developer on this repo and is opening **no pull requests at all**. PR A's code is
already on this branch and stays there; `feat/skydropx-allowlist-checkout` was **not** cut and nothing was
merged. Slice C's superset dependency on A is therefore satisfied *on the branch* rather than *through
`main`* — and it is intact: `config.allowedCarriers` is typed (TA4.2), the lib guard is imported and
exercised, `tsc --noEmit` is clean.

**Cleanup — TA7.5 / R11 regression repaired.** `verify-report.md` §3 found **3 production hits** for the
18-token carrier vocabulary at `lib/carrier-allowlist.ts:34,35,133`, all authored by `77927da` *after* the
gate had been signed off. All three were **doc comments** — not constants, enums, unions, validation sets or
option lists, so not an R11 violation in substance — but PR A's stated bar is *literally zero*, and the
original gate reworded a comment for exactly that reason. Repaired in `7f673c3` by rewording all three:
`"dhl\u200b"` / `"dhl"` became "a token with one appended … the same token without it", the Cyrillic
example lost its literal, and `` `"DHL"` `` became "an uppercased token". **Zero behaviour change**;
`carrier-allowlist.unit.spec.ts` 33/33 green before and after. Gate re-run: **zero hits**.

## 10. Commits (4 work units, in order)

| # | SHA | Work unit |
|---|---|---|
| 7 | `7f673c3` | `docs(backend): reword carrier allowlist comments to clear the R11 vocabulary gate` — cleanup |
| 8 | `c0147a8` | `feat(backend): send the carrier allowlist on the checkout quotation only` — TC1, TC2, TC3, TC4 |
| 9 | `a05aa23` | `feat(backend): warn when a restricted quotation returns no usable rates` — TC5 |
| 10 | `a6bcb51` | `feat(backend): trace label purchases made outside the carrier allowlist` — TC6, TC7 |

Each leaves the tree green and is independently revertable. Commits 8–10 are three separable deliverables:
threading, the zero-rate diagnostic, the divergence trace.

## 11. Task ledger — batch 2

| Task | State | Evidence |
|---|---|---|
| TC0.1 / TC0.2 | 〜 **WAIVED / SUPERSEDED** | Maintainer waiver, §9. Scope contract still checked and held |
| TC1.1 HARNESS | ✅ | `bodiesOf` added beside `bodyOf`; `bodyOf` byte-identical, nothing migrated |
| TC2.1 / TC2.2 RED | ✅ | TC2.1 **observed failing** — `requested_carriers` undefined vs `["dhl","estafeta","fedex"]` |
| TC2.3 GREEN | ✅ | 101/101 in the suite |
| TC3.1 RED | ✅ | **observed failing** in the same run as TC2.1 |
| TC3.2 | ✅ **no production edit** | Label quotation + shipment body `diff`ed byte-for-byte against `91892e0` |
| TC4.1 | ✅ **as a PIN, not a RED** | §13 finding 2 |
| TC4.2 | ✅ **no production edit** | `selectCheapestRate`, `isUsableRate`, budget constants absent from the diff |
| TC5.1 RED | ✅ | **observed failing** — `warned` was `""` |
| TC5.2 / TC5.3 RED | ✅ **as guards** | Pass on the untouched tree; they exist to fail a *wrong* implementation |
| TC5.4 GREEN | ✅ | 104/104 |
| TC5.5 STATIC | ✅ **PASS** | §12 |
| TC6.1 / TC6.2 RED | ✅ | **2 observed failing** |
| TC6.3 RED | ✅ **as a guard** | Passes on the untouched tree |
| TC6.4 GREEN | ✅ | 109/109; pure insertion `@@ -1030,0 +1058,21 @@` |
| TC6.5 STATIC | ✅ **PASS** | §12 |
| TC7.1 | ✅ **as a PIN** | §13 finding 3 |
| TC7.2 | ✅ **no production edit** | `:1484-1502` byte-identical |

## 12. Gate results — all measured against `91892e0`

| Gate | Result | Evidence |
|---|---|---|
| Acceptance — full suite | ✅ **PASS** | **590 passed / 591, 28 of 29 suites** (baseline **569 / 570**) → **+21 tests, zero new failures** |
| `tsc --noEmit` | ✅ **PASS** | exit 0, zero output. Load-bearing: `@swc/jest` strips types without checking them |
| TA7.5 / TC12.5 — carrier vocabulary (R11) | ✅ **PASS** | 18 tokens, `apps/backend/src` minus `__tests__`, word-boundary, case-insensitive → **zero hits** |
| TC5.5 — throw-literal freeze | ✅ **PASS** | Zero deletions in `:1504-1510`; statement extracted from both revisions and `diff`ed → byte-identical |
| TC6.5 — delta-log freeze | ✅ **PASS** | `:1019-1029` extracted from both revisions → byte-identical (now `:1046-1056`) |
| TC12.3 — label-body freeze | ✅ **PASS** | `:950-963` and `:993-1016` both byte-identical (now `:977-990`, `:1020-1043`) |
| TC12.2 — storefront freeze | ✅ **PASS** | `git diff --stat 91892e0 HEAD -- apps/storefront` → empty |
| Admin UI freeze | ✅ **PASS** | `git diff --stat 91892e0 HEAD -- apps/backend/src/admin` → empty (TC8–TC10 not in this batch) |
| Extra scope | ✅ **PASS** | Only the 2 deliberately-kept CSVs + this change's own `openspec/` folder |
| Budget | ✅ **within budget** | §14 |

The **entire** `service.ts` diff against `91892e0` contains exactly **two** deleted lines, both TC5.4's own
sanctioned edit: `-      "storefront"` (the checkout call site) and `-    audience: RateAudience` (the
`fetchUsableRates_` declaration). Every other change in the file is a pure insertion.

**One honest caveat on TC5.5's wording.** The gate as written says "no *hunk* intersecting `:1504-1510`".
The new `logger_.warn` is an insertion after old `:1505`, so a `git` hunk header unavoidably abuts the
region — and no placement of a log *inside* the zero-usable-rates branch can avoid that, including the
placement `tasks.md` TC5.4 itself prescribes. The two are in literal tension. The operative bar, confirmed
by the maintainer, is that **no changed line touches the throw literal**, and it does not: verified both by
`rg '^[-+].*no usable rates for this shipment'` returning nothing and by extracting the statement from both
revisions and `diff`ing it.

## 13. Where the design or tasks turned out to be wrong against the real code

**1. `tasks.md` TA1.5's "same reference semantics" is stale — corrected in this batch.** It claims a
canonical list is returned "verbatim, same reference semantics, never repaired". `547a6cc` (also carried as
`f7b73db`) deliberately changed `activeAllowlist` to return an owned **copy**: the value handed in is the one
living inside `CredentialResolver.cache_` for the whole TTL, so returning it live let a downstream
`.sort()`/`.push()` rewrite the allowlist inside the credential cache for every later request in that
window. Value semantics — byte-identical contents, no repair, no reorder — are what spec C1's "exactly the
resolved canonical list" actually requires, and they are preserved. **The code is right; the task text was
stale.** Text fixed, code untouched.

**2. TC4.1 cannot be a RED. It is a PIN, and `tasks.md` labels it "RED".** Its own GREEN partner, TC4.2,
says "NO production edit" — so there is nothing for the assertion to drive. With no unrestricted-fallback
code anywhere in `fetchUsableRates_`, it passes on the untouched tree. Landed as an explicitly labelled
regression pin against a *future* re-quote. Same class as TA4.1/TA6.1/TA6.2 in batch 1. **`sdd-verify` must
not read its green as newly-observed behaviour.**

**3. TC7.1 is a PIN too, and `tasks.md` anticipated it** ("RED, or PIN if already covered — state which").
The audience split is already covered by two pre-existing tests at `service.unit.spec.ts:276-311` and
`:313-359`. The new test adds only what those do not: the same split **under an active allowlist**, with
explicit negative assertions that the storefront message carries no carrier token and no list length.

**4. TC5.2, TC5.3 and TC6.3 are guards, not REDs.** Each passes on the untouched tree by construction. They
exist to make a *wrong* implementation fail — TC5.3 in particular is the one that catches an implementation
keying on the **configured** allowlist instead of the **applied** one, which would annotate a zero-rate
*label* failure with a restriction the label path never sends. Same for TC2.2's eight-case fail-open matrix:
it goes red only against an implementation that "helpfully canonicalises". Counting these as REDs would
overstate the TDD evidence, so they are not counted.

**5. Every line anchor in `tasks.md` TC1–TC7 was re-located and none had drifted.** `:845-849` (quotation
literal), `:853` / `:962` (call sites), `:950-963` (label quotation), `:993-1016` (shipment body),
`:1019-1029` (delta log), `:1479-1482` (declaration), `:1504-1510` (throw), `:1484-1502` (audience split) —
all exactly where the file says, at `91892e0`. Nothing to report.

**6. Test placement deviation, recorded.** The slice-C tests are nested inside the `createFulfillment`
describe rather than in a new top-level one. Reason: TC3.1 — spec C2's "both bodies asserted in the same
run" — needs `bodiesOf`, `order`, `fulfillment`, `fulfillmentItems`, `quoteRates` and `successShipment`
together, and all six live at that scope. Hoisting them to file scope would be churn against a merge surface
design §7.1 rule 2 requires kept minimal. The nested describe is named
`carrier allowlist threading (slice C — specs C1–C6)` and carries a header comment stating this.

**7. Correction to the PR A budget figure recorded in §5.** The real PR A code diff is **958** lines
(**333** production / **625** test), not the **826** (271 / 555) recorded at apply time. The +132 came from
three commits made *after* §5 was written — `547a6cc`, `34416aa`, `77927da`. The `size:exception` the
maintainer accepted was priced against 826. Recorded here so it is not re-derived a third time.

## 14. Budget — slice C

| | Forecast | Actual (this batch) |
|---|---|---|
| Production | ~105 | **81** (`service.ts` +73; `carrier-allowlist.ts` +8/−6, comment-only) |
| Tests | ~347 | **316** |
| **Total** | **~452** | **403** (3 files, 395 insertions / 8 deletions) |

`git diff --shortstat 77927da HEAD -- apps/backend/src` → `3 files changed, 395 insertions(+), 8 deletions(-)`.

**Inside** the 600 ceiling and inside the maintainer's 800-line review budget for this delegation, with the
forecast beaten by 49 lines. Cumulative `apps/backend/src` from `91892e0` (PR A + slice C together, since
nothing was merged to `main`): **1349** changed lines.

## 15. TDD Cycle Evidence — batch 2

| Task | Test file | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|---|---|---|---|---|---|---|---|
| Cleanup (TA7.5) | `lib/__tests__/carrier-allowlist.unit.spec.ts` | Unit | ✅ 33/33 before edit | ➖ comment-only, no behaviour | ✅ 33/33 after | ➖ n/a | ✅ three comments reworded |
| TC1.1 | `skydropx-fulfillment/__tests__/service.unit.spec.ts` | Unit (harness) | ✅ 92/92 before edit | ➖ **harness — no RED of its own** | ✅ suite still green | ➖ | ➖ |
| TC2.1–2.3 | same | Unit | ✅ 92/92 | ✅ **observed failing** | ✅ 101/101 | ✅ stored / absent / empty + **8-case fail-open matrix** | ➖ none needed |
| TC3.1–3.2 | same | Unit | ✅ 92/92 | ✅ **observed failing** | ✅ 101/101 | ✅ length-2 assertion first, then both bodies by position | ➖ |
| TC4.1–4.2 | same | Unit | ✅ 92/92 | ➖ **PIN — passes untouched** | ✅ 101/101 | ➖ single scenario | ➖ |
| TC5.1–5.4 | same | Unit | ✅ 101/101 | ✅ **observed failing** (`warned` was `""`) | ✅ 104/104 | ✅ restricted checkout / unrestricted checkout / label path | ➖ |
| TC6.1–6.4 | same | Unit | ✅ 104/104 | ✅ **2 observed failing** | ✅ 109/109 | ✅ out-of-list / non-finite amount / in-list / no allowlist | ➖ |
| TC7.1–7.2 | same | Unit | ✅ 104/104 | ➖ **PIN — already covered** | ✅ 109/109 | ✅ storefront + admin in one test | ➖ |

**Non-vacuity check performed.** Every RED above was observed by running the suite and reading the failure
text, not inferred. The first combined run reported **5 failures** — TC2.1, TC3.1, TC5.1, TC6.1, TC6.2 —
which is *exactly* the set of tasks `tasks.md` marks as requiring a production edit, and no others. The
tasks marked "GREEN by construction" (TC3.2, TC4.2, TC7.2) produced no failures, confirming their claim
rather than assuming it.

### Test totals — batch 2

- Before this batch: **569 passed / 570**, 28 of 29 suites.
- After: **590 passed / 591**, 28 of 29 suites. **+21 tests, no new suite, zero new failures.**
- `service.unit.spec.ts` alone: **92 → 109**.
- The single failure is identical in both runs — `openpay-payment › authorizePayment — fresh charge`,
  proven **environmental** in `verify-report.md` §2: untracked `apps/backend/.env:22` sets
  `OPENPAY_DISABLE_3DS=true`, it reproduces on clean `main` with zero allowlist code present, and the branch
  is **591/591** with the var unset. Not this change's, not masked, not "fixed".

## 16. Scope contract — batch 2, held

| Contract | Result |
|---|---|
| `apps/storefront` diff | **empty** |
| `apps/backend/src/admin` diff | **empty** — TC8/TC9/TC10 are a separate delegation |
| Label quotation + shipment body | **byte-identical** |
| Zero-usable-rates throw literal | **byte-identical** |
| Quote-vs-label delta log | **byte-identical** |
| Carrier vocabulary in production source (R11) | **zero hits** |
| `openspec/changes/checkout-shipping-quote-reliability/` | **untouched** |
| `apps/backend/data/import/*.csv` | **untouched** — deliberately kept by the maintainer |
| Slices B / D | **not implemented** |
| MANUAL QA claimed | **none** — TC11's M1–M4 belong with the admin field, which is not in this batch |
| New branch cut / PR opened / push | **none** |

## 17. Next recommended

**`sdd-apply` for TC8 → TC10** (admin form-model field, the three-leg contract test, the one `.tsx` edit) —
the remaining slice-C surface, and the only part that produces MANUAL QA. Then TC11 (manual), then
`sdd-verify` over the whole of slice C, then TC12/TC13.

---

## 18. Batch 3 — TC8, TC9, TC10: the field the maintainer actually asked for

This batch makes the allowlist **visible and editable** in the admin provider-settings panel. Batch 2 made
the restriction real; until this batch there was no control to express it with. The two halves of design
**D12** — the promise and the behaviour — are now both on the branch.

Same branch, `feat/skydropx-allowlist-storage`. **No branch cut, no push, no PR.** All STATIC gates measured
against **`91892e0`**, not the stale `b84602a` written into `tasks.md`.

## 19. Commits (5 work units, in order)

| # | SHA | Work unit |
|---|---|---|
| 11 | `f6bed97` | `test(backend): pin the skydropx carrier allowlist admin field before it exists` — TC8.1–TC8.3 **RED, committed before GREEN** |
| 12 | `904ba47` | `feat(backend): expose the carrier allowlist in the skydropx admin form` — TC8.4 GREEN |
| 13 | `75a2917` | `test(backend): pin the three carrier allowlist write paths against each other` — TC9.1 |
| 14 | `58e970c` | `test(backend): give the derived middleware guard a realistic allowlist value` — regression repair, §21 |
| 15 | `4881af9` | `feat(backend): render field help text in the provider settings panel` — TC10.1 |

RED was committed separately and first, per the maintainer's instruction — batch 2 lost an uncommitted test
block to a stray `git checkout --` and paid a cycle for it.

## 20. Task ledger — batch 3

| Task | State | Evidence |
|---|---|---|
| TC8.1 RED | ✅ | **Observed failing.** CSV canonicalisation on both form outputs + array→display-CSV hydration |
| TC8.2 RED | ✅ | **Observed failing.** `optional: true`, `type: "list"`, `secret: false` |
| TC8.3 RED | ✅ | **Observed failing.** Semantics 1–6 + the §9.8 negative assertion + example-only token placement |
| TC8.4 GREEN | ✅ | 29/29 in `form-model.unit.spec.ts`; field appended at the TAIL per D14 |
| TC9.1 PIN | ✅ **as a PIN, not a RED** | 41/41. The canonicalisers already agreed, so nothing was driven — see §22 finding 1. **Non-vacuity proven by mutation**, not assumed |
| TC10.1 GREEN | ✅ **no automated coverage, and none claimed** | Generic `helpText` render, 13 lines. Verified by the **admin bundle build**, never the runner |
| TC11.1–11.4 | ⬜ **OPEN — MANUAL** | §25 carries the operator checklist. **Not covered. Not claimed.** |

## 21. The one regression this batch caused — and why it is good news

Adding the field turned **two tests in `api/admin/provider-settings/__tests__/middlewares.unit.spec.ts`
RED**. That file is the guard written after the `originEmail`/`originCompany`/`originPhone` incident: it
**derives** its request bodies from `PROVIDER_FORMS` + `buildUpsertBody`/`buildTestCandidate` rather than
hand-writing them, then asserts every rendered field survives into the body — precisely so a new form field
cannot ship without the middleware schema knowing about it. It fired on the first new field since. It worked.

**The schema was already correct** — `api/middlewares.ts:58` and `:106` both carry
`allowedCarriers: z.array(z.string()).optional()` from PR A. What failed was the **fixture**: the file's
generic fallback is `` `${field.name}-value` ``, and `allowedCarriers-value` carries a hyphen, which the
carrier charset rule legitimately drops — so the key never reached the body and the exhaustiveness loop
failed.

Repaired by adding a realistic value to `SAMPLE_VALUES`, the mechanism the file already uses for `baseUrl`
and `originEmail`. **Deliberately NOT by relaxing the `toHaveProperty` loop.** Design §6.1 names that exact
shortcut — downgrading an exhaustive assertion to make your own change pass — as the single most likely way
a test suite quietly stops being a specification. The loop is the only assertion in the repo that catches a
form field the middleware does not know about.

## 22. Where the design or tasks turned out to be wrong against the real code

**1. TC9.1 is a PIN, and `tasks.md` says so honestly** ("RED only if the canonicalisers already disagree").
They agreed, so it passed 41/41 on first run. A green PIN proves nothing on its own, so **non-vacuity was
established by mutation**: removing `.sort()` from `canonicalizeCarrierInput` turned **7 of the 41 red**, and
restoring it returned them to green. `sdd-verify` must read TC9.1's green as *"the two bundles currently
agree"*, not as newly-driven behaviour.

**2. `tasks.md` TC8.4's line anchors had all drifted; none of the symbols had.** `FieldType` is at `:17` as
written, but `FieldDef` is `:19-26` (matches), `PROVIDER_FORMS.skydropx.fields` `:84-154` (matches),
`initialFormState` `:196-204` (matches), `buildUpsertBody` `:274-283` (matches), `buildTestCandidate`
`:304-315` (matches). **TC8.4's anchors were accurate.** TC10.1's were too — `provider-panel.tsx:175` is the
boolean branch, `:195` the `required` computation, `:198-219` the non-boolean branch, `:206` the `<Input>`.
Every anchor re-located by symbol before editing; **zero drift to report** in this batch's files.

**3. The R11 scan produced a FALSE ZERO on its first run, from the shell, not the code.** `for t in $TOKENS`
does **not** word-split an unquoted parameter in zsh (unlike bash), so the loop ran exactly once with the
whole 19-token string as a single pattern and reported zero hits across all 19 tokens. Caught only because
the expected hits (`dhl`/`fedex`/`estafeta` in the new `helpText`) were *known to exist* and did not appear.
Re-run under `bash`: 3 hits, all correct. **Any future runner of this gate must confirm the loop iterates
before trusting a zero.** A vocabulary gate that silently cannot see anything is worse than no gate.

**4. `buildTestCandidate` now sends `allowedCarriers` to the test-connection probe.** Design C6 prescribes the
`"list"` branch in all three functions and this follows it literally. Worth stating because the probe issues
**no quotation at all** (§0.2), so the token list is inert there — carried for schema symmetry (leg 2), not
for behaviour.

## 23. TDD Cycle Evidence — batch 3

| Task | Test file | Layer | Safety net | RED | GREEN | Triangulate | Refactor |
|---|---|---|---|---|---|---|---|
| TC8.1–8.3 | `provider-settings/__tests__/form-model.unit.spec.ts` | Unit | ✅ 18/18 before edit | ✅ **10 of 11 observed failing** | ✅ 29/29 | ✅ upsert / candidate / blank / hydration / round-trip + 5 copy assertions | ➖ none needed |
| TC8.4 | same | Unit | ✅ 590/591 full suite | — | ✅ 29/29 | — | ➖ |
| TC9.1 | `provider-settings/__tests__/carrier-allowlist-contract.unit.spec.ts` | Unit (contract) | N/A (new file) | ➖ **PIN — passed untouched**; non-vacuity by mutation (**7 red**) | ✅ 41/41 | ✅ **10-case shared table × 4 assertions** | ➖ |
| Middleware repair | `api/admin/provider-settings/__tests__/middlewares.unit.spec.ts` | Unit | ✅ was green at 69e02fb | ✅ **2 observed failing** (caused by TC8.4) | ✅ green | ➖ fixture only | ➖ loop deliberately left exhaustive |
| TC10.1 | **none possible** | — | — | ➖ | ➖ | ➖ | ➖ |

**Honest note on the RED count.** Eleven new tests were added for TC8; **ten were observed failing**. The
eleventh — *"omits the key entirely when nothing survives canonicalisation"* — passes vacuously when the
field does not exist, because `not.toHaveProperty` is satisfied by absence. It is a **guard**, meaningful
only after GREEN. Counting it as an eleventh RED would overstate the evidence, so it is not counted.

**TC10.1 has NO row with a test file, on purpose.** `apps/backend/jest.config.js` sets
`moduleFileExtensions: ["js","ts","json"]`. `.tsx` is not in it — the runner cannot collect
`provider-panel.tsx` at all. This is not "hard to test"; it is invisible. Its only gates are
`pnpm --filter @dtc/backend build` (type + bundle) and **TC11 MANUAL QA**. Any claim of unit coverage on
that file is false.

### Test totals — batch 3

- Before: **590 passed / 591**, 28 of 29 suites.
- After: **642 passed / 643**, **29 of 30** suites. **+52 tests, +1 suite, zero new failures.**
- `form-model.unit.spec.ts`: **18 → 29**. `carrier-allowlist-contract.unit.spec.ts`: **41** (new).
- The single failure is unchanged and environmental: `openpay-payment › authorizePayment — fresh charge`,
  caused by untracked `apps/backend/.env:22` setting `OPENPAY_DISABLE_3DS=true`. Reproduces on clean `main`
  with zero allowlist code. Not this change's, not masked, not "fixed".

## 24. Gate results — batch 3, all against `91892e0`

| Gate | Result | Evidence |
|---|---|---|
| TC12.1 Acceptance — full suite | ✅ **PASS** | 642/643, 29 of 30 suites; +52 tests, zero new failures |
| `tsc --noEmit` | ✅ **PASS** | exit 0. Note: `src/admin` is **excluded** from `tsconfig.json`, so this gate does **not** cover this batch's two main files |
| **Admin bundle build** | ✅ **PASS** | `pnpm --filter @dtc/backend build` — backend 4.40s, **frontend 19.82s**. The **only** gate that can see a `.tsx` or admin-bundle type error. Run explicitly for that reason |
| TC12.2 storefront freeze | ✅ **PASS** | `git diff --stat 91892e0 HEAD -- apps/storefront` → empty |
| TC12.3 label-body freeze | ✅ **PASS** | Re-extracted and `diff`ed: label quotation (14 lines) and shipment body (24 lines) **byte-identical**. This batch changed **zero** lines of `service.ts` |
| TC12.4 delta-log freeze | ✅ **PASS** | `:1019-1029` → `:1046-1056`, 11 lines, byte-identical |
| TC12.4 throw-literal freeze | ✅ **PASS** | Throw statement `:1506-1510` → `:1575-1579`, 5 lines, byte-identical. No **production** changed line carries the literal |
| TC12.5 carrier vocabulary (R11) | ✅ **PASS** | **3 permitted hits**, all `form-model.ts:223`, all inside the `Ejemplo:` clause. Zero constants/enums/unions/sets/option lists. See §22 finding 3 on the false-zero |
| Extra scope | ✅ **PASS** | Only the 2 deliberately-kept CSVs + this change's own `openspec/` folder |
| `checkout-shipping-quote-reliability/` | ✅ **untouched** | |
| New branch / push / PR | ✅ **none** | |

### Budget — batch 3

| File | Prod | Test |
|---|---|---|
| `admin/routes/provider-settings/form-model.ts` | **+93 / −1** | — |
| `admin/routes/provider-settings/components/provider-panel.tsx` | **+13** | — |
| `admin/.../__tests__/form-model.unit.spec.ts` | — | +180 |
| `admin/.../__tests__/carrier-allowlist-contract.unit.spec.ts` | — | +175 |
| `api/admin/provider-settings/__tests__/middlewares.unit.spec.ts` | — | +6 |
| **Total** | **107** | **361** |

`git diff --shortstat 69e02fb HEAD -- apps/backend/src` → **5 files, 467 insertions / 1 deletion = 468**.
**Inside** the maintainer's 800-line review budget for this delegation, against a ~145-line forecast for
TC8+TC9+TC10 — the overage is entirely test lines (361 vs a ~139 forecast), driven by TC9's 10-case shared
table and TC8.3's six-semantic copy assertions, both of which `tasks.md` mandates by name.

> ⚠️ **REPORTED, NOT SILENTLY SPLIT.** **Slice C as a whole is now 403 + 468 = 871 changed lines**, which
> **exceeds the 600 ceiling** in TC12.6 against a ~452 forecast. Cumulative `apps/backend/src` from
> `91892e0` (PR A + slice C, nothing merged to `main`): **19 files, 1811 insertions / 6 deletions = 1817**.
> This is the orchestrator's / maintainer's call, exactly as TC12.6 requires — the same posture PR A's
> `size:exception` was handled with. **No split was performed.**

## 25. TC11 — MANUAL QA, still OPEN. Nothing below is covered by any test.

TC11.1–TC11.4 remain **unchecked** in `tasks.md`. The runner cannot reach any of it, and **TC11.3 in
particular can never be closed by a unit test**: whether Skydropx *honours* `requested_carriers` is
`MEASURED` in C1 against a **sandbox account, one destination**. The AUTO tests prove the request body
carries the key and **nothing more**. Conflating those two is the single most likely false claim in this
change's verification.

The operator checklist is in §25.1 of the return summary and reproduced verbatim in Engram.

### 25.1 Checklist de QA manual — TC11 (para el mantenedor, listo para copiar)

> Correr con el backend levantado (`pnpm --filter @dtc/backend dev`) y el admin en
> `http://localhost:9000/app`. Ruta: **Configuración → Provider Settings → Skydropx**.

**M1 — TC11.1 · El campo existe, se ve y se puede escribir**

- [ ] En el panel de Skydropx aparece el campo **“Paqueterías permitidas (opcional)”**.
- [ ] Está **al final del formulario**, debajo de *Client ID* y *Client secret*. Esa posición es
      deliberada (D14) — no es un error de orden, se reordena cuando aterrice `originColonia`.
- [ ] La etiqueta **NO** muestra asterisco `*` de campo obligatorio.
- [ ] Debajo del input se lee el texto de ayuda completo, en gris, y menciona: que la restricción
      aplica **solo a la cotización del checkout**, que las **guías del panel no se ven afectadas**,
      que se guarda **en minúsculas y sin espacios**, que **vacío = todas las paqueterías**, que un
      nombre mal escrito **se ignora en silencio y esa paquetería deja de aparecer**, y que sólo si
      **todos** los nombres son inválidos el checkout se queda sin tarifas.
- [ ] El input acepta texto libre y separadores por coma.

**M2 — TC11.2 · Guardar, releer y limpiar**

- [ ] Escribir `FEDEX, dhl , Estafeta` y guardar. El panel reporta éxito.
- [ ] **Recargar la página.** El campo muestra exactamente **`dhl, estafeta, fedex`** — en
      minúsculas, sin espacios sobrantes, ordenado alfabéticamente y sin duplicados.
- [ ] Guardar otra vez **sin tocar nada**. Vuelve a reportar éxito y el valor no cambia.
- [ ] **Borrar el contenido** del campo y guardar. Recargar: el campo queda **vacío**.
- [ ] Confirmar en base de datos que la clave **desapareció** (no quedó `[]`):
      `docker exec mandi-postgres psql -U postgres -d medusa -c "select public_config from provider_setting where provider='skydropx';"`
      → el JSON **no** debe contener `allowedCarriers`.

**M3 — TC11.3 · Skydropx realmente respeta `requested_carriers` — NINGÚN TEST LO DEMUESTRA**

> Esto está medido **solo en sandbox, un destino, una cuenta** (C1). Los tests automáticos prueban
> que el body **lleva la clave**, y nada más. **No dar por cubierto lo que sigue.**

- [ ] Con `dhl, estafeta, fedex` guardado, hacer una cotización real desde el checkout de la tienda.
- [ ] En las opciones de envío ofrecidas, **todas** las paqueterías pertenecen a la lista.
- [ ] Quitar la restricción (campo vacío) y volver a cotizar el **mismo** carrito: aparecen **más**
      paqueterías que antes. El conjunto restringido debe ser **subconjunto** del no restringido.
- [ ] Escribir **un solo** nombre inválido junto a dos válidos (ej. `dhl, fedexx, estafeta`) y
      cotizar: el checkout **sigue funcionando** y sólo desaparece la paquetería mal escrita.
      **No hay error ni aviso** — ése es exactamente el riesgo que documenta el texto de ayuda.
- [ ] Escribir **sólo** nombres inválidos (ej. `noexiste`) y cotizar: el checkout se queda **sin
      tarifas de paquetería** y cae a la opción plana. Revisar los logs del backend: debe aparecer
      un `warn` nombrando los tokens aplicados.

**M4 — TC11.4 · Surte efecto sin reiniciar**

- [ ] **Sin reiniciar el backend**, cambiar la lista (por ejemplo quitar `fedex`) y guardar.
- [ ] Cotizar de nuevo el mismo carrito: la paquetería quitada **ya no aparece**.
- [ ] Esperar **una sola** cotización más lenta (~0.8–1.0 s extra) justo después de guardar: el
      cambio genera un `credentialFingerprint` nuevo, se reconstruye el cliente y se descarta su
      token OAuth cacheado. Es **una vez por guardado** y está aceptado (design §8). Si la lentitud
      persiste en cotizaciones posteriores, **eso sí es un hallazgo** y hay que reportarlo.

**Verificación cruzada de la guía (spec C2 — la promesa más importante de esta slice)**

- [ ] Con una lista activa que **excluya** alguna paquetería, comprar una **guía desde el panel de
      administración** eligiendo justamente una paquetería fuera de la lista. **Debe completarse.**
      La restricción es sólo del checkout.
- [ ] En los logs debe aparecer un `warn` de divergencia nombrando el pedido, la paquetería comprada
      y la lista. La compra **nunca** se bloquea.
