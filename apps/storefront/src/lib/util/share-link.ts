type ShareData = { title: string; url: string }

// Structural subset of `Navigator`: both APIs can be missing at runtime
// (desktop browsers, insecure contexts) even though the DOM types say otherwise.
type ShareNavigator = {
  share?: (data: ShareData) => Promise<void>
  clipboard?: { writeText: (text: string) => Promise<void> }
}

export type ShareResult = "shared" | "cancelled" | "copied" | "failed"

/** Opens the native share sheet, falling back to copying the link. */
export async function shareLink(
  data: ShareData,
  nav: ShareNavigator
): Promise<ShareResult> {
  if (nav.share) {
    try {
      await nav.share(data)
      return "shared"
    } catch (error) {
      // Closing the sheet is a choice, not a failure: do not copy behind it.
      if ((error as Error | undefined)?.name === "AbortError") {
        return "cancelled"
      }
    }
  }

  if (!nav.clipboard) return "failed"

  try {
    await nav.clipboard.writeText(data.url)
    return "copied"
  } catch {
    return "failed"
  }
}
