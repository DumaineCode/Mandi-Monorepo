/**
 * Skydropx shipping categories (Standard / Express).
 *
 * Skydropx rates carry no category flag, and neither `days` nor substrings of
 * the service code classify them reliably: DHL `standard` and `express` both
 * report `days: 1` in sandbox, and FedEx `standard_overnight` is an overnight
 * service. The operator therefore lists explicit `carrier:service_code` tokens
 * per category in the Skydropx provider settings (for example `dhl:express`).
 *
 * Rules:
 * - Express keeps only rates on the Express list; an empty list quotes nothing.
 * - Standard keeps only rates on the Standard list when one is configured;
 *   otherwise every rate that is not Express (with nothing configured that is
 *   every rate, the behavior before categories existed).
 */

export const STANDARD_SERVICES_FIELD = "standardServiceCodes"
export const EXPRESS_SERVICES_FIELD = "expressServiceCodes"

export const SKYDROPX_STANDARD_OPTION_ID = "skydropx-standard"
export const SKYDROPX_EXPRESS_OPTION_ID = "skydropx-express"

export type ShippingCategory = "standard" | "express"

export interface CategoryLists {
  standard?: readonly string[]
  express?: readonly string[]
}

/** `carrier:service_code`, both halves lowercase `[a-z0-9_]`. */
export const SERVICE_TOKEN_PATTERN = /^[a-z0-9_]+:[a-z0-9_]+$/

export interface ServiceTokenViolation {
  index: number
  entry: string
  message: string
}

export function canonicalizeServiceTokens(tokens: readonly string[]): string[] {
  const unique = new Set<string>()
  for (const token of tokens) {
    const canonical = token.trim().toLowerCase()
    if (SERVICE_TOKEN_PATTERN.test(canonical)) {
      unique.add(canonical)
    }
  }
  return [...unique].sort()
}

/** Every malformed token at once, so one save diagnoses a whole bad paste. */
export function findServiceTokenViolations(
  tokens: readonly string[],
  field = "serviceCodes"
): ServiceTokenViolation[] {
  const violations: ServiceTokenViolation[] = []
  tokens.forEach((entry, index) => {
    if (!SERVICE_TOKEN_PATTERN.test(entry.trim().toLowerCase())) {
      violations.push({
        index,
        entry,
        message:
          `${field}[${index}] must be carrier:service_code using lowercase ` +
          `letters, digits or underscores (got "${entry}").`,
      })
    }
  })
  return violations
}

/** Trimmed CSV tokens that would be dropped, as typed. Blank entries are separators. */
export function findUnparseableServiceCsv(raw: string): string[] {
  return raw
    .split(",")
    .map((token) => token.trim())
    .filter(
      (token) =>
        token.length > 0 && !SERVICE_TOKEN_PATTERN.test(token.toLowerCase())
    )
}

/**
 * Read-time guard: a stored list is used only when it is byte-identical to its
 * canonical form. Anything else reads as unset, never as a repaired list.
 */
export function activeServiceList(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    return undefined
  }
  if (!value.every((entry) => typeof entry === "string")) {
    return undefined
  }
  const canonical = canonicalizeServiceTokens(value)
  const identical =
    canonical.length === value.length &&
    canonical.every((token, index) => token === value[index])
  return identical ? canonical : undefined
}

export function categoryForOption(optionId: unknown): ShippingCategory | undefined {
  if (optionId === SKYDROPX_STANDARD_OPTION_ID) {
    return "standard"
  }
  if (optionId === SKYDROPX_EXPRESS_OPTION_ID) {
    return "express"
  }
  return undefined
}

interface ClassifiableRate {
  provider_name: string
  provider_service_code?: string
}

const serviceKey = (rate: ClassifiableRate): string | undefined =>
  rate.provider_service_code
    ? `${String(rate.provider_name).toLowerCase()}:${rate.provider_service_code.toLowerCase()}`
    : undefined

export function keepRateForCategory(
  category: ShippingCategory,
  lists: CategoryLists
): (rate: ClassifiableRate) => boolean {
  const express = new Set(lists.express ?? [])
  const standard = lists.standard?.length ? new Set(lists.standard) : undefined

  if (category === "express") {
    return (rate) => {
      const key = serviceKey(rate)
      return key !== undefined && express.has(key)
    }
  }
  if (standard) {
    return (rate) => {
      const key = serviceKey(rate)
      return key !== undefined && standard.has(key)
    }
  }
  return (rate) => {
    const key = serviceKey(rate)
    return key === undefined || !express.has(key)
  }
}
