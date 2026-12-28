import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Sidebar } from '@/components/layout/sidebar'
import { SidebarProvider } from '@/components/layout/sidebar-context'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AdminDashboardView } from '@/components/dashboard/AdminDashboardView'
import type { AuthUser } from '@/lib/auth'

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}))

vi.mock('@/components/layout/sidebar-context', async () => {
  const actual = await vi.importActual<typeof import('@/components/layout/sidebar-context')>(
    '@/components/layout/sidebar-context'
  )
  return {
    ...actual,
    useSidebar: () => ({
      isOpen: true,
      isCollapsed: false,
      isHydrated: true,
      toggleSidebar: vi.fn(),
      closeSidebar: vi.fn(),
      toggleCollapse: vi.fn(),
    }),
  }
})

const mockAdminUser: AuthUser = {
  id: 'admin-1',
  email: 'admin@triples.com',
  role: 'Admin',
  name: 'Admin User',
  employee_id: 'EMP-001',
  department: 'Management',
  designation: 'Director',
  is_hod: false,
  profile_photo_url: null,
}

describe('Admin Mobile Sidebar & Dashboard Quick Actions', () => {
  it('renders all Admin ERP modules in mobile drawer while keeping Employee drawer restricted', () => {
    const adminHtml = renderToStaticMarkup(
      <TooltipProvider>
        <SidebarProvider>
          <Sidebar
            userRole="Admin"
            isHod={false}
            hasProjectAccess={true}
            hasTasks={true}
          />
        </SidebarProvider>
      </TooltipProvider>
    )

    const adminDrawerHtml = adminHtml.split('</aside>')[1] ?? ''
    // Admin mobile drawer includes desktop/admin modules such as Accounting & Sales CRM
    expect(adminDrawerHtml).toContain('Sales CRM')
    expect(adminDrawerHtml).toContain('Accounting')
    expect(adminDrawerHtml).toContain('/employees')
    expect(adminDrawerHtml).toContain('/payroll')
    expect(adminDrawerHtml).toContain('/eod')
    expect(adminDrawerHtml).toContain('/support-tickets')

    const employeeHtml = renderToStaticMarkup(
      <TooltipProvider>
        <SidebarProvider>
          <Sidebar
            userRole="Employee"
            isHod={false}
            hasProjectAccess={true}
            hasTasks={true}
          />
        </SidebarProvider>
      </TooltipProvider>
    )

    const employeeDrawerHtml = employeeHtml.split('</aside>')[1] ?? ''
    expect(employeeDrawerHtml).not.toContain('Sales CRM')
    expect(employeeDrawerHtml).not.toContain('Accounting')
    expect(employeeDrawerHtml).not.toContain('/payroll')
    expect(employeeDrawerHtml).not.toContain('/employees')
  })

  it('renders the 4 Admin mobile quick actions on AdminDashboardView', () => {
    const html = renderToStaticMarkup(
      <AdminDashboardView
        user={mockAdminUser}
        announcements={[]}
        myProjects={[]}
        allProjects={[]}
        taskData={{}}
        allTasks={[]}
        assignableEmployees={[]}
        todayEODs={[]}
        todayTimeTracking={[]}
        topContributorData={{}}
        clients={[]}
        contentItems={[]}
        dailyQuickTasks={[]}
      />
    )

    expect(html).toContain('Quick Actions')
    expect(html).toContain('Meetings')
    expect(html).toContain('Add Payment')
    expect(html).toContain('New Lead')
    expect(html).toContain('Review EOD')
    expect(html).toContain('href="/meetings"')
    expect(html).toContain('href="/meetings?new=1"')
    expect(html).toContain('href="/sales?new=1"')
    expect(html).toContain('href="/eod"')
    expect(html).toContain('Command Center')
    expect(html).toContain('hidden md:block lg:col-span-5')
  })
})
