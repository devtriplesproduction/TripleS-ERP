'use client'

import { useState, useEffect } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { CalendarClock, Link2, RefreshCw, Unplug } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { syncGoogleMeetingsAction } from '@/lib/actions/meetings'
import type { GoogleIntegrationStatus } from '@/types/meetings'
import { toast } from 'sonner'

interface GoogleCalendarSettingsCardProps {
  initialStatus: GoogleIntegrationStatus
}

export function GoogleCalendarSettingsCard({ initialStatus }: GoogleCalendarSettingsCardProps) {
  const searchParams = useSearchParams()
  const router = useRouter()

  const [status, setStatus] = useState<GoogleIntegrationStatus>(initialStatus)
  const [syncing, setSyncing] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)

  useEffect(() => {
    const googleFlag = searchParams.get('google')
    if (!googleFlag) return

    if (googleFlag === 'connected') {
      toast.success('Google Calendar connected! Auto-Meet links and calendar sync are now active.')
    } else if (googleFlag === 'cancelled') {
      toast.info('Google Calendar connection was cancelled.')
    } else if (googleFlag === 'not_configured') {
      toast.warning('Google OAuth environment variables are not configured yet.')
    } else if (googleFlag === 'invalid_state') {
      toast.error('Invalid OAuth state. Please try connecting again.')
    } else if (googleFlag === 'error') {
      toast.error('Failed to connect Google Calendar. Please try again.')
    }

    router.replace('/settings', { scroll: false })
  }, [searchParams, router])

  const handleSync = async () => {
    setSyncing(true)
    try {
      const res = await syncGoogleMeetingsAction()
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to sync Google Calendar')
        return
      }
      toast.success(
        res.data.syncedCount > 0
          ? `Synced ${res.data.syncedCount} event${res.data.syncedCount === 1 ? '' : 's'} from Google Calendar`
          : 'Google Calendar is already up to date'
      )
      window.dispatchEvent(new CustomEvent('erp-meetings-updated'))
    } finally {
      setSyncing(false)
    }
  }

  const handleDisconnect = async () => {
    setDisconnecting(true)
    try {
      const res = await fetch('/api/integrations/google/disconnect', { method: 'POST' })
      if (!res.ok) {
        toast.error('Failed to disconnect Google Calendar')
        return
      }
      setStatus((prev) => ({
        ...prev,
        connected: false,
        googleEmail: null,
        syncEnabled: false,
      }))
      toast.success('Google Calendar disconnected')
    } finally {
      setDisconnecting(false)
    }
  }

  return (
    <Card size="sm" className="shadow-sm border border-border/60">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-primary" />
          Google Calendar &amp; Meet
        </CardTitle>
        <CardDescription>
          Auto-generate Google Meet links and sync calendar events with Meetings.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {status.connected ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border/70 bg-muted/40 text-foreground text-xs font-medium max-w-full">
              <span className="h-2 w-2 rounded-full bg-foreground shrink-0" />
              <span className="truncate">{status.googleEmail}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 h-9"
                onClick={handleSync}
                disabled={syncing}
              >
                <RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
                <span>Sync Now</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 h-9 text-muted-foreground hover:text-red-400"
                onClick={handleDisconnect}
                disabled={disconnecting}
              >
                <Unplug className="h-3.5 w-3.5" />
                <span>Disconnect</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {status.configured
                ? 'Connect your Google account to auto-create Meet links and sync events.'
                : 'Google OAuth credentials are not configured yet.'}
            </p>
            <a
              href="/api/integrations/google/connect"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-border/70 bg-muted/40 hover:bg-accent text-xs font-medium text-foreground transition-colors shrink-0"
            >
              <Link2 className="h-3.5 w-3.5" />
              Connect Google Calendar
            </a>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
