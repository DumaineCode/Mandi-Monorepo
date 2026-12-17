/**
 * Pure form model for the admin Provider Settings page (slice 4).
 *
 * All non-trivial UI logic lives here — per-provider field split, Mode-Toggle
 * re-entry rules (spec "Mode Toggle — Single Active Set with Re-Entry"), upsert
 * body construction (omit untouched secrets on same-mode saves; require full
 * re-entry on a mode switch), and test-connection candidate building. Kept free
 * of React / SDK / `import.meta` imports so it is unit-testable under jest
 * (strict TDD). The `.tsx` components are thin consumers of these functions.
 *
 * The field split mirrors the backend `validate-provider-payload` step exactly
 * (PROVIDER_SECRET_FIELDS / PROVIDER_PUBLIC_FIELDS) — the API is the source of
 * truth for validation; this model drives presentation and request shaping.
 */

export type ProviderMode = "sandbox" | "production"
/**
 * `"list"` renders as a plain text input (the panel branches only on
 * `"boolean"` and on `"password"`) but stores and transmits a canonical
 * `string[]`. Adding it needs no `.tsx` change (design D7).
 */
export type FieldType = "text" | "password" | "boolean" | "list"

export interface FieldDef {
  name: string
  label: string
  type: FieldType
  secret: boolean
  optional?: boolean
  placeholder?: string
  /** Operator-facing explanation rendered under the input by the panel. */
  helpText?: string
  /** List fields only: the token shape. Defaults to the carrier-name pattern. */
  tokenPattern?: RegExp
}

/**
 * The ADMIN-BUNDLE copy of the carrier canonicalisation rule (design D2 / §0.1).
 *
 * `apps/backend/tsconfig.json` excludes `src/admin`, which Vite builds as a
 * separate bundle, so `src/lib/carrier-allowlist.ts` is not importable from
 * here. Spec A3's "canonicalise once" is therefore satisfiable once PER BUNDLE,
 * not once globally (§9.3). The two copies are pinned against each other by
 * `__tests__/carrier-allowlist-contract.unit.spec.ts`, which is what makes the
 * duplication safe — and collapsible later, once a build proves the import.
 *
 * Keep byte-compatible with `canonicalizeCarrierTokens` + `parseCarrierCsv`:
 * split → trim → lowercase → drop anything off-charset → de-duplicate → sort.
 * Dropping a malformed token rather than repairing it is deliberate: the
 * read-time guard (D11) detects the resulting length mismatch and falls open.
 */
const CARRIER_TOKEN_PATTERN = /^[a-z0-9_]+$/

/**
 * Admin-bundle copy of `SERVICE_TOKEN_PATTERN` in `src/lib/service-category.ts`
 * (`carrier:service_code`), for the Standard / Express service-code fields.
 */
const SERVICE_TOKEN_PATTERN = /^[a-z0-9_]+:[a-z0-9_]+$/

/**
 * Admin-bundle copy of `findUnparseableCarrierCsv`: the tokens
 * `canonicalizeCarrierInput` would drop, trimmed but otherwise as typed, so the
 * panel can refuse the save and name them instead of saving a narrower list.
 */
export function findInvalidCarrierInput(
  raw: string,
  pattern: RegExp = CARRIER_TOKEN_PATTERN
): string[] {
  return raw
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token.length > 0 && !pattern.test(token.toLowerCase()))
}

export function canonicalizeCarrierInput(
  raw: string,
  pattern: RegExp = CARRIER_TOKEN_PATTERN
): string[] {
  const unique = new Set<string>()
  for (const token of raw.split(",")) {
    const canonical = token.trim().toLowerCase()
    if (pattern.test(canonical)) {
      unique.add(canonical)
    }
  }
  return [...unique].sort()
}

/** Renders a stored list back into the editable CSV the operator typed. */
function formatCarrierList(value: unknown): string {
  return Array.isArray(value)
    ? value.filter((entry) => typeof entry === "string").join(", ")
    : ""
}

export interface ProviderFormDef {
  provider: "openpay" | "skydropx" | "mercadopago"
  label: string
  /** Best-effort probe description surfaced next to the test-connection result. */
  probeLabel: string
  fields: FieldDef[]
}

/** Masked read shape returned by GET /admin/provider-settings (backend helpers.ts). */
export interface MaskedProviderSetting {
  provider: string
  configured: boolean
  mode: string | null
  is_enabled: boolean
  public_config: Record<string, unknown> | null
  /** Masked secret display values keyed by field (e.g. `••••abcd`). Never plaintext. */
  secrets: Record<string, string>
  last_verified_at: string | null
  updated_at: string | null
}

export interface ProviderFormState {
  mode: ProviderMode
  isEnabled: boolean
  /** Current text/password input values. Empty string = not entered. */
  values: Record<string, string>
  /** Current boolean-field values (e.g. skydropx taxInclusive). */
  booleans: Record<string, boolean>
}

export const PROVIDER_ORDER = ["openpay", "skydropx", "mercadopago"] as const

export const PROVIDER_FORMS: Record<string, ProviderFormDef> = {
  openpay: {
    provider: "openpay",
    label: "Openpay",
    probeLabel:
      "Best-effort: authenticated read against the Openpay charges endpoint.",
    fields: [
      { name: "merchantId", label: "Merchant ID", type: "text", secret: false },
      { name: "publicKey", label: "Public key", type: "text", secret: false },
      { name: "privateKey", label: "Private key", type: "password", secret: true },
      { name: "webhookUser", label: "Webhook user", type: "password", secret: true },
      {
        name: "webhookPassword",
        label: "Webhook password",
        type: "password",
        secret: true,
      },
    ],
  },
  skydropx: {
    provider: "skydropx",
    label: "Skydropx",
    probeLabel:
      "Best-effort: a live quotation depends on carrier availability, not only the key.",
    fields: [
      { name: "originZip", label: "Origin ZIP", type: "text", secret: false },
      {
        name: "baseUrl",
        label: "Base URL (optional)",
        type: "text",
        secret: false,
        optional: true,
        placeholder: "Defaults to the Skydropx PRO API base URL",
      },
      {
        name: "taxInclusive",
        label: "Prices are tax-inclusive",
        type: "boolean",
        secret: false,
      },
      {
        name: "consignmentNote",
        label: "Carta Porte SAT code (consignment note)",
        type: "text",
        secret: false,
        optional: true,
        placeholder: "MX Carta Porte SAT product/service code",
      },
      {
        name: "packageType",
        label: "Package type",
        type: "text",
        secret: false,
        optional: true,
        placeholder: "Skydropx package_type for MX labels",
      },
      // Origin contact fallbacks for the label `address_from` (design §4.1): the
      // stock location has no email column and often no company/phone.
      {
        name: "originEmail",
        label: "Origin contact email",
        type: "text",
        secret: false,
        // WARNING 4: marked REQUIRED (no `optional`) because the label layer
        // hard-fails without it (`missingOriginFields`) and a stock location
        // has no email column, so nothing else can supply it. Presentation
        // only: the stored schema and both HTTP schemas keep it `.optional()`,
        // so rows saved before this stay valid. `origin-contract.unit.spec.ts`
        // pins the form and the guard against each other in both directions.
        placeholder: "Required by Skydropx on the origin address",
      },
      {
        name: "originCompany",
        label: "Origin company",
        type: "text",
        secret: false,
        optional: true,
        placeholder: "Used when the stock location has no company",
      },
      {
        name: "originPhone",
        label: "Origin phone",
        type: "text",
        secret: false,
        optional: true,
        placeholder: "Used when the stock location has no phone",
      },
      { name: "clientId", label: "Client ID", type: "password", secret: true },
      {
        name: "clientSecret",
        label: "Client secret",
        type: "password",
        secret: true,
      },
      // APPENDED AT THE TAIL ON PURPOSE (design D14). The cost is real and
      // accepted: the store's most-edited shipping setting renders below two
      // credentials an operator touches once a year, and a public field lands
      // after two secret ones. Inserting mid-list would collide with change
      // `checkout-shipping-quote-reliability`'s `originColonia`, and a merge
      // conflict in a form definition is resolved by a human guessing at
      // intent — a worse-ordered field is cheaper than a mis-merged one.
      // Reordering is a zero-risk follow-up once that change lands.
      {
        name: "allowedCarriers",
        label: "Paqueterías permitidas (opcional)",
        type: "list",
        secret: false,
        // Load-bearing, not cosmetic: the panel computes
        // `required = field.secret ? … : !field.optional`, so omitting this
        // renders a required `*` on a field whose entire semantic is "empty
        // means all carriers" (spec A4 / design D13).
        optional: true,
        helpText:
          "Lista separada por comas. Si se deja vacío, se cotizan todas las " +
          "paqueterías disponibles. La restricción aplica a la cotización del " +
          "checkout y a la compra de guías: si ninguna paquetería permitida " +
          "cubre el destino, no se compra la guía. Se guarda en minúsculas, sin " +
          "espacios y ordenada alfabéticamente. Si un nombre tiene caracteres " +
          "no válidos (espacios internos, guiones, símbolos), no se guarda nada " +
          "y se muestra un error. Un nombre bien formado pero desconocido no " +
          "genera ningún error: esa paquetería simplemente se ignora y deja " +
          "de aparecer en el checkout de forma silenciosa. Si todos los " +
          "nombres de la lista son inválidos, el checkout se queda sin " +
          "tarifas de paquetería. Ejemplo: dhl, fedex, estafeta.",
      },
      {
        name: "standardServiceCodes",
        label: "Servicios de envío estándar (opcional)",
        type: "list",
        secret: false,
        optional: true,
        tokenPattern: SERVICE_TOKEN_PATTERN,
        helpText:
          "Lista separada por comas con el formato paquetería:código_de_servicio. " +
          "El envío estándar cobra la tarifa más barata de estos servicios. Si se " +
          "deja vacío, usa todos los servicios que no estén en la lista de express. " +
          "Ejemplo: dhl:standard, fedex:fedex_ground.",
      },
      {
        name: "expressServiceCodes",
        label: "Servicios de envío express (opcional)",
        type: "list",
        secret: false,
        optional: true,
        tokenPattern: SERVICE_TOKEN_PATTERN,
        helpText:
          "Lista separada por comas con el formato paquetería:código_de_servicio. " +
          "El envío express cobra la tarifa más barata de estos servicios. Si se " +
          "deja vacío, el envío express no se cotiza. " +
          "Ejemplo: dhl:express, fedex:standard_overnight.",
      },
    ],
  },
  mercadopago: {
    provider: "mercadopago",
    label: "Mercado Pago",
    probeLabel:
      "Best-effort: validates token usability against the Mercado Pago users endpoint.",
    fields: [
      { name: "publicKey", label: "Public key", type: "text", secret: false },
      {
        name: "accessToken",
        label: "Access token",
        type: "password",
        secret: true,
      },
      {
        name: "webhookSecret",
        label: "Webhook secret",
        type: "password",
        secret: true,
      },
    ],
  },
}

const isProviderMode = (value: unknown): value is ProviderMode =>
  value === "sandbox" || value === "production"

const asString = (value: unknown): string =>
  typeof value === "string" ? value : ""

/** Build the initial form state from a masked read (or a fresh, unconfigured form). */
export function initialFormState(
  def: ProviderFormDef,
  masked: MaskedProviderSetting | null
): ProviderFormState {
  const configured = masked?.configured ?? false
  const publicConfig = masked?.public_config ?? {}

  const values: Record<string, string> = {}
  const booleans: Record<string, boolean> = {}

  for (const field of def.fields) {
    if (field.type === "boolean") {
      booleans[field.name] = Boolean(publicConfig[field.name])
      continue
    }
    if (field.type === "list") {
      values[field.name] = formatCarrierList(publicConfig[field.name])
      continue
    }
    // Secrets are NEVER hydrated into editable inputs — only saved masks are
    // shown separately (deriveSecretState). Public fields hydrate from config.
    values[field.name] = field.secret ? "" : asString(publicConfig[field.name])
  }

  return {
    mode: configured && isProviderMode(masked?.mode) ? masked!.mode as ProviderMode : "sandbox",
    isEnabled: configured ? Boolean(masked?.is_enabled) : true,
    values,
    booleans,
  }
}

export interface SecretFieldState {
  name: string
  required: boolean
  /** Masked display of the stored secret when it may be kept; null when it must be re-entered. */
  savedMask: string | null
}

export interface SecretState {
  modeChanged: boolean
  showReplaceWarning: boolean
  fields: SecretFieldState[]
}

/**
 * Mode-Toggle re-entry rules (spec):
 * - same mode + configured → secrets optional, saved masks shown (keep-existing);
 * - mode switched away from the saved mode → all secrets required, masks cleared, warn;
 * - unconfigured → all secrets required, no warning.
 */
export function deriveSecretState(
  def: ProviderFormDef,
  masked: MaskedProviderSetting | null,
  formMode: ProviderMode
): SecretState {
  const configured = masked?.configured ?? false
  const savedMode = masked?.mode ?? null
  const modeChanged = configured && savedMode !== null && formMode !== savedMode

  const fields: SecretFieldState[] = def.fields
    .filter((f) => f.secret)
    .map((f) => {
      const savedMask = masked?.secrets?.[f.name] ?? null
      const keepable = configured && !modeChanged && Boolean(savedMask)
      return {
        name: f.name,
        required: !keepable,
        savedMask: keepable ? savedMask : null,
      }
    })

  return { modeChanged, showReplaceWarning: modeChanged, fields }
}

export interface UpsertBuild {
  body: Record<string, unknown>
  /** Required secret fields left empty — surfaced inline before/after the API round-trip. */
  missingSecrets: string[]
  /** List-field tokens that cannot be parsed; the panel refuses to save while any remain. */
  invalidCarriers: string[]
}

/** Build the POST body, omitting untouched secrets so same-mode saves keep them. */
export function buildUpsertBody(
  def: ProviderFormDef,
  masked: MaskedProviderSetting | null,
  form: ProviderFormState
): UpsertBuild {
  const body: Record<string, unknown> = {
    mode: form.mode,
    is_enabled: form.isEnabled,
  }
  const invalidCarriers: string[] = []

  for (const field of def.fields) {
    if (field.type === "boolean") {
      body[field.name] = Boolean(form.booleans[field.name])
      continue
    }
    if (field.type === "list") {
      const raw = asString(form.values[field.name])
      invalidCarriers.push(...findInvalidCarrierInput(raw, field.tokenPattern))
      const tokens = canonicalizeCarrierInput(raw, field.tokenPattern)
      // Omit rather than send `[]`: absent is the only shape byte-identical to
      // a row that never had the key, which is what makes "empty means all
      // carriers" true of a saved row and not just of a fresh one (spec A4).
      if (tokens.length > 0) {
        body[field.name] = tokens
      }
      continue
    }
    const value = asString(form.values[field.name]).trim()
    if (value.length > 0) {
      body[field.name] = value
    }
  }

  const secretState = deriveSecretState(def, masked, form.mode)
  const missingSecrets = secretState.fields
    .filter((f) => f.required && asString(form.values[f.name]).trim().length === 0)
    .map((f) => f.name)

  return { body, missingSecrets, invalidCarriers }
}

/**
 * Build the test-connection candidate: mode plus any values the admin entered.
 * An otherwise-empty form yields just `{ mode }`, so the backend tests the
 * stored credentials (spec "Test Connection").
 */
export function buildTestCandidate(
  def: ProviderFormDef,
  form: ProviderFormState
): Record<string, unknown> {
  const candidate: Record<string, unknown> = { mode: form.mode }

  for (const field of def.fields) {
    if (field.type === "boolean") {
      if (form.booleans[field.name]) {
        candidate[field.name] = true
      }
      continue
    }
    if (field.type === "list") {
      const tokens = canonicalizeCarrierInput(
        asString(form.values[field.name]),
        field.tokenPattern
      )
      if (tokens.length > 0) {
        candidate[field.name] = tokens
      }
      continue
    }
    const value = asString(form.values[field.name]).trim()
    if (value.length > 0) {
      candidate[field.name] = value
    }
  }

  return candidate
}
