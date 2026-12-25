import { Sidebar } from '@/components/layout/sidebar'
import { Header } from '@/components/layout/header'
import { SidebarProvider } from '@/components/layout/sidebar-context'
import { ReactNode } from 'react'
import { headers } from 'next/headers'
import { forbidden } from 'next/navigation'
import { requireAuth } from '@/lib/auth'
import { checkEmployeeProjectAccess, checkEmployeeHasTasks } from '@/lib/actions/projects'
import { isDashboardViewBlocked, parseRequestedDashboardView } from '@/config/dashboard'
import { canAccessAccounting, canAccessSales } from '@/config/rbac'
import { ErpAssistantFloatingLauncher } from '@/components/ai/ErpAssistantFloatingLauncher'
import { MobileBottomNav } from '@/components/layout/MobileBottomNav'
import { NetworkStatusBanner } from '@/components/pwa/NetworkStatusBanner'
import { AccentColorSync } from '@/components/theme/AccentColorProvider'
import { getUserAccentPreferenceAction } from '@/lib/actions/preferences'

export default async function ERPLayout({ children }: { children: ReactNode }) {
  const user = await requireAuth()

  // Enforce view-level and module-level 403 restrictions before streaming begins
  // (prevents loading.tsx Suspense boundaries from returning HTTP 200 on direct URL hits)
  try {
    const headerStore = await headers()
    const pathname = headerStore.get('x-pathname') || ''
    const search = headerStore.get('x-search') || ''

    if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
      const requestedView = parseRequestedDashboardView(new URLSearchParams(search))
      if (requestedView && requestedView !== 'INVALID' && isDashboardViewBlocked(user, requestedView)) {
        forbidden()
      }
    }

    if (pathname === '/accounting' || pathname.startsWith('/accounting/')) {
      if (!canAccessAccounting(user) || isDashboardViewBlocked(user, 'ACCOUNTING')) {
        forbidden()
      }
    }

    if (pathname === '/sales' || pathname.startsWith('/sales/')) {
      if (!canAccessSales(user)) {
        forbidden()
      }
    }
  } catch (err: any) {
    if (err?.digest?.startsWith('NEXT_HTTP_ERROR_FALLBACK') || err?.digest?.startsWith('NEXT_')) {
      throw err
    }
  }
  
  // Privileged roles (Admin, HR) have full or specialized access, avoiding redundant DB queries
  const isPrivileged = user.role === 'Admin' || user.role === 'HR'
  let hasProjectAccess = true
  let hasTasks = true

  const isHodOrManager = user.role === 'Manager' || !!user.is_hod
  const [projectAccessRes, tasksRes, accentColor] = await Promise.all([
    isPrivileged || isHodOrManager ? Promise.resolve(true) : checkEmployeeProjectAccess(user.id),
    isPrivileged ? Promise.resolve(true) : checkEmployeeHasTasks(user.id),
    getUserAccentPreferenceAction(user.id),
  ])

  hasProjectAccess = projectAccessRes
  hasTasks = tasksRes

  return (
    <SidebarProvider>
      <AccentColorSync initialAccent={accentColor} />
      <div className="fixed inset-0 flex h-dvh overflow-hidden overscroll-none erp-ambient-bg">
        <Sidebar userRole={user.role} isHod={user.is_hod} hasProjectAccess={hasProjectAccess} hasTasks={hasTasks} department={user.department} designation={user.designation} />
        <div className="relative flex-1 flex flex-col min-w-0 overflow-hidden w-full">
          <Header user={user} />
          <main className="erp-main-scroll flex-1 overflow-y-auto overflow-x-hidden erp-ambient-bg px-4 py-3 sm:p-6 lg:p-8 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:pb-8 min-w-0 w-full">
            <NetworkStatusBanner />
            {children}
          </main>
          <div
            aria-hidden="true"
            className="md:hidden pointer-events-none fixed inset-x-0 bottom-[calc(53px+env(safe-area-inset-bottom))] h-8 z-20 bg-gradient-to-t from-background via-background/60 to-transparent"
          />
        </div>
      </div>
      <MobileBottomNav
        userRole={user.role}
        isHod={user.is_hod}
        hasProjectAccess={hasProjectAccess}
        hasTasks={hasTasks}
        department={user.department}
        designation={user.designation}
      />
      <ErpAssistantFloatingLauncher user={user} />
    </SidebarProvider>
  )
}
