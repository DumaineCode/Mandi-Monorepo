import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import ResendNotificationProviderService from "./service"

/**
 * Resend email notification provider. Registered from medusa-config.ts with
 * id "resend" on the "email" channel.
 */
export default ModuleProvider(Modules.NOTIFICATION, {
  services: [ResendNotificationProviderService],
})
