import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockState = {
  user: {
    id: 'admin-1',
    email: 'admin@triples.com',
    role: 'Admin',
    employee_id: 'EMP-001',
    employee_name: 'Admin User',
  },
  profiles: [] as any[],
  onboarding: [] as any[],
  eods: [] as any[],
  leaves: [] as any[],
  holidays: [] as any[],
  timeSessions: [] as any[],
}

function makeQuery(table: string) {
  const filters: Array<(row: any) => boolean> = []
  let orderCol: string | null = null
  let orderAsc = true

  const getRows = () => {
    switch (table) {
      case 'profiles':
        return mockState.profiles
      case 'employee_onboarding':
        return mockState.onboarding
      case 'eod_reports':
        return mockState.eods
      case 'leave_requests':
        return mockState.leaves
      case 'holidays':
        return mockState.holidays
      case 'time_sessions':
        return mockState.timeSessions
      default:
        return []
    }
  }

  const exec = async () => {
    let rows = getRows().filter((r) => filters.every((fn) => fn(r)))
    if (orderCol) {
      rows = [...rows].sort((a, b) => {
        const av = String(a?.[orderCol!] ?? '')
        const bv = String(b?.[orderCol!] ?? '')
        return av.localeCompare(bv) * (orderAsc ? 1 : -1)
      })
    }
    return { data: rows, error: null }
  }

  const builder: any = {
    select() {
      return builder
    },
    eq(col: string, val: any) {
      filters.push((r) => r?.[col] === val)
      return builder
    },
    in(col: string, vals: any[]) {
      const set = new Set(vals || [])
      filters.push((r) => set.has(r?.[col]))
      return builder
    },
    gte(col: string, val: any) {
      filters.push((r) => String(r?.[col] ?? '') >= String(val))
      return builder
    },
    lte(col: string, val: any) {
      filters.push((r) => String(r?.[col] ?? '') <= String(val))
      return builder
    },
    order(col: string, opts?: { ascending?: boolean }) {
      orderCol = col
      orderAsc = opts?.ascending !== false
      return builder
    },
    then(resolve: any, reject: any) {
      return exec().then(resolve, reject)
    },
  }
  return builder
}

const mockAdminClient = {
  from: (table: string) => makeQuery(table),
}

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(async () => mockAdminClient),
  createClient: vi.fn(async () => mockAdminClient),
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => mockAdminClient),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => mockState.user),
  guardServerAction: vi.fn(async () => mockState.user),
}))

vi.mock('@/lib/utils/profile-photos', () => ({
  getProfilePhotoUrl: vi.fn((p: any) => p || null),
}))

import { getAttendanceEmployees } from '@/lib/actions/attendance'
import { getWorklogDataAction } from '@/lib/actions/worklog'
import { getMonthlyTrackingSummary } from '@/lib/actions/time-tracking'

describe('Offboarded Employee Historical Data Visibility (up to deactivation date)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))

    mockState.profiles = [
      {
        id: 'prof-prachi',
        first_name: 'Prachi',
        last_name: 'Deshmukh',
        employee_id: 'EMP-005',
        department: 'Content',
        designation: 'Writer',
        role: 'Employee',
        is_active: false,
        deactivated_at: '2026-11-20T12:00:00.000Z',
      },
      {
        id: 'prof-shital',
        first_name: 'Shital',
        last_name: 'Khulape',
        employee_id: 'EMP-004',
        department: 'Development',
        designation: 'Engineer',
        role: 'Employee',
        is_active: true,
        deactivated_at: null,
      },
    ]

    mockState.onboarding = [
      {
        id: 'ob-prachi',
        employee_id_number: 'EMP-005',
        first_name: 'Prachi',
        last_name: 'Deshmukh',
        department: 'Content',
        designation: 'Writer',
        job_title: 'Writer',
        employment_type: 'Full Time',
        employment_status: 'Inactive',
        joining_date: '2026-09-01',
        deactivated_at: '2026-11-20T12:00:00.000Z',
        notes: '[DEACTIVATED: 2026-11-20T12:00:00.000Z]',
      },
      {
        id: 'ob-shital',
        employee_id_number: 'EMP-004',
        first_name: 'Shital',
        last_name: 'Khulape',
        department: 'Development',
        designation: 'Engineer',
        job_title: 'Engineer',
        employment_type: 'Full Time',
        employment_status: 'Active',
        joining_date: '2026-01-01',
        deactivated_at: null,
      },
    ]

    mockState.eods = [
      { id: 'e-oct-p', employee_id: 'prof-prachi', report_date: '2026-10-12', office_hours: 8.0, status: 'Approved' },
      { id: 'e-nov-p', employee_id: 'prof-prachi', report_date: '2026-11-10', office_hours: 8.0, status: 'Approved' },
      { id: 'e-oct-s', employee_id: 'prof-shital', report_date: '2026-10-12', office_hours: 8.0, status: 'Approved' },
      { id: 'e-nov-s', employee_id: 'prof-shital', report_date: '2026-11-10', office_hours: 8.0, status: 'Approved' },
      { id: 'e-dec-s', employee_id: 'prof-shital', report_date: '2026-12-02', office_hours: 8.0, status: 'Approved' },
    ]

    mockState.leaves = []
    mockState.holidays = []

    mockState.timeSessions = [
      {
        id: 'ts-oct-p',
        employee_id: 'prof-prachi',
        session_date: '2026-10-12',
        clock_in: '2026-10-12T04:00:00Z',
        clock_out: '2026-10-12T12:00:00Z',
        status: 'Completed',
        worked_minutes: 480,
        active_minutes: 450,
      },
      {
        id: 'ts-nov-p',
        employee_id: 'prof-prachi',
        session_date: '2026-11-10',
        clock_in: '2026-11-10T04:00:00Z',
        clock_out: '2026-11-10T12:00:00Z',
        status: 'Completed',
        worked_minutes: 480,
        active_minutes: 460,
      },
      {
        id: 'ts-dec-s',
        employee_id: 'prof-shital',
        session_date: '2026-12-02',
        clock_in: '2026-12-02T04:00:00Z',
        clock_out: '2026-12-02T12:00:00Z',
        status: 'Completed',
        worked_minutes: 480,
        active_minutes: 460,
      },
    ]
  })

  it('shows offboarded employee in Attendance for Oct and Nov, and excludes her in Dec', async () => {
    const oct = await getAttendanceEmployees(10, 2026)
    expect(oct.map((e: any) => e.employee_id)).toContain('EMP-005')
    expect(oct.map((e: any) => e.employee_id)).toContain('EMP-004')

    const nov = await getAttendanceEmployees(11, 2026)
    expect(nov.map((e: any) => e.employee_id)).toContain('EMP-005')

    const dec = await getAttendanceEmployees(12, 2026)
    expect(dec.map((e: any) => e.employee_id)).not.toContain('EMP-005')
    expect(dec.map((e: any) => e.employee_id)).toContain('EMP-004')
  })

  it('shows offboarded employee in Worklog for Oct and Nov, and excludes her in Dec', async () => {
    const oct = await getWorklogDataAction(2026, 10)
    expect(oct.success).toBe(true)
    expect(oct.data?.contributions.find((c) => c.employeeIdNumber === 'EMP-005')?.approvedHours).toBe(8)

    const nov = await getWorklogDataAction(2026, 11)
    expect(nov.success).toBe(true)
    expect(nov.data?.contributions.find((c) => c.employeeIdNumber === 'EMP-005')?.approvedHours).toBe(8)

    const dec = await getWorklogDataAction(2026, 12)
    expect(dec.success).toBe(true)
    expect(dec.data?.contributions.find((c) => c.employeeIdNumber === 'EMP-005')).toBeUndefined()
    expect(dec.data?.contributions.find((c) => c.employeeIdNumber === 'EMP-004')).toBeDefined()
  })

  it('shows offboarded employee in Monthly Time Tracking for Oct and Nov, and excludes her in Dec', async () => {
    const oct = await getMonthlyTrackingSummary({ month: '2026-10' })
    expect(oct.success).toBe(true)
    expect(oct.employees.find((e) => e.employee_id === 'EMP-005')?.totalWorkedMinutes).toBe(480)

    const nov = await getMonthlyTrackingSummary({ month: '2026-11' })
    expect(nov.success).toBe(true)
    expect(nov.employees.find((e) => e.employee_id === 'EMP-005')?.totalWorkedMinutes).toBe(480)

    const dec = await getMonthlyTrackingSummary({ month: '2026-12' })
    expect(dec.success).toBe(true)
    expect(dec.employees.find((e) => e.employee_id === 'EMP-005')).toBeUndefined()
    expect(dec.employees.find((e) => e.employee_id === 'EMP-004')).toBeDefined()
  })
})
