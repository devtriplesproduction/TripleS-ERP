'use client'

import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { AlertTriangle, RefreshCw } from 'lucide-react'

export default function QuickTasksError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[QuickTasksPage] Route error boundary caught:', error)
  }, [error])

  return (
    <div className="max-w-xl mx-auto my-12 p-6 rounded-2xl border border-border bg-card text-card-foreground shadow-sm text-center space-y-4">
      <div className="w-12 h-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-base font-semibold text-foreground">Unable to load Quick Tasks</h2>
        <p className="text-xs text-muted-foreground">
          {error.message || 'An unexpected error occurred while loading Quick Tasks.'}
        </p>
      </div>
      <div className="flex items-center justify-center gap-2 pt-2">
        <Button
          type="button"
          size="sm"
          onClick={reset}
          className="h-8 px-3 text-xs gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Try again</span>
        </Button>
      </div>
    </div>
  )
}
