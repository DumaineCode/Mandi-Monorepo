# Skydropx shipping categories, auto label purchase and label email

Objective: Standard and Express shipping priced from the cheapest Skydropx rate of each category, the label bought automatically once the order is paid, and the label emailed.
Branch: `feat/skydropx-shipping-categories` · Delivery: ask-on-risk · Test runner: `pnpm --filter @dtc/backend test:unit` (jest, `*.unit.spec.ts`).

## Specs

- **S1** (user): "quiere tener 3 metodos de envio estandor expess y recoger en tienda". Standard and Express are two Skydropx options. Store pickup is a manual $0 option, configured later together with the user in the admin (no code in this feature).
- **S2** (user): "el estandar y express tiene que ser la cotizacion de skydrop mas barata de su categoria correspondiente". Categories are classified by service name: "podemos filtrar o clasificar por el nombre de cada paqueteria como exprees o dia siguiente ... solo fedex y dhl". Implementation: an admin-configurable list of `carrier:service_code` tokens per category (for example `dhl:express`, `fedex:standard_overnight`). Assumption: when the Standard list is empty, Standard uses every allowed rate that is not classified as Express (keeps today's behavior when nothing is configured). When the Express list is empty, Express has no rates and does not quote.
- **S3** (user): "en cuanto se confirme el pedido osea que el paggo se procese esa cotizacion de skydrop se compre". The label is bought automatically for paid Skydropx orders, in the category the customer paid, never twice for the same order.
- **S4** (user): "la guia pues se le mande por correo". Decided (L8): "el pdf de la guia pues si a mi y el numero de rastreo estaria bien que cuando ya tengamos guia pues le llegue tambien de tu parquete ha sido enviado y el numero de rasteor". The owner (ORDER_NOTIFICATION_EMAIL) gets the label PDF link, or a pending notice; the customer gets "shipped" + tracking number once the label exists.

## Tasks

| ID | Specs | Route | Status | Evidence |
|----|-------|-------|--------|----------|
| T1 | S1, S2 | inline | done | 695/695 unit (OPENPAY_DISABLE_3DS unset), tsc 0, build ok, verifier blockers fixed |
| T2 | S3 | inline | done | 707/707 unit, tsc 0, verifier PASS |
| T3 | S4 | inline | done | 721/721 unit, tsc 0 |

## Log

- **L1** (2026-12-16, user, verbatim): "Tengo un tema con skydrop a ver mi cliente quiere lo siguiente actualmente no se que tanto de eso tenemos quiere tener 3 metodos de envio estandor expess y recoger en tienda ahora el tema es el siguiente el estandar y express tiene que ser la cotizacion de skydrop mas barata de su categoria correspondiente y que en cuanto se confirme el pedido osea que el paggo se procese esa cotizacion de skydrop se compre y la guia pues se le mande por correo creo que para esa ultima parte no se si podemso hacerlo de nuestro lado o con automatismos de skydrop pero bueno"
- **L2** (user, verbatim): "podemos filtrar o clasificar por el nombre de cada paqueteria como exprees o dia siguiente porque igual no buscamos usar muchas paqueterias solo fedex y dhl me parece"
- **L3** (user, verbatim): "dale las 1 3 y 4 la 2 la configuramos juntos despues dale con el orden que prefieras"
- **L4**: Carrier allowlist branch merged into main (`353b8d1`) after review fixes (`38a1c89`, `d616a94`). Sandbox data shows DHL `express`/`standard` both `days=1` and FedEx `standard_overnight` is an overnight service, so classification uses explicit `carrier:service_code` tokens, not days or substrings.
- **L5**: Openpay captures at charge creation (`capture: true`), so `order.placed` arrives already paid; `payment.captured` is not emitted on that path. T2 triggers on `order.placed` and checks capture.
- **L6**: T1 verifier found: client `data.id` could override the option category (fixed: option id wins in `validateFulfillmentData`), stale middleware fixture (fixed), Express with no list still spent a quote cycle (fixed: INVALID_DATA before any API call). Recheck: focused tests RED then GREEN, full unit suite green.
- **L7**: T2 verifier PASS. Applied advisory A1 (skip non-shipping items). Not applied: A2 (no lock between the subscriber and a manual admin fulfillment in the first seconds; documented in the runbook), A4 (pre-existing: an aborted shipment POST can still create a Skydropx shipment).
- **L8** (user, verbatim): "Mmmm el pdf de la guia pues si a mi y el numero de rastreo estaria bien que cuando ya tengamos guia pues le llegue tambien de tu parquete ha sido enviado y el numero de rasteor y asi no? si se puede cool si no pues solo a mi"
- **L9**: T3 implemented as an `order.fulfillment_created` subscriber (covers automatic and admin fulfillments). A label still pending at purchase time sends the owner a pending notice and no customer email; there is no later re-announcement. The Query fields are unit-tested with mocks only, not against a real database.
