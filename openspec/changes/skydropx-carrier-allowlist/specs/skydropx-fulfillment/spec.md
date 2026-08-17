# Skydropx Fulfillment — Delta

Change: `skydropx-carrier-allowlist` · Slice **C** · Scope: `apps/backend` only.
Inputs: [`proposal.md`](../../proposal.md) (§2 as amended by the A+C cut, §4 decisions D1–D3, D7),
[`c1-carrier-vocabulary.md`](../../c1-carrier-vocabulary.md) (measurement gate),
[`specs/provider-settings/spec.md`](../provider-settings/spec.md) (Slice A — storage and validation).
Tree: `main` @ `b84602a` — every `file:line` below re-verified against the working tree in this session.

## Baseline

`openspec/specs/` does not exist in this repo. The de-facto current spec for this domain is
`openspec/changes/checkout-shipping-quote-reliability/specs/skydropx-fulfillment/spec.md`, which itself
deltas `openspec/changes/skydropx-pro-oauth-migration/specs/skydropx-fulfillment/spec.md`.

Every requirement below is `ADDED`. Nothing in the baseline constrains the quotation body to exactly three
keys, so adding one optional key makes no existing requirement false and no `MODIFIED` block is written.

## Conventions

| Class | Meaning |
|---|---|
| `AUTO` | Verifiable by `pnpm --filter @dtc/backend test:unit`. The wire-body idiom already exists — `bodyOf` helper at `modules/skydropx-fulfillment/__tests__/service.unit.spec.ts:568` (used at `:978`, `:1052`, `:1190`) — and extends to `bodyOf("/quotations").quotation.requested_carriers` **for any test issuing one quotation**. `bodyOf` is `.find()`-based and returns the **first** matching POST, so it cannot distinguish the checkout body from the label body in a run that issues both; the "same run" scenario below requires an **indexed** sibling helper (`bodiesOf`). See design §6.5. |
| `STATIC` | Verifiable by inspection / source search against the working tree. |
| `MANUAL QA` | Requires a human against a running system. No node runner can collect it. |
| `MEASURED` | Observed in C1 against Skydropx sandbox. |
| `INFERRED` | Reasoning from measured rows + current code. |

**Allowlist** = the canonical `string[]` resolved from `public_config.allowedCarriers`, defined in the
`provider-settings` delta. **Active** = present on the resolved config and non-empty.

## Guards this delta MUST NOT touch

| Guard | Location | Why |
|---|---|---|
| Storefront-facing error wording | `service.ts:1492-1500` | Documented reason: `calculatePrice` is reached from the PUBLIC `POST /store/shipping-options/:id/calculate`, and Medusa passes `UNEXPECTED_STATE` messages through verbatim |
| Label quotation body | `service.ts:953-959` | Settled decision D2 — the label path stays unrestricted |
| Cheapest-rate selection | `selectCheapestRate` `service.ts:672-683` | `MEASURED` C1 Q2b: restriction is a pure filter |
| Usable-rate filter | `isUsableRate` `service.ts:662-665` | Unrelated to restriction |
| Any budget constant | `service.ts:275`, `:288` | C1's latency signal is n=3/cohort, one destination — a signal, not a gate |

---

## ADDED Requirements

### Requirement: The Checkout Quotation Carries the Allowlist

When an allowlist is active, `calculatePrice` MUST include `requested_carriers` in the checkout quotation
body (`service.ts:841-854`, body literal `:845-849`), set to exactly the resolved canonical list. The value
sent MUST be the stored list verbatim: this layer MUST NOT re-normalise, re-order, filter, extend, or
otherwise transform it. Canonicalisation happened once, upstream, at the write path.

**AMENDED in r2 — "never transform" stands; "always send" does not.** The prohibition above is retained
unchanged: the quote path MUST NEVER silently *rewrite* merchant intent, because a rewritten list quotes
carriers the merchant did not ask for. But as originally written this requirement also forced the layer to
**send a list it can prove is broken**, and that is a silent outage.

The upsert schema is not the only writer. A hand-written row, a seed bug, or a row orphaned by a revert can
place a non-canonical value in `public_config.allowedCarriers`. `MEASURED` (C1 Q3/P13): `["DHL"]` and
`[" dhl "]` are accepted by Skydropx with HTTP **201**, `is_completed: true`, and `rates: []` — no error, no
retry signal, in ~0.4–0.55s. Sending such a list is indistinguishable at the wire from an unserviceable
destination, and it disables the merchant's checkout.

This layer MUST therefore apply a **read-time fail-open guard** before sending: `requested_carriers` MUST be
omitted entirely — degrading to today's unrestricted behaviour — unless the resolved value is a non-empty
array in which **every** token is identical to its own trimmed, lowercase form and the list contains no
duplicates. Equivalently: the value MUST be byte-identical to `canonicalizeCarrierTokens(value)` (the
canonicaliser defined by the `provider-settings` delta's canonical-ordering requirement).

The guard MUST NOT repair, reorder, or partially send a non-canonical value. **Send it verbatim or do not send
it at all** — those are the only two permitted outcomes. Refusing to send is a degradation to the pre-change
behaviour every merchant had before this feature existed; sending a repaired list would be exactly the silent
rewrite this requirement forbids.

The write path's posture is deliberately the opposite: at upsert a non-canonical list is **rejected loudly**
with an error naming the offending entry (`provider-settings` delta). Loud where a human is watching; quiet on
the checkout hot path.

`requested_carriers?: string[]` already exists, unused, on `SkydropxQuotationRequest`
(`modules/skydropx-fulfillment/types.ts:95`), and the client forwards the body verbatim
(`createQuotation` `client.ts:388-399`, `quoteAndPoll_` `client.ts:428-454`), so no client change is required.

When the allowlist is absent or empty, the key MUST be **omitted entirely** — not `[]`, not `null`, not
`undefined` — so the emitted body is byte-identical to today's for every merchant who never configures one.
`MEASURED` (C1 Q5b) that `[]` is treated identically to an omitted key, so this rule is a
byte-identity guarantee rather than a safety guess.

`AUTO`

#### Scenario: Configured allowlist reaches the checkout body

- GIVEN a resolved skydropx config with `allowedCarriers: ["dhl","estafeta","fedex"]`
- WHEN a checkout quotation is requested via `calculatePrice`
- THEN the `POST /quotations` body carries `quotation.requested_carriers` equal to `["dhl","estafeta","fedex"]`
- AND the array order matches the stored order exactly

#### Scenario: Unset allowlist emits a byte-identical body

- GIVEN a resolved skydropx config with no `allowedCarriers` property
- WHEN a checkout quotation is requested
- THEN the `POST /quotations` body has no `requested_carriers` key at all
- AND `quotation` contains exactly `address_from`, `address_to`, and `parcels`

#### Scenario: An empty allowlist emits a byte-identical body

- GIVEN a resolved skydropx config with `allowedCarriers: []` (an orphaned or hand-written row)
- WHEN a checkout quotation is requested
- THEN the `POST /quotations` body has no `requested_carriers` key

#### Scenario: A non-canonical stored value is not sent — it fails open

- GIVEN a resolved skydropx config whose `allowedCarriers` is `["DHL"]`, `[" dhl "]`, `["fedex","dhl"]`, or `["dhl","dhl"]` (a hand-written, seeded, or orphaned row that bypassed the upsert schema)
- WHEN a checkout quotation is requested
- THEN the `POST /quotations` body has no `requested_carriers` key
- AND `quotation` contains exactly `address_from`, `address_to`, and `parcels`
- AND no repaired, reordered, or partially filtered list is sent in its place
- AND the quotation proceeds unrestricted, exactly as it did before this change

#### Scenario: A structurally malformed stored value is not sent

- GIVEN a resolved skydropx config whose `allowedCarriers` is a string, a number, `null`, or an array containing a non-string
- WHEN a checkout quotation is requested
- THEN the `POST /quotations` body has no `requested_carriers` key
- AND `calculatePrice` does not throw

---

### Requirement: The Label Purchase Path Stays Unrestricted and Byte-Identical

`createFulfillment` re-quotes at fulfillment time (`service.ts:950-963`, body literal `:953-959`). That
quotation body MUST NOT carry `requested_carriers` under **any** configuration, and the shipment body
(`service.ts:993-1016`) MUST be unchanged by this change.

This is settled decision D2 and it is deliberate, not an oversight: the operator buying a label must keep
access to every carrier the account can quote. It is an accepted, instrumented divergence — see the
divergence-visibility requirement below.

`AUTO`

#### Scenario: Label quotation ignores the allowlist

- GIVEN a resolved skydropx config with `allowedCarriers: ["dhl","estafeta","fedex"]`
- WHEN an operator triggers `createFulfillment` for an order
- THEN the label-path `POST /quotations` body has no `requested_carriers` key

#### Scenario: Both bodies are asserted in the same run

- GIVEN an allowlist is configured
- WHEN a checkout quotation and a label quotation are both issued
- THEN the checkout body carries the list AND the label body does not
- AND the shipment body is unchanged from its pre-change shape
- AND each body is resolved by its **position** in the recorded call sequence, not by first match — the existing `.find()`-based `bodyOf` would return the checkout body for both assertions and pass vacuously

---

### Requirement: Restriction Changes the Input Set Only, Never the Selection Logic or the Failure Path

`MEASURED` (C1 Q2b, P7 vs P8, byte-identical rate rows): restriction is a **pure filter** — a restricted
quotation's rate set is `unrestricted ∩ allowed`. It never adds a rate and never changes a price. The
allowlist can therefore only make the selected price equal or worse, never better.

Consequently `selectCheapestRate` (`service.ts:672-683`) and `isUsableRate` (`service.ts:662-665`) MUST be
unchanged.

When a restricted quotation yields zero usable rates, the provider MUST fail exactly as it does today —
`fetchUsableRates_` throws `UNEXPECTED_STATE` with the existing message (`service.ts:1504-1510`) — and MUST
NOT issue a second, unrestricted quotation as a fallback. An unrestricted retry would silently quote a
carrier the merchant excluded, which is the exact operational cost this change exists to remove, and would
double the worst-case latency against the checkout budget.

`AUTO`

#### Scenario: Zero usable rates under restriction degrades, never retries

- GIVEN an active allowlist and a restricted quotation that completes with zero usable rates
- WHEN `calculatePrice` processes the result
- THEN it throws the existing `UNEXPECTED_STATE` "no usable rates" error
- AND exactly one `POST /quotations` was issued for that call

#### Scenario: Selection semantics are unchanged under restriction

- GIVEN a restricted quotation returning several usable rates
- WHEN the cheapest rate is selected
- THEN the existing price → days → `provider_name` tie-break decides, unchanged

---

### Requirement: Zero Usable Rates Under an Active Allowlist Is Diagnosable

Today an allowlist misconfiguration and a genuinely unserviceable destination are indistinguishable: both
end at the same "no usable rates" error, and the misconfiguration arrives **faster** (`MEASURED`, C1 Q4:
~0.4s and zero poll rounds when every token is unresolvable, versus ~9.2–9.6s for a cold unrestricted
quote). The fast path makes the failure *less* likely to be noticed, not more.

Because this change ships **no** membership validation (see the accepted residual risk in the
`provider-settings` delta), a runtime signal is the only thing standing between a bad token and a permanently
degraded checkout. When a quotation yields zero usable rates **and** an allowlist was **applied to that
quotation**, the system MUST emit an admin-audience server log naming the applied allowlist, so an operator
can tell the two causes apart from the log alone.

**AMENDED in r2 — "active" narrowed to "applied to that quotation".** This requirement originally read
*"and an allowlist is active"*. `STATIC`: `fetchUsableRates_` (`service.ts:1479-1512`) is shared by the
checkout path (`audience: "storefront"`, `:853`) and the label path (`audience: "admin"`, `:962`). Under the
original wording a zero-rate **label** quote would be annotated with an allowlist that the label-path
requirement above deliberately does **not** send. That log would be actively false: it would blame a
restriction that was never applied and send the operator to edit a field that had nothing to do with the
failure — the single most damaging thing a diagnostic can do.

The trigger is therefore the **applied** allowlist, passed explicitly by the checkout call site, not the
**configured** one read from the resolved config. The label path MUST be structurally incapable of emitting
this annotation — not merely expected not to. The requirement's own rationale is entirely about the restricted
path, so this is a correction of wording to match intent, recorded rather than assumed. See design D4/§9.1.

That log MUST NOT reach the storefront under any circumstance — it is emitted on the server-log path that
already exists for the admin audience (`fetchUsableRates_`, `service.ts:1479-1512`), never in the message
returned to a `storefront`-audience caller.

The thrown error itself MUST be unchanged. The zero-usable-rates branch (`service.ts:1504-1510`) MUST keep
raising `UNEXPECTED_STATE` with its existing message, `"Skydropx returned no usable rates for this shipment."`,
byte-identical. This message reaches the customer verbatim via the public
`POST /store/shipping-options/:id/calculate` (`service.ts:1492-1497`) and is **not** audience-split — it is a
different branch from the audience-split catch at `:1499`. No hunk in this change may intersect `:1504-1510`.

`AUTO`

#### Scenario: Restricted zero-rate outcome names the allowlist

- GIVEN an active allowlist and a checkout quotation completing with zero usable rates
- WHEN the failure is raised
- THEN a server log entry records that an allowlist was applied and lists its tokens
- AND the thrown error message is exactly `"Skydropx returned no usable rates for this shipment."` with no carrier token

#### Scenario: Unrestricted zero-rate outcome is unchanged

- GIVEN no active allowlist and a quotation completing with zero usable rates
- WHEN the failure is raised
- THEN no allowlist annotation is logged
- AND the logged and surfaced messages are byte-identical to their pre-change form

#### Scenario: A zero-rate label quotation is never annotated

- GIVEN an allowlist is configured on the resolved config
- WHEN the label path's quotation completes with zero usable rates
- THEN no allowlist annotation is logged
- AND the annotation is unreachable from that call site by construction, not by convention

---

### Requirement: A Label Bought Outside the Allowlist Leaves an Unambiguous Admin Trace

The label path is deliberately unrestricted (D2), which means it can buy from a carrier that offers no free
pickup — the exact operational cost this feature exists to remove. That divergence MUST be visible to the
operator per order.

When a label is purchased and an allowlist is active and the purchased rate's `provider_name` is **not** in
the allowlist, the system MUST emit an admin-audience server log entry naming the order, the purchased
carrier, and the active allowlist. The entry MUST be emitted **unconditionally** — it MUST NOT inherit the
`Number.isFinite(quotedAmount)` gate that currently guards the quote-vs-label delta log
(`service.ts:1019-1029`, gate at `:1022`), because an order with no finite quoted shipping amount is exactly
a case where the divergence would otherwise be invisible.

The system MUST NOT block, fail, warn-and-abort, or otherwise alter the label purchase — visibility only.

`INFERRED` design note, recorded so the next phase does not re-derive it: this comparison needs only the
purchased `rate.provider_name` and the resolved allowlist. It does **not** require `quotation_scope`, which
is out of scope for this change. An order-detail admin widget rendering the same fact is deferred to
phase 2; the server log is the mechanism shipped here because it is node-testable and `.tsx` is not.

`AUTO`

#### Scenario: Out-of-allowlist purchase is logged

- GIVEN an active allowlist of `["dhl","estafeta","fedex"]`
- WHEN a label is purchased and the selected rate's `provider_name` is `ampm`
- THEN a server log entry names the order, `ampm`, and the active allowlist
- AND the label purchase completes normally

#### Scenario: The annotation does not depend on a finite quoted amount

- GIVEN an active allowlist and an order whose stored shipping-method amount is absent or non-numeric
- WHEN a label is purchased from a carrier outside the allowlist
- THEN the divergence entry is still emitted

#### Scenario: In-allowlist purchase emits no divergence entry

- GIVEN an active allowlist of `["dhl","estafeta","fedex"]`
- WHEN a label is purchased and the selected rate's `provider_name` is `dhl`
- THEN no divergence entry is emitted
- AND the existing quote-vs-label delta log behaves exactly as before

#### Scenario: With no allowlist, nothing changes

- GIVEN no active allowlist
- WHEN a label is purchased from any carrier
- THEN no divergence entry is emitted and the existing delta log is byte-identical to its pre-change form

---

### Requirement: Audience Split — Restriction Detail Is Admin-Only and Storefront Copy Is Frozen

No restriction detail — the fact that an allowlist exists, its size, or any carrier token — may reach the
customer through any surface: an API response body, an error message, a checkout string, or an HTML
attribute. `calculatePrice` is reached from the public `POST /store/shipping-options/:id/calculate` and
Medusa passes `UNEXPECTED_STATE` messages through to the response verbatim (`service.ts:1492-1497`).
The `storefront`-audience branch MUST keep returning exactly `"Skydropx could not quote this shipment."`
(`service.ts:1498-1500`).

**Two distinct branches reach the customer, and r2 separates them because r1's design conflated them.**
`:1492-1500` is the **caught-error** path and it *is* audience-split — `storefront` gets the generic message
above, `admin` keeps the upstream detail. `:1504-1510` is the **zero-usable-rates** path, it is **not**
audience-split, and its literal `"Skydropx returned no usable rates for this shipment."` therefore reaches the
customer verbatim on both audiences. Both literals are frozen; **no hunk in this change may intersect
`:1504-1510`**. Naming the wrong literal in a test is not a typo here — under strict TDD it invites the
implementer to green the assertion by editing a customer-facing string in a change whose storefront diff is
required to be empty.

This change MUST introduce **no new customer-facing string** and MUST modify no existing one. The
customer-facing Spanish copy on the affected checkout paths is pinned unchanged, in neutral Mexican Spanish
exactly as it stands today:

| Path | Copy (unchanged) | Location |
|---|---|---|
| Some calculated options came back unpriced | `Algunas tarifas de paquetería no están disponibles en este momento. Puedes elegir una de las opciones que sí aparecen.` | `apps/storefront/src/modules/checkout/components/shipping-section/index.tsx:317-325` (`data-testid="shipping-carrier-rates-unavailable"`) |
| The whole quote failed | `No pudimos calcular el envío de este pedido.` / `No es por tu dirección. Puede ser algo temporal de la paquetería, o un dato que le falta a un producto de tu carrito.` | same file, `:284-285` |

The storefront selectors that drive those states — `selectCarrierRatesUnavailable`
(`apps/storefront/src/modules/checkout/state/checkout-reducer.ts:1036-1045`) and `selectQuoteStatus`
(`:922`, `not_serviceable` at `:940`) — MUST be unchanged. `apps/storefront` MUST contain **zero** changed
lines in this change.

`AUTO` for the backend audience branch. `STATIC` for the storefront freeze (a diff against `apps/storefront`
must be empty).

#### Scenario: Storefront error text never names the restriction — failed quotation

- GIVEN an active allowlist and a quotation that **fails** (the caught-error branch, `service.ts:1498-1500`)
- WHEN the error reaches a `storefront`-audience caller
- THEN the message is exactly `"Skydropx could not quote this shipment."`
- AND it contains no carrier token, no list length, and no mention of a restriction

#### Scenario: Storefront error text never names the restriction — zero usable rates

- GIVEN an active allowlist and a quotation that **completes with zero usable rates** (`service.ts:1504-1510`)
- WHEN the error reaches a `storefront`-audience caller
- THEN the message is exactly `"Skydropx returned no usable rates for this shipment."`
- AND it contains no carrier token, no list length, and no mention of a restriction
- AND that literal is unchanged from its pre-change form — this branch is **not** audience-split, so its message reaches the customer verbatim and MUST NOT be edited to satisfy any test

#### Scenario: Admin-audience error keeps its detail

- GIVEN the same failure raised on the `admin` audience path
- WHEN the error is produced
- THEN it keeps the upstream detail exactly as it does today

#### Scenario: The storefront is untouched

- GIVEN the implemented change
- WHEN `apps/storefront` is diffed against the base commit
- THEN the diff is empty

---

## Verification summary

| Requirement | Class | Runner / evidence |
|---|---|---|
| Checkout quotation carries the allowlist | `AUTO` | `service.unit.spec.ts` via `bodyOf("/quotations").quotation.requested_carriers` |
| Label path unrestricted and byte-identical | `AUTO` | `service.unit.spec.ts` — both bodies asserted in one run |
| Pure filter; no unrestricted fallback re-quote | `AUTO` | `service.unit.spec.ts` — request count + existing error assertions |
| Zero rates under restriction is diagnosable | `AUTO` | `service.unit.spec.ts` with a logger spy |
| Out-of-allowlist label purchase leaves a trace | `AUTO` | `service.unit.spec.ts` with a logger spy |
| Audience split, backend branch | `AUTO` | `service.unit.spec.ts` |
| Storefront copy frozen | `STATIC` | Empty diff against `apps/storefront` |

## Cross-references

- Storage, format validation, canonicalisation, empty semantics, seed, and the admin field:
  [`../provider-settings/spec.md`](../provider-settings/spec.md).
- Accepted residual risks AR-1 (well-formed non-existent tokens), AR-2 (the single flat option is the whole
  safety net), AR-3 (R1/R1a, OQ-C7) are recorded once, in the `provider-settings` delta, and apply to this
  domain unchanged.
