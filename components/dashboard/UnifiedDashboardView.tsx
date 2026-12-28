'use client'

import React, { useState, useMemo, useEffect, useRef } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthUser } from '@/lib/auth'
import {
  type DashboardView,
  DASHBOARD_VIEW_META,
  getDashboardAccessConfig,
} from '@/config/dashboard'
import { canAccessAccounting } from '@/config/rbac'
import { Project, Task } from '@/types/project-management'
import { AccountingDashboardData } from '@/types/accounting'
import {
  getLedgerlyDashboardPayloadAction,
  type LedgerlyDashboardPayload,
} from '@/lib/actions/ledgerly-accounting'
import { getContentDashboardTabData } from '@/lib/actions/content-management'
import { PageHeader } from '@/components/PageHeader'
import { DashboardAnnouncementReader } from '@/components/announcements/DashboardAnnouncementReader'
import { DashboardMyTasks } from '@/components/dashboard/DashboardMyTasks'
import { DashboardMyProjects } from '@/components/dashboard/DashboardMyProjects'
import type { DashboardTimeTrackingSummary } from '@/components/dashboard/AdminDashboardView'
import { DashboardWelcomeHeader } from '@/components/dashboard/DashboardWelcomeHeader'
import { MobileDashboardKpiStrip } from '@/components/dashboard/MobileDashboardKpiStrip'
import { DashboardDailyQuickTasksCard } from '@/components/dashboard/DashboardDailyQuickTasksCard'
import type { QuickTask } from '@/types/quick-tasks'

const DashboardRoleSkeleton = () => (
  <div className="space-y-4">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-24 rounded-xl" />
      ))}
    </div>
    <Skeleton className="h-96 rounded-2xl" />
  </div>
)

const AdminDashboardView = dynamic(
  () =>
    import('@/components/dashboard/AdminDashboardView').then(
      (mod) => mod.AdminDashboardView
    ),
  { loading: () => <DashboardRoleSkeleton /> }
)

const HodDevelopmentDashboardView = dynamic(
  () =>
    import('@/components/dashboard/HodDevelopmentDashboardView').then(
      (mod) => mod.HodDevelopmentDashboardView
    ),
  { loading: () => <DashboardRoleSkeleton /> }
)

const HRDashboardView = dynamic(
  () =>
    import('@/components/dashboard/HRDashboardView').then(
      (mod) => mod.HRDashboardView
    ),
  { loading: () => <DashboardRoleSkeleton /> }
)

const EmployeeDashboardView = dynamic(
  () =>
    import('@/components/dashboard/EmployeeDashboardView').then(
      (mod) => mod.EmployeeDashboardView
    ),
  { loading: () => <DashboardRoleSkeleton /> }
)
const ContentManagementView = dynamic(
  () =>
    import('@/components/content-management/ContentManagementView').then(
      (mod) => mod.ContentManagementView
    ),
  {
    loading: () => (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    ),
  }
)

const LedgerlyDashboardView = dynamic(
  () =>
    import('@/components/accounting/ledgerly/LedgerlyDashboardView').then(
      (mod) => mod.LedgerlyDashboardView
    ),
  {
    loading: () => (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    ),
  }
)

const EMPTY_LEDGERLY_ACCOUNTING_DATA: LedgerlyDashboardPayload = {
  financials: { revenue: 0, expenses: 0, netProfit: 0, margin: 0 },
  performanceTrend: [],
  receivables: [],
  payables: [],
  recentTransactions: [],
  clients: [],
}
import { Client } from '@/types/project-management'
import { ContentItem, ContentType } from '@/types/content-management'
import { AssignableEmployee } from '@/lib/actions/team'
import {
  LayoutDashboard,
  Code2,
  FileText,
  Landmark,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Calendar,
  Layers,
  Camera,
  Clock,
} from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

interface UnifiedDashboardViewProps {
  user: AuthUser
  announcements: any[]
  adminAnnouncements?: any[]
  myProjects: Project[]
  allProjects?: Project[]
  taskData: any
  allTasks?: Task[]
  assignableEmployees?: AssignableEmployee[]
  todayEODs?: any[]
  todayTimeTracking?: DashboardTimeTrackingSummary[]
  topContributorData: any
  accountingData: AccountingDashboardData
  ledgerlyAccountingData?: LedgerlyDashboardPayload
  clients?: Client[]
  existingClients: { id: string; name: string }[]
  contentItems?: ContentItem[]
  contentTypes?: ContentType[]
  contentEmployees?: AssignableEmployee[]
  hrOnboardings?: any[]
  hrHolidays?: any[]
  hrLeaves?: any[]
  myEodHistory?: any[]
  myEodStreak?: number
  dailyQuickTasks?: QuickTask[]
  todayIST?: string
  allowedViews?: readonly DashboardView[]
  defaultView?: DashboardView
  showViewSwitcher?: boolean
  initialTab?: DashboardView
  contentTabLoaded?: boolean
}

const VIEW_ICONS: Record<DashboardView, React.ComponentType<{ className?: string }>> = {
  ADMIN: ShieldCheck,
  DEVELOPER: Code2,
  CONTENT: FileText,
  ACCOUNTING: Landmark,
}

export function UnifiedDashboardView({
  user,
  announcements = [],
  adminAnnouncements = [],
  myProjects = [],
  allProjects = [],
  taskData,
  allTasks = [],
  assignableEmployees = [],
  todayEODs = [],
  todayTimeTracking = [],
  topContributorData,
  accountingData,
  ledgerlyAccountingData,
  clients = [],
  existingClients = [],
  contentItems = [],
  contentTypes = [],
  contentEmployees = [],
  hrOnboardings = [],
  hrHolidays = [],
  hrLeaves = [],
  myEodHistory = [],
  myEodStreak = 0,
  dailyQuickTasks = [],
  todayIST = '',
  allowedViews,
  defaultView,
  showViewSwitcher,
  initialTab,
  contentTabLoaded = true,
}: UnifiedDashboardViewProps) {
  const dashboardConfig = useMemo(() => getDashboardAccessConfig(user), [user])
  const effectiveAllowedViews = useMemo(
    () =>
      (allowedViews ?? dashboardConfig.allowedViews).filter(
        (view) => view !== 'ACCOUNTING' || canAccessAccounting(user)
      ),
    [allowedViews, dashboardConfig.allowedViews, user]
  )
  const effectiveDefaultView = defaultView ?? dashboardConfig.defaultView
  const effectiveShowSwitcher =
    (showViewSwitcher ?? dashboardConfig.showSwitcher) && effectiveAllowedViews.length > 1

  const isDevHod = Boolean(user.is_hod && user.department?.toLowerCase() === 'development')
  const isHR = user.role === 'HR'
  const isAdmin = user.role === 'Admin'

  const [activeDashboardTab, setActiveDashboardTab] = useState<DashboardView>(() => {
    const candidate = initialTab ?? effectiveDefaultView
    return effectiveAllowedViews.includes(candidate) ? candidate : effectiveDefaultView
  })

  const [lazyContentData, setLazyContentData] = useState<{
    contentItems: ContentItem[]
    contentTypes: ContentType[]
    contentEmployees: AssignableEmployee[]
  } | null>(null)
  const contentFetchInFlightRef = useRef(false)

  const [lazyLedgerlyData, setLazyLedgerlyData] = useState<LedgerlyDashboardPayload | null>(null)
  const accountingFetchInFlightRef = useRef(false)

  const hasContentTabData = contentTabLoaded || lazyContentData !== null
  const hasAccountingTabData = ledgerlyAccountingData !== undefined || lazyLedgerlyData !== null

  const derivedContentEmployees = useMemo(() => {
    if (contentEmployees && contentEmployees.length > 0) return contentEmployees
    if (!assignableEmployees || assignableEmployees.length === 0) return []
    return assignableEmployees.filter((emp) => {
      const dept = (emp.department || '').toLowerCase().trim()
      const status = (emp.employment_status || 'active').toLowerCase().trim()
      const name = (emp.name || (emp as any).employee_name || '').toLowerCase()
      if (status !== 'active') return false
      if (
        name.includes('prachi') ||
        name.includes('thorat') ||
        emp.employee_id === 'EMP-007' ||
        emp.id === 'fc0681ea-c242-4e11-a797-6408af99f4e8'
      ) {
        return false
      }
      return dept === 'content' || dept.includes('content')
    })
  }, [contentEmployees, assignableEmployees])

  const prefetchTabChunk = (viewId: DashboardView) => {
    if (viewId === 'CONTENT') {
      void import('@/components/content-management/ContentManagementView')
    } else if (viewId === 'ACCOUNTING') {
      void import('@/components/accounting/ledgerly/LedgerlyDashboardView')
    } else if (viewId === 'DEVELOPER') {
      if (isAdmin || isDevHod) {
        void import('@/components/dashboard/HodDevelopmentDashboardView')
      }
    }
  }

  useEffect(() => {
    if (activeDashboardTab !== 'CONTENT' || hasContentTabData || contentFetchInFlightRef.current) return
    contentFetchInFlightRef.current = true
    let active = true

    // Preload JS chunk in parallel with data fetch
    void import('@/components/content-management/ContentManagementView')

    const needItems = !isAdmin && contentItems.length === 0
    const needEmployees = derivedContentEmployees.length === 0

    getContentDashboardTabData({ needItems, needEmployees })
      .then((res) => {
        if (!active) return
        if (res.success && res.data) {
          setLazyContentData({
            contentItems: res.data.contentItems ?? contentItems,
            contentTypes: res.data.contentTypes ?? contentTypes,
            contentEmployees: res.data.contentEmployees ?? derivedContentEmployees,
          })
        } else {
          setLazyContentData({
            contentItems,
            contentTypes,
            contentEmployees: derivedContentEmployees,
          })
        }
      })
      .catch(() => {
        if (active) {
          setLazyContentData({
            contentItems,
            contentTypes,
            contentEmployees: derivedContentEmployees,
          })
        }
      })
      .finally(() => {
        contentFetchInFlightRef.current = false
      })

    return () => {
      active = false
    }
  }, [activeDashboardTab, hasContentTabData, isAdmin, contentItems, contentTypes, derivedContentEmployees])

  useEffect(() => {
    if (
      activeDashboardTab !== 'ACCOUNTING' ||
      !canAccessAccounting(user) ||
      hasAccountingTabData ||
      accountingFetchInFlightRef.current
    ) {
      return
    }
    accountingFetchInFlightRef.current = true
    let active = true

    // Preload JS chunk in parallel with data fetch
    void import('@/components/accounting/ledgerly/LedgerlyDashboardView')

    getLedgerlyDashboardPayloadAction()
      .then((res) => {
        if (!active) return
        if (res.success && res.data) {
          setLazyLedgerlyData(res.data)
        } else {
          setLazyLedgerlyData(EMPTY_LEDGERLY_ACCOUNTING_DATA)
        }
      })
      .catch(() => {
        if (active) {
          setLazyLedgerlyData(EMPTY_LEDGERLY_ACCOUNTING_DATA)
        }
      })
      .finally(() => {
        accountingFetchInFlightRef.current = false
      })

    return () => {
      active = false
    }
  }, [activeDashboardTab, user, hasAccountingTabData])

  // Strictly Content Management projects only
  const contentManagementProjects = useMemo(() => {
    const source = allProjects && allProjects.length > 0 ? allProjects : myProjects
    return source.filter((p) => {
      const dept = (p.department || '').toLowerCase()
      return (
        dept.includes('content') ||
        dept.includes('marketing') ||
        ['Agency ERP', 'Constrotrait', 'Construction ERP', 'Maleehouse', 'GIS'].includes(p.name)
      )
    })
  }, [allProjects, myProjects])

  const displayName = user.employee_name || 'Triple S'
  const roleSubtitle = user.role === 'Admin' ? 'System Administrator' : user.role

  const renderTabControls = () => {
    if (!effectiveShowSwitcher || effectiveAllowedViews.length <= 1) {
      return null
    }

    return (
      <div className="flex items-center gap-0.5 glass rounded-lg h-9 p-1 w-full max-w-full overflow-x-auto no-scrollbar lg:w-auto shrink-0">
        {effectiveAllowedViews.map((viewId) => {
          const meta = DASHBOARD_VIEW_META[viewId]
          const Icon = VIEW_ICONS[viewId]
          const isActive = activeDashboardTab === viewId

          return (
            <button
              key={viewId}
              type="button"
              onMouseEnter={() => prefetchTabChunk(viewId)}
              onFocus={() => prefetchTabChunk(viewId)}
              onClick={() => setActiveDashboardTab(viewId)}
              className={cn(
                "flex-none lg:flex-initial shrink-0 flex items-center justify-center gap-1.5 px-3 h-7 text-xs font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap",
                isActive
                  ? "glass-active font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{meta.label}</span>
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Welcome Header (Admin) or Segmented Dashboard View Switcher (when multiple views allowed) */}
      {isAdmin ? (
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <DashboardWelcomeHeader
            name={displayName}
            subtitle={`${roleSubtitle} | Overview for today`}
          />
          {renderTabControls()}
        </div>
      ) : effectiveShowSwitcher ? (
        <div className="p-3 bg-card border border-border rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
              <LayoutDashboard className="w-4 h-4 stroke-[1.75]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-foreground">Enterprise Dashboard Overview</h1>
                <Badge variant="outline" className="text-[10px] text-muted-foreground border-border bg-muted/40">
                  {user.role} {user.is_hod ? '• HOD' : ''}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {effectiveAllowedViews.length === 3
                  ? 'Switch dynamically between Developer tasks, Content Operations, and Financial Intelligence.'
                  : `Switch dynamically between ${effectiveAllowedViews.map((v) => DASHBOARD_VIEW_META[v].label).join(' and ')}.`}
              </p>
            </div>
          </div>
          {renderTabControls()}
        </div>
      ) : null}

      {/* Mobile 2x2 At-a-Glance Actionable KPI Strip (< 768px only, non-Admin) */}
      {!(isAdmin && activeDashboardTab === 'ADMIN') && (
        <MobileDashboardKpiStrip
          userRole={user.role}
          isHod={user.is_hod}
          allTasks={allTasks}
          taskData={taskData}
          allProjects={allProjects}
          myProjects={myProjects}
          announcementsCount={announcements.length}
          pendingLeavesCount={hrLeaves.filter((l: any) => l?.status === 'Pending').length}
        />
      )}

      {/* 0. ADMIN VIEW */}
      {effectiveAllowedViews.includes('ADMIN') && activeDashboardTab === 'ADMIN' && isAdmin && (
        <div className="animate-in fade-in duration-200">
          <AdminDashboardView
            user={user}
            announcements={announcements}
            adminAnnouncements={adminAnnouncements}
            myProjects={myProjects}
            allProjects={allProjects}
            taskData={taskData}
            allTasks={allTasks}
            assignableEmployees={assignableEmployees}
            todayEODs={todayEODs}
            todayTimeTracking={todayTimeTracking}
            topContributorData={topContributorData}
            clients={clients}
            contentItems={contentItems}
            dailyQuickTasks={dailyQuickTasks}
          />
        </div>
      )}

      {/* 1. DEVELOPER / HOD / HR / EMPLOYEE DASHBOARD VIEW */}
      {effectiveAllowedViews.includes('DEVELOPER') && activeDashboardTab === 'DEVELOPER' && (
        isAdmin || isDevHod ? (
          <div className="animate-in fade-in duration-200">
            <HodDevelopmentDashboardView
              user={user}
              projects={allProjects.length > 0 ? allProjects : myProjects}
              tasks={allTasks}
              employees={assignableEmployees}
              dailyQuickTasks={dailyQuickTasks}
              hideHeader={isAdmin}
            />
          </div>
        ) : isHR ? (
          <div className="animate-in fade-in duration-200">
            <HRDashboardView
              user={user}
              employees={assignableEmployees}
              onboardings={hrOnboardings}
              todayEODs={todayEODs}
              leaves={hrLeaves}
              holidays={hrHolidays}
              announcements={adminAnnouncements.length > 0 ? adminAnnouncements : announcements}
              dailyQuickTasks={dailyQuickTasks}
              todayIST={todayIST}
            />
          </div>
        ) : (
          <div className="animate-in fade-in duration-200">
            <EmployeeDashboardView
              user={user}
              announcements={announcements}
              myProjects={myProjects}
              taskData={taskData}
              eodHistory={myEodHistory}
              eodStreak={myEodStreak}
              dailyQuickTasks={dailyQuickTasks}
              todayIST={todayIST}
            />
          </div>
        )
      )}

      {/* 2. CONTENT MANAGEMENT OPERATIONS DASHBOARD */}
      {effectiveAllowedViews.includes('CONTENT') && activeDashboardTab === 'CONTENT' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {!isAdmin && (
            <DashboardWelcomeHeader
              name={displayName}
              subtitle={`${user.is_hod ? 'Head of Content' : roleSubtitle} | Overview for today`}
            />
          )}
          <DashboardDailyQuickTasksCard
            userId={user.id}
            userRole={user.role}
            initialTasks={dailyQuickTasks}
            hideWhenEmpty={isAdmin}
          />
          {!hasContentTabData ? (
            <DashboardRoleSkeleton />
          ) : (
            <ContentManagementView
              initialItems={lazyContentData?.contentItems ?? contentItems ?? []}
              initialTypes={lazyContentData?.contentTypes ?? contentTypes ?? []}
              employees={lazyContentData?.contentEmployees ?? contentEmployees ?? []}
              projects={contentManagementProjects}
              clients={existingClients}
              user={user}
              hideHeader
            />
          )}
        </div>
      )}

      {/* 3. ACCOUNTING & FINANCIAL DASHBOARD */}
      {canAccessAccounting(user) && effectiveAllowedViews.includes('ACCOUNTING') && activeDashboardTab === 'ACCOUNTING' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {!hasAccountingTabData ? (
            <DashboardRoleSkeleton />
          ) : (
            <LedgerlyDashboardView
              initialData={lazyLedgerlyData ?? ledgerlyAccountingData ?? EMPTY_LEDGERLY_ACCOUNTING_DATA}
              userName={displayName}
              hideHeader={isAdmin}
            />
          )}
        </div>
      )}
    </div>
  )
}
