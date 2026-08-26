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
