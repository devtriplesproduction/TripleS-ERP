import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Shared Stateful Store for Mocked Supabase Client ─────────────────────

interface MockStore {
  authUser: any
  onboardingRows: any[]
  profileRows: any[]
  holidayRows: any[]
  leaveRows: any[]
  eodRows: any[]
  salaryHistoryRows: any[]
  deductionRows: any[]
  compOffLedgerRows: any[]
  projectRows: any[]
  taskRows: any[]
  taskAssigneeRows: any[]
  checklistRows: any[]
  activityRows: any[]
}

const store: MockStore = {
  authUser: {
    id: 'admin-user-1',
    email: 'admin@triples.com',
    role: 'Admin',
    employee_id: 'EMP-001',
    onboarding_id: 'ob-admin-1',
    employee_name: 'Admin User',
  },
  onboardingRows: [],
  profileRows: [],
  holidayRows: [],
  leaveRows: [],
  eodRows: [],
  salaryHistoryRows: [],
  deductionRows: [],
  compOffLedgerRows: [],
  projectRows: [{ id: 'proj-1', is_frozen: false }],
  taskRows: [],
  taskAssigneeRows: [],
  checklistRows: [],
  activityRows: [],
}

function createQueryBuilder(table: string) {
  const filters: Array<(row: any) => boolean> = []
  let selectCols = '*'
  let insertPayload: any = null
  let updatePayload: any = null
  let deleteMode = false
  let limitCount: number | null = null
  let orderCol: string | null = null
  let orderAsc = true

  const getRows = (): any[] => {
    switch (table) {
      case 'employee_onboarding':
        return store.onboardingRows
      case 'profiles':
        return store.profileRows
      case 'holidays':
        return store.holidayRows
      case 'leave_requests':
        return store.leaveRows
      case 'eod_reports':
        return store.eodRows
      case 'salary_history':
        return store.salaryHistoryRows
      case 'payroll_deductions':
        return store.deductionRows
      case 'comp_off_ledger':
        return store.compOffLedgerRows
      case 'projects':
        return store.projectRows
      case 'tasks':
        return store.taskRows
      case 'task_assignees':
        return store.taskAssigneeRows
      case 'task_checklists':
        return store.checklistRows
      case 'project_activity':
        return store.activityRows
      default:
        return []
    }
  }

  const execute = async () => {
    let rows = getRows()

    if (insertPayload !== null) {
      const items = Array.isArray(insertPayload) ? insertPayload : [insertPayload]
      const inserted = items.map((item, idx) => ({
        id: item.id || `${table}-${rows.length + idx + 1}`,
        created_at: item.created_at || '2026-11-10T10:00:00.000Z',
        ...item,
      }))
      rows.push(...inserted)
      return { data: Array.isArray(insertPayload) ? inserted : inserted[0], error: null }
    }

    let matched = rows.filter((r) => filters.every((fn) => fn(r)))

    if (deleteMode) {
      const matchedSet = new Set(matched)
      for (let i = rows.length - 1; i >= 0; i--) {
        if (matchedSet.has(rows[i])) rows.splice(i, 1)
      }
      return { data: matched, error: null }
    }

    if (updatePayload !== null) {
      matched.forEach((r) => Object.assign(r, updatePayload))
      return { data: matched, error: null }
    }

    if (orderCol) {
      matched = [...matched].sort((a, b) => {
        const av = a?.[orderCol!] ?? ''
        const bv = b?.[orderCol!] ?? ''
        if (av === bv) return 0
        return (av < bv ? -1 : 1) * (orderAsc ? 1 : -1)
      })
    }

    if (limitCount !== null) {
      matched = matched.slice(0, limitCount)
    }

    if (table === 'leave_requests' && selectCols.includes('employee:employee_onboarding')) {
      matched = matched.map((m) => ({
        ...m,
        employee: store.onboardingRows.find((o) => o.id === m.employee_id) || null,
      }))
    }

    return { data: matched, error: null }
  }

  const builder: any = {
    select(cols?: string) {
      if (cols) selectCols = cols
      return builder
    },
    insert(payload: any) {
      insertPayload = payload
      return builder
    },
    update(payload: any) {
      updatePayload = payload
      return builder
    },
    delete() {
      deleteMode = true
      return builder
    },
    eq(col: string, val: any) {
      filters.push((r) => r?.[col] === val)
      return builder
    },
    neq(col: string, val: any) {
      filters.push((r) => r?.[col] !== val)
      return builder
    },
    in(col: string, vals: any[]) {
      const set = new Set(vals || [])
      filters.push((r) => set.has(r?.[col]))
      return builder
    },
    gte(col: string, val: any) {
      filters.push((r) => r?.[col] >= val)
      return builder
    },
    lte(col: string, val: any) {
      filters.push((r) => r?.[col] <= val)
      return builder
    },
    or(expr: string) {
      // Handle basic `a.eq.x,b.eq.y` expressions used by actions
      const parts = expr.split(',').map((p) => p.trim())
      filters.push((r) =>
        parts.some((p) => {
          const [col, op, val] = p.split('.')
          if (op === 'eq') return String(r?.[col] ?? '') === String(val ?? '')
          return false
        })
      )
      return builder
    },
    order(col: string, opts?: { ascending?: boolean }) {
      orderCol = col
      orderAsc = opts?.ascending !== false
      return builder
    },
    limit(n: number) {
      limitCount = n
      return builder
    },
    async maybeSingle() {
      const res = await execute()
      const data = Array.isArray(res.data) ? res.data[0] ?? null : res.data ?? null
      return { data, error: res.error }
    },
    async single() {
      const res = await execute()
      if (Array.isArray(res.data)) {
        return res.data.length > 0
          ? { data: res.data[0], error: null }
          : { data: null, error: { message: 'Not found' } }
      }
      return res
    },
    then(resolve: any, reject: any) {
      return execute().then(resolve, reject)
    },
  }

  return builder
}

const mockSupabaseClient = {
  from: (table: string) => createQueryBuilder(table),
  rpc: vi.fn(async (fnName: string, args: any) => {
    if (fnName === 'get_comp_off_balance') {
      const empId = args?.p_employee_id
      const rows = store.compOffLedgerRows.filter((r) => r.employee_id === empId)
      const hours = rows.reduce((sum, r) => sum + Number(r.hours || 0), 0)
      return { data: hours, error: null }
    }
    return { data: null, error: null }
  }),
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => mockSupabaseClient),
  createAdminClient: vi.fn(async () => mockSupabaseClient),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => store.authUser),
  guardServerAction: vi.fn(async () => store.authUser),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('@/lib/utils/rate-limiter', () => ({
  checkRateLimit: vi.fn(() => ({ success: true })),
}))

vi.mock('@/lib/services/payroll-config.service', () => ({
  getAuthoritativeDivisorPolicy: vi.fn(async () => 'actual_mon_sat'),
  getDivisorForMonth: vi.fn((year: number, month: number, mode?: string) => {
    if (mode === 'fixed_26') return 26
    const daysInMonth = new Date(year, month, 0).getDate()
    let count = 0
    for (let d = 1; d <= daysInMonth; d++) {
      if (new Date(year, month - 1, d).getDay() !== 0) count++
    }
    return count
  }),
}))

vi.mock('@/lib/services/payroll-deductions.service', () => ({
  getDeductionsForMonth: vi.fn(async () => []),
}))

vi.mock('@/lib/actions/projects', () => ({
  assertProjectNotFrozen: vi.fn(async () => null),
}))

vi.mock('@/lib/permissions/project-management', () => ({
  canManageTasks: vi.fn(() => true),
  canUpdateTaskStatus: vi.fn(() => true),
}))

vi.mock('@/lib/services/employee-eligibility', () => ({
  validateActiveEmployees: vi.fn(async () => ({ allActive: true, inactiveNames: [] })),
}))

vi.mock('@/lib/utils/profile-photos', () => ({
  attachProfilePhotos: vi.fn(async () => {}),
  getProfilePhotoUrl: vi.fn((p: any) => p || null),
}))

import {
  getWorkPolicy,
  isPartTimeEmployment,
  classifyWorkDay,
  calculateCompOffMinutes,
  calculateExtraMinutes,
  determineAttendanceStatus,
  minutesToCompOffDays,
  formatCompOffBalance,
} from '@/lib/utils/time'
import { buildAttendanceRecords } from '@/lib/utils/attendance-builder'
import { processLeaveCompOff } from '@/lib/actions/compoff'
import { submitLeaveAction } from '@/actions/leave.actions'
import { updateEmployeeData } from '@/lib/actions/onboarding'
import { calculateMonthlyPayroll, classifyDay } from '@/lib/services/payroll.service'
import { createTaskAction, updateTaskAction, getAssigneesDailyBookedHoursAction } from '@/lib/actions/tasks'

describe('Part Time Employee End-to-End Rules', () => {
  beforeEach(() => {
    store.onboardingRows = []
    store.profileRows = []
    store.holidayRows = []
    store.leaveRows = []
    store.eodRows = []
    store.salaryHistoryRows = []
    store.deductionRows = []
    store.compOffLedgerRows = []
    store.taskRows = []
    store.taskAssigneeRows = []
    store.checklistRows = []
    store.activityRows = []
  })

  // ─── 1. Work Policy & Day Classification ────────────────────────────────

  describe('1. Work policy, shift classification & attendance builder', () => {
    it('resolves 6h policy for Part Time and preserves 8h policy for Full Time/Contract/Intern', () => {
      const pt = getWorkPolicy('Part Time')
      expect(pt.isPartTime).toBe(true)
      expect(pt.standardHours).toBe(6)
      expect(pt.standardMinutes).toBe(360)
      expect(pt.fullDayMinMinutes).toBe(240)
      expect(pt.fullDayMaxMinutes).toBe(360)
      expect(pt.halfDaySupported).toBe(false)
      expect(pt.compOffDayHours).toBe(6)

      for (const empType of ['Full Time', 'Contract', 'Intern', null, undefined]) {
        const p = getWorkPolicy(empType)
        expect(p.isPartTime).toBe(false)
        expect(p.standardHours).toBe(8)
        expect(p.standardMinutes).toBe(480)
        expect(p.halfDaySupported).toBe(true)
        expect(p.compOffDayHours).toBe(8)
      }
      expect(isPartTimeEmployment('part time')).toBe(true)
    })

    it('classifies Part Time shifts across <4h, 4h..6h, >6h, Sunday, Holiday, and Approved Leave', () => {
      // 120m (2h) normal day: Unpaid in payroll + 120m Comp-Off
      expect(classifyWorkDay(120, 'normal', 'Part Time')).toMatchObject({
        payrollStatus: 'UNPAID_LEAVE',
        compOffMinutes: 120,
        isPayableDay: false,
      })
      expect(calculateCompOffMinutes(120, 'normal', 'Approved', 'Part Time')).toBe(120)
      expect(calculateExtraMinutes(120, 'normal', 'Part Time')).toBe(0)
      expect(calculateExtraMinutes(450, 'normal', 'Part Time')).toBe(90)
      expect(classifyDay(120, 'normal', 'Part Time')).toEqual({
        payFraction: 0,
        compOffMinutes: 120,
        status: 'UNPAID',
      })

      // 240m (4h), 300m (5h), 360m (6h) normal day: Full Day + 0 Comp-Off
      for (const mins of [240, 300, 360]) {
        expect(classifyWorkDay(mins, 'normal', 'Part Time')).toMatchObject({
          payrollStatus: 'FULL_DAY',
          compOffMinutes: 0,
          isPayableDay: true,
        })
        expect(calculateCompOffMinutes(mins, 'normal', 'Approved', 'Part Time')).toBe(0)
        expect(calculateExtraMinutes(mins, 'normal', 'Part Time')).toBe(0)
        expect(classifyDay(mins, 'normal', 'Part Time')).toEqual({
          payFraction: 1,
          compOffMinutes: 0,
          status: 'FULL_DAY',
        })
        expect(determineAttendanceStatus(mins, 'normal', 'Approved', 'Part Time')).toBe('Present')
      }

      // 450m (7h 30m) normal day: Full Day + 90m Comp-Off
      expect(classifyWorkDay(450, 'normal', 'Part Time')).toMatchObject({
        payrollStatus: 'FULL_DAY',
        compOffMinutes: 90,
        isPayableDay: true,
      })
      expect(calculateCompOffMinutes(450, 'normal', 'Approved', 'Part Time')).toBe(90)
      expect(classifyDay(450, 'normal', 'Part Time')).toEqual({
        payFraction: 1,
        compOffMinutes: 90,
        status: 'FULL_DAY',
      })

      // Sunday / Paid Holiday / Approved Leave: 100% Comp-Off
      expect(calculateCompOffMinutes(180, 'sunday', 'Approved', 'Part Time')).toBe(180)
      expect(calculateCompOffMinutes(200, 'paid_holiday', 'Approved', 'Part Time')).toBe(200)
      expect(calculateCompOffMinutes(150, 'approved_leave', 'Approved', 'Part Time')).toBe(150)

      // Full Time unchanged control: 300m is Half Day with 0 Comp-Off
      expect(classifyWorkDay(300, 'normal', 'Full Time')).toMatchObject({
        payrollStatus: 'HALF_DAY',
        compOffMinutes: 0,
        isPayableDay: true,
      })
      expect(classifyDay(300, 'normal', 'Full Time')).toEqual({
        payFraction: 0.5,
        compOffMinutes: 0,
        status: 'HALF_DAY',
      })
      expect(determineAttendanceStatus(300, 'normal', 'Approved', 'Full Time')).toBe('Half Day')
      expect(minutesToCompOffDays(360, 'Part Time')).toEqual({ days: 1, hours: 0, minutes: 0 })
      expect(minutesToCompOffDays(360, 'Full Time')).toEqual({ days: 0, hours: 6, minutes: 0 })
      expect(formatCompOffBalance(360, 'Part Time')).toContain('1 day')
    })

    it('buildAttendanceRecords never emits Half Day statuses for Part Time employees', () => {
      const eods = [
        { report_date: '2026-11-02', office_hours: 2.0, status: 'Approved' }, // <4h -> Unpaid Leave + 120m CO
        { report_date: '2026-11-03', office_hours: 4.0, status: 'Approved' }, // 4h -> Present + 0 CO
        { report_date: '2026-11-04', office_hours: 6.0, status: 'Approved' }, // 6h -> Present + 0 CO
        { report_date: '2026-11-05', office_hours: 7.5, status: 'Approved' }, // 7h30m? (decimal 7.5 = 450m via canonical)
        { report_date: '2026-11-08', office_hours: 3.0, status: 'Approved' }, // Sunday -> 180m CO
      ]
      const records = buildAttendanceRecords(2026, 11, eods, [], [], {
        joiningDate: '2026-10-01',
        employmentType: 'Part Time',
      })

      const nov2 = records.find((r) => r.date === '2026-11-02')!
      const nov3 = records.find((r) => r.date === '2026-11-03')!
      const nov4 = records.find((r) => r.date === '2026-11-04')!
      const nov5 = records.find((r) => r.date === '2026-11-05')!
      const nov8 = records.find((r) => r.date === '2026-11-08')!

      expect(nov2.status).toBe('Unpaid Leave')
      expect(nov2.compOffMinutes).toBe(120)
      expect(nov3.status).toBe('Present')
      expect(nov3.compOffMinutes).toBe(0)
      expect(nov4.status).toBe('Present')
      expect(nov4.compOffMinutes).toBe(0)
      expect(nov5.status).toBe('Present')
      expect(nov5.compOffMinutes).toBe(90) // 7.50 decimal -> 450m - 360m = 90m
      expect(nov8.compOffMinutes).toBe(180)

      expect(
        records.some((r) =>
          r.status === 'Half Day' || r.status === 'Half Day + Present' || r.status === 'Half Day + WFH'
        )
      ).toBe(false)
    })
  })

  // ─── 2. Comp-Off Debits, Leave/WFH & Probation Validation ───────────────

  describe('2. Comp-Off debits, Leave/WFH validation, and Probation guards', () => {
    it('debits 6h per day for Part Time Comp-Off leave, blocks half-day, and reverses on cancellation', async () => {
      store.onboardingRows.push({
        id: 'ob-pt-1',
        employee_id_number: 'EMP-PT1',
        employment_type: 'Part Time',
        employment_status: 'Active',
      })
      store.compOffLedgerRows.push({
        id: 'co-earn-1',
        employee_id: 'ob-pt-1',
        hours: 15,
        transaction_type: 'CREDIT',
      })

      // Reject half-day debit
      await expect(
        processLeaveCompOff('leave-hd', 'ob-pt-1', 0.5, 'Approved', {
          isHalfDay: true,
          employmentType: 'Part Time',
        })
      ).rejects.toThrow(/Half-day/i)

      // Debit 2 full days = 12h
      await processLeaveCompOff('leave-2d', 'ob-pt-1', 2, 'Approved', {
        isHalfDay: false,
        employmentType: 'Part Time',
      })
      const debitRow = store.compOffLedgerRows.find(
        (r) => r.reference_id === 'leave-2d' && r.transaction_type === 'DEBIT'
      )
      expect(debitRow).toBeDefined()
      expect(debitRow.hours).toBe(12)

      // Reversal on cancellation inserts a REVERSAL row restoring balance
      await processLeaveCompOff('leave-2d', 'ob-pt-1', 2, 'Cancelled', {
        isHalfDay: false,
        employmentType: 'Part Time',
      })
      const reversalRow = store.compOffLedgerRows.find(
        (r) => r.reference_id === 'leave-2d' && r.transaction_type === 'REVERSAL'
      )
      expect(reversalRow).toBeDefined()
      expect(reversalRow.hours).toBe(12)
    })

    it('rejects half-day Leave/WFH submissions and enforces 6h/day Comp-Off balance for Part Time', async () => {
      store.onboardingRows.push({
        id: 'ob-pt-2',
        employee_id_number: 'EMP-PT2',
        employment_type: 'Part Time',
        employment_status: 'Active',
      })
      store.compOffLedgerRows.push({
        id: 'co-earn-2',
        employee_id: 'ob-pt-2',
        hours: 7, // Eligible for 1 day (6h), NOT 2 days (12h)
        transaction_type: 'CREDIT',
      })

      const halfDayLeave = await submitLeaveAction({
        employee_id: 'ob-pt-2',
        request_type: 'LEAVE',
        leave_type: 'Casual Leave',
        is_half_day: true,
        start_date: '2026-11-10',
        end_date: '2026-11-10',
      })
      expect(halfDayLeave.success).toBe(false)
      expect(halfDayLeave.error).toMatch(/Half-day/i)

      const halfDayWfh = await submitLeaveAction({
        employee_id: 'ob-pt-2',
        request_type: 'WFH',
        is_half_day: true,
        start_date: '2026-11-10',
        end_date: '2026-11-10',
      })
      expect(halfDayWfh.success).toBe(false)
      expect(halfDayWfh.error).toMatch(/Half-day/i)

      // 2-day Comp-Off requires 12h, user only has 7h -> fail
      const twoDayComp = await submitLeaveAction({
        employee_id: 'ob-pt-2',
        request_type: 'LEAVE',
        leave_type: 'Compensatory Off',
        is_half_day: false,
        start_date: '2026-11-10',
        end_date: '2026-11-11',
      })
      expect(twoDayComp.success).toBe(false)
      expect(twoDayComp.error).toMatch(/Insufficient Comp Off balance/i)

      // 1-day Comp-Off requires 6h, user has 7h -> succeed
      const oneDayComp = await submitLeaveAction({
        employee_id: 'ob-pt-2',
        request_type: 'LEAVE',
        leave_type: 'Compensatory Off',
        is_half_day: false,
        start_date: '2026-11-10',
        end_date: '2026-11-10',
      })
      expect(oneDayComp.success).toBe(true)
    })

    it('rejects assigning Probation status to a Part Time employee', async () => {
      store.onboardingRows.push({
        id: 'ob-pt-3',
        employee_id_number: 'EMP-PT3',
        employment_type: 'Part Time',
        employment_status: 'Active',
      })

      await expect(
        updateEmployeeData('ob-pt-3', { employment_status: 'Probation' })
      ).rejects.toThrow(/Full Time/i)
    })
  })

  // ─── 3. Payroll Calculation & Reconciliation ────────────────────────────

  describe('3. Monthly Payroll calculation for Part Time vs Full Time', () => {
    it('calculates strict full-day 6h-basis payroll and full financial/day reconciliation', async () => {
      // Nov 2026 has 30 days and 5 Sundays (1, 8, 15, 22, 29) -> 25 Mon–Sat working days
      store.onboardingRows.push(
        {
          id: 'ob-pt-pay',
          first_name: 'Priya',
          last_name: 'PartTime',
          department: 'Design',
          designation: 'UI Designer',
          employee_id_number: 'EMP-PT9',
          employment_type: 'Part Time',
          employment_status: 'Active',
          salary: 180000,
          basic_salary: 15000,
          joining_date: '2026-01-01',
        },
        {
          id: 'ob-ft-pay',
          first_name: 'Rahul',
          last_name: 'FullTime',
          department: 'Engineering',
          designation: 'Developer',
          employee_id_number: 'EMP-FT9',
          employment_type: 'Full Time',
          employment_status: 'Active',
          salary: 300000,
          basic_salary: 25000,
          joining_date: '2026-01-01',
        }
      )

      store.profileRows.push(
        { id: 'prof-pt-pay', employee_id: 'EMP-PT9', deactivated_at: null },
        { id: 'prof-ft-pay', employee_id: 'EMP-FT9', deactivated_at: null }
      )

      // Paid holiday on Nov 14 (Saturday)
      store.holidayRows.push({ id: 'hol-1', date: '2026-11-14', holiday_type: 'PAID', name: 'Holiday' })

      // Leaves for Part Time:
      // - Nov 16 (Mon): Comp-Off Leave (Paid, 6h)
      // - Nov 17 (Tue): Casual Leave (Paid, 6h)
      // - Nov 18 (Wed): Approved WFH (no EOD -> 6h)
      store.leaveRows.push(
        {
          id: 'lv-pt-1',
          employee_id: 'ob-pt-pay',
          start_date: '2026-11-16',
          end_date: '2026-11-16',
          status: 'Approved',
          request_type: 'LEAVE',
          leave_type: 'Compensatory Off',
          is_half_day: false,
        },
        {
          id: 'lv-pt-2',
          employee_id: 'ob-pt-pay',
          start_date: '2026-11-17',
          end_date: '2026-11-17',
          status: 'Approved',
          request_type: 'LEAVE',
          leave_type: 'Casual Leave',
          is_half_day: false,
        },
        {
          id: 'lv-pt-3',
          employee_id: 'ob-pt-pay',
          start_date: '2026-11-18',
          end_date: '2026-11-18',
          status: 'Approved',
          request_type: 'WFH',
          leave_type: null,
          is_half_day: false,
        }
      )

      // Build Part Time EODs across Nov 2026 (working days excluding Nov 14 holiday, 16-18 leaves)
      // Nov 2 = 2.00 (2h <4h unpaid, +120m CO)
      // Nov 3 = 4.00 (4h full day, 0 CO)
      // Nov 4 = 5.00 (5h full day, 0 CO)
      // Nov 5 = 7.30 (canonical 7h30m = 450m full day, +90m CO)
      // Nov 8 (Sunday) = 3.00 (3h Sunday -> +180m CO)
      // Nov 30 (Mon) left missing (1 unexcused absence)
      // All remaining working days = 6.00 (6h full day)
      const ptSpecialEods: Record<string, number> = {
        '2026-11-02': 2.0,
        '2026-11-03': 4.0,
        '2026-11-04': 5.0,
        '2026-11-05': 7.5,
        '2026-11-08': 3.0,
      }
      for (const [date, hrs] of Object.entries(ptSpecialEods)) {
        store.eodRows.push({
          id: `eod-pt-${date}`,
          employee_id: 'prof-pt-pay',
          report_date: date,
          office_hours: hrs,
          status: 'Approved',
        })
      }
      const coveredPt = new Set([...Object.keys(ptSpecialEods), '2026-11-14', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-30'])
      for (let d = 1; d <= 30; d++) {
        const dStr = `2026-11-${String(d).padStart(2, '0')}`
        if (new Date(dStr + 'T00:00:00').getDay() !== 0 && !coveredPt.has(dStr)) {
          store.eodRows.push({
            id: `eod-pt-${dStr}`,
            employee_id: 'prof-pt-pay',
            report_date: dStr,
            office_hours: 6.0,
            status: 'Approved',
          })
        }
      }

      // Full Time EODs: Nov 2 = 5.00 (Half Day!), all other working days (excl Nov 14 holiday) = 8.00
      for (let d = 1; d <= 30; d++) {
        const dStr = `2026-11-${String(d).padStart(2, '0')}`
        if (new Date(dStr + 'T00:00:00').getDay() !== 0 && dStr !== '2026-11-14') {
          store.eodRows.push({
            id: `eod-ft-${dStr}`,
            employee_id: 'prof-ft-pay',
            report_date: dStr,
            office_hours: dStr === '2026-11-02' ? 5.0 : 8.0,
            status: 'Approved',
          })
        }
      }

      const results = await calculateMonthlyPayroll(2026, 11)
      const pt = results.find((r) => r.employeeId === 'ob-pt-pay')!
      const ft = results.find((r) => r.employeeId === 'ob-ft-pay')!

      // Part Time assertions
      expect(pt.employmentType).toBe('Part Time')
      expect(pt.dailyStandardHours).toBe(6)
      expect(pt.standardHours).toBe(25 * 6) // 150h
      expect(pt.daysHalfDay).toBe(0)
      expect(pt.daysUnpaidLeaveEod).toBe(1) // Nov 2 (<4h)
      expect(pt.daysAbsent).toBe(1) // Nov 30
      expect(pt.paidHolidayHours).toBe(6) // Nov 14
      expect(pt.creditedLeaveHours).toBe(12) // Nov 16 + Nov 17
      expect(pt.wfhHours).toBe(6) // Nov 18
      expect(pt.compOffMinutesEarned).toBe(120 + 90 + 180) // 390 mins
      expect(pt.reconciliation?.scheduledWorkingDays).toBe(25)
      expect(pt.reconciliation?.payableDays).toBe(23) // 25 - 1 (<4h) - 1 (absent)
      expect(pt.reconciliation?.deductedDays).toBe(2)
      expect(pt.reconciliation?.status).toBe('RECONCILED')
      expect(pt.reconciliation?.isFinancialReconciled).toBe(true)

      // Full Time regression control
      expect(ft.employmentType).toBe('Full Time')
      expect(ft.dailyStandardHours).toBe(8)
      expect(ft.standardHours).toBe(25 * 8) // 200h
      expect(ft.daysHalfDay).toBe(1) // Nov 2 (5h)
      expect(ft.reconciliation?.status).toBe('RECONCILED')
    })
  })

  // ─── 4. Task Assignment 6-Hour Daily Capacity ───────────────────────────

  describe('4. Task Assignment 6-hour daily limit for Part Time employees', () => {
    beforeEach(() => {
      store.profileRows.push(
        { id: 'u-pt', first_name: 'Priya', last_name: 'Part', employee_id: 'EMP-PT10' },
        { id: 'u-ft', first_name: 'Rahul', last_name: 'Full', employee_id: 'EMP-FT10' }
      )
      store.onboardingRows.push(
        { id: 'ob-10', employee_id_number: 'EMP-PT10', employment_type: 'Part Time', employment_status: 'Active' },
        { id: 'ob-11', employee_id_number: 'EMP-FT10', employment_type: 'Full Time', employment_status: 'Active' }
      )
    })

    it('rejects >6h tasks for Part Time, enforces cumulative 4h + 3h check, and handles mixed assignees + updateTaskAction', async () => {
      // Single task 7h for Part Time (even without dates) must fail
      const singleOver = await createTaskAction({
        title: 'Big Task',
        project_id: 'proj-1',
        estimated_hours: 7,
        assignees: ['u-pt'],
      })
      expect(singleOver.success).toBe(false)
      expect(singleOver.error).toMatch(/Max 6 hours per day for Part Time/i)

      // 4h task on 2026-11-20 for Part Time succeeds
      const firstTask = await createTaskAction({
        title: 'First PT Task',
        project_id: 'proj-1',
        start_date: '2026-11-20',
        due_date: '2026-11-20',
        estimated_hours: 4,
        assignees: ['u-pt'],
      })
      expect(firstTask.success).toBe(true)

      // Availability check shows 2h remaining for Part Time, 8h for Full Time
      const avail = await getAssigneesDailyBookedHoursAction({
        userIds: ['u-pt', 'u-ft'],
        startDate: '2026-11-20',
        dueDate: '2026-11-20',
      })
      expect(avail.data['u-pt'].dailyLimitHours).toBe(6)
      expect(avail.data['u-pt'].bookedHours).toBe(4)
      expect(avail.data['u-pt'].remainingHours).toBe(2)
      expect(avail.data['u-ft'].dailyLimitHours).toBe(8)
      expect(avail.data['u-ft'].remainingHours).toBe(8)

      // Adding 3h on overlapping date must fail (4 + 3 = 7 > 6)
      const secondOver = await createTaskAction({
        title: 'Overload PT Task',
        project_id: 'proj-1',
        start_date: '2026-11-20',
        due_date: '2026-11-21',
        estimated_hours: 3,
        assignees: ['u-pt'],
      })
      expect(secondOver.success).toBe(false)
      expect(secondOver.error).toMatch(/2h left/i)

      // Adding 2h fits within remaining 2h
      const secondOk = await createTaskAction({
        title: 'Fit PT Task',
        project_id: 'proj-1',
        start_date: '2026-11-20',
        due_date: '2026-11-20',
        estimated_hours: 2,
        assignees: ['u-pt'],
      })
      expect(secondOk.success).toBe(true)

      // Mixed assignees [Full Time, Part Time] on a fresh day: 7h fails because Part Time cap is 6h
      const mixedOver = await createTaskAction({
        title: 'Mixed Team Over',
        project_id: 'proj-1',
        start_date: '2026-11-23',
        due_date: '2026-11-23',
        estimated_hours: 7,
        assignees: ['u-ft', 'u-pt'],
      })
      expect(mixedOver.success).toBe(false)
      expect(mixedOver.error).toMatch(/Max 6 hours per day for Part Time/i)

      // Mixed assignees on 6h succeeds
      const mixedOk = await createTaskAction({
        title: 'Mixed Team 6h',
        project_id: 'proj-1',
        start_date: '2026-11-23',
        due_date: '2026-11-23',
        estimated_hours: 6,
        assignees: ['u-ft', 'u-pt'],
      })
      expect(mixedOk.success).toBe(true)

      // Reassigning a 7h Full-Time task via updateTaskAction to Part Time must be rejected
      const ftSevenTask = await createTaskAction({
        title: 'Full Time 7h Task',
        project_id: 'proj-1',
        start_date: '2026-11-24',
        due_date: '2026-11-24',
        estimated_hours: 7,
        assignees: ['u-ft'],
      })
      expect(ftSevenTask.success).toBe(true)

      const reassignToPt = await updateTaskAction({
        id: ftSevenTask.data!.id,
        assignees: ['u-ft', 'u-pt'],
      })
      expect(reassignToPt.success).toBe(false)
      expect(reassignToPt.error).toMatch(/Max 6 hours per day for Part Time/i)
    })
  })
})
