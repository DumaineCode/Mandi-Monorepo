# Verification Report — `skydropx-carrier-allowlist` · **PR A**, post-rebase

**Change**: `skydropx-carrier-allowlist` (PR A — storage slice)
**Branch**: `feat/skydropx-allowlist-storage` @ `77927da`
**Mode**: **Strict TDD** (active, never downgraded)
**Runner**: `pnpm --filter @dtc/backend test:unit`
**Artifact store**: both (this file + Engram `sdd/skydropx-carrier-allowlist/verify-report`)

## Merge-base substitution

| | SHA | Note |
|---|---|---|
| OLD merge-base (all gates in `tasks.md` written against this) | `b84602a` | superseded |
| **NEW merge-base** (`git merge-base HEAD main`) | **`91892e0`** | `main` tip == merge-base, so the rebase is complete |
| Ancestry | `b84602a` **is** an ancestor of `91892e0` | linear advance, 26 commits |

`main`'s advance touched **only** `apps/backend/src/modules/openpay-payment/` (4 files: `service.ts`,
`decline.ts` + their specs, 501 insertions). **Zero overlap** with PR A's 13 files, so the merge-base
substitution is semantically clean — no silent three-way resolution is hiding in the diff.

**Verdict: FAIL** — one gate (TA7.5 / R11) regressed. Everything else is green.

---

## Gate results

| Gate | Result | Evidence |
|---|---|---|
| TA7.1 Acceptance (test suite) | ✅ **PASS** | 569 passed / 570, 28 of 29 suites. Sole failure proven pre-existing + environmental — see §2 |
| Type check (`tsc --noEmit`) | ✅ **PASS** | exit 0, zero output |
| TA7.2 storefront freeze | ✅ **PASS** | empty diff |
| TA7.3 no admin UI surface (D12) | ✅ **PASS** | empty diff |
| TA7.4 behavioural freeze (`service.ts`) | ✅ **PASS** | empty diff |
| TA7.5 no carrier vocabulary (R11) | ❌ **FAIL** | **3 production hits** — see §3 |
| TA7.6 Budget | ⚠️ **REPORTED** | **958** changed lines in `apps/backend/src` (was 826 at apply time) |
| Extra scope check | ✅ **PASS** | only the 2 CSVs + this change's own `openspec/` folder |

---

## 1. Static freeze gates (TA7.2 / TA7.3 / TA7.4)

All three print nothing against the **new** merge-base:

```console
$ git diff --stat 91892e0 HEAD -- apps/storefront
$ git diff --stat 91892e0 HEAD -- apps/backend/src/admin
$ git diff --stat 91892e0 HEAD -- apps/backend/src/modules/skydropx-fulfillment/service.ts
```

Empty for all three. The behavioural contract holds: both quotation bodies are byte-identical to `main`,
nothing sends `requested_carriers`, and PR A renders nothing in the admin UI.

`apps/backend/src/api/admin/provider-settings/__tests__/middlewares.unit.spec.ts` **is** touched (+60) —
that is the admin **HTTP API** tree, not the admin **UI** tree TA7.3 names. Correct, as `tasks.md` anticipates.

## 2. TA7.1 Acceptance — and the openpay failure, re-baselined by measurement

```console
$ pnpm --filter @dtc/backend test:unit
Test Suites: 1 failed, 28 passed, 29 total
Tests:       1 failed, 569 passed, 570 total
```

Sole failure:

```
● OpenpayPaymentProviderService › authorizePayment — fresh charge
  apps/backend/src/modules/openpay-payment/__tests__/service.unit.spec.ts:363
  -   "use_3d_secure": true,     (expected)
  +   "use_3d_secure": false,    (received)
```

### What was MEASURED (not inferred)

The prompt asked whether `main`'s 26 new commits — which **did** touch `openpay-payment` — changed or fixed
this. I measured it in a detached worktree at `main` @ `91892e0` rather than reasoning about it. The first
measurement was **misleading**, and the correction matters:

| # | Run | Result |
|---|---|---|
| A | openpay suite alone, clean `main` worktree (**no** local `.env`) | ✅ 43/43 PASS |
| B | openpay suite alone, our branch (**with** local `.env`) | ❌ 1 failed / 43 |
| C | **full** suite, clean `main` worktree, **no** `.env` | ✅ 510/510, 28/28 suites |
| D | **full** suite, clean `main` worktree, **`.env` copied in** | ❌ **509/510 — the identical failure** |
| E | **full** suite, our branch, `OPENPAY_DISABLE_3DS=false` | ✅ **570/570, 29/29 suites** |

Run A/C looked like a regression. It was not: the worktree simply lacked the **untracked** local
`apps/backend/.env`. Run D is the controlled baseline — same commit as our merge-base, same env file — and it
reproduces the failure **exactly**, on `main`, with zero PR-A code present.

### Root cause (identified, not guessed)

```
apps/backend/.env:22                              OPENPAY_DISABLE_3DS=true       ← UNTRACKED, local only
apps/backend/src/modules/openpay-payment/service.ts:92   process.env.OPENPAY_DISABLE_3DS === "true"
apps/backend/src/modules/openpay-payment/service.ts:374  use_3d_secure: !is3dsDisabled()
```

`main`'s new openpay code added a 3DS escape hatch read from the environment at call time. The developer's
local `.env` sets it, so `use_3d_secure` is `false` locally and `true` on CI.

**Conclusions, all measured:**
- The failure is **pre-existing on the post-rebase `main`** (run D). **Not a rebase regression.**
- It is **not a code defect at all** — it is a local-environment artifact. `main` is 510/510 on a clean env (run C).
- **PR A is 570/570 fully green** once the env var is not `"true"` (run E) — i.e. **green on CI**.
- Delta attributable to PR A: **+60 tests, +1 suite, zero new failures.**

The `apply-progress.md` claim that this is "pre-existing on clean `main`" is **correct**, but its stated
mechanism was incomplete — it is environmental, not a latent bug in openpay.

## 3. TA7.5 — R11 carrier vocabulary: ❌ REGRESSED

Search: `apps/backend/src`, excluding `**/__tests__/**`, word-boundary, case-insensitive, 18 tokens.
Expected zero. **Found 3**, all in one file:

```console
$ rg -n -i -w -e afimex -e ampm -e coordi_mx -e coordinadora -e dhl -e estafeta -e fedex \
     -e imile -e jtexpress -e ninetynineminutes -e paquetexpress -e punto_post -e sendex \
     -e tresguerras -e yaslan -e carssa -e quiken -e redpack \
     apps/backend/src --glob '!**/__tests__/**'

apps/backend/src/lib/carrier-allowlist.ts:34:  * but U+200B ZERO WIDTH SPACE is category Cf, not whitespace, so `"dhl\u200b"`
apps/backend/src/lib/carrier-allowlist.ts:35:  * is byte-different from `"dhl"` while rendering identically; a Cyrillic `а`
apps/backend/src/lib/carrier-allowlist.ts:133:    // orthogonal to the two below: `"DHL"` is a `lowercase` violation and not
```

### Substance vs. the literal bar

All three are **doc comments**. None is a constant, enum, union, validation set or option list — so in
**substance** this is not an R11 violation, exactly the reasoning `tasks.md` TA7.5 already recorded. But PR A's
stated bar is *literally zero production hits*, and the original gate **reworded a comment specifically to
reach zero**. The bar was chosen so the gate is unambiguous rather than arguable. By that bar: **FAIL**.

### Provenance — this is a post-sign-off regression

| Commit | Hits in `lib/carrier-allowlist.ts` |
|---|---|
| `d887979` (last commit `apply-progress.md` documents) | 1 — `` `["DHL"]` and `[" dhl "]` `` at `:132` |
| `547a6cc` (fix: return a copy) | **0** ✅ |
| `34416aa` (fix: hole-safe) | **0** ✅ |
| **`77927da`** (`"cambios pendientes de skydropx-allowlist-storage"`) | **3** ❌ |

`git blame` confirms all three lines are authored by `77927da`. Fix cost is three comment rewords, zero
behaviour change — but per instruction I did **not** fix it.

## 4. TA7.6 — Budget (reported, not re-litigated)

Against the **new** merge-base `91892e0`:

```console
$ git diff --shortstat 91892e0 HEAD -- apps/backend/src
 13 files changed, 955 insertions(+), 3 deletions(-)
```

| Split | Files | Changed lines |
|---|---|---|
| **Production** (`src` minus `__tests__`) | 6 | **333** (330 + / 3 −) |
| **Test** (`__tests__` only) | 7 | **625** (625 + / 0 −) |
| **Total `apps/backend/src`** | **13** | **958** |
| + `apps/backend/data/import/*.csv` | 2 | 80 |
| **Total code (`apps/`)** | **15** | **1038** |

Test share: **65%**. Reporting the number as asked; the `size:exception` is the maintainer's settled call.

**One thing the maintainer should know**: the accepted exception was priced against **826** lines
(`apply-progress.md` §5). The real number is now **958** — **+132**. That growth is **not** a rebase artifact;
it comes from three commits made **after** `apply-progress.md` was written (§5 below).

## 5. Branch is ahead of its own apply artifact

`apply-progress.md` documents 6 commits ending at the seed work. The branch carries **four** more:

| Commit | Nature | Lines |
|---|---|---|
| `3fcce5d` | docs — records apply progress | openspec only |
| `547a6cc` | **fix** — `activeAllowlist` returns a copy so callers cannot corrupt the credential cache | +26 / −5 |
| `34416aa` | **fix** — `activeAllowlist` is hole-safe; a sparse array degrades instead of throwing | +28 / −7 |
| `77927da` | mixed — 2 CSVs, +61 in `carrier-allowlist.ts`, +39 test | +175 / −5 |

Both fixes are sound and well-argued (a shared-reference mutation would have rewritten the allowlist for every
request in the credential-cache TTL; `Array.prototype.every` skips holes, so a sparse array reached `.trim()`
on `undefined` inside a guard whose whole contract is "never throws"). Both are covered by new tests and the
suite is green.

**But `547a6cc` deviates from `tasks.md` TA1.5**, which specifies that a canonical list is returned
"**verbatim, same reference semantics, never repaired**". It is now returned as a copy. Value semantics
(`toEqual`) are preserved, so spec C1's "exactly the resolved canonical list" still holds — **WARNING, not
CRITICAL**. The commit message states the trade-off explicitly. `tasks.md` TA1.5 wording is now stale.

`77927da` is a generic-message commit mixing two unrelated CSVs with source changes. It is the commit that
regressed TA7.5.

## 6. Extra scope check — ✅ PASS

```console
$ git diff --name-only 91892e0 HEAD -- . ':(exclude)apps/backend/src/**'
apps/backend/data/import/insumos-mandi-2026.csv
apps/backend/data/import/wholesale-tiers.csv
openspec/changes/skydropx-carrier-allowlist/{apply-progress,c1-carrier-vocabulary,design,explore,proposal,tasks}.md
openspec/changes/skydropx-carrier-allowlist/specs/{provider-settings,skydropx-fulfillment}/spec.md
```

Exactly the two deliberately-kept CSVs plus this change's own folder. **No other change's artifacts touched** —
`openspec/changes/checkout-shipping-quote-reliability/` is untouched, as required. Nothing else present.

## 7. Strict TDD compliance

| Check | Result | Details |
|---|---|---|
| TDD evidence reported | ✅ | `apply-progress.md` §3 carries the full cycle table |
| All tasks have tests | ✅ | 7/7 test files exist and were executed |
| RED confirmed | ✅ | documented per task; TA4/TA6 correctly declared **PINs**, not REDs |
| GREEN confirmed | ✅ | all 7 PR-A suites pass in the current run |
| Triangulation | ✅ | 5-case violation table, 10-case fail-open matrix, 4 projection cases |
| Safety net | ✅ | pre-edit counts recorded for all 6 modified files |
| Post-artifact commits have TDD evidence | ⚠️ | `547a6cc` / `34416aa` / `77927da` add tests but are **not** in the cycle table — the artifact is stale |

**`@swc/jest` strips types without checking them**, so the TA4 type-only work is structurally invisible to the
runner. `tsc --noEmit` is the **only** gate that can see it — and it is clean. That gate is load-bearing and it
passed.

**No MANUAL QA is claimed.** PR A renders nothing; there is none to claim. TC11's M1–M4 belong to PR C.

## 8. Issues

**CRITICAL**
- **TA7.5 / R11 gate FAILS** — 3 production hits in `apps/backend/src/lib/carrier-allowlist.ts:34,35,133`,
  reintroduced by `77927da`. Doc comments only; fix is three rewords.

**WARNING**
- Budget is **958**, not the **826** the accepted `size:exception` was priced against (+132).
- `547a6cc` contradicts `tasks.md` TA1.5's "same reference semantics" wording. The code is right; the task text is stale.
- `apply-progress.md` is stale — it documents 6 of 10 commits and its 826-line and 547/548 figures are superseded.
- `77927da` mixes unrelated CSV data with source changes under a non-conventional message
  (`"cambios pendientes de skydropx-allowlist-storage"`).

**SUGGESTION**
- `apps/backend/.env:22` `OPENPAY_DISABLE_3DS=true` makes the local suite look permanently red. Worth a
  `.env.example` note or a test-level override so future verification is not misled — I initially mis-read it
  as a regression.

## 9. Verdict

**FAIL** — solely on TA7.5. Every runtime gate is green, all three freeze gates are empty, the type check is
clean, scope is exact, and the branch is **570/570 on a CI-equivalent environment**. The one failing gate is a
three-line comment regression introduced after the apply phase signed the gate off.
