/**
 * validate-provider-payload step (design §5) — business validation lives here,
 * not in the API route (`logic-workflow-validation`).
 *
 * Pure core: `validateProviderPayload` — per-provider Zod shape, secret
 * re-entry rules (spec "Mode Toggle": switching mode away from the saved mode
 * requires re-entered secrets; same-mode saves may omit secrets to keep the
 * stored ones). Runs first in the upsert workflow, so a rejection persists
 * nothing.
 */
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import {
  ALLOWED_CARRIERS_FIELD,
  findCarrierTokenViolations,
  sortCarrierTokens,
} from "../../lib/carrier-allowlist"
import {
  canonicalizeServiceTokens,
  EXPRESS_SERVICES_FIELD,
  findServiceTokenViolations,
  STANDARD_SERVICES_FIELD,
} from "../../lib/service-category"
import { PROVIDER_SETTINGS_MODULE } from "../../modules/provider-settings"
import type ProviderSettingsModuleService from "../../modules/provider-settings/service"
import type {
  ProviderMode,
  SecretHints,
} from "../../modules/provider-settings/types"
import { isAllowedSkydropxBaseUrl } from "./probes/skydropx"

const modeSchema = z.enum(["sandbox", "production"])

const baseSchema = z.object({
  mode: modeSchema,
  is_enabled: z.boolean().optional(),
})

/**
 * Per-provider upsert schemas (spec "Persisted Provider Credential Sets").
 * Secret fields are optional at the schema level because omission is a valid
 * keep-existing signal — required-ness is enforced by
 * `validateProviderPayload` against the stored row.
 */
export const openpayUpsertSchema = baseSchema.extend({
  merchantId: z.string().min(1),
  publicKey: z.string().min(1),
  privateKey: z.string().min(1).optional(),
  webhookUser: z.string().min(1).optional(),
  webhookPassword: z.string().min(1).optional(),
})

export const skydropxUpsertSchema = baseSchema
  .extend({
    originZip: z.string().min(1),
    baseUrl: z.string().url().optional(),
    taxInclusive: z.boolean().optional(),
    consignmentNote: z.string().optional(),
    packageType: z.string().optional(),
    // Origin contact fallbacks for the PRO shipment `address_from` (design
    // §4.1): stock_location_address has no email column and its company/phone
    // are often blank. Non-secret, optional, never served to the storefront.
    originEmail: z.string().email().optional(),
    originCompany: z.string().optional(),
    originPhone: z.string().optional(),
    clientId: z.string().min(1).optional(),
    clientSecret: z.string().min(1).optional(),
    // Checkout carrier allowlist (spec A2). Shape only — the token rules are
    // enforced by the chained refine below, in ONE place, so the two HTTP body
    // schemas can never diverge from it.
    allowedCarriers: z.array(z.string()).optional(),
    // Shipping category service codes (`carrier:service_code`), see
    // lib/service-category. Case and padding are normalised on write; only the
    // shape is enforced, by the chained refine at the tail.
    standardServiceCodes: z.array(z.string()).optional(),
    expressServiceCodes: z.array(z.string()).optional(),
  })
  // SSRF write-path guard (design D1): a stored non-skydropx.com baseUrl would
  // exfiltrate clientId/clientSecret via the cold-checkout OAuth token POST, so
  // reject it on save (the client also re-checks defensively in S2).
  .refine(
    (data) =>
      data.baseUrl === undefined || isAllowedSkydropxBaseUrl(data.baseUrl),
    {
      path: ["baseUrl"],
      message:
        "Skydropx base URL must be an https skydropx.com host (SSRF allowlist).",
    }
  )
  // Carrier token format (spec A2). Skydropx matching is exact-string,
  // lowercase-only and untrimmed, and a malformed token is accepted with HTTP
  // 201 + an empty rates array — a silent, fast checkout outage rather than an
  // error. Every violation is reported at once (design D8) so one save
  // diagnoses a bad paste instead of one save per problem.
  //
  // A NEW chained refine, never an edit to the one above: Zod composes chained
  // refines, and folding the two would put both rules on the same physical
  // lines and guarantee a conflict with any future refine (design §7.1 rule 3).
  .refine(
    (data) =>
      data.allowedCarriers === undefined ||
      findCarrierTokenViolations(data.allowedCarriers).length === 0,
    {
      path: [ALLOWED_CARRIERS_FIELD],
      error: (issue) =>
        findCarrierTokenViolations(
          (issue.input as { allowedCarriers?: string[] }).allowedCarriers ?? []
        )
          .map((violation) => violation.message)
          .join(" "),
    }
  )
  .refine(
    (data) =>
      [data.standardServiceCodes, data.expressServiceCodes].every(
        (list) => list === undefined || findServiceTokenViolations(list).length === 0
      ),
    {
      error: (issue) => {
        const input = issue.input as Record<string, string[] | undefined>
        return [STANDARD_SERVICES_FIELD, EXPRESS_SERVICES_FIELD]
          .flatMap((field) => findServiceTokenViolations(input[field] ?? [], field))
          .map((violation) => violation.message)
          .join(" ")
      },
    }
  )

export const mercadopagoUpsertSchema = baseSchema.extend({
  publicKey: z.string().min(1),
  accessToken: z.string().min(1).optional(),
  webhookSecret: z.string().min(1).optional(),
})

export const PROVIDER_UPSERT_SCHEMAS: Record<string, z.ZodTypeAny> = {
  openpay: openpayUpsertSchema,
  skydropx: skydropxUpsertSchema,
  mercadopago: mercadopagoUpsertSchema,
}

/** Secret fields per provider — stored ONLY inside `encrypted_secrets`. */
export const PROVIDER_SECRET_FIELDS: Record<string, readonly string[]> = {
  openpay: ["privateKey", "webhookUser", "webhookPassword"],
  skydropx: ["clientId", "clientSecret"],
  mercadopago: ["accessToken", "webhookSecret"],
}

/**
 * Non-secret fields per provider — stored in `public_config`.
 *
 * "Non-secret" means "not encrypted at rest", NOT "publicly servable". This list
 * only decides secrets-vs-public_config storage; what the storefront may read is
 * decided independently by the store projection
 * (`api/store/provider-config/public-config.ts`), which serves an explicit
 * allowlist. Operator contact details (`originEmail`/`originCompany`/
 * `originPhone`) live here yet must never leave the admin surface.
 */
export const PROVIDER_PUBLIC_FIELDS: Record<string, readonly string[]> = {
  openpay: ["merchantId", "publicKey"],
  skydropx: [
    "baseUrl",
    "originZip",
    "taxInclusive",
    "consignmentNote",
    "packageType",
    "originEmail",
    "originCompany",
    "originPhone",
    "allowedCarriers",
    "standardServiceCodes",
    "expressServiceCodes",
  ],
  mercadopago: ["publicKey"],
}

/**
 * Per-provider, per-field normalisation applied by the `public_config`
 * projection below (design D6 / m-6). Declarative rather than an inline
 * `if (field === …)`, so the generic loop stays generic and the next provider
 * needing a transform has an obvious place to put it. The domain rules
 * themselves live in `lib/carrier-allowlist.ts` with every other carrier rule.
 *
 * A transform returning `undefined` DROPS the key — the same "coerced to
 * nothing means absent" posture the seed's `coerce` hook uses. `[]` must never
 * be written: absent is the only shape byte-identical to a row that never had
 * the key, which is what makes "no migration" true rather than merely claimed.
 */
const PROVIDER_PUBLIC_TRANSFORMS: Record<
  string,
  Record<string, (value: unknown) => unknown>
> = {
  skydropx: {
    [ALLOWED_CARRIERS_FIELD]: (value) => {
      const sorted = sortCarrierTokens(value as string[])
      return sorted.length > 0 ? sorted : undefined
    },
    [STANDARD_SERVICES_FIELD]: (value) => canonicalServiceListOrAbsent(value),
    [EXPRESS_SERVICES_FIELD]: (value) => canonicalServiceListOrAbsent(value),
  },
}

function canonicalServiceListOrAbsent(value: unknown): string[] | undefined {
  const canonical = canonicalizeServiceTokens(value as string[])
  return canonical.length > 0 ? canonical : undefined
}

export interface ExistingSettingSnapshot {
  mode: string
  secret_hints: SecretHints | null
}

export interface ValidatedProviderPayload {
  provider: string
  mode: ProviderMode
  isEnabled: boolean
  publicConfig: Record<string, unknown>
  /** Newly provided plaintext secrets (encrypted downstream, never persisted). */
  secrets: Record<string, string>
  /** Required secrets omitted from the body but kept from the stored envelope. */
  retainedSecretFields: string[]
}

const invalid = (message: string): MedusaError =>
  new MedusaError(MedusaError.Types.INVALID_DATA, message)

export function validateProviderPayload(
  provider: string,
  body: Record<string, unknown>,
  existing: ExistingSettingSnapshot | null
): ValidatedProviderPayload {
  const schema = PROVIDER_UPSERT_SCHEMAS[provider]
  if (!schema) {
    throw invalid(
      `Unknown provider "${provider}". Expected one of: ${Object.keys(
        PROVIDER_UPSERT_SCHEMAS
      ).join(", ")}.`
    )
  }

  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
      .join("; ")
    throw invalid(`Invalid ${provider} settings payload — ${details}`)
  }

  const data = parsed.data as Record<string, unknown>
  const mode = data.mode as ProviderMode

  const secrets: Record<string, string> = {}
  const retainedSecretFields: string[] = []
  const missing: string[] = []

  const sameModeExisting = existing !== null && existing.mode === mode

  for (const field of PROVIDER_SECRET_FIELDS[provider]) {
    const value = data[field]
    if (typeof value === "string" && value.length > 0) {
      secrets[field] = value
    } else if (sameModeExisting && existing?.secret_hints?.[field]?.set) {
      retainedSecretFields.push(field)
    } else {
      missing.push(field)
    }
  }

  if (missing.length > 0) {
    const fieldList = missing.join(", ")
    throw invalid(
      existing && existing.mode !== mode
        ? `Switching ${provider} from ${existing.mode} to ${mode} requires ` +
          `re-entering all secret values. Missing: ${fieldList}.`
        : `Missing required secret field(s) for ${provider}: ${fieldList}.`
    )
  }

  const publicConfig: Record<string, unknown> = {}
  const transforms = PROVIDER_PUBLIC_TRANSFORMS[provider]
  for (const field of PROVIDER_PUBLIC_FIELDS[provider]) {
    const raw = data[field]
    if (raw === undefined) {
      continue
    }
    const transform = transforms?.[field]
    const value = transform ? transform(raw) : raw
    if (value !== undefined) {
      publicConfig[field] = value
    }
  }

  return {
    provider,
    mode,
    isEnabled: (data.is_enabled as boolean | undefined) ?? true,
    publicConfig,
    secrets,
    retainedSecretFields,
  }
}

export interface ValidateProviderPayloadStepInput {
  provider: string
  body: Record<string, unknown>
}

export const validateProviderPayloadStep = createStep(
  "validate-provider-payload",
  async (input: ValidateProviderPayloadStepInput, { container }) => {
    const service = container.resolve<ProviderSettingsModuleService>(
      PROVIDER_SETTINGS_MODULE
    )

    const [row] = await service.listProviderSettings(
      { provider: input.provider },
      { take: 1 }
    )

    const existing = row
      ? {
          mode: row.mode as string,
          secret_hints: (row.secret_hints as SecretHints | null) ?? null,
        }
      : null

    return new StepResponse(
      validateProviderPayload(input.provider, input.body, existing)
    )
  }
)
