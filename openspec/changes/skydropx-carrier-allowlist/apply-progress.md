# Apply Progress — `skydropx-carrier-allowlist` · **PR A only** (TA0 → TA7)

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
