'use server'

import { getCurrentUser, type AuthUser } from '@/lib/auth'
import {
  type DashboardView,
  EMPTY_ACCOUNTING_DATA,
  getDashboardAccessConfig,
  isDashboardViewBlocked,
} from '@/config/dashboard'
import { getDashboardAnnouncements, getAnnouncements } from '@/lib/actions/announcements'
import { getMyTasks, getTasks } from '@/lib/actions/tasks'
import { getMyProjects, getProjects } from '@/lib/actions/projects'
import { getTopContributorData } from '@/lib/actions/top-contributor'
import { getAccountingDashboardData } from '@/lib/actions/accounting'
import { getClients } from '@/lib/actions/clients'
import { getAssignableEmployees } from '@/lib/actions/team'
import { getAllEODs, getEODHistory, getEODStreak } from '@/lib/actions/eod'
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

export interface DashboardViewResponse {
  success: boolean
  status: number
  view?: DashboardView
  allowedViews?: readonly DashboardView[]
  data?: Record<string, unknown>
  error?: string
}

/**
 * Server-side data loader for a specific dashboard view.
 * Enforces role -> allowed dashboards restrictions and returns 403 when blocked.
 */
export async function loadDashboardViewDataForUser(
  user: AuthUser,
  requestedView?: DashboardView
): Promise<DashboardViewResponse> {
  const config = getDashboardAccessConfig(user)
  const targetView = requestedView ?? config.defaultView

  if (isDashboardViewBlocked(user, targetView)) {
    return {
      success: false,
      status: 403,
      error: `Forbidden: Your role does not have access to the ${targetView} dashboard view.`,
    }
  }

  if (targetView === 'ACCOUNTING') {
    const [accountingRes, clientsRes] = await Promise.all([
      getAccountingDashboardData(),
      getClients().catch(() => ({ success: false, data: [] })),
    ])

    if (!accountingRes.success && accountingRes.status === 403) {
      return {
        success: false,
        status: 403,
        error: accountingRes.error || 'Forbidden: Accounting dashboard access restricted.',
      }
    }

    const existingClients = (clientsRes.data || []).map((c: any) => ({
      id: c.id,
      name: c.name,
    }))

    return {
      success: true,
      status: 200,
      view: 'ACCOUNTING',
      allowedViews: config.allowedViews,
      data: {
        accountingData: accountingRes.data || EMPTY_ACCOUNTING_DATA,
        existingClients,
      },
    }
  }

  if (targetView === 'CONTENT') {
    const [itemsRes, typesRes, employeesRes, projectsRes, myProjectsRes, clientsRes] = await Promise.all([
      getContentItems().catch(() => ({ success: false, data: [] })),
      getContentTypes().catch(() => ({ success: false, data: [] })),
      getContentEmployees().catch(() => ({ success: false, data: [] })),
      getProjects().catch(() => ({ success: false, data: [] })),
      getMyProjects().catch(() => ({ success: false, data: [] })),
      getClients().catch(() => ({ success: false, data: [] })),
    ])

    return {
      success: true,
      status: 200,
      view: 'CONTENT',
      allowedViews: config.allowedViews,
      data: {
        contentItems: itemsRes.data || [],
        contentTypes: typesRes.data || [],
        contentEmployees: employeesRes.data || [],
        allProjects: projectsRes.data || [],
        myProjects: myProjectsRes.data || [],
        existingClients: (clientsRes.data || []).map((c: any) => ({ id: c.id, name: c.name })),
      },
    }
  }

  // DEVELOPER view
  const isAdmin = user.role === 'Admin'
  const isHR = user.role === 'HR'
  const isDevHod = Boolean(user.is_hod && user.department?.toLowerCase() === 'development')
  const canViewOrgTasksAndTeam = isAdmin || isDevHod || isHR
  const canViewEodAndAnnouncements = isAdmin || isHR
  const isNormalEmployee = !isAdmin && !isHR && !isDevHod
  const todayIST = getISTDateString()

  const [
    announcementsRes,
    myTasksRes,
    myProjectsRes,
    topContributorRes,
    clientsRes,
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
    dailyQuickTasksRes,
  ] = await Promise.all([
    getDashboardAnnouncements(),
    getMyTasks(),
    getMyProjects(),
    isAdmin ? getTopContributorData() : Promise.resolve(null),
    getClients().catch(() => ({ success: false, data: [] })),
    getProjects().catch(() => ({ success: false, data: [] })),
    canViewOrgTasksAndTeam ? getAssignableEmployees().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    isAdmin || isDevHod ? getTasks().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    canViewEodAndAnnouncements ? getAllEODs({ startDate: todayIST, endDate: todayIST, page: 1, limit: 200 }).catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    canViewEodAndAnnouncements ? getAnnouncements().catch(() => []) : Promise.resolve([]),
    isHR ? getEmployees().catch(() => []) : Promise.resolve([]),
    isHR ? getHolidaysAction().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    isHR
      ? (async () => {
          const supabase = await createClient()
          return supabase
            .from('leave_requests')
            .select(`
              id, employee_id, leave_type, start_date, end_date, is_half_day, status, reason, created_at,
              employee:employee_onboarding!leave_requests_employee_id_fkey(first_name, last_name, email, department, profile_photo)
            `)
            .order('start_date', { ascending: false })
            .limit(200)
        })().catch(() => ({ data: [] }))
      : Promise.resolve({ data: [] }),
    isNormalEmployee ? getEODHistory(user.id).catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    isNormalEmployee ? getEODStreak(user.id).catch(() => ({ success: false, streak: 0 })) : Promise.resolve({ success: false, streak: 0 }),
    getDashboardDailyQuickTasksAction(user.id).catch(() => ({ success: false, data: [] })),
  ])

  const publishedAdminAnnouncements = canViewEodAndAnnouncements
    ? (allAnnouncementsRes || []).filter((a: any) => a.status === 'published')
    : []

  return {
    success: true,
    status: 200,
    view: 'DEVELOPER',
    allowedViews: config.allowedViews,
    data: {
      announcements: announcementsRes.announcements,
      adminAnnouncements: publishedAdminAnnouncements,
      myProjects: myProjectsRes.data || [],
      allProjects: allProjectsRes.data || [],
      taskData: myTasksRes.data,
      allTasks: allTasksRes.data || [],
      assignableEmployees: assignableEmployeesRes.data || [],
      todayEODs: todayEODsRes.data || [],
      topContributorData: topContributorRes?.data,
      clients: clientsRes.data || [],
      hrOnboardings: hrOnboardingsRes || [],
      hrHolidays: hrHolidaysRes.data || [],
      hrLeaves: (hrLeavesRes as any)?.data || [],
      myEodHistory: (myEodHistoryRes as any)?.data || [],
      myEodStreak: (myEodStreakRes as any)?.streak || 0,
      dailyQuickTasks: dailyQuickTasksRes?.data || [],
      todayIST,
    },
  }
}

/**
 * Server action for fetching dashboard data for a requested view.
 * Enforces authentication and role-based dashboard restrictions (403 on blocked views).
 */
export async function getDashboardDataAction(
  requestedView?: DashboardView
): Promise<DashboardViewResponse> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, status: 401, error: 'Authentication required' }
  }
  return loadDashboardViewDataForUser(user, requestedView)
}
