'use client'

import { useState, useEffect } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { CalendarClock, Link2, Mail, RefreshCw, Unplug, Video } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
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
    <Card size="sm" className="!bg-card shadow-xs border border-border">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-lg sm:text-xl flex items-center gap-2 min-w-0">
            <CalendarClock className="h-5 w-5 text-primary shrink-0" />
            <span className="truncate">Google Calendar &amp; Meet</span>
          </CardTitle>
          {status.connected ? (
            <Badge
              variant="outline"
              className="px-2.5 py-1 text-xs font-semibold shrink-0 text-emerald-700 dark:text-emerald-400 border-emerald-500/40 bg-emerald-500/10"
            >
              Connected
            </Badge>
          ) : (
            <Badge variant="outline" className="px-2.5 py-1 text-xs font-medium shrink-0 text-muted-foreground">
              Not Connected
            </Badge>
          )}
        </div>
        <CardDescription className="mt-1">
          Auto-generate Google Meet links and sync calendar events with Meetings.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {status.connected ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-border/50 bg-muted/20">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border/60 bg-background/70 text-foreground text-xs font-medium max-w-full">
              <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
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
                <span>Sync Calendar</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 h-9 text-muted-foreground hover:text-destructive"
                onClick={handleDisconnect}
                disabled={disconnecting}
              >
                <Unplug className="h-3.5 w-3.5" />
                <span>Disconnect</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-border/50 bg-muted/20">
            <p className="text-xs sm:text-sm text-muted-foreground">
              {status.configured
                ? 'Connect your Google account to auto-create Meet links and sync events.'
                : 'Google OAuth credentials are not configured yet.'}
            </p>
            <a
              href="/api/integrations/google/connect"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg border border-primary/30 bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-medium transition-colors shrink-0"
            >
              <Link2 className="h-3.5 w-3.5" />
              Connect Google Calendar
            </a>
          </div>
        )}

        {/* Capability Overview */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-lg border border-border/50 bg-muted/20 space-y-1">
            <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Video className="h-3.5 w-3.5 text-primary shrink-0" />
              Google Meet Links
            </span>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Automatically attaches Meet conference URLs when scheduling ERP meetings.
            </p>
          </div>
          <div className="p-3 rounded-lg border border-border/50 bg-muted/20 space-y-1">
            <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 text-primary shrink-0" />
              Calendar Sync
            </span>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Two-way event synchronization keeps your schedule aligned across devices.
            </p>
          </div>
          <div className="p-3 rounded-lg border border-border/50 bg-muted/20 space-y-1">
            <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-primary shrink-0" />
              Gmail &amp; Sales Readiness
            </span>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Prepares your workspace identity for client invites and sales follow-ups.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
