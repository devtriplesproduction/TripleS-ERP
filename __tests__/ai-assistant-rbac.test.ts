import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import type { AuthUser } from '@/lib/auth'

const mockGetCurrentUser = vi.fn()

// In-memory Supabase mock for erp_chat_sessions & erp_chat_messages
let mockMissingTables = false
const mockSessionsTable: Array<{
  id: string
  user_id: string
  title: string
  created_at: string
  updated_at: string
}> = []
const mockMessagesTable: Array<{
  id: string
  session_id: string
  user_id: string
  role: 'user' | 'assistant'
  content: string
  tool_names: string[] | null
  created_at: string
}> = []

function createMockSupabase() {
  return {
    from: (table: string) => {
      if (mockMissingTables) {
        const missingErr = { code: 'PGRST205', message: `Could not find the table '${table}'` }
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: missingErr }),
                order: async () => ({ data: null, error: missingErr }),
              }),
              order: () => ({
                limit: async () => ({ data: null, error: missingErr }),
              }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({ data: null, error: missingErr }),
            }),
            then: (resolve: any) => resolve({ error: missingErr }),
          }),
          delete: () => ({
            eq: () => ({
              eq: async () => ({ error: missingErr }),
            }),
          }),
        }
      }

      if (table === 'erp_chat_sessions') {
        return {
          select: () => ({
            eq: (col1: string, val1: string) => ({
              eq: (col2: string, val2: string) => ({
                maybeSingle: async () => {
                  const found = mockSessionsTable.find(
                    (s: any) => s[col1] === val1 && s[col2] === val2
                  )
                  return { data: found || null, error: null }
                },
              }),
              order: () => ({
                limit: async (lim: number) => ({
                  data: mockSessionsTable
                    .filter((s: any) => s[col1] === val1)
                    .slice(0, lim),
                  error: null,
                }),
              }),
            }),
          }),
          insert: (payload: any) => ({
            select: () => ({
              single: async () => {
                const row = {
                  id: payload.id || '00000000-0000-4000-8000-000000000099',
                  user_id: payload.user_id,
                  title: payload.title || 'New Chat',
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                }
                mockSessionsTable.push(row)
                return { data: row, error: null }
              },
            }),
          }),
          update: (payload: any) => ({
            eq: (_c1: string, idVal: string) => ({
              eq: async (_c2: string, uidVal: string) => {
                const target = mockSessionsTable.find(
                  (s) => s.id === idVal && s.user_id === uidVal
                )
                if (target && payload.updated_at) target.updated_at = payload.updated_at
                return { error: null }
              },
            }),
          }),
          delete: () => ({
            eq: (_c1: string, idVal: string) => ({
              eq: async (_c2: string, uidVal: string) => {
                const idx = mockSessionsTable.findIndex(
                  (s) => s.id === idVal && s.user_id === uidVal
                )
                if (idx >= 0) mockSessionsTable.splice(idx, 1)
                return { error: null }
              },
            }),
          }),
        }
      }

      if (table === 'erp_chat_messages') {
        return {
          select: () => ({
            eq: (_c1: string, sidVal: string) => ({
              eq: (_c2: string, uidVal: string) => ({
                order: async () => ({
                  data: mockMessagesTable.filter(
                    (m) => m.session_id === sidVal && m.user_id === uidVal
                  ),
                  error: null,
                }),
              }),
            }),
          }),
          insert: async (rows: any[]) => {
            for (const r of rows) {
              mockMessagesTable.push({
                id: `msg-${mockMessagesTable.length + 1}`,
                session_id: r.session_id,
                user_id: r.user_id,
                role: r.role,
                content: r.content,
                tool_names: r.tool_names || null,
                created_at: new Date().toISOString(),
              })
            }
            return { error: null }
          },
        }
      }

      return {}
    },
  }
}

vi.mock('@/lib/auth', () => ({
  getCurrentUser: (...args: any[]) => mockGetCurrentUser(...args),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => createMockSupabase()),
  createAdminClient: vi.fn(async () => createMockSupabase()),
}))

// Mock ERP actions referenced by tools.ts so we can verify read-only scoping
vi.mock('@/lib/actions/tasks', () => ({ getMyTasks: vi.fn(), getTasks: vi.fn() }))
vi.mock('@/lib/actions/projects', () => ({ getMyProjects: vi.fn(), getProjects: vi.fn() }))
vi.mock('@/lib/actions/attendance', () => ({ getEmployeeAttendance: vi.fn() }))
vi.mock('@/lib/actions/compoff', () => ({
  getCompOffBalance: vi.fn(),
  getCompOffOverview: vi.fn(),
  getCompOffSettlementSummaryAction: vi.fn(),
}))
vi.mock('@/actions/leave.actions', () => ({ resolveEmployeeOnboardingId: vi.fn() }))
vi.mock('@/lib/actions/payroll', () => ({ getMyMonthlyPayrollAction: vi.fn(), getMonthlyPayrollAction: vi.fn() }))
vi.mock('@/lib/actions/eod', () => ({ getEODHistory: vi.fn(), getEODStreak: vi.fn(), getPendingEODs: vi.fn(), getAllEODs: vi.fn() }))
vi.mock('@/lib/actions/quick-tasks', () => ({ getQuickTasksAction: vi.fn(), createQuickTasksAction: vi.fn() }))
vi.mock('@/lib/actions/reminders', () => ({ createReminderAction: vi.fn() }))
vi.mock('@/lib/actions/meetings', () => ({ getNavbarUpcomingMeetingsAction: vi.fn(), getMeetingsAction: vi.fn() }))
vi.mock('@/lib/actions/support-tickets', () => ({ getErpTicketsAction: vi.fn() }))
vi.mock('@/lib/actions/sales', () => ({ getSalesLeadsAction: vi.fn(), getSalesReportDataAction: vi.fn() }))
vi.mock('@/lib/actions/upscaling', () => ({ getMyUpscalingItemsAction: vi.fn(), getOrganizationUpscalingAuditAction: vi.fn() }))
vi.mock('@/lib/actions/announcements', () => ({ getDashboardAnnouncements: vi.fn() }))
vi.mock('@/actions/holiday.actions', () => ({ getHolidaysAction: vi.fn() }))
vi.mock('@/lib/actions/time-tracking', () => ({ getTimeTrackingDashboardData: vi.fn() }))
vi.mock('@/lib/actions/ledgerly-accounting', () => ({
  getLedgerlyDashboardPayloadAction: vi.fn(),
  getLedgerlyServicesAction: vi.fn(),
}))
vi.mock('@/lib/actions/accounting', () => ({
  getAccountingDashboardData: vi.fn(),
  getRetainerContracts: vi.fn(),
  getReceivables: vi.fn(),
  getBankAccounts: vi.fn(),
  getIncomeRecords: vi.fn(),
  getExpenseRecords: vi.fn(),
  getVendors: vi.fn(),
}))
vi.mock('@/lib/actions/accounting-documents', () => ({
  getQuotations: vi.fn(),
  getInvoices: vi.fn(),
  getPaymentReceipts: vi.fn(),
}))
vi.mock('@/lib/actions/accounting-campaigns', () => ({ getCampaignsListAction: vi.fn() }))
vi.mock('@/lib/actions/accounting-petty-cash', () => ({ getPettyCashDataAction: vi.fn() }))
vi.mock('@/lib/actions/accounting-loans', () => ({ getLoansDataAction: vi.fn() }))
vi.mock('@/lib/actions/accounting-investments', () => ({ getInvestmentsDataAction: vi.fn() }))
vi.mock('@/lib/actions/accounting-terms', () => ({ getTermsTemplatesAction: vi.fn() }))
vi.mock('@/lib/actions/clients', () => ({ getClients: vi.fn() }))
vi.mock('@/lib/actions/content-management', () => ({ getContentItems: vi.fn() }))
vi.mock('@/lib/actions/notes', () => ({ getPersonalNotesAction: vi.fn() }))
vi.mock('@/lib/actions/security-audit', () => ({ getEmployeeAuditLogs: vi.fn() }))

import { createErpTools } from '@/lib/ai/tools'
import {
  saveChatTurn,
  getChatSessionMessages,
  listUserChatSessions,
  deleteChatSession,
} from '@/lib/ai/history'
import { GET as getSessionById, DELETE as deleteSessionById } from '@/app/api/chat/sessions/[id]/route'
import { GET as getSessionsList } from '@/app/api/chat/sessions/route'

const empUser: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'emp@triples.test',
  role: 'Employee',
  employee_id: 'TSP001',
  employee_name: 'Asha Rao',
  is_hod: false,
  department: 'Development',
}

const contentHodUser: AuthUser = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'hod@triples.test',
  role: 'Employee',
  employee_id: 'TSP002',
  employee_name: 'Riya Sharma',
  is_hod: true,
  department: 'Content',
}

const hrUser: AuthUser = {
  id: '33333333-3333-4333-8333-333333333333',
  email: 'hr@triples.test',
  role: 'HR',
  employee_id: 'TSP003',
  employee_name: 'Neha Patel',
  is_hod: false,
  department: 'Management',
}

const adminUser: AuthUser = {
  id: '44444444-4444-4444-8444-444444444444',
  email: 'admin@triples.test',
  role: 'Admin',
  employee_id: 'ADMIN01',
  employee_name: 'Vikram Mehta',
  is_hod: false,
  department: 'Management',
}

describe('AI Assistant End-to-End RBAC & Chat History Privacy', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMissingTables = false
    mockSessionsTable.length = 0
    mockMessagesTable.length = 0
  })

  it('prevents Employee and Content HOD from accessing HR, Payroll Org, Time Tracking, or Accounting tools', () => {
    const empTools = createErpTools(empUser)
    const hodTools = createErpTools(contentHodUser)

    for (const tools of [empTools, hodTools]) {
      expect(tools.get_hr_operations_overview).toBeUndefined()
      expect(tools.get_employee_directory_lookup).toBeUndefined()
      expect(tools.get_org_upscaling_audit_summary).toBeUndefined()
      expect(tools.get_org_payroll_summary).toBeUndefined()
      expect(tools.get_time_tracking_today_overview).toBeUndefined()
      expect(tools.get_accounting_summary).toBeUndefined()
      expect(tools.get_accounting_campaigns_summary).toBeUndefined()
      expect(tools.get_accounting_treasury_summary).toBeUndefined()
      expect(tools.get_accounting_bank_accounts_and_transactions).toBeUndefined()
      expect(tools.get_accounting_services_and_subservices).toBeUndefined()
      expect(tools.get_security_audit_summary).toBeUndefined()
      expect(tools.get_sales_crm_summary).toBeUndefined()
      expect(tools.get_accounting_quotations_and_invoices).toBeUndefined()
      expect(tools.query_leave_and_wfh_requests).toBeUndefined()
      expect(tools.query_eod_reports_by_date_or_employee).toBeUndefined()
      expect(tools.get_employee_attendance_by_person).toBeUndefined()
      expect(tools.get_employee_compoff_details_by_person).toBeUndefined()
    }
    expect(empTools.get_clients_directory_summary).toBeUndefined()
    expect(hodTools.get_clients_directory_summary).toBeDefined()
  })

  it('prevents HR from accessing Admin-only Accounting and Time Tracking tools', () => {
    const hrTools = createErpTools(hrUser)

    expect(hrTools.get_hr_operations_overview).toBeDefined()
    expect(hrTools.get_org_payroll_summary).toBeDefined()
    expect(hrTools.get_accounting_summary).toBeUndefined()
    expect(hrTools.get_accounting_campaigns_summary).toBeUndefined()
    expect(hrTools.get_accounting_treasury_summary).toBeUndefined()
    expect(hrTools.get_accounting_bank_accounts_and_transactions).toBeUndefined()
    expect(hrTools.get_accounting_services_and_subservices).toBeUndefined()
    expect(hrTools.get_security_audit_summary).toBeUndefined()
    expect(hrTools.get_time_tracking_today_overview).toBeUndefined()
    expect(hrTools.get_sales_crm_summary).toBeUndefined()
    expect(hrTools.get_accounting_quotations_and_invoices).toBeUndefined()
  })

  it('keeps Admin toolset strictly read-only (plus personal-only reminder/quick-task helper)', () => {
    const adminTools = createErpTools(adminUser)
    const toolNames = Object.keys(adminTools)

    expect(adminTools.get_accounting_summary).toBeDefined()
    expect(adminTools.get_accounting_campaigns_summary).toBeDefined()
    expect(adminTools.get_accounting_treasury_summary).toBeDefined()
    expect(adminTools.get_accounting_bank_accounts_and_transactions).toBeDefined()
    expect(adminTools.get_accounting_services_and_subservices).toBeDefined()
    expect(adminTools.get_security_audit_summary).toBeDefined()
    expect(adminTools.get_clients_directory_summary).toBeDefined()
    expect(adminTools.get_time_tracking_today_overview).toBeDefined()
    expect(adminTools.get_sales_crm_summary).toBeDefined()
    expect(adminTools.get_accounting_quotations_and_invoices).toBeDefined()
    for (const name of toolNames) {
      expect(
        name.startsWith('get_') ||
          name.startsWith('query_') ||
          name === 'create_personal_reminder_or_quick_task'
      ).toBe(true)
    }
  })

  it('enforces strict cross-user chat session isolation (even Admin cannot read another user session)', async () => {
    const sessionId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    await saveChatTurn(empUser.id, sessionId, 'What is my salary?', 'Your net payable is ₹48,000.', [
      'get_my_payroll_summary',
    ])

    // Owner can read
    const ownerMsgs = await getChatSessionMessages(empUser.id, sessionId)
    expect(ownerMsgs).toHaveLength(2)
    expect(ownerMsgs?.[0].content).toBe('What is my salary?')

    // Admin trying to read Employee's private session via API gets 404
    mockGetCurrentUser.mockResolvedValue(adminUser)
    const req = new NextRequest(`http://localhost:3000/api/chat/sessions/${sessionId}`)
    const res = await getSessionById(req, { params: Promise.resolve({ id: sessionId }) })
    expect(res.status).toBe(404)

    // Unauthenticated gets 401
    mockGetCurrentUser.mockResolvedValueOnce(null)
    const unauthList = await (getSessionsList as any)(
      new NextRequest('http://localhost:3000/api/chat/sessions')
    )
    expect(unauthList.status).toBe(401)

    // Owner can delete
    mockGetCurrentUser.mockResolvedValue(empUser)
    const delRes = await deleteSessionById(req, { params: Promise.resolve({ id: sessionId }) })
    expect(delRes.status).toBe(200)
    expect(await listUserChatSessions(empUser.id)).toHaveLength(0)
  })

  it('gracefully falls back without throwing when DB tables are not yet migrated (PGRST205)', async () => {
    mockMissingTables = true
    const sessionId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

    const saved = await saveChatTurn(empUser.id, sessionId, 'Hi', 'Hello!')
    expect(saved).toBe(false)

    const sessions = await listUserChatSessions(empUser.id)
    expect(sessions).toEqual([])

    const msgs = await getChatSessionMessages(empUser.id, sessionId)
    expect(msgs).toEqual([])

    const deleted = await deleteChatSession(empUser.id, sessionId)
    expect(deleted).toBe(false)
  })
})
