import { describe, it, expect, vi } from 'vitest'
import {
  calculateExtraMinutes,
  calculateShortMinutes,
  determineWorkDayContext,
  isWorkingDay,
  classifyWorkDay,
  STANDARD_WORK_MINUTES,
  FULL_DAY_MINUTES,
  HALF_DAY_THRESHOLD
} from '../lib/utils/time'

describe('classifyWorkDay - New Classification Logic', () => {
  it('classifies < 4h as Unpaid Leave on normal days with 0 Comp Off', () => {
    const result = classifyWorkDay(239, 'normal'); // 3h 59m
    expect(result.payrollStatus).toBe('UNPAID_LEAVE');
    expect(result.isPayableDay).toBe(false);
    expect(result.compOffMinutes).toBe(0);
  })

  it('classifies 4h-7h59m as Half Day on normal days', () => {
    const result4h = classifyWorkDay(240, 'normal'); // 4h
    expect(result4h.payrollStatus).toBe('HALF_DAY');
    expect(result4h.isPayableDay).toBe(true);
    expect(result4h.compOffMinutes).toBe(0);

    const result7h = classifyWorkDay(479, 'normal'); // 7h 59m
    expect(result7h.payrollStatus).toBe('HALF_DAY');
    expect(result7h.isPayableDay).toBe(true);
    expect(result7h.compOffMinutes).toBe(0);
  })

  it('classifies exactly 8h as Full Day with 0 Comp Off', () => {
    const result = classifyWorkDay(480, 'normal');
    expect(result.payrollStatus).toBe('FULL_DAY');
    expect(result.isPayableDay).toBe(true);
    expect(result.compOffMinutes).toBe(0);
  })

  it('classifies > 8h as Full Day and credits extra time to Comp Off', () => {
    const result = classifyWorkDay(540, 'normal'); // 9h
    expect(result.payrollStatus).toBe('FULL_DAY');
    expect(result.isPayableDay).toBe(true);
    expect(result.compOffMinutes).toBe(60); // 1h extra
  })

  it('classifies Sunday/Holiday/Leave as Comp Off Day and credits all time', () => {
    const resultSunday = classifyWorkDay(120, 'sunday');
    expect(resultSunday.payrollStatus).toBe('COMP_OFF_DAY');
    expect(resultSunday.isPayableDay).toBe(true);
    expect(resultSunday.compOffMinutes).toBe(120);

    const resultHoliday = classifyWorkDay(60, 'paid_holiday');
    expect(resultHoliday.payrollStatus).toBe('COMP_OFF_DAY');
    expect(resultHoliday.isPayableDay).toBe(true);
    expect(resultHoliday.compOffMinutes).toBe(60);

    const resultLeave = classifyWorkDay(300, 'approved_leave');
    expect(resultLeave.payrollStatus).toBe('COMP_OFF_DAY');
    expect(resultLeave.isPayableDay).toBe(false); // Leave handled separately
    expect(resultLeave.compOffMinutes).toBe(300);
  })
})

describe('Payroll Working Calendar & Time Rules', () => {
  it('identifies working days correctly (Mon-Sat)', () => {
    // 2026-10-04 is a Sunday
    expect(isWorkingDay('2026-10-04')).toBe(false)
    // 2026-10-05 is a Monday
    expect(isWorkingDay('2026-10-05')).toBe(true)
  })

  it('calculates extra minutes on a normal working day (8h)', () => {
    // Normal day, no leave, no holiday
    const context = determineWorkDayContext('2026-10-05', new Set(), new Set())
    expect(calculateExtraMinutes(480, context)).toBe(0) // 8h
    expect(calculateExtraMinutes(540, context)).toBe(60) // 9h -> 1h extra
    expect(calculateExtraMinutes(510, context)).toBe(30) // 8.5h -> 30m extra
  })

  it('calculates short minutes on a normal working day', () => {
    const context = determineWorkDayContext('2026-10-05', new Set(), new Set())
    expect(calculateShortMinutes(420, context)).toBe(60) // 7h -> 1h short
    expect(calculateShortMinutes(480, context)).toBe(0) // 8h -> 0 short
  })

  it('treats all Sunday hours as extra, with no short hours', () => {
    // Sunday
    const context = determineWorkDayContext('2026-10-04', new Set(), new Set())
    expect(calculateExtraMinutes(600, context)).toBe(600) // 10h -> 10h extra
    expect(calculateShortMinutes(0, context)).toBe(0) // No EOD on Sunday -> 0 short
    expect(calculateShortMinutes(120, context)).toBe(0) // 2h on Sunday -> 0 short
  })

  it('treats all holiday worked hours as extra, with no short hours', () => {
    const context = determineWorkDayContext('2026-10-05', new Set(['2026-10-05']), new Set())
    expect(calculateExtraMinutes(360, context)).toBe(360) // 6h on holiday -> 6h extra
    expect(calculateShortMinutes(0, context)).toBe(0) // No EOD on holiday -> 0 short
  })

  it('treats approved leave worked hours as extra', () => {
    const context = determineWorkDayContext('2026-10-05', new Set(), new Set(['2026-10-05']))
    expect(calculateExtraMinutes(180, context)).toBe(180) // 3h on leave -> 3h extra
    expect(calculateShortMinutes(0, context)).toBe(0) // No EOD on leave -> 0 short
  })
})

describe('Edge Cases', () => {
  it('handles exact and extreme minutes properly', () => {
    const ctx = determineWorkDayContext('2026-10-05', new Set(), new Set())
    expect(calculateExtraMinutes(481, ctx)).toBe(1)
    expect(calculateExtraMinutes(1439, ctx)).toBe(959) // 23h59m
    expect(calculateShortMinutes(0, ctx)).toBe(480) // 0 worked mins -> 8h short
  })
})

describe('Half-Day Compensatory Off + Half-Day Worked Shift', () => {
  it('marks Half-Day Comp-Off + >=4h Approved EOD as FULL_DAY with 0 deduction and excludes it from Deductions/Issues while keeping actual half-day deductions', async () => {
    vi.resetModules()

    const empId = '11111111-1111-4111-8111-111111111111'
    const authId = '22222222-2222-4222-8222-222222222222'

    const mockSupabase = {
      from: (table: string) => {
        const makeResult = (data: any) => ({ data, error: null })
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          in: () => chain,
          gte: () => chain,
          lte: () => chain,
          order: () => chain,
          then: (resolve: any) => {
            if (table === 'employee_onboarding') {
              return resolve(
                makeResult([
                  {
                    id: empId,
                    employee_id_number: 'TSP-001',
                    first_name: 'Test',
                    last_name: 'Employee',
                    department: 'Engineering',
                    designation: 'Developer',
                    employment_type: 'Full Time',
                    employment_status: 'Active',
                    is_active: true,
                    basic_salary: 8000,
                    salary: 96000,
                    stipend: null,
                    joining_date: '2026-01-01',
                    deactivated_at: null,
                    auth_user_id: authId,
                  },
                ])
              )
            }
            if (table === 'profiles') {
              return resolve(makeResult([{ id: authId, employee_id: 'TSP-001' }]))
            }
            if (table === 'eod_reports') {
              return resolve(
                makeResult([
                  // 2026-12-07: Half-Day Comp-Off + 4h worked -> FULL_DAY, 0 deduction
                  {
                    id: 'eod-1',
                    employee_id: authId,
                    report_date: '2026-12-07',
                    office_hours: 4,
                    status: 'Approved',
                  },
                  // 2026-12-08: Regular 4h shift without leave -> actual HALF_DAY deduction
                  {
                    id: 'eod-2',
                    employee_id: authId,
                    report_date: '2026-12-08',
                    office_hours: 4,
                    status: 'Approved',
                  },
                ])
              )
            }
            if (table === 'leave_requests') {
              return resolve(
                makeResult([
                  {
                    id: 'leave-1',
                    employee_id: empId,
                    start_date: '2026-12-07',
                    end_date: '2026-12-07',
                    is_half_day: true,
                    leave_type: 'Compensatory Off',
                    request_type: 'Leave',
                    status: 'Approved',
                    is_paid: true,
                  },
                ])
              )
            }
            return resolve(makeResult([]))
          },
        }
        return chain
      },
    }

    vi.doMock('@/lib/supabase/server', () => ({
      createAdminClient: async () => mockSupabase,
    }))
    vi.doMock('@/lib/services/payroll-config.service', () => ({
      getAuthoritativeDivisorPolicy: async () => 'actual_mon_sat',
      getDivisorForMonth: () => 27,
    }))
    vi.doMock('@/lib/services/payroll-deductions.service', () => ({
      getDeductionsForMonth: async () => [],
    }))

    const { calculateMonthlyPayroll } = await import('@/lib/services/payroll.service')
    const results = await calculateMonthlyPayroll(2026, 12, [empId])
    expect(results).toHaveLength(1)

    const breakdown = results[0].dailyBreakdown || []
    const compOffComboDay = breakdown.find((d) => d.date === '2026-12-07')
    const actualHalfDay = breakdown.find((d) => d.date === '2026-12-08')

    expect(compOffComboDay).toBeDefined()
    expect(compOffComboDay!.payableFraction).toBe(1.0)
    expect(compOffComboDay!.deductionDays).toBe(0)
    expect(compOffComboDay!.deductionAmount).toBe(0)
    expect(compOffComboDay!.status).toBe('FULL_DAY')
    expect(compOffComboDay!.activity).toContain('Half-Day Compensatory Off')

    expect(actualHalfDay).toBeDefined()
    expect(actualHalfDay!.status).toBe('HALF_DAY')
    expect(actualHalfDay!.deductionDays).toBe(0.5)
    expect(actualHalfDay!.deductionAmount).toBeGreaterThan(0)

    // Verify PayrollDetailModal tab filter predicates
    const isIssueDay = (d: (typeof breakdown)[number]) =>
      d.deductionDays > 0 ||
      d.deductionAmount > 0 ||
      d.status === 'UNPAID' ||
      d.status === 'ABSENT' ||
      (d.status === 'HALF_DAY' && d.deductionDays > 0)
    const isLeaveOrHolidayDay = (d: (typeof breakdown)[number]) =>
      d.status === 'LEAVE' ||
      d.status === 'HOLIDAY' ||
      (d.activity || '').includes('Leave') ||
      (d.activity || '').includes('Compensatory Off')

    expect(isIssueDay(compOffComboDay!)).toBe(false)
    expect(isLeaveOrHolidayDay(compOffComboDay!)).toBe(true)
    expect(isIssueDay(actualHalfDay!)).toBe(true)
  })
})
