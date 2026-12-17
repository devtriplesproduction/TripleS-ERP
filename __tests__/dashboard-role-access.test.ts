import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextRequest } from 'next/server'
import {
  ROLE_DASHBOARD_MAP,
  EMPTY_ACCOUNTING_DATA,
  getDashboardAccessConfig,
  canAccessDashboardView,
  isDashboardViewBlocked,
  parseRequestedDashboardView,
} from '@/config/dashboard'
import { hasRouteAccess } from '@/config/rbac'
import type { AuthUser } from '@/lib/auth'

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

vi.mock('next/navigation', () => ({
  forbidden: () => mockForbidden(),
  redirect: (url: string) => mockRedirect(url),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/dashboard',
}))

vi.mock('next/dynamic', () => ({
  default: (loader: () => Promise<any>) => {
    const src = loader.toString()
    if (src.includes('ContentManagementView')) {
      return (props: any) =>
        React.createElement(
          'div',
          {
            'data-testid': 'content-management-view',
            'data-hide-header': String(Boolean(props?.hideHeader)),
          },
          'Content Operations View'
        )
    }
    if (src.includes('AccountingDashboardView')) {
      return () =>
        React.createElement('div', { 'data-testid': 'accounting-dashboard-view' }, 'Accounting Dashboard View')
    }
    if (src.includes('AdminDashboardView')) {
      return () =>
        React.createElement('div', { 'data-testid': 'admin-dashboard-view' }, 'Admin Dashboard View')
    }
    if (src.includes('HodDevelopmentDashboardView')) {
      return () =>
        React.createElement('div', { 'data-testid': 'dev-hod-dashboard-view' }, 'Developer HOD View')
    }
    if (src.includes('HRDashboardView')) {
      return () =>
        React.createElement('div', { 'data-testid': 'hr-dashboard-view' }, 'HR Dashboard View')
    }
    if (src.includes('EmployeeDashboardView')) {
      return () =>
        React.createElement('div', { 'data-testid': 'employee-dashboard-view' }, 'Employee Dashboard View')
    }
    return () => null
  },
}))

let mockCurrentUser: AuthUser | null = null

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

const mockGetMyTasks = vi.fn(async () => ({ success: true, data: { overdueTasks: [], todayTasks: [], upcomingTasks: [] } }))
const mockGetTasks = vi.fn(async () => ({ success: true, data: [] }))
const mockGetContentItems = vi.fn(async () => ({ success: true, data: [] }))
const mockGetContentTypes = vi.fn(async () => ({ success: true, data: [] }))
const mockGetContentEmployees = vi.fn(async () => ({ success: true, data: [] }))
const mockGetProjects = vi.fn(async () => ({ success: true, data: [] }))
const mockGetMyProjects = vi.fn(async () => ({ success: true, data: [] }))
const mockGetClients = vi.fn(async () => ({ success: true, data: [] }))

vi.mock('@/lib/actions/tasks', () => ({
  getMyTasks: () => mockGetMyTasks(),
  getTasks: () => mockGetTasks(),
}))
vi.mock('@/lib/actions/projects', () => ({
  getProjects: () => mockGetProjects(),
  getMyProjects: () => mockGetMyProjects(),
}))
vi.mock('@/lib/actions/clients', () => ({
  getClients: () => mockGetClients(),
}))
vi.mock('@/lib/actions/content-management', () => ({
  getContentItems: () => mockGetContentItems(),
  getContentTypes: () => mockGetContentTypes(),
  getContentEmployees: () => mockGetContentEmployees(),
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

const contentHodUser: AuthUser = {
  id: 'user-content-hod',
  email: 'prince@triplesproduction.com',
  role: 'Employee',
  employee_id: 'EMP-010',
  employee_name: 'Prince Nandagawali',
  is_hod: true,
  department: 'Content',
}

const adminUser: AuthUser = {
  id: 'user-admin',
  email: 'admin@triplesproduction.com',
  role: 'Admin',
  employee_id: 'EMP-001',
  employee_name: 'Admin User',
  is_hod: false,
  department: 'Management',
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

const accountsHodUser: AuthUser = {
  id: 'user-accounts-hod',
  email: 'accountshod@triplesproduction.com',
  role: 'Employee',
  employee_id: 'EMP-003',
  employee_name: 'Accounts HOD',
  is_hod: true,
  department: 'Accounts',
}

const contentEmployeeNonHod: AuthUser = {
  id: 'user-content-emp',
  email: 'writer@triplesproduction.com',
  role: 'Employee',
  employee_id: 'EMP-011',
  employee_name: 'Content Writer',
  is_hod: false,
  department: 'Content',
}

describe('Dashboard Role-Based View & Route Access Control', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCurrentUser = null
  })

  describe('1. Config-driven ROLE_DASHBOARD_MAP resolution', () => {
    it('restricts Employee · HOD in Content Department to ONLY Content Operations', () => {
      const cfg = getDashboardAccessConfig(contentHodUser)
      expect(cfg.matchedKey).toBe('Employee:HOD:content')
      expect(cfg.allowedViews).toEqual(['CONTENT'])
      expect(cfg.defaultView).toBe('CONTENT')
      expect(cfg.showSwitcher).toBe(false)
      expect(cfg.enforceStrict).toBe(true)

      expect(canAccessDashboardView(contentHodUser, 'CONTENT')).toBe(true)
      expect(canAccessDashboardView(contentHodUser, 'DEVELOPER')).toBe(false)
      expect(canAccessDashboardView(contentHodUser, 'ACCOUNTING')).toBe(false)

      expect(isDashboardViewBlocked(contentHodUser, 'CONTENT')).toBe(false)
      expect(isDashboardViewBlocked(contentHodUser, 'DEVELOPER')).toBe(true)
      expect(isDashboardViewBlocked(contentHodUser, 'ACCOUNTING')).toBe(true)
    })

    it('handles department whitespace/case normalization for Content HOD', () => {
      const cfg = getDashboardAccessConfig({
        role: 'Employee',
        is_hod: true,
        department: '  content ',
      })
      expect(cfg.allowedViews).toEqual(['CONTENT'])
      expect(cfg.defaultView).toBe('CONTENT')
      expect(cfg.showSwitcher).toBe(false)
    })

    it('allows ACCOUNTING only for Admin while restricting Developer HOD, Accounts HOD, HR, Manager, and non-HOD Content Employee from ACCOUNTING', () => {
      const adminCfg = getDashboardAccessConfig(adminUser)
      expect(adminCfg.allowedViews).toEqual(['DEVELOPER', 'CONTENT', 'ACCOUNTING'])
      expect(adminCfg.defaultView).toBe('DEVELOPER')
      expect(adminCfg.showSwitcher).toBe(true)
      expect(isDashboardViewBlocked(adminUser, 'DEVELOPER')).toBe(false)
      expect(isDashboardViewBlocked(adminUser, 'ACCOUNTING')).toBe(false)

      const devHodCfg = getDashboardAccessConfig(devHodUser)
      expect(devHodCfg.defaultView).toBe('DEVELOPER')
      expect(devHodCfg.showSwitcher).toBe(false)
      expect(isDashboardViewBlocked(devHodUser, 'DEVELOPER')).toBe(false)
      expect(isDashboardViewBlocked(devHodUser, 'ACCOUNTING')).toBe(true)

      const accHodCfg = getDashboardAccessConfig(accountsHodUser)
      expect(accHodCfg.defaultView).toBe('DEVELOPER')
      expect(isDashboardViewBlocked(accountsHodUser, 'ACCOUNTING')).toBe(true)

      const hrCfg = getDashboardAccessConfig({ role: 'HR', is_hod: false, department: 'Management' })
      expect(hrCfg.defaultView).toBe('DEVELOPER')
      expect(hrCfg.showSwitcher).toBe(false)
      expect(isDashboardViewBlocked({ role: 'HR' }, 'ACCOUNTING')).toBe(true)

      const contentEmpCfg = getDashboardAccessConfig(contentEmployeeNonHod)
      expect(contentEmpCfg.allowedViews).toEqual(['DEVELOPER', 'CONTENT'])
      expect(contentEmpCfg.defaultView).toBe('CONTENT')
      expect(contentEmpCfg.showSwitcher).toBe(true)
      expect(isDashboardViewBlocked(contentEmployeeNonHod, 'ACCOUNTING')).toBe(true)
    })

    it('allows new departments to be added declaratively to ROLE_DASHBOARD_MAP while keeping ACCOUNTING Admin-only', () => {
      ROLE_DASHBOARD_MAP['Employee:HOD:sales'] = {
        allowedViews: ['CONTENT'],
        defaultView: 'CONTENT',
      }
      try {
        const salesHod = { role: 'Employee', is_hod: true, department: 'Sales' }
        const cfg = getDashboardAccessConfig(salesHod)
        expect(cfg.allowedViews).toEqual(['CONTENT'])
        expect(cfg.defaultView).toBe('CONTENT')
        expect(cfg.showSwitcher).toBe(false)
        expect(cfg.enforceStrict).toBe(true)
        expect(isDashboardViewBlocked(salesHod, 'DEVELOPER')).toBe(true)
        expect(isDashboardViewBlocked(salesHod, 'CONTENT')).toBe(false)
        expect(isDashboardViewBlocked(salesHod, 'ACCOUNTING')).toBe(true)
      } finally {
        delete ROLE_DASHBOARD_MAP['Employee:HOD:sales']
      }
    })

    it('parses view/tab query params accurately', () => {
      expect(parseRequestedDashboardView({ view: 'DEVELOPER' })).toBe('DEVELOPER')
      expect(parseRequestedDashboardView({ view: 'accounting' })).toBe('ACCOUNTING')
      expect(parseRequestedDashboardView({ tab: 'content' })).toBe('CONTENT')
      expect(parseRequestedDashboardView(new URLSearchParams('?view=developer'))).toBe('DEVELOPER')
      expect(parseRequestedDashboardView({ view: 'unknown' })).toBe('INVALID')
      expect(parseRequestedDashboardView({})).toBeNull()
    })
  })

  describe('2. RBAC route access enforcement', () => {
    it('blocks /accounting routes for Employee · HOD in Content Department', () => {
      expect(hasRouteAccess('Employee', '/accounting', true, 'Content')).toBe(false)
      expect(hasRouteAccess('Employee', '/accounting/dashboard', true, 'Content')).toBe(false)
      expect(hasRouteAccess('Employee', '/dashboard', true, 'Content')).toBe(true)
      expect(hasRouteAccess('Employee', '/content-management', true, 'Content')).toBe(true)
    })

    it('allows /accounting route access ONLY for Admin / Super Admin and blocks Dev HOD, Accounts HOD, HR, Manager, and regular Employee', () => {
      expect(hasRouteAccess('Admin', '/accounting/dashboard', false, 'Management')).toBe(true)
      expect(hasRouteAccess('Super Admin', '/accounting/dashboard', false, 'Management')).toBe(true)
      expect(hasRouteAccess('Employee', '/accounting/dashboard', true, 'Development')).toBe(false)
      expect(hasRouteAccess('Employee', '/accounting/dashboard', true, 'Accounts')).toBe(false)
      expect(hasRouteAccess('Employee', '/accounting/dashboard')).toBe(false)
      expect(hasRouteAccess('HR', '/accounting/dashboard')).toBe(false)
      expect(hasRouteAccess('Manager', '/accounting/dashboard')).toBe(false)
    })
  })

  describe('3. Backend / API / Route 403 enforcement', () => {
    it('GET /api/dashboard returns 403 for Content HOD requesting DEVELOPER or ACCOUNTING, and 200 for CONTENT', async () => {
      const { GET } = await import('@/app/api/dashboard/route')

      mockCurrentUser = contentHodUser

      const resDefault = await GET(new NextRequest('http://localhost:3000/api/dashboard'))
      expect(resDefault.status).toBe(200)
      const jsonDefault = await resDefault.json()
      expect(jsonDefault.view).toBe('CONTENT')

      const resContent = await GET(new NextRequest('http://localhost:3000/api/dashboard?view=CONTENT'))
      expect(resContent.status).toBe(200)

      const resDev = await GET(new NextRequest('http://localhost:3000/api/dashboard?view=DEVELOPER'))
      expect(resDev.status).toBe(403)

      const resAcc = await GET(new NextRequest('http://localhost:3000/api/dashboard?view=ACCOUNTING'))
      expect(resAcc.status).toBe(403)

      const resTabAcc = await GET(new NextRequest('http://localhost:3000/api/dashboard?tab=accounting'))
      expect(resTabAcc.status).toBe(403)
    })

    it('GET /api/dashboard allows Admin to access ACCOUNTING while blocking Dev HOD from ACCOUNTING (403)', async () => {
      const { GET } = await import('@/app/api/dashboard/route')

      mockCurrentUser = adminUser
      const adminDev = await GET(new NextRequest('http://localhost:3000/api/dashboard?view=DEVELOPER'))
      expect(adminDev.status).toBe(200)
      const adminAcc = await GET(new NextRequest('http://localhost:3000/api/dashboard?view=ACCOUNTING'))
      expect(adminAcc.status).toBe(200)

      mockCurrentUser = devHodUser
      const devRes = await GET(new NextRequest('http://localhost:3000/api/dashboard?view=DEVELOPER'))
      expect(devRes.status).toBe(200)
      const devAccRes = await GET(new NextRequest('http://localhost:3000/api/dashboard?view=ACCOUNTING'))
      expect(devAccRes.status).toBe(403)
    })

    it('getAccountingDashboardData returns 403 error for Content HOD and Accounts HOD while allowing Admin', async () => {
      const { getAccountingDashboardData } = await import('@/lib/actions/accounting')

      mockCurrentUser = contentHodUser
      const blocked = await getAccountingDashboardData()
      expect(blocked.success).toBe(false)
      expect(blocked.status).toBe(403)
      expect(blocked.error).toContain('Forbidden')

      mockCurrentUser = accountsHodUser
      const blockedAccHod = await getAccountingDashboardData()
      expect(blockedAccHod.success).toBe(false)
      expect(blockedAccHod.status).toBe(403)

      mockCurrentUser = adminUser
      const allowedAdmin = await getAccountingDashboardData()
      expect(allowedAdmin.success).toBe(true)
    })

    it('DashboardPage calls forbidden() (403) on direct URL access to ?view=DEVELOPER or ?view=ACCOUNTING for Content HOD', async () => {
      const DashboardPage = (await import('@/app/(erp)/dashboard/page')).default
      mockCurrentUser = contentHodUser

      await expect(
        DashboardPage({ searchParams: Promise.resolve({ view: 'DEVELOPER' }) })
      ).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;403')
      expect(mockForbidden).toHaveBeenCalledTimes(1)

      await expect(
        DashboardPage({ searchParams: Promise.resolve({ view: 'ACCOUNTING' }) })
      ).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;403')
      expect(mockForbidden).toHaveBeenCalledTimes(2)
    })

    it('DashboardPage skips fetching Developer and Accounting data on /dashboard load for Content HOD', async () => {
      const DashboardPage = (await import('@/app/(erp)/dashboard/page')).default
      const { getAccountingDashboardData } = await import('@/lib/actions/accounting')
      mockCurrentUser = contentHodUser

      await DashboardPage()
      expect(mockForbidden).not.toHaveBeenCalled()
      expect(mockGetMyTasks).not.toHaveBeenCalled()
      expect(mockGetTasks).not.toHaveBeenCalled()
      expect(mockGetContentItems).toHaveBeenCalled()
    })

    it('AccountingLayout calls forbidden() (403) when Content HOD directly accesses /accounting/*', async () => {
      const AccountingLayout = (await import('@/app/(erp)/accounting/layout')).default
      mockCurrentUser = contentHodUser

      await expect(
        AccountingLayout({ children: React.createElement('div') })
      ).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;403')
      expect(mockForbidden).toHaveBeenCalledTimes(1)
    })
  })

  describe('4. UnifiedDashboardView UI rendering', () => {
    it('renders ONLY Content Operations and hides Developer View, Accounting Module, and the switcher for Content HOD', async () => {
      const { UnifiedDashboardView } = await import('@/components/dashboard/UnifiedDashboardView')

      const html = renderToStaticMarkup(
        React.createElement(UnifiedDashboardView, {
          user: contentHodUser,
          announcements: [],
          myProjects: [],
          taskData: null,
          topContributorData: null,
          accountingData: EMPTY_ACCOUNTING_DATA,
          existingClients: [],
        })
      )

      expect(html).toContain('Welcome back, Prince')
      expect(html).not.toContain('Welcome back, Prince Nandagawali')
      expect(html).toContain('Head of Content | Overview for today')
      expect(html).toContain('data-hide-header="true"')
      expect(html).toContain('Content Operations View')
      expect(html).not.toContain('Developer View')
      expect(html).not.toContain('Accounting Module')
      expect(html).not.toContain('Enterprise Dashboard Overview')
      expect(html).not.toContain('Accounting Dashboard View')
    })

    it('keeps all 3 switcher tabs visible for Admin', async () => {
      const { UnifiedDashboardView } = await import('@/components/dashboard/UnifiedDashboardView')

      const html = renderToStaticMarkup(
        React.createElement(UnifiedDashboardView, {
          user: adminUser,
          announcements: [],
          myProjects: [],
          taskData: null,
          topContributorData: null,
          accountingData: EMPTY_ACCOUNTING_DATA,
          existingClients: [],
        })
      )

      expect(html).toContain('Developer View')
      expect(html).toContain('Content Operations')
      expect(html).toContain('Accounting Module')
      expect(html).toContain('Admin Dashboard View')
    })

    it('keeps Developer HOD view unchanged without switcher', async () => {
      const { UnifiedDashboardView } = await import('@/components/dashboard/UnifiedDashboardView')

      const html = renderToStaticMarkup(
        React.createElement(UnifiedDashboardView, {
          user: devHodUser,
          announcements: [],
          myProjects: [],
          taskData: null,
          topContributorData: null,
          accountingData: EMPTY_ACCOUNTING_DATA,
          existingClients: [],
        })
      )

      expect(html).toContain('Developer HOD View')
      expect(html).not.toContain('Content Operations View')
      expect(html).not.toContain('Accounting Dashboard View')
    })

    it('renders only the first word of the name in DashboardWelcomeHeader with fallback if empty', async () => {
      const { DashboardWelcomeHeader } = await import('@/components/dashboard/DashboardWelcomeHeader')

      const fullHtml = renderToStaticMarkup(
        React.createElement(DashboardWelcomeHeader, {
          name: '  Prince   Nandagawali ',
          subtitle: 'Head of Content | Overview for today',
        })
      )
      expect(fullHtml).toContain('Welcome back, Prince')
      expect(fullHtml).not.toContain('Nandagawali')
      expect(fullHtml).toContain('Head of Content | Overview for today')

      const emptyHtml = renderToStaticMarkup(
        React.createElement(DashboardWelcomeHeader, {
          name: '',
          subtitle: 'Overview for today',
        })
      )
      expect(emptyHtml).toContain('Welcome back, ')
    })

    it('gives Harishchandra Nanavare the standard Employee dashboard without view switcher', async () => {
      const harishchandraUser: AuthUser = {
        id: 'harishchandra-1',
        email: 'harishchandra@triples.com',
        role: 'Employee',
        employee_id: 'EMP-HARISH',
        employee_name: 'Harishchandra Nanavare',
        is_hod: false,
        department: 'Content',
        designation: 'Employee',
      }

      const cfg = getDashboardAccessConfig(harishchandraUser)
      expect(cfg.matchedKey).toBe('Employee')
      expect(cfg.allowedViews).toEqual(['DEVELOPER'])
      expect(cfg.defaultView).toBe('DEVELOPER')
      expect(cfg.showSwitcher).toBe(false)

      const { UnifiedDashboardView } = await import('@/components/dashboard/UnifiedDashboardView')
      const html = renderToStaticMarkup(
        React.createElement(UnifiedDashboardView, {
          user: harishchandraUser,
          announcements: [],
          myProjects: [],
          taskData: null,
          topContributorData: null,
          accountingData: EMPTY_ACCOUNTING_DATA,
          existingClients: [],
        })
      )

      expect(html).toContain('Employee Dashboard View')
      expect(html).not.toContain('Enterprise Dashboard Overview')
      expect(html).not.toContain('Content Operations View')
    })
  })
})
