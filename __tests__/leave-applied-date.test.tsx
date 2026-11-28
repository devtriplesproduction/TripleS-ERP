import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LeaveClientPage } from '@/components/hr/leave/LeaveClientPage'

// Mock dependencies
vi.mock('@/lib/supabase/client', () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
  })),
}))

vi.mock('@/actions/leave.actions', () => ({
  reviewLeaveAction: vi.fn().mockResolvedValue({ success: true }),
  cancelLeaveAction: vi.fn().mockResolvedValue({ success: true }),
}))

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

describe('LeaveClientPage - Applied Date Display', () => {
  const sampleApprovals = [
    {
      id: 'leave-1',
      employee_id: 'emp-1',
      leave_type: 'Casual Leave',
      request_type: 'LEAVE',
      start_date: '2026-11-19',
      end_date: '2026-11-21',
      is_half_day: false,
      reason: 'Personal work',
      status: 'Pending HR',
      created_at: '2026-11-18T14:30:00.000Z',
      employee: {
        first_name: 'Prachi',
        last_name: 'Thorat',
        department: 'Development',
      },
    },
  ]

  const sampleMyLeaves = [
    {
      id: 'leave-2',
      employee_id: 'emp-current',
      leave_type: 'Sick Leave',
      request_type: 'LEAVE',
      start_date: '2026-11-14',
      end_date: '2026-11-14',
      is_half_day: false,
      reason: 'Fever',
      status: 'Approved',
      created_at: '2026-11-13T09:15:00.000Z',
    },
  ]

  it('displays the applied date on approval leaves list items', () => {
    const html = renderToStaticMarkup(
      <LeaveClientPage
        canApprove={true}
        isSuperAdmin={false}
        isHR={true}
        currentEmployeeId="emp-admin"
        leavesToApprove={sampleApprovals}
        myLeaves={[]}
      />
    )

    expect(html).toContain('Prachi Thorat')
    expect(html).toContain('Applied:')
    expect(html).toContain('18 Nov 2026')
    expect(html).toContain('Applied on 18 Nov 2026')
  })

  it('displays the applied date on my leaves list items', () => {
    const html = renderToStaticMarkup(
      <LeaveClientPage
        canApprove={false}
        isSuperAdmin={false}
        isHR={false}
        currentEmployeeId="emp-current"
        leavesToApprove={[]}
        myLeaves={sampleMyLeaves}
      />
    )

    expect(html).toContain('Sick Leave')
    expect(html).toContain('Applied:')
    expect(html).toContain('13 Nov 2026')
    expect(html).toContain('Applied on 13 Nov 2026')
  })

  it('handles leave requests without created_at gracefully without crashing or showing invalid date', () => {
    const leaveWithoutCreatedAt = [
      {
        id: 'leave-3',
        employee_id: 'emp-3',
        leave_type: 'Casual Leave',
        request_type: 'LEAVE',
        start_date: '2026-11-19',
        end_date: '2026-11-20',
        status: 'Approved',
        created_at: null,
      },
    ]

    const html = renderToStaticMarkup(
      <LeaveClientPage
        canApprove={false}
        currentEmployeeId="emp-3"
        leavesToApprove={[]}
        myLeaves={leaveWithoutCreatedAt}
      />
    )

    expect(html).not.toContain('Invalid Date')
    expect(html).toContain('19 Nov 2026 — 20 Nov 2026')
  })
})
