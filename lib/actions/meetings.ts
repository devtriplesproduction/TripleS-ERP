'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser, type AuthUser } from '@/lib/auth'
import { isAdminRole } from '@/config/departments'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import {
  canManageMeeting,
  canViewMeeting,
  combineISTDateAndTimeToISO,
  computeMeetingStats,
  getStartOfTodayISTISO,
  isValidMeetingUrl,
  selectNavbarMeetings,
} from '@/lib/utils/meetings'
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  extractMeetLinkFromEvent,
  getGoogleIntegrationStatus,
  listGoogleCalendarEvents,
  updateGoogleCalendarEvent,
} from '@/lib/services/google-calendar.service'
import {
  DEFAULT_MEETING_TIMEZONE,
  type CreateMeetingInput,
  type ErpMeeting,
  type MeetingActionResponse,
  type MeetingParticipantOption,
  type MeetingsListPayload,
  type NavbarMeetingsPayload,
  type UpdateMeetingInput,
} from '@/types/meetings'

const emailSchema = z.string().trim().email()

const createMeetingSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  meeting_mode: z.enum(['ONLINE', 'OFFLINE', 'SHOOTING']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid date'),
  start_time: z.string().regex(/^\d{2}:\d{2}$/, 'Select a valid start time'),
  end_time: z.string().regex(/^\d{2}:\d{2}$/, 'Select a valid end time'),
  timezone: z.string().optional(),
  meet_link: z.string().trim().optional().nullable(),
  auto_create_meet: z.boolean().optional(),
  location: z.string().trim().max(300).optional().nullable(),
  participant_ids: z.array(z.string().uuid()).optional(),
  external_attendee_emails: z.array(z.string()).optional(),
  department: z.string().trim().max(120).optional().nullable(),
  project_id: z.string().uuid().optional().nullable(),
  visibility: z.enum(['PARTICIPANTS_ONLY', 'ORGANIZATION']).optional(),
  agenda_notes: z.string().trim().max(4000).optional().nullable(),
})

const updateMeetingSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  meeting_mode: z.enum(['ONLINE', 'OFFLINE', 'SHOOTING']).optional(),
  status: z.enum(['SCHEDULED', 'LIVE', 'COMPLETED', 'CANCELLED']).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  start_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  end_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  meet_link: z.string().trim().optional().nullable(),
  auto_create_meet: z.boolean().optional(),
  location: z.string().trim().max(300).optional().nullable(),
  participant_ids: z.array(z.string().uuid()).optional(),
  external_attendee_emails: z.array(z.string()).optional(),
  department: z.string().trim().max(120).optional().nullable(),
  project_id: z.string().uuid().optional().nullable(),
  visibility: z.enum(['PARTICIPANTS_ONLY', 'ORGANIZATION']).optional(),
  agenda_notes: z.string().trim().max(4000).optional().nullable(),
})

const ERP_MEETING_COLUMNS =
  'id, title, description, meeting_mode, status, start_time, end_time, timezone, meet_link, location, organizer_id, organizer_name, organizer_email, participant_ids, external_attendee_emails, department, project_id, visibility, google_event_id, google_calendar_id, google_html_link, synced_with_google, last_synced_at, agenda_notes, created_at, updated_at'

const ERP_MEETING_NAVBAR_COLUMNS =
  'id, title, meeting_mode, status, start_time, end_time, timezone, meet_link, location, organizer_id, organizer_name, participant_ids, visibility, synced_with_google, google_calendar_id'

function safeRevalidateMeetings() {
  try {
    revalidatePath('/meetings')
  } catch {
    // Ignore outside Next.js request context (e.g., Vitest)
  }
}

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  const msg = String(error.message || '').toLowerCase()
  const code = String(error.code || '')
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  )
}

function normalizeExternalEmails(rawEmails?: string[]): string[] {
  if (!Array.isArray(rawEmails)) return []
  const cleaned = new Set<string>()
  for (const raw of rawEmails) {
    const trimmed = String(raw || '').trim().toLowerCase()
    if (!trimmed) continue
    if (emailSchema.safeParse(trimmed).success) {
      cleaned.add(trimmed)
    }
  }
  return Array.from(cleaned)
}

function getDisplayName(user: AuthUser): string {
  return user.employee_name?.trim() || user.email.split('@')[0] || 'Team Member'
}

function isActiveEmploymentStatus(status?: string | null): boolean {
  if (!status) return true
  const s = status.trim().toLowerCase()
  return !['deactivated', 'inactive', 'terminated', 'resigned', 'exited'].includes(s)
}

const PARTICIPANTS_CACHE_TTL_MS = 60 * 1000
let meetingParticipantsCache: { data: MeetingParticipantOption[]; timestamp: number } | null = null

export async function invalidateMeetingParticipantsCache(): Promise<void> {
  meetingParticipantsCache = null
}

/**
 * Fetches selectable active ERP participants for the meeting scheduler.
 */
export async function fetchMeetingParticipants(): Promise<MeetingParticipantOption[]> {
  try {
    const now = Date.now()
    if (meetingParticipantsCache && now - meetingParticipantsCache.timestamp < PARTICIPANTS_CACHE_TTL_MS) {
      return meetingParticipantsCache.data
    }

    const admin = await createAdminClient()
    const [profilesRes, onboardingRes] = await Promise.all([
      admin
        .from('profiles')
        .select('id, first_name, last_name, role, employee_id')
        .order('first_name', { ascending: true }),
      admin
        .from('employee_onboarding')
        .select(
          'id, employee_id_number, first_name, last_name, email, personal_email, department, designation, profile_photo, employment_status'
        ),
    ])

    const profiles = (profilesRes.data || []) as Array<{
      id: string
      first_name?: string | null
      last_name?: string | null
      role?: string | null
      employee_id?: string | null
    }>
    const onboardings = (onboardingRes.data || []) as Array<{
      id: string
      employee_id_number?: string | null
      first_name?: string | null
      last_name?: string | null
      email?: string | null
      personal_email?: string | null
      department?: string | null
      designation?: string | null
      profile_photo?: string | null
      employment_status?: string | null
    }>

    const onbById = new Map<string, (typeof onboardings)[number]>()
    const onbByEmpId = new Map<string, (typeof onboardings)[number]>()
    const onbByEmail = new Map<string, (typeof onboardings)[number]>()
    for (const eo of onboardings) {
      if (eo.id) onbById.set(String(eo.id), eo)
      if (eo.employee_id_number) onbByEmpId.set(String(eo.employee_id_number).trim(), eo)
      if (eo.email) onbByEmail.set(String(eo.email).trim().toLowerCase(), eo)
    }

    // Only hit Supabase Auth Admin listUsers if any profile lacks an onboarding email match
    const needsAuthFallback = profiles.some((p) => {
      if (!p.id) return false
      const empKey = p.employee_id ? String(p.employee_id).trim() : ''
      const eo = onbById.get(String(p.id)) || (empKey ? onbByEmpId.get(empKey) : undefined)
      return !eo?.email
    })

    const authEmailById = new Map<string, string>()
    if (needsAuthFallback) {
      const authUsersRes = await admin.auth.admin
        .listUsers({ perPage: 1000 })
        .catch(() => ({ data: { users: [] }, error: null }))
      for (const u of authUsersRes?.data?.users || []) {
        if (u?.id && u?.email) {
          authEmailById.set(String(u.id), String(u.email).trim().toLowerCase())
        }
      }
    }

    const result: MeetingParticipantOption[] = []
    for (const p of profiles) {
      if (!p.id) continue
      const authEmail = authEmailById.get(String(p.id)) || ''
      const empKey = p.employee_id ? String(p.employee_id).trim() : ''
      const eo =
        onbById.get(String(p.id)) ||
        (empKey ? onbByEmpId.get(empKey) : undefined) ||
        (authEmail ? onbByEmail.get(authEmail) : undefined)

      if (eo && !isActiveEmploymentStatus(eo.employment_status)) continue

      const workEmail = (eo?.email || authEmail || '').trim().toLowerCase()
      const personalEmail = (eo?.personal_email || '').trim().toLowerCase() || null
      const name =
        `${p.first_name || eo?.first_name || ''} ${p.last_name || eo?.last_name || ''}`.trim() ||
        personalEmail ||
        workEmail ||
        p.employee_id ||
        'Team Member'

      result.push({
        id: p.id,
        name,
        email: workEmail,
        personal_email: personalEmail,
        department: eo?.department || null,
        designation: eo?.designation || null,
        avatar_url: eo?.profile_photo ? getProfilePhotoUrl(eo.profile_photo) : null,
      })
    }

    result.sort((a, b) => a.name.localeCompare(b.name))
    meetingParticipantsCache = { data: result, timestamp: Date.now() }
    return result
  } catch (err) {
    console.error('[Meetings] fetchMeetingParticipants error:', err)
    return []
  }
}

async function resolveAttendeeEmails(
  participantIds: string[],
  externalEmails: string[]
): Promise<string[]> {
  const emailSet = new Set<string>(normalizeExternalEmails(externalEmails))
  if (participantIds.length > 0) {
    try {
      const participants = await fetchMeetingParticipants()
      const idSet = new Set(participantIds)
      for (const p of participants) {
        if (!idSet.has(p.id)) continue
        const targetEmail = (p.personal_email || p.email || '').trim().toLowerCase()
        if (targetEmail && targetEmail.includes('@')) {
          emailSet.add(targetEmail)
        }
      }
    } catch {
      // Best-effort email resolution
    }
  }
  return Array.from(emailSet)
}

function matchesConnectedGoogleAccount(
  meeting: Pick<ErpMeeting, 'organizer_id' | 'synced_with_google' | 'google_calendar_id'>,
  userId: string,
  connectedEmail: string | null,
  isConnected: boolean
): boolean {
  if (!meeting.synced_with_google || meeting.organizer_id !== userId) {
    return true
  }
  if (!isConnected || !connectedEmail) {
    return false
  }
  const calId = meeting.google_calendar_id?.trim().toLowerCase()
  if (!calId || calId === 'primary') {
    return true
  }
  return calId === connectedEmail.trim().toLowerCase()
}

/**
 * Fetches all meetings visible to the current authenticated user, along with stats,
 * participant directory, and safe Google Calendar connection status.
 */
export async function getMeetingsAction(): Promise<MeetingActionResponse<MeetingsListPayload>> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: 'Authentication required' }
  }

  const viewer = {
    userId: user.id,
    email: user.email,
    name: getDisplayName(user),
    role: user.role,
    isAdmin: isAdminRole(user.role),
  }

  const [googleStatus, participants] = await Promise.all([
    getGoogleIntegrationStatus(user.id),
    fetchMeetingParticipants(),
  ])

  try {
    const admin = await createAdminClient()
    const { data, error } = await admin
      .from('erp_meetings')
      .select(ERP_MEETING_COLUMNS)
      .order('start_time', { ascending: true })

    if (error) {
      if (isMissingTableError(error)) {
        return {
          success: true,
          warning: 'Database migration for meetings has not been applied yet.',
          data: {
            meetings: [],
            stats: { todayTotal: 0, upcomingOnline: 0, upcomingOffline: 0, upcomingShooting: 0, liveNow: 0 },
            googleStatus,
            participants,
            viewer,
          },
        }
      }
      return { success: false, error: error.message }
    }

    const visibleMeetings = ((data || []) as ErpMeeting[]).filter(
      (m) =>
        canViewMeeting(user, m) &&
        matchesConnectedGoogleAccount(m, user.id, googleStatus.googleEmail, googleStatus.connected)
    )

    return {
      success: true,
      data: {
        meetings: visibleMeetings,
        stats: computeMeetingStats(visibleMeetings),
        googleStatus,
        participants,
        viewer,
      },
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load meetings',
    }
  }
}

/**
 * Lightweight query used by the compact top header bar widget (`MeetingsNavbarWidget`).
 */
export async function getNavbarUpcomingMeetingsAction(): Promise<
  MeetingActionResponse<NavbarMeetingsPayload>
> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: 'Authentication required' }
  }

  try {
    const admin = await createAdminClient()
    const startOfToday = getStartOfTodayISTISO()
    const horizon = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString()

    const { data, error } = await admin
      .from('erp_meetings')
      .select(ERP_MEETING_NAVBAR_COLUMNS)
      .gte('end_time', startOfToday)
      .lte('start_time', horizon)
      .neq('status', 'CANCELLED')
      .order('start_time', { ascending: true })

    if (error) {
      if (isMissingTableError(error)) {
        return {
          success: true,
          data: { liveMeeting: null, nextMeeting: null, upcoming: [], totalToday: 0 },
        }
      }
      return { success: false, error: error.message }
    }

    const googleStatus = await getGoogleIntegrationStatus(user.id)
    const visibleMeetings = ((data || []) as ErpMeeting[]).filter(
      (m) =>
        canViewMeeting(user, m) &&
        matchesConnectedGoogleAccount(m, user.id, googleStatus.googleEmail, googleStatus.connected)
    )

    return {
      success: true,
      data: selectNavbarMeetings(visibleMeetings),
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to fetch upcoming meetings',
    }
  }
}

/**
 * Creates a new Online (Google Meet) or Offline (In-Person) meeting.
 * Auto-generates a Google Meet link if Google Calendar is connected and requested.
 */
export async function createMeetingAction(
  rawInput: CreateMeetingInput
): Promise<MeetingActionResponse<ErpMeeting>> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: 'Authentication required' }
  }

  const parsed = createMeetingSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid meeting input',
    }
  }

  const input = parsed.data
  let startIso: string
  let endIso: string
  try {
    startIso = combineISTDateAndTimeToISO(input.date, input.start_time)
    endIso = combineISTDateAndTimeToISO(input.date, input.end_time)
  } catch {
    return { success: false, error: 'Invalid date or time format' }
  }

  if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
    return { success: false, error: 'End time must be after start time' }
  }

  if (input.meeting_mode === 'SHOOTING' && !input.location?.trim()) {
    return { success: false, error: 'Shoot location is required' }
  }

  let meetLink: string | null = input.meet_link?.trim() || null
  if (input.meeting_mode === 'ONLINE' && meetLink && !isValidMeetingUrl(meetLink)) {
    return { success: false, error: 'Please enter a valid http/https meeting URL' }
  }
  if (input.meeting_mode === 'OFFLINE' || input.meeting_mode === 'SHOOTING') {
    meetLink = null
  }

  const participantIds = Array.from(new Set(input.participant_ids || []))
  const externalEmails = normalizeExternalEmails(input.external_attendee_emails)

  let googleEventId: string | null = null
  let googleCalendarId: string | null = null
  let googleHtmlLink: string | null = null
  let syncedWithGoogle = false
  let lastSyncedAt: string | null = null
  let warning: string | undefined

  // Attempt Google Calendar event creation if user has connected Google
  const googleStatus = await getGoogleIntegrationStatus(user.id)
  if (googleStatus.connected && googleStatus.configured) {
    try {
      const attendeeEmails = await resolveAttendeeEmails(participantIds, externalEmails)
      const { event, meetLink: generatedMeet } = await createGoogleCalendarEvent(user.id, {
        title: input.title,
        description: input.description,
        agenda_notes: input.agenda_notes,
        meeting_mode: input.meeting_mode,
        start_time: startIso,
        end_time: endIso,
        timezone: input.timezone || DEFAULT_MEETING_TIMEZONE,
        location: input.meeting_mode === 'OFFLINE' || input.meeting_mode === 'SHOOTING' ? input.location : null,
        meet_link: meetLink,
        auto_create_meet: input.meeting_mode === 'ONLINE' && Boolean(input.auto_create_meet),
        attendee_emails: attendeeEmails,
      })

      googleEventId = event.id
      googleCalendarId = googleStatus.googleEmail || 'primary'
      googleHtmlLink = event.htmlLink || null
      syncedWithGoogle = true
      lastSyncedAt = new Date().toISOString()

      if (input.meeting_mode === 'ONLINE' && generatedMeet) {
        meetLink = generatedMeet
      }
    } catch (err) {
      warning =
        err instanceof Error
          ? `Meeting saved in ERP, but Google Calendar sync failed: ${err.message}`
          : 'Meeting saved in ERP, but Google Calendar sync failed.'
    }
  }

  try {
    const admin = await createAdminClient()
    const { data, error } = await admin
      .from('erp_meetings')
      .insert({
        title: input.title,
        description: input.description || null,
        meeting_mode: input.meeting_mode,
        status: 'SCHEDULED',
        start_time: startIso,
        end_time: endIso,
        timezone: input.timezone || DEFAULT_MEETING_TIMEZONE,
        meet_link: meetLink,
        location:
          input.meeting_mode === 'OFFLINE' || input.meeting_mode === 'SHOOTING'
            ? input.location?.trim() || null
            : null,
        organizer_id: user.id,
        organizer_name: getDisplayName(user),
        organizer_email: user.email,
        participant_ids: participantIds,
        external_attendee_emails: externalEmails,
        department:
          input.meeting_mode === 'SHOOTING'
            ? 'Content'
            : input.department || user.department || null,
        project_id: input.project_id || null,
        visibility: input.visibility || 'PARTICIPANTS_ONLY',
        google_event_id: googleEventId,
        google_calendar_id: googleCalendarId,
        google_html_link: googleHtmlLink,
        synced_with_google: syncedWithGoogle,
        last_synced_at: lastSyncedAt,
        agenda_notes: input.agenda_notes || null,
      })
      .select(ERP_MEETING_COLUMNS)
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    safeRevalidateMeetings()
    return {
      success: true,
      data: data as ErpMeeting,
      warning,
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create meeting',
    }
  }
}

/**
 * Updates an existing meeting. Only the meeting organizer or an Admin can edit.
 */
export async function updateMeetingAction(
  meetingId: string,
  rawInput: UpdateMeetingInput
): Promise<MeetingActionResponse<ErpMeeting>> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: 'Authentication required' }
  }

  const parsed = updateMeetingSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid meeting update payload',
    }
  }

  const admin = await createAdminClient()
  const { data: existing, error: fetchError } = await admin
    .from('erp_meetings')
    .select(ERP_MEETING_COLUMNS)
    .eq('id', meetingId)
    .maybeSingle<ErpMeeting>()

  if (fetchError || !existing) {
    return { success: false, error: 'Meeting not found' }
  }

  if (!canManageMeeting(user, existing)) {
    return { success: false, error: 'Only the organizer or an Admin can edit this meeting' }
  }

  const input = parsed.data
  const nextMode = input.meeting_mode ?? existing.meeting_mode

  let nextStartIso = existing.start_time
  let nextEndIso = existing.end_time
  if (input.date && input.start_time && input.end_time) {
    try {
      nextStartIso = combineISTDateAndTimeToISO(input.date, input.start_time)
      nextEndIso = combineISTDateAndTimeToISO(input.date, input.end_time)
    } catch {
      return { success: false, error: 'Invalid date or time format' }
    }
    if (new Date(nextEndIso).getTime() <= new Date(nextStartIso).getTime()) {
      return { success: false, error: 'End time must be after start time' }
    }
  }

  let nextMeetLink = input.meet_link !== undefined ? input.meet_link?.trim() || null : existing.meet_link
  if (nextMode === 'ONLINE' && nextMeetLink && !isValidMeetingUrl(nextMeetLink)) {
    return { success: false, error: 'Please enter a valid http/https meeting URL' }
  }
  if (nextMode === 'OFFLINE' || nextMode === 'SHOOTING') {
    nextMeetLink = null
  }

  const nextParticipants =
    input.participant_ids !== undefined
      ? Array.from(new Set(input.participant_ids))
      : existing.participant_ids
  const nextExternalEmails =
    input.external_attendee_emails !== undefined
      ? normalizeExternalEmails(input.external_attendee_emails)
      : existing.external_attendee_emails

  const nextLocation =
    nextMode === 'OFFLINE' || nextMode === 'SHOOTING'
      ? (input.location !== undefined ? input.location?.trim() || null : existing.location)
      : null

  if (nextMode === 'SHOOTING' && !nextLocation) {
    return { success: false, error: 'Shoot location is required' }
  }

  let warning: string | undefined
  let lastSyncedAt = existing.last_synced_at

  // Best-effort Google Calendar sync on update
  if (existing.google_event_id && input.status !== 'CANCELLED') {
    try {
      const attendeeEmails = await resolveAttendeeEmails(nextParticipants, nextExternalEmails)
      const { meetLink: updatedMeet } = await updateGoogleCalendarEvent(
        existing.organizer_id,
        existing.google_event_id,
        {
          title: input.title ?? existing.title,
          description: input.description !== undefined ? input.description : existing.description,
          agenda_notes: input.agenda_notes !== undefined ? input.agenda_notes : existing.agenda_notes,
          meeting_mode: nextMode,
          start_time: nextStartIso,
          end_time: nextEndIso,
          timezone: existing.timezone || DEFAULT_MEETING_TIMEZONE,
          location: nextLocation,
          meet_link: nextMeetLink,
          auto_create_meet: nextMode === 'ONLINE' && Boolean(input.auto_create_meet) && !nextMeetLink,
          attendee_emails: attendeeEmails,
        }
      )
      if (nextMode === 'ONLINE' && updatedMeet) {
        nextMeetLink = updatedMeet
      }
      lastSyncedAt = new Date().toISOString()
    } catch (err) {
      warning =
        err instanceof Error
          ? `Meeting updated in ERP, but Google Calendar update failed: ${err.message}`
          : 'Meeting updated in ERP, but Google Calendar update failed.'
    }
  }

  const { data: updated, error: updateError } = await admin
    .from('erp_meetings')
    .update({
      title: input.title ?? existing.title,
      description: input.description !== undefined ? input.description : existing.description,
      meeting_mode: nextMode,
      status: input.status ?? existing.status,
      start_time: nextStartIso,
      end_time: nextEndIso,
      meet_link: nextMeetLink,
      location: nextLocation,
      participant_ids: nextParticipants,
      external_attendee_emails: nextExternalEmails,
      department: input.department !== undefined ? input.department : existing.department,
      project_id: input.project_id !== undefined ? input.project_id : existing.project_id,
      visibility: input.visibility ?? existing.visibility,
      agenda_notes: input.agenda_notes !== undefined ? input.agenda_notes : existing.agenda_notes,
      last_synced_at: lastSyncedAt,
      updated_at: new Date().toISOString(),
    })
    .eq('id', meetingId)
    .select(ERP_MEETING_COLUMNS)
    .single()

  if (updateError) {
    return { success: false, error: updateError.message }
  }

  safeRevalidateMeetings()
  return {
    success: true,
    data: updated as ErpMeeting,
    warning,
  }
}

/**
 * Cancels a meeting (sets status to CANCELLED) and best-effort deletes the linked Google Calendar event.
 */
export async function cancelMeetingAction(
  meetingId: string
): Promise<MeetingActionResponse<ErpMeeting>> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: 'Authentication required' }
  }

  const admin = await createAdminClient()
  const { data: existing, error: fetchError } = await admin
    .from('erp_meetings')
    .select(ERP_MEETING_COLUMNS)
    .eq('id', meetingId)
    .maybeSingle<ErpMeeting>()

  if (fetchError || !existing) {
    return { success: false, error: 'Meeting not found' }
  }

  if (!canManageMeeting(user, existing)) {
    return { success: false, error: 'Only the organizer or an Admin can cancel this meeting' }
  }

  let warning: string | undefined
  if (existing.google_event_id) {
    try {
      await deleteGoogleCalendarEvent(existing.organizer_id, existing.google_event_id)
    } catch (err) {
      warning =
        err instanceof Error
          ? `Meeting cancelled in ERP, but Google Calendar event could not be removed: ${err.message}`
          : 'Meeting cancelled in ERP, but Google Calendar event could not be removed.'
    }
  }

  const { data: updated, error: updateError } = await admin
    .from('erp_meetings')
    .update({
      status: 'CANCELLED',
      updated_at: new Date().toISOString(),
    })
    .eq('id', meetingId)
    .select(ERP_MEETING_COLUMNS)
    .single()

  if (updateError) {
    return { success: false, error: updateError.message }
  }

  safeRevalidateMeetings()
  return {
    success: true,
    data: updated as ErpMeeting,
    warning,
  }
}

/**
 * Two-way / pull sync from the authenticated user's Google Calendar starting from start of today IST.
 * Deduplicates by `(organizer_id, google_event_id)` without duplicating existing ERP schedules.
 */
export async function syncGoogleMeetingsAction(): Promise<
  MeetingActionResponse<{ syncedCount: number; updatedCount: number; insertedCount: number }>
> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: 'Authentication required' }
  }

  const googleStatus = await getGoogleIntegrationStatus(user.id)
  if (!googleStatus.configured) {
    return { success: false, error: 'Google OAuth environment variables are not configured.' }
  }
  if (!googleStatus.connected) {
    return { success: false, error: 'Please connect your Google Calendar first.' }
  }

  try {
    const timeMinIso = getStartOfTodayISTISO()
    const events = await listGoogleCalendarEvents(user.id, timeMinIso, 100)
    const admin = await createAdminClient()
    const connectedEmail = googleStatus.googleEmail?.trim().toLowerCase() || 'primary'

    // Remove any synced meetings belonging to a previously connected Google account
    await admin
      .from('erp_meetings')
      .delete()
      .eq('organizer_id', user.id)
      .eq('synced_with_google', true)
      .neq('google_calendar_id', connectedEmail)

    const { data: existingRows } = await admin
      .from('erp_meetings')
      .select('id, google_event_id')
      .eq('organizer_id', user.id)
      .not('google_event_id', 'is', null)

    const existingMap = new Map<string, string>()
    for (const row of existingRows || []) {
      if (row.google_event_id) existingMap.set(row.google_event_id, row.id)
    }

    let insertedCount = 0
    let updatedCount = 0
    const nowIso = new Date().toISOString()

    for (const ev of events) {
      if (!ev.id || ev.status === 'cancelled') continue

      const startStr = ev.start?.dateTime || (ev.start?.date ? `${ev.start.date}T09:00:00+05:30` : null)
      const endStr = ev.end?.dateTime || (ev.end?.date ? `${ev.end.date}T10:00:00+05:30` : null)
      if (!startStr || !endStr) continue

      const startDate = new Date(startStr)
      const endDate = new Date(endStr)
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
        continue
      }

      const meetLink = extractMeetLinkFromEvent(ev)
      const meetingMode = meetLink ? 'ONLINE' : 'OFFLINE'
      const externalEmails = (ev.attendees || [])
        .map((a) => a.email?.trim().toLowerCase() || '')
        .filter((e) => e.includes('@') && e !== user.email.toLowerCase())

      const existingId = existingMap.get(ev.id)
      if (existingId) {
        const { error } = await admin
          .from('erp_meetings')
          .update({
            title: ev.summary?.trim() || 'Untitled Meeting',
            description: ev.description || null,
            meeting_mode: meetingMode,
            start_time: startDate.toISOString(),
            end_time: endDate.toISOString(),
            meet_link: meetLink,
            location: meetingMode === 'OFFLINE' ? ev.location || null : null,
            google_calendar_id: connectedEmail,
            google_html_link: ev.htmlLink || null,
            synced_with_google: true,
            last_synced_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', existingId)
        if (!error) updatedCount += 1
      } else {
        const { error } = await admin.from('erp_meetings').insert({
          title: ev.summary?.trim() || 'Untitled Meeting',
          description: ev.description || null,
          meeting_mode: meetingMode,
          status: 'SCHEDULED',
          start_time: startDate.toISOString(),
          end_time: endDate.toISOString(),
          timezone: DEFAULT_MEETING_TIMEZONE,
          meet_link: meetLink,
          location: meetingMode === 'OFFLINE' ? ev.location || null : null,
          organizer_id: user.id,
          organizer_name: getDisplayName(user),
          organizer_email: user.email,
          participant_ids: [],
          external_attendee_emails: externalEmails,
          department: user.department || null,
          visibility: 'PARTICIPANTS_ONLY',
          google_event_id: ev.id,
          google_calendar_id: connectedEmail,
          google_html_link: ev.htmlLink || null,
          synced_with_google: true,
          last_synced_at: nowIso,
        })
        if (!error) insertedCount += 1
      }
    }

    safeRevalidateMeetings()
    return {
      success: true,
      data: {
        syncedCount: insertedCount + updatedCount,
        insertedCount,
        updatedCount,
      },
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to sync Google Calendar',
    }
  }
}
