'use client'

import React, { useState, useMemo } from 'react'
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
import type { LedgerlyDashboardPayload } from '@/lib/actions/ledgerly-accounting'
import { PageHeader } from '@/components/PageHeader'
import { DashboardAnnouncementReader } from '@/components/announcements/DashboardAnnouncementReader'
import { DashboardMyTasks } from '@/components/dashboard/DashboardMyTasks'
import { DashboardMyProjects } from '@/components/dashboard/DashboardMyProjects'
import { AdminDashboardView, type DashboardTimeTrackingSummary } from '@/components/dashboard/AdminDashboardView'
import { HodDevelopmentDashboardView } from '@/components/dashboard/HodDevelopmentDashboardView'
import { HRDashboardView } from '@/components/dashboard/HRDashboardView'
import { EmployeeDashboardView } from '@/components/dashboard/EmployeeDashboardView'
import { DashboardWelcomeHeader } from '@/components/dashboard/DashboardWelcomeHeader'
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
  todayIST?: string
  allowedViews?: readonly DashboardView[]
  defaultView?: DashboardView
  showViewSwitcher?: boolean
  initialTab?: DashboardView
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
  todayIST = '',
  allowedViews,
  defaultView,
  showViewSwitcher,
  initialTab,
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
      <div className="flex items-center glass rounded-xl p-1 w-full lg:w-auto shrink-0">
        {effectiveAllowedViews.map((viewId) => {
          const meta = DASHBOARD_VIEW_META[viewId]
          const Icon = VIEW_ICONS[viewId]
          const isActive = activeDashboardTab === viewId

          return (
            <button
              key={viewId}
              type="button"
              onClick={() => setActiveDashboardTab(viewId)}
              className={cn(
                "flex-1 lg:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap",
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
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-primary/10 rounded-xl border border-primary/20 text-primary">
              <LayoutDashboard className="w-5 h-5" />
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
          <ContentManagementView
            initialItems={contentItems || []}
            initialTypes={contentTypes || []}
            employees={contentEmployees || []}
            projects={contentManagementProjects}
            clients={existingClients}
            user={user}
            hideHeader
          />
        </div>
      )}

      {/* 3. ACCOUNTING & FINANCIAL DASHBOARD */}
      {canAccessAccounting(user) && effectiveAllowedViews.includes('ACCOUNTING') && activeDashboardTab === 'ACCOUNTING' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <LedgerlyDashboardView
            initialData={ledgerlyAccountingData || EMPTY_LEDGERLY_ACCOUNTING_DATA}
            userName={displayName}
            hideHeader={isAdmin}
          />
        </div>
      )}
    </div>
  )
}
