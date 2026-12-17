/**
 * Unit tests for the pure Provider Settings form model (strict TDD, slice 4).
 *
 * This module holds ALL the non-trivial admin-UI logic (per-provider field
 * split, mode-toggle re-entry rules, request-body construction, test-connection
 * candidate building) so the `.tsx` components can stay thin and this behavior
 * is pinned without a browser. Zero React / SDK / `import.meta` imports here so
 * jest (swc, `.ts` only) can run it.
 */
import {
  PROVIDER_FORMS,
  PROVIDER_ORDER,
  initialFormState,
  deriveSecretState,
  buildUpsertBody,
  buildTestCandidate,
  type MaskedProviderSetting,
  type ProviderFormState,
} from "../form-model"

const masked = (
  over: Partial<MaskedProviderSetting> & { provider: string }
): MaskedProviderSetting => ({
  configured: false,
  mode: null,
  is_enabled: false,
  public_config: null,
  secrets: {},
  last_verified_at: null,
  updated_at: null,
  ...over,
})

describe("PROVIDER_FORMS field split", () => {
  it("declares the three providers in a stable order", () => {
    expect(PROVIDER_ORDER).toEqual(["openpay", "skydropx", "mercadopago"])
    for (const provider of PROVIDER_ORDER) {
      expect(PROVIDER_FORMS[provider].provider).toBe(provider)
      expect(PROVIDER_FORMS[provider].probeLabel).toEqual(expect.any(String))
    }
  })

  it("marks openpay privateKey/webhookUser/webhookPassword as secret, merchantId/publicKey as public", () => {
    const secrets = PROVIDER_FORMS.openpay.fields
      .filter((f) => f.secret)
      .map((f) => f.name)
      .sort()
    const publics = PROVIDER_FORMS.openpay.fields
      .filter((f) => !f.secret)
      .map((f) => f.name)
      .sort()
    expect(secrets).toEqual(["privateKey", "webhookPassword", "webhookUser"])
    expect(publics).toEqual(["merchantId", "publicKey"])
  })

  it("marks skydropx clientId/clientSecret secret and the PRO public fields (taxInclusive boolean)", () => {
    const def = PROVIDER_FORMS.skydropx
    expect(def.fields.filter((f) => f.secret).map((f) => f.name)).toEqual([
      "clientId",
      "clientSecret",
    ])
    // No legacy apiKey field remains.
    expect(def.fields.find((f) => f.name === "apiKey")).toBeUndefined()
    expect(def.fields.find((f) => f.name === "taxInclusive")?.type).toBe(
      "boolean"
    )
    expect(def.fields.find((f) => f.name === "baseUrl")?.optional).toBe(true)
    // New Carta Porte public text fields for MX label creation.
    const consignment = def.fields.find((f) => f.name === "consignmentNote")
    const packageType = def.fields.find((f) => f.name === "packageType")
    expect(consignment?.type).toBe("text")
    expect(consignment?.secret).toBe(false)
    expect(packageType?.type).toBe("text")
    expect(packageType?.secret).toBe(false)
  })

  /**
   * WARNING 4: `originEmail` is NOT a fallback like the other two — a stock
   * location has no email column, so it is the only possible source for the
   * `address_from.email` PRO requires, and the label layer hard-fails without it.
   * It is therefore marked required in the form while company/phone stay optional.
   * `origin-contract.unit.spec.ts` pins that split against the label guard itself.
   */
  it("exposes the skydropx origin contact settings as public text fields", () => {
    const def = PROVIDER_FORMS.skydropx
    for (const name of ["originEmail", "originCompany", "originPhone"]) {
      const field = def.fields.find((f) => f.name === name)
      expect(field?.type).toBe("text")
      expect(field?.secret).toBe(false)
    }
    expect(
      def.fields.find((f) => f.name === "originEmail")?.optional
    ).toBeFalsy()
    expect(def.fields.find((f) => f.name === "originCompany")?.optional).toBe(
      true
    )
    expect(def.fields.find((f) => f.name === "originPhone")?.optional).toBe(true)
  })

  it("marks mercadopago accessToken/webhookSecret secret and publicKey public", () => {
    const def = PROVIDER_FORMS.mercadopago
    expect(def.fields.filter((f) => f.secret).map((f) => f.name).sort()).toEqual(
      ["accessToken", "webhookSecret"]
    )
    expect(def.fields.filter((f) => !f.secret).map((f) => f.name)).toEqual([
      "publicKey",
    ])
  })
})

describe("initialFormState", () => {
  it("defaults an unconfigured provider to sandbox, enabled, empty values", () => {
    const state = initialFormState(PROVIDER_FORMS.openpay, null)
    expect(state.mode).toBe("sandbox")
    expect(state.isEnabled).toBe(true)
    expect(state.values.merchantId).toBe("")
    expect(state.values.privateKey).toBe("")
  })

  it("hydrates public fields and mode from a configured masked read, never plaintext secrets", () => {
    const state = initialFormState(
      PROVIDER_FORMS.openpay,
      masked({
        provider: "openpay",
        configured: true,
        mode: "production",
        is_enabled: true,
        public_config: { merchantId: "m_123", publicKey: "pk_live_9" },
        secrets: { privateKey: "••••abcd", webhookUser: "••••••••" },
      })
    )
    expect(state.mode).toBe("production")
    expect(state.isEnabled).toBe(true)
    expect(state.values.merchantId).toBe("m_123")
    expect(state.values.publicKey).toBe("pk_live_9")
    // Secrets are NEVER hydrated into editable inputs.
    expect(state.values.privateKey).toBe("")
    expect(state.values.webhookUser).toBe("")
  })

  it("hydrates skydropx taxInclusive boolean from public_config", () => {
    const state = initialFormState(
      PROVIDER_FORMS.skydropx,
      masked({
        provider: "skydropx",
        configured: true,
        mode: "sandbox",
        is_enabled: true,
        public_config: { originZip: "01000", taxInclusive: true },
      })
    )
    expect(state.values.originZip).toBe("01000")
    expect(state.booleans.taxInclusive).toBe(true)
  })
})

describe("deriveSecretState (Mode Toggle re-entry)", () => {
  const configuredSandbox = masked({
    provider: "openpay",
    configured: true,
    mode: "sandbox",
    is_enabled: true,
    public_config: { merchantId: "m_1", publicKey: "pk_1" },
    secrets: { privateKey: "••••abcd", webhookUser: "••••user", webhookPassword: "••••pass" },
  })

  it("keeps secrets optional and shows saved masks when the mode is unchanged", () => {
    const s = deriveSecretState(PROVIDER_FORMS.openpay, configuredSandbox, "sandbox")
    expect(s.modeChanged).toBe(false)
    expect(s.showReplaceWarning).toBe(false)
    const priv = s.fields.find((f) => f.name === "privateKey")!
    expect(priv.required).toBe(false)
    expect(priv.savedMask).toBe("••••abcd")
  })

  it("requires re-entry, clears saved masks and warns when the mode is switched", () => {
    const s = deriveSecretState(PROVIDER_FORMS.openpay, configuredSandbox, "production")
    expect(s.modeChanged).toBe(true)
    expect(s.showReplaceWarning).toBe(true)
    for (const f of s.fields) {
      expect(f.required).toBe(true)
      expect(f.savedMask).toBeNull()
    }
  })

  it("requires all secrets and warns nothing for an unconfigured provider", () => {
    const s = deriveSecretState(PROVIDER_FORMS.openpay, null, "sandbox")
    expect(s.modeChanged).toBe(false)
    expect(s.showReplaceWarning).toBe(false)
    expect(s.fields.every((f) => f.required && f.savedMask === null)).toBe(true)
  })
})

describe("buildUpsertBody", () => {
  const enter = (
    over: Partial<ProviderFormState> = {}
  ): ProviderFormState => ({
    mode: over.mode ?? "sandbox",
    isEnabled: over.isEnabled ?? true,
    values: {
      merchantId: "m_1",
      publicKey: "pk_1",
      privateKey: "",
      webhookUser: "",
      webhookPassword: "",
      ...over.values,
    },
    booleans: over.booleans ?? {},
  })

  it("includes every field when configuring a fresh provider", () => {
    const form = enter({
      values: {
        merchantId: "m_1",
        publicKey: "pk_1",
        privateKey: "sk_test_abcd",
        webhookUser: "wu",
        webhookPassword: "wp",
      },
    })
    const { body, missingSecrets } = buildUpsertBody(
      PROVIDER_FORMS.openpay,
      null,
      form
    )
    expect(missingSecrets).toEqual([])
    expect(body).toMatchObject({
      mode: "sandbox",
      is_enabled: true,
      merchantId: "m_1",
      publicKey: "pk_1",
      privateKey: "sk_test_abcd",
      webhookUser: "wu",
      webhookPassword: "wp",
    })
  })

  it("omits untouched secrets on a same-mode save (keep-existing)", () => {
    const configured = masked({
      provider: "openpay",
      configured: true,
      mode: "sandbox",
      is_enabled: true,
      public_config: { merchantId: "m_1", publicKey: "pk_1" },
      secrets: { privateKey: "••••abcd", webhookUser: "••••user", webhookPassword: "••••pass" },
    })
    const form = enter()
    const { body, missingSecrets } = buildUpsertBody(
      PROVIDER_FORMS.openpay,
      configured,
      form
    )
    expect(missingSecrets).toEqual([])
    expect(body).not.toHaveProperty("privateKey")
    expect(body).not.toHaveProperty("webhookUser")
    expect(body.merchantId).toBe("m_1")
  })

  it("reports missing secrets when switching mode without re-entry", () => {
    const configured = masked({
      provider: "openpay",
      configured: true,
      mode: "sandbox",
      is_enabled: true,
      public_config: { merchantId: "m_1", publicKey: "pk_1" },
      secrets: { privateKey: "••••abcd", webhookUser: "••••user", webhookPassword: "••••pass" },
    })
    const form = enter({ mode: "production" })
    const { missingSecrets } = buildUpsertBody(
      PROVIDER_FORMS.openpay,
      configured,
      form
    )
    expect(missingSecrets.sort()).toEqual([
      "privateKey",
      "webhookPassword",
      "webhookUser",
    ])
  })

  it("includes re-entered secrets on a mode switch and clears the missing list", () => {
    const configured = masked({
      provider: "openpay",
      configured: true,
      mode: "sandbox",
      is_enabled: true,
      public_config: { merchantId: "m_1", publicKey: "pk_1" },
      secrets: { privateKey: "••••abcd", webhookUser: "••••user", webhookPassword: "••••pass" },
    })
    const form = enter({
      mode: "production",
      values: {
        merchantId: "m_1",
        publicKey: "pk_1",
        privateKey: "sk_live_z",
        webhookUser: "wu2",
        webhookPassword: "wp2",
      },
    })
    const { body, missingSecrets } = buildUpsertBody(
      PROVIDER_FORMS.openpay,
      configured,
      form
    )
    expect(missingSecrets).toEqual([])
    expect(body).toMatchObject({
      mode: "production",
      privateKey: "sk_live_z",
      webhookUser: "wu2",
      webhookPassword: "wp2",
    })
  })

  it("round-trips the two skydropx secrets + public fields and omits empty optional baseUrl", () => {
    const form: ProviderFormState = {
      mode: "sandbox",
      isEnabled: true,
      values: {
        originZip: "01000",
        baseUrl: "",
        clientId: "cid_abc",
        clientSecret: "csecret_abcdefgh",
        consignmentNote: "31181701",
        packageType: "4G",
      },
      booleans: { taxInclusive: true },
    }
    const { body } = buildUpsertBody(PROVIDER_FORMS.skydropx, null, form)
    expect(body.taxInclusive).toBe(true)
    expect(body).not.toHaveProperty("baseUrl")
    expect(body).not.toHaveProperty("apiKey")
    expect(body.originZip).toBe("01000")
    expect(body.clientId).toBe("cid_abc")
    expect(body.clientSecret).toBe("csecret_abcdefgh")
    expect(body.consignmentNote).toBe("31181701")
    expect(body.packageType).toBe("4G")
  })
})

describe("buildTestCandidate", () => {
  it("returns entered values plus mode, omitting empty fields", () => {
    const form: ProviderFormState = {
      mode: "production",
      isEnabled: true,
      values: { merchantId: "m_9", publicKey: "pk_9", privateKey: "sk_9", webhookUser: "", webhookPassword: "" },
      booleans: {},
    }
    const candidate = buildTestCandidate(PROVIDER_FORMS.openpay, form)
    expect(candidate).toEqual({
      mode: "production",
      merchantId: "m_9",
      publicKey: "pk_9",
      privateKey: "sk_9",
    })
  })

  it("returns just the mode when nothing was entered (tests stored credentials)", () => {
    const form: ProviderFormState = {
      mode: "sandbox",
      isEnabled: true,
      values: { merchantId: "", publicKey: "", privateKey: "", webhookUser: "", webhookPassword: "" },
      booleans: {},
    }
    const candidate = buildTestCandidate(PROVIDER_FORMS.openpay, form)
    expect(candidate).toEqual({ mode: "sandbox" })
  })
})

/**
 * Slice C — the ADMIN half of the carrier allowlist (specs A3, A4, A6).
 *
 * `components/provider-panel.tsx` is `.tsx`, and `jest.config.js` does not list
 * `tsx` in `moduleFileExtensions`, so the panel is structurally uncollectable by
 * this runner — not "hard to test", invisible. Every property the panel reads
 * off the field definition is therefore asserted HERE, because this is the only
 * place it can be asserted at all. Rendering itself stays MANUAL QA (TC11).
 *
 * Carrier tokens appear in this file as test data. That is explicitly permitted
 * by R11, which forbids a carrier VOCABULARY in production source (constants,
 * enums, unions, validation sets, option lists) — not the characters existing.
 */
describe("skydropx carrier allowlist field (slice C)", () => {
  const field = PROVIDER_FORMS.skydropx.fields.find(
    (f) => f.name === "allowedCarriers"
  )

  /** A complete skydropx form with the allowlist input carrying `entered`. */
  const skydropxForm = (entered: string): ProviderFormState => ({
    mode: "sandbox",
    isEnabled: true,
    values: {
      originZip: "01000",
      originEmail: "ops@mandi.mx",
      clientId: "cid_abc",
      clientSecret: "csecret_abcdefgh",
      allowedCarriers: entered,
    },
    booleans: { taxInclusive: false },
  })

  /**
   * D13 — the panel computes `required = field.secret ? … : !field.optional`.
   * Without `optional: true` it renders a required `*` on a field whose whole
   * semantic is "empty means all carriers", so an operator either invents a
   * value he does not want — restricting his own checkout by accident — or
   * concludes the form is broken.
   */
  it("declares the allowlist as an optional, public, list-typed field", () => {
    expect(field).toBeDefined()
    expect(field?.type).toBe("list")
    expect(field?.secret).toBe(false)
    expect(field?.optional).toBe(true)
  })

  it("canonicalises the entered CSV into a sorted, de-duplicated, lowercase list on save", () => {
    const { body } = buildUpsertBody(
      PROVIDER_FORMS.skydropx,
      null,
      skydropxForm("DHL, dhl , Fedex,,estafeta")
    )

    expect(body.allowedCarriers).toEqual(["dhl", "estafeta", "fedex"])
  })

  it("canonicalises the same CSV identically on the test-connection candidate", () => {
    const candidate = buildTestCandidate(
      PROVIDER_FORMS.skydropx,
      skydropxForm("DHL, dhl , Fedex,,estafeta")
    )

    expect(candidate.allowedCarriers).toEqual(["dhl", "estafeta", "fedex"])
  })

  it("reports every token it cannot parse instead of dropping it silently", () => {
    const { invalidCarriers } = buildUpsertBody(
      PROVIDER_FORMS.skydropx,
      null,
      skydropxForm("dhl, paquete express, j&t,, Paquete-Express")
    )

    expect(invalidCarriers).toEqual(["paquete express", "j&t", "Paquete-Express"])
  })

  it("reports no invalid tokens for a valid or blank list", () => {
    const valid = buildUpsertBody(PROVIDER_FORMS.skydropx, null, skydropxForm("DHL, fedex"))
    const blank = buildUpsertBody(PROVIDER_FORMS.skydropx, null, skydropxForm(" , "))

    expect(valid.invalidCarriers).toEqual([])
    expect(blank.invalidCarriers).toEqual([])
  })

  /**
   * Spec A4: absent is the only shape byte-identical to a row that never had the
   * key, so a blank field must omit it rather than send `[]`.
   */
  it("omits the key entirely when nothing survives canonicalisation", () => {
    const { body } = buildUpsertBody(
      PROVIDER_FORMS.skydropx,
      null,
      skydropxForm(" , , ")
    )
    const candidate = buildTestCandidate(PROVIDER_FORMS.skydropx, skydropxForm(""))

    expect(body).not.toHaveProperty("allowedCarriers")
    expect(candidate).not.toHaveProperty("allowedCarriers")
  })

  it("hydrates a stored array back into an editable display CSV that re-saves unchanged", () => {
    const state = initialFormState(
      PROVIDER_FORMS.skydropx,
      masked({
        provider: "skydropx",
        configured: true,
        mode: "sandbox",
        is_enabled: true,
        public_config: {
          originZip: "01000",
          allowedCarriers: ["dhl", "estafeta", "fedex"],
        },
      })
    )

    expect(state.values.allowedCarriers).toBe("dhl, estafeta, fedex")

    // Round trip: what the panel displays must re-save to the same stored value,
    // or every no-op save would churn the credential fingerprint.
    const { body } = buildUpsertBody(
      PROVIDER_FORMS.skydropx,
      null,
      skydropxForm(state.values.allowedCarriers)
    )
    expect(body.allowedCarriers).toEqual(["dhl", "estafeta", "fedex"])
  })

  it("shows an empty string, never undefined, when nothing is stored", () => {
    // `undefined` would flip the panel's controlled `<Input value>` to
    // uncontrolled on first render — a React warning and a field that silently
    // stops tracking state.
    const state = initialFormState(PROVIDER_FORMS.skydropx, null)

    expect(state.values.allowedCarriers).toBe("")
  })

  /**
   * Spec A6 semantics 1–4, plus 5–6 as CORRECTED by design §9.8 against the
   * measurement. The original spec wording ("a bad token silently produces zero
   * rates") described the opposite of C1 Q5: Skydropx applies partial tolerance.
   */
  describe("helper text", () => {
    const help = (): string => field?.helpText ?? ""

    it("states the four original semantics", () => {
      expect(help()).toMatch(/cotización del checkout y a la compra de guías/i) // 1
      expect(help()).toMatch(/no se compra la guía/i) // 2
      expect(help()).not.toMatch(/no se ven afectadas/i)
      expect(help()).toMatch(/caracteres no válidos[\s\S]*no se guarda/i)
      expect(help()).toMatch(/minúsculas/i) // 3
      expect(help()).toMatch(/sin espacios/i) // 3
      expect(help()).toMatch(/vac[íi]o[\s\S]*todas las paqueterías/i) // 4
    })

    it("describes the measured silent drop — semantic 5", () => {
      expect(help()).toMatch(/se ignora/i)
      expect(help()).toMatch(/deja de aparecer/i)
      expect(help()).toMatch(/silenciosa/i)
    })

    it("scopes the zero-rate outcome to every token being unrecognised — semantic 6", () => {
      expect(help()).toMatch(/si todos los nombres de la lista son inválidos/i)
      expect(help()).toMatch(/sin tarifas/i)
    })

    /**
     * The NEGATIVE assertion §9.8 requires. Every positive assertion above is
     * also satisfied by the r1 wording — "un nombre mal escrito … se queda sin
     * tarifas" — which points the merchant at an outage that never arrives and
     * away from the leak that does. Only this test rejects it.
     */
    it("does NOT claim that one bad name produces zero rates", () => {
      const zeroRateSentences = help()
        .split(/(?<=\.)\s+/)
        .filter((sentence) => /sin tarifas|ninguna tarifa/i.test(sentence))

      expect(zeroRateSentences).toHaveLength(1)
      expect(zeroRateSentences[0]).toMatch(/todos/i)
      expect(zeroRateSentences[0]).not.toMatch(/mal escrito/i)
    })

    /**
     * R11 / spec A6: the copy MAY name carriers, but only as a labelled example
     * — never as a set the operator could read as authoritative or exhaustive.
     */
    it("names carrier tokens only inside the example clause", () => {
      const text = help()
      const marker = text.indexOf("Ejemplo:")
      expect(marker).toBeGreaterThan(-1)

      const beforeExample = text.slice(0, marker).toLowerCase()
      for (const token of ["dhl", "fedex", "estafeta"]) {
        expect(beforeExample).not.toContain(token)
      }
      // ...and the example clause DOES name them, so the loop above is not
      // passing merely because the copy names no carrier anywhere.
      expect(text.slice(marker)).toContain("dhl")
    })
  })
})

describe("skydropx shipping category fields", () => {
  const form = (standard: string, express: string): ProviderFormState => ({
    mode: "sandbox",
    isEnabled: true,
    values: {
      originZip: "01000",
      originEmail: "ops@mandi.mx",
      clientId: "cid_abc",
      clientSecret: "csecret_abcdefgh",
      allowedCarriers: "",
      standardServiceCodes: standard,
      expressServiceCodes: express,
    },
    booleans: { taxInclusive: false },
  })

  it.each(["standardServiceCodes", "expressServiceCodes"])(
    "declares %s as an optional, public list field",
    (name) => {
      const field = PROVIDER_FORMS.skydropx.fields.find((f) => f.name === name)
      expect(field?.type).toBe("list")
      expect(field?.secret).toBe(false)
      expect(field?.optional).toBe(true)
    }
  )

  it("canonicalises carrier:service_code tokens on save", () => {
    const { body, invalidCarriers } = buildUpsertBody(
      PROVIDER_FORMS.skydropx,
      null,
      form("DHL:Standard", " FedEx:Standard_Overnight , dhl:express")
    )

    expect(body.standardServiceCodes).toEqual(["dhl:standard"])
    expect(body.expressServiceCodes).toEqual(["dhl:express", "fedex:standard_overnight"])
    expect(invalidCarriers).toEqual([])
  })

  it("reports tokens without a carrier:service_code shape instead of dropping them", () => {
    const { invalidCarriers } = buildUpsertBody(
      PROVIDER_FORMS.skydropx,
      null,
      form("dhl", "dhl express, fedex:standard_overnight")
    )

    expect(invalidCarriers).toEqual(["dhl", "dhl express"])
  })

  it("omits both keys when left blank", () => {
    const { body } = buildUpsertBody(PROVIDER_FORMS.skydropx, null, form("", " , "))

    expect(body).not.toHaveProperty("standardServiceCodes")
    expect(body).not.toHaveProperty("expressServiceCodes")
  })
})
