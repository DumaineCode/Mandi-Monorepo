"use client"

import { useEffect, useState } from "react"
import { shareLink } from "@lib/util/share-link"

const FEEDBACK = {
  copied: "Enlace copiado",
  failed: "No se pudo compartir",
}

export default function ShareButton({ title }: { title: string }) {
  const [feedback, setFeedback] = useState<keyof typeof FEEDBACK | null>(null)

  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(null), 2500)
    return () => clearTimeout(timer)
  }, [feedback])

  const handleShare = async () => {
    // Without the query string: `v_id` is transient selection state.
    const url = window.location.origin + window.location.pathname
    const result = await shareLink({ title, url }, navigator)
    setFeedback(result === "copied" || result === "failed" ? result : null)
  }

  return (
    <button
      type="button"
      onClick={handleShare}
      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-line bg-paper p-2.5 text-sm font-semibold text-ink transition-colors hover:border-ink hover:bg-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 motion-reduce:transition-none"
      data-testid="share-product-button"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
      </svg>
      <span aria-live="polite">
        {feedback ? FEEDBACK[feedback] : "Compartir"}
      </span>
    </button>
  )
}
