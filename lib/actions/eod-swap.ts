import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser, type AuthUser } from '@/lib/auth'
import {
  formatMinutesAsHHMM,
  getDayOfWeek,
  getISTDateString,
  minutesToCanonicalDecimalHours,
} from '@/lib/utils/time'
import {
  evaluateLateClockInIST,
  formatClockInIST,
  getClockInISTMinutes,
  isOfficeWifiIp,
  OFFICE_LATE_THRESHOLD_MINUTES,
} from '@/lib/utils/office-network'
import { extractOffboardingDate } from '@/lib/utils/attendance-builder'
import { isPayrollFinalized } from '@/lib/services/payroll-records.service'
import { processEODCompOff } from '@/lib/actions/compoff'
import { queueEodActivity } from '@/lib/services/audit-queue.service'
import type {
  CreateEodSwapInput,
  EligibleMissedEodDate,
  EodSwapActionResponse,
  EodSwapEmployeeProfile,
  EodSwapRequest,
  EodSwapStatus,
  ReviewEodSwapInput,
  TrackerVerificationSnapshot,
} from '@/types/eod-swap'

const EOD_SWAP_SELECT_COLUMNS =
  'id, employee_id, missed_date, tasks_accomplished, office_hours, location, blockers, job_card_numbers, tomorrows_plan, photo_url, role_context, swap_reason, tracker_snapshot, status, reviewed_by, reviewed_at, review_remarks, resulting_eod_id, created_at, updated_at'

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '').toLowerCase()
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  )
}

function isHrOrAdminRole(role?: string | null): boolean {
  const upper = String(role || '').trim().toUpperCase()
  return upper === 'ADMIN' || upper === 'SUPER_ADMIN' || upper === 'SUPER ADMIN' || upper === 'HR'
}

function isAdminOnlyRole(role?: string | null): boolean {
  const upper = String(role || '').trim().toUpperCase()
  return upper === 'ADMIN' || upper === 'SUPER_ADMIN' || upper === 'SUPER ADMIN'
}

function formatDayLabelIST(dateStr: string): string {
  try {
    const d = new Date(`${dateStr}T12:00:00+05:30`)
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
    }).format(d)
  } catch {
    return dateStr
  }
}

export function buildTrackerSnapshotFromSessions(
  sessions: Array<{
    clock_in?: string | null
    clock_out?: string | null
    worked_minutes?: number | null
    active_minutes?: number | null
    ip_address?: string | null
    is_office_wifi?: boolean | null
    is_late_entry?: boolean | null
    late_by_minutes?: number | null
  }>
): TrackerVerificationSnapshot {
  if (!sessions || sessions.length === 0) {
    return {
      has_session: false,
      clock_in_time: null,
      clock_in_ist: null,
      clock_out_time: null,
      clock_out_ist: null,
      worked_minutes: 0,
      active_minutes: 0,
      worked_hhmm: '0.00',
      active_hhmm: '0.00',
      is_office_wifi: false,
      is_late_entry: false,
      late_by_minutes: 0,
    }
  }

  const sorted = [...sessions].sort((a, b) =>
    String(a.clock_in || '').localeCompare(String(b.clock_in || ''))
  )
  const earliest = sorted[0]
  const latestWithOut = [...sorted]
    .reverse()
    .find((s) => Boolean(s.clock_out))

  const workedMinutes = sorted.reduce(
    (sum, s) => sum + Math.max(0, Number(s.worked_minutes || 0)),
    0
  )
  const activeMinutes = sorted.reduce(
    (sum, s) => sum + Math.max(0, Number(s.active_minutes || 0)),
    0
  )

  const clockInIso = earliest.clock_in || null
  const clockOutIso = latestWithOut?.clock_out || null

  let isOfficeWifi = Boolean(earliest.is_office_wifi)
  let isLateEntry = Boolean(earliest.is_late_entry)
  let lateByMinutes = Math.max(0, Number(earliest.late_by_minutes || 0))
  let clockInIst: string | null = clockInIso ? formatClockInIST(clockInIso) : null

  if (clockInIso) {
    const evalRes = evaluateLateClockInIST(clockInIso, earliest.ip_address)
    clockInIst = evalRes.clockInTimeIST || clockInIst
    isOfficeWifi = isOfficeWifi || evalRes.isOfficeWifi || isOfficeWifiIp(earliest.ip_address)
    if (isOfficeWifi) {
      const mins = getClockInISTMinutes(clockInIso)
      if (mins !== null && mins > OFFICE_LATE_THRESHOLD_MINUTES) {
        isLateEntry = true
        lateByMinutes = Math.max(lateByMinutes, mins - OFFICE_LATE_THRESHOLD_MINUTES)
      }
    }
  }

  const workedDecimal = minutesToCanonicalDecimalHours(workedMinutes)
  const activeDecimal = minutesToCanonicalDecimalHours(activeMinutes)

  return {
    has_session: true,
    clock_in_time: clockInIso,
    clock_in_ist: clockInIst,
    clock_out_time: clockOutIso,
    clock_out_ist: clockOutIso ? formatClockInIST(clockOutIso) : null,
    worked_minutes: workedMinutes,
    active_minutes: activeMinutes,
    worked_hhmm: workedDecimal > 0 ? formatMinutesAsHHMM(workedMinutes) : '0.00',
    active_hhmm: activeDecimal > 0 ? formatMinutesAsHHMM(activeMinutes) : '0.00',
    is_office_wifi: isOfficeWifi,
    is_late_entry: isLateEntry,
    late_by_minutes: lateByMinutes,
  }
}

async function fetchTrackerSnapshotForDate(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  employeeId: string,
  targetDate: string
): Promise<TrackerVerificationSnapshot> {
  try {
    const { data, error } = await admin
      .from('time_sessions')
      .select(
        'clock_in, clock_out, worked_minutes, active_minutes, ip_address, is_office_wifi, is_late_entry, late_by_minutes'
      )
      .eq('employee_id', employeeId)
      .eq('session_date', targetDate)
      .order('clock_in', { ascending: true })

    if (!error && Array.isArray(data)) {
      return buildTrackerSnapshotFromSessions(data)
    }

    // Fallback if office Wi-Fi columns aren't migrated yet
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const { data: coreData } = await admin
        .from('time_sessions')
        .select('clock_in, clock_out, worked_minutes, active_minutes, ip_address')
        .eq('employee_id', employeeId)
        .eq('session_date', targetDate)
        .order('clock_in', { ascending: true })
      return buildTrackerSnapshotFromSessions(coreData || [])
    }
  } catch {
    // Non-fatal
  }
  return buildTrackerSnapshotFromSessions([])
}

async function resolveEmployeeEmploymentBounds(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  user: AuthUser
): Promise<{
  onboardingId: string | null
  joiningDate: string | null
  offboardingDate: string | null
  isInactive: boolean
}> {
  let onboardingRow: any = null
  if (user.employee_id) {
    const { data } = await admin
      .from('employee_onboarding')
      .select('id, joining_date, employment_status, deactivated_at, notes, updated_at')
      .eq('employee_id_number', user.employee_id)
      .maybeSingle()
    onboardingRow = data
  }
  if (!onboardingRow) {
    const { data } = await admin
      .from('employee_onboarding')
      .select('id, joining_date, employment_status, deactivated_at, notes, updated_at')
      .eq('id', user.id)
      .maybeSingle()
    onboardingRow = data
  }

  const statusLower = String(onboardingRow?.employment_status || '').trim().toLowerCase()
  const isInactive =
    statusLower === 'inactive' ||
    statusLower === 'terminated' ||
    statusLower === 'resigned' ||
    statusLower === 'offboarded'

  return {
    onboardingId: onboardingRow?.id ? String(onboardingRow.id) : user.onboarding_id || null,
    joiningDate: onboardingRow?.joining_date ? String(onboardingRow.joining_date).split('T')[0] : null,
    offboardingDate: extractOffboardingDate(onboardingRow),
    isInactive,
  }
}

async function notifySwapRecipients(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  rows: Array<{
    user_id: string
    title: string
    message: string
    link: string
    metadata: Record<string, unknown>
  }>
) {
  if (!rows || rows.length === 0) return
  try {
    const payload = rows.map((r) => ({
      user_id: r.user_id,
      title: r.title,
      message: r.message,
      link: r.link,
      type: 'eod_swap',
      is_read: false,
      metadata: r.metadata,
    }))
    const { error } = await admin.from('notifications').insert(payload)
    if (error && !isMissingTableError(error)) {
      console.warn('[EODSwap] Notification insert warning:', error.message)
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Validates whether a missed_date is eligible for a Missing EOD Swap Request
 * under current open payroll month and employment guardrails.
 */
async function validateEligibleMissedDate(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  user: AuthUser,
  missedDate: string
): Promise<{
  ok: boolean
  error?: string
  bounds?: Awaited<ReturnType<typeof resolveEmployeeEmploymentBounds>>
}> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(missedDate)) {
    return { ok: false, error: 'Please select a valid missed date (YYYY-MM-DD).' }
  }

  const todayIST = getISTDateString()
  if (missedDate >= todayIST) {
    return {
      ok: false,
      error: 'Swap requests are only allowed for past missed dates. Use Today’s EOD for today.',
    }
  }

  const [todayYear, todayMonth] = todayIST.split('-').map(Number)
  const [missedYear, missedMonth] = missedDate.split('-').map(Number)

  if (missedYear !== todayYear || missedMonth !== todayMonth) {
    return {
      ok: false,
      error: 'Swap requests can only be submitted for missed dates in the current open month.',
    }
  }

  const finalized = await isPayrollFinalized(missedYear, missedMonth)
  if (finalized) {
    return {
      ok: false,
      error: 'Payroll for this month is already finalized. Swap requests are locked.',
    }
  }

  const bounds = await resolveEmployeeEmploymentBounds(admin, user)
  if (bounds.isInactive) {
    return { ok: false, error: 'Inactive or offboarded employees cannot submit EOD swap requests.' }
  }
  if (bounds.joiningDate && missedDate < bounds.joiningDate) {
    return { ok: false, error: 'Cannot submit a swap request before your joining date.' }
  }
  if (bounds.offboardingDate && missedDate > bounds.offboardingDate) {
    return { ok: false, error: 'Cannot submit a swap request after your offboarding date.' }
  }

  const [existingEodRes, existingSwapRes, leaveRes] = await Promise.all([
    admin
      .from('eod_reports')
      .select('id, status')
      .eq('employee_id', user.id)
      .eq('report_date', missedDate)
      .limit(1)
      .maybeSingle(),
    admin
      .from('eod_swap_requests')
      .select('id, status')
      .eq('employee_id', user.id)
      .eq('missed_date', missedDate)
      .in('status', ['Pending', 'Approved'])
      .limit(1)
      .maybeSingle(),
    (() => {
      const empFilters = [user.id, bounds.onboardingId, user.employee_id].filter(Boolean) as string[]
      return admin
        .from('leave_requests')
        .select('id, request_type, leave_type, is_half_day, status, start_date, end_date')
        .in('employee_id', empFilters)
        .in('status', ['Approved', 'Approved HR'])
        .lte('start_date', missedDate)
        .gte('end_date', missedDate)
    })(),
  ])

  if (existingEodRes.data) {
    return {
      ok: false,
      error: `An EOD report (${existingEodRes.data.status}) already exists for ${missedDate}.`,
    }
  }

  if (existingSwapRes.error && isMissingTableError(existingSwapRes.error)) {
    return {
      ok: false,
      error: 'EOD Swap Requests table is not yet migrated in Supabase. Run pending migrations.',
    }
  }

  if (existingSwapRes.data) {
    return {
      ok: false,
      error: `A ${existingSwapRes.data.status} swap request already exists for ${missedDate}.`,
    }
  }

  const fullDayLeave = (leaveRes.data || []).find((l: any) => !l.is_half_day)
  if (fullDayLeave) {
    return {
      ok: false,
      error: `You already have an approved full-day ${fullDayLeave.leave_type || fullDayLeave.request_type || 'Leave'} on ${missedDate}.`,
    }
  }

  return { ok: true, bounds }
}

/**
 * Computes eligible missed working dates in the current open IST month
 * for the signed-in user, enriched with Time Tracker snapshots.
 */
export async function getEligibleMissedEodDates(
  userOverride?: AuthUser
): Promise<EodSwapActionResponse<EligibleMissedEodDate[]>> {
  try {
    const user = userOverride || (await getCurrentUser())
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const todayIST = getISTDateString()
    const [year, month, todayDay] = todayIST.split('-').map(Number)
    if (todayDay <= 1) {
      return { success: true, data: [] }
    }

    const finalized = await isPayrollFinalized(year, month)
    if (finalized) {
      return { success: true, data: [] }
    }

    const admin = await createAdminClient()
    const bounds = await resolveEmployeeEmploymentBounds(admin, user)
    if (bounds.isInactive) {
      return { success: true, data: [] }
    }

    const monthPrefix = `${year}-${String(month).padStart(2, '0')}`
    const monthStart = `${monthPrefix}-01`
    const yesterdayDay = todayDay - 1
    const monthYesterday = `${monthPrefix}-${String(yesterdayDay).padStart(2, '0')}`
    const empKeys = [user.id, bounds.onboardingId, user.employee_id].filter(Boolean) as string[]

    const [eodsRes, swapsRes, holidaysRes, leavesRes, sessionsRes] = await Promise.all([
      admin
        .from('eod_reports')
        .select('report_date')
        .eq('employee_id', user.id)
        .gte('report_date', monthStart)
        .lte('report_date', monthYesterday),
      admin
        .from('eod_swap_requests')
        .select('missed_date, status')
        .eq('employee_id', user.id)
        .in('status', ['Pending', 'Approved'])
        .gte('missed_date', monthStart)
        .lte('missed_date', monthYesterday),
      admin
        .from('holidays')
        .select('date, name, holiday_type')
        .gte('date', monthStart)
        .lte('date', monthYesterday),
      admin
        .from('leave_requests')
        .select('start_date, end_date, is_half_day, status')
        .in('employee_id', empKeys)
        .in('status', ['Approved', 'Approved HR'])
        .lte('start_date', monthYesterday)
        .gte('end_date', monthStart),
      admin
        .from('time_sessions')
        .select(
          'session_date, clock_in, clock_out, worked_minutes, active_minutes, ip_address, is_office_wifi, is_late_entry, late_by_minutes'
        )
        .eq('employee_id', user.id)
        .gte('session_date', monthStart)
        .lte('session_date', monthYesterday)
        .order('clock_in', { ascending: true }),
    ])

    const existingEodDates = new Set((eodsRes.data || []).map((r: any) => String(r.report_date)))
    const activeSwapDates = new Set((swapsRes.data || []).map((r: any) => String(r.missed_date)))

    const paidHolidayMap = new Map<string, string>()
    for (const h of holidaysRes.data || []) {
      const hType = String((h as any).holiday_type || '').toLowerCase()
      if (hType.includes('paid') || hType === 'holiday') {
        paidHolidayMap.set(String((h as any).date), String((h as any).name || 'Company Holiday'))
      }
    }

    const fullDayLeaveDates = new Set<string>()
    for (const l of leavesRes.data || []) {
      if ((l as any).is_half_day) continue
      const s = String((l as any).start_date || '').split('T')[0]
      const e = String((l as any).end_date || '').split('T')[0]
      if (!s || !e) continue
      const [sy, sm, sd] = s.split('-').map(Number)
      const [ey, em, ed] = e.split('-').map(Number)
      const curr = new Date(sy, sm - 1, sd)
      const end = new Date(ey, em - 1, ed)
      while (curr <= end) {
        const dKey = `${curr.getFullYear()}-${String(curr.getMonth() + 1).padStart(2, '0')}-${String(curr.getDate()).padStart(2, '0')}`
        fullDayLeaveDates.add(dKey)
        curr.setDate(curr.getDate() + 1)
      }
    }

    const sessionsByDate = new Map<string, any[]>()
    const rawSessions = !sessionsRes.error ? sessionsRes.data || [] : []
    for (const sess of rawSessions) {
      const dk = String((sess as any).session_date || '')
      if (!dk) continue
      if (!sessionsByDate.has(dk)) sessionsByDate.set(dk, [])
      sessionsByDate.get(dk)!.push(sess)
    }

    const eligible: EligibleMissedEodDate[] = []
    for (let d = yesterdayDay; d >= 1; d--) {
      const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`
      if (bounds.joiningDate && dateStr < bounds.joiningDate) continue
      if (bounds.offboardingDate && dateStr > bounds.offboardingDate) continue
      if (existingEodDates.has(dateStr)) continue
      if (activeSwapDates.has(dateStr)) continue
      if (fullDayLeaveDates.has(dateStr)) continue

      const daySessions = sessionsByDate.get(dateStr) || []
      const tracker = buildTrackerSnapshotFromSessions(daySessions)
      const isSunday = getDayOfWeek(dateStr) === 0
      const holidayName = paidHolidayMap.get(dateStr) || null
      const isSundayOrHoliday = isSunday || Boolean(holidayName)

      // Regular working days (Mon–Sat excluding paid holidays) are always eligible;
      // Sundays/Holidays are eligible only if the employee actually clocked in on Time Tracker.
      if (isSundayOrHoliday && !tracker.has_session) {
        continue
      }

      eligible.push({
        date: dateStr,
        dayLabel: formatDayLabelIST(dateStr),
        isSundayOrHoliday,
        holidayName: isSunday ? 'Sunday' : holidayName,
        tracker,
      })
    }

    return { success: true, data: eligible }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to compute eligible missed dates.' }
  }
}

/**
 * Creates a Missing EOD Swap Request after verifying open payroll month,
 * absence of duplicate EOD/swap, mandatory reason, and Time Tracker logs.
 */
export async function submitEodSwapRequest(
  input: CreateEodSwapInput,
  userOverride?: AuthUser
): Promise<EodSwapActionResponse<EodSwapRequest>> {
  try {
    const user = userOverride || (await getCurrentUser())
    if (!user) {
      return { success: false, error: 'Unauthorized: Authentication required' }
    }

    const reason = String(input.swap_reason || '').trim()
    if (reason.length < 10) {
      return {
        success: false,
        error: 'Please enter a valid reason (minimum 10 characters) explaining why EOD was missed.',
      }
    }

    const tasks = String(input.tasks_accomplished || '').trim()
    if (!tasks) {
      return { success: false, error: 'Tasks accomplished is required.' }
    }

    if (!Number.isFinite(input.office_hours) || input.office_hours <= 0 || input.office_hours > 24) {
      return { success: false, error: 'Worked hours must be greater than 0.00 and at most 24.00.' }
    }

    if (input.location === 'Field' && !input.photo_url) {
      return { success: false, error: 'Field photo is required when location is Field.' }
    }

    const admin = await createAdminClient()
    const check = await validateEligibleMissedDate(admin, user, input.missed_date)
    if (!check.ok) {
      return { success: false, error: check.error || 'Selected date is not eligible for swap.' }
    }

    const tracker = await fetchTrackerSnapshotForDate(admin, user.id, input.missed_date)

    const { data: inserted, error } = await admin
      .from('eod_swap_requests')
      .insert({
        employee_id: user.id,
        missed_date: input.missed_date,
        tasks_accomplished: tasks,
        office_hours: input.office_hours,
        location: input.location,
        blockers: String(input.blockers || 'None').trim() || 'None',
        job_card_numbers: String(input.job_card_numbers || '').trim(),
        tomorrows_plan: String(input.tomorrows_plan || '').trim(),
        photo_url: input.photo_url || null,
        role_context: input.role_context || (user.role === 'HR' ? 'HR' : 'Employee'),
        swap_reason: reason,
        tracker_snapshot: tracker,
        status: 'Pending',
      })
      .select(EOD_SWAP_SELECT_COLUMNS)
      .single()

    if (error || !inserted) {
      if (error?.code === '23505') {
        return {
          success: false,
          error: `An active swap request already exists for ${input.missed_date}.`,
        }
      }
      return { success: false, error: error?.message || 'Failed to submit EOD swap request.' }
    }

    queueEodActivity(
      'EOD_SWAP_REQUESTED',
      user.email || 'unknown',
      user.id,
      user.id,
      {
        missed_date: input.missed_date,
        office_hours: input.office_hours,
        tracker_has_session: tracker.has_session,
      }
    )

    // Notify Admin & HR reviewers
    try {
      const { data: reviewers } = await admin
        .from('profiles')
        .select('id, role')
        .in('role', ['Admin', 'HR', 'SUPER_ADMIN', 'Super Admin'])
      const senderName = user.employee_name || user.email || 'Employee'
      const recipientIds = Array.from(
        new Set(
          (reviewers || [])
            .map((r: any) => String(r.id))
            .filter((id) => id && id !== user.id)
        )
      )
      await notifySwapRecipients(
        admin,
        recipientIds.map((uid) => ({
          user_id: uid,
          title: 'Missing EOD Swap Request',
          message: `${senderName} requested backdated EOD recovery for ${input.missed_date} (${formatDayLabelIST(input.missed_date)}).`,
          link: '/eod?tab=swap-requests',
          metadata: {
            swap_request_id: inserted.id,
            missed_date: input.missed_date,
            employee_id: user.id,
            sender_name: senderName,
          },
        }))
      )
    } catch {
      // Non-fatal notification failure
    }

    return { success: true, data: inserted as EodSwapRequest }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to submit swap request.' }
  }
}

/**
 * Fetches Missing EOD Swap Requests:
 * - Regular employees see only their own requests.
 * - Admin & HR see all organization swap requests enriched with profile metadata.
 */
export async function getEodSwapRequests(options?: {
  status?: EodSwapStatus | 'All'
  employeeId?: string
  userOverride?: AuthUser
}): Promise<EodSwapActionResponse<EodSwapRequest[]>> {
  try {
    const user = options?.userOverride || (await getCurrentUser())
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const canManage = isHrOrAdminRole(user.role)
    const admin = await createAdminClient()

    let query = admin
      .from('eod_swap_requests')
      .select(EOD_SWAP_SELECT_COLUMNS)
      .order('missed_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(200)

    if (!canManage) {
      query = query.eq('employee_id', user.id)
    } else if (options?.employeeId && options.employeeId !== 'all') {
      query = query.eq('employee_id', options.employeeId)
    }

    if (options?.status && options.status !== 'All') {
      query = query.eq('status', options.status)
    }

    const { data, error } = await query
    if (error) {
      if (isMissingTableError(error)) {
        return { success: true, data: [] }
      }
      return { success: false, error: error.message || 'Failed to load swap requests.' }
    }

    const rows = (data || []) as EodSwapRequest[]
    if (rows.length === 0) {
      return { success: true, data: [] }
    }

    // Batch-resolve employee & reviewer names + finalized payroll status by (year, month)
    const profileIds = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.employee_id, r.reviewed_by])
          .filter((id): id is string => Boolean(id))
      )
    )

    const profileMap = new Map<string, EodSwapEmployeeProfile & { name: string }>()
    if (profileIds.length > 0) {
      const { data: profiles } = await admin
        .from('profiles')
        .select('id, first_name, last_name, employee_id, department')
        .in('id', profileIds)

      for (const p of profiles || []) {
        profileMap.set(String(p.id), {
          first_name: p.first_name || null,
          last_name: p.last_name || null,
          employee_id: p.employee_id || null,
          department: p.department || null,
          name: `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.employee_id || 'Employee',
        })
      }
    }

    const uniqueMonths = Array.from(
      new Set(
        rows
          .map((r) => String(r.missed_date || '').slice(0, 7))
          .filter((ym) => /^\d{4}-\d{2}$/.test(ym))
      )
    )
    const lockMap = new Map<string, boolean>()
    await Promise.all(
      uniqueMonths.map(async (ym) => {
        const [y, m] = ym.split('-').map(Number)
        lockMap.set(ym, await isPayrollFinalized(y, m))
      })
    )

    const enriched: EodSwapRequest[] = rows.map((row) => {
      const prof = profileMap.get(row.employee_id)
      const reviewer = row.reviewed_by ? profileMap.get(row.reviewed_by) : null
      const ym = String(row.missed_date || '').slice(0, 7)
      return {
        ...row,
        profiles: prof
          ? {
              first_name: prof.first_name,
              last_name: prof.last_name,
              employee_id: prof.employee_id,
              department: prof.department,
            }
          : null,
        reviewer_name: reviewer?.name || null,
        is_payroll_locked: lockMap.get(ym) ?? false,
      }
    })

    return { success: true, data: enriched }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load EOD swap requests.' }
  }
}

/**
 * Allows an employee to cancel their own Pending swap request before Admin/HR review.
 */
export async function cancelEodSwapRequest(
  requestId: string,
  userOverride?: AuthUser
): Promise<EodSwapActionResponse<null>> {
  try {
    const user = userOverride || (await getCurrentUser())
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const admin = await createAdminClient()
    const { data: existing, error: fetchErr } = await admin
      .from('eod_swap_requests')
      .select('id, employee_id, status')
      .eq('id', requestId)
      .maybeSingle()

    if (fetchErr || !existing) {
      return { success: false, error: 'Swap request not found.' }
    }
    if (existing.employee_id !== user.id && !isAdminOnlyRole(user.role)) {
      return { success: false, error: 'You can only cancel your own swap requests.' }
    }
    if (existing.status !== 'Pending') {
      return { success: false, error: `Cannot cancel a request that is already ${existing.status}.` }
    }

    const { error: updateErr } = await admin
      .from('eod_swap_requests')
      .update({
        status: 'Cancelled',
        updated_at: new Date().toISOString(),
      })
      .eq('id', requestId)

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to cancel swap request.' }
    }

    return { success: true, data: null }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to cancel swap request.' }
  }
}

/**
 * Admin / HR Review of a Missing EOD Swap Request.
 * When Approved, atomically inserts an Approved record in public.eod_reports for `missed_date`
 * with server-verified Time Tracker clock-in / Wi-Fi / late-entry metadata,
 * triggering Attendance, Comp-Off, and Payroll recovery without modifying payroll logic.
 */
export async function reviewEodSwapRequest(
  input: ReviewEodSwapInput,
  reviewerOverride?: AuthUser
): Promise<EodSwapActionResponse<{ swapRequest: EodSwapRequest; eodId?: string }>> {
  try {
    const reviewer = reviewerOverride || (await getCurrentUser())
    if (!reviewer) {
      return { success: false, error: 'Unauthorized: Authentication required' }
    }
    if (!isHrOrAdminRole(reviewer.role)) {
      return { success: false, error: 'Forbidden: Only Admin or HR can review EOD swap requests.' }
    }

    const admin = await createAdminClient()
    const { data: reqRow, error: fetchErr } = await admin
      .from('eod_swap_requests')
      .select(EOD_SWAP_SELECT_COLUMNS)
      .eq('id', input.requestId)
      .maybeSingle()

    if (fetchErr || !reqRow) {
      return { success: false, error: 'Swap request not found.' }
    }

    if (reqRow.employee_id === reviewer.id && !isAdminOnlyRole(reviewer.role)) {
      return { success: false, error: 'You cannot approve or reject your own swap request.' }
    }

    if (reqRow.status !== 'Pending') {
      return { success: false, error: `Swap request is already ${reqRow.status}.` }
    }

    const remarks = String(input.reviewRemarks || '').trim()
    if (input.action === 'Reject' && !remarks) {
      return { success: false, error: 'Rejection reason is required.' }
    }

    const [missedYear, missedMonth] = String(reqRow.missed_date).split('-').map(Number)
    const finalized = await isPayrollFinalized(missedYear, missedMonth)
    if (finalized) {
      return {
        success: false,
        error: 'Payroll for that month has already been finalized. Swap approval is blocked.',
      }
    }

    const nowIso = new Date().toISOString()

    if (input.action === 'Reject') {
      const { data: rejectedRow, error: rejErr } = await admin
        .from('eod_swap_requests')
        .update({
          status: 'Rejected',
          reviewed_by: reviewer.id,
          reviewed_at: nowIso,
          review_remarks: remarks,
          updated_at: nowIso,
        })
        .eq('id', reqRow.id)
        .select(EOD_SWAP_SELECT_COLUMNS)
        .single()

      if (rejErr || !rejectedRow) {
        return { success: false, error: rejErr?.message || 'Failed to reject swap request.' }
      }

      queueEodActivity(
        'EOD_SWAP_REJECTED',
        reviewer.email || 'unknown',
        reviewer.id,
        reqRow.employee_id,
        { swap_request_id: reqRow.id, missed_date: reqRow.missed_date, reason: remarks }
      )

      await notifySwapRecipients(admin, [
        {
          user_id: reqRow.employee_id,
          title: 'EOD Swap Request Rejected',
          message: `Your missing EOD request for ${reqRow.missed_date} was rejected: ${remarks}`,
          link: '/eod?tab=swap-requests',
          metadata: {
            swap_request_id: reqRow.id,
            missed_date: reqRow.missed_date,
            status: 'Rejected',
          },
        },
      ])

      return { success: true, data: { swapRequest: rejectedRow as EodSwapRequest } }
    }

    // Approve path: ensure no EOD already exists on missed_date
    const { data: existingEod } = await admin
      .from('eod_reports')
      .select('id, status')
      .eq('employee_id', reqRow.employee_id)
      .eq('report_date', reqRow.missed_date)
      .limit(1)
      .maybeSingle()

    if (existingEod) {
      return {
        success: false,
        error: `An EOD report (${existingEod.status}) already exists for ${reqRow.missed_date}. Reject this duplicate request instead.`,
      }
    }

    const tracker =
      (reqRow.tracker_snapshot as TrackerVerificationSnapshot | null) ||
      (await fetchTrackerSnapshotForDate(admin, reqRow.employee_id, reqRow.missed_date))

    const baseEodInsert = {
      employee_id: reqRow.employee_id,
      report_date: reqRow.missed_date,
      tasks_accomplished: reqRow.tasks_accomplished,
      office_hours: reqRow.office_hours,
      location: reqRow.location || 'Office',
      blockers: reqRow.blockers || 'None',
      photo_url: reqRow.photo_url || null,
      status: 'Approved',
      submitted_by: reqRow.employee_id,
      submitted_at: reqRow.created_at || nowIso,
      job_card_numbers: reqRow.job_card_numbers || '',
      tomorrows_plan: reqRow.tomorrows_plan || '',
      role_context: reqRow.role_context || 'Employee',
      approved_by: reviewer.id,
      approved_at: nowIso,
    }

    const telemetryFields = {
      clock_in_time: tracker?.clock_in_time || null,
      is_office_wifi: Boolean(tracker?.is_office_wifi),
      is_late_entry: Boolean(tracker?.is_late_entry),
      late_by_minutes: Number(tracker?.late_by_minutes || 0),
    }

    let { data: createdEod, error: insertErr } = await admin
      .from('eod_reports')
      .insert({ ...baseEodInsert, ...telemetryFields })
      .select('id')
      .single()

    if (
      insertErr &&
      (insertErr.code === 'PGRST204' ||
        insertErr.code === '42703' ||
        insertErr.message?.includes('does not exist'))
    ) {
      const fallback = await admin
        .from('eod_reports')
        .insert(baseEodInsert)
        .select('id')
        .single()
      createdEod = fallback.data
      insertErr = fallback.error
    }

    if (insertErr || !createdEod?.id) {
      return {
        success: false,
        error: insertErr?.message || 'Failed to create approved EOD record for missed date.',
      }
    }

    const { data: approvedRow, error: updErr } = await admin
      .from('eod_swap_requests')
      .update({
        status: 'Approved',
        reviewed_by: reviewer.id,
        reviewed_at: nowIso,
        review_remarks: remarks || null,
        resulting_eod_id: createdEod.id,
        updated_at: nowIso,
      })
      .eq('id', reqRow.id)
      .select(EOD_SWAP_SELECT_COLUMNS)
      .single()

    if (updErr || !approvedRow) {
      return {
        success: false,
        error: updErr?.message || 'Approved EOD created, but failed updating swap request status.',
      }
    }

    // Ensure Comp-Off ledger matches DB trigger / policy identically to reviewEOD
    await processEODCompOff(
      createdEod.id,
      reqRow.employee_id,
      Number(reqRow.office_hours),
      'Approved',
      {
        reportDate: reqRow.missed_date,
        supabaseClient: admin,
      }
    )

    queueEodActivity(
      'EOD_SWAP_APPROVED',
      reviewer.email || 'unknown',
      reviewer.id,
      reqRow.employee_id,
      {
        swap_request_id: reqRow.id,
        resulting_eod_id: createdEod.id,
        missed_date: reqRow.missed_date,
      }
    )

    await notifySwapRecipients(admin, [
      {
        user_id: reqRow.employee_id,
        title: 'EOD Swap Request Approved',
        message: `Your missing EOD request for ${reqRow.missed_date} (${formatDayLabelIST(reqRow.missed_date)}) was approved and posted to your EOD & attendance record.`,
        link: '/eod?tab=swap-requests',
        metadata: {
          swap_request_id: reqRow.id,
          resulting_eod_id: createdEod.id,
          missed_date: reqRow.missed_date,
          status: 'Approved',
        },
      },
    ])

    return {
      success: true,
      data: {
        swapRequest: approvedRow as EodSwapRequest,
        eodId: createdEod.id,
      },
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to review swap request.' }
  }
}
