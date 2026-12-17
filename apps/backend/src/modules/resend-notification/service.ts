import { AbstractNotificationProviderService } from "@medusajs/framework/utils"
import type {
  Logger,
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types"
import { renderTemplate } from "./templates"

export const RESEND_API_URL = "https://api.resend.com/emails"

export type ResendNotificationOptions = {
  api_key?: string
  from?: string
}

type InjectedDependencies = {
  logger: Logger
}

/**
 * Email channel provider backed by the Resend REST API.
 *
 * Uses the platform `fetch` instead of the `resend` SDK: one POST is all the
 * SDK would do for us, and it keeps the backend free of a new dependency.
 *
 * Fail-safe like the other providers in this backend: with no API key or sender
 * configured it logs a warning and skips the send instead of throwing, so a
 * missing env var never breaks checkout — order completion does not depend on
 * an email being delivered.
 */
class ResendNotificationProviderService extends AbstractNotificationProviderService {
  static identifier = "notification-resend"

  protected readonly logger_: Logger
  protected readonly options_: ResendNotificationOptions

  constructor({ logger }: InjectedDependencies, options: ResendNotificationOptions) {
    super()
    this.logger_ = logger
    this.options_ = options ?? {}
  }

  async send(
    notification: ProviderSendNotificationDTO
  ): Promise<ProviderSendNotificationResultsDTO> {
    const apiKey = this.options_.api_key
    const from = notification.from || this.options_.from

    if (!apiKey || !from) {
      this.logger_.warn(
        `[resend] RESEND_API_KEY or RESEND_FROM_EMAIL is not set; skipped "${notification.template}" email to ${notification.to}`
      )
      return {}
    }

    const { subject, html } = renderTemplate(notification.template, notification.data)
    const replyTo = (notification.data as { reply_to?: string } | null)?.reply_to

    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [notification.to],
        subject,
        html,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    })

    if (!response.ok) {
      const body = await response.text().catch(() => "")
      throw new Error(
        `Resend rejected "${notification.template}" email (HTTP ${response.status}): ${body}`
      )
    }

    const result = (await response.json().catch(() => ({}))) as { id?: string }

    return { id: result.id }
  }
}

export default ResendNotificationProviderService
