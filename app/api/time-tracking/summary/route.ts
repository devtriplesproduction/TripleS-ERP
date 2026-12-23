import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js'
import { evaluateLateClockInIST } from '@/lib/utils/office-network'
import { withApiTiming } from '@/lib/utils/api-timing'

let _summaryAdminSupa: ReturnType<typeof createSupabaseAdmin<any>> | null = null
function getSummaryAdminSupabase() {
  if (!_summaryAdminSupa) {
    _summaryAdminSupa = createSupabaseAdmin<any>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    )
  }
  return _summaryAdminSupa
}

export const GET = withApiTiming('/api/time-tracking/summary', async (req: NextRequest) => {
  const tStart = performance.now()
  try {
    const user = await getCurrentUser()
    const tAuth = performance.now()
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Authentication required' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(req.url)
    
    // Allow Admin and HR to query other employees; regular employees query only their own profile
    const requestedEmployeeId = searchParams.get('employeeId')
    const canQueryOthers = user.role === 'Admin' || user.role === 'HR'

    const isSelf = !requestedEmployeeId ||
      requestedEmployeeId === user.id ||
      (user.employee_id && requestedEmployeeId === user.employee_id) ||
      (user.onboarding_id && requestedEmployeeId === user.onboarding_id)

    if (!isSelf && !canQueryOthers) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient permissions to view another employee time summary' },
        { status: 403 }
      )
    }
    const targetEmployeeId = isSelf ? user.id : requestedEmployeeId!

    // Default to Asia/Kolkata business date
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date())
    const date = searchParams.get('date') || today
    const isToday = date === today
    const now = Date.now()

    const adminSupa = getSummaryAdminSupabase()

    // Helper to test if a string is a valid UUID
    const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)

    // Resolve profile to canonical UUID safely without type mismatch on UUID columns
    let canonicalUuid: string | null = null

    if (isUuid(targetEmployeeId)) {
      canonicalUuid = targetEmployeeId
    } else {
      // Query profiles by employee_id string (e.g. "EMP-003")
      const { data: profile } = await adminSupa
        .from('profiles')
        .select('id, employee_id')
        .eq('employee_id', targetEmployeeId)
        .maybeSingle()

      if (profile?.id) {
        canonicalUuid = profile.id
      } else {
        // Fallback check in employee_onboarding
        const { data: ob } = await adminSupa
          .from('employee_onboarding')
          .select('id, employee_id_number')
          .eq('employee_id_number', targetEmployeeId)
          .maybeSingle()

        if (ob?.employee_id_number) {
          const { data: p } = await adminSupa
            .from('profiles')
            .select('id')
            .eq('employee_id', ob.employee_id_number)
            .maybeSingle()
          if (p?.id) canonicalUuid = p.id
        }
      }
    }

    // When no valid profile UUID is found, return clean empty state
    if (!canonicalUuid) {
      return NextResponse.json({
        success: true,
        employeeId: targetEmployeeId,
        date,
        totalWorkedMinutes: 0,
        totalActiveMinutes: 0,
        activeHoursDecimal: 0,
        formattedWorked: '0h 00m',
        formattedActive: '0h 00m',
        formattedHHMM: '0.00',
        sessions: [],
        isEmpty: true
      })
    }

    // time_sessions.employee_id is strictly a UUID column referencing profiles.id
    // Filter in SQL by target date or active (un-clocked-out) sessions to avoid full-history scans
    const tLookup = performance.now()
    let { data: rawSessions, error } = await adminSupa
      .from('time_sessions')
      .select('id, employee_id, session_date, clock_in, clock_out, status, worked_minutes, active_minutes, suspended_seconds, ip_address, is_office_wifi, is_late_entry, late_by_minutes')
      .eq('employee_id', canonicalUuid)
      .or(`session_date.eq.${date},clock_out.is.null`)

    if (
      error &&
      (error.code === '42703' ||
        error.code === 'PGRST204' ||
        error.message?.includes('does not exist'))
    ) {
      const fallback = await adminSupa
        .from('time_sessions')
        .select('id, employee_id, session_date, clock_in, clock_out, status, worked_minutes, active_minutes, suspended_seconds')
        .eq('employee_id', canonicalUuid)
        .or(`session_date.eq.${date},clock_out.is.null`)
      rawSessions = fallback.data as any
      error = fallback.error
    }
    const tSessions = performance.now()

    if (error) {
      console.error('[API /api/time-tracking/summary] Database error:', error)
      return NextResponse.json(
        { success: false, error: 'Failed to retrieve tracking sessions: ' + error.message },
        { status: 500 }
      )
    }

    // Filter sessions belonging to target date or ongoing today
    const sessions = (rawSessions || []).filter(s => {
      if (s.session_date === date) return true
      if (isToday && !s.clock_out && (s.status === 'working' || s.status === 'on_break')) return true
      return false
    })

    // When no sessions exist, return clean empty state with ZERO hours (NEVER mock data)
    if (!sessions || sessions.length === 0) {
      return NextResponse.json({
        success: true,
        employeeId: targetEmployeeId,
        date,
        totalWorkedMinutes: 0,
        totalActiveMinutes: 0,
        activeHoursDecimal: 0,
        formattedWorked: '0h 00m',
        formattedActive: '0h 00m',
        formattedHHMM: '0.00',
        sessions: [],
        isEmpty: true
      })
    }

    // Fetch breaks for active sessions to calculate live worked minutes
    const sessionIds = sessions.map(s => s.id)
    let sessionBreaks: any[] = []
    if (sessionIds.length > 0) {
      const { data: bData } = await adminSupa
        .from('session_breaks')
        .select('session_id, start_time, end_time')
        .in('session_id', sessionIds)
      if (bData) sessionBreaks = bData
    }
    const tBreaks = performance.now()

    const breaksBySession = new Map<string, any[]>()
    for (const b of sessionBreaks) {
      const list = breaksBySession.get(b.session_id)
      if (list) list.push(b)
      else breaksBySession.set(b.session_id, [b])
    }

    // Accumulate all non-overlapping sessions with real-time dynamic duration for open sessions
    let totalWorked = 0
    let totalActive = 0

    const formattedSessionsList = sessions.map(s => {
      let sWorked = s.worked_minutes || 0
      let sActive = s.active_minutes || 0

      if (!s.clock_out && isToday && (s.status === 'working' || s.status === 'on_break')) {
        const cIn = new Date(s.clock_in).getTime()
        if (!isNaN(cIn)) {
          const sBreaks = breaksBySession.get(s.id) || []
          let bMs = 0
          for (const b of sBreaks) {
            const bStart = new Date(b.start_time).getTime()
            const bEnd = b.end_time ? new Date(b.end_time).getTime() : now
            bMs += Math.max(0, bEnd - bStart)
          }
          const suspMs = (s.suspended_seconds || 0) * 1000
          const elapsedWorkedMins = Math.floor(Math.max(0, now - cIn - bMs - suspMs) / 60000)
          sWorked = Math.max(sWorked, elapsedWorkedMins)
        }
      }

      sActive = Math.min(sWorked, sActive)
      totalWorked += sWorked
      totalActive += sActive

      return {
        ...s,
        worked_minutes: sWorked,
        active_minutes: sActive
      }
    })

    totalActive = Math.min(totalWorked, totalActive)
    const activeHoursDecimal = Number((totalActive / 60).toFixed(6))

    const workedH = Math.floor(totalWorked / 60)
    const workedM = totalWorked % 60
    const activeH = Math.floor(totalActive / 60)
    const activeM = totalActive % 60

    // Evaluate earliest clock_in for this date
    const sortedByClockIn = [...sessions]
      .filter((s) => Boolean(s.clock_in))
      .sort((a, b) => new Date(a.clock_in).getTime() - new Date(b.clock_in).getTime())
    const earliestSession = sortedByClockIn[0]
    const clockInEval = earliestSession?.clock_in
      ? evaluateLateClockInIST(earliestSession.clock_in, (earliestSession as any).ip_address)
      : null
    const isOfficeWifi =
      Boolean((earliestSession as any)?.is_office_wifi) || Boolean(clockInEval?.isOfficeWifi)
    const isLateEntry =
      Boolean((earliestSession as any)?.is_late_entry) || Boolean(clockInEval?.isLateEntry)
    const lateByMinutes =
      typeof (earliestSession as any)?.late_by_minutes === 'number' &&
      (earliestSession as any).late_by_minutes > 0
        ? (earliestSession as any).late_by_minutes
        : clockInEval?.lateByMinutes || 0

    const tEnd = performance.now()
    console.info(
      `[PERF][GET /api/time-tracking/summary] date=${date} sessions=${formattedSessionsList.length} | auth=${(tAuth - tStart).toFixed(1)}ms lookup=${(tLookup - tAuth).toFixed(1)}ms sessions=${(tSessions - tLookup).toFixed(1)}ms breaks=${(tBreaks - tSessions).toFixed(1)}ms total=${(tEnd - tStart).toFixed(1)}ms`
    )

    return NextResponse.json({
      success: true,
      employeeId: targetEmployeeId,
      date,
      totalWorkedMinutes: totalWorked,
      totalActiveMinutes: totalActive,
      activeHoursDecimal,
      formattedWorked: `${workedH}h ${workedM.toString().padStart(2, '0')}m`,
      formattedActive: `${activeH}h ${activeM.toString().padStart(2, '0')}m`,
      formattedHHMM: `${activeH}.${activeM.toString().padStart(2, '0')}`,
      clockInIso: clockInEval?.clockInIso || null,
      clockInTimeIST: clockInEval?.clockInTimeIST || null,
      isOfficeWifi,
      isLateEntry,
      lateByMinutes,
      sessions: formattedSessionsList,
      isEmpty: totalActive === 0
    })
  } catch (err: any) {
    console.error('[API /api/time-tracking/summary] Unhandled exception:', err)
    return NextResponse.json({ success: false, error: err.message || 'Internal server error' }, { status: 500 })
  }
})
