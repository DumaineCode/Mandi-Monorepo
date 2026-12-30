import { describe, expect, it, vi } from "vitest"

import { shareLink } from "./share-link"

const data = { title: "Vaso", url: "https://mandi.test/mx/products/vaso" }
const named = (name: string) => Object.assign(new Error(name), { name })

describe("shareLink", () => {
  it("opens the native share sheet when available, without copying", async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const writeText = vi.fn()

    expect(await shareLink(data, { share, clipboard: { writeText } })).toBe(
      "shared"
    )
    expect(share).toHaveBeenCalledWith(data)
    expect(writeText).not.toHaveBeenCalled()
  })

  it("does not copy or report an error when the shopper closes the sheet", async () => {
    const share = vi.fn().mockRejectedValue(named("AbortError"))
    const writeText = vi.fn()

    expect(await shareLink(data, { share, clipboard: { writeText } })).toBe(
      "cancelled"
    )
    expect(writeText).not.toHaveBeenCalled()
  })

  it("copies the link when native share is missing or fails", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const share = vi.fn().mockRejectedValue(named("NotAllowedError"))

    expect(await shareLink(data, { clipboard: { writeText } })).toBe("copied")
    expect(await shareLink(data, { share, clipboard: { writeText } })).toBe(
      "copied"
    )
    expect(writeText).toHaveBeenCalledTimes(2)
    expect(writeText).toHaveBeenCalledWith(data.url)
  })

  it("reports failure when nothing works", async () => {
    const writeText = vi.fn().mockRejectedValue(named("NotAllowedError"))

    expect(await shareLink(data, { clipboard: { writeText } })).toBe("failed")
    // `navigator.clipboard` is undefined outside secure contexts.
    expect(await shareLink(data, {})).toBe("failed")
  })
})
