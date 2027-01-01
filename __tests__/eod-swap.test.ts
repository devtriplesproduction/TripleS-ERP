import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockGetCurrentUser,
  mockIsPayrollFinalized,
  mockProcessEODCompOff,
  mockQueueEodActivity,
  mockHeaders,
  mockAdminFrom,
  mockCheckRateLimit,
} = vi.hoisted(() => ({
  mockGetCurrentUser: vi.fn(),
  mockIsPayrollFinalized: vi.fn(),
  mockProcessEODCompOff: vi.fn(),
  mockQueueEodActivity: vi.fn(),
  mockHeaders: vi.fn(),
  mockAdminFrom: vi.fn(),
  mockCheckRateLimit: vi.fn(),
}))

vi.mock('next/headers', () => ({
  headers: mockHeaders,
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: mockGetCurrentUser,
}))

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(async () => ({
    from: mockAdminFrom,
  })),
}))

vi.mock('@/lib/services/payroll-records.service', () => ({
  isPayrollFinalized: mockIsPayrollFinalized,
}))

vi.mock('@/lib/actions/compoff', () => ({
  processEODCompOff: mockProcessEODCompOff,
}))

vi.mock('@/lib/services/audit-queue.service', () => ({
  queueEodActivity: mockQueueEodActivity,
}))

vi.mock('@/lib/utils/rate-limiter', () => ({
  checkRateLimitDistributed: mockCheckRateLimit,
}))

vi.mock('@/lib/utils/time', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/utils/time')>()
  return {
    ...actual,
    getISTDateString: vi.fn(() => '2027-01-13'),
  }
})

import {
  buildTrackerSnapshotFromSessions,
  getEligibleMissedEodDates,
  reviewEodSwapRequest,
} from '@/lib/actions/eod-swap'
import { submitEodSwapRequestAction } from '@/actions/eod-swap.actions'
import type { AuthUser } from '@/lib/auth'

/**
 * Lightweight Supabase query builder mock that resolves awaiting a chain or .single()/.maybeSingle().
 */
function createQueryMock(result: { data: any; error?: any }) {
  const resolved = { data: result.data, error: result.error ?? null }
  const chain: any = {
    select: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    upsert: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    gte: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    single: vi.fn(async () => resolved),
    maybeSingle: vi.fn(async () => resolved),
    then: (onFulfilled: any, onRejected: any) =>
      Promise.resolve(resolved).then(onFulfilled, onRejected),
  }
  return chain
}

const employeeUser: AuthUser = {
  id: 'emp-user-1',
  email: 'emp1@triples.com',
  role: 'Employee',
  employee_id: 'TSP-001',
  employee_name: 'Emp One',
  status: 'Active',
}

const hrUser: AuthUser = {
  id: 'hr-user-1',
  email: 'hr@triples.com',
  role: 'HR',
  employee_id: 'TSP-HR-1',
  employee_name: 'HR Manager',
  status: 'Active',
}

const adminUser: AuthUser = {
  id: 'admin-user-1',
  email: 'admin@triples.com',
  role: 'Admin',
  employee_id: null,
  employee_name: 'Super Admin',
  status: 'Active',
}

describe('Missing EOD Swap Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockIsPayrollFinalized.mockResolvedValue(false)
    mockProcessEODCompOff.mockResolvedValue({ success: true })
    mockCheckRateLimit.mockResolvedValue({ success: true })
    mockHeaders.mockResolvedValue(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"Windows"',
      })
    )
  })

  describe('buildTrackerSnapshotFromSessions', () => {
    it('returns empty snapshot when no sessions exist', () => {
      const snap = buildTrackerSnapshotFromSessions([])
      expect(snap.has_session).toBe(false)
      expect(snap.worked_minutes).toBe(0)
      expect(snap.worked_hhmm).toBe('0.00')
      expect(snap.is_late_entry).toBe(false)
    })

    it('computes clock-in IST, worked/active HHMM, office Wi-Fi, and late entry flags', () => {
      // 05:00 UTC = 10:30 AM IST (15 minutes after 10:15 AM IST cutoff)
      const snap = buildTrackerSnapshotFromSessions([
        {
          clock_in: '2027-01-12T05:00:00.000Z',
          clock_out: '2027-01-12T13:30:00.000Z',
          worked_minutes: 510,
          active_minutes: 495,
          ip_address: '103.55.10.2',
          is_office_wifi: true,
          is_late_entry: true,
          late_by_minutes: 15,
        },
      ])

      expect(snap.has_session).toBe(true)
      expect(snap.worked_minutes).toBe(510)
      expect(snap.active_minutes).toBe(495)
      expect(snap.worked_hhmm).toBe('8.30')
      expect(snap.active_hhmm).toBe('8.15')
      expect(snap.is_office_wifi).toBe(true)
      expect(snap.is_late_entry).toBe(true)
      expect(snap.late_by_minutes).toBe(15)
    })
  })

  describe('getEligibleMissedEodDates', () => {
    it('returns empty list when payroll month is finalized', async () => {
      mockIsPayrollFinalized.mockResolvedValue(true)
      const res = await getEligibleMissedEodDates(employeeUser)
      expect(res.success).toBe(true)
      expect(res.data).toEqual([])
      expect(mockAdminFrom).not.toHaveBeenCalled()
    })

    it('filters out existing EODs, pending swaps, full-day leaves, pre-joining dates, and non-tracked Sundays', async () => {
      // Jan 2027 calendar: 2027-01-10 is Sunday, 2027-01-12 is Tuesday, 2027-01-11 is Monday, 2027-01-09 is Saturday
      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'employee_onboarding') {
          return createQueryMock({
            data: {
              id: 'onb-1',
              status: 'Active',
              joining_date: '2027-01-08',
              offboarding_details: null,
            },
          })
        }
        if (table === 'eod_reports') {
          return createQueryMock({ data: [{ report_date: '2027-01-11' }] })
        }
        if (table === 'eod_swap_requests') {
          return createQueryMock({ data: [{ missed_date: '2027-01-09', status: 'Pending' }] })
        }
        if (table === 'holidays') {
          return createQueryMock({ data: [] })
        }
        if (table === 'leave_requests') {
          return createQueryMock({
            data: [
              {
                start_date: '2027-01-08',
                end_date: '2027-01-08',
                is_half_day: false,
                status: 'Approved',
              },
            ],
          })
        }
        if (table === 'time_sessions') {
          return createQueryMock({
            data: [
              {
                session_date: '2027-01-12',
                clock_in: '2027-01-12T04:30:00.000Z',
                clock_out: '2027-01-12T13:00:00.000Z',
                worked_minutes: 510,
                active_minutes: 485,
                ip_address: '1.2.3.4',
                is_office_wifi: true,
                is_late_entry: false,
                late_by_minutes: 0,
              },
            ],
          })
        }
        return createQueryMock({ data: [] })
      })

      const res = await getEligibleMissedEodDates(employeeUser)
      expect(res.success).toBe(true)
      const dates = (res.data || []).map((d) => d.date)
      // 13 = today (excluded), 12 = missed working day (kept), 11 = EOD exists (excluded),
      // 10 = Sunday without tracker (excluded), 09 = Pending swap (excluded),
      // 08 = Full-day leave (excluded), <=07 = pre-joining (excluded)
      expect(dates).toEqual(['2027-01-12'])
      expect(res.data?.[0].tracker.active_hhmm).toBe('8.05')
    })
  })

  describe('submitEodSwapRequestAction', () => {
    it('blocks swap submission from mobile devices on the server', async () => {
      mockHeaders.mockResolvedValue(
        new Headers({
          'user-agent':
            'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36',
          'sec-ch-ua-mobile': '?1',
          'sec-ch-ua-platform': '"Android"',
        })
      )

      const fd = new FormData()
      fd.set('missed_date', '2027-01-12')
      fd.set('worked_hours', '8.15')
      fd.set('tasks_accomplished', 'Completed API testing')
      fd.set('location', 'Office')
      fd.set('blockers', 'None')
      fd.set('tomorrows_plan', 'Deploy fixes')
      fd.set('swap_reason', 'Client field visit delayed return to office.')

      const res = await submitEodSwapRequestAction(fd)
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/disabled on mobile devices/i)
      expect(mockAdminFrom).not.toHaveBeenCalled()
    })
  })

  describe('reviewEodSwapRequest', () => {
    const samplePendingSwap = {
      id: '11111111-1111-4111-8111-111111111111',
      employee_id: 'emp-user-1',
      missed_date: '2027-01-12',
      tasks_accomplished: 'Completed sprint tasks',
      office_hours: 8.5,
      location: 'Office',
      blockers: 'None',
      job_card_numbers: 'JC-12',
      tomorrows_plan: 'Next feature',
      photo_url: null,
      role_context: 'Employee',
      swap_reason: 'Late evening client call prevented timely upload',
      tracker_snapshot: {
        has_session: true,
        clock_in_time: '2027-01-12T04:30:00.000Z',
        clock_in_ist: '10:00 AM',
        clock_out_time: '2027-01-12T13:00:00.000Z',
        clock_out_ist: '06:30 PM',
        worked_minutes: 510,
        active_minutes: 495,
        worked_hhmm: '8.30',
        active_hhmm: '8.15',
        is_office_wifi: true,
        is_late_entry: false,
        late_by_minutes: 0,
      },
      status: 'Pending',
      created_at: '2027-01-13T05:00:00.000Z',
    }

    it('forbids regular employees from reviewing swap requests', async () => {
      const res = await reviewEodSwapRequest(
        { requestId: samplePendingSwap.id, action: 'Approve' },
        employeeUser
      )
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/Only Admin or HR/i)
    })

    it('prevents HR from self-approving their own swap request', async () => {
      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'eod_swap_requests') {
          return createQueryMock({
            data: { ...samplePendingSwap, employee_id: hrUser.id },
          })
        }
        return createQueryMock({ data: null })
      })

      const res = await reviewEodSwapRequest(
        { requestId: samplePendingSwap.id, action: 'Approve' },
        hrUser
      )
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/cannot approve or reject your own/i)
    })

    it('blocks approval when that month payroll is finalized', async () => {
      mockIsPayrollFinalized.mockResolvedValue(true)
      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'eod_swap_requests') {
          return createQueryMock({ data: samplePendingSwap })
        }
        return createQueryMock({ data: null })
      })

      const res = await reviewEodSwapRequest(
        { requestId: samplePendingSwap.id, action: 'Approve' },
        adminUser
      )
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/already been finalized/i)
    })

    it('requires remarks when rejecting a swap request', async () => {
      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'eod_swap_requests') {
          return createQueryMock({ data: samplePendingSwap })
        }
        return createQueryMock({ data: null })
      })

      const res = await reviewEodSwapRequest(
        { requestId: samplePendingSwap.id, action: 'Reject', reviewRemarks: '   ' },
        hrUser
      )
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/Rejection reason is required/i)
    })

    it('inserts an Approved record in eod_reports for missed_date and triggers processEODCompOff on Approval', async () => {
      const insertedEods: any[] = []
      const swapUpdates: any[] = []

      mockAdminFrom.mockImplementation((table: string) => {
        if (table === 'eod_swap_requests') {
          return {
            select: vi.fn(() => createQueryMock({ data: samplePendingSwap })),
            update: vi.fn((payload: any) => {
              swapUpdates.push(payload)
              return createQueryMock({
                data: { ...samplePendingSwap, ...payload },
              })
            }),
          }
        }
        if (table === 'eod_reports') {
          return {
            select: vi.fn(() => createQueryMock({ data: null })),
            insert: vi.fn((payload: any) => {
              insertedEods.push(payload)
              return createQueryMock({ data: { id: 'eod-created-99' } })
            }),
          }
        }
        if (table === 'notifications') {
          return createQueryMock({ data: null })
        }
        return createQueryMock({ data: null })
      })

      const res = await reviewEodSwapRequest(
        {
          requestId: samplePendingSwap.id,
          action: 'Approve',
          reviewRemarks: 'Verified against tracker log',
        },
        adminUser
      )

      expect(res.success).toBe(true)
      expect(res.data?.eodId).toBe('eod-created-99')
      expect(insertedEods).toHaveLength(1)
      expect(insertedEods[0]).toMatchObject({
        employee_id: 'emp-user-1',
        report_date: '2027-01-12',
        office_hours: 8.5,
        status: 'Approved',
        approved_by: 'admin-user-1',
        is_office_wifi: true,
        is_late_entry: false,
      })
      expect(swapUpdates[0]).toMatchObject({
        status: 'Approved',
        resulting_eod_id: 'eod-created-99',
        reviewed_by: 'admin-user-1',
      })
      expect(mockProcessEODCompOff).toHaveBeenCalledWith(
        'eod-created-99',
        'emp-user-1',
        8.5,
        'Approved',
        expect.objectContaining({
          reportDate: '2027-01-12',
        })
      )
    })
  })
})
