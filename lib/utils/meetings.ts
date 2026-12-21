import { isAdminRole } from '@/config/departments'
import {
  DEFAULT_MEETING_TIMEZONE,
  type ErpMeeting,
  type MeetingStats,
  type MeetingStatus,
  type NavbarMeetingsPayload,
} from '@/types/meetings'

export interface MeetingViewerLike {
  id: string
  role?: string | null
}

/**
 * Checks whether a user is allowed to view a given meeting.
 * Allowed if: Admin, organizer, explicitly listed participant, or ORGANIZATION visibility.
 */
export function canViewMeeting(
  user: MeetingViewerLike,
  meeting: Pick<ErpMeeting, 'organizer_id' | 'participant_ids' | 'visibility'>
): boolean {
  if (isAdminRole(user.role)) return true
  if (meeting.organizer_id === user.id) return true
  if (meeting.visibility === 'ORGANIZATION') return true
  if (Array.isArray(meeting.participant_ids) && meeting.participant_ids.includes(user.id)) {
    return true
  }
  return false
}

/**
 * Checks whether a user can edit, reschedule, complete, or cancel a meeting.
 * Only the organizer or an Admin is permitted.
 */
export function canManageMeeting(
  user: MeetingViewerLike,
  meeting: Pick<ErpMeeting, 'organizer_id'>
): boolean {
  if (isAdminRole(user.role)) return true
  return meeting.organizer_id === user.id
}

/**
 * Computes the effective display status of a meeting relative to `now`.
 * Dynamically promotes a SCHEDULED meeting to LIVE when start <= now < end.
 */
export function getEffectiveMeetingStatus(
  meeting: Pick<ErpMeeting, 'status' | 'start_time' | 'end_time'>,
  now: Date = new Date()
): MeetingStatus {
  if (meeting.status === 'CANCELLED' || meeting.status === 'COMPLETED') {
    return meeting.status
  }

  const nowMs = now.getTime()
  const startMs = new Date(meeting.start_time).getTime()
  const endMs = new Date(meeting.end_time).getTime()

  if (Number.isFinite(startMs) && Number.isFinite(endMs) && nowMs >= startMs && nowMs < endMs) {
    return 'LIVE'
  }

  return meeting.status
}

/**
 * Returns a human-friendly countdown / status label for a meeting card or navbar pill.
 */
export function getMeetingCountdownLabel(
  meeting: Pick<ErpMeeting, 'status' | 'start_time' | 'end_time'>,
  now: Date = new Date()
): string {
  const effective = getEffectiveMeetingStatus(meeting, now)
  if (effective === 'CANCELLED') return 'Cancelled'
  if (effective === 'COMPLETED') return 'Completed'
  if (effective === 'LIVE') return 'Live Now'

  const nowMs = now.getTime()
  const startMs = new Date(meeting.start_time).getTime()
  const endMs = new Date(meeting.end_time).getTime()

  if (!Number.isFinite(startMs)) return 'Scheduled'
  if (Number.isFinite(endMs) && nowMs >= endMs) return 'Ended'

  const diffMs = startMs - nowMs
  const diffMin = Math.round(diffMs / 60_000)

  if (diffMin <= 0) return 'Starting now'
  if (diffMin < 60) return `Starts in ${diffMin}m`

  const diffHours = Math.floor(diffMin / 60)
  const remMin = diffMin % 60
  if (diffHours < 24) {
    return remMin > 0 ? `In ${diffHours}h ${remMin}m` : `In ${diffHours}h`
  }

  const diffDays = Math.floor(diffHours / 24)
  if (diffDays === 1) return 'Tomorrow'
  return `In ${diffDays}d`
}

/**
 * Formats an ISO timestamp into HH:mm (24h) or h:mm AM/PM in IST.
 */
export function formatISTTime(iso: string, hour12: boolean = false): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '--:--'
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: DEFAULT_MEETING_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12,
  }).format(d)
}

/**
 * Formats an ISO timestamp into a YYYY-MM-DD key in IST.
 */
export function getISTDateKey(dateOrIso: Date | string = new Date()): string {
  const d = typeof dateOrIso === 'string' ? new Date(dateOrIso) : dateOrIso
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DEFAULT_MEETING_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d)
  const year = parts.find((p) => p.type === 'year')?.value || '1970'
  const month = parts.find((p) => p.type === 'month')?.value || '01'
  const day = parts.find((p) => p.type === 'day')?.value || '01'
  return `${year}-${month}-${day}`
}

/**
 * Returns the ISO string corresponding to 00:00:00 IST on the current day.
 */
export function getStartOfTodayISTISO(now: Date = new Date()): string {
  const todayKey = getISTDateKey(now)
  return new Date(`${todayKey}T00:00:00+05:30`).toISOString()
}

/**
 * Formats an ISO timestamp into a short readable IST date (e.g., "Sat, 12 Dec").
 */
export function formatISTDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: DEFAULT_MEETING_TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(d)
}

/**
 * Formats a meeting's start–end time range in IST.
 */
export function formatISTRange(startIso: string, endIso: string): string {
  return `${formatISTTime(startIso, true)} – ${formatISTTime(endIso, true)}`
}

/**
 * Extracts IST YYYY-MM-DD date and HH:mm 24h time from an ISO timestamp.
 */
export function toISTDateTimeParts(iso: string): { date: string; time: string } {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    return { date: getISTDateKey(), time: '10:00' }
  }
  const date = getISTDateKey(d)
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: DEFAULT_MEETING_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const hour = parts.find((p) => p.type === 'hour')?.value || '10'
  const minute = parts.find((p) => p.type === 'minute')?.value || '00'
  return { date, time: `${hour}:${minute}` }
}

/**
 * Combines a YYYY-MM-DD date and HH:mm time in Asia/Kolkata (+05:30) into a UTC ISO string.
 */
export function combineISTDateAndTimeToISO(dateStr: string, timeStr: string): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim()) ? dateStr.trim() : getISTDateKey()
  const safeTime = /^\d{2}:\d{2}$/.test(timeStr.trim()) ? timeStr.trim() : '10:00'
  const parsed = new Date(`${safeDate}T${safeTime}:00+05:30`)
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Invalid date or time value')
  }
  return parsed.toISOString()
}

/**
 * Validates that a meeting URL is a safe http/https URL (if provided).
 */
export function isValidMeetingUrl(url: string | null | undefined): boolean {
  if (!url) return false
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

/**
 * Selects live, next upcoming, and next-48h meetings for the top header widget.
 */
export function selectNavbarMeetings(
  meetings: ErpMeeting[],
  now: Date = new Date()
): NavbarMeetingsPayload {
  const nowMs = now.getTime()
  const horizonMs = nowMs + 48 * 60 * 60 * 1000
  const todayKey = getISTDateKey(now)

  const active = meetings
    .filter((m) => m.status !== 'CANCELLED' && m.status !== 'COMPLETED')
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())

  const liveMeeting =
    active.find((m) => getEffectiveMeetingStatus(m, now) === 'LIVE') ?? null

  const upcomingFuture = active.filter((m) => {
    const startMs = new Date(m.start_time).getTime()
    const endMs = new Date(m.end_time).getTime()
    return Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > nowMs
  })

  const nextMeeting =
    upcomingFuture.find((m) => m.id !== liveMeeting?.id && new Date(m.start_time).getTime() > nowMs) ??
    null

  const upcoming48h = upcomingFuture.filter((m) => {
    const startMs = new Date(m.start_time).getTime()
    return startMs <= horizonMs
  })

  const totalToday = meetings.filter(
    (m) => m.status !== 'CANCELLED' && getISTDateKey(m.start_time) === todayKey
  ).length

  return {
    liveMeeting,
    nextMeeting,
    upcoming: upcoming48h,
    totalToday,
  }
}

/**
 * Computes overview stats for the /meetings page stat strip.
 */
export function computeMeetingStats(
  meetings: ErpMeeting[],
  now: Date = new Date()
): MeetingStats {
  const nowMs = now.getTime()
  const todayKey = getISTDateKey(now)

  let todayTotal = 0
  let upcomingOnline = 0
  let upcomingOffline = 0
  let upcomingShooting = 0
  let liveNow = 0

  for (const m of meetings) {
    if (m.status === 'CANCELLED') continue

    const effective = getEffectiveMeetingStatus(m, now)
    if (getISTDateKey(m.start_time) === todayKey) {
      todayTotal += 1
    }
    if (effective === 'LIVE') {
      liveNow += 1
    }
    if (m.status !== 'COMPLETED' && new Date(m.end_time).getTime() > nowMs) {
      if (m.meeting_mode === 'ONLINE') upcomingOnline += 1
      else if (m.meeting_mode === 'SHOOTING') upcomingShooting += 1
      else upcomingOffline += 1
    }
  }

  return { todayTotal, upcomingOnline, upcomingOffline, upcomingShooting, liveNow }
}
