'use client'

import { useState } from 'react'
import {
  Video,
  MapPin,
  Clapperboard,
  Clock,
  Calendar,
  Copy,
  ExternalLink,
  Pencil,
  CheckCircle2,
  XCircle,
  Users,
  Globe,
  Lock,
  Loader2,
  FileText,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { cancelMeetingAction, updateMeetingAction } from '@/lib/actions/meetings'
import {
  canManageMeeting,
  formatISTDate,
  formatISTRange,
  getEffectiveMeetingStatus,
  getMeetingCountdownLabel,
} from '@/lib/utils/meetings'
import type { ErpMeeting, MeetingParticipantOption } from '@/types/meetings'
import { toast } from 'sonner'

interface MeetingDetailDrawerProps {
  meeting: ErpMeeting | null
  open: boolean
  onOpenChange: (open: boolean) => void
  participants: MeetingParticipantOption[]
  currentUserId: string
  currentUserRole: string
  onEdit: (meeting: ErpMeeting) => void
  onUpdated: (meeting: ErpMeeting) => void
}

export function MeetingDetailDrawer({
  meeting,
  open,
  onOpenChange,
  participants,
  currentUserId,
  currentUserRole,
  onEdit,
  onUpdated,
}: MeetingDetailDrawerProps) {
  const [busyAction, setBusyAction] = useState<'complete' | 'cancel' | null>(null)

  if (!meeting) return null

  const effectiveStatus = getEffectiveMeetingStatus(meeting)
  const countdownLabel = getMeetingCountdownLabel(meeting)
  const canManage = canManageMeeting({ id: currentUserId, role: currentUserRole }, meeting)
  const isOnline = meeting.meeting_mode === 'ONLINE'
  const isShooting = meeting.meeting_mode === 'SHOOTING'

  const resolvedParticipants = (meeting.participant_ids || [])
    .map((id) => participants.find((p) => p.id === id))
    .filter((p): p is MeetingParticipantOption => Boolean(p))

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`${label} copied`)
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}`)
    }
  }

  const handleMarkCompleted = async () => {
    setBusyAction('complete')
    try {
      const res = await updateMeetingAction(meeting.id, { status: 'COMPLETED' })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to mark meeting completed')
        return
      }
      toast.success('Meeting marked completed')
      window.dispatchEvent(new CustomEvent('erp-meetings-updated'))
      onUpdated(res.data)
    } finally {
      setBusyAction(null)
    }
  }

  const handleCancel = async () => {
    setBusyAction('cancel')
    try {
      const res = await cancelMeetingAction(meeting.id)
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to cancel meeting')
        return
      }
      if (res.warning) {
        toast.warning(res.warning)
      } else {
        toast.success('Meeting cancelled')
      }
      window.dispatchEvent(new CustomEvent('erp-meetings-updated'))
      onUpdated(res.data)
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px] max-h-[90vh] flex flex-col overflow-hidden glass-popover border-border/70 max-sm:p-0 sm:p-0 p-0 gap-0">
        {/* Fixed Header */}
        <div className="shrink-0 px-5 pt-4 pb-3 border-b border-border/60">
          <DialogHeader className="static bg-transparent pb-0 sm:pb-0 space-y-2 pr-9">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className={cn(
                  'gap-1 text-[11px]',
                  isShooting
                    ? 'border-violet-500/35 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                    : isOnline
                      ? 'border-border bg-accent/80 text-foreground'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                )}
              >
                {isShooting ? (
                  <Clapperboard className="h-3 w-3" />
                ) : isOnline ? (
                  <Video className="h-3 w-3" />
                ) : (
                  <MapPin className="h-3 w-3" />
                )}
                {isShooting ? 'Shooting • Content' : isOnline ? 'Online • Google Meet' : 'Offline • In-Person'}
              </Badge>

              <Badge
                variant="outline"
                className={cn(
                  'text-[11px]',
                  effectiveStatus === 'LIVE' && 'border-foreground/40 bg-foreground/10 text-foreground animate-pulse',
                  effectiveStatus === 'SCHEDULED' && 'border-border bg-muted/60 text-muted-foreground',
                  effectiveStatus === 'COMPLETED' && 'border-border bg-muted/50 text-muted-foreground',
                  effectiveStatus === 'CANCELLED' && 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400'
                )}
              >
                {countdownLabel}
              </Badge>

              {meeting.synced_with_google && (
                <Badge variant="outline" className="text-[11px] border-border/60 text-muted-foreground">
                  Synced with Google
                </Badge>
              )}
            </div>

            <DialogTitle className="text-base sm:text-lg font-bold leading-snug text-left">
              {meeting.title}
            </DialogTitle>
          </DialogHeader>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">

          {/* Schedule & Location/Link Card */}
          <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-3 text-sm">
            <div className="flex items-center gap-2.5 text-foreground">
              <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
              <span>{formatISTDate(meeting.start_time)}</span>
            </div>
            <div className="flex items-center gap-2.5 text-foreground">
              <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
              <span>{formatISTRange(meeting.start_time, meeting.end_time)} IST</span>
            </div>
            <div className="flex items-center gap-2.5 text-muted-foreground text-xs">
              {meeting.visibility === 'ORGANIZATION' ? (
                <>
                  <Globe className="h-3.5 w-3.5 shrink-0" />
                  <span>Visible to Entire Organization</span>
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>Participants Only</span>
                </>
              )}
            </div>

            {isOnline && meeting.meet_link && (
              <div className="pt-2 border-t border-border/50 flex flex-wrap items-center gap-2">
                <a
                  href={meeting.meet_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-secondary/80 hover:bg-secondary border border-border/80 text-foreground text-xs font-medium transition-colors"
                >
                  <Video className="h-3.5 w-3.5" />
                  Join Meet
                  <ExternalLink className="h-3 w-3" />
                </a>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => handleCopy(meeting.meet_link!, 'Meet link')}
                >
                  <Copy className="h-3 w-3" />
                  Copy Link
                </Button>
              </div>
            )}

            {!isOnline && meeting.location && (
              <div
                className={cn(
                  'pt-2 border-t border-border/50 flex items-center gap-2',
                  isShooting ? 'text-violet-700 dark:text-violet-300' : 'text-amber-700 dark:text-amber-400'
                )}
              >
                {isShooting ? (
                  <Clapperboard className="h-4 w-4 shrink-0" />
                ) : (
                  <MapPin className="h-4 w-4 shrink-0" />
                )}
                <span className="font-medium">{meeting.location}</span>
              </div>
            )}

            {meeting.google_html_link && (
              <a
                href={meeting.google_html_link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <ExternalLink className="h-3 w-3" />
                Open in Google Calendar
              </a>
            )}
          </div>

          {/* Organizer & Attendees */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              Organizer & Attendees
            </h4>
            <div className="rounded-xl border border-border/60 bg-background/30 divide-y divide-border/40">
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{meeting.organizer_name}</p>
                  <p className="text-[11px] text-muted-foreground truncate">{meeting.organizer_email}</p>
                </div>
                <Badge variant="outline" className="text-[10px] shrink-0">Organizer</Badge>
              </div>

              {resolvedParticipants.map((p) => (
                <div key={p.id} className="flex items-center gap-2.5 px-3 py-2">
                  <Avatar className="h-6 w-6 border border-border shrink-0">
                    {p.avatar_url && <AvatarImage src={p.avatar_url} alt={p.name} />}
                    <AvatarFallback className="text-[10px]">
                      {p.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{p.name}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{p.email}</p>
                  </div>
                </div>
              ))}

              {(meeting.external_attendee_emails || []).map((email) => (
                <div key={email} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="text-xs text-muted-foreground truncate">{email}</span>
                  <Badge variant="outline" className="text-[10px] shrink-0">External</Badge>
                </div>
              ))}
            </div>
          </div>

          {/* Agenda / Notes */}
          {(meeting.agenda_notes || meeting.description) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" />
                  Agenda & Notes
                </h4>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(meeting.agenda_notes || meeting.description || '', 'Agenda')
                  }
                  className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <Copy className="h-3 w-3" />
                  Copy
                </button>
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-xs sm:text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed">
                {meeting.agenda_notes || meeting.description}
              </div>
            </div>
          )}

        </div>

        {/* Fixed Footer Actions */}
        {canManage && meeting.status !== 'CANCELLED' && (
          <div className="shrink-0 px-5 py-3.5 border-t border-border/60 flex flex-wrap items-center justify-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                onOpenChange(false)
                onEdit(meeting)
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>

            {meeting.status !== 'COMPLETED' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 border-border/70 text-foreground hover:bg-accent"
                disabled={busyAction !== null}
                onClick={handleMarkCompleted}
              >
                {busyAction === 'complete' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Mark Completed
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 border-red-500/30 text-red-700 dark:text-red-400 hover:bg-red-500/10"
              disabled={busyAction !== null}
              onClick={handleCancel}
            >
              {busyAction === 'cancel' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              Cancel Meeting
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
