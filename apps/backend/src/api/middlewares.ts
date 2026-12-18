/**
 * Global API middlewares (design §5).
 *
 * Admin provider-settings mutations validate their bodies here via Zod +
 * `validateAndTransformBody`. The body schema is intentionally the loose
 * cross-provider shape (mode + optional is_enabled + provider fields) because
 * the strict per-provider shape depends on the `:provider` path param — that
 * business validation runs in the `validate-provider-payload` workflow step
 * (`logic-workflow-validation`), reusing the per-provider Zod schemas
 * exported from that step. `/admin/*` routes are framework-authenticated.
 */
import {
  defineMiddlewares,
  validateAndTransformBody,
} from "@medusajs/framework/http"
import { z } from "zod"

/**
 * Upsert body schema.
 *
 * IMPORTANT: Medusa's `validateAndTransformBody` runs bodies through
 * `zodValidator`, which FORCES `.strict()` on any object schema
 * (`if ("strict" in schema) schema = schema.strict()`), overriding `.passthrough()`
 * / `.strip()`. So the middleware schema MUST explicitly list every candidate
 * field across providers, or a valid save is rejected with "Unrecognized fields".
 * The strict PER-PROVIDER shape (which fields belong to which `:provider`) is still
 * enforced downstream by the `validate-provider-payload` workflow step.
 */
export const UpsertProviderSettingsBody = z.object({
  mode: z.enum(["sandbox", "production"]),
  is_enabled: z.boolean().optional(),
  // openpay
  merchantId: z.string().optional(),
  publicKey: z.string().optional(),
  privateKey: z.string().optional(),
  webhookUser: z.string().optional(),
  webhookPassword: z.string().optional(),
  // skydropx (PRO two-secret + Carta Porte public fields)
  clientId: z.string().optional(),
  clientSecret: z.string().optional(),
  originZip: z.string().optional(),
  baseUrl: z.string().url().optional(),
  taxInclusive: z.boolean().optional(),
  consignmentNote: z.string().optional(),
  packageType: z.string().optional(),
  // Origin contact fallbacks for the label `address_from` (design §4.1). The
  // admin form emits EVERY non-empty rendered field, so omitting them here makes
  // the whole save fail with "Unrecognized fields" under the forced .strict().
  // `originEmail` is `.email()` here to match `skydropxUpsertSchema` exactly —
  // an asymmetric format rule would accept at one layer and reject at the next.
  originEmail: z.string().email().optional(),
  originCompany: z.string().optional(),
  originPhone: z.string().optional(),
  // Checkout carrier allowlist. Bare array on purpose: the token rules would
  // have to be duplicated into `TestProviderConnectionBody` too, and two copies
  // of a rule is exactly how the two schemas diverge. Enforcement lives once,
  // in `skydropxUpsertSchema`, beside the projection that writes the row.
  allowedCarriers: z.array(z.string()).optional(),
  standardServiceCodes: z.array(z.string()).optional(),
  expressServiceCodes: z.array(z.string()).optional(),
  // mercadopago
  accessToken: z.string().optional(),
  webhookSecret: z.string().optional(),
})

export type UpsertProviderSettingsBody = z.infer<
  typeof UpsertProviderSettingsBody
>

/**
 * Candidate credentials are optional — an empty body tests stored credentials.
 *
 * FIX 1 (SSRF + secret exfiltration): this is a STRICT allowlist of the known
 * candidate fields, NOT a blanket `.passthrough()`. Unknown/hostile keys are
 * stripped (zod's default) so they can never reach an outbound probe request,
 * and a candidate `baseUrl` must at least be a syntactically valid URL here (its
 * host is further restricted to skydropx.com in the probe/merge layer). Field
 * set is the union across providers because `:provider` is a path param; the
 * strict per-provider shape is enforced by the workflow step.
 */
export const TestProviderConnectionBody = z
  .object({
    mode: z.enum(["sandbox", "production"]).optional(),
    // openpay
    merchantId: z.string().optional(),
    publicKey: z.string().optional(),
    privateKey: z.string().optional(),
    webhookUser: z.string().optional(),
    webhookPassword: z.string().optional(),
    // skydropx (PRO two-secret; .strip() drops anything unlisted, so both
    // secrets + Carta Porte public fields MUST be listed explicitly)
    clientId: z.string().optional(),
    clientSecret: z.string().optional(),
    originZip: z.string().optional(),
    baseUrl: z.string().url().optional(),
    taxInclusive: z.boolean().optional(),
    consignmentNote: z.string().optional(),
    packageType: z.string().optional(),
    // Origin contact fallbacks (design §4.1) — the admin form sends every
    // non-empty field it renders. Same `.email()` rule as the save schema so
    // test-connection can never accept a value the save would reject.
    originEmail: z.string().email().optional(),
    originCompany: z.string().optional(),
    originPhone: z.string().optional(),
    // Same bare shape as the save schema — spec A2 requires the two never
    // diverge in what they accept, and `.strip()` would silently drop the field
    // if it were listed in only one of them.
    allowedCarriers: z.array(z.string()).optional(),
    standardServiceCodes: z.array(z.string()).optional(),
    expressServiceCodes: z.array(z.string()).optional(),
    // mercadopago
    accessToken: z.string().optional(),
    webhookSecret: z.string().optional(),
  })
  .strip()

export type TestProviderConnectionBody = z.infer<
  typeof TestProviderConnectionBody
>

export default defineMiddlewares({
  routes: [
    {
      matcher: "/admin/provider-settings/:provider",
      method: "POST",
      middlewares: [validateAndTransformBody(UpsertProviderSettingsBody)],
    },
    {
      matcher: "/admin/provider-settings/:provider/check-connection",
      method: "POST",
      middlewares: [validateAndTransformBody(TestProviderConnectionBody)],
    },
  ],
})
