import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextRequest } from 'next/server'
import type { AuthUser } from '@/lib/auth'
import { hasRouteAccess } from '@/config/rbac'
import { EMPTY_ACCOUNTING_DATA } from '@/config/dashboard'

const mockForbidden = vi.fn(() => {
  const err: any = new Error('NEXT_HTTP_ERROR_FALLBACK;403')
  err.digest = 'NEXT_HTTP_ERROR_FALLBACK;403'
  throw err
})

const mockRedirect = vi.fn((url: string) => {
  const err: any = new Error(`NEXT_REDIRECT:${url}`)
  err.digest = `NEXT_REDIRECT;replace;${url};307;`
  throw err
})

let mockPathname = '/dashboard'
let mockHeaderPathname = '/accounting/dashboard'
let mockHeaderSearch = ''
let mockCurrentUser: AuthUser | null = null

vi.mock('next/navigation', () => ({
  forbidden: () => mockForbidden(),
  redirect: (url: string) => mockRedirect(url),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => mockPathname,
}))

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => ({
    get: (key: string) => {
      if (key === 'x-pathname') return mockHeaderPathname
      if (key === 'x-search') return mockHeaderSearch
      return null
    },
  })),
  cookies: vi.fn(async () => ({
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  })),
}))

vi.mock('next/dynamic', () => ({
  default: (loader: () => Promise<any>) => {
    const src = loader.toString()
    if (src.includes('ContentManagementView')) {
      return () => React.createElement('div', { 'data-testid': 'content-management-view' }, 'Content Operations View')
    }
    if (src.includes('AccountingDashboardView')) {
      return () => React.createElement('div', { 'data-testid': 'accounting-dashboard-view' }, 'Accounting Dashboard View')
    }
    return () => null
  },
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => mockCurrentUser),
  requireAuth: vi.fn(async () => {
    if (!mockCurrentUser) mockRedirect('/login')
    return mockCurrentUser!
  }),
  requireRole: vi.fn(async (pathname: string) => {
    if (!mockCurrentUser) mockRedirect('/login')
    if (
      !hasRouteAccess(
        mockCurrentUser!.role,
        pathname,
        mockCurrentUser!.is_hod,
        mockCurrentUser!.department
      )
    ) {
      mockRedirect('/unauthorized')
    }
    return mockCurrentUser!
  }),
}))

vi.mock('@/lib/actions/tasks', () => ({
  getMyTasks: vi.fn(async () => ({ success: true, data: { overdueTasks: [], todayTasks: [], upcomingTasks: [] } })),
  getTasks: vi.fn(async () => ({ success: true, data: [] })),
}))
vi.mock('@/lib/actions/projects', () => ({
  getProjects: vi.fn(async () => ({ success: true, data: [] })),
  getMyProjects: vi.fn(async () => ({ success: true, data: [] })),
  checkEmployeeProjectAccess: vi.fn(async () => true),
  checkEmployeeHasTasks: vi.fn(async () => true),
}))
vi.mock('@/lib/actions/clients', () => ({
  getClients: vi.fn(async () => ({ success: true, data: [] })),
}))
vi.mock('@/lib/actions/content-management', () => ({
  getContentItems: vi.fn(async () => ({ success: true, data: [] })),
  getContentTypes: vi.fn(async () => ({ success: true, data: [] })),
  getContentEmployees: vi.fn(async () => ({ success: true, data: [] })),
}))
vi.mock('@/lib/actions/announcements', () => ({
  getDashboardAnnouncements: vi.fn(async () => ({ announcements: [] })),
  getAnnouncements: vi.fn(async () => []),
}))
vi.mock('@/lib/actions/top-contributor', () => ({
  getTopContributorData: vi.fn(async () => ({ data: null })),
}))
vi.mock('@/lib/actions/team', () => ({
  getAssignableEmployees: vi.fn(async () => ({ success: true, data: [] })),
}))
vi.mock('@/lib/actions/eod', () => ({
  getAllEODs: vi.fn(async () => ({ success: true, data: [] })),
  getEODHistory: vi.fn(async () => ({ success: true, data: [] })),
  getEODStreak: vi.fn(async () => ({ success: true, streak: 0 })),
}))
vi.mock('@/lib/actions/onboarding', () => ({
  getEmployees: vi.fn(async () => []),
}))
vi.mock('@/actions/holiday.actions', () => ({
  getHolidaysAction: vi.fn(async () => ({ success: true, data: [] })),
}))
vi.mock('@/components/layout/header', () => ({
  Header: () => React.createElement('header', { 'data-testid': 'erp-header' }),
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: () => ({ select: () => Promise.resolve({ data: null, error: { message: 'fallback' } }) }),
  })),
  createAdminClient: vi.fn(async () => ({
    from: () => ({
      select: () => ({
        order: () => Promise.resolve({ data: null, error: { message: 'fallback' } }),
      }),
    }),
  })),
}))

vi.mock('@/components/content-management/ContentManagementView', () => ({
  ContentManagementView: () => React.createElement('div', { 'data-testid': 'content-management-view' }, 'Content Operations View'),
}))
vi.mock('@/components/accounting/AccountingDashboardView', () => ({
  AccountingDashboardView: () => React.createElement('div', { 'data-testid': 'accounting-dashboard-view' }, 'Accounting Dashboard View'),
}))
vi.mock('@/components/dashboard/AdminDashboardView', () => ({
  AdminDashboardView: () => React.createElement('div', { 'data-testid': 'admin-dashboard-view' }, 'Admin Dashboard View'),
}))
vi.mock('@/components/dashboard/HodDevelopmentDashboardView', () => ({
  HodDevelopmentDashboardView: () => React.createElement('div', { 'data-testid': 'dev-hod-dashboard-view' }, 'Developer HOD View'),
}))
vi.mock('@/components/dashboard/HRDashboardView', () => ({
  HRDashboardView: () => React.createElement('div', { 'data-testid': 'hr-dashboard-view' }, 'HR Dashboard View'),
}))
vi.mock('@/components/dashboard/EmployeeDashboardView', () => ({
  EmployeeDashboardView: () => React.createElement('div', { 'data-testid': 'employee-dashboard-view' }, 'Employee Dashboard View'),
}))

const adminUser: AuthUser = {
  id: 'user-admin',
  email: 'admin@triplesproduction.com',
  role: 'Admin',
  employee_id: 'EMP-001',
  employee_name: 'Admin User',
  is_hod: false,
  department: 'Management',
}

const superAdminUser: AuthUser = {
  id: 'user-super-admin',
  email: 'superadmin@triplesproduction.com',
  role: 'Super Admin',
  employee_id: 'EMP-000',
  employee_name: 'Super Admin',
  is_hod: false,
  department: 'Management',
}

const employeeUser: AuthUser = {
  id: 'user-employee',
  email: 'emp@triplesproduction.com',
  role: 'Employee',
  employee_id: 'EMP-020',
  employee_name: 'Regular Employee',
  is_hod: false,
  department: 'Development',
}

const contentHodUser: AuthUser = {
  id: 'user-content-hod',
  email: 'contenthod@triplesproduction.com',
  role: 'Employee',
  employee_id: 'EMP-010',
  employee_name: 'Content HOD',
  is_hod: true,
  department: 'Content',
}

const devHodUser: AuthUser = {
  id: 'user-dev-hod',
  email: 'devhod@triplesproduction.com',
  role: 'Employee',
  employee_id: 'EMP-002',
  employee_name: 'Dev HOD',
  is_hod: true,
  department: 'Development',
}

const hrUser: AuthUser = {
  id: 'user-hr',
  email: 'hr@triplesproduction.com',
  role: 'HR',
  employee_id: 'EMP-003',
  employee_name: 'HR Manager',
  is_hod: false,
  department: 'Management',
}

const managerUser: AuthUser = {
  id: 'user-manager',
  email: 'manager@triplesproduction.com',
  role: 'Manager',
  employee_id: 'EMP-004',
  employee_name: 'Manager User',
  is_hod: false,
  department: 'Management',
}

const NON_ADMIN_CASES: Array<{ label: string; user: AuthUser }> = [
  { label: 'Employee', user: employeeUser },
  { label: 'Content HOD', user: contentHodUser },
  { label: 'Developer HOD', user: devHodUser },
  { label: 'HR', user: hrUser },
  { label: 'Manager', user: managerUser },
]

describe('Accounting Module Admin-Only Access Control', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCurrentUser = null
    mockPathname = '/dashboard'
    mockHeaderPathname = '/accounting/dashboard'
    mockHeaderSearch = ''
  })

  describe('1. Sidebar visibility', () => {
    it('shows the Accounting menu and submenu ONLY for Admin and Super Admin', async () => {
      const { Sidebar } = await import('@/components/layout/sidebar')
      const { SidebarProvider } = await import('@/components/layout/sidebar-context')

      mockPathname = '/accounting/dashboard'
      for (const admin of [adminUser, superAdminUser]) {
        const html = renderToStaticMarkup(
          React.createElement(
            SidebarProvider,
            null,
            React.createElement(Sidebar, {
              userRole: admin.role as any,
              isHod: admin.is_hod,
              hasProjectAccess: true,
              hasTasks: true,
              department: admin.department,
            })
          )
        )
        expect(html).toContain('Accounting')
        expect(html).toContain('/accounting/dashboard')
        expect(html).toContain('/accounting/invoices')
      }
    })

    it.each(NON_ADMIN_CASES)(
      'completely hides Accounting menu and submenu links from sidebar for $label',
      async ({ user }) => {
        const { Sidebar } = await import('@/components/layout/sidebar')
        const { SidebarProvider } = await import('@/components/layout/sidebar-context')

        const html = renderToStaticMarkup(
          React.createElement(
            SidebarProvider,
            null,
            React.createElement(Sidebar, {
              userRole: user.role as any,
              isHod: user.is_hod,
              hasProjectAccess: true,
              hasTasks: true,
              department: user.department,
            })
          )
        )
        expect(html).not.toContain('Accounting')
        expect(html).not.toContain('/accounting')
      }
    )
  })

  describe('2. Route and shared /accounting/* layout guard protection', () => {
    const accountingRoutes = [
      '/accounting',
      '/accounting/dashboard',
      '/accounting/invoices',
      '/accounting/income',
      '/accounting/expenses',
      '/accounting/reports',
      '/accounting/vendors',
      '/accounting/reconciliation',
      '/accounting/any-future-route',
    ]

    it('allows Admin and Super Admin across all /accounting/* routes and AccountingLayout', async () => {
      const AccountingLayout = (await import('@/app/(erp)/accounting/layout')).default

      for (const route of accountingRoutes) {
        expect(hasRouteAccess('Admin', route, false, 'Management')).toBe(true)
        expect(hasRouteAccess('Super Admin', route, false, 'Management')).toBe(true)
      }

      for (const admin of [adminUser, superAdminUser]) {
        mockCurrentUser = admin
        await expect(
          AccountingLayout({ children: React.createElement('div', null, 'Accounting Content') })
        ).resolves.toBeDefined()
        expect(mockForbidden).not.toHaveBeenCalled()
      }
    })

    it.each(NON_ADMIN_CASES)(
      'blocks $label on all /accounting/* routes via hasRouteAccess, AccountingLayout (403), and ERPLayout (403)',
      async ({ user }) => {
        const AccountingLayout = (await import('@/app/(erp)/accounting/layout')).default
        const ERPLayout = (await import('@/app/(erp)/layout')).default

        for (const route of accountingRoutes) {
          expect(hasRouteAccess(user.role as any, route, user.is_hod, user.department)).toBe(false)
        }

        mockCurrentUser = user
        await expect(
          AccountingLayout({ children: React.createElement('div') })
        ).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;403')

        mockHeaderPathname = '/accounting/invoices'
        await expect(
          ERPLayout({ children: React.createElement('div') })
        ).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;403')

        expect(mockForbidden).toHaveBeenCalledTimes(2)
      }
    )
  })

  describe('3. Dashboard Accounting Module tab and /api/dashboard protection', () => {
    it('allows Admin and Super Admin to request /api/dashboard?view=ACCOUNTING and view Accounting Module tab', async () => {
      const { GET } = await import('@/app/api/dashboard/route')
      const { UnifiedDashboardView } = await import('@/components/dashboard/UnifiedDashboardView')

      for (const admin of [adminUser, superAdminUser]) {
        mockCurrentUser = admin
        const res = await GET(new NextRequest('http://localhost:3000/api/dashboard?view=ACCOUNTING'))
        expect(res.status).toBe(200)

        const html = renderToStaticMarkup(
          React.createElement(UnifiedDashboardView, {
            user: admin,
            announcements: [],
            myProjects: [],
            taskData: null,
            topContributorData: null,
            accountingData: EMPTY_ACCOUNTING_DATA,
            existingClients: [],
          })
        )
        expect(html).toContain('Accounting Module')
      }
    })

    it.each(NON_ADMIN_CASES)(
      'returns 403 on /api/dashboard?view=ACCOUNTING, calls forbidden() on DashboardPage?view=ACCOUNTING, and hides Accounting Module tab for $label',
      async ({ user }) => {
        const { GET } = await import('@/app/api/dashboard/route')
        const DashboardPage = (await import('@/app/(erp)/dashboard/page')).default
        const { UnifiedDashboardView } = await import('@/components/dashboard/UnifiedDashboardView')

        mockCurrentUser = user

        const apiRes = await GET(new NextRequest('http://localhost:3000/api/dashboard?view=ACCOUNTING'))
        expect(apiRes.status).toBe(403)

        const apiTabRes = await GET(new NextRequest('http://localhost:3000/api/dashboard?tab=accounting'))
        expect(apiTabRes.status).toBe(403)

        await expect(
          DashboardPage({ searchParams: Promise.resolve({ view: 'ACCOUNTING' }) })
        ).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;403')
        expect(mockForbidden).toHaveBeenCalledTimes(1)

        const html = renderToStaticMarkup(
          React.createElement(UnifiedDashboardView, {
            user,
            announcements: [],
            myProjects: [],
            taskData: null,
            topContributorData: null,
            accountingData: EMPTY_ACCOUNTING_DATA,
            existingClients: [],
          })
        )
        expect(html).not.toContain('Accounting Module')
        expect(html).not.toContain('Accounting Dashboard View')
      }
    )
  })

  describe('4. Backend Accounting server action enforcement (403 for non-admins, 401 when unauthenticated)', () => {
    it.each(NON_ADMIN_CASES)(
      'returns 403 across accounting, documents, and reconciliation actions for $label',
      async ({ user }) => {
        const accountingActions = await import('@/lib/actions/accounting')
        const documentActions = await import('@/lib/actions/accounting-documents')
        const reconciliationActions = await import('@/lib/actions/accounting-reconciliation')

        mockCurrentUser = user

        const responses = await Promise.all([
          accountingActions.getBankAccounts(),
          accountingActions.getIncomeRecords(),
          accountingActions.createIncomeAction({} as any),
          accountingActions.getExpenseRecords(),
          accountingActions.getAccountingReportsData(),
          accountingActions.getAccountingDashboardData(),
          accountingActions.getProjectFinancialSummaryAction('proj-1'),
          documentActions.getQuotations(),
          documentActions.getInvoices(),
          documentActions.createInvoiceAction({} as any),
          documentActions.getPaymentReceipts(),
          reconciliationActions.getBankStatementsAction(),
          reconciliationActions.getReconciliationSessionsAction(),
          reconciliationActions.createReconciliationSessionAction({} as any),
        ])

        for (const res of responses) {
          expect(res.success).toBe(false)
          expect(res.status).toBe(403)
        }
      }
    )

    it('returns 401 when unauthenticated', async () => {
      const { getBankAccounts, getAccountingDashboardData } = await import('@/lib/actions/accounting')
      const { getInvoices } = await import('@/lib/actions/accounting-documents')
      const { getBankStatementsAction } = await import('@/lib/actions/accounting-reconciliation')

      mockCurrentUser = null

      for (const res of await Promise.all([
        getBankAccounts(),
        getAccountingDashboardData(),
        getInvoices(),
        getBankStatementsAction(),
      ])) {
        expect(res.success).toBe(false)
        expect(res.status).toBe(401)
      }
    })

    it('allows Admin and Super Admin to call accounting backend actions', async () => {
      const { getBankAccounts, getAccountingDashboardData, getAccountingReportsData } = await import(
        '@/lib/actions/accounting'
      )
      const { getQuotations, getInvoices } = await import('@/lib/actions/accounting-documents')
      const { getBankStatementsAction, getReconciliationSessionsAction } = await import(
        '@/lib/actions/accounting-reconciliation'
      )

      for (const admin of [adminUser, superAdminUser]) {
        mockCurrentUser = admin
        const responses = await Promise.all([
          getBankAccounts(),
          getAccountingDashboardData(),
          getAccountingReportsData(),
          getQuotations(),
          getInvoices(),
          getBankStatementsAction(),
          getReconciliationSessionsAction(),
        ])
        for (const res of responses) {
          expect(res.status).not.toBe(401)
          expect(res.status).not.toBe(403)
          expect(res.success).toBe(true)
        }
      }
    })
  })
})
