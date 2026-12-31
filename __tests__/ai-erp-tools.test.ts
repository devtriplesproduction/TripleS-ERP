import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '@/lib/auth'

const mockGetMyTasks = vi.fn()
const mockGetTasks = vi.fn()
const mockGetMyProjects = vi.fn()
const mockGetProjects = vi.fn()
const mockGetEmployeeAttendance = vi.fn()
const mockGetCompOffBalance = vi.fn()
const mockGetCompOffOverview = vi.fn()
const mockResolveEmployeeOnboardingId = vi.fn()
const mockGetMyMonthlyPayrollAction = vi.fn()
const mockGetMonthlyPayrollAction = vi.fn()
const mockGetEODHistory = vi.fn()
const mockGetEODStreak = vi.fn()
const mockGetPendingEODs = vi.fn()
const mockGetAllEODs = vi.fn()
const mockGetQuickTasksAction = vi.fn()
const mockGetMyUpscalingItemsAction = vi.fn()
const mockGetOrganizationUpscalingAuditAction = vi.fn()
const mockGetDashboardAnnouncements = vi.fn()
const mockGetHolidaysAction = vi.fn()
const mockGetTimeTrackingDashboardData = vi.fn()
const mockGetLedgerlyDashboardPayloadAction = vi.fn()
const mockGetLedgerlyServicesAction = vi.fn()
const mockGetAccountingDashboardData = vi.fn()
const mockGetRetainerContracts = vi.fn()
const mockGetReceivables = vi.fn()
const mockGetBankAccounts = vi.fn()
const mockGetIncomeRecords = vi.fn()
const mockGetExpenseRecords = vi.fn()
const mockGetVendors = vi.fn()
const mockGetQuotations = vi.fn()
const mockGetInvoices = vi.fn()
const mockGetPaymentReceipts = vi.fn()
const mockGetCampaignsListAction = vi.fn()
const mockGetPettyCashDataAction = vi.fn()
const mockGetLoansDataAction = vi.fn()
const mockGetInvestmentsDataAction = vi.fn()
const mockGetTermsTemplatesAction = vi.fn()
const mockGetClients = vi.fn()
const mockGetContentItems = vi.fn()
const mockGetPersonalNotesAction = vi.fn()
const mockGetEmployeeAuditLogs = vi.fn()
const mockGetCompOffSettlementSummaryAction = vi.fn()
const mockGetNavbarUpcomingMeetingsAction = vi.fn()
const mockGetMeetingsAction = vi.fn()
const mockGetErpTicketsAction = vi.fn()
const mockGetSalesLeadsAction = vi.fn()
const mockGetSalesReportDataAction = vi.fn()
const mockCreateQuickTasksAction = vi.fn()
const mockCreateReminderAction = vi.fn()

const mockLeaveRows = [
  {
    id: 'lv-1',
    employee_id: 'onb-1',
    request_type: 'Leave',
    leave_type: 'Casual Leave',
    start_date: '2026-12-12',
    end_date: '2026-12-12',
    is_half_day: false,
    status: 'Pending',
    reason: 'Personal',
    created_at: '2026-12-01T10:00:00Z',
  },
  {
    id: 'lv-2',
    employee_id: 'onb-2',
    request_type: 'Leave',
    leave_type: 'Sick Leave',
    start_date: '2026-12-03',
    end_date: '2026-12-05',
    is_half_day: false,
    status: 'Approved',
    reason: 'Fever',
    created_at: '2026-12-02T10:00:00Z',
  },
  {
    id: 'lv-3',
    employee_id: 'onb-1',
    request_type: 'WFH',
    leave_type: 'WFH',
    start_date: '2026-12-04',
    end_date: '2026-12-04',
    is_half_day: false,
    status: 'Rejected',
    reason: 'Travel',
    created_at: '2026-12-03T10:00:00Z',
  },
]

const mockAdminFrom = vi.fn((table: string) => {
  if (table === 'leave_requests') {
    return {
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: async () => ({
              data: mockLeaveRows.filter((r) => r.status === 'Pending'),
            }),
          }),
        }),
        lte: (_col1: string, rangeEnd: string) => ({
          gte: (_col2: string, rangeStart: string) => ({
            order: () => ({
              limit: async () => ({
                data: mockLeaveRows.filter(
                  (r) => r.start_date <= rangeEnd && r.end_date >= rangeStart
                ),
                error: null,
              }),
            }),
          }),
        }),
      }),
    }
  }
  if (table === 'comp_off_ledger') {
    return {
      select: () => ({
        in: () => ({
          order: () => ({
            limit: async () => ({
              data: [
                {
                  id: 'co-1',
                  employee_id: 'onb-2',
                  transaction_type: 'CREDIT',
                  hours: 12,
                  description: 'Sunday work',
                  created_at: '2026-12-01T10:00:00Z',
                },
                {
                  id: 'co-2',
                  employee_id: 'onb-2',
                  transaction_type: 'DEBIT',
                  hours: 4,
                  description: 'Used',
                  created_at: '2026-12-02T10:00:00Z',
                },
              ],
              error: null,
            }),
          }),
        }),
      }),
    }
  }
  if (table === 'employee_onboarding') {
    return {
      select: (cols?: string) => ({
        neq: () => ({
          neq: (col2: string, val2: string) => {
            if (cols && cols.includes('dob')) {
              return {
                not: async () => ({
                  data: [
                    {
                      first_name: 'Asha',
                      last_name: 'Rao',
                      department: 'Development',
                      designation: 'Engineer',
                      dob: '1997-12-16',
                      employment_status: 'Active',
                    },
                  ],
                  error: null,
                }),
              }
            }
            return Promise.resolve({
              data: [
                {
                  id: 'onb-1',
                  employee_id_number: 'TSP001',
                  first_name: 'Asha',
                  last_name: 'Rao',
                  department: 'Development',
                  role: 'Employee',
                  employment_status: 'Active',
                },
                {
                  id: 'onb-2',
                  employee_id_number: 'TSP009',
                  first_name: 'Omkar',
                  last_name: 'Sawant',
                  department: 'Content',
                  role: 'Employee',
                  employment_status: 'Active',
                },
              ],
            })
          },
        }),
      }),
    }
  }
  if (table === 'payroll_payslip_dispatches') {
    return {
      select: () => ({
        order: () => ({
          limit: async () => ({ data: [], error: null }),
        }),
      }),
    }
  }
  if (table === 'profiles') {
    return {
      select: async () => ({
        data: [
          {
            id: 'prof-1',
            employee_id: 'TSP001',
            first_name: 'Asha',
            last_name: 'Rao',
            role: 'Employee',
            department: 'Development',
          },
          {
            id: 'prof-2',
            employee_id: 'TSP009',
            first_name: 'Omkar',
            last_name: 'Sawant',
            role: 'Employee',
            department: 'Content',
          },
        ],
      }),
    }
  }
  return {}
})

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: { employment_type: 'Full Time' } }) }),
        in: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }),
      }),
    }),
  })),
  createAdminClient: vi.fn(async () => ({
    from: (table: string) => mockAdminFrom(table),
  })),
}))

vi.mock('@/lib/actions/tasks', () => ({
  getMyTasks: (...args: any[]) => mockGetMyTasks(...args),
  getTasks: (...args: any[]) => mockGetTasks(...args),
}))

vi.mock('@/lib/actions/projects', () => ({
  getMyProjects: (...args: any[]) => mockGetMyProjects(...args),
  getProjects: (...args: any[]) => mockGetProjects(...args),
}))

vi.mock('@/lib/actions/attendance', () => ({
  getEmployeeAttendance: (...args: any[]) => mockGetEmployeeAttendance(...args),
}))

vi.mock('@/lib/actions/compoff', () => ({
  getCompOffBalance: (...args: any[]) => mockGetCompOffBalance(...args),
  getCompOffOverview: (...args: any[]) => mockGetCompOffOverview(...args),
  getCompOffSettlementSummaryAction: (...args: any[]) => mockGetCompOffSettlementSummaryAction(...args),
}))

vi.mock('@/actions/leave.actions', () => ({
  resolveEmployeeOnboardingId: (...args: any[]) => mockResolveEmployeeOnboardingId(...args),
}))

vi.mock('@/lib/actions/payroll', () => ({
  getMyMonthlyPayrollAction: (...args: any[]) => mockGetMyMonthlyPayrollAction(...args),
  getMonthlyPayrollAction: (...args: any[]) => mockGetMonthlyPayrollAction(...args),
}))

vi.mock('@/lib/actions/eod', () => ({
  getEODHistory: (...args: any[]) => mockGetEODHistory(...args),
  getEODStreak: (...args: any[]) => mockGetEODStreak(...args),
  getPendingEODs: (...args: any[]) => mockGetPendingEODs(...args),
  getAllEODs: (...args: any[]) => mockGetAllEODs(...args),
}))

vi.mock('@/lib/actions/quick-tasks', () => ({
  getQuickTasksAction: (...args: any[]) => mockGetQuickTasksAction(...args),
  createQuickTasksAction: (...args: any[]) => mockCreateQuickTasksAction(...args),
}))

vi.mock('@/lib/actions/reminders', () => ({
  createReminderAction: (...args: any[]) => mockCreateReminderAction(...args),
}))

vi.mock('@/lib/actions/meetings', () => ({
  getNavbarUpcomingMeetingsAction: (...args: any[]) => mockGetNavbarUpcomingMeetingsAction(...args),
  getMeetingsAction: (...args: any[]) => mockGetMeetingsAction(...args),
}))

vi.mock('@/lib/actions/support-tickets', () => ({
  getErpTicketsAction: (...args: any[]) => mockGetErpTicketsAction(...args),
}))

vi.mock('@/lib/actions/sales', () => ({
  getSalesLeadsAction: (...args: any[]) => mockGetSalesLeadsAction(...args),
  getSalesReportDataAction: (...args: any[]) => mockGetSalesReportDataAction(...args),
}))

vi.mock('@/lib/actions/upscaling', () => ({
  getMyUpscalingItemsAction: (...args: any[]) => mockGetMyUpscalingItemsAction(...args),
  getOrganizationUpscalingAuditAction: (...args: any[]) => mockGetOrganizationUpscalingAuditAction(...args),
}))

vi.mock('@/lib/actions/announcements', () => ({
  getDashboardAnnouncements: (...args: any[]) => mockGetDashboardAnnouncements(...args),
}))

vi.mock('@/actions/holiday.actions', () => ({
  getHolidaysAction: (...args: any[]) => mockGetHolidaysAction(...args),
}))

vi.mock('@/lib/actions/time-tracking', () => ({
  getTimeTrackingDashboardData: (...args: any[]) => mockGetTimeTrackingDashboardData(...args),
}))

vi.mock('@/lib/actions/ledgerly-accounting', () => ({
  getLedgerlyDashboardPayloadAction: (...args: any[]) => mockGetLedgerlyDashboardPayloadAction(...args),
  getLedgerlyServicesAction: (...args: any[]) => mockGetLedgerlyServicesAction(...args),
}))

vi.mock('@/lib/actions/accounting', () => ({
  getAccountingDashboardData: (...args: any[]) => mockGetAccountingDashboardData(...args),
  getRetainerContracts: (...args: any[]) => mockGetRetainerContracts(...args),
  getReceivables: (...args: any[]) => mockGetReceivables(...args),
  getBankAccounts: (...args: any[]) => mockGetBankAccounts(...args),
  getIncomeRecords: (...args: any[]) => mockGetIncomeRecords(...args),
  getExpenseRecords: (...args: any[]) => mockGetExpenseRecords(...args),
  getVendors: (...args: any[]) => mockGetVendors(...args),
}))

vi.mock('@/lib/actions/accounting-documents', () => ({
  getQuotations: (...args: any[]) => mockGetQuotations(...args),
  getInvoices: (...args: any[]) => mockGetInvoices(...args),
  getPaymentReceipts: (...args: any[]) => mockGetPaymentReceipts(...args),
}))

vi.mock('@/lib/actions/accounting-campaigns', () => ({
  getCampaignsListAction: (...args: any[]) => mockGetCampaignsListAction(...args),
}))

vi.mock('@/lib/actions/accounting-petty-cash', () => ({
  getPettyCashDataAction: (...args: any[]) => mockGetPettyCashDataAction(...args),
}))

vi.mock('@/lib/actions/accounting-loans', () => ({
  getLoansDataAction: (...args: any[]) => mockGetLoansDataAction(...args),
}))

vi.mock('@/lib/actions/accounting-investments', () => ({
  getInvestmentsDataAction: (...args: any[]) => mockGetInvestmentsDataAction(...args),
}))

vi.mock('@/lib/actions/accounting-terms', () => ({
  getTermsTemplatesAction: (...args: any[]) => mockGetTermsTemplatesAction(...args),
}))

vi.mock('@/lib/actions/clients', () => ({
  getClients: (...args: any[]) => mockGetClients(...args),
}))

vi.mock('@/lib/actions/content-management', () => ({
  getContentItems: (...args: any[]) => mockGetContentItems(...args),
}))

vi.mock('@/lib/actions/notes', () => ({
  getPersonalNotesAction: (...args: any[]) => mockGetPersonalNotesAction(...args),
}))

vi.mock('@/lib/actions/security-audit', () => ({
  getEmployeeAuditLogs: (...args: any[]) => mockGetEmployeeAuditLogs(...args),
}))

import { createErpTools } from '@/lib/ai/tools'

const employeeUser: AuthUser = {
  id: 'emp-user-123',
  email: 'emp@triples.test',
  role: 'Employee',
  employee_id: 'TSP001',
  employee_name: 'Asha Rao',
  is_hod: false,
  department: 'Development',
}

const contentHodUser: AuthUser = {
  id: 'hod-user-456',
  email: 'hod@triples.test',
  role: 'Employee',
  employee_id: 'TSP002',
  employee_name: 'Riya Sharma',
  is_hod: true,
  department: 'Content',
}

const hrUser: AuthUser = {
  id: 'hr-user-789',
  email: 'hr@triples.test',
  role: 'HR',
  employee_id: 'TSP003',
  employee_name: 'Neha Patel',
  is_hod: false,
  department: 'Management',
}

const adminUser: AuthUser = {
  id: 'admin-user-001',
  email: 'admin@triples.test',
  role: 'Admin',
  employee_id: 'ADMIN01',
  employee_name: 'Vikram Mehta',
  is_hod: false,
  department: 'Management',
}

const SELF_SERVICE_TOOL_NAMES = [
  'get_my_tasks',
  'get_my_projects',
  'query_projects_and_services',
  'get_my_notes_and_shared_notes',
  'get_my_attendance_summary',
  'get_my_compoff_and_leaves',
  'get_my_payroll_summary',
  'get_my_eod_status',
  'get_my_quick_tasks_and_upscaling',
  'get_announcements_and_holidays',
  'get_my_upcoming_meetings',
  'get_upcoming_deadlines',
  'get_support_tickets_summary',
  'get_today_birthdays',
  'create_personal_reminder_or_quick_task',
]

describe('createErpTools', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('registers ONLY the 8 self-service tools for an Employee', () => {
    const tools = createErpTools(employeeUser)
    const keys = Object.keys(tools).sort()

    expect(keys).toEqual([...SELF_SERVICE_TOOL_NAMES].sort())
    expect(tools.get_hr_operations_overview).toBeUndefined()
    expect(tools.get_org_payroll_summary).toBeUndefined()
    expect(tools.get_time_tracking_today_overview).toBeUndefined()
    expect(tools.get_accounting_summary).toBeUndefined()
    expect(tools.get_team_projects_and_tasks_overview).toBeUndefined()
  })

  it('registers self-service + team project tools for an HOD Employee, without HR/Admin/Accounting tools', () => {
    const tools = createErpTools(contentHodUser)

    for (const name of SELF_SERVICE_TOOL_NAMES) {
      expect(tools[name]).toBeDefined()
    }
    expect(tools.get_team_projects_and_tasks_overview).toBeDefined()
    expect(tools.get_hr_operations_overview).toBeUndefined()
    expect(tools.get_accounting_summary).toBeUndefined()
  })

  it('registers self-service + HR tools for HR, but excludes Accounting and Time Tracking', () => {
    const tools = createErpTools(hrUser)

    for (const name of SELF_SERVICE_TOOL_NAMES) {
      expect(tools[name]).toBeDefined()
    }
    expect(tools.get_hr_operations_overview).toBeDefined()
    expect(tools.get_employee_directory_lookup).toBeDefined()
    expect(tools.get_org_upscaling_audit_summary).toBeDefined()
    expect(tools.get_org_payroll_summary).toBeDefined()

    expect(tools.get_accounting_summary).toBeUndefined()
    expect(tools.get_time_tracking_today_overview).toBeUndefined()
  })

  it('registers full toolset including Accounting and Time Tracking for Admin', () => {
    const tools = createErpTools(adminUser)

    for (const name of SELF_SERVICE_TOOL_NAMES) {
      expect(tools[name]).toBeDefined()
    }
    expect(tools.get_hr_operations_overview).toBeDefined()
    expect(tools.get_employee_directory_lookup).toBeDefined()
    expect(tools.get_org_upscaling_audit_summary).toBeDefined()
    expect(tools.get_org_payroll_summary).toBeDefined()
    expect(tools.get_team_projects_and_tasks_overview).toBeDefined()
    expect(tools.get_time_tracking_today_overview).toBeDefined()
    expect(tools.get_accounting_summary).toBeDefined()
  })

  it('binds get_my_attendance_summary strictly to the signed-in user.id', async () => {
    mockGetEmployeeAttendance.mockResolvedValue([
      { date: '2026-12-01', status: 'Present', workedHours: 8, extraHours: 0, compOffMinutes: 0 },
      { date: '2026-12-02', status: 'WFH', workedHours: 8.5, extraHours: 0.5, compOffMinutes: 30 },
    ])

    const tools = createErpTools(employeeUser)
    const result = await tools.get_my_attendance_summary.execute!(
      { year: 2026, month: 12 },
      { toolCallId: 'tc-1', messages: [] }
    )

    expect(mockGetEmployeeAttendance).toHaveBeenCalledTimes(1)
    expect(mockGetEmployeeAttendance).toHaveBeenCalledWith('emp-user-123', 12, 2026)
    expect(result).toMatchObject({
      year: 2026,
      month: 12,
      present: 1,
      wfh: 1,
      totalWorkedHours: 16.5,
      totalExtraHours: 0.5,
    })
  })

  it('returns compact payroll summary and handles failed action results gracefully', async () => {
    mockGetMyMonthlyPayrollAction.mockResolvedValueOnce({
      success: true,
      isFinalized: true,
      data: {
        salary: 600000,
        grossPay: 50000,
        totalDeductions: 2000,
        netPayable: 48000,
        standardHours: 208,
        actualWorkedHours: 210,
        compOffMinutesEarned: 120,
        daysFullDay: 26,
        daysHalfDay: 0,
        daysAbsent: 0,
        dailyStandardHours: 8,
      },
      employee: {
        employment_type: 'Full Time',
      },
    })

    const tools = createErpTools(employeeUser)
    const okResult = await tools.get_my_payroll_summary.execute!(
      { year: 2026, month: 12 },
      { toolCallId: 'tc-2', messages: [] }
    )

    expect(mockGetMyMonthlyPayrollAction).toHaveBeenCalledWith(2026, 12)
    expect(okResult).toMatchObject({
      isFinalized: true,
      netPayable: 48000,
      employmentType: 'Full Time',
      dailyStandardHours: 8,
    })

    mockGetMyMonthlyPayrollAction.mockResolvedValueOnce({
      success: false,
      error: 'Payroll not found',
    })

    const errResult = await tools.get_my_payroll_summary.execute!(
      { year: 2026, month: 11 },
      { toolCallId: 'tc-3', messages: [] }
    )
    expect(errResult).toEqual({ error: 'Payroll not found' })
  })

  it('catches unexpected errors in tool execution and returns { error } instead of throwing', async () => {
    mockGetMyTasks.mockRejectedValueOnce(new Error('Supabase timeout'))

    const tools = createErpTools(employeeUser)
    const result = await tools.get_my_tasks.execute!(
      {},
      { toolCallId: 'tc-4', messages: [] }
    )

    expect(result).toEqual({ error: 'Supabase timeout' })
  })

  it('enriches Admin/HR tools with real employee details without exposing screenshots', async () => {
    mockGetTimeTrackingDashboardData.mockResolvedValueOnce({
      success: true,
      date: '2026-12-10',
      overview: { totalEmployees: 2, currentlyWorking: 1 },
      employees: [
        {
          id: 'prof-2',
          employee_id: 'TSP009',
          name: 'Omkar Sawant',
          department: 'Content',
          designation: 'Editor',
          status: 'Working',
          clockInTime: '09:30 AM',
          clockOutTime: '-',
          workedHours: '4h 15m',
          activeHours: '3h 50m',
          workedMinutes: 255,
          activeMinutes: 230,
          applications: [{ name: 'Premiere Pro' }],
          screenshots: [{ id: 'ss-1', url: 'https://secret-screenshot' }],
        },
      ],
    })

    mockGetPendingEODs.mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'eod-1',
          report_date: '2026-12-10',
          employee_id: 'prof-1',
          office_hours: 8,
          status: 'Pending',
          profiles: { first_name: 'Asha', last_name: 'Rao', employee_id: 'TSP001', department: 'Development' },
        },
      ],
    })
    mockGetAllEODs.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'eod-1', employee_id: 'prof-1', profiles: { employee_id: 'TSP001' } }],
    })
    mockGetCompOffOverview.mockResolvedValueOnce({ summary: { totalEmployeesWithBalance: 1 } })

    mockGetMonthlyPayrollAction.mockResolvedValueOnce({
      success: true,
      isFinalized: false,
      data: [
        {
          name: 'Asha Rao',
          employeeIdNumber: 'TSP001',
          department: 'Development',
          employmentType: 'Full Time',
          salary: 600000,
          grossPay: 50000,
          totalDeductions: 1000,
          netPayable: 49000,
          daysAbsent: 0,
          daysHalfDay: 0,
        },
        {
          name: 'Omkar Sawant',
          employeeIdNumber: 'TSP009',
          department: 'Content',
          employmentType: 'Full Time',
          salary: 480000,
          grossPay: 40000,
          totalDeductions: 500,
          netPayable: 39500,
          daysAbsent: 1,
          daysHalfDay: 0,
        },
      ],
    })

    mockGetOrganizationUpscalingAuditAction.mockResolvedValueOnce({
      success: true,
      data: {
        summary: { totalPlansSubmitted: 1, missingThisMonthCount: 1 },
        missingEmployees: [
          { employee_name: 'Omkar Sawant', employee_code: 'TSP009', department: 'Content', designation: 'Editor' },
        ],
        items: [
          {
            employee_name: 'Asha Rao',
            employee_code: 'TSP001',
            department: 'Development',
            title: 'Next.js 16 Patterns',
            category: 'Frontend',
            status: 'In Progress',
            progress_percent: 60,
            admin_audit_status: 'Pending',
          },
        ],
      },
    })

    const adminTools = createErpTools(adminUser)

    const ttRes: any = await adminTools.get_time_tracking_today_overview.execute!(
      { date: '2026-12-10' },
      { toolCallId: 'tc-tt', messages: [] }
    )
    expect(ttRes.employees[0]).toMatchObject({
      name: 'Omkar Sawant',
      status: 'Working',
      currentApp: 'Premiere Pro',
      efficiency: 90,
    })
    expect(ttRes.employees[0].screenshots).toBeUndefined()

    const hrRes: any = await adminTools.get_hr_operations_overview.execute!(
      {},
      { toolCallId: 'tc-hr', messages: [] }
    )
    expect(hrRes.pendingEodsSample[0].name).toBe('Asha Rao')
    expect(hrRes.pendingLeavesSample[0].name).toBe('Asha Rao')
    expect(hrRes.unsubmittedTodayEodEmployees).toEqual([
      { name: 'Omkar Sawant', employee_id_number: 'TSP009', department: 'Content' },
    ])

    const payRes: any = await adminTools.get_org_payroll_summary.execute!(
      { year: 2026, month: 12, employeeSearch: 'Omkar' },
      { toolCallId: 'tc-pay', messages: [] }
    )
    expect(payRes.employees).toHaveLength(1)
    expect(payRes.employees[0]).toMatchObject({
      name: 'Omkar Sawant',
      monthlyBaseSalary: 480000,
      annualCtcEstimate: 5760000,
      grossPay: 40000,
      netPayable: 39500,
      dailyStandardHours: 8,
      hasMissingSalary: false,
      daysAbsent: 1,
    })

    const upRes: any = await adminTools.get_org_upscaling_audit_summary.execute!(
      { year: 2026, month: 12 },
      { toolCallId: 'tc-up', messages: [] }
    )
    expect(upRes.missingPlanEmployees).toEqual([
      { name: 'Omkar Sawant', employeeCode: 'TSP009', department: 'Content', designation: 'Editor' },
    ])
    expect(upRes.employeeTopicsSample[0]).toMatchObject({
      employeeName: 'Asha Rao',
      title: 'Next.js 16 Patterns',
      auditStatus: 'Pending',
    })
  })

  it('supports parameterized date/employee queries for HR/Admin while excluding them from Employee', async () => {
    const empTools = createErpTools(employeeUser)
    expect(empTools.query_leave_and_wfh_requests).toBeUndefined()
    expect(empTools.query_eod_reports_by_date_or_employee).toBeUndefined()
    expect(empTools.get_employee_attendance_by_person).toBeUndefined()
    expect(empTools.get_employee_compoff_details_by_person).toBeUndefined()

    const hrTools = createErpTools(hrUser)
    const leavesRes: any = await hrTools.query_leave_and_wfh_requests.execute!(
      { date: '2026-12-04' },
      { toolCallId: 'tc-ql', messages: [] }
    )

    expect(leavesRes.totalMatched).toBe(2)
    expect(leavesRes.requests.map((r: any) => r.status).sort()).toEqual(['Approved', 'Rejected'])
    expect(leavesRes.requests.map((r: any) => r.employeeName).sort()).toEqual([
      'Asha Rao',
      'Omkar Sawant',
    ])

    mockGetAllEODs.mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'eod-dec4',
          employee_id: 'prof-2',
          report_date: '2026-12-04',
          office_hours: 8.5,
          status: 'Approved',
          location: 'Office',
          tasks_accomplished: 'Edited launch video',
          profiles: { first_name: 'Omkar', last_name: 'Sawant', employee_id: 'TSP009', department: 'Content' },
        },
      ],
    })
    const eodsRes: any = await hrTools.query_eod_reports_by_date_or_employee.execute!(
      { date: '2026-12-04' },
      { toolCallId: 'tc-qe', messages: [] }
    )
    expect(eodsRes.totalMatched).toBe(1)
    expect(eodsRes.reports[0]).toMatchObject({
      employeeName: 'Omkar Sawant',
      report_date: '2026-12-04',
      status: 'Approved',
    })

    mockGetEmployeeAttendance.mockResolvedValueOnce([
      { date: '2026-12-04', status: 'Present', workedHours: 8.5, extraHours: 0.5, compOffMinutes: 30 },
    ])
    const attRes: any = await hrTools.get_employee_attendance_by_person.execute!(
      { employeeSearch: 'Omkar', year: 2026, month: 12 },
      { toolCallId: 'tc-att', messages: [] }
    )
    expect(attRes.employee.name).toBe('Omkar Sawant')
    expect(attRes.summary.present).toBe(1)

    const coRes: any = await hrTools.get_employee_compoff_details_by_person.execute!(
      { employeeSearch: 'Omkar' },
      { toolCallId: 'tc-co', messages: [] }
    )
    expect(coRes.employee.name).toBe('Omkar Sawant')
    expect(coRes.earnedHours).toBe(12)
    expect(coRes.usedHours).toBe(4)
    expect(coRes.availableHours).toBe(8)
    expect(coRes.availableDays).toBe(1)
  })

  it('registers get_retainer_contracts strictly for Admin and returns paid/pending month counts', async () => {
    expect(createErpTools(employeeUser).get_retainer_contracts).toBeUndefined()
    expect(createErpTools(hrUser).get_retainer_contracts).toBeUndefined()

    mockGetRetainerContracts.mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'ret-1',
          contract_name: 'Malee House Monthly Retainer',
          client_name: 'Malee House',
          service: 'Social Media & Content',
          monthly_price: 50000,
          start_date: '2026-08-01',
          status: 'Active',
          price_versions: [{ monthly_price: 50000, effective_date: '2026-08-01', is_current: true }],
          billing_history: [
            { month_label: 'August 2026', month_code: '2026-08', amount: 50000, status: 'Paid', paid_date: '2026-08-05' },
            { month_label: 'September 2026', month_code: '2026-09', amount: 50000, status: 'Paid', paid_date: '2026-09-05' },
            { month_label: 'October 2026', month_code: '2026-10', amount: 50000, status: 'Pending' },
          ],
        },
        {
          id: 'ret-2',
          contract_name: 'Paused Client Retainer',
          client_name: 'Other Client',
          service: 'SEO',
          monthly_price: 20000,
          start_date: '2026-07-01',
          status: 'Paused',
          billing_history: [],
        },
      ],
    })

    const adminTools = createErpTools(adminUser)
    const res: any = await adminTools.get_retainer_contracts.execute!(
      { clientSearch: 'maleehouse' },
      { toolCallId: 'tc-ret', messages: [] }
    )
    expect(res.totalAllContractsCount).toBe(2)
    expect(res.totalActiveContractsCount).toBe(1)
    expect(res.totalMatched).toBe(1)
    expect(res.contracts[0]).toMatchObject({
      clientName: 'Malee House',
      monthlyPrice: 50000,
      paidMonthsCount: 2,
      pendingMonthsCount: 1,
      totalPaidAmount: 100000,
      totalPendingAmount: 50000,
    })
  })

  it('scopes get_sales_crm_summary and get_accounting_quotations_and_invoices strictly to Admin', async () => {
    expect(createErpTools(employeeUser).get_sales_crm_summary).toBeUndefined()
    expect(createErpTools(hrUser).get_sales_crm_summary).toBeUndefined()
    expect(createErpTools(employeeUser).get_accounting_quotations_and_invoices).toBeUndefined()
    expect(createErpTools(hrUser).get_accounting_quotations_and_invoices).toBeUndefined()

    mockGetSalesLeadsAction.mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'lead-1',
          lead_name: 'Acme Corp',
          status: 'PROPOSAL',
          currency: 'USD',
          deal_value: 5000,
          next_followup_date: '2020-01-01',
          is_stale: true,
        },
      ],
    })
    mockGetSalesReportDataAction.mockResolvedValueOnce({
      success: true,
      data: { report: { winRate: 40, currencyTotals: { USD: 5000 } }, leads: [], quotes: [] },
    })

    const adminTools = createErpTools(adminUser)
    const salesRes: any = await adminTools.get_sales_crm_summary.execute!(
      { focus: 'pipeline' },
      { toolCallId: 'tc-sales', messages: [] }
    )
    expect(salesRes.totalLeadsCount).toBe(1)
    expect(salesRes.overdueFollowupsCount).toBe(1)
    expect(salesRes.staleLeadsCount).toBe(1)
    expect(salesRes.currencyTotals).toEqual({ USD: 5000 })
  })

  it('scopes get_support_tickets_summary by Admin/Dev HOD vs regular Employee and omits birth year in get_today_birthdays', async () => {
    mockGetErpTicketsAction.mockResolvedValue({
      success: true,
      data: {
        stats: { total: 2 },
        tickets: [
          {
            id: 't1',
            ticket_code: 'ERP-0001',
            type: 'FEATURE_REQUEST',
            title: 'Dark mode export',
            module_area: 'Reports',
            priority: 'High',
            status: 'OPEN',
            approval_status: 'PENDING_ADMIN_APPROVAL',
            submitted_by: 'emp-user-123',
            assigned_to: null,
          },
          {
            id: 't2',
            ticket_code: 'ERP-0002',
            type: 'BUG_REPORT',
            title: 'Other user private ticket',
            module_area: 'Payroll',
            priority: 'Medium',
            status: 'OPEN',
            approval_status: 'APPROVED',
            submitted_by: 'someone-else',
            assigned_to: 'dev-1',
          },
        ],
      },
    })

    const empTickets: any = await createErpTools(employeeUser).get_support_tickets_summary.execute!(
      {},
      { toolCallId: 'tc-tk1', messages: [] }
    )
    expect(empTickets.canViewAll).toBe(false)
    expect(empTickets.totalReturned).toBe(1)
    expect(empTickets.tickets[0].ticketCode).toBe('ERP-0001')

    const devHodUser: AuthUser = { ...contentHodUser, department: 'Development' }
    const devHodTickets: any = await createErpTools(devHodUser).get_support_tickets_summary.execute!(
      {},
      { toolCallId: 'tc-tk2', messages: [] }
    )
    expect(devHodTickets.canViewAll).toBe(true)
    expect(devHodTickets.totalReturned).toBe(2)

    const bdayRes: any = await createErpTools(employeeUser).get_today_birthdays.execute!(
      {},
      { toolCallId: 'tc-bday', messages: [] }
    )
    const serialized = JSON.stringify(bdayRes)
    expect(serialized).not.toContain('1997')
    expect(serialized).not.toContain('dob')
    expect(serialized).not.toContain('age')
  })

  it('matches typo-tolerant service names in query_projects_and_services', async () => {
    mockGetProjects.mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'proj-calc-1',
          name: 'Maleehouse Calculator Portal',
          status: 'Active',
          department: 'Development',
          service_type: 'Calculation Software',
          services: ['Calculation Software', 'Web Development'],
          client_name: 'Maleehouse',
          project_manager_name: 'Asha Rao',
          progress: 75,
          is_frozen: false,
        },
        {
          id: 'proj-brand-2',
          name: 'Acme Brand Refresh',
          status: 'Active',
          department: 'Content',
          service_type: 'Branding',
          services: ['Branding'],
          client_name: 'Acme',
          project_manager_name: 'Riya Sharma',
          progress: 40,
          is_frozen: false,
        },
      ],
    })

    const adminTools = createErpTools(adminUser)
    const res: any = await adminTools.query_projects_and_services.execute!(
      { serviceSearch: 'calcuation software' },
      { toolCallId: 'tc-fuzzy-svc', messages: [] }
    )
    expect(res.totalMatched).toBe(1)
    expect(res.projects[0].name).toBe('Maleehouse Calculator Portal')
    expect(res.projects[0].href).toBe('/projects/proj-calc-1')
  })

  it('returns accounting campaigns, treasury, bank accounts, services, and receipts/terms for Admin only', async () => {
    mockGetCampaignsListAction.mockResolvedValueOnce({
      success: true,
      data: {
        summary: { totalBudget: 100000, totalSpent: 45000 },
        campaigns: [
          {
            id: 'cmp-1',
            name: 'Q4 Shoot Campaign',
            client_name: 'Maleehouse',
            total_budget: 100000,
            total_spent: 45000,
            status: 'Active',
          },
        ],
      },
    })
    mockGetPettyCashDataAction.mockResolvedValueOnce({
      success: true,
      data: { boxes: [{ id: 'box-1', name: 'Mumbai Office Cash', current_balance: 12500 }], entries: [] },
    })
    mockGetLoansDataAction.mockResolvedValueOnce({
      success: true,
      data: { loans: [{ id: 'ln-1', party_name: 'HDFC', direction: 'BORROWED', principal: 500000, remaining_balance: 300000, status: 'Active' }] },
    })
    mockGetInvestmentsDataAction.mockResolvedValueOnce({
      success: true,
      data: { investments: [{ id: 'inv-1', name: 'Liquid Fund', invested_amount: 200000, current_value: 215000 }] },
    })
    mockGetBankAccounts.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'ba-1', account_name: 'HDFC Current', account_number: '123456789012', current_balance: 850000, is_active: true }],
    })
    mockGetIncomeRecords.mockResolvedValueOnce({ success: true, data: [{ id: 'inc-1', amount: 50000, date: '2026-12-10', description: 'Retainer' }] })
    mockGetExpenseRecords.mockResolvedValueOnce({ success: true, data: [{ id: 'exp-1', amount: 12000, date: '2026-12-11', description: 'AWS' }] })
    mockGetVendors.mockResolvedValueOnce({ success: true, data: [{ id: 'v-1', name: 'Amazon Web Services' }] })
    mockGetLedgerlyServicesAction.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'svc-1', name: 'Development', department: 'Development', is_active: true, sub_services: [{ name: 'Calculation Software' }] }],
    })
    mockGetQuotations.mockResolvedValueOnce({ success: true, data: [] })
    mockGetInvoices.mockResolvedValueOnce({ success: true, data: [] })
    mockGetReceivables.mockResolvedValueOnce({ success: true, data: [] })
    mockGetPaymentReceipts.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'rc-1', receipt_number: 'REC-12-2026-1', client_name: 'Maleehouse', amount_received: 50000 }],
    })
    mockGetTermsTemplatesAction.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'tm-1', title: 'Standard Payment Terms' }],
    })

    const adminTools = createErpTools(adminUser)
    const empTools = createErpTools(employeeUser)

    expect(empTools.get_accounting_campaigns_summary).toBeUndefined()
    expect(empTools.get_accounting_treasury_summary).toBeUndefined()
    expect(empTools.get_accounting_bank_accounts_and_transactions).toBeUndefined()
    expect(empTools.get_accounting_services_and_subservices).toBeUndefined()

    const campaigns: any = await adminTools.get_accounting_campaigns_summary.execute!({}, { toolCallId: 'tc-cmp', messages: [] })
    expect(campaigns.totalMatched).toBe(1)

    const treasury: any = await adminTools.get_accounting_treasury_summary.execute!({}, { toolCallId: 'tc-trs', messages: [] })
    expect(treasury.pettyCash.boxes).toHaveLength(1)
    expect(treasury.loans.loans).toHaveLength(1)
    expect(treasury.investments.investments).toHaveLength(1)

    const bankTx: any = await adminTools.get_accounting_bank_accounts_and_transactions.execute!({}, { toolCallId: 'tc-bnk', messages: [] })
    expect(bankTx.bankAccounts[0].maskedAccountNumber).toBe('****9012')

    const services: any = await adminTools.get_accounting_services_and_subservices.execute!({}, { toolCallId: 'tc-svcs', messages: [] })
    expect(services.totalServices).toBe(1)

    const docs: any = await adminTools.get_accounting_quotations_and_invoices.execute!({ focus: 'all' }, { toolCallId: 'tc-docs', messages: [] })
    expect(docs.receiptsCount).toBe(1)
    expect(docs.termsTemplatesCount).toBe(1)
  })

  it('returns notes, clients, content, security audit, and Office Wi-Fi late entry details with strict RBAC', async () => {
    mockGetPersonalNotesAction.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'n-1', user_id: 'emp-user-123', title: 'Sprint Plan', content: '<p>Check <b>API</b></p>', is_owner: true, shared_with: [] }],
    })
    mockGetClients.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'cl-1', name: 'Maleehouse', client_id_display: 'CL-001', status: 'Active', city: 'Mumbai' }],
    })
    mockGetContentItems.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'cnt-1', title: 'Reel #12', status: 'Scheduled', publish_date: '2026-12-20' }],
    })
    mockGetEmployeeAuditLogs.mockResolvedValueOnce({
      summary: { totalAttempts: 14, successfulLogins: 14, failedLogins: 0, activeSessions: 1 },
      records: [{ id: 'log-1', event_type: 'login_success', created_at: '2026-12-16T05:00:00Z' }],
      totalCount: 1,
      page: 1,
      pageSize: 25,
      totalPages: 1,
    })
    mockGetEODHistory.mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'eod-1',
          report_date: '2026-12-16',
          office_hours: 8.5,
          status: 'Submitted',
          clock_in_time: '10:25 AM',
          is_office_wifi: true,
          is_late_entry: true,
          late_by_minutes: 10,
        },
      ],
    })
    mockGetEODStreak.mockResolvedValueOnce({ success: true, streak: 4 })
    mockGetTimeTrackingDashboardData.mockResolvedValueOnce({
      success: true,
      overview: { totalEmployees: 10, clockedInCount: 8, totalWorkedHours: 60 },
      employees: [
        {
          id: 'emp-1',
          name: 'Asha Rao',
          status: 'Working',
          isOfficeWifi: true,
          isLateEntry: true,
          lateByMinutes: 12,
        },
      ],
    })

    const empTools = createErpTools(employeeUser)
    expect(empTools.get_security_audit_summary).toBeUndefined()
    expect(empTools.get_clients_directory_summary).toBeUndefined()

    const notes: any = await empTools.get_my_notes_and_shared_notes.execute!({}, { toolCallId: 'tc-notes', messages: [] })
    expect(notes.notes[0].preview).toBe('Check API')

    const eod: any = await empTools.get_my_eod_status.execute!({}, { toolCallId: 'tc-eod', messages: [] })
    expect(eod.isDesktopOnlySubmission).toBe(true)
    expect(eod.recentLogs[0].is_late_entry).toBe(true)
    expect(eod.recentLogs[0].late_by_minutes).toBe(10)

    const adminTools = createErpTools(adminUser)
    const clients: any = await adminTools.get_clients_directory_summary.execute!({}, { toolCallId: 'tc-cli', messages: [] })
    expect(clients.totalMatched).toBe(1)

    const content: any = await adminTools.get_content_management_summary.execute!({}, { toolCallId: 'tc-cnt', messages: [] })
    expect(content.totalMatched).toBe(1)

    const audit: any = await adminTools.get_security_audit_summary.execute!({ employeeSearch: 'Asha' }, { toolCallId: 'tc-aud', messages: [] })
    expect(audit.summary.totalAttempts).toBe(14)

    const tt: any = await adminTools.get_time_tracking_today_overview.execute!({}, { toolCallId: 'tc-tt', messages: [] })
    expect(tt.employees[0].isOfficeWifi).toBe(true)
    expect(tt.employees[0].isLateEntry).toBe(true)
  })
})
