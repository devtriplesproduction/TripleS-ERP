'use client'

import { useState, useEffect, useMemo } from 'react'
import {
  Video,
  MapPin,
  Clapperboard,
  Loader2,
  Users,
  X,
  Plus,
  Sparkles,
  Search,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { createMeetingAction, updateMeetingAction } from '@/lib/actions/meetings'
import { getISTDateKey, toISTDateTimeParts } from '@/lib/utils/meetings'
import type {
  ErpMeeting,
  GoogleIntegrationStatus,
  MeetingMode,
  MeetingParticipantOption,
} from '@/types/meetings'
import { toast } from 'sonner'

interface MeetingModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  meeting?: ErpMeeting | null
  initialDate?: string | null
  participants: MeetingParticipantOption[]
  googleStatus: GoogleIntegrationStatus
  currentUserId: string
  onSaved: (meeting: ErpMeeting) => void
}

function getDefaultTimeRange(): { date: string; start: string; end: string } {
  const now = new Date()
  const parts = toISTDateTimeParts(now.toISOString())
  const [hStr, mStr] = parts.time.split(':')
  const h = Number(hStr) || 10
  const m = Number(mStr) || 0
  const roundedMin = m < 30 ? 30 : 0
  const startH = m < 30 ? h : (h + 1) % 24
  const endH = (startH + 1) % 24
  return {
    date: getISTDateKey(now),
    start: `${String(startH).padStart(2, '0')}:${String(roundedMin).padStart(2, '0')}`,
    end: `${String(endH).padStart(2, '0')}:${String(roundedMin).padStart(2, '0')}`,
  }
}

const TIME_OPTIONS = Array.from({ length: 96 }, (_, idx) => {
  const totalMin = idx * 15
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  const value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  const period = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  const label = `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`
  return { value, label }
})

function formatTimeOptionLabel(value: string): string {
  const found = TIME_OPTIONS.find((t) => t.value === value)
  if (found) return found.label
  const [hStr, mStr] = value.split(':')
  const h = Number(hStr)
  const m = Number(mStr)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return value
  const period = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`
}

function addOneHourSameDay(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(':')
  const h = Number(hStr)
  const m = Number(mStr)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '23:59'
  const nextTotal = Math.min(h * 60 + m + 60, 23 * 60 + 59)
  const nextH = Math.floor(nextTotal / 60)
  const nextM = nextTotal % 60
  return `${String(nextH).padStart(2, '0')}:${String(nextM).padStart(2, '0')}`
}

export function MeetingModal({
  open,
  onOpenChange,
  meeting,
  initialDate,
  participants,
  googleStatus,
  currentUserId,
  onSaved,
}: MeetingModalProps) {
  const isEditing = Boolean(meeting)
  const canAutoMeet = googleStatus.connected && googleStatus.configured

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [mode, setMode] = useState<MeetingMode>('ONLINE')
  const [date, setDate] = useState('')
  const [startTime, setStartTime] = useState('10:00')
  const [endTime, setEndTime] = useState('11:00')
  const [location, setLocation] = useState('')
  const [autoCreateMeet, setAutoCreateMeet] = useState(true)
  const [meetLink, setMeetLink] = useState('')
  const [participantType, setParticipantType] = useState<'TEAM' | 'CLIENT'>('CLIENT')
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>([])
  const [externalEmailInput, setExternalEmailInput] = useState('')
  const [externalEmails, setExternalEmails] = useState<string[]>([])
  const [agendaNotes, setAgendaNotes] = useState('')
  const [participantSearch, setParticipantSearch] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (meeting) {
      const startParts = toISTDateTimeParts(meeting.start_time)
      const endParts = toISTDateTimeParts(meeting.end_time)
      setTitle(meeting.title)
      setDescription(meeting.description || '')
      setMode(meeting.meeting_mode)
      setDate(startParts.date)
      setStartTime(startParts.time)
      setEndTime(endParts.time)
      setLocation(meeting.location || '')
      setAutoCreateMeet(canAutoMeet && !meeting.meet_link && meeting.meeting_mode === 'ONLINE')
      setMeetLink(meeting.meet_link || '')
      const ids = meeting.participant_ids || []
      const exts = meeting.external_attendee_emails || []
      setParticipantType(meeting.meeting_mode === 'SHOOTING' || ids.length > 0 ? 'TEAM' : 'CLIENT')
      setSelectedParticipantIds(ids)
      setExternalEmails(exts)
      setAgendaNotes(meeting.agenda_notes || '')
    } else {
      const defaults = getDefaultTimeRange()
      setTitle('')
      setDescription('')
      setMode('ONLINE')
      setDate(initialDate || defaults.date)
      setStartTime(defaults.start)
      setEndTime(defaults.end)
      setLocation('')
      setAutoCreateMeet(canAutoMeet)
      setMeetLink('')
      setParticipantType('CLIENT')
      setSelectedParticipantIds([])
      setExternalEmails([])
      setAgendaNotes('')
    }
    setExternalEmailInput('')
    setParticipantSearch('')
  }, [open, meeting, initialDate, canAutoMeet])

  const isShooting = mode === 'SHOOTING'

  const filteredParticipants = useMemo(() => {
    const q = participantSearch.trim().toLowerCase()
    return participants
      .filter((p) => {
        if (isShooting) {
          const isContent = p.department?.trim().toLowerCase() === 'content'
          const alreadySelected = selectedParticipantIds.includes(p.id)
          return isContent || alreadySelected
        }
        return p.id !== currentUserId
      })
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          (p.personal_email && p.personal_email.toLowerCase().includes(q)) ||
          (p.department && p.department.toLowerCase().includes(q))
      )
  }, [participants, currentUserId, participantSearch, isShooting, selectedParticipantIds])

  const selectedParticipantObjects = useMemo(
    () =>
      selectedParticipantIds
        .map((id) => participants.find((p) => p.id === id))
        .filter((p): p is MeetingParticipantOption => Boolean(p)),
    [selectedParticipantIds, participants]
  )

  const handleModeChange = (nextMode: MeetingMode) => {
    setMode(nextMode)
    if (nextMode === 'SHOOTING') {
      setParticipantType('TEAM')
      setEndTime((prev) => (prev > startTime ? prev : addOneHourSameDay(startTime)))
      // Drop any non-Content members when switching into Shooting mode for a new shoot
      if (!isEditing) {
        setSelectedParticipantIds((prev) =>
          prev.filter((id) => {
            const p = participants.find((item) => item.id === id)
            return p?.department?.trim().toLowerCase() === 'content'
          })
        )
      }
    }
  }

  const toggleParticipant = (id: string) => {
    setSelectedParticipantIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const addExternalEmail = () => {
    const candidates = externalEmailInput
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
    if (candidates.length === 0) return

    const valid = candidates.filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    if (valid.length === 0) {
      toast.error('Please enter a valid email address')
      return
    }
    setExternalEmails((prev) => Array.from(new Set([...prev, ...valid])))
    setExternalEmailInput('')
  }

  const removeExternalEmail = (email: string) => {
    setExternalEmails((prev) => prev.filter((item) => item !== email))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      toast.error(isShooting ? 'Please enter a shoot name' : 'Please enter a meeting title')
      return
    }
    if (!date || !startTime) {
      toast.error('Please select date and time')
      return
    }
    if (isShooting && !location.trim()) {
      toast.error('Please enter a shoot location')
      return
    }
    if (isShooting && (!endTime || endTime <= startTime)) {
      toast.error('To time must be after From time')
      return
    }

    // Auto-include any email typed into the input box even if user didn't click "+" first
    let mergedExternalEmails = externalEmails
    if (mode === 'ONLINE' && externalEmailInput.trim()) {
      const pending = externalEmailInput
        .split(/[\s,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
      const validPending = pending.filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      if (validPending.length === 0) {
        toast.error('Please enter a valid external attendee email address')
        return
      }
      mergedExternalEmails = Array.from(new Set([...externalEmails, ...validPending]))
      setExternalEmails(mergedExternalEmails)
      setExternalEmailInput('')
    }

    setSubmitting(true)
    try {
      const computedEndTime = isShooting ? endTime : addOneHourSameDay(startTime)
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        meeting_mode: mode,
        date,
        start_time: startTime,
        end_time: computedEndTime,
        auto_create_meet: mode === 'ONLINE' && canAutoMeet ? autoCreateMeet : false,
        meet_link: mode === 'ONLINE' && !(canAutoMeet && autoCreateMeet) ? meetLink.trim() || null : null,
        location: isShooting ? location.trim() : null,
        department: isShooting ? 'Content' : undefined,
        participant_ids: isShooting || participantType === 'TEAM' ? selectedParticipantIds : [],
        external_attendee_emails: mode === 'ONLINE' ? mergedExternalEmails : [],
        agenda_notes: agendaNotes.trim() || null,
      }

      const res = isEditing && meeting
        ? await updateMeetingAction(meeting.id, payload)
        : await createMeetingAction(payload)

      if (!res.success || !res.data) {
        toast.error(res.error || (isShooting ? 'Failed to save shoot' : 'Failed to save meeting'))
        return
      }

      if (res.warning) {
        toast.warning(res.warning)
      } else {
        toast.success(
          isShooting
            ? isEditing
              ? 'Shoot updated'
              : 'Shoot scheduled'
            : isEditing
              ? 'Meeting updated'
              : 'Meeting scheduled'
        )
      }

      window.dispatchEvent(new CustomEvent('erp-meetings-updated'))
      onSaved(res.data)
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[640px] max-h-[90vh] flex flex-col overflow-hidden glass-popover border-border/70 max-sm:p-0 sm:p-0 p-0 gap-0">
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Fixed Header */}
          <div className="shrink-0 px-5 pt-4 pb-3 border-b border-border/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pr-9">
              <DialogHeader className="static bg-transparent pb-0 sm:pb-0 pr-0 gap-0.5 text-left">
                <DialogTitle className="text-lg sm:text-xl font-semibold tracking-tight leading-tight">
                  {isShooting
                    ? isEditing
                      ? 'Edit Shoot'
                      : 'Schedule Shoot'
                    : isEditing
                      ? 'Edit Meeting'
                      : 'Schedule Meeting'}
                </DialogTitle>
                <DialogDescription className="hidden sm:block text-xs text-muted-foreground">
                  {isShooting
                    ? 'Content shoot location, schedule & crew (IST).'
                    : 'Online Google Meet or in-person (IST).'}
                </DialogDescription>
              </DialogHeader>

              {/* Compact 3-Way Mode Toggle near X button */}
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-muted/40 border border-border/60 shrink-0 self-start sm:self-center">
                <button
                  type="button"
                  onClick={() => handleModeChange('ONLINE')}
                  className={cn(
                    'flex items-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium transition-all cursor-pointer',
                    mode === 'ONLINE'
                      ? 'bg-background text-foreground border border-border/80 shadow-xs'
                      : 'text-muted-foreground hover:text-foreground border border-transparent'
                  )}
                >
                  <Video className="h-3.5 w-3.5 shrink-0" />
                  <span>Online</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('OFFLINE')}
                  className={cn(
                    'flex items-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium transition-all cursor-pointer',
                    mode === 'OFFLINE'
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 shadow-xs'
                      : 'text-muted-foreground hover:text-foreground border border-transparent'
                  )}
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span>Offline</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('SHOOTING')}
                  className={cn(
                    'flex items-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium transition-all cursor-pointer',
                    mode === 'SHOOTING'
                      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/35 shadow-xs'
                      : 'text-muted-foreground hover:text-foreground border border-transparent'
                  )}
                >
                  <Clapperboard className="h-3.5 w-3.5 shrink-0" />
                  <span>Shooting</span>
                </button>
              </div>
            </div>
          </div>

          {/* Scrollable Form Body */}
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3.5 space-y-3.5">

            {/* Title / Shoot Name */}
            <div className="space-y-1.5">
              <Label htmlFor="meeting-title" className="text-xs sm:text-sm font-medium text-foreground/90">
                {isShooting ? 'Shoot Name *' : 'Meeting Title *'}
              </Label>
              <Input
                id="meeting-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  isShooting
                    ? 'e.g., Brand Reel Shoot'
                    : 'e.g., Weekly Sprint Sync'
                }
                className="h-10 text-sm placeholder:text-xs"
                required
              />
            </div>

            {/* Shoot Location (Shooting mode) */}
            {isShooting && (
              <div className="space-y-1.5">
                <Label htmlFor="shoot-location" className="text-xs sm:text-sm font-medium text-foreground/90">
                  Shoot Location *
                </Label>
                <Input
                  id="shoot-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., Studio or Client Site"
                  className="h-10 text-sm placeholder:text-xs"
                  required
                />
              </div>
            )}

            {/* Date & Time (IST) */}
            <div
              className={cn(
                'grid gap-2.5 sm:gap-3',
                isShooting ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'
              )}
            >
              <div className={cn('space-y-1.5', isShooting && 'col-span-2 sm:col-span-1')}>
                <Label htmlFor="meeting-date" className="text-xs sm:text-sm font-medium text-foreground/90">
                  Date (IST) *
                </Label>
                <DatePicker
                  value={date}
                  onChange={(next) => {
                    if (next) setDate(next)
                  }}
                  displayFormat="DD MMM YYYY"
                  className="h-9 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs sm:text-sm font-medium text-foreground/90">
                  {isShooting ? 'From Time *' : 'Time *'}
                </Label>
                <Select
                  value={startTime}
                  onValueChange={(v) => {
                    if (!v) return
                    setStartTime(v)
                    if (isShooting) {
                      setEndTime(addOneHourSameDay(v))
                    }
                  }}
                >
                  <SelectTrigger className="!h-9 py-0 text-xs w-full rounded-lg">
                    <SelectValue placeholder="Select time">
                      {formatTimeOptionLabel(startTime)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {TIME_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value} className="text-xs">
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {isShooting && (
                <div className="space-y-1.5">
                  <Label className="text-xs sm:text-sm font-medium text-foreground/90">To Time *</Label>
                  <Select value={endTime} onValueChange={(v) => v && setEndTime(v)}>
                    <SelectTrigger className="!h-9 py-0 text-xs w-full rounded-lg">
                      <SelectValue placeholder="Select end time">
                        {formatTimeOptionLabel(endTime)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {TIME_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value} className="text-xs">
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {/* Dynamic Online field */}
            {mode === 'ONLINE' && (
              <div className="rounded-xl border border-border/60 bg-muted/25 p-3 space-y-2.5">
                {canAutoMeet ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Sparkles className="h-4 w-4 text-foreground shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground leading-snug">
                          Auto-create Google Meet link
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={autoCreateMeet}
                      onCheckedChange={setAutoCreateMeet}
                      aria-label="Auto-create Google Meet link"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Google Calendar is not connected. Paste an existing Meet / Zoom link below, or connect Google Calendar in Settings to auto-generate links.
                  </p>
                )}

                {(!canAutoMeet || !autoCreateMeet) && (
                  <div className="space-y-1.5">
                    <Label htmlFor="meeting-link" className="text-xs sm:text-sm font-medium text-foreground/90">
                      Meeting URL (optional)
                    </Label>
                    <Input
                      id="meeting-link"
                      type="url"
                      value={meetLink}
                      onChange={(e) => setMeetLink(e.target.value)}
                      placeholder="https://meet.google.com/abc-defg-hij"
                      className="h-10 text-sm placeholder:text-xs"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Participants Type Radio + List */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-foreground/90">
                  <Users className="h-4 w-4 text-muted-foreground" />
                  <span>
                    {isShooting
                      ? `Add Shoot Members (Content Department) (${selectedParticipantIds.length})`
                      : `Participants${participantType === 'TEAM' ? ` (${selectedParticipantIds.length})` : ''}`}
                  </span>
                </Label>

                {!isShooting && (
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-foreground cursor-pointer">
                      <input
                        type="radio"
                        name="participant-type"
                        checked={participantType === 'TEAM'}
                        onChange={() => setParticipantType('TEAM')}
                        className="accent-foreground h-3.5 w-3.5 cursor-pointer"
                      />
                      <span>Team Members</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-foreground cursor-pointer">
                      <input
                        type="radio"
                        name="participant-type"
                        checked={participantType === 'CLIENT'}
                        onChange={() => setParticipantType('CLIENT')}
                        className="accent-foreground h-3.5 w-3.5 cursor-pointer"
                      />
                      <span>Client</span>
                    </label>
                  </div>
                )}
              </div>

              {(isShooting || participantType === 'TEAM') && (
                <>
                  {isShooting && selectedParticipantObjects.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedParticipantObjects.map((p) => (
                        <span
                          key={p.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-violet-500/15 border border-violet-500/30 text-violet-200"
                        >
                          <span>{p.name}</span>
                          <button
                            type="button"
                            onClick={() => toggleParticipant(p.id)}
                            className="hover:text-white cursor-pointer"
                            aria-label={`Remove ${p.name}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={participantSearch}
                        onChange={(e) => setParticipantSearch(e.target.value)}
                        placeholder={
                          isShooting
                            ? 'Search Content members...'
                            : 'Search team members...'
                        }
                        className="pl-8 h-8 text-xs"
                      />
                    </div>
                    {selectedParticipantIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedParticipantIds([])}
                        className="text-xs text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="max-h-36 overflow-y-auto rounded-lg border border-border/60 bg-background/40 divide-y divide-border/40">
                    {filteredParticipants.length === 0 ? (
                      <p className="text-xs text-muted-foreground p-3 text-center">
                        {isShooting ? 'No matching Content department members' : 'No matching employees'}
                      </p>
                    ) : (
                      filteredParticipants.slice(0, 40).map((p) => {
                        const checked = selectedParticipantIds.includes(p.id)
                        const initials = p.name
                          .split(' ')
                          .map((s) => s[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => toggleParticipant(p.id)}
                            className={cn(
                              'w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer',
                              checked ? 'bg-primary/10 text-foreground' : 'hover:bg-accent/50'
                            )}
                          >
                            <Avatar className="h-6 w-6 border border-border shrink-0">
                              {p.avatar_url && <AvatarImage src={p.avatar_url} alt={p.name} />}
                              <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium truncate">{p.name}</p>
                              <p className="text-[10px] text-muted-foreground truncate">
                                {p.email}
                                {p.department ? ` • ${p.department}` : ''}
                              </p>
                            </div>
                            <span
                              className={cn(
                                'h-4 w-4 rounded border flex items-center justify-center text-[10px] shrink-0',
                                checked
                                  ? 'bg-primary border-primary text-primary-foreground'
                                  : 'border-border'
                              )}
                            >
                              {checked ? '✓' : ''}
                            </span>
                          </button>
                        )
                      })
                    )}
                  </div>
                </>
              )}
            </div>

            {/* External Attendees (Online meetings only) */}
            {mode === 'ONLINE' && (
              <div className="space-y-1.5">
                <Label htmlFor="external-email" className="text-xs sm:text-sm font-medium text-foreground/90">
                  External Attendee Emails (optional)
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="external-email"
                    value={externalEmailInput}
                    onChange={(e) => setExternalEmailInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        addExternalEmail()
                      }
                    }}
                    placeholder="client@example.com"
                    className="h-10 text-sm placeholder:text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-10 w-10 shrink-0"
                    onClick={addExternalEmail}
                    aria-label="Add external email"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                {externalEmails.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {externalEmails.map((email) => (
                      <span
                        key={email}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs bg-muted/60 border border-border/60"
                      >
                        <span>{email}</span>
                        <button
                          type="button"
                          onClick={() => removeExternalEmail(email)}
                          className="text-muted-foreground hover:text-foreground cursor-pointer"
                          aria-label={`Remove ${email}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Description & Agenda */}
            <div className="space-y-1.5">
              <Label htmlFor="meeting-desc" className="text-xs sm:text-sm font-medium text-foreground/90">
                Agenda / Notes (optional)
              </Label>
              <Textarea
                id="meeting-desc"
                value={agendaNotes}
                onChange={(e) => setAgendaNotes(e.target.value)}
                placeholder="Agenda or notes..."
                rows={2}
                className="min-h-[72px] text-sm placeholder:text-xs"
              />
            </div>

          </div>

          {/* Fixed Centered Footer Actions */}
          <div className="shrink-0 px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border/60 grid grid-cols-2 sm:flex items-center justify-center gap-2.5 sm:gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="w-full sm:w-auto sm:min-w-[120px] h-11 sm:h-9 rounded-xl sm:rounded-lg"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="w-full sm:w-auto sm:min-w-[160px] h-11 sm:h-9 rounded-xl sm:rounded-lg gap-2">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isShooting
                ? isEditing
                  ? 'Save Shoot'
                  : 'Schedule Shoot'
                : isEditing
                  ? 'Save Changes'
                  : 'Schedule Meeting'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
