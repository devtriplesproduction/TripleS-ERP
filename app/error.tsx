'use client'

import { useEffect } from 'react'

function isStaleServerActionError(error: Error & { digest?: string }): boolean {
  const message = error?.message || ''
  return (
    message.includes('Failed to find Server Action') ||
    message.includes('Cannot read properties of undefined (reading \'workers\')') ||
    (error?.digest === 'NEXT_NOT_FOUND' && message.includes('Server Action'))
  )
}

export default function GlobalAppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[App ErrorBoundary]', error)

    if (typeof window !== 'undefined' && isStaleServerActionError(error)) {
      const reloadKey = 'ts_erp_action_skew_reloaded'
      const lastReload = Number(sessionStorage.getItem(reloadKey) || '0')
      const now = Date.now()
      // Guard against infinite reload loops (allow at most once per 30 seconds)
      if (now - lastReload > 30_000) {
        sessionStorage.setItem(reloadKey, String(now))
        window.location.reload()
      }
    }
  }, [error])

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
      <div className="max-w-md space-y-4">
        <h2 className="text-lg font-semibold">Something went wrong</h2>
        <p className="text-sm text-muted-foreground">
          {isStaleServerActionError(error)
            ? 'A newer version of the application was deployed. Please reload the page to continue.'
            : 'An unexpected error occurred while processing your request.'}
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background hover:bg-foreground/90"
          >
            Reload Page
          </button>
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-secondary/50"
          >
            Try Again
          </button>
        </div>
      </div>
    </div>
  )
}
