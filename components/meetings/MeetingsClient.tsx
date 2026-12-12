'use client'

import { useState, useMemo, useCallback, useEffect } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import {
  Video,
  MapPin,
  Plus,
  Search,
  RefreshCw,
  CalendarClock,
  Clock,
  Users,
  Copy,
  ExternalLink,
  Unplug,
  Link2,
  Calendar,
  Radio,
  CheckCircle2,
  Pencil,
  XCircle,
} from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import {
  cancelMeetingAction,
  getMeetingsAction,
  syncGoogleMeetingsAction,
  updateMeetingAction,
} from '@/lib/actions/meetings'
import {
  canManageMeeting,
  computeMeetingStats,
  formatISTDate,
  formatISTRange,
  getEffectiveMeetingStatus,
  getMeetingCountdownLabel,
} from '@/lib/utils/meetings'
import type {
  ErpMeeting,
  GoogleIntegrationStatus,
  MeetingMode,
  MeetingParticipantOption,
  MeetingsListPayload,
} from '@/types/meetings'
import { MeetingModal } from './MeetingModal'
import { MeetingDetailDrawer } from './MeetingDetailDrawer'
import { MeetingsBigCalendar } from './MeetingsBigCalendar'
import { toast } from 'sonner'

type MeetingsTab = 'upcoming' | 'calendar' | 'past'
type ScopeFilter = 'all' | 'mine'

interface MeetingsClientProps {
  initialData: MeetingsListPayload
  initialWarning?: string
}

export function MeetingsClient({ initialData, initialWarning }: MeetingsClientProps) {
  const searchParams = useSearchParams()
  const router = useRouter()

  const [meetings, setMeetings] = useState<ErpMeeting[]>(initialData.meetings)
  const [googleStatus, setGoogleStatus] = useState<GoogleIntegrationStatus>(initialData.googleStatus)
  const [participants] = useState<MeetingParticipantOption[]>(initialData.participants)
  const viewer = initialData.viewer

  const [activeTab, setActiveTab] = useState<MeetingsTab>('upcoming')
  const [modeFilter, setModeFilter] = useState<'ALL' | MeetingMode>('ALL')
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all')
  const [search, setSearch] = useState('')

  const [syncing, setSyncing] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingMeeting, setEditingMeeting] = useState<ErpMeeting | null>(null)
  const [modalInitialDate, setModalInitialDate] = useState<string | null>(null)
  const [selectedMeeting, setSelectedMeeting] = useState<ErpMeeting | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)

  // Surface OAuth redirect feedback once
  useEffect(() => {
    const googleFlag = searchParams.get('google')
    if (!googleFlag) return

    if (googleFlag === 'connected') {
      toast.success('Google Calendar connected! You can now auto-create Google Meet links and sync events.')
    } else if (googleFlag === 'cancelled') {
      toast.info('Google Calendar connection was cancelled.')
    } else if (googleFlag === 'not_configured') {
      toast.warning('Google OAuth environment variables are not configured yet.')
    } else if (googleFlag === 'invalid_state') {
      toast.error('Invalid OAuth state. Please try connecting again.')
    } else if (googleFlag === 'error') {
      toast.error('Failed to connect Google Calendar. Please try again.')
    }

    router.replace('/meetings', { scroll: false })
  }, [searchParams, router])

  // Open new modal immediately if navigated with ?new=1
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditingMeeting(null)
      setModalOpen(true)
      router.replace('/meetings', { scroll: false })
    }
  }, [searchParams, router])

  useEffect(() => {
    if (initialWarning) {
      toast.warning(initialWarning)
    }
  }, [initialWarning])

  const refreshMeetings = useCallback(async () => {
    const res = await getMeetingsAction()
    if (res.success && res.data) {
      setMeetings(res.data.meetings)
      setGoogleStatus(res.data.googleStatus)
    }
  }, [])

  const stats = useMemo(() => computeMeetingStats(meetings), [meetings])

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
      await refreshMeetings()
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
      setGoogleStatus((prev) => ({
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

  const filteredMeetings = useMemo(() => {
    const q = search.trim().toLowerCase()
    const nowMs = Date.now()

    return meetings.filter((m) => {
      if (modeFilter !== 'ALL' && m.meeting_mode !== modeFilter) return false
      if (scopeFilter === 'mine') {
        const isMine =
          m.organizer_id === viewer.userId ||
          (m.participant_ids || []).includes(viewer.userId)
        if (!isMine) return false
      }
      if (q) {
        const matchesTitle = m.title.toLowerCase().includes(q)
        const matchesLocation = m.location?.toLowerCase().includes(q)
        const matchesOrganizer = m.organizer_name.toLowerCase().includes(q)
        const matchesEmail = m.external_attendee_emails?.some((e) => e.toLowerCase().includes(q))
        if (!matchesTitle && !matchesLocation && !matchesOrganizer && !matchesEmail) return false
      }

      const endMs = new Date(m.end_time).getTime()
      const isPastOrClosed =
        m.status === 'CANCELLED' || m.status === 'COMPLETED' || endMs <= nowMs

      if (activeTab === 'upcoming') return !isPastOrClosed
      if (activeTab === 'past') return isPastOrClosed
      return m.status !== 'CANCELLED' // calendar tab shows non-cancelled meetings grouped by day
    })
  }, [meetings, modeFilter, scopeFilter, search, viewer.userId, activeTab])

  const handleSaved = (saved: ErpMeeting) => {
    setMeetings((prev) => {
      const exists = prev.some((m) => m.id === saved.id)
      const next = exists ? prev.map((m) => (m.id === saved.id ? saved : m)) : [...prev, saved]
      return next.sort(
        (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
      )
    })
    if (selectedMeeting?.id === saved.id) {
      setSelectedMeeting(saved)
    }
  }

  const handleCopyLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Meet link copied')
    } catch {
      toast.error('Failed to copy link')
    }
  }

  const handleQuickComplete = async (meeting: ErpMeeting) => {
    const res = await updateMeetingAction(meeting.id, { status: 'COMPLETED' })
    if (res.success && res.data) {
      handleSaved(res.data)
      window.dispatchEvent(new CustomEvent('erp-meetings-updated'))
      toast.success('Meeting marked completed')
    } else {
      toast.error(res.error || 'Could not update meeting')
    }
  }

  const handleQuickCancel = async (meeting: ErpMeeting) => {
    const res = await cancelMeetingAction(meeting.id)
    if (res.success && res.data) {
      handleSaved(res.data)
      window.dispatchEvent(new CustomEvent('erp-meetings-updated'))
      if (res.warning) toast.warning(res.warning)
      else toast.success('Meeting cancelled')
    } else {
      toast.error(res.error || 'Could not cancel meeting')
    }
  }

  const renderMeetingCard = (meeting: ErpMeeting) => {
    const isOnline = meeting.meeting_mode === 'ONLINE'
    const effectiveStatus = getEffectiveMeetingStatus(meeting)
    const countdown = getMeetingCountdownLabel(meeting)
    const canManage = canManageMeeting({ id: viewer.userId, role: viewer.role }, meeting)
    const attendeeCount =
      (meeting.participant_ids?.length || 0) + (meeting.external_attendee_emails?.length || 0)

    return (
      <Card
        key={meeting.id}
        onClick={() => {
          setSelectedMeeting(meeting)
          setDetailOpen(true)
        }}
        className={cn(
          'glass-card p-4 sm:p-5 border-border/60 hover:border-border transition-all cursor-pointer group flex flex-col justify-between gap-4',
          effectiveStatus === 'LIVE' && 'border-foreground/30 ring-1 ring-foreground/15',
          effectiveStatus === 'CANCELLED' && 'opacity-70'
        )}
      >
        <div className="space-y-3">
          {/* Top badges */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge
              variant="outline"
              className={cn(
                'gap-1 text-[11px] font-medium',
                isOnline
                  ? 'border-border bg-accent/80 text-foreground'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
              )}
            >
              {isOnline ? <Video className="h-3 w-3" /> : <MapPin className="h-3 w-3" />}
              {isOnline ? 'Online • Meet' : 'Offline • Room'}
            </Badge>

            <Badge
              variant="outline"
              className={cn(
                'text-[11px]',
                effectiveStatus === 'LIVE' && 'border-foreground/40 bg-foreground/10 text-foreground animate-pulse',
                effectiveStatus === 'SCHEDULED' && 'border-border bg-muted/60 text-muted-foreground',
                effectiveStatus === 'COMPLETED' && 'border-border bg-muted/50 text-muted-foreground',
                effectiveStatus === 'CANCELLED' && 'border-red-500/30 bg-red-500/10 text-red-400'
              )}
            >
              {countdown}
            </Badge>
          </div>

          {/* Title & Date/Time */}
          <div className="space-y-1.5">
            <h3 className="text-sm sm:text-base font-semibold text-foreground group-hover:text-primary transition-colors line-clamp-2">
              {meeting.title}
            </h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 shrink-0" />
                {formatISTDate(meeting.start_time)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {formatISTRange(meeting.start_time, meeting.end_time)}
              </span>
            </div>
          </div>

          {/* Location or Organizer */}
          <div className="space-y-1 text-xs text-muted-foreground">
            {!isOnline && meeting.location && (
              <div className="flex items-center gap-1.5 text-amber-400/90 font-medium">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{meeting.location}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">Host: {meeting.organizer_name}</span>
              <span className="inline-flex items-center gap-1 shrink-0">
                <Users className="h-3 w-3" />
                {attendeeCount + 1}
              </span>
            </div>
          </div>
        </div>

        {/* Action footer */}
        <div
          className="pt-3 border-t border-border/50 flex flex-wrap items-center justify-between gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5">
            {isOnline && meeting.meet_link && effectiveStatus !== 'CANCELLED' && (
              <>
                <a
                  href={meeting.meet_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-secondary/80 hover:bg-secondary border border-border/80 text-foreground text-xs font-medium transition-colors"
                >
                  <Video className="h-3 w-3" />
                  Join Meet
                  <ExternalLink className="h-3 w-3" />
                </a>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                  onClick={() => handleCopyLink(meeting.meet_link!)}
                  title="Copy Meet link"
                  aria-label="Copy Meet link"
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </div>

          {canManage && effectiveStatus !== 'CANCELLED' && (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                title="Edit meeting"
                aria-label="Edit meeting"
                onClick={() => {
                  setEditingMeeting(meeting)
                  setModalOpen(true)
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              {effectiveStatus !== 'COMPLETED' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                  title="Mark completed"
                  aria-label="Mark completed"
                  onClick={() => handleQuickComplete(meeting)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-red-400"
                title="Cancel meeting"
                aria-label="Cancel meeting"
                onClick={() => handleQuickCancel(meeting)}
              >
                <XCircle className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-5 sm:space-y-6 pb-10">
      <PageHeader
        title="Meetings"
        subtitle="Online Google Meet & in-person schedules (IST)"
        icon={CalendarClock}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {googleStatus.connected ? (
              <>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border/70 bg-muted/40 text-foreground text-xs font-medium max-w-[190px]">
                  <span className="h-2 w-2 rounded-full bg-foreground shrink-0" />
                  <span className="truncate">{googleStatus.googleEmail}</span>
                </div>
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
                  title="Disconnect Google Calendar"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Disconnect</span>
                </Button>
              </>
            ) : (
              <a
                href="/api/integrations/google/connect"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border/70 bg-muted/40 hover:bg-accent text-xs font-medium text-foreground transition-colors"
              >
                <Link2 className="h-3.5 w-3.5" />
                Connect Google Calendar
              </a>
            )}

            <Button
              type="button"
              onClick={() => {
                setEditingMeeting(null)
                setModalOpen(true)
              }}
              className="gap-1.5 h-9"
            >
              <Plus className="h-4 w-4" />
              Schedule Meeting
            </Button>
          </div>
        }
      />

      {/* Graceful notice when Google OAuth is not configured or not connected */}
      {!googleStatus.connected && (
        <div className="rounded-xl border border-border/60 bg-muted/25 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {googleStatus.configured
              ? 'Connect your Google Calendar to auto-generate Google Meet links and sync calendar events two-way.'
              : 'Google OAuth credentials are not configured yet. You can still schedule in-person meetings and online meetings with manual Meet links.'}
          </span>
          {googleStatus.configured && (
            <a
              href="/api/integrations/google/connect"
              className="text-foreground font-medium underline underline-offset-2 hover:text-primary shrink-0"
            >
              Connect now →
            </a>
          )}
        </div>
      )}

      {/* Overview Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="glass-card p-3.5 sm:p-4 border-border/60 flex flex-row items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider truncate">
              Today&apos;s Meetings
            </p>
            <p className="text-2xl font-bold text-foreground mt-1">{stats.todayTotal}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
            <Calendar className="h-5 w-5 text-blue-400" />
          </div>
        </Card>

        <Card className="glass-card p-3.5 sm:p-4 border-border/60 flex flex-row items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider truncate">
              Upcoming Online
            </p>
            <p className="text-2xl font-bold text-foreground mt-1">{stats.upcomingOnline}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-muted/50 border border-border/60 flex items-center justify-center shrink-0">
            <Video className="h-5 w-5 text-foreground" />
          </div>
        </Card>

        <Card className="glass-card p-3.5 sm:p-4 border-border/60 flex flex-row items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider truncate">
              Upcoming Offline
            </p>
            <p className="text-2xl font-bold text-foreground mt-1">{stats.upcomingOffline}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
            <MapPin className="h-5 w-5 text-amber-400" />
          </div>
        </Card>

        <Card className="glass-card p-3.5 sm:p-4 border-border/60 flex flex-row items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider truncate">
              Live Now
            </p>
            <p className="text-2xl font-bold text-foreground mt-1">{stats.liveNow}</p>
          </div>
          <div className={cn(
            'h-10 w-10 rounded-xl border flex items-center justify-center shrink-0',
            stats.liveNow > 0
              ? 'bg-accent border-foreground/30 animate-pulse'
              : 'bg-muted/40 border-border/60'
          )}>
            <Radio className={cn('h-5 w-5', stats.liveNow > 0 ? 'text-foreground' : 'text-muted-foreground')} />
          </div>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as MeetingsTab)} className="w-full sm:w-fit">
          <TabsList className="glass-card border-border/60 w-full sm:w-fit h-9 p-1">
            <TabsTrigger value="upcoming" className="text-xs px-3 h-7">Upcoming</TabsTrigger>
            <TabsTrigger value="calendar" className="text-xs px-3 h-7">Calendar View</TabsTrigger>
            <TabsTrigger value="past" className="text-xs px-3 h-7">Past & Cancelled</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="relative flex-1 sm:flex-initial sm:w-56">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, room, host..."
              className="pl-8 h-9 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
            <Select
              value={modeFilter}
              onValueChange={(v) => setModeFilter((v || 'ALL') as 'ALL' | MeetingMode)}
            >
              <SelectTrigger className="h-9 text-xs w-full sm:w-[130px] glass-card border-border/60">
                <SelectValue placeholder="Mode">
                  {modeFilter === 'ALL' ? 'All Modes' : modeFilter === 'ONLINE' ? 'Online' : 'Offline'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Modes</SelectItem>
                <SelectItem value="ONLINE">Online</SelectItem>
                <SelectItem value="OFFLINE">Offline</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={scopeFilter}
              onValueChange={(v) => setScopeFilter((v || 'all') as ScopeFilter)}
            >
              <SelectTrigger className="h-9 text-xs w-full sm:w-[135px] glass-card border-border/60">
                <SelectValue placeholder="Visibility">
                  {scopeFilter === 'all' ? 'All Visible' : 'My Meetings'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Visible</SelectItem>
                <SelectItem value="mine">My Meetings</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* Content */}
      {activeTab === 'calendar' ? (
        <MeetingsBigCalendar
          meetings={filteredMeetings}
          onSelectMeeting={(m) => {
            setSelectedMeeting(m)
            setDetailOpen(true)
          }}
          onCreateForDate={(dateKey) => {
            setEditingMeeting(null)
            setModalInitialDate(dateKey)
            setModalOpen(true)
          }}
        />
      ) : filteredMeetings.length === 0 ? (
        <Card className="glass-card border-border/60 p-10 text-center space-y-3">
          <div className="h-12 w-12 rounded-2xl bg-muted/50 border border-border/60 flex items-center justify-center mx-auto">
            <CalendarClock className="h-6 w-6 text-muted-foreground" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">No meetings found</p>
            <p className="text-xs text-muted-foreground">
              {activeTab === 'upcoming'
                ? 'Schedule a new Google Meet or in-person meeting to get started.'
                : 'No meetings match the selected filters.'}
            </p>
          </div>
          {activeTab === 'upcoming' && (
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                setEditingMeeting(null)
                setModalInitialDate(null)
                setModalOpen(true)
              }}
            >
              <Plus className="h-4 w-4" />
              Schedule Meeting
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredMeetings.map(renderMeetingCard)}
        </div>
      )}

      {/* Create / Edit Modal */}
      <MeetingModal
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open)
          if (!open) setModalInitialDate(null)
        }}
        meeting={editingMeeting}
        initialDate={modalInitialDate}
        participants={participants}
        googleStatus={googleStatus}
        currentUserId={viewer.userId}
        onSaved={handleSaved}
      />

      {/* Detail Drawer */}
      <MeetingDetailDrawer
        meeting={selectedMeeting}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        participants={participants}
        currentUserId={viewer.userId}
        currentUserRole={viewer.role}
        onEdit={(m) => {
          setEditingMeeting(m)
          setModalOpen(true)
        }}
        onUpdated={handleSaved}
      />
    </div>
  )
}
