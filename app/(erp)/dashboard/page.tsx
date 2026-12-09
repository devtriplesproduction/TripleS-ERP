import { forbidden } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import {
  canAccessDashboardView,
  EMPTY_ACCOUNTING_DATA,
  getDashboardAccessConfig,
  isDashboardViewBlocked,
  parseRequestedDashboardView,
} from '@/config/dashboard'
import { canAccessAccounting } from '@/config/rbac'
import { getDashboardAnnouncements, getAnnouncements } from '@/lib/actions/announcements'
import { getMyTasks, getTasks } from '@/lib/actions/tasks'
import { getMyProjects, getProjects } from '@/lib/actions/projects'
import { getTopContributorData } from '@/lib/actions/top-contributor'
import { getAccountingDashboardData } from '@/lib/actions/accounting'
import { getLedgerlyDashboardPayloadAction } from '@/lib/actions/ledgerly-accounting'
import { getClients } from '@/lib/actions/clients'
import { getAssignableEmployees } from '@/lib/actions/team'
import { getAllEODs, getEODHistory, getEODStreak } from '@/lib/actions/eod'
import { getTimeTrackingDashboardData } from '@/lib/actions/time-tracking'
import { getEmployees } from '@/lib/actions/onboarding'
import { getDashboardDailyQuickTasksAction } from '@/lib/actions/quick-tasks'
import { getHolidaysAction } from '@/actions/holiday.actions'
import { createClient } from '@/lib/supabase/server'
import { getISTDateString } from '@/lib/utils/time'
import {
  getContentItems,
  getContentTypes,
  getContentEmployees,
} from '@/lib/actions/content-management'
import { UnifiedDashboardView } from '@/components/dashboard/UnifiedDashboardView'

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>
} = {}) {
  const user = await requireRole('/dashboard')
  const dashboardConfig = getDashboardAccessConfig(user)
  const resolvedSearchParams = searchParams ? await searchParams : undefined
  const requestedView = parseRequestedDashboardView(resolvedSearchParams)

  if (requestedView && requestedView !== 'INVALID' && isDashboardViewBlocked(user, requestedView)) {
    forbidden()
  }

  const initialTab =
    requestedView && requestedView !== 'INVALID' && canAccessDashboardView(user, requestedView)
      ? requestedView
      : dashboardConfig.defaultView

  const isAdmin = user.role === 'Admin'
  const isHR = user.role === 'HR'
  const isDevHod = Boolean(user.is_hod && user.department?.toLowerCase() === 'development')
  const isContentHod = Boolean(user.is_hod && user.department?.toLowerCase() === 'content')
  const isContentDept = Boolean(user.department?.toLowerCase() === 'content')
  const canFetchDeveloper = !isDashboardViewBlocked(user, 'DEVELOPER')
  const canFetchAccounting = canAccessAccounting(user) && !isDashboardViewBlocked(user, 'ACCOUNTING')
  const canAccessContent =
    canAccessDashboardView(user, 'CONTENT') &&
    (isAdmin || user.role === 'Manager' || isContentHod || isContentDept)
  const canViewOrgTasksAndTeam = canFetchDeveloper && (isAdmin || isDevHod || isHR)
  const canViewEodAndAnnouncements = canFetchDeveloper && (isAdmin || isHR)
  const isNormalEmployee = canFetchDeveloper && !isAdmin && !isHR && !isDevHod
  const todayIST = getISTDateString()

  const shouldLoadContentItems =
    canAccessContent && (initialTab === 'CONTENT' || (initialTab === 'ADMIN' && isAdmin))
  const shouldLoadContentMeta = canAccessContent && initialTab === 'CONTENT'
  const shouldLoadAccounting = canFetchAccounting && initialTab === 'ACCOUNTING'

  const supabase = canFetchDeveloper && isHR ? await createClient() : null

  const [
    announcementsRes,
    myTasksRes,
    myProjectsRes,
    topContributorRes,
    accountingRes,
    clientsRes,
    contentItemsRes,
    contentTypesRes,
    contentEmployeesRes,
    allProjectsRes,
    assignableEmployeesRes,
    allTasksRes,
    todayEODsRes,
    allAnnouncementsRes,
    hrOnboardingsRes,
    hrHolidaysRes,
    hrLeavesRes,
    myEodHistoryRes,
    myEodStreakRes,
    todayTimeTrackingRes,
    ledgerlyAccountingRes,
    dailyQuickTasksRes,
  ] = await Promise.all([
    canFetchDeveloper ? getDashboardAnnouncements() : Promise.resolve({ announcements: [] }),
    canFetchDeveloper ? getMyTasks() : Promise.resolve({ success: false, data: null }),
    getMyProjects(),
    canFetchDeveloper && isAdmin ? getTopContributorData() : Promise.resolve(null),
    shouldLoadAccounting
      ? getAccountingDashboardData().catch(() => ({ success: false, data: undefined }))
      : Promise.resolve({ success: false, data: undefined }),
    getClients().catch(() => ({ success: false, data: [] })),
    shouldLoadContentItems ? getContentItems().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    shouldLoadContentMeta ? getContentTypes().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    shouldLoadContentMeta ? getContentEmployees().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    getProjects().catch(() => ({ success: false, data: [] })),
    canViewOrgTasksAndTeam ? getAssignableEmployees().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    canFetchDeveloper && (isAdmin || isDevHod) ? getTasks().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    canViewEodAndAnnouncements ? getAllEODs({ startDate: todayIST, endDate: todayIST, page: 1, limit: 200 }).catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    canViewEodAndAnnouncements ? getAnnouncements().catch(() => []) : Promise.resolve([]),
    canFetchDeveloper && isHR ? getEmployees().catch(() => []) : Promise.resolve([]),
    canFetchDeveloper && isHR ? getHolidaysAction().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    canFetchDeveloper && isHR && supabase
      ? Promise.resolve(
          supabase
            .from('leave_requests')
            .select(`
              *,
              employee:employee_onboarding!leave_requests_employee_id_fkey(first_name, last_name, email, department, profile_photo)
            `)
            .order('start_date', { ascending: false })
        ).catch(() => ({ data: [] }))
      : Promise.resolve({ data: [] }),
    isNormalEmployee ? getEODHistory(user.id).catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    isNormalEmployee ? getEODStreak(user.id).catch(() => ({ success: false, streak: 0 })) : Promise.resolve({ success: false, streak: 0 }),
    canFetchDeveloper && isAdmin
      ? getTimeTrackingDashboardData({ date: todayIST }).catch(() => ({ success: false, employees: [] }))
      : Promise.resolve({ success: false, employees: [] }),
    shouldLoadAccounting
      ? getLedgerlyDashboardPayloadAction().catch(() => ({ success: false, data: undefined }))
      : Promise.resolve({ success: false, data: undefined }),
    getDashboardDailyQuickTasksAction(user.id).catch(() => ({ success: false, data: [] })),
  ])

  const { announcements } = announcementsRes
  const publishedAdminAnnouncements = canViewEodAndAnnouncements
    ? (allAnnouncementsRes || []).filter((a: any) => a.status === 'published')
    : []
  const taskData = myTasksRes.data
  const myProjects = myProjectsRes.data || []
  const allProjects = allProjectsRes?.data || []
  const topContributorData = topContributorRes?.data
  const clients = clientsRes?.data || []

  const accountingData = shouldLoadAccounting && accountingRes?.data ? accountingRes.data : EMPTY_ACCOUNTING_DATA
  const ledgerlyAccountingData = shouldLoadAccounting
    ? ledgerlyAccountingRes?.data || {
        financials: { revenue: 0, expenses: 0, netProfit: 0, margin: 0 },
        performanceTrend: [],
        receivables: [],
        payables: [],
        recentTransactions: [],
        clients: [],
      }
    : undefined

  const existingClients = clients.map((c: any) => ({
    id: c.id,
    name: c.name,
  }))

  const todayTimeTracking = (todayTimeTrackingRes?.employees || []).map((emp: any) => ({
    id: emp.id,
    status: emp.status || 'Not Started',
    clockInTime: emp.clockInTime || '--',
    clockOutTime: emp.clockOutTime || '--',
    workedHours: emp.workedHours || '0h 00m',
    activeHours: emp.activeHours || '0h 00m',
    meetingCount: Number(emp.meetingCount || 0),
    totalMeetingHours: emp.totalMeetingHours || '0h 00m',
  }))

  return (
    <UnifiedDashboardView
      user={user}
      announcements={announcements}
      adminAnnouncements={publishedAdminAnnouncements}
      myProjects={myProjects}
      allProjects={allProjects}
      taskData={taskData}
      allTasks={allTasksRes?.data || []}
      assignableEmployees={assignableEmployeesRes?.data || []}
      todayEODs={todayEODsRes?.data || []}
      todayTimeTracking={todayTimeTracking}
      topContributorData={topContributorData}
      accountingData={accountingData}
      ledgerlyAccountingData={ledgerlyAccountingData}
      clients={clients}
      existingClients={existingClients}
      contentItems={contentItemsRes?.data || []}
      contentTypes={contentTypesRes?.data || []}
      contentEmployees={contentEmployeesRes?.data || []}
      hrOnboardings={hrOnboardingsRes || []}
      hrHolidays={hrHolidaysRes?.data || []}
      hrLeaves={(hrLeavesRes as any)?.data || []}
      myEodHistory={(myEodHistoryRes as any)?.data || []}
      myEodStreak={(myEodStreakRes as any)?.streak || 0}
      dailyQuickTasks={dailyQuickTasksRes?.data || []}
      todayIST={todayIST}
      allowedViews={dashboardConfig.allowedViews}
      defaultView={dashboardConfig.defaultView}
      showViewSwitcher={dashboardConfig.showSwitcher}
      initialTab={initialTab}
      contentTabLoaded={shouldLoadContentMeta}
    />
  )
}
