export const dynamic = 'force-dynamic'
export const revalidate = 0
// @ts-nocheck

import { getEODHistory, getApprovedEODCount, EODReport, getAllEODs } from "@/lib/actions/eod"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/server"
import { EODSubmissionForm } from "@/components/eod/EODSubmissionForm"
import { ReviewDashboard } from "@/components/eod/ReviewDashboard"
import { CalendarDays, FileText, ClipboardList } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { countTasks } from "@/lib/utils"
import { formatOfficeHoursAsHHMM, formatMinutesAsHHMM, calculateExtraMinutes, canonicalOfficeHoursToMinutes, getDayOfWeek } from "@/lib/utils/time"
import { extractOffboardingDate } from "@/lib/utils/attendance-builder"
import { RecentEODLogs } from "@/components/eod/RecentEODLogs"
import { BranchSelectorClient } from "@/components/eod/BranchSelectorClient"
import { EodTabsClient } from "@/components/eod/EodTabsClient"
import { EodMonthlyPdfDownload } from "@/components/eod/EodMonthlyPdfDownload"
import { EodSwapRequestsPanel } from "@/components/eod/EodSwapRequestsPanel"
import { getEodSwapRequests, getEligibleMissedEodDates } from "@/lib/actions/eod-swap"
import { requireRole } from '@/lib/auth'
import { headers } from 'next/headers'
import { isMobileSubmissionDevice } from '@/lib/utils/device-parser'
import { getTodaySyncedQuickTasksForEODAction } from '@/lib/actions/quick-tasks'
import { getTodayISTDateString } from '@/lib/utils/eod-quick-tasks'

interface PageProps {
  searchParams?: Promise<{ tab?: string; branch?: string }>
}

export const metadata = {
  title: 'EOD Reports | TripleS ERP',
  description: 'Submit daily end-of-day reports and review team task completions',
}

export default async function EODPage({ searchParams }: PageProps) {
  const authUser = await requireRole('/eod')
  const supabase = await createClient()

  // Look up employee onboarding record
  let user: any = { id: '', first_name: '', last_name: '', employee_id_number: '', employment_type: null }
  if (authUser.employee_id) {
    const { data } = await supabase
      .from('employee_onboarding')
      .select('id, first_name, last_name, employee_id_number, department, designation, employment_type')
      .eq('employee_id_number', authUser.employee_id)
      .single()
    if (data) user = data
  }

  const isSuperAdmin = authUser.role === 'Admin'
  const canReview = authUser.role === 'Admin' || authUser.role === 'HR'
  const isMobileRestricted = isMobileSubmissionDevice(await headers()).blocked

  const params = searchParams ? await searchParams : {}
  const requestedTab = params?.tab
  const activeTab =
    requestedTab === 'swap-requests'
      ? 'swap-requests'
      : canReview
        ? requestedTab === 'submit' && !isSuperAdmin
          ? 'submit'
          : 'review'
        : 'submit'
  const selectedBranch = params?.branch || 'all'

  const swapRequestsRes = await getEodSwapRequests({ status: 'All' }).catch(() => ({ success: false, data: [] }))
  const initialSwapRequests = swapRequestsRes.success && Array.isArray(swapRequestsRes.data) ? swapRequestsRes.data : []
  const pendingSwapCount = initialSwapRequests.filter((r) => r.status === 'Pending').length

  const eligibleSwapDatesRes =
    activeTab === 'swap-requests' && !isSuperAdmin
      ? await getEligibleMissedEodDates().catch(() => ({ success: false, data: [] }))
      : { success: true, data: [] }
  const initialEligibleSwapDates =
    eligibleSwapDatesRes.success && Array.isArray(eligibleSwapDatesRes.data) ? eligibleSwapDatesRes.data : []

  let activeBranches: { id: string; name: string }[] = []
  if (isSuperAdmin) {
    activeBranches = [{ id: "branch-1", name: "Main Branch" }]
  }

  type EmployeeOption = { id: string; first_name: string; last_name: string; employee_id: string; employment_type?: string | null }
  type EODWithEmployee = EODReport & { profiles: EmployeeOption | null }

  let history: EODReport[] = []
  let approvedEodsCount = 0
  let todayEOD: EODReport | undefined
  let tasksCompleted = 0
  let hoursLogged = 0
  let allEmployees: EmployeeOption[] = []
  let allEODs: EODWithEmployee[] = []
  let todayReportsCount = 0
  let paidHolidayDates: string[] = []
  let todaySummaryExtraMinutes = 0
  let initialSyncedQuickTasks: string[] = []

  // 1. Fetch data for Submit view (Employee, Manager, or HR on submit tab)
  if (activeTab === 'submit') {
    const roleCtx = authUser.role === 'HR' ? 'HR' : 'Employee'
    const targetUserId = authUser.id
    const todayStr = getTodayISTDateString()
    const [{ data: h }, { count: approvedCount }, { data: holidayRows }, syncedRes] = await Promise.all([
      getEODHistory(targetUserId, roleCtx),
      getApprovedEODCount(targetUserId, roleCtx),
      supabase
        .from('holidays')
        .select('date, holiday_type')
        .eq('holiday_type', 'Paid Holiday'),
      getTodaySyncedQuickTasksForEODAction(targetUserId, todayStr),
    ])
    history = (h || []) as EODReport[]
    approvedEodsCount = approvedCount || 0
    paidHolidayDates = (holidayRows || []).map((row: any) => row.date).filter(Boolean)
    initialSyncedQuickTasks =
      syncedRes?.success && Array.isArray(syncedRes.data)
        ? syncedRes.data.map((t) => t.task_text).filter(Boolean)
        : []

    todayEOD = history.find((report) => report.report_date === todayStr)

    tasksCompleted = todayEOD ? countTasks(todayEOD.tasks_accomplished) : 0
    hoursLogged = todayEOD ? todayEOD.office_hours : 0

    if (todayEOD) {
      const workedMins = canonicalOfficeHoursToMinutes(Number(hoursLogged))
      const isSun = getDayOfWeek(todayStr) === 0
      const isPaidHol = paidHolidayDates.includes(todayStr)
      const ctx = isSun ? 'sunday' : isPaidHol ? 'paid_holiday' : 'normal'
      todaySummaryExtraMinutes = calculateExtraMinutes(workedMins, ctx, user.employment_type)
    }
  }

  // 2. Fetch data for Review view (Admin and HR)
  if (activeTab === 'review' && canReview) {
    const adminSupa = await createAdminClient()
    const [{ data: emps }, { data: obList }] = await Promise.all([
      adminSupa
        .from('profiles')
        .select('id, first_name, last_name, employee_id, deactivated_at, is_active')
        .neq('role', 'SUPER_ADMIN')
        .neq('role', 'Admin')
        .neq('first_name', 'admin'),
      adminSupa
        .from('employee_onboarding')
        .select('employee_id_number, employment_status, deactivated_at, notes, updated_at')
    ])

    const offboardingDateByEmpNum = new Map<string, string | null>()
    const inactiveEmpNums = new Set<string>()
    ;(obList || []).forEach((o: any) => {
      if (o.employee_id_number) {
        offboardingDateByEmpNum.set(o.employee_id_number, extractOffboardingDate(o))
        const st = (o.employment_status || '').trim().toLowerCase()
        if (st === 'inactive' || st === 'terminated' || st === 'offboarded' || st === 'resigned') {
          inactiveEmpNums.add(o.employee_id_number)
        }
      }
    })

    const candidateEmployees = ((emps || []) as EmployeeOption[]).filter((emp) => {
      const name = `${emp.first_name || ''} ${emp.last_name || ''}`.trim().toLowerCase()
      return name !== 'raviraj ravi' && name !== 'michael smith'
    })

    const empOffboardDateByProfileId = new Map<string, string | null>()
    candidateEmployees.forEach((emp: any) => {
      const offDate =
        (emp.employee_id ? offboardingDateByEmpNum.get(emp.employee_id) : null) ||
        (emp.deactivated_at ? String(emp.deactivated_at).split('T')[0] : null)
      empOffboardDateByProfileId.set(emp.id, offDate || null)
    })

    const filter = isSuperAdmin ? undefined : 'Employee'
    const { data: eods } = await getAllEODs({
      branchId: selectedBranch,
      roleContextFilter: filter as any,
      includeInactive: true,
      startDate: 'all',
    })

    // Retain all EOD reports submitted on or before the employee's offboarding date
    const candidateIdSet = new Set(candidateEmployees.map((e) => e.id))
    allEODs = ((eods || []) as unknown as EODWithEmployee[]).filter((report) => {
      if (!report.employee_id || !candidateIdSet.has(report.employee_id)) return false
      const offDate = empOffboardDateByProfileId.get(report.employee_id)
      if (offDate && report.report_date && report.report_date > offDate) return false
      return true
    })

    allEmployees = candidateEmployees.filter((emp: any) => {
      const isOffboarded =
        Boolean(empOffboardDateByProfileId.get(emp.id)) ||
        emp?.is_active === false ||
        Boolean(emp?.employee_id && inactiveEmpNums.has(emp.employee_id))
      return !isOffboarded
    })

    const todayStr2 = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
    todayReportsCount = allEODs.filter((e) => e.report_date === todayStr2).length
  }

  const tabsElement = (
    <EodTabsClient
      activeTab={activeTab}
      canReview={canReview}
      isSuperAdmin={isSuperAdmin}
      pendingSwapCount={pendingSwapCount}
    />
  )

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto">
      {/* Top-level EOD Reports header is rendered for Submit view only */}
      {activeTab === 'submit' && (
        <PageHeader
          title="EOD Reports"
          subtitle={
            canReview
              ? 'Team daily reports and updates'
              : 'Daily end-of-day task summary'
          }
          icon={ClipboardList}
          actions={
            <div className="glass-active px-4 h-9 rounded-xl font-semibold flex items-center gap-2 whitespace-nowrap text-xs sm:text-sm">
              Current Streak: {approvedEodsCount} days 🔥
            </div>
          }
        />
      )}

      {activeTab === 'swap-requests' ? (
        <EodSwapRequestsPanel
          initialRequests={initialSwapRequests}
          initialEligibleDates={initialEligibleSwapDates}
          employees={allEmployees}
          canReview={canReview}
          isSuperAdmin={isSuperAdmin}
          currentUserId={authUser.id}
          isMobileDevice={isMobileRestricted}
          roleContext={authUser.role === 'HR' ? 'HR' : 'Employee'}
          tabs={tabsElement}
          branchSelector={isSuperAdmin ? <BranchSelectorClient branches={activeBranches} /> : null}
        />
      ) : activeTab === 'review' && canReview ? (
        <ReviewDashboard
          initialEods={allEODs}
          employees={allEmployees}
          showHeader={true}
          title={!isSuperAdmin ? "EOD Reports" : "Review EOD"}
          subtitle={
            !isSuperAdmin
              ? "Team daily reports and updates"
              : "Employee end-of-day report reviews"
          }
          tabs={tabsElement}
          todayReportsCount={todayReportsCount}
          showTodayKpi={isSuperAdmin}
          branchSelector={isSuperAdmin ? <BranchSelectorClient branches={activeBranches} /> : null}
          reviewEodButton={null}
        />
      ) : (
        <div className="max-w-[1280px] mx-auto space-y-4 w-full">
          {/* Action bar placed below the page header for clean spacing */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            {tabsElement}
            <EodMonthlyPdfDownload
              employeeId={authUser.id}
              employee={{
                first_name: user.first_name || authUser.employee_name || '',
                last_name: user.last_name || '',
                employee_id: user.employee_id_number || authUser.employee_id || '',
                department: user.department || 'General',
                designation: user.designation || '',
              }}
            />
          </div>

          {/* Form */}
          <div className="bg-card text-card-foreground border-border rounded-2xl border shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-border bg-muted/30 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-card/80 shadow-sm flex items-center justify-center border border-border/50">
                  <FileText className="w-4 h-4 text-foreground/80" />
                </div>
                <h2 className="text-lg font-bold text-foreground">Today's EOD</h2>
              </div>
              <div className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground bg-card/50 px-3 py-1.5 rounded-md border border-border/40">
                <CalendarDays className="w-3.5 h-3.5 opacity-70" />
                {new Intl.DateTimeFormat('en-IN', {
                  weekday: 'short',
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  timeZone: 'Asia/Kolkata',
                }).format(new Date())}
              </div>
            </div>
            <EODSubmissionForm
              employeeId={authUser.id}
              canEditDate={false}
              canManage={false}
              employeeName={`${user.first_name || authUser.employee_name || ''} ${user.last_name || ''}`.trim()}
              employeeStringId={user.employee_id_number || authUser.employee_id || ''}
              employmentType={user.employment_type || null}
              paidHolidayDates={paidHolidayDates}
              initialSyncedQuickTasks={initialSyncedQuickTasks}
              isMobileDevice={isMobileRestricted}
            />
          </div>

          {/* Today's Summary */}
          <div>
            <h3 className="text-lg font-bold text-foreground mb-4 pl-1">Today's Summary</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl border border-border bg-card text-card-foreground shadow-sm flex flex-col justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Tasks Completed
                </span>
                <div className="text-2xl font-bold text-foreground">{tasksCompleted}</div>
              </div>
              <div className="p-4 rounded-xl border border-border bg-card text-card-foreground shadow-sm flex flex-col justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Hours Logged
                </span>
                <div className="text-2xl font-bold text-foreground">
                  {todayEOD ? formatOfficeHoursAsHHMM(Number(hoursLogged)) : '0.00'}
                </div>
              </div>
              <div className="p-4 rounded-xl border border-border bg-card text-card-foreground shadow-sm flex flex-col justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Today's Work Duration
                </span>
                <div className="text-2xl font-bold text-foreground">
                  {todayEOD ? formatOfficeHoursAsHHMM(Number(hoursLogged)) : '0.00'}
                </div>
              </div>
              <div className="p-4 rounded-xl border border-border bg-card text-card-foreground shadow-sm flex flex-col justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Extra Hours
                </span>
                <div className="text-2xl font-bold text-foreground">
                  {todayEOD && todaySummaryExtraMinutes > 0
                    ? formatMinutesAsHHMM(todaySummaryExtraMinutes)
                    : '0.00'}
                </div>
              </div>
            </div>
          </div>

          {/* Recent EOD Reports */}
          <div>
            <RecentEODLogs
              history={history}
              user={{
                first_name: user.first_name || authUser.employee_name || '',
                last_name: user.last_name || '',
                employee_id: user.employee_id_number || authUser.employee_id || '',
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
