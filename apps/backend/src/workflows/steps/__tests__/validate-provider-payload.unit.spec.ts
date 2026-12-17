/**
 * Task 2.1 (RED) — validate-provider-payload pure validation.
 *
 * Covers spec "Admin Settings API" (partial save rejected, descriptive error
 * naming the field, nothing persisted — validation is the first workflow step)
 * and spec "Mode Toggle" (mode switch without re-entered secrets rejected).
 */
import { MedusaError } from "@medusajs/framework/utils"

import {
  PROVIDER_PUBLIC_FIELDS,
  PROVIDER_SECRET_FIELDS,
  validateProviderPayload,
  type ExistingSettingSnapshot,
} from "../validate-provider-payload"

const fullOpenpayBody = {
  mode: "sandbox",
  merchantId: "m_test_123",
  publicKey: "pk_test_public",
  privateKey: "sk_secret_12345678",
  webhookUser: "hook",
  webhookPassword: "hook-pass-9123",
}

const allSetHints = (provider: string) =>
  Object.fromEntries(
    PROVIDER_SECRET_FIELDS[provider].map((field) => [
      field,
      { last4: "1234", set: true as const },
    ])
  )

describe("validateProviderPayload", () => {
  it("accepts a complete openpay payload and splits public/secret fields", () => {
    const result = validateProviderPayload("openpay", fullOpenpayBody, null)

    expect(result.provider).toBe("openpay")
    expect(result.mode).toBe("sandbox")
    expect(result.isEnabled).toBe(true)
    expect(result.publicConfig).toEqual({
      merchantId: "m_test_123",
      publicKey: "pk_test_public",
    })
    expect(result.secrets).toEqual({
      privateKey: "sk_secret_12345678",
      webhookUser: "hook",
      webhookPassword: "hook-pass-9123",
    })
    expect(result.retainedSecretFields).toEqual([])
  })

  it("rejects an unknown provider naming it", () => {
    expect(() =>
      validateProviderPayload("stripe", fullOpenpayBody, null)
    ).toThrow(/stripe/)
  })

  it("rejects a fresh save missing a required secret, naming the field", () => {
    const { webhookPassword: _omit, ...body } = fullOpenpayBody

    expect(() => validateProviderPayload("openpay", body, null)).toThrow(
      /webhookPassword/
    )
  })

  it("rejects a missing required non-secret field, naming it", () => {
    const { merchantId: _omit, ...body } = fullOpenpayBody

    expect(() => validateProviderPayload("openpay", body, null)).toThrow(
      /merchantId/
    )
  })

  it("rejects an invalid mode value", () => {
    expect(() =>
      validateProviderPayload(
        "openpay",
        { ...fullOpenpayBody, mode: "staging" },
        null
      )
    ).toThrow(/mode/)
  })

  it("throws MedusaError of type INVALID_DATA on validation failures", () => {
    let caught: unknown
    try {
      validateProviderPayload("openpay", { mode: "sandbox" }, null)
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(MedusaError)
    expect((caught as MedusaError).type).toBe(MedusaError.Types.INVALID_DATA)
  })

  it("keeps omitted secrets when a same-mode row exists with the hint set", () => {
    const existing: ExistingSettingSnapshot = {
      mode: "sandbox",
      secret_hints: allSetHints("openpay"),
    }
    const body = {
      mode: "sandbox",
      merchantId: "m_test_123",
      publicKey: "pk_test_public",
      privateKey: "sk_rotated_87654321",
    }

    const result = validateProviderPayload("openpay", body, existing)

    expect(result.secrets).toEqual({ privateKey: "sk_rotated_87654321" })
    expect([...result.retainedSecretFields].sort()).toEqual([
      "webhookPassword",
      "webhookUser",
    ])
  })

  it("rejects a mode switch without re-entered secrets (spec Mode Toggle)", () => {
    const existing: ExistingSettingSnapshot = {
      mode: "sandbox",
      secret_hints: allSetHints("openpay"),
    }
    const body = {
      mode: "production",
      merchantId: "m_test_123",
      publicKey: "pk_test_public",
    }

    expect(() => validateProviderPayload("openpay", body, existing)).toThrow(
      /privateKey/
    )
  })

  it("accepts a mode switch when all secrets are re-entered", () => {
    const existing: ExistingSettingSnapshot = {
      mode: "sandbox",
      secret_hints: allSetHints("openpay"),
    }

    const result = validateProviderPayload(
      "openpay",
      { ...fullOpenpayBody, mode: "production" },
      existing
    )

    expect(result.mode).toBe("production")
    expect(result.retainedSecretFields).toEqual([])
  })

  it("classifies skydropx fields as two secrets + PRO public fields", () => {
    expect(PROVIDER_SECRET_FIELDS.skydropx).toEqual(["clientId", "clientSecret"])
    expect(PROVIDER_PUBLIC_FIELDS.skydropx).toEqual([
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
    ])
    // The allowlist is non-secret: a secret field is made mandatory again on
    // every mode switch, which would break saves for every merchant who never
    // sets one (spec A1).
    expect(PROVIDER_SECRET_FIELDS.skydropx).not.toContain("allowedCarriers")
    // Legacy single-secret apiKey is no longer a skydropx field anywhere.
    expect(PROVIDER_SECRET_FIELDS.skydropx).not.toContain("apiKey")
    expect(PROVIDER_PUBLIC_FIELDS.skydropx).not.toContain("apiKey")
  })

  it("accepts a complete two-secret skydropx payload with the new public fields", () => {
    const result = validateProviderPayload(
      "skydropx",
      {
        mode: "production",
        originZip: "64000",
        clientId: "sd_client_1234",
        clientSecret: "sd_secret_12345678",
        consignmentNote: "31181701",
        packageType: "4G",
      },
      null
    )

    expect(result.publicConfig).toEqual({
      originZip: "64000",
      consignmentNote: "31181701",
      packageType: "4G",
    })
    expect(result.secrets).toEqual({
      clientId: "sd_client_1234",
      clientSecret: "sd_secret_12345678",
    })
  })

  it("rejects a fresh skydropx save without originZip or the two secrets", () => {
    expect(() =>
      validateProviderPayload("skydropx", { mode: "production" }, null)
    ).toThrow(/originZip/)
    expect(() =>
      validateProviderPayload(
        "skydropx",
        { mode: "production", originZip: "64000" },
        null
      )
    ).toThrow(/clientId/)
  })

  it("keeps the omitted skydropx secret on a same-mode partial update (S1-T1: one of two)", () => {
    const existing: ExistingSettingSnapshot = {
      mode: "production",
      secret_hints: {
        clientId: { last4: "1234", set: true },
        clientSecret: { last4: "5678", set: true },
      },
    }

    const result = validateProviderPayload(
      "skydropx",
      {
        mode: "production",
        originZip: "64000",
        clientSecret: "sd_secret_rotated_9012",
      },
      existing
    )

    // Only the re-entered secret is new; the untouched one is retained (kept).
    expect(result.secrets).toEqual({ clientSecret: "sd_secret_rotated_9012" })
    expect(result.retainedSecretFields).toEqual(["clientId"])
  })

  it("does not treat apiKey as a valid skydropx secret", () => {
    // apiKey is unknown to the schema (stripped) → the two secrets are still missing.
    expect(() =>
      validateProviderPayload(
        "skydropx",
        { mode: "production", originZip: "64000", apiKey: "sd_key_12345678" },
        null
      )
    ).toThrow(/clientId/)
  })

  it("rejects a non-skydropx baseUrl on save (SSRF write-path guard, design D1)", () => {
    expect(() =>
      validateProviderPayload(
        "skydropx",
        {
          mode: "production",
          originZip: "64000",
          clientId: "sd_client_1234",
          clientSecret: "sd_secret_12345678",
          baseUrl: "https://evil.example.com/api/v1",
        },
        null
      )
    ).toThrow(/skydropx\.com|base url/i)
  })

  /**
   * `stock_location_address` has no email column and its company/phone are often
   * blank, but Skydropx PRO marks name/company/phone/email as required on
   * `address_from` — so these are public-config fallbacks (design §4.1).
   */
  it("stores the skydropx origin contact fallbacks in public_config", () => {
    const result = validateProviderPayload(
      "skydropx",
      {
        mode: "sandbox",
        originZip: "57100",
        clientId: "sd_client_1234",
        clientSecret: "sd_secret_12345678",
        originEmail: "ops@mandi.mx",
        originCompany: "Mandi",
        originPhone: "5555555555",
      },
      null
    )

    expect(result.publicConfig).toMatchObject({
      originEmail: "ops@mandi.mx",
      originCompany: "Mandi",
      originPhone: "5555555555",
    })
    // Contact fallbacks are NOT secrets.
    expect(result.secrets).toEqual({
      clientId: "sd_client_1234",
      clientSecret: "sd_secret_12345678",
    })
  })

  it("rejects a malformed skydropx originEmail", () => {
    expect(() =>
      validateProviderPayload(
        "skydropx",
        {
          mode: "sandbox",
          originZip: "57100",
          clientId: "sd_client_1234",
          clientSecret: "sd_secret_12345678",
          originEmail: "not-an-email",
        },
        null
      )
    ).toThrow(/originEmail/)
  })

  it("accepts an allowlisted PRO baseUrl on save", () => {
    const result = validateProviderPayload(
      "skydropx",
      {
        mode: "production",
        originZip: "64000",
        clientId: "sd_client_1234",
        clientSecret: "sd_secret_12345678",
        baseUrl: "https://api-pro.skydropx.com/api/v1",
      },
      null
    )

    expect(result.publicConfig.baseUrl).toBe(
      "https://api-pro.skydropx.com/api/v1"
    )
  })

  it("accepts a complete mercadopago payload", () => {
    const result = validateProviderPayload(
      "mercadopago",
      {
        mode: "sandbox",
        publicKey: "APP_USR-public",
        accessToken: "APP_USR-token-123",
        webhookSecret: "whsec_12345678",
      },
      null
    )

    expect(result.publicConfig).toEqual({ publicKey: "APP_USR-public" })
    expect(Object.keys(result.secrets).sort()).toEqual([
      "accessToken",
      "webhookSecret",
    ])
  })

  /**
   * TA2 — carrier allowlist (spec A2/A3/A4).
   *
   * Skydropx matching is exact-string, lowercase-only and untrimmed
   * (`MEASURED` C1 Q3: every malformed token returns HTTP 201 with an empty
   * rates array in ~0.4s). A malformed token is therefore a silent, fast,
   * error-free checkout outage — format validation is a hard requirement, and
   * the rejection has to name the entry and the rule so one save diagnoses it.
   */
  describe("skydropx shipping category service codes", () => {
    const body = (extra: Record<string, unknown>) => ({
      mode: "production",
      originZip: "64000",
      clientId: "sd_client_1234",
      clientSecret: "sd_secret_12345678",
      ...extra,
    })

    it.each(["standardServiceCodes", "expressServiceCodes"])(
      "stores %s canonical: lowercase, trimmed, de-duplicated and sorted",
      (field) => {
        const result = validateProviderPayload(
          "skydropx",
          body({ [field]: [" FedEx:Standard_Overnight ", "dhl:express", "dhl:express"] }),
          null
        )

        expect(result.publicConfig[field]).toEqual([
          "dhl:express",
          "fedex:standard_overnight",
        ])
      }
    )

    it.each(["standardServiceCodes", "expressServiceCodes"])(
      "rejects %s tokens without a carrier:service_code shape, naming each one",
      (field) => {
        expect(() =>
          validateProviderPayload("skydropx", body({ [field]: ["dhl express", "dhl:express", "fedex"] }), null)
        ).toThrow(/dhl express[\s\S]*fedex/)
      }
    )

    it("drops an empty list instead of storing []", () => {
      const result = validateProviderPayload(
        "skydropx",
        body({ expressServiceCodes: [] }),
        null
      )

      expect(result.publicConfig).not.toHaveProperty("expressServiceCodes")
    })
  })

  describe("skydropx allowedCarriers", () => {
    const skydropxBody = (allowedCarriers?: unknown) => ({
      mode: "production",
      originZip: "64000",
      clientId: "sd_client_1234",
      clientSecret: "sd_secret_12345678",
      ...(allowedCarriers === undefined ? {} : { allowedCarriers }),
    })

    const rejectionFor = (allowedCarriers: unknown): string => {
      try {
        validateProviderPayload("skydropx", skydropxBody(allowedCarriers), null)
      } catch (error) {
        return String((error as MedusaError).message)
      }
      throw new Error(
        `Expected ${JSON.stringify(allowedCarriers)} to be rejected, but the save succeeded.`
      )
    }

    it.each([
      ["uppercase", ["DHL"], "DHL", /lowercase/i],
      ["mixed case", ["dhl", "Fedex"], "Fedex", /lowercase/i],
      ["untrimmed", [" dhl "], "allowedCarriers[0]", /whitespace/i],
      ["empty-string", ["dhl", ""], "allowedCarriers[1]", /empty/i],
      ["duplicate", ["dhl", "dhl"], "dhl", /duplicate/i],
      // Proves the charset rule reaches the ENFORCEMENT boundary, not just the
      // pure function — the confusable matrix itself lives in the lib spec.
      ["zero-width space", ["dhl\u200b"], "\\u200b", /only lowercase/i],
    ])("rejects a %s token, naming the entry and the rule", (
      _label,
      tokens,
      named,
      rulePattern
    ) => {
      const message = rejectionFor(tokens)

      expect(message).toContain(named as string)
      expect(message).toMatch(rulePattern as RegExp)
    })

    it("reports EVERY violation of a hostile paste in one save (D8)", () => {
      const message = rejectionFor(["DHL", " fedex ", "", "dhl", "dhl"])

      expect(message).toMatch(/lowercase/i)
      expect(message).toMatch(/whitespace/i)
      expect(message).toMatch(/empty/i)
      expect(message).toMatch(/duplicate/i)
    })

    it("throws INVALID_DATA for a malformed allowlist, like every other rule", () => {
      let caught: unknown
      try {
        validateProviderPayload("skydropx", skydropxBody(["DHL"]), null)
      } catch (error) {
        caught = error
      }

      expect(caught).toBeInstanceOf(MedusaError)
      expect((caught as MedusaError).type).toBe(MedusaError.Types.INVALID_DATA)
    })

    it("accepts the merchant's canonical list and persists it", () => {
      const result = validateProviderPayload(
        "skydropx",
        skydropxBody(["dhl", "estafeta", "fedex"]),
        null
      )

      expect(result.publicConfig.allowedCarriers).toEqual([
        "dhl",
        "estafeta",
        "fedex",
      ])
      // Non-secret: it never enters the encrypted envelope (spec A1).
      expect(result.secrets).toEqual({
        clientId: "sd_client_1234",
        clientSecret: "sd_secret_12345678",
      })
    })

    /**
     * Ordering is normalised, never policed — a `curl` or seed writer must not
     * be able to 400 on a correct list (spec A3). Canonical order is
     * correctness, not cosmetics: `credentialFingerprint` hashes array values in
     * order, so two logically identical lists would fragment the client cache.
     */
    it("stores an unsorted list sorted, rather than rejecting it", () => {
      const result = validateProviderPayload(
        "skydropx",
        skydropxBody(["fedex", "dhl", "estafeta"]),
        null
      )

      expect(result.publicConfig.allowedCarriers).toEqual([
        "dhl",
        "estafeta",
        "fedex",
      ])
    })

    it("writes NO key when the client clears the field with [] (spec A4)", () => {
      const result = validateProviderPayload("skydropx", skydropxBody([]), null)

      expect(result.publicConfig).not.toHaveProperty("allowedCarriers")
      // Non-vacuous: the projection ran and produced the other public fields.
      expect(result.publicConfig).toMatchObject({ originZip: "64000" })
    })

    it("writes NO key when the field is omitted entirely", () => {
      const result = validateProviderPayload("skydropx", skydropxBody(), null)

      expect(result.publicConfig).not.toHaveProperty("allowedCarriers")
      expect(result.publicConfig).toMatchObject({ originZip: "64000" })
    })

    /**
     * Spec A1 scenario 2: the allowlist is NOT a secret, so a mode switch —
     * which does force every secret to be re-entered — must not force the
     * allowlist to be re-entered too.
     */
    it("lets a mode switch succeed without the allowlist being re-entered", () => {
      const existing = {
        mode: "sandbox",
        secret_hints: {
          clientId: { last4: "1234", set: true as const },
          clientSecret: { last4: "5678", set: true as const },
        },
      }

      const result = validateProviderPayload(
        "skydropx",
        skydropxBody(),
        existing
      )

      expect(result.mode).toBe("production")
      expect(result.publicConfig).not.toHaveProperty("allowedCarriers")
      expect(result.retainedSecretFields).toEqual([])
    })

    it("rejects a non-array allowlist at the schema level", () => {
      expect(() =>
        validateProviderPayload("skydropx", skydropxBody("dhl"), null)
      ).toThrow(/allowedCarriers/)
    })
  })

  it("honours is_enabled=false in the payload", () => {
    const result = validateProviderPayload(
      "openpay",
      { ...fullOpenpayBody, is_enabled: false },
      null
    )

    expect(result.isEnabled).toBe(false)
  })
})
