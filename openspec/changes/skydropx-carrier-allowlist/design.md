# Design — `skydropx-carrier-allowlist` (slices A + C) — **r2**

**Revision**: **r2** (2026-08-17) · supersedes r1. r2 closes two CRITICALs and five MAJORs raised by a blind
adversarial review that read the source. **The two CRITICALs were a wrong error-string assertion that strict
TDD would have resolved by editing a customer-visible string (§2 D10), and a PR A that merged an operator
control advertising a restriction it did not yet apply (§4 D12 / §5 F10).** Full disposition in the revision
history.
**Phase**: SDD design · **Mode**: `auto` · **Artifact store**: both (file + Engram `sdd/skydropx-carrier-allowlist/design`)
**Tree**: `main` @ `b84602a`. Only untracked path: `openspec/changes/skydropx-carrier-allowlist/`. No production code exists yet.
**Authority order**: `specs/provider-settings/spec.md` (A) = `specs/skydropx-fulfillment/spec.md` (C) > `proposal.md` §2 > `c1-carrier-vocabulary.md` > `explore.md`.
**Scope**: slices **A + C only**. B and D (catalogue route, `quotation_scope`, bounded multi-select, save-time validation) are phase 2 and are not designed here.

**Evidence discipline**: `MEASURED` = observed in C1 sandbox. `STATIC` = read from the working tree in this
session. `INFERRED` = reasoning from the two. `DECIDED` = a choice this document makes.

**Chain-of-custody note**: every `file:line` below was read from the working tree rather than inherited from an
upstream artifact. **r1's blanket claim that every one was "re-verified" was too strong** — adversarial review
found three drifted citations in r1 (§0.1's two import lines, §4 C5's range) and they are corrected in r2. Treat
line *numbers* as accurate-at-`b84602a` and load-bearing only where a `STATIC` gate names them; treat the
*claims about behaviour* as the verified part. Corrections to upstream artifacts are listed in §9.

> **Size**: the phase skill suggests an 800-word design. That budget is inapplicable here — the
> orchestrator explicitly asked for the `checkout-shipping-quote-reliability` r2 shape (821 lines) plus a
> file-by-file plan, failure-mode table, per-requirement test strategy, and revision history. The explicit
> instruction wins.

---

## 0. What changed in my understanding during this phase

Five facts read from the tree that no upstream artifact records. Three of them change the design.

### 0.1 `src/admin` is **excluded from the backend TypeScript project** — the canonicalisation rule cannot be shared

`STATIC` — `apps/backend/tsconfig.json` `exclude: ["node_modules", ".medusa/server", ".medusa/admin", ".cache", "src/admin"]`.

`STATIC` — no **production** file under `src/admin/` imports from outside `src/admin/`. The only
cross-boundary imports in that tree are in the jest spec `admin/routes/provider-settings/__tests__/origin-contract.unit.spec.ts:23,24`
(→ `modules/skydropx-fulfillment/service`, `workflows/steps/validate-provider-payload`), and jest has its own
config with no such exclusion. `admin/routes/provider-settings/api.ts:6` imports `"../../lib/client"`, which
is `src/admin/lib/client.ts` — admin-internal.

*(r1 cited `:1,3` and `:1` for those three imports. Corrected in r2 — the finding is unchanged, only the
anchors were stale.)*

`INFERRED`: `src/admin` is a separate Vite bundle. A production admin file importing `src/lib/*` would be the
first such import in this repo, and **no unit test can catch a break** — jest resolves it fine either way;
only `medusa build` would fail. That is precisely the class of failure this repo's strict-TDD discipline is
built to avoid.

**Consequence**: A3's "canonicalise **once**" is satisfiable **once per bundle**, not once globally. The rule
is implemented twice and pinned by a bidirectional contract test — the exact precedent this repo already
established for `originEmail` (`form-model.ts:123-128` documents it verbatim: *"`origin-contract.unit.spec.ts`
pins the form and the guard against each other in both directions"*). See D2.

### 0.2 There is no third quotation body — the test-connection probe issues **no quotation at all**

`STATIC` — `workflows/steps/probes/skydropx.ts:86-101` POSTs only to `${base}/oauth/token`. The docstring at
`:20-25` claims it sends the secret to `${base}/quotations`; **that comment is stale** — the code does not.

`STATIC` — `workflows/steps/resolve-probe-credentials.ts:38-49` builds the probe overlay by iterating
`PROVIDER_PUBLIC_FIELDS[provider]`, so adding `allowedCarriers` there **does** put it on `creds`. It is inert:
`SkydropxProbeCredentials` (`probes/skydropx.ts:44-56`) declares only `clientId`/`clientSecret`/`originZip`/
`baseUrl`/`originEmail`, and `probeSkydropx` reads nothing else.

**Consequence**: exactly **two** quotation bodies exist. Checkout (`service.ts:845-849`) and label
(`service.ts:953-959`). Nothing else to guard. This closes a risk the specs never named.

### 0.3 The allowlist already cannot reach the storefront — A1's third scenario needs **zero production lines**

`STATIC` — `api/store/provider-config/public-config.ts:33-36` declares `PublicProviderConfig` as
`{ openpay, mercadopago }`, and `buildPublicProviderConfig` `:60-69` returns exactly those two. Skydropx is
omitted from the projection entirely (docstring `:8`: *"Skydropx is omitted entirely"*).

**Consequence**: A1 scenario 3 ships as a **regression pin**, not as new code. Stated so `sdd-tasks` does not
budget production lines for it.

### 0.4 `credentialFingerprint` is genuinely order-sensitive — A3 is confirmed as correctness

`STATIC` — `lib/provider-credentials.ts:111-119`:

```ts
const canonical = JSON.stringify(Object.keys(record).sort().map((key) => [key, record[key]]))
```

Keys are sorted; **array values are not**. `JSON.stringify` preserves array order, so
`["dhl","fedex"]` and `["fedex","dhl"]` hash differently. `getClient_` (`service.ts:761-774`) re-keys the
client cache on that hash. The proposal's R4 claim is **confirmed by reading the code**, not assumed.

`STATIC` — `modules/provider-settings/service.ts:114-115` (`mergeResolvedConfig`) does
`{ ...publicConfig, ...secrets }`, so `allowedCarriers` reaches the resolved config and therefore the
fingerprint **with no plumbing at all**.

### 0.5 The seed's `buildPublicConfig` cannot express "coerced to nothing"

`STATIC` — `scripts/seed-provider-settings.core.ts:159-171`:

```ts
const raw = env[envKey]
if (typeof raw === "string" && raw.length > 0) {
  config[field] = mapping.coerce?.[field] ? mapping.coerce[field](raw) : raw
}
```

A blank-ish CSV such as `" , , "` is a non-empty string, so the guard passes and the coerced `[]` **is
written**. A5 requires "absent or blank env value MUST produce **no key at all**, not an empty array."
The helper needs a generic two-line fix (D6). Named because it is a real gap, not a formality.

---

## 1. Technical approach in one paragraph

`allowedCarriers` is an optional, canonical, lowercase `string[]` living inside the **existing**
`public_config` JSON column. It flows to the runtime for free, because `mergeResolvedConfig` spreads
`public_config` onto the resolved config and both quote paths already read one resolved `config` object.
Slice **A** adds the field at every layer it must survive — two HTTP schemas, the workflow schema, the public
projection, two resolved-config types, the seed, and the admin form — **without threading it into any wire
body**, so A is a pure-storage PR whose behavioural diff is empty. Slice **C** threads it into exactly one
place, the checkout quotation body, using a conditional object spread that provably contributes no key when
the list is absent, and adds two admin-audience server logs. The label body is not edited at all: its
byte-identity is proven by a diff assertion plus a same-run test, not by a promise.

---

## 2. Architecture decisions

### D1 — Storage shape: canonical `string[]` on `public_config`, absent when empty

| Option | Trade-off | Verdict |
|---|---|---|
| New column / data model | Migration, backfill, rollback surface | ✗ — D1 settled; no migration is permitted |
| `public_config.allowedCarriers: string[]` | Free plumbing (§0.4); JSON column already rebuilt on every upsert (`validate-provider-payload.ts:188-193`) | **✓ DECIDED** |
| Store `[]` for "no restriction" | A row that once had a list is no longer byte-identical to one that never had one; every consumer needs a length check | ✗ |

`allowedCarriers: []` from **any** client is normalised to **absent** at the single write path. That is the
only shape which guarantees clearing the field returns the row to a state byte-identical to a pre-change row,
which is what makes "no migration" true rather than merely claimed.

### D2 — The canonicalisation rule lives twice, pinned by a contract test

Driven by §0.1. The backend copy is the single source for the two backend consumers; the admin copy exists
because the admin is a separate bundle.

| Option | Trade-off | Verdict |
|---|---|---|
| One module in `src/lib/`, imported by `form-model.ts` | Zero duplication — but the first-ever production admin→backend import, against an explicit `tsconfig` exclusion, with **no test that can catch a break** | ✗ (recorded; see §8) |
| Duplicate in `form-model.ts` with no pin | Silent drift = R4 = a silent checkout outage | ✗ |
| **`src/lib/carrier-allowlist.ts` (backend) + a small copy in `form-model.ts`, pinned bidirectionally by a jest contract test that imports BOTH** | One extra file, ~12 duplicated lines, drift becomes a **RED test** instead of an outage | **✓ DECIDED** |

`src/lib/carrier-allowlist.ts` has **zero imports** — pure string/array operations only. That keeps the door
open: if a later phase measures `medusa build` and proves the admin bundle tolerates it, collapsing the
duplication is a one-line import change, and the contract test is what makes that safe to attempt.

### D3 — The checkout body uses a conditional spread, appended last

```ts
quotation: {
  address_from: addressFrom,
  address_to: addressTo,
  parcels: [parcel],
  ...(allowed ? { requested_carriers: allowed } : {}),
},
```

Spreading `{}` contributes **no key**, and appending last preserves the existing key **order**. So when no
allowlist is active, `JSON.stringify` emits the identical three keys in the identical order — byte identity is
a property of the construction, not of a reviewer's attention. The test asserts
`Object.keys(body.quotation)` deep-equals `["address_from","address_to","parcels"]`, which is a real
byte-identity assertion rather than a `toMatchObject` that would pass with extra keys present.

Rejected: `requested_carriers: allowed` with `allowed` possibly `undefined`. `JSON.stringify` drops
`undefined` values, so the emitted bytes would be identical — **but the in-memory object gains a key**, which
means any future `Object.keys` / logging / cache-key consumer sees it. Byte identity via a serializer quirk is
not the same as byte identity via construction.

### D4 — C4 annotates the **applied** allowlist, never the configured one

`STATIC` — `fetchUsableRates_` (`service.ts:1479-1512`) is shared: the checkout path calls it with
`audience: "storefront"` (`:853`) and the **label** path calls it with `audience: "admin"` (`:962`).

Spec C4 reads *"When a quotation yields zero usable rates **and** an allowlist is active"*. Taken literally,
a zero-rate **label** quote would log "an allowlist was active" — but per C2 the label quotation carries **no**
`requested_carriers`. That log would be **false**: it would blame a restriction that was never applied, and
send an operator to edit a field that had nothing to do with the failure.

**DECIDED**: the helper takes the allowlist that was **actually sent**, not the one that is configured.

```ts
private async fetchUsableRates_(
  quote: () => Promise<SkydropxRate[]>,
  audience: RateAudience,
  appliedAllowlist?: string[]      // ← checkout passes it; label passes nothing
)
```

The label path structurally cannot produce the annotation, because the label call site has no third argument
to give. This is a **narrowing of the spec's literal wording, recorded as a disagreement in §9.1.**

### D5 — C5 adds a **second, ungated** log; it does **not** remove the existing gate

This is the sharpest correction in this design. The launch brief says *"the spec requires removing the
`Number.isFinite(quotedAmount)` gate at `service.ts:1022`."* **The spec does not say that, and doing it would
violate the same requirement.**

Spec C5 says the new entry *"MUST NOT **inherit** the `Number.isFinite(quotedAmount)` gate"*. Two scenarios
later in the same requirement:

- *"AND the existing quote-vs-label delta log behaves **exactly as before**"*
- *"the existing delta log is **byte-identical to its pre-change form**"*

`STATIC` — `service.ts:1019-1029`. Removing the gate would make the existing log fire on orders with no
finite quoted amount and print `quoted=NaN … delta=NaN MXN`, which is neither "exactly as before" nor
byte-identical, and reintroduces the NaN emission the module deliberately guards against.

**DECIDED**: leave `:1019-1029` **untouched, byte-for-byte**, and append a new sibling statement immediately
after it with no gate of its own. "Not inherited" is satisfied by *not being inside the `if`* — which is what
the spec actually requires. Recorded as a disagreement with the brief in §9.2.

### D6 — The seed drops keys whose coercion yields nothing (generic, not allowlist-aware)

Driven by §0.5. `coerce.allowedCarriers` returns `string[] | undefined`, and `buildPublicConfig` skips
`undefined`:

```ts
const value = mapping.coerce?.[field] ? mapping.coerce[field](raw) : raw
if (value !== undefined) {
  config[field] = value
}
```

Two lines, provider-agnostic, no carrier knowledge in the seed loop. Rejected: an `if (field === "allowedCarriers")`
branch inside `buildPublicConfig`, which would put a domain rule in a generic helper.

**Posture consistency (r2).** r1 rejected a domain rule in the generic seed helper while §4 row A2 cheerfully
puts one — the sort-and-drop-empty for `allowedCarriers` — inside the **generic projection loop** at
`validate-provider-payload.ts:188-193`. Two opposite postures on the same question, one paragraph apart. The
inconsistency is real; **the posture that wins is D6's**, because the seed's coercion hook already exists as
the designated per-field extension point and the projection loop has none.

**DECIDED**: the projection loop gains a **per-provider, per-field transform map** rather than an inline
`if (field === …)`:

```ts
const PROVIDER_PUBLIC_TRANSFORMS: Partial<Record<string, Record<string, (v: unknown) => unknown>>> = {
  skydropx: { allowedCarriers: sortCarrierTokens },
}
```

The loop consults the map; the domain rule lives in `lib/carrier-allowlist.ts` (A1) with every other carrier
rule. Both helpers stay generic, both extension points are declarative, and the next provider that needs a
projection transform has an obvious place to put it instead of a second `if`. ~4 lines over the inline branch,
already inside A2's ~27.

### D7 — `FieldType` gains `"list"`; the panel needs **no** input change

`STATIC` — `provider-panel.tsx:174-220`. The render loop branches on `field.type === "boolean"` (`:175`) and
otherwise renders an `<Input>` with `type={field.type === "password" ? "password" : "text"}` (`:206`). A new
`"list"` variant therefore renders as a plain text input with **zero** `.tsx` change, and no exhaustive switch
exists to break. Operator input is a comma-separated string, matching A3's scenario
(`DHL, dhl , Fedex,,estafeta` → `["dhl","estafeta","fedex"]`).

The **only** `.tsx` edit in this whole change is a generic helper-text renderer driven by a new
`FieldDef.helpText?: string`. The panel gains **no allowlist rule of its own**, satisfying A6.

### D8 — Format violations are reported **all at once**, not first-only

A2 requires the rejection to "name the offending entry and the rule it broke". `findCarrierTokenViolations`
collects every violation rather than short-circuiting, so a paste with three problems takes one save to
diagnose instead of three. ~3 extra lines. `DECIDED`.

### D9 — Malformed stored values fail **open**, matching the module's established posture

The upsert schema never sees a hand-written or orphaned row. So `activeAllowlist()` validates at **read**
time and returns `undefined` unless the value is a non-empty array of non-empty strings. A malformed value
therefore degrades to "no restriction" = today's behaviour, never to a crash on the checkout hot path. This
mirrors `provider-credentials.ts:98-102` (*"resolution errors mean unconfigured, never a crash on the
payment/webhook hot path"*) and `makeDbCredentialSource`'s fail-safe `null`.

**Fail-open is not free, and D9's original predicate did not buy it.** See D11.

### D10 — The zero-rate throw literal is **frozen**, and C4's RED test must name the real one

`STATIC` — `service.ts:1505-1508` throws `"Skydropx returned no usable rates for this shipment."`.
`STATIC` — `service.ts:1499` throws `"Skydropx could not quote this shipment."`. **These are different branches.**
`:1499` is the **catch** branch and it *is* audience-split (`:1492-1497` documents verbatim pass-through of the
`storefront` message to the public `POST /store/shipping-options/:id/calculate`). `:1505` is the
zero-usable-rates branch and is **not** audience-split.

r1's §6.2 C4 row asserted the `:1499` literal against the `:1505` branch. That is not a cosmetic slip. Under
strict TDD the implementer's job is to make a RED assertion go green by the smallest edit, and the smallest
edit here is *to change the string at `:1508`* — a **customer-visible** string on a public store route, in a PR
whose stated behavioural contract is that the storefront diff is empty. r1 also asserted in §4 row C3 that
`:1508` "is not edited", so the document contradicted itself and pointed the cheaper of the two readings at the
customer.

**DECIDED**: (a) §6.2 C4 asserts `"Skydropx returned no usable rates for this shipment."`; (b) `STATIC` gate 4
(§6.3) forbids any hunk intersecting `:1504-1510`. The gate is the enforcement; the corrected assertion alone
is not, because a future editor can always re-break it.

### D11 — `activeAllowlist` fails open on *non-canonical* values, not just structurally broken ones

D9's original predicate was "a non-empty array of non-empty strings". `["DHL"]` and `[" dhl "]` both satisfy it
— and those are exactly the two shapes C1 measured as the killer: `MEASURED` C1 Q3/P13, HTTP **201**,
`is_completed:true`, `rates: []`. A predicate that admits the only malformation that actually causes an outage
is not a fail-open guard; it is a fail-open *label* on a fail-closed path.

**DECIDED**: `activeAllowlist(value)` returns `undefined` unless **every** token is identical to its own
trimmed-lowercase form:

```ts
const activeAllowlist = (config: SkydropxCredentials): string[] | undefined => {
  const value = config.allowedCarriers
  if (!Array.isArray(value) || value.length === 0) return undefined
  const canonical = canonicalizeCarrierTokens(value)          // A1, already exists
  if (canonical.length !== value.length) return undefined      // dropped/deduped ⇒ not canonical
  return value.every((t, i) => t === canonical[i]) ? value : undefined
}
```

This is a **guard**, not a transform: it never sends a rewritten list, it declines to send a broken one. The
distinction is the whole point — spec C1's intent is that the quote path never silently *rewrites* merchant
intent, and refusing to send preserves that while removing a silent outage. The degradation is to today's
unrestricted behaviour, which is the same class of degradation D9 already chose. Spec C1's literal wording
forbade even this, so it is **amended** — recorded in §9.7.

Note the asymmetry with the write path deliberately: at write time a non-canonical list is **rejected loudly**
(A2, D8). At read time it is **ignored quietly**. Loud where a human is watching, quiet on the checkout hot
path.

---

## 3. Data flow

```
  admin CSV input                     SKYDROPX_ALLOWED_CARRIERS env
  "DHL, dhl , Fedex,,estafeta"        "FEDEX, dhl ,estafeta,dhl"
          │                                       │
   form-model.ts                        seed-provider-settings.core.ts
   canonicalizeCarrierInput()            coerce → parseCarrierCsv()
   (admin bundle copy — D2)              (lib/carrier-allowlist.ts)
          │                                       │
          └────────────┬──────────────────────────┘
                       ▼  ["dhl","estafeta","fedex"]
      api/middlewares.ts  ── both schemas, forced .strict() ──┐
                       ▼                                      │ curl / seed
      validate-provider-payload.ts                            │ bypass the form
        ├─ skydropxUpsertSchema  ← FORMAT ENFORCEMENT ────────┘
        │    lowercase · trimmed · non-empty · unique   (D8)
        └─ projection :188-193   ← SORT + drop-empty     (D1)
                       ▼
            public_config.allowedCarriers   (existing JSON column, no migration)
                       ▼
   mergeResolvedConfig  {...public_config, ...secrets}   ← free plumbing (§0.4)
                       ▼
         ┌─────────────┴──────────────┬────────────────────────┐
         ▼                            ▼                        ▼
  credentialFingerprint        calculatePrice            createFulfillment
  → getClient_ cache key       CHECKOUT quotation        LABEL quotation
  (restart-free propagation)   + requested_carriers      NO requested_carriers
                                       │                        │
                                       ▼                        ▼
                               zero usable rates?        purchased carrier
                                       │                  outside the list?
                                       ▼                        ▼
                          C4 log (applied list only)   C5 log (ungated, D5)
                                       │                        │
                                       └──── admin server log ──┘
                                             NEVER the storefront

  test-connection probe → POST /oauth/token ONLY — no quotation body (§0.2)
```

---

## 4. File-by-file plan

### PR A — storage, validation, canonicalisation, seed. **Backend only. Not threaded. Not operator-visible.**

Behavioural diff: **empty**. Both quotation bodies are byte-identical to `main` whatever is stored.

> **Why PR A ships no admin surface — the r1 slice was unshippable.** r1 put the admin field (A7), the helper
> text (A8) and spec requirement **A6**'s copy in PR A, whose behavioural diff is *empty*, and merged A to
> `main` before C. In the A→C window an operator would open the panel, type `dhl, fedex, estafeta`, watch it
> round-trip canonically, read helper text stating the restriction applies to the checkout quotation — **and
> nothing whatsoever would be restricted.** He would keep paying for the drop-offs this feature exists to
> eliminate, with no error, no log, and no way to tell. A PR that ships a promise it cannot keep is worse than
> a PR that ships nothing: it converts a known gap into a believed guarantee.
>
> **DECIDED (D12)**: the admin field, the helper text, and the copy requirement move to **PR C**, where the
> behaviour they describe actually exists. PR A becomes purely backend — invisible to every operator until the
> thing it enables is real. See §5 F10 and §8.

| # | File | Action | What | ~prod |
|---|---|---|---|---|
| A1 | `apps/backend/src/lib/carrier-allowlist.ts` | **Create** | Zero-import pure module. `ALLOWED_CARRIERS_FIELD` (the one string literal), `canonicalizeCarrierTokens(string[]) → string[]` (trim→lowercase→drop empty→dedupe→sort), `parseCarrierCsv(string) → string[] \| undefined` (undefined when nothing survives — D6), `findCarrierTokenViolations(string[]) → Violation[]` (D8), `sortCarrierTokens(string[]) → string[]`, `activeAllowlist(unknown) → string[] \| undefined` (D9) | ~60 |
| A2 | `workflows/steps/validate-provider-payload.ts` | Modify | `skydropxUpsertSchema`: `allowedCarriers: z.array(z.string()).optional()` appended **last** inside `.extend({})` `:44-59`; a **new chained `.refine`** after the existing baseUrl one `:63-71` calling `findCarrierTokenViolations`. `PROVIDER_PUBLIC_FIELDS.skydropx` `:104-113`: append `"allowedCarriers"` **last**. Projection loop `:188-193`: sort + drop-empty for that field only | ~27 |
| A3 | `api/middlewares.ts` | Modify | `allowedCarriers: z.array(z.string()).optional()` appended to the skydropx block of **both** `UpsertProviderSettingsBody` `:29-57` and `TestProviderConnectionBody` `:74-102`. Non-negotiable: `validateAndTransformBody` forces `.strict()` (`:21-27`) | ~6 |
| A4 | `modules/provider-settings/types.ts` | Modify | `SkydropxResolvedConfig.allowedCarriers?: string[]` appended last `:62-80` + doc line | ~7 |
| A5 | `modules/skydropx-fulfillment/types.ts` | Modify | `SkydropxCredentials.allowedCarriers?: string[]` appended last `:19-46` + doc line. **Placed in A, not C**, so C's diff is purely behavioural and A stays a pure-storage revert | ~9 |
| A6 | `scripts/seed-provider-settings.core.ts` | Modify | `publicEnv.allowedCarriers: "SKYDROPX_ALLOWED_CARRIERS"` `:112-118`; `coerce.allowedCarriers` `:121-125` → `parseCarrierCsv`; `buildPublicConfig` `:167` skips `undefined` (D6). **Not** added to `requiredEnv` `:103-107` | ~10 |
| ~~A7~~ | `admin/routes/provider-settings/form-model.ts` | **MOVED → PR C (C6)** | D12 | 0 |
| ~~A8~~ | `admin/routes/provider-settings/components/provider-panel.tsx` | **MOVED → PR C (C7)** | D12 | 0 |

**PR A prod = 60 + 27 + 6 + 7 + 9 + 10 = ~119.**

> **Why the HTTP schemas get a bare `z.array(z.string()).optional()` with no token rules, when
> `middlewares.ts:49-51` puts its rules inline.** Deliberate, one reason: **rule duplication across two schemas
> is worse than rule absence in one.** The token rules would have to be written into `UpsertProviderSettingsBody`
> *and* `TestProviderConnectionBody`, and spec A2 requires those two never diverge in what they accept — two
> copies of a rule is precisely how they diverge. The HTTP layer's job here is only to survive
> `validateAndTransformBody`'s forced `.strict()` (`:21-27`), which needs nothing more than "this key exists and
> is an array of strings". Enforcement lives once, in `skydropxUpsertSchema`, where the projection that writes
> the row also lives. The convention at `:49-51` applies to fields whose rule has exactly one home; this one has
> two, and that changes the answer.

Tests (RED before every GREEN — see §6):

| File | Action | ~lines |
|---|---|---|
| `lib/__tests__/carrier-allowlist.unit.spec.ts` | **Create** | ~85 |
| `workflows/steps/__tests__/validate-provider-payload.unit.spec.ts` | Extend | ~90 |
| `api/admin/provider-settings/__tests__/middlewares.unit.spec.ts` | Extend | ~30 |
| `scripts/__tests__/seed-provider-settings.unit.spec.ts` | Extend | ~30 |
| `lib/__tests__/provider-credentials.unit.spec.ts` | Extend — fingerprint discriminates | ~14 |
| `api/store/provider-config/__tests__/public-config.unit.spec.ts` | Extend — **regression pin only** (§0.3) | ~15 |
| `modules/provider-settings/__tests__/service.unit.spec.ts` | Extend — pre-existing row / round-trip | ~18 |

**PR A tests = 85 + 90 + 30 + 30 + 14 + 15 + 18 = ~282.**
**PR A total = 119 prod + 282 tests = ~401** (honest range **370–450**). **Budget risk: LOW.**

> **The r1 A-i / A-ii split line is withdrawn.** It existed only because r1's PR A was forecast at ~587 against
> a 600 ceiling. With the admin surface moved to PR C (D12), PR A lands at ~401 — 33% of headroom unused. A
> split would now buy nothing and cost a stacked rebase. `sdd-tasks` ships PR A whole.

**Verification (A)**: `pnpm --filter @dtc/backend test:unit` green · a test asserting an absent field yields a
byte-identical checkout body (`Object.keys` equality) · a test asserting two configs differing only in
`allowedCarriers` produce different `credentialFingerprint`s · the no-vocabulary source search (§6.3 gate 5,
which after D12 has **no permitted production hits at all** in PR A — `helpText` is not in this PR).
**Rollback boundary (A)**: plain revert. No column, no migration, no backfill; `public_config` is rebuilt from
scratch on every upsert. An `allowedCarriers` key orphaned by a revert is copied by `mergeResolvedConfig`
onto the resolved config and read by nobody — inert, no cleanup. After D12 the revert is also **operator-
invisible**: PR A never rendered anything, so reverting it cannot surprise anyone mid-configuration.

### PR C — thread the checkout quotation, instrument the divergence, **and expose the field**

Three production files (one backend, one admin `.ts`, one admin `.tsx`). `apps/storefront` shows **zero**
changed lines. After D12 this is the PR where the promise and the behaviour ship **atomically**.

| # | File | Action | What | ~prod |
|---|---|---|---|---|
| C1 | `modules/skydropx-fulfillment/service.ts` | Modify — **checkout body** | Module-level `const activeAllowlist = (config) => …` (D9 + **D11's canonical-form guard**, reads `canonicalizeCarrierTokens` from `lib/carrier-allowlist`). In `calculatePrice`, `config` is already in scope (`:801`). Conditional spread appended **last** inside the `quotation` literal `:845-849` (D3) | ~16 |
| C2 | `modules/skydropx-fulfillment/service.ts` | **Do not edit** — label body | `:950-963` and the shipment body `:993-1016` are untouched. Enforced by a diff assertion (§6.3) and a same-run test (§6.2 C2) | 0 |
| C3 | `modules/skydropx-fulfillment/service.ts` | Modify — **C4 diagnostic** | `fetchUsableRates_` `:1479-1512` gains a third optional param `appliedAllowlist?: string[]` (D4). Inside `if (!usable.length)` `:1505`, **before** the existing throw, an ungated `this.logger_.warn` naming the tokens. The thrown `MedusaError` message literal `:1508` is **not edited** | ~14 |
| C4 | `modules/skydropx-fulfillment/service.ts` | Modify — **C5 divergence trace** | A new statement **immediately after** the untouched `:1019-1029` block (D5). `config` is in scope (`:977`, `:1001-1003`). Fires when the resolved allowlist is active **and** `!allowlist.includes(rate.provider_name)`. `logger_.warn`, names order `display_id`, purchased carrier, and the list. Never blocks the purchase | ~14 |
| C5 | `modules/skydropx-fulfillment/service.ts` | **Do not edit** — audience split & throw literals | **`:1484-1502`** and `:1492-1500` unchanged *(r1 wrote `:1479-1502`, which overlaps the declaration at `:1479-1482` that C3 **does** edit — a self-contradiction, corrected here)*; **`:1504-1510` unchanged (D10)**; `selectCheapestRate` `:672-683`, `isUsableRate` `:662-665`, budget constants `:275`/`:288` unchanged | 0 |
| C6 | `admin/routes/provider-settings/form-model.ts` | Modify — **moved from A7 by D12** | `FieldType` `:17` += `"list"`; `FieldDef` `:19-26` += `helpText?: string`; local `canonicalizeCarrierInput` (D2 copy); `PROVIDER_FORMS.skydropx.fields` `:84-154` gains the field **last**, **with `optional: true`** (D13), with the helper text of §4.1; `"list"` branches in `initialFormState` `:196-204` (array → display CSV), `buildUpsertBody` `:274-283`, `buildTestCandidate` `:304-315` | ~55 |
| C7 | `admin/routes/provider-settings/components/provider-panel.tsx` | Modify — **moved from A8 by D12** | **The only `.tsx` edit in the change — MANUAL QA, not AUTO.** Generic `{field.helpText ? <Text size="small" className="text-ui-fg-subtle">…</Text> : null}` inside the non-boolean branch `:198-219`. No allowlist rule of its own (spec A6). No input change needed (D7) | ~6 |

**PR C prod = 16 + 0 + 14 + 14 + 0 + 55 + 6 = ~105.**
*(r1 stated "PR C prod ≈ 48" while its own rows summed to 40 — an unreconciled slip, corrected here. The
row-level arithmetic is authoritative; the +4 over r1's rows is D11's canonical-form guard.)*

Tests:

| File | Action | ~lines |
|---|---|---|
| `modules/skydropx-fulfillment/__tests__/service.unit.spec.ts` | Extend — C1–C5 bodies, logger spies, audience split | ~200 |
| `modules/skydropx-fulfillment/__tests__/service.unit.spec.ts` | Extend — **`bodiesOf` indexed helper** (M-5, §6.5) | ~8 |
| `admin/routes/provider-settings/__tests__/form-model.unit.spec.ts` | Extend — **moved from PR A** | ~75 |
| `admin/routes/provider-settings/__tests__/carrier-allowlist-contract.unit.spec.ts` | **Create — moved from PR A.** Three legs (§6.6): admin↔backend canonicaliser agreement, form-output↔schema acceptance, **seed↔schema acceptance** (M-3) | ~64 |

**PR C tests = 200 + 8 + 75 + 64 = ~347. PR C total = 105 + 347 = ~452** (honest range **410–510**).
**Budget risk: LOW.** ~25% headroom.

**Both PRs are inside the 600-line ceiling with room, and the arithmetic is shown rather than asserted.**

| | r1 | r2 | Δ | Why |
|---|---|---|---|---|
| PR A prod | 180 | **119** | −61 | A7 (55) + A8 (6) moved to C (D12) |
| PR A tests | 407 | **282** | −125 | `form-model.unit.spec.ts` (75) + contract spec (50) moved to C |
| **PR A total** | **587** (98% of ceiling, HIGH risk) | **401** (67%, LOW risk) | **−186** | D12 |
| PR C prod | 40 rows / 48 stated | **105** | +65 | +61 moved in, +4 for D11's guard |
| PR C tests | 200 | **347** | +147 | +125 moved in, +14 M-3 third leg, +8 M-5 `bodiesOf` |
| **PR C total** | **248** (41%, LOW) | **452** (75%, LOW) | **+204** | D12 + M-3 + M-5 |
| **Combined** | 835 | **853** | **+18** | Only new work: M-3 (+14) and M-5 (+8), less rounding |

The re-slice **moves** 186 lines; it does not create them. The only genuinely new lines in r2 are the 22 that
close M-3 and M-5. Neither PR is within 100 lines of the ceiling, so no split line is pre-agreed for either.

**Verification (C)**: `pnpm --filter @dtc/backend test:unit` green · checkout body carries the list, label body
does not, **both asserted in one run via `bodiesOf`** (§6.5) · exactly one `POST /quotations` on the zero-rate
path · both logger spies · storefront message byte-identical · `git diff --stat <base> -- apps/storefront`
prints nothing · `STATIC` gates 1–4 (§6.3) · **MANUAL QA M1–M4 all land here** (they moved with C7).

**Rollback boundary (C)**: plain revert, and after D12 the revert is **symmetric with the promise**. Reverting C
removes the restriction *and* the field that claims it, together — the operator never sees a control whose
contract is not in force. Three consequences to state rather than discover:

1. A list configured before the revert **stays in `public_config`** and becomes inert (nothing reads it, nothing
   renders it). Same class as A's orphan note. No cleanup.
2. Because the field is gone, an operator **cannot clear** that stored list from the admin while C is reverted.
   The correct recovery is re-apply C, then clear — not a SQL edit. Stated so nobody reaches for `psql`.
3. C6/C7 revert **as a pair**. C7's `helpText` renderer is generic, but C6 is the only producer of `helpText`;
   reverting C6 alone leaves dead render code, and reverting C7 alone leaves a field whose entire safety story
   is the copy that no longer renders. They are one unit in both directions.

C is a strict superset dependency on A (it reads `config.allowedCarriers`, typed in A5) — **C must not merge
before A**, which the stacked-to-main order already guarantees.

> **D13 — the new `FieldDef` MUST carry `optional: true`.** `STATIC` — `provider-panel.tsx:195` computes
> `required = field.secret ? … : !field.optional`. Omitting the flag makes the panel render a required `*` on a
> field whose entire semantic is **"empty means all carriers"** (spec A4). An operator seeing a required marker
> on an optional field either invents a value he does not want — restricting his own checkout by accident — or
> concludes the form is broken. One property, and it is the difference between the control saying what it means
> and saying the opposite. Asserted in the `form-model` spec, since `.tsx` cannot be.
>
> **D14 — appending at the tail has a real cost; it is paid deliberately.** The tail position puts the allowlist
> **below Client ID and Client Secret** in the rendered panel, so the store's most-edited shipping setting sits
> under two credentials an operator touches once a year. It also places a **public** field after two **secret**
> fields in `PROVIDER_FORMS.skydropx.fields`, breaking the public-then-secret grouping the other providers
> follow. Both are accepted, for one reason: §7.1's minimisation rule 1. Inserting mid-list would collide with
> S4a's `originColonia`, which lands beside `originZip`/`originEmail`, and a merge conflict in a form definition
> is resolved by a human guessing at intent. **A worse-ordered field is cheaper than a mis-merged one**, and
> reordering is a zero-risk follow-up once S4a has landed. Recorded so the placement reads as a decision rather
> than an oversight at review.

### 4.1 The admin helper copy (moved here with C6 by D12; wording corrected by §9.8)

Neutral Mexican Spanish, matching the register of the existing admin strings. Four semantics plus the
**measured** failure mode:

> **Paqueterías permitidas (opcional).** Lista separada por comas. Si se deja vacío, se cotizan todas las
> paqueterías disponibles. La restricción aplica únicamente a la cotización del checkout; las guías generadas
> desde el panel de administración no se ven afectadas. Se guarda en minúsculas, sin espacios y ordenada
> alfabéticamente. **Un nombre mal escrito no genera ningún error: esa paquetería simplemente se ignora y deja
> de aparecer en el checkout de forma silenciosa. Si todos los nombres de la lista son inválidos, el checkout
> se queda sin tarifas de paquetería.** Ejemplo: `dhl, fedex, estafeta`.

Every carrier token appears only inside the `Ejemplo:` clause — the one context §6.3 gate 5 permits.

---

## 5. Failure modes

| # | Failure | Detected where | What happens | Class |
|---|---|---|---|---|
| F1a | **Structurally malformed stored value** — `public_config.allowedCarriers` is a string, a number, `null`, or contains non-strings (hand-written SQL, seed bug, orphaned revert) | `activeAllowlist()` at read time (D9) | Returns `undefined` → **no restriction** → today's behaviour exactly. Never throws on the checkout hot path. C4 cannot fire because nothing was applied | `DECIDED`, fail-open |
| F1b | **Well-formed but NON-CANONICAL stored value** — `["DHL"]`, `[" dhl "]`, `["fedex","dhl"]`, `["dhl","dhl"]` | `activeAllowlist()` at read time (**D11**) | **r1 failed CLOSED here and called it fail-open.** D9's predicate — "a non-empty array of non-empty strings" — *admits* every one of these, and `MEASURED` C1 Q3/P13 says they return HTTP **201** + `rates: []`: a silent, fast, total checkout outage. These are not exotic; they are the exact shapes a hand-written row or a diverged seed produces. **D11's canonical-form guard** returns `undefined` for all of them → unrestricted → today's behaviour. **Never repaired, never partially sent** | `MEASURED` → `DECIDED`, **now** fail-open |
| F2 | **Unknown-but-well-formed token**, sole entry | Nowhere before the wire | `MEASURED` C1 Q4/P15 (5 reproductions): HTTP **201**, `is_completed:true`, `rates:[]`, ~0.4–0.55s. `fetchUsableRates_` throws the existing `UNEXPECTED_STATE`. **C4 fires** — the only signal in the system. Storefront falls to the flat option + "carrier rates unavailable" note | AR-1, accepted |
| F3 | **Unknown token inside an otherwise-valid list** | **Nowhere. Ever.** | `MEASURED` C1 Q5/P14: partial tolerance. Valid tokens quote; the bad one is dropped **silently and permanently**. There is no zero-rate event, so **C4 never fires**. This is the exact hole AR-1 documents and slice D exists to close | AR-1, **open** |
| F4 | **Empty result set under an active allowlist** | `fetchUsableRates_ :1505` | Existing `UNEXPECTED_STATE` thrown; **no unrestricted fallback re-quote** (C3) — it would silently quote an excluded carrier and double worst-case latency. Test asserts exactly one `POST /quotations` | spec C3 |
| F5 | **The single flat "Gratis" option is deleted** | Nothing links the two | `classifyQuoteResult` (`shipping-quote.ts:373-377`) loses its rescue → `selectQuoteStatus` (`checkout-reducer.ts:922`) returns `not_serviceable` (`:940`) → **no shipping options at all.** Exactly one flat option exists (`so_01KYBF4E55TFK49S2S8TMNDDMR`, `manual_manual`, `openspec/changes/checkout-shipping-quote-reliability/m0-measurements.md:146`) | AR-2, **not a runtime guard** — recorded in the admin helper text and the runbook |
| F6 | **`[]` leaks to the wire** through a future refactor | — | `MEASURED` C1 Q5b/P10: `[]` ≡ omitted, 38 rows / 10 usable, identical carrier set. A known-safe fallback, not an outage. We still omit — omitting is the only shape that guarantees byte identity | `MEASURED` |
| F7 | **Non-canonical order reaches storage** | `credentialFingerprint` (§0.4) | Two logically identical lists fragment the client cache and every future cache keyed on the fingerprint. Prevented by the sort at the single write path; **pinned** by a fingerprint-discrimination test | R4 → correctness |
| F8 | **`provider_name` casing drifts** on the C5 comparison | `allowlist.includes(rate.provider_name)` | `MEASURED` C1 Q1 (all 16 lowercase) + Q2 (one namespace, sent token ≡ `found_carriers` ≡ `provider_name`). If it ever drifted, the failure is a **spurious log**, never a blocked purchase — C5 is visibility-only by construction | `INFERRED` from `MEASURED` |
| F9 | **Log volume** | — | C4 fires only on quotes that already throw; C5 at most once per label purchase. Neither sits in a loop | `INFERRED` |
| F10 | **A shipped control that restricts nothing** — in r1, PR A merged to `main` carrying the admin field *and* helper text asserting "the restriction applies to the customer checkout quotation", while PR A's behavioural diff is **empty**. In the A→C window the operator configures `dhl, fedex, estafeta`, watches it round-trip canonically, and **nothing is restricted** | **Nowhere.** No error, no log, no failed save, no visible difference. The checkout keeps quoting every carrier | He keeps paying for the drop-offs this feature exists to eliminate, believing he has stopped. This is strictly worse than shipping nothing: it converts a known gap into a believed guarantee, and there is no signal that would ever correct him | **RESOLVED by construction (D12)** — the field, the copy, and the behaviour ship in the same PR. See §8 |
| F11 | **Seed writes a value the schema would reject** — `parseCarrierCsv` and `findCarrierTokenViolations` diverge; `seedFromEnv` → `buildPublicConfig` → `prepareProviderSettingRow` bypasses every validation layer | Contract-test **leg 3** (§6.6) at build time; **D11** at read time | Layered: D11 refuses to send the non-canonical list (no outage), leg 3 turns the divergence into a RED test. Without leg 3 the residual failure is a **lie, not an outage**: the deploy reports success, `SKYDROPX_ALLOWED_CARRIERS` is set, and the store quotes everything anyway | **RESOLVED**, two independent layers |

---

## 6. Testing strategy

Runner: `pnpm --filter @dtc/backend test:unit`
(`TEST_TYPE=unit jest`, `testMatch: **/src/**/__tests__/**/*.unit.spec.[jt]s`, `testEnvironment: "node"`,
`moduleFileExtensions: ["js","ts","json"]`, transform `^.+\.[jt]s$` — `STATIC`, `apps/backend/jest.config.js`).

**`.tsx` is structurally uncollectable.** Not "hard to test" — the runner cannot see the extension.

### 6.1 Slice A requirements — per requirement, **with the PR each one ships in**

Spec-requirement IDs are `A1…A7`; file-plan row IDs are the `A1…A6` / `C1…C7` of §4. They are different
namespaces. The **PR** column below is the authoritative requirement→PR mapping after D12.

| Req | **PR** | RED test (written first, must fail) | GREEN | File |
|---|---|---|---|---|
| A1 storage / non-secret / admin-only | **A** | `allowedCarriers` in `PROVIDER_PUBLIC_FIELDS.skydropx` and **absent** from `PROVIDER_SECRET_FIELDS`; round-trip through `prepareProviderSettingRow` → `mergeResolvedConfig`; mode-switch save succeeds without re-entering it; `encrypted_secrets` carries no token; **`buildPublicProviderConfig` output has no key** (regression pin, §0.3) | A2, A4 | `validate-provider-payload`, `provider-settings/service`, `public-config` specs |
| A2 format validation | **A** | Six rejection cases (`["DHL"]`, `["dhl","Fedex"]`, `[" dhl "]`, `["dhl",""]`, `["dhl","dhl"]`) each asserting the message **names the entry and the rule**; one acceptance; **schema symmetry** — one body object parsed against both HTTP schemas, neither rejecting | A1, A2, A3 | `carrier-allowlist`, `validate-provider-payload`, `middlewares` specs |
| A3 canonical order — **backend half** | **A** | `["fedex","dhl","estafeta"]` → stored `["dhl","estafeta","fedex"]`; unsorted input is **normalised, not rejected**; `credentialFingerprint` differs for two configs differing only in the list | A1, A2 | `carrier-allowlist`, `provider-credentials` specs |
| A3 canonical order — **admin half** | **C** | Form CSV `DHL, dhl , Fedex,,estafeta` → `["dhl","estafeta","fedex"]` in **both** `buildUpsertBody` and `buildTestCandidate`; **contract test** all three legs (§6.6) | C6 | `form-model`, `carrier-allowlist-contract` specs |
| A4 empty ⇒ all | **A** | pre-existing row (no key) resolves with no property; upsert `[]` → no key; upsert omitting → no key | A1, A2 | `validate-provider-payload` spec |
| A5 seed | **A** | env `FEDEX, dhl ,estafeta,dhl` → `["dhl","estafeta","fedex"]`; unset → no key; **`" , , "` → no key** (D6); not in `requiredEnv` | A1, A6 | `seed-provider-settings` spec |
| A6 admin field (definition + copy) | **C** *(moved by D12)* | Helper text asserts semantics 1–4 **plus §9.8's corrected 5–6**: an unrecognised token is *silently ignored and that carrier stops appearing*, and zero rates occur *only when every token is unrecognised*. A test **must also assert the copy does NOT claim a single bad token yields zero rates** — the r1 wording would otherwise pass. Every carrier token appears in an **example-labelled** context; `initialFormState` hydrates an array into a display CSV | C6 | `form-model` spec |
| A7 restart-free | **A** | resolved config with a different list ⇒ different fingerprint ⇒ `getClient_` rebuilds; upsert workflow already invalidates the cache (`upsert-provider-settings.ts:27`) | none (existing mechanism) | `provider-credentials`, `provider-settings/service` specs |

**A3 is the only requirement that spans both PRs**, and it does so cleanly: the backend canonicaliser and the
fingerprint discrimination are complete and tested in A; the admin producer and the contract pin arrive with
the field in C. At no point does a half-satisfied A3 produce operator-visible behaviour — in the A→C window
there is no form field to canonicalise from.

> **One existing assertion must be UPDATED, not relaxed.** `STATIC` —
> `validate-provider-payload.unit.spec.ts:152-161` pins `PROVIDER_PUBLIC_FIELDS.skydropx` with an **exact**
> `.toEqual([...])`. Appending `"allowedCarriers"` turns it RED, which is correct and expected. The fix is to
> **add the token to the expected array**. It is **not** to loosen `toEqual` into `toContain` — that assertion
> is the only thing in the suite that would catch a *silent addition* to the public-field set, and a public
> field is by definition one that can be read back by an admin client. Downgrading an exhaustive assertion to
> an inclusive one to make your own change pass is how a test suite quietly stops being a specification.
> Named here because it is the single most likely shortcut in slice A, and because a RED test that the
> implementer did not expect is exactly when that shortcut looks reasonable.

### 6.2 Slice C — per requirement

| Req | RED test | File |
|---|---|---|
| C1 checkout carries it | `bodyOf("/quotations").quotation.requested_carriers` deep-equals the stored list, **same order**; with no property, `Object.keys(body.quotation)` deep-equals `["address_from","address_to","parcels"]`; with `[]`, same | `service.unit.spec.ts` |
| C1 fail-open guard (**D11**) | `describe.each` over `["DHL"]`, `[" dhl "]`, `["fedex","dhl"]`, `["dhl","dhl"]`, `"dhl"`, `42`, `null`, `["dhl", 7]` → **every one** yields `Object.keys(body.quotation)` deep-equal to `["address_from","address_to","parcels"]`, `calculatePrice` does **not** throw, and **no repaired list is sent** (an explicit `expect(body.quotation).not.toHaveProperty("requested_carriers")`, so a "helpfully canonicalised" implementation fails). The four *non-canonical* cases are the ones r1's D9 would have sent to the wire | `service.unit.spec.ts` |
| C2 label untouched | **One run, both bodies** — requires the **indexed** `bodiesOf` helper of §6.5, **not** `bodyOf`: `bodiesOf("/quotations")[0]` (checkout) has the key, `[1]` (label) does not; the shipment body is unchanged. **This scenario is unmet without §6.5** | `service.unit.spec.ts` |
| C3 pure filter, no retry | Zero usable rates under restriction → existing `UNEXPECTED_STATE` **and** exactly one `POST /quotations` in `fetchMock.mock.calls`; cheapest-rate tie-break unchanged | `service.unit.spec.ts` |
| C4 diagnosable | Logger spy: restricted zero-rate call logs the tokens **and** the thrown `error.message` is byte-identical to `"Skydropx returned no usable rates for this shipment."` with no token; unrestricted zero-rate call logs **no** annotation; **label-path zero-rate call logs no annotation even with a configured allowlist** (D4 — the test that would catch the naive implementation) | `service.unit.spec.ts` |
| C5 divergence trace | Purchase `provider_name: "ampm"` under `["dhl","estafeta","fedex"]` → log names order, carrier, list, and the purchase completes; **order with absent/non-numeric `shipping_methods[0].amount` still emits it** (D5); in-list purchase emits none **and the existing delta log is byte-identical**; no allowlist ⇒ nothing new | `service.unit.spec.ts` |
| C6 audience split | `storefront` message exactly `"Skydropx could not quote this shipment."`, no token, no list length; `admin` keeps upstream detail | `service.unit.spec.ts` |

### 6.3 `STATIC` gates (source/diff inspection — not the runner)

1. **Storefront freeze**: `git diff --stat b84602a -- apps/storefront` prints **nothing**.
2. **Label body freeze**: `git diff b84602a -- apps/backend/src/modules/skydropx-fulfillment/service.ts` shows **no hunk** intersecting `:950-963` or `:993-1016`.
3. **Existing delta-log freeze (D5)**: the same diff shows **no hunk** intersecting `:1019-1029`.
4. **Zero-rate throw freeze (D10)**: the same diff shows **no hunk** intersecting `:1504-1510`. This is the block that raises `"Skydropx returned no usable rates for this shipment."` — the message C4's RED test asserts. Under strict TDD, the cheapest mechanical way to green a RED assertion that names the *wrong* literal is to **edit the literal**, and `:1508` is on the public `POST /store/shipping-options/:id/calculate` path (`service.ts:1492-1497` documents verbatim pass-through to the storefront). Gates 2 and 3 do not cover this region. This one does.
5. **No carrier vocabulary (R11)**: search `apps/backend/src` **excluding `**/__tests__/**`** for the 19 C1 tokens. The only permitted hits are inside the `helpText` string in `form-model.ts`, each in an explicitly example-labelled sentence. Test fixtures legitimately contain tokens — the requirement is about constants, enums, unions, validation sets, and option lists, **not** about the characters appearing anywhere. Stated so `sdd-verify` does not false-positive.

### 6.4 `MANUAL QA` — NOT covered by the runner, must never be claimed as covered

| # | What | Why not automatable here |
|---|---|---|
| M1 | The allowlist field renders, accepts input, and shows helper text in a running admin | `provider-panel.tsx` is `.tsx` — outside `moduleFileExtensions` |
| M2 | Operator enters three carriers → save → panel reports success → re-read shows the canonical list; clear → save → empty field (A6 MANUAL scenario) | Needs a running admin + backend |
| M3 | **Skydropx actually honours `requested_carriers`** | No unit test can prove this. It is `MEASURED` in C1 (sandbox, one destination, one account). The AUTO tests prove the **body carries the key** — nothing more. `sdd-verify` must not conflate the two |
| M4 | Restriction is effective end-to-end within the propagation window with no restart (A7's live behaviour) | The unit tests prove the fingerprint/cache mechanism, not the live window |

After D12 **all four land in PR C**, because the field they exercise now ships in PR C. PR A has no manual QA
at all — it renders nothing.

### 6.5 The `bodiesOf` helper — spec C2 scenario 2 is **unmet without it** (M-5)

`STATIC` — `service.unit.spec.ts:568-570`:

```ts
const bodyOf = (fragment: string) =>
  JSON.parse(String(fetchMock.mock.calls.find(([url]) => String(url).includes(fragment))?.[1]?.body ?? "{}"))
```

`.find()` returns the **first** match. In a run that issues a checkout quotation *and* a label quotation —
which is precisely what spec C2's second scenario requires — `bodyOf("/quotations")` returns the **checkout**
body for **both** assertions. The "label body has no `requested_carriers`" assertion would then be evaluated
against the checkout body, and it would **fail** if the checkout body is correct, or **pass vacuously** if the
checkout assertion were also broken. Either way the test does not test what it claims.

r1's §4 claimed "the `bodyOf` idiom … extends directly" and budgeted **zero** lines for this. That was wrong,
and it was the kind of wrong that ships a green suite over an unverified guarantee — the label-path freeze is
the single most load-bearing promise in slice C.

**DECIDED**: add an indexed sibling next to `bodyOf`, leaving `bodyOf` untouched so no existing test moves:

```ts
const bodiesOf = (fragment: string) =>
  fetchMock.mock.calls
    .filter(([url]) => String(url).includes(fragment))
    .map(([, init]) => JSON.parse(String(init?.body ?? "{}")))
```

**~8 lines**, budgeted in §4. Spec C2 scenario 2 additionally asserts `bodiesOf("/quotations").length === 2`
first, so a future refactor that collapses or reorders the two quotations fails loudly instead of silently
re-pointing index `1` at something else. `bodyOf` keeps its three existing call sites; nothing is migrated.

### 6.6 The contract test's **third leg** — the seed bypasses the schema (M-3)

The contract test as designed in r1 pinned two edges. There is a third write path and it has **no validation
layer at all**:

`STATIC` — `seedFromEnv` → `buildPublicConfig` (`seed-provider-settings.core.ts:159-171`) →
`prepareProviderSettingRow` → `createProviderSettings`. The seed never touches `skydropxUpsertSchema`, never
touches `api/middlewares.ts`, and never touches the workflow. It writes `public_config` directly.

So the seed's canonicaliser is `parseCarrierCsv` (A1) and the enforcement it must satisfy is
`findCarrierTokenViolations` (A1), and **nothing in the system checks that those two agree.** If they ever
diverge — a `.trim()` dropped from one, a de-dupe added to the other, a sort applied in only one — the seed
writes a non-canonical list that no layer rejects.

| Leg | Pins | Catches |
|---|---|---|
| 1 | `canonicalizeCarrierInput` (admin copy) ≡ `canonicalizeCarrierTokens` (backend) | Bundle-boundary drift (D2, §0.1) |
| 2 | every form output `safeParse`s clean against `skydropxUpsertSchema` | A form that can emit a value its own schema rejects |
| **3 (new)** | `skydropxUpsertSchema.safeParse({ …validBase, allowedCarriers: parseCarrierCsv(csv) }).success === true` | **The seed writing a value the schema would have rejected** |

All three legs run over the **same shared input table** — one `describe.each` fixture, so a case added for one
edge is automatically enforced on the other two. That is the property that makes the pin worth its lines:
adding a hostile CSV in one place hardens three paths.

**+14 lines** (contract spec 50 → 64), budgeted in §4.

**Interaction with D11 — this is a defence in depth, not a duplicate.** D11's read-time guard already stops a
non-canonical seeded list from reaching the wire. But D11 degrades it to *"no restriction"*, silently. So
without leg 3 the failure mode is: an operator sets `SKYDROPX_ALLOWED_CARRIERS`, the deploy reports success,
and the store quotes **every** carrier forever while the env var says otherwise. Leg 3 turns that into a RED
test at build time. D11 stops the outage; leg 3 stops the lie.

---

## 7. Collision surface with `checkout-shipping-quote-reliability`

Ordering is settled: proposal D6 — **this change lands first**, the other rebases on top of it.
`STATIC` — `checkout-shipping-quote-reliability/tasks.md:97-102` and `design.md:669`.

Two of its slices touch files this change touches. r1 designed against **S4a** only. **S5 was missed**, and it
is the more consequential of the two — §7.2.

### 7.1 — S4a (`originColonia`)

S4a adds `originColonia` to: `form-model.ts`, `skydropxUpsertSchema`, `provider-settings/types.ts`,
`skydropx-fulfillment/types.ts`, plus `service.ts` (`withOriginColonia_`, `readColonia`, `QUOTE_FIELD_LABELS`,
`DESTINATION_FIX_HINTS.address_2`, `ORIGIN_FIX_HINTS.address_2`).

| File | My anchor | S4a's anchor | Overlap |
|---|---|---|---|
| `workflows/steps/validate-provider-payload.ts` | **last** key in `.extend({})`; a **new chained `.refine`** after `:63-71`; **last** entry of `PROVIDER_PUBLIC_FIELDS.skydropx`; rewrite of the projection loop `:188-193` | a key next to `originZip`/`originEmail` in the same `.extend({})`; the same `PROVIDER_PUBLIC_FIELDS.skydropx` array | **Same two hunks, different positions.** Clean 3-way merge if S4a inserts mid-list and I append at the tail. The projection loop is mine alone |
| `api/middlewares.ts` | **last** line of the skydropx block in **both** schemas | the same two blocks — **S4a.3 does not list this file, which is a gap in their task list**: without it the save 400s under forced `.strict()` (`:21-27`) | Same hunks, different positions |
| `modules/provider-settings/types.ts` | **last** prop of `SkydropxResolvedConfig` `:62-80` | a prop near `originEmail`/`originCompany` | Same interface, different positions |
| `modules/skydropx-fulfillment/types.ts` | **last** prop of `SkydropxCredentials` `:19-46` | a prop near the origin-contact block `:37-45` | Same interface, different positions |
| `admin/routes/provider-settings/form-model.ts` | `FieldType :17` (+`"list"`), `FieldDef :19-26` (+`helpText`), **last** entry of `PROVIDER_FORMS.skydropx.fields`, three `"list"` branches in the loops | a field entry near `originEmail` `:118-146`; no `FieldType`/`FieldDef` change | `FieldType`/`FieldDef` are mine alone. The `fields` array collides only if S4a also appends at the tail — it will not, `originColonia` belongs beside the other origin fields |
| `modules/skydropx-fulfillment/service.ts` | one spread line inside the `quotation` literal `:848→:849`; `fetchUsableRates_` signature `:1479-1482`; a new statement after `:1029` | `withOriginColonia_` (new method), `readColonia` (new helper), `addressFrom` construction `:828`, new constants/hint maps | **Adjacent but disjoint.** S4a does not touch the body literal — only S4b changes `toAddress`'s contents, and S4b is after S4a |

**Minimisation rules this design commits to** (they are what make the above merge cleanly):

1. **Append at the tail of every list, object, and interface.** Never insert mid-list. S4a's `originColonia` is semantically an origin field and will land beside `originZip`/`originEmail` — a different anchor.
2. **Zero incidental churn.** No reordering, no reformatting, no comment rewrapping on any line I do not functionally change.
3. **The carrier `.refine` is a *new chained call*, not an edit to the existing baseUrl `.refine` `:63-71`.** Zod composes chained refines. Folding the carrier check into the existing one would put both changes on the same physical lines and guarantee a conflict with any future refine.
4. **`:1019-1029` is not touched at all** (D5). That block is inside the region S4a/S4b work near; leaving it byte-identical removes it from the merge surface entirely.
5. **Heads-up to relay to that change's owner**: S4a.3 omits `api/middlewares.ts`. It needs `originColonia` in **both** schemas or the whole skydropx save fails with "Unrecognized fields". Not my change to fix — recorded so it is not discovered at merge time.
6. **Second heads-up, same owner**: `checkout-shipping-quote-reliability/tasks.md:101` cites `withOriginZip_` at `service.ts:1435-1448`. `STATIC` — it is actually at **`:1460-1473`**. A 25-line drift is enough to make a task author edit the wrong block or a reviewer conclude the anchor is gone. Also not my change to fix; recorded because it is cheap to relay and expensive to hit.

> **Note after D12**: `form-model.ts` and `provider-panel.tsx` now land in **PR C**, not PR A. The anchors and
> the merge analysis above are unchanged — the files, hunks, and positions are identical — but the *ordering*
> is: S4a now rebases over both PRs, and the admin-side collision resolves one PR later than r1 implied.

### 7.2 — S5 (quote cache) — **the collision r1 missed**

`STATIC` — `checkout-shipping-quote-reliability/design.md:671`. S5 adds to the **same file and the same
function** this change re-signatures. Proposal §7 **R5** already flagged it, and R5 is **not** in the
non-authoritative list — so r1's omission was a gap, not a scoping decision.

S5 introduces, all in `service.ts`: `quoteCacheSource_`; a **`credentialFingerprint` segment in the cache
key**; a `Promise.race` timeout bound; in-flight single-flight keyed on the cache key; and cache **read/write
around `fetchUsableRates_`** — the exact function C3 gives a third parameter and inside which C4 logs.

| S5 element | Interaction with this change | Class |
|---|---|---|
| `credentialFingerprint` in the cache key | **Load-bearing dependency, already satisfied.** `allowedCarriers` rides `public_config` → `mergeResolvedConfig` → the fingerprint (§0.4), and the fingerprint is order-sensitive on array values. So S5's key discriminates allowlists **for free**. Had A3's sort *not* existed, `["dhl","fedex"]` and `["fedex","dhl"]` would hash apart and fragment S5's cache; had the fingerprint *not* included `public_config`, S5 would replay an **unrestricted** rate set under a restriction. Both are prevented by A3 + §0.4, which S5's design does not currently state it depends on. | `STATIC` → **relay** |
| `Promise.race` timeout bound | Disjoint. This change adds no await and no latency path. | none |
| In-flight single-flight | Disjoint from the body; see the log row. | none |
| Cache read/write around `fetchUsableRates_` | **The finding.** See below. | `DECIDED` |
| `fetchUsableRates_` signature | S5 wraps the **call sites**; C3 changes the **declaration** (`:1479-1482`) and adds an optional third parameter. Optional parameters are additive, so an S5 call site written against the two-parameter form still compiles. Merge conflict risk is low; semantic risk is the row above. | `INFERRED` |

**Where C3's third parameter and C4's log sit relative to S5's future cache boundary — the answer, stated:**

**Both sit INSIDE the cached region**, i.e. below S5's read/write boundary, inside `fetchUsableRates_`. This is
not a preference; it is forced. `appliedAllowlist` describes *the quotation that was issued*, and C4's log
asserts *a wire call returned zero usable rates*. Hoisting either above the cache would make them fire on
requests where **no quotation happened**, reporting a wire outcome that did not occur — which is the same class
of lie D4 was created to prevent.

**The consequence, which is the point of this finding: once S5 lands, a cache hit bypasses the C4 diagnostic
entirely.** C4 will fire at most once per (cache key × TTL) window instead of once per failing checkout. If S5
additionally caches negative outcomes — an empty rate set, or a rejected in-flight promise shared by joined
waiters — then a merchant with one bad token gets **exactly one C4 log and then silence for the whole TTL**.
Under AR-1, C4 is the *only* runtime signal standing between a bad token and a permanently degraded checkout.
Muting it for a TTL window is a material reduction in the only defence this change ships.

**Relay to S5's owner** — two lines, neither of which this change can enforce from here:

1. **Do not cache zero-usable-rate outcomes**, or if you must, re-emit the annotation on replay. A cached
   *failure* is a cached blind spot.
2. **Record that S5's cache-key correctness depends on `credentialFingerprint` covering `public_config`** and
   on `allowedCarriers` being stored sorted (A3). If either is ever relaxed, S5 silently serves the wrong
   restriction. That dependency is invisible from S5's own files.

**Ordering**: unchanged. This change lands first; S5 rebases. Nothing here blocks either.

---

## 8. Open questions and residual risk

- [x] **RESOLVED BY CONSTRUCTION (D12) — PR A no longer ships a promise it cannot keep.** r1 merged the admin field and its helper text to `main` in PR A, whose behavioural diff is *empty*, then landed the behaviour in PR C. Between the two, an operator could configure three carriers, see them round-trip canonically, read copy stating the restriction applies to the checkout — **and be restricted in nothing**, with no error, no log, and no way to tell. He would keep paying for the drop-offs this feature exists to eliminate while believing he had stopped. r1 named this in §4, §5 and §8: nowhere. **Resolution**: file rows A7/A8 and spec requirement **A6** move to PR C (§4, §6.1). The control and the contract it advertises now ship atomically, and the revert is symmetric in both directions. Recorded as F10.
- [x] **RESOLVED — the 600-line budget risk on PR A is gone.** r1: ~587 of 600 (98%, HIGH) with a pre-agreed A-i/A-ii split. r2 after D12: **~401 (67%, LOW)**, and **PR C ~452 (75%, LOW)**. The split line is **withdrawn** — it would now cost a stacked rebase and buy nothing. Full arithmetic, shown row by row, in §4. No decision is outstanding for `sdd-tasks` or `sdd-apply`.
- [ ] **The canonicalisation rule is duplicated across the bundle boundary** (D2, §0.1). Collapsing it to a single `src/lib/` import is *probably* safe — the module has zero imports and is browser-clean — but nothing short of `pnpm --filter @dtc/backend build` can prove the admin Vite bundle tolerates a `src/lib` import from `src/admin`, and `tsconfig.json` excludes `src/admin` deliberately. **Recorded as a future simplification with the exact command that would decide it.** The contract test is what makes the duplication safe meanwhile.
- [ ] **AR-1 stays open and this design does not narrow it.** F3 (a bad token inside a valid list) produces no zero-rate event, so **C4 cannot fire on it**. The only shipped defence against F3 is that the merchant's three tokens were verified by the C1 gate. Slice D is what closes it.
- [ ] **AR-2 is not implemented as a runtime guard.** Deleting the single flat option turns an over-restrictive allowlist into "no shipping options". Detecting it needs a shipping-option catalogue read this change does not build (F5).
- [ ] **AR-3 / R1a ship declared.** `MEASURED` C1 P1 vs P8: FedEx coverage is a **(destination × parcel)** property, so the merchant's three can behave as two or fewer for a given cart. `toParcelItems` (`service.ts:689`) is load-bearing. No coverage probe is a gate in this change, by explicit merchant decision.
- [ ] **R11 stands.** C1's 19-token catalogue and 16-token account set are **sandbox only** (`sb-pro.skydropx.com`). Nothing in this design ships a vocabulary; §6.3 gate 5 enforces it.
- [ ] **`probes/skydropx.ts:20-25` carries a stale comment** claiming the probe sends secrets to `${base}/quotations`. The code posts only to `/oauth/token` (§0.2). Harmless, out of scope, flagged for a future touch-up.
- [ ] **Cold OAuth token after every allowlist save.** `INFERRED` from the measured mechanism: a new fingerprint rebuilds the client, which discards its cached token → one cold token fetch (~0.8–1.0s, `openspec/changes/checkout-shipping-quote-reliability/m0-measurements.md:75-80`) on the first quotation after a save. One-off per save. **Accepted**, and it is the same trade `getClient_`'s own docstring `:752-760` already documents.
- [ ] **No latency claim is made or relied upon.** C1's restricted-quote timings are n=3/cohort, one destination, one session, sandbox. No budget constant is touched (`service.ts:275`, `:288` untouched).

---

## 9. Where this design disagrees with its inputs

Recorded rather than silently absorbed, per the r2 precedent.

### 9.1 Spec C4, literal wording — **narrowed**

Spec: *"When a quotation yields zero usable rates **and an allowlist is active**, the system MUST emit an
admin-audience server log naming the active allowlist."*

`STATIC`: `fetchUsableRates_` is shared by the checkout path (`:853`) and the **label** path (`:962`). Taken
literally, a zero-rate **label** quote would be annotated with an allowlist that was, per spec C2, deliberately
**not sent** on that request. That log would be actively false and would misdirect the operator.

**Resolution**: the annotation keys on the **applied** allowlist, passed explicitly by the checkout call site
only (D4). The label path structurally cannot produce it. I read this as the spec's evident intent — C4's own
rationale is entirely about distinguishing "misconfigured allowlist" from "unserviceable destination" **on the
restricted path** — but it is a narrowing of the words as written, so it is on the record.

### 9.2 The launch brief, on `service.ts:1022` — **rejected in favour of the spec**

Brief: *"the spec requires removing the `Number.isFinite(quotedAmount)` gate at `service.ts:1022`."*

The spec says the **new** entry *"MUST NOT inherit"* that gate — and two scenarios later requires that *"the
existing quote-vs-label delta log behaves exactly as before"* and is *"byte-identical to its pre-change form"*.
Those cannot both hold if the gate is deleted: the existing log would then fire on non-finite amounts and print
`quoted=NaN … delta=NaN MXN`.

**Resolution**: `:1019-1029` is left byte-for-byte unchanged; the divergence entry is a **new sibling statement
after it**, with no gate of its own (D5). "Not inherited" is satisfied by not being inside the `if`. The spec is
correct; the brief's paraphrase of it is not.

### 9.3 Spec A3, "canonicalise **once**" — **satisfiable per bundle, not globally**

Driven by §0.1's `tsconfig` exclusion. Implemented twice; drift converted from a silent outage into a RED
contract test, following this repo's own `origin-contract.unit.spec.ts` precedent (D2).

### 9.4 Spec A1, "MUST NOT be served by the public store config endpoint" — **already true**

`STATIC` §0.3: the projection returns only `openpay` and `mercadopago`. Zero production lines; ships as a
regression pin. Not a disagreement — a scope reduction stated so nobody budgets work for it.

### 9.5 Spec A5, "absent or blank env value MUST produce no key at all" — **needs a helper fix the spec does not mention**

`STATIC` §0.5: `buildPublicConfig` writes any coerced value for a non-empty raw string, so `" , , "` would
persist `[]`. The requirement as written is not satisfiable without the two-line generic change in D6.

### 9.6 Proposal `§5` layer 4 — **partially superseded**

Proposal §5 row 4 assigns the two type widenings to the same layer without a slice. This design places **both**
in PR A (A4, A5) so PR C's diff is purely behavioural and PR A remains a pure-storage revert. No contradiction,
just a placement the proposal left unstated.

### 9.7 Spec C1, *"MUST NOT re-normalise, re-order, filter, extend, or otherwise transform it"* — **spec amended**

Spec text amended in r2. The prohibition is **retained**; the implicit obligation to *always send* is **not**.

As written, C1 forced the quote path to transmit a value it can prove is broken. `MEASURED` C1 Q3/P13:
`["DHL"]` and `[" dhl "]` return HTTP **201**, `is_completed: true`, `rates: []` — a silent, fast, total
checkout outage indistinguishable at the wire from an unserviceable destination. The upsert schema is not the
only writer (hand-written rows, the seed, revert orphans), so "canonicalisation happened once upstream" is a
guarantee about *one* path, not about the value.

**Resolution**: `activeAllowlist` gains a read-time **fail-open guard** (D11) — return `undefined` unless the
value is byte-identical to `canonicalizeCarrierTokens(value)`. `canonicalizeCarrierTokens` already exists (A1);
no new mechanism. The guard **never repairs and never partially sends**: send verbatim, or do not send. C1's
intent — the quote path never silently *rewrites* merchant intent — is preserved exactly, because declining to
send is not a rewrite. What is removed is a silent outage.

Note the deliberate asymmetry: **loud at write, quiet at read.** A non-canonical list is rejected with an error
naming the offending entry at the upsert boundary, where a human is watching; it is ignored without ceremony on
the checkout hot path, where a throw would cost sales. Same input, opposite posture, on purpose.

### 9.8 Spec A6, *"will silently produce zero rates"* — **spec amended, it described the opposite of the measurement**

Spec A6 required the helper text to warn that an unrecognised token *"will silently produce zero rates."*
`MEASURED` C1 Q5 (`c1-carrier-vocabulary.md:20`) proves **partial tolerance**: an unrecognised token is
**dropped**, the recognised ones quote normally, and zero rates occur **only when every token is unrecognised**
(C1 Q4/P15, 5 reproductions). This design's own §5 row F3 already stated it correctly — the spec and the design
disagreed, and the spec was wrong.

This is not pedantry about wording. The true failure is **quieter and more expensive** than the one the spec
described: a typo in one carrier produces no error, no broken checkout, and no log — that carrier simply never
appears again. The merchant's entire reason for this feature is free pickup from three specific carriers, so a
silently-dropped `estafeta` leaks money invisibly and permanently. A merchant warned about "zero rates" watches
for an outage that never arrives and misses the leak that does. **Wrong copy is worse than no copy**, because
it directs attention away from the real symptom.

**Resolution**: spec A6 amended to require semantics 5 (per-token silent drop, that carrier stops appearing)
and 6 (zero rates only when *all* tokens are unrecognised), with a new scenario. §6.1 A6's RED test asserts
both, **and asserts the copy does not claim a single bad token yields zero rates** — without that negative
assertion the r1 wording would still pass. Spanish copy in §4.1.

### 9.9 Spec C4, *"and an allowlist is active"* — **spec amended to match D4**

D4 (r1) narrowed C4 to key on the **applied** allowlist so the shared `fetchUsableRates_` cannot produce a
false restriction claim on the label path. That reasoning is correct and is retained. But r1 recorded the
narrowing only in §9.1 and left the **spec text unchanged**, which means `sdd-verify` would later read spec C4
literally, find the label path unannotated, and flag a false non-compliance against a design decision that was
right.

**Resolution**: spec C4's text is amended — "active" → "applied to that quotation" — with a new scenario
requiring the label path to be *structurally* incapable of emitting the annotation, not merely expected not to.
The same amendment pins the thrown message as `"Skydropx returned no usable rates for this shipment."` and
forbids any hunk in `:1504-1510` (D10). §9.1 stands as the reasoning; §9.9 is the record that the spec now says
what the design does.

### 9.10 Proposal `§5` layer 1 — **diverged, recorded**

Proposal §5 layer 1 assigns the canonicalisation rule to a `lists` bucket exposing `normalizeCarrierList`. This
design ships `src/lib/carrier-allowlist.ts` with five named exports instead — `canonicalizeCarrierTokens`,
`parseCarrierCsv`, `findCarrierTokenViolations`, `sortCarrierTokens`, `activeAllowlist` — plus
`ALLOWED_CARRIERS_FIELD`. Not an oversight and not a rename: a single `normalizeCarrierList` cannot serve the
five callers, because they need **different** behaviour on the same input. The seed needs `undefined` when
nothing survives (D6); the schema needs the **violations**, not a repaired value (D8 — repairing at the upsert
boundary would hide `"DHL"` from the operator instead of naming it); the projection needs sort only; the read
path needs a **guard**, not a transform (D11). Collapsing them behind one name would force four of the five to
discard information the fifth relies on. Recorded because the proposal's naming will not appear anywhere in the
tree and a reviewer diffing artifacts should see why.

*(Non-authoritative sections of `proposal.md` — §4 D4/D5, §5 layer 7, §6 rows B/D, §7 R2 mitigation column,
§8 OQ-C6/OQ-C8, §11 criteria 3 and 4 — were not designed against, per the amendment.)*

---

## 10. Verification summary

| Slice | Runner | `STATIC` gates | `MANUAL QA` |
|---|---|---|---|
| A | `pnpm --filter @dtc/backend test:unit` — 8 spec files | no-vocabulary source search (§6.3 gate 5) | — |
| C | `pnpm --filter @dtc/backend test:unit` — `service.unit.spec.ts` + `form-model` / contract specs | storefront empty diff; label-body freeze; delta-log freeze; **zero-rate throw freeze** (§6.3 gates 1–4) | M1, M2, M3, M4 |

**`sdd-verify` must not claim automated coverage of M1–M4.** In particular M3: passing AUTO tests prove the
**request body** carries `requested_carriers`. They prove nothing about whether Skydropx restricts. That is
C1's measurement, in sandbox, at one destination, on one account.

---

## Revision history

### r2 — 2026-08-17 — post-adversarial-review revision

r1 was reviewed blind by an adversarial reviewer that read the source, then cross-checked by the orchestrator.
Two CRITICALs and five MAJORs were confirmed. All seven are closed here. **Three of the seven were root-caused
to the specs, not to the design, so three spec requirements were amended** — a design cannot be made correct by
implementing an incorrect requirement faithfully.

#### Disposition

| # | Finding | Severity | Resolution | Where |
|---|---|---|---|---|
| C-1 | §6.2 C4 asserted `error.message === "Skydropx could not quote this shipment."` against the **zero-usable-rates** branch. That literal is `:1499`, the **catch** branch, which is audience-split. `:1505-1508` throws `"Skydropx returned no usable rates for this shipment."` and is **not** audience-split | **CRITICAL** | Assertion corrected. **New `STATIC` gate 4** forbids any hunk intersecting `:1504-1510`. New decision **D10** records why the gate, not just the corrected string, is required | §2 D10, §6.2, §6.3 gate 4, spec C4 |
| C-2 | PR A merged the admin field + helper text asserting a checkout restriction, while PR A's behavioural diff is **empty**. In the A→C window the operator configures three carriers, sees them round-trip, and is restricted in nothing — no error, no log, no signal | **CRITICAL** | **D12**: file rows A7/A8 and spec requirement **A6** move to **PR C**. Promise and behaviour ship atomically; revert is symmetric. PRs re-costed with the arithmetic shown. A-i/A-ii split **withdrawn** | §4 D12, §4 tables, §5 F10, §6.1, §8 |
| M-1 | §7 designed against S4a only and **missed S5** (`checkout-shipping-quote-reliability/design.md:671`), which adds a cache read/write **around `fetchUsableRates_`** — the function C3 re-signatures | MAJOR | New **§7.2**. States explicitly that C3's third parameter and C4's log sit **inside** S5's future cache boundary, and therefore that **a cache hit bypasses the C4 diagnostic entirely**. Two relays to S5's owner | §7 (retitled), §7.2 |
| M-2 | Spec A6 required copy stating an unrecognised token *"will silently produce zero rates"* — the **opposite** of `MEASURED` C1 Q5 partial tolerance. Design row F3 already had it right | MAJOR — **spec root cause** | **Spec A6 amended**: per-token silent drop; zero rates only when *all* tokens are unknown. New scenario. §6.1 A6 RED test asserts the corrected copy **and** that it does not make the r1 claim. Spanish copy written | spec A6, §4.1, §6.1, §9.8 |
| M-3 | Contract test missed `seedFromEnv` → `buildPublicConfig` → `prepareProviderSettingRow`, the **only write path with no validation layer** | MAJOR | **§6.6**: third contract leg, `skydropxUpsertSchema.safeParse(parseCarrierCsv(csv))`, over the same shared table. **+14 lines budgeted**. F11 records the layering with D11 | §6.6, §4, §5 F11 |
| M-4 | D9's predicate ("non-empty array of non-empty strings") **admits `["DHL"]` and `[" dhl "]`** — the exact shapes C1 measured as 201 + `rates: []`. F1's "fail-open" was false for the only malformation that matters. Spec C1 forbade the fix | MAJOR — **spec root cause** | **Spec C1 amended** to permit a read-time fail-open guard. **D11**: `activeAllowlist` returns `undefined` unless the value is byte-identical to `canonicalizeCarrierTokens(value)`. Never repairs, never partially sends. F1 split into F1a/F1b | spec C1, §2 D11, §5 F1a/F1b, §9.7 |
| M-5 | `bodyOf` (`service.unit.spec.ts:568-570`) is `.find()`-based → returns the **first** POST. Spec C2 scenario 2 ("one run, both bodies") is **unimplementable** with it, and r1 budgeted zero lines | MAJOR | **§6.5**: indexed `bodiesOf` helper named and specified, **+8 lines budgeted**, plus a length assertion so a reordering fails loudly. Stated explicitly that C2 scenario 2 is unmet without it | §6.5, §6.2 C2, §4, spec conventions + C2 |
| — | D4's narrowing of spec C4 was right but the **spec text was never amended**, so `sdd-verify` would flag a false non-compliance | follow-on | **Spec C4 amended** — "active" → "applied to that quotation", plus a scenario requiring structural unreachability from the label path | spec C4, §9.9 |

#### Minors also applied in r2

| # | Finding | Resolution |
|---|---|---|
| m-1 | §0.1 cited `origin-contract.unit.spec.ts:1,3` and `api.ts:1`; actual `:23,24` and `:6`. r1's blanket "every `file:line` re-verified" was too strong | Anchors corrected; chain-of-custody note softened to say what was actually verified |
| m-2 | §4 C5 froze `:1479-1502`, which **overlaps** the `:1479-1482` declaration C3 edits — self-contradictory | → `:1484-1502` |
| m-3 | `provider-panel.tsx:195` computes `required = field.secret ? … : !field.optional`, so the new field would render a required `*` on a control whose semantic is "empty means all" | **D13** — `optional: true` on the `FieldDef`, asserted in the `form-model` spec |
| m-4 | Tail placement puts the allowlist below Client ID/Secret and a public field after two secret fields | **D14** — cost stated and accepted; a worse-ordered field is cheaper than a mis-merged one (§7.1 rule 1). Reorder is a zero-risk follow-up after S4a |
| m-5 | `validate-provider-payload.unit.spec.ts:152-161` pins `PROVIDER_PUBLIC_FIELDS.skydropx` with exact `.toEqual` | Named as an assertion to **UPDATE**, explicitly **not** to loosen into `toContain` — with the reason |
| m-6 | D6 rejected a domain rule in a generic seed helper while §4 A2 put one in the generic projection loop — opposite postures | D6's posture wins; projection loop gains a declarative `PROVIDER_PUBLIC_TRANSFORMS` map instead of an inline `if` |
| m-7 | "A-i/A-ii revert as a pair" | **N/A** — the split is withdrawn (D12). The surviving pair-revert constraint is **C6/C7**, stated in PR C's rollback boundary |
| m-8 | Divergence from proposal §5 layer 1 (`lists` bucket / `normalizeCarrierList`) unrecorded | **§9.10** — one name cannot serve five callers that need different behaviour on the same input |
| m-9 | Asymmetry of a bare `z.array(z.string()).optional()` against the inline-rule convention at `middlewares.ts:49-51` | Defended in §4: two schemas must never diverge (spec A2), and two copies of a rule is exactly how they diverge |
| m-10 | `m0-measurements.md` cited unqualified | Both citations qualified with `openspec/changes/checkout-shipping-quote-reliability/` |

#### Confirmed correct in r1 and deliberately unchanged

D5's refusal to delete the `Number.isFinite(quotedAmount)` gate at `:1022` (deleting it would print
`quoted=NaN … delta=NaN MXN` and break two of spec C5's own scenarios); the A5 / `buildPublicConfig` finding
and its generic D6 fix; the four S4a minimisation commitments and the "S4a.3 omits `api/middlewares.ts`"
heads-up; `fetchUsableRates_`'s audience arguments at `:853`/`:962` and its declaration at `:1479`. A second
relay was added to §7.1: `checkout-shipping-quote-reliability/tasks.md:101` cites `withOriginZip_` at
`:1435-1448` when it is at **`:1460-1473`**.

#### Line arithmetic

| | r1 | r2 |
|---|---|---|
| PR A | 587 — 98% of ceiling, **HIGH** risk, split line pre-agreed | **401** — 67%, **LOW**, ships whole |
| PR C | 248 — 41%, LOW | **452** — 75%, **LOW** |
| Combined | 835 | **853** (+18 = M-3's +14 and M-5's +8, less rounding) |

The re-slice **moves** 186 lines between PRs; it does not create them. Row-level arithmetic is shown in §4.

#### Spec requirements amended

`provider-settings` **A6** (helper-text copy) · `skydropx-fulfillment` **C1** (read-time fail-open guard) ·
`skydropx-fulfillment` **C4** (applied vs. configured allowlist, plus the frozen throw literal).

### r1 — 2026-08-17 — initial design (slices A + C)

First design for this change. Written after the merchant's A+C scope cut (Engram #307), against the two delta
specs as the highest authority.

**Five tree-read facts (§0) that no upstream artifact recorded**, three of which changed the design:

| Finding | Effect |
|---|---|
| `tsconfig.json` excludes `src/admin`; no production admin file has ever imported outside `src/admin` | **D2** — the canonicalisation rule is duplicated per bundle and pinned by a contract test, instead of shared from `src/lib`. Rewrites A3's "once". |
| The test-connection probe issues **no quotation** (`/oauth/token` only) | Closes an unnamed risk: there are exactly **two** quotation bodies, not three. Also makes `allowedCarriers` inert on the probe overlay. |
| `buildPublicProviderConfig` returns only `openpay`/`mercadopago` | **A1 scenario 3 costs zero production lines** — regression pin only. |
| `credentialFingerprint` sorts keys but **not array values** | Confirms R4 as correctness by reading the code, not by assumption. |
| `buildPublicConfig` writes any coerced value for a non-empty raw string | **D6** — A5's "no key at all" is unsatisfiable without a generic two-line fix. |

**Two disagreements recorded rather than absorbed** (§9.1, §9.2). The sharper one is §9.2: the launch brief
asked for the `Number.isFinite(quotedAmount)` gate at `service.ts:1022` to be **removed**, which would violate
two of spec C5's own scenarios. The spec asks only that the **new** entry not *inherit* the gate. Design keeps
`:1019-1029` byte-identical and appends an ungated sibling (D5).

**Prior art applied.** `checkout-shipping-quote-reliability` r2's central lesson was CRITICAL-1: *one constant
carried two physical roles and r1 conflated them.* The analogue here is `fetchUsableRates_`, which carries two
audiences on two paths that this change treats differently. D4 splits the input rather than the function —
the annotation keys on the **applied** allowlist, not the configured one, so the label path structurally cannot
emit a false restriction claim. That was the single most likely CRITICAL a naive implementation would ship.

**Estimates**: PR A ≈ 587 (540–640, budget risk **HIGH**, split line pre-agreed in §4); PR C ≈ 248 (230–300,
budget risk **LOW**). Delivery: 2 PRs, stacked-to-main, A then C.

**No adversarial review had run on this document at the time r1 was written.** *(Superseded: one has now run.
It returned two CRITICALs and five MAJORs, all closed in r2 above. r1's own closing caveat was correct to
flag the gap, and the review found exactly the class of defect the caveat anticipated.)*
