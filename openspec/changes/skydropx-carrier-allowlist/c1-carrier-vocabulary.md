# C1 Measurement Gate — `requested_carriers` vocabulary and behaviour

**Date**: 2026-08-12
**Change**: `skydropx-carrier-allowlist` · closes **OQ-C1** (`explore.md:229–249`, `:810`)
**Environment**: Skydropx **SANDBOX** — `sb-pro.skydropx.com`, Postgres + Redis in Docker.
**Repo state**: **untouched**. No file under `apps/` was edited. `git diff --stat` empty; `git status --porcelain`
shows only `?? openspec/changes/skydropx-carrier-allowlist/`. Tree `main` @ `b84602a`.
All harness code lives outside the repo, under the system temp directory.

---

## Verdict table

| # | Question | Verdict | Evidence class |
|---|----------|---------|----------------|
| Q1 | Vocabulary — what tokens are accepted? | **19 tokens** enumerable from `GET /shipments/carrier_services`; **16** are accepted by *this account's* quotations. Full lists below. | **MEASURED** |
| Q2 | Is the token the same string as `SkydropxRate.provider_name`? | **YES — identical namespace.** `requested_carriers:["dhl"]` → every returned row has `provider_name:"dhl"`. | **MEASURED** |
| Q3 | Case sensitivity | **STRICTLY CASE-SENSITIVE, lowercase only.** `"DHL"`, `"Dhl"`, `"FEDEX"`, `"Fedex"` are all rejected. Whitespace is **not** trimmed either (`" dhl "` rejected). | **MEASURED** |
| Q4 | Unknown-token behaviour (**R2**) | **SILENT ZERO, HTTP 201.** Not a 4xx, not ignored. `is_completed:true`, `rates:[]`, in ~0.4–0.55s. **The dangerous outcome is CONFIRMED, not ruled out.** A machine-readable `quotation_scope.not_found_carriers` names the offending tokens. | **MEASURED** |
| Q5 | Partial match (valid + bogus) | **PARTIAL TOLERANCE.** The request does NOT fail. Unknown tokens are dropped, valid ones quote normally. Silent-zero occurs **only when ALL tokens are unknown**. | **MEASURED** |
| Q6 | Discovery endpoint | **YES — `GET /api/v1/shipments/carrier_services` exists**, HTTP 200, ~180ms/page, 3 pages, 52 service rows, 19 distinct `carrier_name`. **But it is a global catalogue, NOT account-scoped** — 3 of its 19 carriers are rejected by this account's quotations. | **MEASURED** |

**Bonus findings (not asked, but decision-changing):** `requested_carriers: []` behaves **exactly like omitted**
(Q5b below), and restriction is a **pure filter** — the unrestricted result is a strict superset (Q2b below).

---

## Methodology

- **Standalone Node harness**, not `medusa exec` (which hangs with `KnexTimeoutError` in this environment,
  confirmed by the prior M0 session — `m0-measurements.md:21`).
- Credentials read from `provider_setting.encrypted_secrets` via `docker exec mandi-postgres psql` and
  decrypted with AES-256-GCM, AAD `skydropx:v1`, envelope `pset.v1.<iv>.<tag>.<ct>` (base64url) —
  **mirroring `apps/backend/src/modules/provider-settings/crypto.ts:141–188` exactly**, not reimplementing it.
  KEK = `PROVIDER_SETTINGS_ENCRYPTION_KEY` from `apps/backend/.env`.
- **Sandbox gate executed in code before any request left the process.** The harness reads
  `provider_setting.mode` and the resolved `baseUrl` host and **exits non-zero** unless
  `mode === "sandbox"` AND the host starts with `sb-`. It printed
  `SANDBOX GATE PASSED (mode=sandbox, host=sb-pro.skydropx.com)` on every run.
- **Cache control.** Skydropx caches quotations server-side. Every probe used a **unique parcel length**
  (20…32 cm) so no two payloads collide, and one probe (**P9**) deliberately **repeated P2's exact payload**
  to measure the warm path. Cold vs warm is labelled per row in the results table.
- Poll interval **1000ms** — identical to production `QUOTE_POLL_INTERVAL_MS` (`client.ts:63`), so poll-round
  counts map 1:1 onto the real client. **3000ms gap between probes**; sustained rate well under the 2 req/s cap.
  Zero 429s across the whole session.
- **`area_level3` (colonia) present in BOTH addresses** on every probe — PRO returns 422 without it.
- Request budget actually spent: **15 quotation POSTs + 20 poll GETs + 14 discovery GETs + 3 catalogue pages
  + 7 token fetches = 59 HTTP requests.**

### The fixed payload

Origin is the real stock-location address `laddr_01KVBXQ47PRFFTWYFCZMVHJ26W`; destination is a
serviceable CDMX address. Parcel matches production shape (`{width:20, height:15, weight:1}`),
`length` varied per probe purely to defeat the server-side cache.

```json
{ "quotation": {
    "address_from": { "country_code":"MX", "postal_code":"57100",
                      "area_level1":"México", "area_level2":"Ciudad Nezahualcoyotl",
                      "area_level3":"Valle de Aragón" },
    "address_to":   { "country_code":"MX", "postal_code":"06700",
                      "area_level1":"Ciudad de México", "area_level2":"Ciudad de México",
                      "area_level3":"Roma Norte" },
    "parcels": [ { "length": <20..32>, "width":20, "height":15, "weight":1 } ],
    "requested_carriers": <the variable under test, omitted for baselines>
} }
```

---

## The single most important discovery: `quotation_scope`

**Every quotation response carries a `quotation_scope` object that the repo does not model.**
`grep -rn "quotation_scope\|not_found_carriers\|found_carriers\|carriers_scoped_to" apps/backend/src/`
returns **nothing** — `SkydropxQuotation` (`types.ts:121–125`) declares only `id`, `is_completed`, `rates`.

Two distinct observed shapes:

```jsonc
// requested_carriers OMITTED, or []
{ "carriers_scoped_to": "ALL_AVAILABLE" }

// requested_carriers supplied (ANY value, valid or not)
{ "carriers_scoped_to": "PARTIALLY_SELECTED_CARRIERS" | "ALL_AVAILABLE",
  "found_carriers":     ["dhl"],
  "not_found_carriers": ["mandi_not_a_carrier"] }
```

The official PRO api-docs corroborate the field semantics verbatim:
*"Paqueterias cotizadas (todas las paqueterias `ALL_AVAILABLE`)(paqueterias seleccionadas
`PARTIALLY_SELECTED_CARRIERS`)"*, *"Paqueterias encontradas."* (`found_carriers`),
*"Paqueterias no encontradas."* (`not_found_carriers`).

**`carriers_scoped_to` is NOT a safe signal and must not be used as one.** In the all-bogus case it reports
`"ALL_AVAILABLE"` while returning **zero** rates — see P5/P11/P12/P13/P15 below. The only trustworthy
detector is `not_found_carriers`.

---

## Results

### Q1 — Vocabulary (P1, cold, unrestricted)

`POST /quotations` with `requested_carriers` **omitted**, L=20. **HTTP 201, 9615ms, 5 poll rounds,
38 rate rows, 8 usable** — dimensionally identical to the M0 profile (`m0-measurements.md:54`: 38 rows,
5–8 usable). `quotation_scope: {"carriers_scoped_to":"ALL_AVAILABLE"}`.

**16 distinct `provider_name` values observed:**

```
afimex, ampm, coordi_mx, coordinadora, dhl, estafeta, fedex, imile,
jtexpress, ninetynineminutes, paquetexpress, punto_post, sendex,
tresguerras, ups, yaslan
```

All lowercase; `snake_case` where multiword (`coordi_mx`, `punto_post`); one is a spelled-out number
(`ninetynineminutes`). **No token is guessable from a brand name** — "99 minutos" is `ninetynineminutes`,
and both `coordinadora` and `coordi_mx` exist as *separate* carriers. This alone kills free-text entry.

Full rate rows from P1 (`provider_name | service_code | success | status | total`):

```
ampm              | standard_ll         | true  | price_found_internal   | 35.47
dhl               | ground_select       | false | not_applicable         | null
dhl               | standard_ltl        | false | not_applicable         | null
jtexpress         | standard            | false | no_coverage            | null
afimex            | standard            | false | no_coverage            | null
ups               | express_saver       | false | price_found_internal   | 232.98
ampm              | plataformas         | false | no_coverage            | null
sendex            | reg                 | false | no_coverage            | null
sendex            | sin_recoleccion     | false | no_coverage            | null
tresguerras       | ltl                 | false | not_applicable         | null
imile             | express_ja          | false | not_applicable         | null
paquetexpress     | sin_recoleccion     | true  | price_found_external   | 163.83
paquetexpress     | express_second_day  | false | no_coverage            | null
paquetexpress     | ltl                 | false | not_applicable         | null
paquetexpress     | express_next_day    | false | no_coverage            | null
dhl               | express_ltl         | false | not_applicable         | null
tresguerras       | standard            | false | not_applicable         | null
yaslan            | standard            | false | no_coverage            | null
punto_post        | standard            | false | no_coverage            | null
fedex             | ltl_1_day           | false | not_applicable         | null
fedex             | ltl_2_day           | false | not_applicable         | null
imile             | express             | true  | price_found_internal   | 117.74
ninetynineminutes | nextday             | false | price_found_internal   | 89.32
fedex             | fedex_express_saver | false | no_coverage            | null
fedex             | standard_overnight  | false | no_coverage            | null
estafeta          | ltl                 | false | not_applicable         | null
coordinadora      | reg                 | false | no_coverage            | null
coordi_mx         | reg                 | false | no_coverage            | null
coordi_mx         | sin_recoleccion     | false | no_coverage            | null
estafeta          | estafeta_standard   | true  | price_found_external   | 157.32
estafeta          | estafeta_next_day   | true  | price_found_external   | 182.70
ups               | standard            | false | no_coverage            | null
paquetexpress     | nacional            | true  | price_found_internal   | 173.56
dhl               | express             | true  | price_found_internal   | 340.41
dhl               | standard            | true  | price_found_internal   | 292.71
yaslan            | next_day            | false | no_coverage            | null
yaslan            | no_restriction      | false | no_coverage            | null
yaslan            | economic            | false | no_coverage            | null
```

Note `ups|express_saver` and `ninetynineminutes|nextday`: `status: price_found_internal` with a **finite
total** but `success: false`. `isUsableRate` (`service.ts:662–665`) correctly rejects them on `success`.

### Q2 — Namespace identity (P2)

`requested_carriers: ["dhl"]` — a token **echoed verbatim** from P1's `provider_name` set. L=21, cold.

```
HTTP 201 · 1960ms · 1 poll round · 5 rows · 2 usable
quotation_scope: {"found_carriers":["dhl"],"carriers_scoped_to":"PARTIALLY_SELECTED_CARRIERS","not_found_carriers":[]}

dhl | express      | true  | price_found_internal | 340.41 | days=1
dhl | standard     | true  | price_found_internal | 292.71 | days=1
dhl | standard_ltl | false | not_applicable       | null
dhl | express_ltl  | false | not_applicable       | null
dhl | ground_select| false | not_applicable       | null
```

**Side by side, the same string in both directions:**

| Sent as `requested_carriers[0]` | Echoed in `quotation_scope.found_carriers[0]` | Returned as `rates[].provider_name` |
|---|---|---|
| `"dhl"` | `"dhl"` | `"dhl"` (all 5 rows) |
| `"fedex"` (P7) | `"fedex"` | `"fedex"` (all 4 rows) |
| `"estafeta"` (P14) | `"estafeta"` | `"estafeta"` |

**VERIFIED: one namespace.** The inference flagged as UNPROVEN at `explore.md:206–228` is now proven.

### Q2b — Restriction is a PURE FILTER (P7 vs P8 — the control that mattered)

An early reading of P1 (L=20) vs P7 (L=26) suggested restriction *improved* fedex's results, which would
have meant the unrestricted set is **not** a superset. **A control run refutes that.** P8 repeats P7's
**exact parcel** (L=26) with no restriction:

| | P8 — unrestricted, L=26 | P7 — `["fedex"]`, L=26 |
|---|---|---|
| `fedex \| ltl_1_day` | false / not_applicable / null | false / not_applicable / null |
| `fedex \| ltl_2_day` | false / not_applicable / null | false / not_applicable / null |
| `fedex \| fedex_express_saver` | **true / price_found_internal / 508.21 / 5d** | **true / price_found_internal / 508.21 / 5d** |
| `fedex \| standard_overnight` | **true / price_found_internal / 109.98 / 2d** | **true / price_found_internal / 109.98 / 2d** |

**Byte-identical.** The apparent difference was caused entirely by the parcel dimension change
(L=20 → L=26 flipped fedex from `no_coverage` to priced), not by restriction. Recorded explicitly
because it is exactly the kind of false positive an uncontrolled probe would have shipped as a finding.

**Consequence:** restriction never adds rates and never changes a price. A restricted quote's rate set is
`unrestricted ∩ allowed`. `selectCheapestRate` (`service.ts:672–683`) therefore needs no change, and the
allowlist can only ever make the cheapest price **equal or worse** — never better.

### Q3 — Case sensitivity and whitespace

| Probe | `requested_carriers` | HTTP | ms | polls | rows | `quotation_scope` |
|---|---|---|---|---|---|---|
| P2 | `["dhl"]` | 201 | 1960 | 1 | **5** | found `["dhl"]` |
| P3 | `["DHL"]` | 201 | 550 | 0 | **0** | **not_found `["DHL"]`** |
| P4 | `["Dhl"]` | 201 | 463 | 0 | **0** | **not_found `["Dhl"]`** |
| P11 | `["FEDEX"]` | 201 | 506 | 0 | **0** | **not_found `["FEDEX"]`** |
| P12 | `["Fedex"]` | 201 | 494 | 0 | **0** | **not_found `["Fedex"]`** |
| P13 | `[" dhl "]` | 201 | 420 | 0 | **0** | **not_found `[" dhl "]`** |

**VERIFIED: matching is exact-string.** No case folding, no trimming. `"Fedex"` does **not** behave like
`"fedex"` — it behaves like a completely unknown carrier. P13 additionally proves the server does **not**
trim, which upgrades the "canonical normalization" constraint at `explore.md:350–354` from a
cache-hygiene nicety to a **correctness requirement**: an untrimmed `" dhl "` from a CSV paste is a
silent checkout outage.

### Q4 — Unknown-token behaviour (**the R2 question**)

**P5**: `requested_carriers: ["mandi_not_a_carrier"]`, L=24, sole token, deliberately bogus.

```
HTTP 201 · 409ms · 0 poll rounds · is_completed: true · rates: []
quotation_scope: {"found_carriers":[],"carriers_scoped_to":"ALL_AVAILABLE","not_found_carriers":["mandi_not_a_carrier"]}
```

**VERDICT: SILENT ZERO WITH HTTP 201. CONFIRMED, not ruled out.**

- It is **not** a 4xx. There is no validation error.
- It is **not** silently ignored — the API does **not** fall back to quoting everything, despite
  `carriers_scoped_to` claiming `"ALL_AVAILABLE"`.
- It is `is_completed: true` with an **empty `rates` array**, returned in **~0.4s** — faster than a
  successful restricted quote, and ~24× faster than a cold unrestricted one.

Reproduced 5 independent times with 5 different bad tokens (P5, P11, P12, P13, P15): 409, 506, 494, 420,
479 ms — all HTTP 201, all zero rows.

**Traced through the existing code, this is the R1 revenue stopper, reached from a typo:**

1. `quoteAndPoll_` returns `[]` (`client.ts:453`) — no error, the budget is not exhausted, nothing logs.
2. `fetchUsableRates_` filters `[]` → `usable.length === 0` → **throws `UNEXPECTED_STATE`**
   (`service.ts:1504–1510`).
3. Storefront `calculatePriceForShippingOption` catches and returns `null`
   (`apps/storefront/src/lib/data/fulfillment.ts:205,229`).
4. `classifyQuoteResult` → `"unpriceable"` unless a presentable **flat** option exists
   (`shipping-quote.ts:373–377`).
5. With exactly one flat option in the live catalogue (`m0-measurements.md:146`), the sale survives with a
   "carrier rates unavailable" annotation. **Remove that flat option and checkout is dead.**

The failure is fast and completely silent — the fast path makes it *less* likely to be noticed, not more.

### Q5 — Partial match

**P6**: `requested_carriers: ["dhl","mandi_not_a_carrier"]`, L=25, cold.

```
HTTP 201 · 1804ms · 1 poll round · 5 rows · 2 usable · all provider_name = "dhl"
quotation_scope: {"found_carriers":["dhl"],"carriers_scoped_to":"PARTIALLY_SELECTED_CARRIERS","not_found_carriers":["mandi_not_a_carrier"]}
```

**P14** (realistic allowlist + one plausible typo): `["fedex","dhl","estafeta","ninetynine"]`, L=31, cold.

```
HTTP 201 · 6470ms · 4 poll rounds · 12 rows · 6 usable
quotation_scope: {"found_carriers":["fedex","dhl","estafeta"],"carriers_scoped_to":"PARTIALLY_SELECTED_CARRIERS","not_found_carriers":["ninetynine"]}
```

**VERDICT: the whole request does NOT fail.** Unknown tokens are dropped; valid ones quote normally and
`not_found_carriers` reports every rejected token, not just the first.

**This is the good news and the bad news in one fact.** It means a single typo inside a multi-carrier
allowlist degrades silently and *invisibly* — the merchant who types `["fedex","dhl","ninetynine"]` gets a
working checkout that quietly excludes 99 Minutos forever. Silent zero only strikes when **every** token
is bad, which is the single-carrier allowlist case — the very configuration a merchant is most likely to
choose.

### Q5b — Empty array (bonus; closes an "unverified" in `explore.md:457–459`)

**P10**: `requested_carriers: []`, L=30, cold.

```
HTTP 201 · 9234ms · 4 poll rounds · 38 rows · 10 usable
quotation_scope: {"carriers_scoped_to":"ALL_AVAILABLE"}    ← no found/not_found keys at all
distinct provider_name: identical 16-carrier set as the unrestricted control
```

Compared against **P8** (unrestricted, same-ish cold profile, 38 rows / 10 usable): **the distinct
`provider_name` sets are equal and the usable rate sets are equal.**

**`[]` is treated exactly like an omitted field.** This does **not** overturn the `explore.md:441–442`
decision to **omit** the key — omitting remains correct and is still the only shape that guarantees a
byte-identical body for pre-existing rows. But it does remove the "sending `[]` is untested and dangerous"
argument (`explore.md:457–459`): if `[]` ever leaks through a future refactor, it is now **measured** to be
harmless rather than a checkout-wide outage. That converts a latent unknown into a known-safe fallback.

### Q6 — Discovery endpoint

`explore.md:190` states *"No carrier-enumeration endpoint exists in that reference."* That is true of
`pro-api-reference.md`, but **false of the API.** The reference is incomplete.

Guessed paths, all rejected: `/carriers`, `/couriers`, `/providers`, `/carrier_accounts`,
`/carrier_coverages`, `/quotations/carriers`, `/catalogs/carriers`, `/shipments/carriers`,
`/carrier_services`, `/account/carriers`, `/carriers/available` → **HTTP 404** (`{"error":"Not Found"}`).

The real path was found by reading the published PRO api-docs index (docs section *"Envíos → Obtiene
todos los servicios"*), then probed:

```
GET /api/v1/shipments/carrier_services?page=1&per_page=20   → HTTP 200 (178ms)
GET /api/v1/shipments/carrier_services?page=2&per_page=20   → HTTP 200 (153ms)
GET /api/v1/shipments/carrier_services?page=3&per_page=20   → HTTP 200 (205ms)
meta: { total_count: 52, total_pages: 3, per_page: 20 }
```

Row shape:

```json
{ "carrier_name": "afimex", "service_name": "Standard", "service_code": "standard",
  "min_delivery_packages": 1, "is_national": true,
  "volumetric_weight_formula": "(height * width * length) / 5000.00",
  "has_pickup": true, "multi_packages_enabled": true, "is_ltl": false,
  "package_type": "package", "has_reschedule_pick": true }
```

**19 distinct `carrier_name` across 52 service rows:**

```
afimex, ampm, carssa, coordi_mx, coordinadora, dhl, estafeta, fedex, imile,
jtexpress, ninetynineminutes, paquetexpress, punto_post, quiken, redpack,
sendex, tresguerras, ups, yaslan
```

Bearer-authenticated, addressless, no parcel, **~0.5s for the whole catalogue.** An admin UI can populate
a real multi-select from this. **Q6 = VERIFIED YES.**

#### The catch — and it is a serious one (P15)

The catalogue's 19 minus the quotation's 16 is exactly `{carssa, quiken, redpack}`. **P15** requests
precisely those three:

```
requested_carriers: ["carssa","quiken","redpack"] · L=32
HTTP 201 · 479ms · 0 polls · rates: []
quotation_scope: {"found_carriers":[],"carriers_scoped_to":"ALL_AVAILABLE","not_found_carriers":["carssa","quiken","redpack"]}
```

**`/shipments/carrier_services` is a GLOBAL catalogue, not an account-scoped one.** Three of its nineteen
carriers are `not_found` for this account and produce the exact same silent-zero as a typo.

Two set definitions, and design must not conflate them:

| Set | Size | Source | Meaning |
|---|---|---|---|
| **Catalogue** | 19 | `GET /shipments/carrier_services` | Every carrier Skydropx supports, globally |
| **Account-enabled** | 16 | distinct `provider_name` from an unrestricted quotation | Carriers this account can actually quote |

A multi-select populated from the catalogue alone **still lets the merchant pick a dead carrier.** It
solves the typo/casing class of R2 completely and the zero-rates class not at all.

Also worth recording as a caution against over-trusting the endpoint: its `service_code` lists are
internally inconsistent with what quotations return. For `fedex` the catalogue reports
`[fedex_express_saver, ltl_2_day, ltl_2_day, fedex_express_saver, international_priority,
international_economy]` — a duplicated pair — while the quotation actually returns `standard_overnight`
and `ltl_1_day`, which the catalogue never mentions. **At the `carrier_name` level (all we need) it is a
correct superset; at the `service_code` level it is not reliable.**

#### `not_found` ≠ `no_coverage` — a clean, verified distinction

| Condition | Rows returned | Signal |
|---|---|---|
| Token not resolvable for this account | **zero rows** | `quotation_scope.not_found_carriers` |
| Carrier resolvable, no service to that address | **rows present**, `success:false`, `status:"no_coverage"` | `rates[].status` |

fedex in P1 produced four `no_coverage`/`not_applicable` **rows**; `redpack` in P15 produced **none**.
That asymmetry is what makes `not_found_carriers` a trustworthy validator: it fires on bad configuration
and stays silent on ordinary routing gaps.

---

## Cold vs warm — full timing table

| Probe | `requested_carriers` | L | Cold/Warm | HTTP | Total ms | Polls | Rows | Usable |
|---|---|---|---|---|---|---|---|---|
| P1 | *(omitted)* | 20 | **cold** | 201 | 9615 | 5 | 38 | 8 |
| P2 | `["dhl"]` | 21 | **cold** | 201 | 1960 | 1 | 5 | 2 |
| P3 | `["DHL"]` | 22 | cold | 201 | 550 | 0 | 0 | 0 |
| P4 | `["Dhl"]` | 23 | cold | 201 | 463 | 0 | 0 | 0 |
| P5 | `["mandi_not_a_carrier"]` | 24 | cold | 201 | 409 | 0 | 0 | 0 |
| P6 | `["dhl","mandi_not_a_carrier"]` | 25 | **cold** | 201 | 1804 | 1 | 5 | 2 |
| P7 | `["fedex"]` | 26 | **cold** | 201 | 1959 | 1 | 4 | 2 |
| P8 | *(omitted)* — control for P7 | 26 | **cold** | 201 | 9265 | 4 | 38 | 10 |
| P9 | `["dhl"]` — **exact repeat of P2** | 21 | **WARM** | 201 | **493** | **0** | 5 | 2 |
| P10 | `[]` | 30 | **cold** | 201 | 9234 | 4 | 38 | 10 |
| P11 | `["FEDEX"]` | 27 | cold | 201 | 506 | 0 | 0 | 0 |
| P12 | `["Fedex"]` | 28 | cold | 201 | 494 | 0 | 0 | 0 |
| P13 | `[" dhl "]` | 29 | cold | 201 | 420 | 0 | 0 | 0 |
| P14 | `["fedex","dhl","estafeta","ninetynine"]` | 31 | **cold** | 201 | 6470 | 4 | 12 | 6 |
| P15 | `["carssa","quiken","redpack"]` | 32 | cold | 201 | 479 | 0 | 0 | 0 |

**P9 is the warm-cache control**: byte-identical payload to P2, **493ms with 0 poll rounds** vs P2's
1960ms with 1 round. Warm hits complete on the POST itself, exactly as `m0-measurements.md:22` describes.

### A latency observation — offered as a SIGNAL, explicitly NOT a measurement gate

`explore.md:557–563` records that restricted-quotation latency is **completely unmeasured** and warns
against claiming a benefit. These numbers are the first data against that gap, and they point the same way:

| Carriers requested | Cold total | Poll rounds |
|---|---|---|
| all (16) — P1 / P8 / P10 | 9615 / 9265 / 9234 ms | 5 / 4 / 4 |
| 3 valid — P14 | 6470 ms | 4 |
| 1 valid — P2 / P6 / P7 | 1960 / 1804 / 1959 ms | 1 |

All three cohorts are cold (unique payloads; the warm path is demonstrably ~490ms with 0 rounds, so these
are not cache hits). A single-carrier restriction completes ~5× faster than unrestricted.

**This does NOT license a latency claim in the proposal, and `explore.md:570–574` should stand.** n=3 per
cohort, one destination, one account, one session, sandbox. It is a strong hint that PRO fans out only to
the requested carriers rather than filtering post-hoc — but a real latency claim needs the M0(a)-shaped
harness (40 destinations, both cohorts) that `explore.md:571` specifies. **Recorded as a signal to
motivate that gate, not as its result.** Nothing in this artifact justifies touching a budget constant.

---

## What design must carry forward

1. **The admin field cannot be free text.** Q3 + Q4 together mean a single wrong character produces a
   silent, fast, HTTP-201 checkout outage with no server-side error. `ninetynineminutes` and the
   `coordinadora`/`coordi_mx` pair make correct free-text entry unrealistic even for a careful operator.
   **This settles OQ-C5 in favour of Option B** (`explore.md:751–753`) — the widget must be bounded, and
   Q6 proves a bounded option set is obtainable. The blocker named at `explore.md:496` is removed.
2. **Populate the multi-select from `GET /shipments/carrier_services`** (19 options, ~0.5s, addressless,
   3 paginated GETs at `per_page=20`). It eliminates typos and casing entirely.
3. **But the catalogue is not sufficient on its own** (P15). Design must additionally decide how to handle
   catalogue-valid / account-disabled carriers. The cheapest correct mechanism is already proven: issue one
   probe quotation at save time and reject or warn on any token in `quotation_scope.not_found_carriers`.
   Cost is measured at **~0.4–0.5s when every token is bad**, ~2s with one valid token — well inside a
   configuration-time interaction, and it fits the existing test-connection probe pattern at
   `probes/skydropx.ts:59–68`.
4. **`quotation_scope` should be modelled on `SkydropxQuotation`** (`types.ts:121–125`). It is free
   diagnostic data already on every response, and it is the only thing that can distinguish
   "misconfigured allowlist" from "genuinely unserviceable destination" — which is precisely what
   **OQ-C3** (`explore.md:812`) is asking the admin message to say. Never branch on `carriers_scoped_to`;
   branch on `not_found_carriers`.
5. **Normalization is a correctness requirement, not cache hygiene.** P13 proves the server does not trim.
   Trim + lowercase must happen before the value reaches the wire. Sort + de-duplicate remain required for
   the `credentialFingerprint` reason at `explore.md:350–354`.
6. **`[]` is now known-safe** (Q5b) — still omit the key, but the fallback is no longer an unknown.
7. **OQ-C2 gets harder, not easier.** R1 is no longer only "merchant restricts too narrowly"; it is now
   also "merchant picks a carrier that is in the dropdown but not on their account". Posture (2) —
   warn at configuration time — is now the *minimum* defensible option, and it now has a concrete,
   measured signal to warn from.

## What was NOT measured

Stated explicitly so design does not treat any of it as observed:

1. **One destination only.** The 16-carrier account-enabled set was observed at a single CDMX address.
   Whether that set is stable across destinations is **not proven here** — `m0-measurements.md:54` reports
   38 rate rows at all 40 of its destinations, which is consistent with a stable carrier set, but this
   session did not test it.
2. **SANDBOX only** (`sb-pro.skydropx.com`). The production account (`api-pro.skydropx.com`) may have a
   different set of enabled carriers. **The 16-token list in this artifact must not be hard-coded** — it is
   evidence about behaviour, not a constant to ship.
3. **No label/shipment call was made.** Whether `POST /shipments` accepts the same carrier namespace is
   untested. This change does not need it (it only touches quotation bodies), but do not assume it.
4. **Latency under restriction** — see the caveat above. Signal only, n=3 per cohort.
5. **Rate-limit behaviour under a restricted burst** was not probed; zero 429s were seen at ~1 req/s.

---

## Security compliance

No secret material appears in this artifact, in any log, or in Engram. The KEK was never printed
(only that it decoded to 32 bytes, and the raw env value's length). Decrypted `clientId` / `clientSecret`
were held in memory only; **only their lengths were ever printed (43 chars each)**. Bearer tokens were
never printed beyond **length 488 and a 4-character prefix**. Nothing was written to any file inside the
repository.

## Repo hygiene

**No repository file was modified at any point** — unlike M0, this gate required no temporary
instrumentation, because the harness talks to Skydropx directly.

```
$ git diff --stat
(empty)
$ git status --porcelain
?? openspec/changes/skydropx-carrier-allowlist/
$ git rev-parse --short HEAD
b84602a
```

Harness (`probe.mjs`, `catalogue.mjs`) and raw JSON results live under the system temp directory at
`…/T/opencode/c1-carrier-probe/`, outside the repository.
