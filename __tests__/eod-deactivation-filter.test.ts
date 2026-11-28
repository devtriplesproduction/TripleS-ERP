import { describe, it, expect, beforeEach, vi } from 'vitest'
import { getAllEODs, submitEOD } from '@/lib/actions/eod'

let mockCurrentUser: any = null

const mockProfiles: Record<string, any> = {
  'user-active-1': {
    id: 'user-active-1',
    first_name: 'Omkar',
    last_name: 'Sawant',
    employee_id: 'EMP-003',
    role: 'Employee',
    branch_id: null,
    department: 'Development',
  },
  'user-prachi': {
    id: 'user-prachi',
    first_name: 'Prachi',
    last_name: 'Thorat',
    employee_id: 'EMP-007',
    role: 'Employee',
    branch_id: null,
    department: 'Development',
  },
  'user-admin': {
    id: 'user-admin',
    first_name: 'Admin',
    last_name: 'User',
    employee_id: 'EMP-ADMIN',
    role: 'ADMIN',
    branch_id: null,
    department: 'Management',
  },
}

const mockOnboarding: Record<string, any> = {
  'EMP-003': {
    employee_id_number: 'EMP-003',
    employment_status: 'Active',
  },
  'EMP-007': {
    employee_id_number: 'EMP-007',
    employment_status: 'Inactive',
  },
}

let mockEODReports: any[] = []

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(() => Promise.resolve(mockCurrentUser)),
  requireRole: vi.fn(() => Promise.resolve(mockCurrentUser)),
}))

vi.mock('@/lib/supabase/server', () => {
  const buildQuery = (data: any[]) => {
    let currentData = [...data]
    const query: any = {
      select: vi.fn().mockImplementation((fields?: string, opts?: any) => query),
      eq: vi.fn().mockImplementation((col: string, val: any) => {
        currentData = currentData.filter((r) => r[col] === val)
        return query
      }),
      neq: vi.fn().mockImplementation((col: string, val: any) => {
        currentData = currentData.filter((r) => r[col] !== val)
        return query
      }),
      in: vi.fn().mockImplementation((col: string, vals: any[]) => {
        currentData = currentData.filter((r) => vals.includes(r[col]))
        return query
      }),
      not: vi.fn().mockImplementation((col: string, op: string, valStr: string) => {
        if (op === 'in') {
          const ids = valStr.replace(/^\(|\)$/g, '').split(',').map((s) => s.trim())
          currentData = currentData.filter((r) => !ids.includes(r[col]))
        }
        return query
      }),
      gte: vi.fn().mockImplementation((col: string, val: any) => {
        currentData = currentData.filter((r) => r[col] >= val)
        return query
      }),
      lte: vi.fn().mockImplementation((col: string, val: any) => {
        currentData = currentData.filter((r) => r[col] <= val)
        return query
      }),
      or: vi.fn().mockImplementation(() => query),
      order: vi.fn().mockImplementation(() => query),
      limit: vi.fn().mockImplementation((n: number) => {
        currentData = currentData.slice(0, n)
        return query
      }),
      maybeSingle: vi.fn().mockImplementation(() => {
        return Promise.resolve({ data: currentData[0] || null, error: null })
      }),
      single: vi.fn().mockImplementation(() => {
        return Promise.resolve({ data: currentData[0] || null, error: currentData[0] ? null : { message: 'Not found' } })
      }),
      insert: vi.fn().mockImplementation((payload: any) => {
        const item = { id: `eod-${Date.now()}`, ...payload }
        mockEODReports.push(item)
        return {
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({ data: item, error: null }),
          }),
        }
      }),
      then: (resolve: any, reject: any) => {
        resolve({ data: currentData, error: null, count: currentData.length })
      },
    }
    return query
  }

  const client = {
    auth: {
      getUser: vi.fn(() => Promise.resolve({ data: { user: { id: mockCurrentUser?.id } }, error: null })),
    },
    from: vi.fn().mockImplementation((tableName: string) => {
      if (tableName === 'profiles') {
        return buildQuery(Object.values(mockProfiles))
      }
      if (tableName === 'employee_onboarding') {
        return buildQuery(Object.values(mockOnboarding))
      }
      if (tableName === 'eod_reports') {
        const enriched = mockEODReports.map((r) => ({
          ...r,
          profiles: mockProfiles[r.employee_id] || null,
        }))
        return buildQuery(enriched)
      }
      return buildQuery([])
    }),
  }

  return {
    createClient: vi.fn(() => Promise.resolve(client)),
    createAdminClient: vi.fn(() => Promise.resolve(client)),
  }
})

describe('EOD Deactivation Filtering', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCurrentUser = {
      id: 'user-admin',
      role: 'ADMIN',
      roles: ['ADMIN'],
      email: 'admin@tsp.com',
    }

    mockEODReports = [
      {
        id: 'eod-active-1',
        employee_id: 'user-active-1',
        report_date: '2026-11-18',
        tasks_accomplished: 'Completed project tasks',
        office_hours: 8,
        location: 'Office',
        status: 'Pending',
      },
      {
        id: 'eod-prachi-1',
        employee_id: 'user-prachi',
        report_date: '2026-11-18',
        tasks_accomplished: 'Accounting UI work',
        office_hours: 8.58,
        location: 'Office',
        status: 'Pending',
      },
    ]
  })

  it('1. getAllEODs excludes deactivated employee (Prachi Thorat) by default', async () => {
    const res = await getAllEODs()
    expect(res.success).toBe(true)
    expect(res.data).toBeDefined()

    const prachiReport = res.data.find((r: any) => r.employee_id === 'user-prachi')
    expect(prachiReport).toBeUndefined()

    const activeReport = res.data.find((r: any) => r.employee_id === 'user-active-1')
    expect(activeReport).toBeDefined()
  })

  it('2. getAllEODs includes deactivated employee when includeInactive is explicitly true', async () => {
    const res = await getAllEODs({ includeInactive: true })
    expect(res.success).toBe(true)

    const prachiReport = res.data.find((r: any) => r.employee_id === 'user-prachi')
    expect(prachiReport).toBeDefined()
  })

  it('3. submitEOD rejects submissions for deactivated employees', async () => {
    const res = await submitEOD({
      employee_id: 'user-prachi',
      report_date: '2026-11-21',
      tasks_accomplished: 'Some work',
      office_hours: 8,
      location: 'Office',
      blockers: 'None',
      tomorrows_plan: 'Next task',
    })

    expect(res.success).toBe(false)
    expect(res.error).toMatch(/Cannot submit EOD report for a deactivated or inactive employee/i)
  })
})
