import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import type { AuthUser } from '@/lib/auth'
import { canAccessAccounting, canAccessSales } from '@/config/rbac'
import { isDashboardViewBlocked } from '@/config/dashboard'
import { isAdminRole, normalizeDepartmentKey } from '@/config/departments'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { getISTDateString, getWorkPolicy } from '@/lib/utils/time'
import { buildDeadlineItems, formatDeadlineCountdown } from '@/lib/utils/deadlines'
import { getMyTasks, getTasks } from '@/lib/actions/tasks'
import { getMyProjects, getProjects } from '@/lib/actions/projects'
import { getEmployeeAttendance } from '@/lib/actions/attendance'
import { calculateAttendanceSummary } from '@/lib/utils/attendance-summary'
import { getCompOffBalance, getCompOffOverview, getCompOffSettlementSummaryAction } from '@/lib/actions/compoff'
import { resolveEmployeeOnboardingId } from '@/actions/leave.actions'
import { getMyMonthlyPayrollAction, getMonthlyPayrollAction } from '@/lib/actions/payroll'
import { getEODHistory, getEODStreak, getPendingEODs, getAllEODs } from '@/lib/actions/eod'
import { createQuickTasksAction, getQuickTasksAction } from '@/lib/actions/quick-tasks'
import { createReminderAction } from '@/lib/actions/reminders'
import { getMyUpscalingItemsAction, getOrganizationUpscalingAuditAction } from '@/lib/actions/upscaling'
import { getDashboardAnnouncements } from '@/lib/actions/announcements'
import { getHolidaysAction } from '@/actions/holiday.actions'
import { getTimeTrackingDashboardData } from '@/lib/actions/time-tracking'
import { getLedgerlyDashboardPayloadAction, getLedgerlyServicesAction } from '@/lib/actions/ledgerly-accounting'
import {
  getAccountingDashboardData,
  getBankAccounts,
  getExpenseRecords,
  getIncomeRecords,
  getReceivables,
  getRetainerContracts,
  getVendors,
} from '@/lib/actions/accounting'
import { getInvoices, getPaymentReceipts, getQuotations } from '@/lib/actions/accounting-documents'
import { getCampaignsListAction } from '@/lib/actions/accounting-campaigns'
import { getPettyCashDataAction } from '@/lib/actions/accounting-petty-cash'
import { getLoansDataAction } from '@/lib/actions/accounting-loans'
import { getInvestmentsDataAction } from '@/lib/actions/accounting-investments'
import { getTermsTemplatesAction } from '@/lib/actions/accounting-terms'
import { getMeetingsAction, getNavbarUpcomingMeetingsAction } from '@/lib/actions/meetings'
import { getErpTicketsAction } from '@/lib/actions/support-tickets'
import { getSalesLeadsAction, getSalesReportDataAction } from '@/lib/actions/sales'
import { getClients } from '@/lib/actions/clients'
import { getContentItems } from '@/lib/actions/content-management'
import { getPersonalNotesAction } from '@/lib/actions/notes'
import { getEmployeeAuditLogs } from '@/lib/actions/security-audit'

function getCurrentISTYearMonth(): { year: number; month: number; todayIST: string } {
  const todayIST = getISTDateString()
  const [y, m] = todayIST.split('-').map(Number)
  return { year: y, month: m, todayIST }
}

function summarizeTask(t: any) {
  return {
    id: t.id,
    title: t.title,
    project_name: t.project_name || t.project?.name || null,
    priority: t.priority || null,
    status: t.status || null,
    due_date: t.due_date || null,
    estimated_hours: t.estimated_hours ?? null,
  }
}

function toSafeError(err: unknown, fallback: string): { error: string } {
  if (err instanceof Error && err.message) {
    return { error: err.message }
  }
  return { error: fallback }
}

function stripHtmlText(html?: string | null, maxLen = 300): string {
  if (!html) return ''
  const clean = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1).trimEnd()}…`
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i)
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1])
      prev = temp
    }
  }
  return dp[n]
}

/**
 * Typo-tolerant fuzzy matcher: matches exact substrings, collapsed alphanumeric
 * strings, and word-level Levenshtein distance <= 2 (e.g. "calcuation" -> "Calculation").
 */
function fuzzyMatchesText(haystack: string, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const h = haystack.toLowerCase()
  if (h.includes(q)) return true

  const norm = (s: string) => s.replace(/[^a-z0-9]/g, '')
  const hNorm = norm(h)
  const qNorm = norm(q)
  if (qNorm && hNorm.includes(qNorm)) return true

  const qWords = q
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2)
  const hWords = h
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  if (qWords.length === 0 || hWords.length === 0) return false

  return qWords.every((qw) => {
    const maxDist = qw.length <= 4 ? 1 : 2
    return hWords.some((hw) => hw.includes(qw) || levenshteinDistance(qw, hw) <= maxDist)
  })
}

function maskAccountNumber(acc?: string | null): string | null {
  if (!acc) return null
  const trimmed = String(acc).trim()
  if (trimmed.length <= 4) return trimmed
  return `****${trimmed.slice(-4)}`
}

interface EmployeeDirectoryEntry {
  name: string
  employee_id_number: string | null
  department: string | null
  onboarding_id: string | null
  profile_id: string | null
  employment_type: string | null
  role: string | null
}

async function resolveEmployeeDirectoryMaps(admin: any) {
  const [onboardingsRes, profilesRes] = await Promise.all([
    admin
      .from('employee_onboarding')
      .select('id, employee_id_number, first_name, last_name, department, role, employment_type, employment_status')
      .neq('employment_status', 'Terminated')
      .neq('employment_status', 'Inactive'),
    admin
      .from('profiles')
      .select('id, employee_id, first_name, last_name, role, department'),
  ])

  const profiles = profilesRes?.data || []
  const onboardings = onboardingsRes?.data || []

  const profileById = new Map<string, any>()
  const profileByCode = new Map<string, any>()
  for (const p of profiles) {
    profileById.set(String(p.id), p)
    if (p.employee_id) profileByCode.set(String(p.employee_id), p)
  }

  const byAnyId = new Map<string, EmployeeDirectoryEntry>()
  const employees: EmployeeDirectoryEntry[] = []

  for (const o of onboardings) {
    const prof =
      (o.employee_id_number ? profileByCode.get(String(o.employee_id_number)) : null) ||
      profileById.get(String(o.id))
    const name =
      `${o.first_name || prof?.first_name || ''} ${o.last_name || prof?.last_name || ''}`.trim() ||
      o.employee_id_number ||
      'Employee'

    const entry: EmployeeDirectoryEntry = {
      name,
      employee_id_number: o.employee_id_number || prof?.employee_id || null,
      department: o.department || prof?.department || null,
      onboarding_id: o.id ? String(o.id) : null,
      profile_id: prof?.id ? String(prof.id) : null,
      employment_type: o.employment_type || 'Full Time',
      role: o.role || prof?.role || null,
    }

    employees.push(entry)
    if (entry.onboarding_id) byAnyId.set(entry.onboarding_id, entry)
    if (entry.profile_id) byAnyId.set(entry.profile_id, entry)
    if (entry.employee_id_number) byAnyId.set(entry.employee_id_number, entry)
  }

  for (const p of profiles) {
    if (byAnyId.has(String(p.id))) continue
    const name = `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.employee_id || 'Employee'
    const entry: EmployeeDirectoryEntry = {
      name,
      employee_id_number: p.employee_id || null,
      department: p.department || null,
      onboarding_id: null,
      profile_id: String(p.id),
      employment_type: 'Full Time',
      role: p.role || null,
    }
    byAnyId.set(String(p.id), entry)
    if (entry.employee_id_number && !byAnyId.has(entry.employee_id_number)) {
      byAnyId.set(entry.employee_id_number, entry)
    }
  }

  const findMatchingEmployees = (search: string): EmployeeDirectoryEntry[] => {
    const q = search.trim().toLowerCase()
    if (!q) return employees
    return employees.filter((e) =>
      [e.name, e.employee_id_number, e.department]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    )
  }

  const getMatchedIdSet = (search: string): Set<string> => {
    const ids = new Set<string>()
    for (const e of findMatchingEmployees(search)) {
      if (e.onboarding_id) ids.add(e.onboarding_id)
      if (e.profile_id) ids.add(e.profile_id)
      if (e.employee_id_number) ids.add(e.employee_id_number)
    }
    return ids
  }

  return { byAnyId, employees, onboardings, findMatchingEmployees, getMatchedIdSet }
}

/**
 * Creates a strictly read-only, role-scoped AI SDK toolset bound to the signed-in user.
 */
export function createErpTools(user: AuthUser): ToolSet {
  const isAdmin = user.role === 'Admin'
  const isHrOrAdmin = user.role === 'Admin' || user.role === 'HR'
  const isProjectManagerOrHod =
    user.role === 'Admin' || user.role === 'Manager' || Boolean(user.is_hod)
  const isAccountingAllowed =
    canAccessAccounting(user) && !isDashboardViewBlocked(user, 'ACCOUNTING')
  const isSalesAllowed = canAccessSales(user)

  const tools: ToolSet = {
    get_my_tasks: tool({
      description:
        'Get the current user’s assigned tasks grouped into overdue, today, upcoming, pending, and completed.',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const res = await getMyTasks()
          if (!res?.success || !res.data) {
            return { error: res?.error || 'Failed to fetch tasks.' }
          }
          const d = res.data
          return {
            counts: {
              overdue: d.overdueTasks?.length || 0,
              today: d.todayTasks?.length || 0,
              upcoming: d.upcomingTasks?.length || 0,
              pending: d.pendingTasks?.length || 0,
              completed: d.completedTasks?.length || 0,
            },
            overdueTasks: (d.overdueTasks || []).slice(0, 15).map(summarizeTask),
            todayTasks: (d.todayTasks || []).slice(0, 15).map(summarizeTask),
            upcomingTasks: (d.upcomingTasks || []).slice(0, 15).map(summarizeTask),
            pendingTasks: (d.pendingTasks || []).slice(0, 15).map(summarizeTask),
            completedTasks: (d.completedTasks || []).slice(0, 10).map(summarizeTask),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch tasks.')
        }
      },
    }),

    get_my_projects: tool({
      description:
        'Get the projects the current user is assigned to or owns, including assigned services, client, manager, dates, and status.',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const res = await getMyProjects()
          if (!res?.success) {
            return { error: res?.error || 'Failed to fetch projects.' }
          }
          const projects = (res.data || []).slice(0, 30).map((p: any) => ({
            id: p.id,
            name: p.name,
            services: Array.isArray(p.services) ? p.services : [],
            serviceType: p.service_type || null,
            clientName: p.client_name || null,
            department: p.department || null,
            projectManager: p.project_manager_name || null,
            startDate: p.start_date || null,
            deadline: p.deadline || null,
            status: p.status,
            is_frozen: Boolean(p.is_frozen),
            progress: p.progress ?? p.completion_percentage ?? null,
            href: `/projects/${p.id}`,
          }))
          return { total: res.data?.length || 0, projects }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch projects.')
        }
      },
    }),

    query_projects_and_services: tool({
      description:
        'Search projects by assigned service (typo-tolerant, e.g. "Calculation Software", "E-commerce Website", "Branding"), project name, client name, department, or status. Scoped strictly to user role.',
      inputSchema: z.object({
        serviceSearch: z.string().optional(),
        projectName: z.string().optional(),
        clientName: z.string().optional(),
        department: z.string().optional(),
        status: z.string().optional(),
      }),
      execute: async ({ serviceSearch, projectName, clientName, department, status }) => {
        try {
          const res = isProjectManagerOrHod
            ? await getProjects({ status, department })
            : await getMyProjects()
          if (!res?.success) {
            return { error: res?.error || 'Failed to fetch projects.' }
          }

          let rows = Array.isArray(res.data) ? res.data : []

          if (status) {
            rows = rows.filter((p: any) => String(p.status || '').toLowerCase() === status.toLowerCase())
          }
          if (department) {
            rows = rows.filter((p: any) =>
              fuzzyMatchesText(String(p.department || ''), department)
            )
          }
          if (projectName) {
            rows = rows.filter((p: any) => fuzzyMatchesText(String(p.name || ''), projectName))
          }
          if (clientName) {
            rows = rows.filter((p: any) =>
              fuzzyMatchesText(String(p.client_name || ''), clientName)
            )
          }
          if (serviceSearch) {
            rows = rows.filter((p: any) => {
              const serviceHaystack = [
                ...(Array.isArray(p.services) ? p.services : []),
                p.service_type || '',
              ].join(' ')
              return fuzzyMatchesText(serviceHaystack, serviceSearch)
            })
          }

          return {
            totalMatched: rows.length,
            projects: rows.slice(0, 30).map((p: any) => ({
              id: p.id,
              name: p.name,
              services: Array.isArray(p.services) ? p.services : [],
              serviceType: p.service_type || null,
              clientName: p.client_name || null,
              department: p.department || null,
              projectManager: p.project_manager_name || null,
              startDate: p.start_date || null,
              deadline: p.deadline || null,
              status: p.status,
              progress: p.progress ?? p.completion_percentage ?? null,
              isFrozen: Boolean(p.is_frozen),
              href: `/projects/${p.id}`,
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to search projects and services.')
        }
      },
    }),

    get_my_notes_and_shared_notes: tool({
      description:
        'Search the signed-in user’s own Personal Notes and notes shared with them (strips HTML cleanly; never accesses other users’ private notes).',
      inputSchema: z.object({
        search: z.string().optional(),
      }),
      execute: async ({ search }) => {
        try {
          const res: any = await getPersonalNotesAction({ search })
          if (!res?.success) {
            return { error: res?.error || 'Failed to fetch personal notes.' }
          }
          const notes = Array.isArray(res.data) ? res.data : []
          const scoped = notes.filter(
            (n: any) =>
              n.user_id === user.id ||
              (Array.isArray(n.shared_with) && n.shared_with.includes(user.id))
          )
          return {
            total: scoped.length,
            notes: scoped.slice(0, 20).map((n: any) => ({
              id: n.id,
              title: n.title || 'Untitled Note',
              preview: stripHtmlText(n.content, 240),
              isSharedWithMe: n.user_id !== user.id,
              isPinned: Boolean(n.is_pinned),
              updatedAt: n.updated_at || n.created_at || null,
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch personal notes.')
        }
      },
    }),

    get_my_attendance_summary: tool({
      description:
        'Get the current user’s attendance summary and recent daily statuses for a given month and year (defaults to current IST month).',
      inputSchema: z.object({
        year: z.number().int().min(2020).max(2100).optional(),
        month: z.number().int().min(1).max(12).optional(),
      }),
      execute: async ({ year, month }) => {
        try {
          const ist = getCurrentISTYearMonth()
          const targetYear = year ?? ist.year
          const targetMonth = month ?? ist.month

          const records = await getEmployeeAttendance(user.id, targetMonth, targetYear)
          const summary = calculateAttendanceSummary(records || [])
          const recentDetails = (records || [])
            .filter((r: any) => r.date <= ist.todayIST || r.status !== 'Not Marked')
            .slice(-15)
            .map((r: any) => ({
              date: r.date,
              status: r.status,
              workedHours: r.workedHours,
              extraHours: r.extraHours,
            }))

          return {
            year: targetYear,
            month: targetMonth,
            present: summary.present,
            halfDay: summary.halfDay,
            leave: summary.leave,
            wfh: summary.wfh,
            absent: summary.absent,
            holidayWork: summary.holidayWork,
            pending: summary.pending,
            totalWorkedHours: Number(summary.workedHours.toFixed(2)),
            totalExtraHours: Number(summary.extraHours.toFixed(2)),
            recentDetails,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch attendance summary.')
        }
      },
    }),

    get_my_compoff_and_leaves: tool({
      description:
        'Get the current user’s Comp-Off balance, work policy (6h Part Time vs 8h Full Time), and leave/WFH requests (supports optional date, startDate, endDate, year, month).',
      inputSchema: z.object({
        year: z.number().int().min(2020).max(2100).optional(),
        month: z.number().int().min(1).max(12).optional(),
        date: z.string().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      }),
      execute: async ({ year, month, date, startDate, endDate }) => {
        try {
          const supabase = await createClient()
          const onboardingId = await resolveEmployeeOnboardingId(user, supabase)
          const targetEmpId = onboardingId || user.id

          const [compOffHours, empRes, leavesRes] = await Promise.all([
            getCompOffBalance(targetEmpId),
            onboardingId
              ? supabase
                  .from('employee_onboarding')
                  .select('employment_type')
                  .eq('id', onboardingId)
                  .maybeSingle()
              : Promise.resolve({ data: null }),
            supabase
              .from('leave_requests')
              .select('id, request_type, leave_type, start_date, end_date, status, is_half_day, is_paid, reason, created_at')
              .in('employee_id', Array.from(new Set([onboardingId, user.id].filter(Boolean) as string[])))
              .order('created_at', { ascending: false })
              .limit(60),
          ])

          const employmentType = empRes?.data?.employment_type || 'Full Time'
          const policy = getWorkPolicy(employmentType)

          let leaveRequests = leavesRes?.data || []
          if (date) {
            leaveRequests = leaveRequests.filter(
              (lr: any) => lr.start_date <= date && (lr.end_date || lr.start_date) >= date
            )
          } else if (startDate || endDate) {
            const s = startDate || '0000-01-01'
            const e = endDate || '9999-12-31'
            leaveRequests = leaveRequests.filter(
              (lr: any) => lr.start_date <= e && (lr.end_date || lr.start_date) >= s
            )
          } else if (year || month) {
            leaveRequests = leaveRequests.filter((lr: any) => {
              const dStr = String(lr.start_date || lr.created_at || '')
              const parts = dStr.split('-')
              const y = Number(parts[0])
              const m = Number(parts[1])
              if (year && y !== year) return false
              if (month && m !== month) return false
              return true
            })
          }

          return {
            compOffBalanceHours: compOffHours,
            employmentType: policy.employmentType,
            compOffDayHours: policy.compOffDayHours,
            halfDaySupported: policy.halfDaySupported,
            leaveRequests: leaveRequests.slice(0, 20).map((lr: any) => ({
              id: lr.id,
              request_type: lr.request_type,
              leave_type: lr.leave_type,
              start_date: lr.start_date,
              end_date: lr.end_date,
              status: lr.status,
              is_half_day: Boolean(lr.is_half_day),
              is_paid: lr.is_paid,
              reason: lr.reason || null,
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch Comp-Off and leave requests.')
        }
      },
    }),

    get_my_payroll_summary: tool({
      description:
        'Get the current user’s monthly payroll summary (salary, gross pay, deductions, net payable, worked hours, day counts).',
      inputSchema: z.object({
        year: z.number().int().min(2020).max(2100).optional(),
        month: z.number().int().min(1).max(12).optional(),
      }),
      execute: async ({ year, month }) => {
        try {
          const ist = getCurrentISTYearMonth()
          const targetYear = year ?? ist.year
          const targetMonth = month ?? ist.month

          const res: any = await getMyMonthlyPayrollAction(targetYear, targetMonth)
          if (!res?.success) {
            return { error: res?.error || 'Failed to fetch payroll summary.' }
          }
          const p = res.data || {}
          const emp = res.employee || {}
          return {
            year: targetYear,
            month: targetMonth,
            isFinalized: Boolean(res.isFinalized),
            salary: p.salary ?? emp.annualPackage ?? null,
            grossPay: p.grossPay ?? null,
            totalDeductions: p.totalDeductions ?? null,
            netPayable: p.netPayable ?? null,
            standardHours: p.standardHours ?? null,
            actualWorkedHours: p.actualWorkedHours ?? null,
            compOffMinutesEarned: p.compOffMinutesEarned ?? 0,
            daysFullDay: p.daysFullDay ?? 0,
            daysHalfDay: p.daysHalfDay ?? 0,
            daysAbsent: p.daysAbsent ?? 0,
            employmentType: emp.employment_type || p.employmentType || 'Full Time',
            dailyStandardHours: p.dailyStandardHours ?? getWorkPolicy(emp.employment_type).standardHours,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch payroll summary.')
        }
      },
    }),

    get_my_eod_status: tool({
      description:
        'Get the current user’s EOD submission status for today (IST) or a requested date/range, current EOD streak, and recent EOD logs.',
      inputSchema: z.object({
        date: z.string().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      }),
      execute: async ({ date, startDate, endDate }) => {
        try {
          const { todayIST } = getCurrentISTYearMonth()
          const roleContext = user.role === 'HR' ? 'HR' : 'Employee'
          const [historyRes, streakRes] = await Promise.all([
            getEODHistory(user.id, roleContext),
            getEODStreak(user.id, roleContext),
          ])

          if (!historyRes?.success) {
            return { error: historyRes?.error || 'Failed to fetch EOD history.' }
          }

          const allLogs = Array.isArray(historyRes.data) ? historyRes.data : []
          const todayLog = allLogs.find((l: any) => l.report_date === todayIST)

          let filteredLogs = allLogs
          if (date) {
            filteredLogs = allLogs.filter((l: any) => l.report_date === date)
          } else if (startDate || endDate) {
            const s = startDate || '0000-01-01'
            const e = endDate || '9999-12-31'
            filteredLogs = allLogs.filter((l: any) => l.report_date >= s && l.report_date <= e)
          }

          const includeTasks = Boolean(date || startDate || endDate)

          return {
            todayIST,
            isDesktopOnlySubmission: true,
            todayStatus: todayLog ? todayLog.status || 'Submitted' : 'Not Submitted',
            todayWorkedHours: todayLog?.office_hours ?? null,
            todayClockInTime: todayLog?.clock_in_time ?? null,
            todayIsOfficeWifi: Boolean(todayLog?.is_office_wifi),
            todayIsLateEntry: Boolean(todayLog?.is_late_entry),
            todayLateByMinutes: Number(todayLog?.late_by_minutes || 0),
            streak: streakRes?.success ? streakRes.streak ?? 0 : 0,
            recentLogs: filteredLogs.slice(0, 15).map((l: any) => ({
              id: l.id,
              report_date: l.report_date,
              status: l.status,
              office_hours: l.office_hours,
              location: l.location || null,
              clock_in_time: l.clock_in_time || null,
              is_office_wifi: Boolean(l.is_office_wifi),
              is_late_entry: Boolean(l.is_late_entry),
              late_by_minutes: Number(l.late_by_minutes || 0),
              ...(includeTasks && l.tasks_accomplished
                ? { tasks_accomplished: String(l.tasks_accomplished).slice(0, 300) }
                : {}),
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch EOD status.')
        }
      },
    }),

    get_my_quick_tasks_and_upscaling: tool({
      description:
        'Get the current user’s pending Quick Tasks and monthly Upscaling plan items, checklist completion, and planning window status.',
      inputSchema: z.object({
        year: z.number().int().min(2020).max(2100).optional(),
        month: z.number().int().min(1).max(12).optional(),
      }),
      execute: async ({ year, month }) => {
        try {
          const [quickRes, upscalingRes] = await Promise.all([
            getQuickTasksAction({ status: 'Pending' }),
            getMyUpscalingItemsAction(year, month),
          ])

          const myPendingQuickTasks = (quickRes?.success && Array.isArray(quickRes.data) ? quickRes.data : [])
            .filter((qt: any) => qt.assigned_to === user.id)
            .slice(0, 20)
            .map((qt: any) => ({
              id: qt.id,
              title: qt.title,
              priority: qt.priority || null,
              due_date: qt.due_date || null,
              status: qt.status,
            }))

          const upscalingItems =
            upscalingRes?.success && upscalingRes.data?.items ? upscalingRes.data.items : []
          const windowInfo =
            upscalingRes?.success && upscalingRes.data?.window ? upscalingRes.data.window : null

          let totalChecklist = 0
          let completedChecklist = 0
          const summarizedUpscaling = upscalingItems.slice(0, 20).map((item: any) => {
            const checklist = Array.isArray(item.checklist) ? item.checklist : []
            const doneCount = checklist.filter((c: any) => c.is_completed || c.completed).length
            totalChecklist += checklist.length
            completedChecklist += doneCount
            return {
              id: item.id,
              title: item.title,
              status: item.status,
              progress: item.progress ?? null,
              checklistCompleted: doneCount,
              checklistTotal: checklist.length,
            }
          })

          return {
            pendingQuickTasksCount: myPendingQuickTasks.length,
            pendingQuickTasks: myPendingQuickTasks,
            upscalingWindowOpen: Boolean(windowInfo?.isFirstWeekOpen),
            upscalingChecklistSummary: {
              completed: completedChecklist,
              total: totalChecklist,
            },
            upscalingItems: summarizedUpscaling,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch Quick Tasks and Upscaling items.')
        }
      },
    }),

    get_announcements_and_holidays: tool({
      description:
        'Get recent company announcements and upcoming company holidays (IST).',
      inputSchema: z.object({
        upcomingOnly: z.boolean().optional(),
      }),
      execute: async ({ upcomingOnly = true }) => {
        try {
          const { todayIST } = getCurrentISTYearMonth()
          const [annRes, holRes] = await Promise.all([
            getDashboardAnnouncements(),
            getHolidaysAction(),
          ])

          const announcements = (annRes?.announcements || []).slice(0, 10).map((a: any) => ({
            id: a.id,
            title: a.title,
            priority: a.priority || null,
            pinned: Boolean(a.pinned),
            published_at: a.published_at || a.created_at || null,
          }))

          let holidays = holRes?.success && Array.isArray(holRes.data) ? holRes.data : []
          if (upcomingOnly) {
            holidays = holidays.filter((h: any) => h.date >= todayIST)
          }

          return {
            todayIST,
            unreadAnnouncementsCount: annRes?.unreadCount ?? 0,
            announcements,
            holidays: holidays.slice(0, 15).map((h: any) => ({
              date: h.date,
              name: h.name,
              holiday_type: h.holiday_type || 'PAID',
              is_optional: Boolean(h.is_optional),
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch announcements and holidays.')
        }
      },
    }),

    get_my_upcoming_meetings: tool({
      description:
        'Get the current user’s live and upcoming Online (Google Meet), Offline (in-person), and Shooting (Content crew) schedules in IST, including Meet links, locations, and times.',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const [navRes, listRes] = await Promise.all([
            getNavbarUpcomingMeetingsAction().catch(() => null),
            getMeetingsAction().catch(() => null),
          ])

          const navData: any = navRes?.success ? navRes.data : null
          const upcomingList =
            listRes?.success && Array.isArray((listRes as any).data?.upcoming)
              ? (listRes as any).data.upcoming
              : navData?.upcoming || []

          const formatMeeting = (m: any) =>
            m
              ? {
                  id: m.id,
                  title: m.title,
                  meetingMode: m.meeting_mode || 'ONLINE',
                  startTime: m.start_time,
                  endTime: m.end_time,
                  meetLink: m.meet_link || m.google_meet_link || null,
                  location: m.location || null,
                  shootCrew: Array.isArray(m.participants)
                    ? m.participants.map((p: any) => p.name || p.email).filter(Boolean)
                    : undefined,
                  status: m.status || 'SCHEDULED',
                }
              : null

          return {
            totalToday: navData?.totalToday ?? 0,
            liveMeeting: formatMeeting(navData?.liveMeeting),
            nextMeeting: formatMeeting(navData?.nextMeeting),
            upcoming: upcomingList.slice(0, 15).map(formatMeeting),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch upcoming meetings.')
        }
      },
    }),

    get_upcoming_deadlines: tool({
      description:
        'Get overdue, due today, due this week, and upcoming task/project/milestone deadlines scoped to the current user.',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const canSeeTeam = isProjectManagerOrHod
          const [tasks, projects] = canSeeTeam
            ? await Promise.all([
                getTasks({ limit: 100 }).then((r) => (r?.success ? r.data : [])),
                getProjects().then((r) => (r?.success ? r.data : [])),
              ])
            : await Promise.all([
                getMyTasks().then((r) => (r?.success ? r.data?.allAssignedTasks || [] : [])),
                getMyProjects().then((r) => (r?.success ? r.data : [])),
              ])

          const items = buildDeadlineItems({
            tasks: tasks as any[],
            projects: projects as any[],
            taskBaseHref: canSeeTeam ? '/tasks' : '/my-tasks',
          })

          const overdue = items.filter((i) => i.bucket === 'overdue')
          const today = items.filter((i) => i.bucket === 'today')
          const week = items.filter((i) => i.bucket === 'week')
          const upcoming = items.filter((i) => i.bucket === 'upcoming')

          const mapItem = (i: any) => ({
            id: i.id,
            kind: i.kind,
            title: i.title,
            subtitle: i.subtitle,
            dueDateKey: i.dueDateKey,
            countdown: formatDeadlineCountdown(i.daysDelta),
            priority: i.priority || null,
            status: i.status || null,
            href: i.href,
          })

          return {
            counts: {
              overdue: overdue.length,
              today: today.length,
              week: week.length,
              upcoming: upcoming.length,
            },
            overdue: overdue.slice(0, 10).map(mapItem),
            today: today.slice(0, 10).map(mapItem),
            week: week.slice(0, 10).map(mapItem),
            upcoming: upcoming.slice(0, 10).map(mapItem),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch upcoming deadlines.')
        }
      },
    }),

    get_support_tickets_summary: tool({
      description:
        'Get Feature Requests & Bug Reports tickets summary. Admin & Development HOD see org-wide tickets; all other users see only their own submitted or assigned tickets.',
      inputSchema: z.object({
        tab: z.enum(['all', 'features', 'bugs', 'my_submissions', 'assigned_to_me']).optional(),
        approvalStatus: z.enum(['ALL', 'PENDING_ADMIN_APPROVAL', 'APPROVED', 'REJECTED']).optional(),
        status: z.string().optional(),
        search: z.string().optional(),
      }),
      execute: async ({ tab, approvalStatus, status, search }) => {
        try {
          const res: any = await getErpTicketsAction({
            tab: tab as any,
            approvalStatus: approvalStatus as any,
            status: status as any,
            search,
          })
          if (!res?.success || !res.data) {
            return { error: res?.error || 'Failed to fetch support tickets.' }
          }

          const canViewAll =
            isAdminRole(user.role) ||
            (Boolean(user.is_hod) && normalizeDepartmentKey(user.department) === 'development')

          const rawTickets = Array.isArray(res.data.tickets) ? res.data.tickets : []
          const scopedTickets = canViewAll
            ? rawTickets
            : rawTickets.filter(
                (t: any) => t.submitted_by === user.id || t.assigned_to === user.id
              )

          return {
            canViewAll,
            stats: res.data.stats || null,
            totalReturned: scopedTickets.length,
            tickets: scopedTickets.slice(0, 25).map((t: any) => ({
              id: t.id,
              ticketCode: t.ticket_code,
              type: t.type,
              title: t.title,
              moduleArea: t.module_area,
              priority: t.priority,
              status: t.status,
              approvalStatus: t.approval_status,
              submitterName: t.submitter_name || null,
              assignedToName: t.assigned_to_name || null,
              createdAt: t.created_at,
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch support tickets.')
        }
      },
    }),

    get_today_birthdays: tool({
      description:
        'Get active employees celebrating their birthday today (IST). Returns only name, department, and designation — never birth year or age.',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const todayIST = getISTDateString()
          const [yearStr, monthStr, dayStr] = todayIST.split('-')
          const yearNum = Number(yearStr)
          const isLeapYear = (yearNum % 4 === 0 && yearNum % 100 !== 0) || yearNum % 400 === 0
          const todayMonthDay = `${monthStr}-${dayStr}`

          const admin = await createAdminClient()
          const { data, error } = await admin
            .from('employee_onboarding')
            .select('first_name, last_name, department, designation, dob, employment_status')
            .neq('employment_status', 'Terminated')
            .neq('employment_status', 'Inactive')
            .not('dob', 'is', null)

          if (error) {
            return { error: error.message }
          }

          const birthdays = (data || [])
            .filter((row: any) => {
              const dobStr = String(row.dob || '').trim()
              const parts = dobStr.split('-')
              if (parts.length < 3) return false
              const md = `${parts[1].padStart(2, '0')}-${parts[2].slice(0, 2).padStart(2, '0')}`
              if (md === todayMonthDay) return true
              if (!isLeapYear && todayMonthDay === '02-28' && md === '02-29') return true
              return false
            })
            .map((row: any) => ({
              name: `${row.first_name || ''} ${row.last_name || ''}`.trim() || 'Employee',
              department: row.department || null,
              designation: row.designation || null,
            }))

          return {
            todayIST,
            count: birthdays.length,
            birthdays,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch today’s birthdays.')
        }
      },
    }),

    create_personal_reminder_or_quick_task: tool({
      description:
        'Create a personal reminder or personal quick task strictly for the signed-in user.',
      inputSchema: z.object({
        kind: z.enum(['reminder', 'quick_task']),
        title: z.string().min(1).max(200),
        date: z.string().optional(),
        time: z.string().optional(),
        priority: z.enum(['Low', 'Medium', 'High']).optional(),
        repeatCount: z.number().int().min(1).max(50).optional(),
        intervalMinutes: z.number().int().min(1).max(1440).optional(),
      }),
      execute: async ({
        kind,
        title,
        date,
        time,
        priority = 'Medium',
        repeatCount = 1,
        intervalMinutes = 15,
      }) => {
        try {
          const targetDate = date || getISTDateString()
          if (kind === 'reminder') {
            const res = await createReminderAction({
              subject: title,
              remind_date: targetDate,
              remind_time: time || '10:00',
              total_count: repeatCount,
              interval_minutes: intervalMinutes,
            })
            if (!res?.success || !res.data) {
              return { error: res?.error || 'Failed to create reminder.' }
            }
            return {
              created: true,
              kind: 'reminder',
              id: res.data.id,
              title: res.data.subject,
              date: res.data.remind_date,
              time: res.data.remind_time,
              link: '/dashboard',
            }
          }

          const res = await createQuickTasksAction({
            title,
            description: title,
            due_date: targetDate,
            priority,
            assigned_to: [user.id],
          })
          if (!res?.success || !res.data?.[0]) {
            return { error: res?.error || 'Failed to create quick task.' }
          }
          return {
            created: true,
            kind: 'quick_task',
            id: res.data[0].id,
            title: res.data[0].title,
            date: res.data[0].due_date || targetDate,
            link: '/quick-tasks',
          }
        } catch (err) {
          return toSafeError(err, 'Failed to create personal item.')
        }
      },
    }),
  }

  if (isHrOrAdmin) {
    tools.get_hr_operations_overview = tool({
      description:
        'HR/Admin only: Get pending EODs, pending leave requests, employees who have not submitted today’s EOD, and Comp-Off overview summary.',
      inputSchema: z.object({}),
      execute: async () => {
        if (user.role !== 'Admin' && user.role !== 'HR') {
          return { error: 'Unauthorized: HR or Admin access required.' }
        }
        try {
          const { todayIST } = getCurrentISTYearMonth()
          const admin = await createAdminClient()

          const [pendingEodsRes, todayEodsRes, pendingLeavesRes, compOffRes, dir] =
            await Promise.all([
              getPendingEODs(),
              getAllEODs({ startDate: todayIST, endDate: todayIST, limit: 200 }),
              admin
                .from('leave_requests')
                .select('id, employee_id, request_type, leave_type, start_date, end_date, status')
                .eq('status', 'Pending')
                .order('created_at', { ascending: false })
                .limit(20),
              getCompOffOverview().catch(() => null),
              resolveEmployeeDirectoryMaps(admin),
            ])

          const pendingEods = pendingEodsRes?.success && Array.isArray(pendingEodsRes.data)
            ? pendingEodsRes.data
            : []
          const todayEods = todayEodsRes?.success && Array.isArray(todayEodsRes.data)
            ? todayEodsRes.data
            : []
          const pendingLeaves = pendingLeavesRes?.data || []

          const submittedIds = new Set<string>()
          for (const e of todayEods as any[]) {
            if (e.employee_id) submittedIds.add(String(e.employee_id))
            const profObj = Array.isArray(e.profiles) ? e.profiles[0] : e.profiles
            const empCode = profObj?.employee_id
            if (empCode) submittedIds.add(String(empCode))
          }

          const unsubmittedTodayEodEmployees = dir.employees
            .filter((emp) => {
              const roleLower = String(emp.role || '').trim().toLowerCase()
              if (roleLower === 'admin' || roleLower === 'super admin' || roleLower === 'super_admin') {
                return false
              }
              if (emp.onboarding_id && submittedIds.has(emp.onboarding_id)) return false
              if (emp.profile_id && submittedIds.has(emp.profile_id)) return false
              if (emp.employee_id_number && submittedIds.has(emp.employee_id_number)) return false
              return true
            })
            .slice(0, 50)
            .map((emp) => ({
              name: emp.name,
              employee_id_number: emp.employee_id_number,
              department: emp.department,
            }))

          return {
            todayIST,
            pendingEodsCount: pendingEods.length,
            pendingEodsSample: pendingEods.slice(0, 15).map((e: any) => {
              const meta = dir.byAnyId.get(String(e.employee_id))
              const profObj = Array.isArray(e.profiles) ? e.profiles[0] : e.profiles
              const profName = profObj
                ? `${profObj.first_name || ''} ${profObj.last_name || ''}`.trim()
                : ''
              return {
                id: e.id,
                report_date: e.report_date,
                employee_id: e.employee_id,
                name: profName || meta?.name || null,
                employee_id_number: profObj?.employee_id || meta?.employee_id_number || null,
                department: profObj?.department || meta?.department || null,
                office_hours: e.office_hours,
                status: e.status,
              }
            }),
            todayEodsCount: todayEods.length,
            unsubmittedTodayEodCount: unsubmittedTodayEodEmployees.length,
            unsubmittedTodayEodEmployees,
            pendingLeavesCount: pendingLeaves.length,
            pendingLeavesSample: pendingLeaves.slice(0, 15).map((l: any) => {
              const meta = dir.byAnyId.get(String(l.employee_id))
              return {
                ...l,
                name: meta?.name || null,
                employee_id_number: meta?.employee_id_number || null,
                department: meta?.department || null,
              }
            }),
            compOffSummary: compOffRes?.summary || null,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch HR operations overview.')
        }
      },
    })

    tools.query_leave_and_wfh_requests = tool({
      description:
        'HR/Admin only: Query Leave and WFH requests by date (YYYY-MM-DD), date range, status (All/Pending/Approved/Rejected/Cancelled), requestType (All/LEAVE/WFH), or employeeSearch.',
      inputSchema: z.object({
        date: z.string().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        status: z.enum(['All', 'Pending', 'Approved', 'Rejected', 'Cancelled']).optional(),
        requestType: z.enum(['All', 'LEAVE', 'WFH']).optional(),
        employeeSearch: z.string().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
      execute: async ({
        date,
        startDate,
        endDate,
        status = 'All',
        requestType = 'All',
        employeeSearch,
        limit = 50,
      }) => {
        if (user.role !== 'Admin' && user.role !== 'HR') {
          return { error: 'Unauthorized: HR or Admin access required.' }
        }
        try {
          const ist = getCurrentISTYearMonth()
          const monthStart = `${ist.year}-${String(ist.month).padStart(2, '0')}-01`
          const lastDay = new Date(ist.year, ist.month, 0).getDate()
          const monthEnd = `${ist.year}-${String(ist.month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

          const rangeStart = date || startDate || monthStart
          const rangeEnd = date || endDate || (startDate ? '9999-12-31' : monthEnd)

          const admin = await createAdminClient()
          const [leavesRes, dir] = await Promise.all([
            admin
              .from('leave_requests')
              .select(
                'id, employee_id, request_type, leave_type, start_date, end_date, is_half_day, status, reason, created_at'
              )
              .lte('start_date', rangeEnd)
              .gte('end_date', rangeStart)
              .order('start_date', { ascending: false })
              .limit(200),
            resolveEmployeeDirectoryMaps(admin),
          ])

          if (leavesRes.error) {
            return { error: leavesRes.error.message }
          }

          let rows = leavesRes.data || []

          if (status !== 'All') {
            const target = status.toLowerCase()
            rows = rows.filter((r: any) => String(r.status || '').toLowerCase().includes(target))
          }

          if (requestType !== 'All') {
            rows = rows.filter(
              (r: any) => String(r.request_type || 'LEAVE').toUpperCase() === requestType
            )
          }

          if (employeeSearch && employeeSearch.trim()) {
            const matchedIds = dir.getMatchedIdSet(employeeSearch)
            rows = rows.filter((r: any) => matchedIds.has(String(r.employee_id)))
          }

          const capped = rows.slice(0, limit).map((r: any) => {
            const meta = dir.byAnyId.get(String(r.employee_id))
            return {
              id: r.id,
              employeeName: meta?.name || null,
              employeeIdNumber: meta?.employee_id_number || null,
              department: meta?.department || null,
              request_type: r.request_type,
              leave_type: r.leave_type,
              start_date: r.start_date,
              end_date: r.end_date,
              is_half_day: Boolean(r.is_half_day),
              status: r.status,
              reason: r.reason || null,
              created_at: r.created_at,
            }
          })

          return {
            rangeStart,
            rangeEnd,
            statusFilter: status,
            requestTypeFilter: requestType,
            totalMatched: rows.length,
            requests: capped,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to query leave and WFH requests.')
        }
      },
    })

    tools.query_eod_reports_by_date_or_employee = tool({
      description:
        'HR/Admin only: Query EOD reports by date (YYYY-MM-DD), date range, status (All/Pending/Approved/Rejected), or employeeSearch.',
      inputSchema: z.object({
        date: z.string().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        status: z.enum(['All', 'Pending', 'Approved', 'Rejected']).optional(),
        employeeSearch: z.string().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
      execute: async ({
        date,
        startDate,
        endDate,
        status = 'All',
        employeeSearch,
        limit = 50,
      }) => {
        if (user.role !== 'Admin' && user.role !== 'HR') {
          return { error: 'Unauthorized: HR or Admin access required.' }
        }
        try {
          const { todayIST } = getCurrentISTYearMonth()
          const effectiveStart = date || startDate || todayIST
          const effectiveEnd = date || endDate || (startDate ? undefined : todayIST)

          const admin = await createAdminClient()
          const [eodsRes, dir] = await Promise.all([
            getAllEODs({ startDate: effectiveStart, endDate: effectiveEnd, limit: 200 }),
            resolveEmployeeDirectoryMaps(admin),
          ])

          if (!eodsRes?.success) {
            return { error: eodsRes?.error || 'Failed to query EOD reports.' }
          }

          let rows = Array.isArray(eodsRes.data) ? eodsRes.data : []

          if (status !== 'All') {
            rows = rows.filter((r: any) => String(r.status || '') === status)
          }

          if (employeeSearch && employeeSearch.trim()) {
            const q = employeeSearch.trim().toLowerCase()
            const matchedIds = dir.getMatchedIdSet(employeeSearch)
            rows = rows.filter((r: any) => {
              if (matchedIds.has(String(r.employee_id))) return true
              const profObj = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
              const meta = dir.byAnyId.get(String(r.employee_id))
              const name = `${profObj?.first_name || ''} ${profObj?.last_name || ''}`.trim() || meta?.name || ''
              const code = profObj?.employee_id || meta?.employee_id_number || ''
              const dept = profObj?.department || meta?.department || ''
              return [name, code, dept].some((v) => String(v).toLowerCase().includes(q))
            })
          }

          const reports = rows.slice(0, limit).map((r: any) => {
            const profObj = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
            const meta = dir.byAnyId.get(String(r.employee_id))
            const profName = profObj
              ? `${profObj.first_name || ''} ${profObj.last_name || ''}`.trim()
              : ''
            return {
              employeeName: profName || meta?.name || null,
              employeeIdNumber: profObj?.employee_id || meta?.employee_id_number || null,
              department: profObj?.department || meta?.department || null,
              report_date: r.report_date,
              office_hours: r.office_hours,
              status: r.status,
              location: r.location || null,
              clock_in_time: r.clock_in_time || null,
              is_office_wifi: Boolean(r.is_office_wifi),
              is_late_entry: Boolean(r.is_late_entry),
              late_by_minutes: Number(r.late_by_minutes || 0),
              tasks_accomplished: r.tasks_accomplished
                ? String(r.tasks_accomplished).slice(0, 300)
                : null,
            }
          })

          return {
            startDate: effectiveStart,
            endDate: effectiveEnd || effectiveStart,
            totalMatched: rows.length,
            reports,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to query EOD reports.')
        }
      },
    })

    tools.get_employee_attendance_by_person = tool({
      description:
        'HR/Admin only: Get monthly attendance summary and non-trivial day records (Present, Leave, WFH, Half Day, Absent, Holiday Work) for a specific employee.',
      inputSchema: z.object({
        employeeSearch: z.string().min(1),
        year: z.number().int().min(2020).max(2100).optional(),
        month: z.number().int().min(1).max(12).optional(),
      }),
      execute: async ({ employeeSearch, year, month }) => {
        if (user.role !== 'Admin' && user.role !== 'HR') {
          return { error: 'Unauthorized: HR or Admin access required.' }
        }
        try {
          const ist = getCurrentISTYearMonth()
          const targetYear = year ?? ist.year
          const targetMonth = month ?? ist.month

          const admin = await createAdminClient()
          const dir = await resolveEmployeeDirectoryMaps(admin)
          const matches = dir.findMatchingEmployees(employeeSearch)

          if (matches.length === 0) {
            return { error: `No active employee found matching "${employeeSearch}".` }
          }

          const emp = matches[0]
          const lookupId = emp.profile_id || emp.onboarding_id
          if (!lookupId) {
            return { error: `Employee "${emp.name}" does not have an attendance profile ID.` }
          }

          const records = await getEmployeeAttendance(lookupId, targetMonth, targetYear)
          const summary = calculateAttendanceSummary(records || [])
          const dayRecords = (records || [])
            .filter((r: any) => r.status !== 'Not Marked' || Number(r.workedHours || 0) > 0)
            .slice(0, 35)
            .map((r: any) => ({
              date: r.date,
              status: r.status,
              workedHours: r.workedHours,
              extraHours: r.extraHours,
            }))

          return {
            employee: {
              name: emp.name,
              employeeIdNumber: emp.employee_id_number,
              department: emp.department,
            },
            year: targetYear,
            month: targetMonth,
            summary: {
              present: summary.present,
              halfDay: summary.halfDay,
              leave: summary.leave,
              wfh: summary.wfh,
              absent: summary.absent,
              holidayWork: summary.holidayWork,
              pending: summary.pending,
              totalWorkedHours: Number(summary.workedHours.toFixed(2)),
              totalExtraHours: Number(summary.extraHours.toFixed(2)),
            },
            dayRecords,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch employee attendance.')
        }
      },
    })

    tools.get_employee_compoff_details_by_person = tool({
      description:
        'HR/Admin only: Get earned, used, and available Comp-Off balance (hours & days) and recent ledger entries for a specific employee.',
      inputSchema: z.object({
        employeeSearch: z.string().min(1),
      }),
      execute: async ({ employeeSearch }) => {
        if (user.role !== 'Admin' && user.role !== 'HR') {
          return { error: 'Unauthorized: HR or Admin access required.' }
        }
        try {
          const admin = await createAdminClient()
          const dir = await resolveEmployeeDirectoryMaps(admin)
          const matches = dir.findMatchingEmployees(employeeSearch)

          if (matches.length === 0) {
            return { error: `No active employee found matching "${employeeSearch}".` }
          }

          const emp = matches[0]
          const candidateIds = Array.from(
            new Set([emp.onboarding_id, emp.profile_id, emp.employee_id_number].filter(Boolean) as string[])
          )

          const { data: ledgerRows, error } = await admin
            .from('comp_off_ledger')
            .select('id, employee_id, transaction_type, hours, description, created_at')
            .in('employee_id', candidateIds)
            .order('created_at', { ascending: false })
            .limit(100)

          if (error) {
            return { error: error.message }
          }

          let earnedHours = 0
          let debitHours = 0
          let reversalHours = 0
          for (const row of ledgerRows || []) {
            const h = Number(row.hours) || 0
            if (row.transaction_type === 'CREDIT') earnedHours += h
            else if (row.transaction_type === 'DEBIT') debitHours += h
            else if (row.transaction_type === 'REVERSAL') reversalHours += h
          }

          const usedHours = Math.round(Math.max(0, debitHours - reversalHours) * 100) / 100
          const earned = Math.round(earnedHours * 100) / 100
          const availableHours = Math.round(Math.max(0, earned - usedHours) * 100) / 100
          const policy = getWorkPolicy(emp.employment_type)
          const availableDays = Math.floor(availableHours / policy.compOffDayHours)
          const settlementRes = emp.onboarding_id
            ? await Promise.resolve(
                getCompOffSettlementSummaryAction(emp.onboarding_id, {
                  previewForDeactivation: true,
                })
              ).catch(() => null)
            : null

          return {
            employee: {
              name: emp.name,
              employeeIdNumber: emp.employee_id_number,
              department: emp.department,
              employmentType: policy.employmentType,
              compOffDayHours: policy.compOffDayHours,
            },
            earnedHours: earned,
            usedHours,
            availableHours,
            availableDays,
            halfDayCombinedRule: '0.5 paid comp-off/leave + 0.5 worked shift (>=4h) = 1.0 Full Day (0 deduction)',
            compOffSettlement: settlementRes?.success ? settlementRes.data || null : null,
            recentLedger: (ledgerRows || []).slice(0, 15).map((r: any) => ({
              transaction_type: r.transaction_type,
              hours: r.hours,
              description: r.description || null,
              created_at: r.created_at,
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch employee Comp-Off details.')
        }
      },
    })

    tools.get_employee_directory_lookup = tool({
      description:
        'HR/Admin only: Search active employees by name, employee ID, or department (never returns passwords, tokens, or photos).',
      inputSchema: z.object({
        search: z.string().optional(),
        department: z.string().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
      execute: async ({ search, department, limit = 20 }) => {
        if (user.role !== 'Admin' && user.role !== 'HR') {
          return { error: 'Unauthorized: HR or Admin access required.' }
        }
        try {
          const admin = await createAdminClient()
          let query = admin
            .from('employee_onboarding')
            .select(
              'id, employee_id_number, first_name, last_name, email, department, designation, division, role, employment_type, employment_status, joining_date, is_hod'
            )
            .neq('employment_status', 'Terminated')
            .neq('employment_status', 'Inactive')
            .order('first_name', { ascending: true })
            .limit(100)

          if (department) {
            query = query.ilike('department', `%${department.trim()}%`)
          }

          const { data, error } = await query
          if (error) {
            return { error: error.message }
          }

          let rows = data || []
          if (search && search.trim()) {
            const q = search.trim().toLowerCase()
            rows = rows.filter((r: any) => {
              const name = `${r.first_name || ''} ${r.last_name || ''}`.toLowerCase()
              return (
                name.includes(q) ||
                String(r.employee_id_number || '').toLowerCase().includes(q) ||
                String(r.department || '').toLowerCase().includes(q) ||
                String(r.email || '').toLowerCase().includes(q)
              )
            })
          }

          return {
            totalMatched: rows.length,
            employees: rows.slice(0, limit).map((r: any) => ({
              id: r.id,
              employee_id_number: r.employee_id_number,
              name: `${r.first_name || ''} ${r.last_name || ''}`.trim(),
              email: r.email,
              department: r.department,
              designation: r.designation,
              role: r.role,
              employment_type: r.employment_type,
              is_hod: Boolean(r.is_hod),
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to search employee directory.')
        }
      },
    })

    tools.get_org_upscaling_audit_summary = tool({
      description:
        'HR/Admin only: Get organization-wide Upscaling audit summary, employees missing monthly plans, and submitted topic statuses.',
      inputSchema: z.object({
        year: z.number().int().min(2020).max(2100).optional(),
        month: z.number().int().min(1).max(12).optional(),
        search: z.string().optional(),
      }),
      execute: async ({ year, month, search }) => {
        if (user.role !== 'Admin' && user.role !== 'HR') {
          return { error: 'Unauthorized: HR or Admin access required.' }
        }
        try {
          const res: any = await getOrganizationUpscalingAuditAction({ year, month, search })
          if (!res?.success || !res.data) {
            return { error: res?.error || 'Failed to fetch upscaling audit summary.' }
          }
          const items = Array.isArray(res.data.items) ? res.data.items : []
          const missingEmployees = Array.isArray(res.data.missingEmployees)
            ? res.data.missingEmployees
            : []

          return {
            summary: res.data.summary || null,
            missingPlanEmployees: missingEmployees.slice(0, 50).map((m: any) => ({
              name: m.employee_name || m.name || 'Employee',
              employeeCode: m.employee_code || null,
              department: m.department || null,
              designation: m.designation || null,
            })),
            employeeTopicsSample: items.slice(0, 40).map((item: any) => ({
              employeeName: item.employee_name || null,
              employeeCode: item.employee_code || null,
              department: item.department || null,
              title: item.title,
              category: item.category || null,
              status: item.status,
              progressPercent: item.progress_percent ?? 0,
              auditStatus:
                user.role === 'Admin' ? item.admin_audit_status : item.hr_audit_status,
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch upscaling audit summary.')
        }
      },
    })

    tools.get_org_payroll_summary = tool({
      description:
        'HR/Admin only: Get organization-wide monthly payroll summary and per-employee payroll rows (supports optional employeeSearch filter).',
      inputSchema: z.object({
        year: z.number().int().min(2020).max(2100).optional(),
        month: z.number().int().min(1).max(12).optional(),
        employeeSearch: z.string().optional(),
      }),
      execute: async ({ year, month, employeeSearch }) => {
        if (user.role !== 'Admin' && user.role !== 'HR') {
          return { error: 'Unauthorized: HR or Admin access required.' }
        }
        try {
          const ist = getCurrentISTYearMonth()
          const targetYear = year ?? ist.year
          const targetMonth = month ?? ist.month

          const res: any = await getMonthlyPayrollAction(targetYear, targetMonth)
          if (!res?.success) {
            return { error: res?.error || 'Failed to fetch organization payroll summary.' }
          }
          const allRows = Array.isArray(res.data) ? res.data : []
          const totalGross = allRows.reduce((s: number, r: any) => s + Number(r.grossPay || 0), 0)
          const totalDeductions = allRows.reduce((s: number, r: any) => s + Number(r.totalDeductions || 0), 0)
          const totalNet = allRows.reduce((s: number, r: any) => s + Number(r.netPayable || 0), 0)
          const missingSalary = allRows
            .filter((r: any) => !r.salary && !r.grossPay)
            .slice(0, 10)
            .map((r: any) => r.name || r.employeeName || r.employeeId)

          let filteredRows = allRows
          if (employeeSearch && employeeSearch.trim()) {
            const q = employeeSearch.trim().toLowerCase()
            filteredRows = allRows.filter((r: any) =>
              [r.name, r.employeeName, r.employeeIdNumber, r.department]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(q))
            )
          }

          let mappedEmployees = filteredRows.slice(0, 50).map((r: any) => {
            const monthlyBaseSalary = Number(r.salary || 0)
            return {
              name: r.name || r.employeeName || 'Employee',
              employeeIdNumber: r.employeeIdNumber || null,
              department: r.department || null,
              employmentType: r.employmentType || 'Full Time',
              dailyStandardHours: r.dailyStandardHours ?? (r.employmentType === 'Part Time' ? 6 : 8),
              monthlyBaseSalary,
              annualCtcEstimate: Math.round(monthlyBaseSalary * 12),
              grossPay: Number(r.grossPay || 0),
              netPayable: Number(r.netPayable || 0),
              totalDeductions: Number(r.totalDeductions || 0),
              daysAbsent: Number(r.daysAbsent || 0),
              daysHalfDay: Number(r.daysHalfDay || 0),
              compOffSettlementAmount: Number(r.compOffSettlementAmount || r.compOffEncashment || 0),
              hasMissingSalary: Boolean(r.hasMissingSalary),
            }
          })

          // Fallback to employee_onboarding if employeeSearch matched nobody in payroll results
          if (employeeSearch && employeeSearch.trim() && mappedEmployees.length === 0) {
            try {
              const admin = await createAdminClient()
              const q = employeeSearch.trim().toLowerCase()
              const { data: onbRows } = await admin
                .from('employee_onboarding')
                .select(
                  'id, employee_id_number, first_name, last_name, department, employment_type, employment_status, salary, basic_salary, stipend'
                )
                .neq('employment_status', 'Terminated')
                .neq('employment_status', 'Inactive')
                .limit(100)

              const matchedOnb = (onbRows || []).filter((o: any) => {
                const fullName = `${o.first_name || ''} ${o.last_name || ''}`.trim()
                return [fullName, o.employee_id_number, o.department]
                  .filter(Boolean)
                  .some((v) => String(v).toLowerCase().includes(q))
              })

              mappedEmployees = matchedOnb.slice(0, 20).map((o: any) => {
                const isIntern = String(o.employment_type || '').toLowerCase() === 'intern'
                const annualSalary = Number(o.salary || 0)
                const monthlyBaseSalary = isIntern
                  ? Number(o.stipend ?? o.basic_salary ?? 0)
                  : Number(o.basic_salary || (annualSalary > 0 ? Math.round(annualSalary / 12) : 0))
                return {
                  name: `${o.first_name || ''} ${o.last_name || ''}`.trim() || o.employee_id_number || 'Employee',
                  employeeIdNumber: o.employee_id_number || null,
                  department: o.department || null,
                  employmentType: o.employment_type || 'Full Time',
                  dailyStandardHours: o.employment_type === 'Part Time' ? 6 : 8,
                  monthlyBaseSalary,
                  annualCtcEstimate: annualSalary > 0 ? annualSalary : Math.round(monthlyBaseSalary * 12),
                  stipend: o.stipend ?? null,
                  grossPay: 0,
                  netPayable: 0,
                  totalDeductions: 0,
                  daysAbsent: 0,
                  daysHalfDay: 0,
                  hasMissingSalary: monthlyBaseSalary <= 0,
                }
              })
            } catch {
              // Ignore onboarding fallback error
            }
          }

          return {
            year: targetYear,
            month: targetMonth,
            isFinalized: Boolean(res.isFinalized),
            eligibleEmployeesCount: allRows.length,
            totalGrossPay: Math.round(totalGross),
            totalDeductions: Math.round(totalDeductions),
            totalNetPayable: Math.round(totalNet),
            payslipDispatchSender: 'hr@triplesproduction.com',
            missingSalaryWarnings: missingSalary,
            employees: mappedEmployees,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch organization payroll summary.')
        }
      },
    })
  }

  if (isProjectManagerOrHod) {
    tools.get_team_projects_and_tasks_overview = tool({
      description:
        'Admin/Manager/HOD only: Get department/team projects (with services, client, manager, dates, progress) and task counts (active, overdue). Supports optional serviceSearch, status, search.',
      inputSchema: z.object({
        status: z.string().optional(),
        search: z.string().optional(),
        serviceSearch: z.string().optional(),
      }),
      execute: async ({ status, search, serviceSearch }) => {
        if (user.role !== 'Admin' && user.role !== 'Manager' && !user.is_hod) {
          return { error: 'Unauthorized: Manager or HOD access required.' }
        }
        try {
          const { todayIST } = getCurrentISTYearMonth()
          const [projRes, taskRes] = await Promise.all([
            getProjects({ status, search }),
            getTasks({ status, search, limit: 50 }),
          ])

          let projects = projRes?.success && Array.isArray(projRes.data) ? projRes.data : []
          if (serviceSearch && serviceSearch.trim()) {
            projects = projects.filter((p: any) =>
              fuzzyMatchesText(
                [...(Array.isArray(p.services) ? p.services : []), p.service_type || ''].join(' '),
                serviceSearch
              )
            )
          }
          const tasks = taskRes?.success && Array.isArray(taskRes.data) ? taskRes.data : []

          const overdueCount = tasks.filter(
            (t: any) => t.due_date && t.due_date < todayIST && t.status !== 'Completed' && t.status !== 'Done'
          ).length
          const activeCount = tasks.filter(
            (t: any) => t.status !== 'Completed' && t.status !== 'Done'
          ).length

          return {
            projectsCount: projects.length,
            projects: projects.slice(0, 25).map((p: any) => ({
              id: p.id,
              name: p.name,
              services: Array.isArray(p.services) ? p.services : [],
              serviceType: p.service_type || null,
              clientName: p.client_name || null,
              department: p.department || null,
              projectManager: p.project_manager_name || null,
              startDate: p.start_date || null,
              deadline: p.deadline || null,
              status: p.status,
              isFrozen: Boolean(p.is_frozen),
              progress: p.progress ?? p.completion_percentage ?? null,
              href: `/projects/${p.id}`,
            })),
            tasksSampleCount: tasks.length,
            activeTasksCount: activeCount,
            overdueTasksCount: overdueCount,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch team projects and tasks.')
        }
      },
    })

    tools.get_clients_directory_summary = tool({
      description:
        'Admin/Manager/HOD only: Get ERP clients directory summary (Admin/Manager see contact details; HODs see name, ID, location, status only).',
      inputSchema: z.object({
        search: z.string().optional(),
        status: z.string().optional(),
      }),
      execute: async ({ search, status }) => {
        if (user.role !== 'Admin' && user.role !== 'Manager' && !user.is_hod) {
          return { error: 'Unauthorized: Manager or HOD access required.' }
        }
        try {
          const res: any = await getClients()
          if (!res?.success) {
            return { error: res?.error || 'Failed to fetch clients.' }
          }
          let rows = Array.isArray(res.data) ? res.data : []
          if (status) {
            rows = rows.filter((c: any) => String(c.status || '').toLowerCase() === status.toLowerCase())
          }
          if (search && search.trim()) {
            rows = rows.filter((c: any) =>
              fuzzyMatchesText(
                [c.name, c.client_id_display, c.location].filter(Boolean).join(' '),
                search
              )
            )
          }
          return {
            totalMatched: rows.length,
            clients: rows.slice(0, 30),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch clients directory.')
        }
      },
    })
  }

  const isContentAllowed =
    user.role === 'Admin' ||
    user.role === 'Manager' ||
    Boolean(user.is_hod) ||
    normalizeDepartmentKey(user.department) === 'content'

  if (isContentAllowed) {
    tools.get_content_management_summary = tool({
      description:
        'Content/Manager/HOD/Admin only: Get Content Management items, statuses, shoot/publish dates, and assigned creators.',
      inputSchema: z.object({
        status: z.string().optional(),
        search: z.string().optional(),
      }),
      execute: async ({ status, search }) => {
        if (!isContentAllowed) {
          return { error: 'Unauthorized: Content Management access required.' }
        }
        try {
          const res: any = await getContentItems({ search })
          if (!res?.success) {
            return { error: 'Failed to fetch content items.' }
          }
          let items = Array.isArray(res.data) ? res.data : []
          if (status) {
            items = items.filter((i: any) => String(i.status || '').toLowerCase() === status.toLowerCase())
          }
          const statusCounts: Record<string, number> = {}
          for (const item of items) {
            const st = String(item.status || 'UNKNOWN')
            statusCounts[st] = (statusCounts[st] || 0) + 1
          }
          return {
            totalMatched: items.length,
            statusCounts,
            items: items.slice(0, 25).map((i: any) => ({
              id: i.id,
              title: i.title,
              status: i.status,
              contentType: i.content_type || i.content_type_id || null,
              shootDate: i.shoot_date || null,
              publishDate: i.publish_date || i.scheduled_date || null,
              assignedTo: i.assigned_to_name || null,
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch content management summary.')
        }
      },
    })
  }

  if (isAdmin) {
    tools.get_time_tracking_today_overview = tool({
      description:
        'Admin only: Get today’s (or specified IST date) time tracking overview and per-employee status, clock-in/out times, worked/active hours, efficiency, and current app.',
      inputSchema: z.object({
        date: z.string().optional(),
      }),
      execute: async ({ date }) => {
        if (user.role !== 'Admin') {
          return { error: 'Unauthorized: Admin access required.' }
        }
        try {
          const targetDate = date || getISTDateString()
          const res: any = await getTimeTrackingDashboardData({ date: targetDate })
          if (!res?.success) {
            return { error: res?.error || 'Failed to fetch time tracking overview.' }
          }
          const rawEmployees = Array.isArray(res.employees) ? res.employees : []
          const employees = rawEmployees.slice(0, 60).map((e: any) => ({
            id: e.id,
            employee_id: e.employee_id || null,
            name: e.name,
            department: e.department || null,
            designation: e.designation || null,
            status: e.status,
            clockInTime: e.clockInTime || null,
            clockOutTime: e.clockOutTime || null,
            workedHours: e.workedHours || '0h 0m',
            activeHours: e.activeHours || '0h 0m',
            isOfficeWifi: Boolean(e.is_office_wifi ?? e.isOfficeWifi),
            isLateEntry: Boolean(e.is_late_entry ?? e.isLateEntry),
            lateByMinutes: Number(e.late_by_minutes ?? e.lateByMinutes ?? 0),
            efficiency:
              typeof e.workedMinutes === 'number' && e.workedMinutes > 0
                ? Math.round(((e.activeMinutes || 0) / e.workedMinutes) * 100)
                : 0,
            currentApp: e.applications?.[0]?.name || null,
          }))

          return {
            date: res.date || targetDate,
            overview: res.overview || null,
            trackedEmployeesCount: rawEmployees.length,
            employees,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch time tracking overview.')
        }
      },
    })

    tools.get_security_audit_summary = tool({
      description:
        'Admin only: Get recent login/security audit events, active/revoked sessions, or employee-specific security logs.',
      inputSchema: z.object({
        employeeSearch: z.string().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
      execute: async ({ employeeSearch, limit = 25 }) => {
        if (user.role !== 'Admin') {
          return { error: 'Unauthorized: Admin access required.' }
        }
        try {
          const admin = await createAdminClient()
          if (employeeSearch && employeeSearch.trim()) {
            const dir = await resolveEmployeeDirectoryMaps(admin)
            const matches = dir.findMatchingEmployees(employeeSearch)
            if (matches.length === 0) {
              return { error: `No employee found matching "${employeeSearch}".` }
            }
            const targetId = matches[0].profile_id || matches[0].onboarding_id
            if (!targetId) return { error: 'Employee has no auth profile ID.' }
            const logsRes = await getEmployeeAuditLogs(targetId, { page: 1, pageSize: limit })
            return {
              employee: matches[0].name,
              summary: logsRes.summary,
              logs: (logsRes.records || []).slice(0, limit).map((l: any) => ({
                eventType: l.event_type,
                ipAddress: l.ip_address || null,
                device: l.device_info || l.browser || null,
                createdAt: l.created_at,
              })),
            }
          }

          const [eventsRes, sessionsRes] = await Promise.all([
            admin
              .from('security_audit_logs')
              .select('id, user_id, event_type, ip_address, created_at')
              .order('created_at', { ascending: false })
              .limit(limit),
            admin
              .from('user_sessions')
              .select('id, user_id, is_revoked, last_active_at')
              .limit(100),
          ])

          const events = eventsRes?.data || []
          const sessions = sessionsRes?.data || []
          return {
            recentEventsCount: events.length,
            activeSessionsCount: sessions.filter((s: any) => !s.is_revoked).length,
            revokedSessionsCount: sessions.filter((s: any) => s.is_revoked).length,
            recentEvents: events.slice(0, limit),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch security audit summary.')
        }
      },
    })
  }

  if (isAccountingAllowed) {
    tools.get_accounting_summary = tool({
      description:
        'Accounting Admin only: Get company bank balances, income, expenses, net balance, pending receivables, and recurring dues summary.',
      inputSchema: z.object({}),
      execute: async () => {
        if (!canAccessAccounting(user) || isDashboardViewBlocked(user, 'ACCOUNTING')) {
          return { error: 'Unauthorized: Accounting access is restricted to Admin.' }
        }
        try {
          const [ledgerlyRes, legacyRes, retainersRes] = await Promise.all([
            getLedgerlyDashboardPayloadAction().catch(() => null),
            getAccountingDashboardData().catch(() => null),
            getRetainerContracts().catch(() => null),
          ])

          const lData: any = ledgerlyRes?.success ? ledgerlyRes.data : null
          const aData: any = legacyRes?.success ? legacyRes.data : null
          const retainerRows = retainersRes?.success && Array.isArray(retainersRes.data)
            ? retainersRes.data
            : []

          if (!lData && !aData && retainerRows.length === 0) {
            return {
              error:
                ledgerlyRes?.error ||
                legacyRes?.error ||
                'Failed to fetch accounting summary.',
            }
          }

          return {
            totalIncome: aData?.totalIncome ?? lData?.kpis?.revenue ?? 0,
            totalExpenses: aData?.totalExpenses ?? lData?.kpis?.expenses ?? 0,
            netBalance: aData?.netBalance ?? lData?.kpis?.netProfit ?? 0,
            bankAccountBalance: aData?.bankAccountBalance ?? 0,
            activeBankAccountsCount: aData?.activeBankAccountsCount ?? 0,
            pendingIncomeCount: aData?.pendingIncomeCount ?? 0,
            pendingExpensesCount: aData?.pendingExpensesCount ?? 0,
            pendingReceivables: lData?.pendingReceivables ?? null,
            recurringDuesSummary: lData?.recurringDues ?? null,
            totalRetainerContractsCount: retainerRows.length,
            activeRetainerContractsCount: retainerRows.filter((c: any) => c.status === 'Active').length,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch accounting summary.')
        }
      },
    })

    tools.get_retainer_contracts = tool({
      description:
        'Accounting Admin only: Search client monthly retainer contracts, monthly contract values, price history, paid/pending months count, and billing history.',
      inputSchema: z.object({
        clientSearch: z.string().optional(),
        status: z.enum(['All', 'Active', 'Paused', 'Cancelled']).optional(),
      }),
      execute: async ({ clientSearch, status = 'All' }) => {
        if (!canAccessAccounting(user) || isDashboardViewBlocked(user, 'ACCOUNTING')) {
          return { error: 'Unauthorized: Accounting access is restricted to Admin.' }
        }
        try {
          const res: any = await getRetainerContracts()
          if (!res?.success) {
            return { error: res?.error || 'Failed to fetch retainer contracts.' }
          }

          const allRows = Array.isArray(res.data) ? res.data : []
          const totalAllContractsCount = allRows.length
          const totalActiveContractsCount = allRows.filter((c: any) => c.status === 'Active').length

          let rows = allRows

          if (status !== 'All') {
            rows = rows.filter((c: any) => c.status === status)
          }

          if (clientSearch && clientSearch.trim()) {
            const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
            const qRaw = clientSearch.trim().toLowerCase()
            const qNorm = normalize(qRaw)
            rows = rows.filter((c: any) =>
              [c.client_name, c.contract_name, c.service]
                .filter(Boolean)
                .some((v) => {
                  const s = String(v)
                  return s.toLowerCase().includes(qRaw) || (qNorm.length > 0 && normalize(s).includes(qNorm))
                })
            )
          }

          const contracts = rows.slice(0, 30).map((c: any) => {
            const history = Array.isArray(c.billing_history) ? c.billing_history : []
            const paidRecords = history.filter((b: any) => b.status === 'Paid')
            const pendingRecords = history.filter((b: any) => b.status === 'Pending')
            const totalPaidAmount = paidRecords.reduce(
              (sum: number, b: any) => sum + Number(b.amount || 0),
              0
            )
            const totalPendingAmount = pendingRecords.reduce(
              (sum: number, b: any) => sum + Number(b.amount || 0),
              0
            )

            return {
              id: c.id,
              contractName: c.contract_name,
              clientName: c.client_name,
              service: c.service || null,
              monthlyPrice: Number(c.monthly_price || 0),
              startDate: c.start_date || null,
              status: c.status,
              paidMonthsCount: paidRecords.length,
              pendingMonthsCount: pendingRecords.length,
              totalPaidAmount: Math.round(totalPaidAmount),
              totalPendingAmount: Math.round(totalPendingAmount),
              priceVersions: Array.isArray(c.price_versions)
                ? c.price_versions.map((pv: any) => ({
                    monthlyPrice: Number(pv.monthly_price || 0),
                    effectiveDate: pv.effective_date,
                    isCurrent: Boolean(pv.is_current),
                  }))
                : [],
              billingHistory: history.slice(0, 24).map((b: any) => ({
                monthLabel: b.month_label,
                monthCode: b.month_code,
                amount: Number(b.amount || 0),
                status: b.status,
                paidDate: b.paid_date || null,
              })),
            }
          })

          return {
            totalAllContractsCount,
            totalActiveContractsCount,
            totalMatched: rows.length,
            contracts,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch retainer contracts.')
        }
      },
    })

    tools.get_accounting_quotations_and_invoices = tool({
      description:
        'Accounting Admin only: Get Quotations (QTN-MM-YYYY-N), Invoices (INV-MM-YYYY-N), Payment Receipts (REC-MM-YYYY-N), pending receivables, Terms & Conditions templates, and recent payroll payslip email dispatch status.',
      inputSchema: z.object({
        focus: z
          .enum(['all', 'quotations', 'invoices', 'receipts', 'receivables', 'terms', 'payslips'])
          .optional(),
        search: z.string().optional(),
      }),
      execute: async ({ focus = 'all', search }) => {
        if (!canAccessAccounting(user) || isDashboardViewBlocked(user, 'ACCOUNTING')) {
          return { error: 'Unauthorized: Accounting access is restricted to Admin.' }
        }
        try {
          const admin = await createAdminClient()
          const [quotRes, invRes, recpRes, recRes, termsRes, dispRes] = await Promise.all([
            focus === 'all' || focus === 'quotations'
              ? getQuotations().catch(() => ({ success: false, data: [] }))
              : Promise.resolve({ success: true, data: [] }),
            focus === 'all' || focus === 'invoices'
              ? getInvoices().catch(() => ({ success: false, data: [] }))
              : Promise.resolve({ success: true, data: [] }),
            focus === 'all' || focus === 'receipts'
              ? getPaymentReceipts().catch(() => ({ success: false, data: [] }))
              : Promise.resolve({ success: true, data: [] }),
            focus === 'all' || focus === 'receivables'
              ? getReceivables().catch(() => ({ success: false, data: [] }))
              : Promise.resolve({ success: true, data: [] }),
            focus === 'all' || focus === 'terms'
              ? getTermsTemplatesAction().catch(() => ({ success: false, data: [] }))
              : Promise.resolve({ success: true, data: [] }),
            focus === 'all' || focus === 'payslips'
              ? admin
                  .from('payroll_payslip_dispatches')
                  .select('year, month, employee_id, employee_name, email_status, notification_status, net_salary, created_at')
                  .order('created_at', { ascending: false })
                  .limit(30)
              : Promise.resolve({ data: [], error: null }),
          ])

          const filterBySearch = <T extends Record<string, any>>(rows: T[], fields: string[]): T[] => {
            if (!search || !search.trim()) return rows
            return rows.filter((r) =>
              fields.some((f) => r[f] && fuzzyMatchesText(String(r[f]), search))
            )
          }

          const quotations = filterBySearch((quotRes as any)?.data || [], [
            'quotation_number',
            'client_name',
            'title',
            'status',
          ])
          const invoices = filterBySearch((invRes as any)?.data || [], [
            'invoice_number',
            'client_name',
            'title',
            'status',
          ])
          const receipts = filterBySearch((recpRes as any)?.data || [], [
            'receipt_number',
            'client_name',
            'payment_method',
          ])
          const receivables = filterBySearch((recRes as any)?.data || [], [
            'client_name',
            'description',
            'status',
          ])
          const termsTemplates = filterBySearch((termsRes as any)?.data || [], ['name', 'title', 'category'])
          const payslips = filterBySearch((dispRes as any)?.data || [], [
            'employee_name',
            'employee_id',
            'email_status',
          ])

          return {
            quotationsCount: quotations.length,
            quotations: quotations.slice(0, 15).map((q: any) => ({
              quotationNumber: q.quotation_number,
              clientName: q.client_name,
              totalAmount: Number(q.total_amount ?? q.amount ?? 0),
              status: q.status,
              validUntil: q.valid_until || null,
            })),
            invoicesCount: invoices.length,
            invoices: invoices.slice(0, 15).map((inv: any) => ({
              invoiceNumber: inv.invoice_number,
              clientName: inv.client_name,
              totalAmount: Number(inv.total_amount ?? inv.amount ?? 0),
              status: inv.status,
              dueDate: inv.due_date || null,
            })),
            receiptsCount: receipts.length,
            receipts: receipts.slice(0, 15).map((r: any) => ({
              receiptNumber: r.receipt_number,
              clientName: r.client_name,
              amount: Number(r.amount ?? r.total_amount ?? 0),
              paymentDate: r.payment_date || r.created_at || null,
            })),
            receivablesCount: receivables.length,
            receivables: receivables.slice(0, 15).map((r: any) => ({
              clientName: r.client_name || null,
              amount: Number(r.amount || 0),
              status: r.status,
              dueDate: r.due_date || null,
            })),
            termsTemplatesCount: termsTemplates.length,
            termsTemplates: termsTemplates.slice(0, 10).map((t: any) => ({
              id: t.id,
              name: t.name || t.title,
              isDefault: Boolean(t.is_default),
            })),
            payslipDispatchesCount: payslips.length,
            payslipDispatches: payslips.slice(0, 20),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch accounting documents.')
        }
      },
    })

    tools.get_accounting_services_and_subservices = tool({
      description:
        'Accounting Admin only: Get parent services, sub-services, departments (Content/Development), lifetime income, client counts, and status.',
      inputSchema: z.object({
        search: z.string().optional(),
      }),
      execute: async ({ search }) => {
        if (!canAccessAccounting(user) || isDashboardViewBlocked(user, 'ACCOUNTING')) {
          return { error: 'Unauthorized: Accounting access is restricted to Admin.' }
        }
        try {
          const res: any = await getLedgerlyServicesAction()
          if (!res?.success) {
            return { error: res?.error || 'Failed to fetch accounting services.' }
          }
          let services = Array.isArray(res.data) ? res.data : []
          if (search && search.trim()) {
            services = services.filter((s: any) =>
              fuzzyMatchesText([s.name, s.department, s.description].filter(Boolean).join(' '), search)
            )
          }
          return {
            totalServices: services.length,
            services: services.slice(0, 30),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch accounting services.')
        }
      },
    })

    tools.get_accounting_campaigns_summary = tool({
      description:
        'Accounting Admin only: Get campaigns, client names, total_budget, spent, remaining, and category allocations/spends (TRAVEL, ACCOMMODATION, FOOD, OTHER).',
      inputSchema: z.object({
        search: z.string().optional(),
      }),
      execute: async ({ search }) => {
        if (!canAccessAccounting(user) || isDashboardViewBlocked(user, 'ACCOUNTING')) {
          return { error: 'Unauthorized: Accounting access is restricted to Admin.' }
        }
        try {
          const res: any = await getCampaignsListAction()
          if (!res?.success || !res.data) {
            return { error: res?.error || 'Failed to fetch campaigns.' }
          }
          let campaigns = Array.isArray(res.data.campaigns) ? res.data.campaigns : []
          if (search && search.trim()) {
            campaigns = campaigns.filter((c: any) =>
              fuzzyMatchesText([c.name, c.client_name, c.status].filter(Boolean).join(' '), search)
            )
          }
          return {
            summary: res.data.summary || null,
            totalMatched: campaigns.length,
            campaigns: campaigns.slice(0, 25).map((c: any) => ({
              id: c.id,
              name: c.name,
              clientName: c.client_name || null,
              status: c.status,
              totalBudget: Number(c.total_budget || 0),
              spent: Number(c.spent ?? c.total_spent ?? 0),
              remaining: Number(c.remaining ?? (Number(c.total_budget || 0) - Number(c.spent ?? c.total_spent ?? 0))),
              categoryTotals: c.category_totals || c.allocations || null,
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch campaigns summary.')
        }
      },
    })

    tools.get_accounting_treasury_summary = tool({
      description:
        'Accounting Admin only: Get Petty Cash boxes & balances, Loan Management (borrowed/lent, outstanding principal, EMI, next due dates), and Investments (invested capital, current value, gain/loss %, dividends).',
      inputSchema: z.object({
        focus: z.enum(['all', 'petty_cash', 'loans', 'investments']).optional(),
      }),
      execute: async ({ focus = 'all' }) => {
        if (!canAccessAccounting(user) || isDashboardViewBlocked(user, 'ACCOUNTING')) {
          return { error: 'Unauthorized: Accounting access is restricted to Admin.' }
        }
        try {
          const [pettyRes, loansRes, invRes] = await Promise.all([
            focus === 'all' || focus === 'petty_cash'
              ? getPettyCashDataAction().catch(() => null)
              : Promise.resolve(null),
            focus === 'all' || focus === 'loans'
              ? getLoansDataAction().catch(() => null)
              : Promise.resolve(null),
            focus === 'all' || focus === 'investments'
              ? getInvestmentsDataAction().catch(() => null)
              : Promise.resolve(null),
          ])

          return {
            pettyCash: pettyRes?.success ? pettyRes.data || null : null,
            loans: loansRes?.success ? loansRes.data || null : null,
            investments: invRes?.success ? invRes.data || null : null,
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch accounting treasury summary.')
        }
      },
    })

    tools.get_accounting_bank_accounts_and_transactions = tool({
      description:
        'Accounting Admin only: Get active bank/cash accounts (masked account numbers) with live balances, plus searchable Income, Expenses, and Vendor summaries.',
      inputSchema: z.object({
        search: z.string().optional(),
        limit: z.number().int().min(1).max(30).optional(),
      }),
      execute: async ({ search, limit = 15 }) => {
        if (!canAccessAccounting(user) || isDashboardViewBlocked(user, 'ACCOUNTING')) {
          return { error: 'Unauthorized: Accounting access is restricted to Admin.' }
        }
        try {
          const [bankRes, incRes, expRes, venRes] = await Promise.all([
            getBankAccounts().catch(() => ({ success: false, data: [] })),
            getIncomeRecords().catch(() => ({ success: false, data: [] })),
            getExpenseRecords().catch(() => ({ success: false, data: [] })),
            getVendors().catch(() => ({ success: false, data: [] })),
          ])

          const filterRows = <T extends Record<string, any>>(rows: T[], fields: string[]): T[] => {
            if (!search || !search.trim()) return rows
            return rows.filter((r) =>
              fields.some((f) => r[f] && fuzzyMatchesText(String(r[f]), search))
            )
          }

          const banks = (bankRes?.data || []).map((b: any) => ({
            id: b.id,
            name: b.bank_name || b.account_name || b.name,
            accountType: b.account_type || null,
            maskedAccountNumber: maskAccountNumber(b.account_number),
            balance: Number(b.current_balance ?? b.balance ?? 0),
            isActive: b.is_active !== false,
          }))

          const income = filterRows(incRes?.data || [], ['customer_name', 'category', 'description', 'status'])
          const expenses = filterRows(expRes?.data || [], ['vendor_name', 'category', 'description', 'status'])
          const vendors = filterRows(venRes?.data || [], ['name', 'category', 'gst_number'])

          return {
            bankAccounts: banks,
            incomeCount: income.length,
            recentIncome: income.slice(0, limit).map((i: any) => ({
              date: i.income_date,
              customerName: i.customer_name || null,
              category: i.category,
              amount: Number(i.total_amount ?? i.amount ?? 0),
              status: i.status,
            })),
            expensesCount: expenses.length,
            recentExpenses: expenses.slice(0, limit).map((e: any) => ({
              date: e.expense_date,
              vendorName: e.vendor_name || null,
              category: e.category,
              amount: Number(e.total_amount ?? e.amount ?? 0),
              status: e.status,
            })),
            vendorsCount: vendors.length,
            vendors: vendors.slice(0, limit).map((v: any) => ({
              id: v.id,
              name: v.name,
              category: v.category || null,
            })),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch bank accounts and transactions.')
        }
      },
    })
  }

  if (isSalesAllowed) {
    tools.get_sales_crm_summary = tool({
      description:
        'Sales Admin only: Get today’s and overdue follow-ups, 7-day stale leads, pipeline status funnel counts, win rate, currency-separated deal totals (INR/USD/EUR), or search leads.',
      inputSchema: z.object({
        focus: z.enum(['followups', 'pipeline', 'stale', 'report', 'search']).optional(),
        search: z.string().optional(),
      }),
      execute: async ({ focus = 'pipeline', search }) => {
        if (!canAccessSales(user)) {
          return { error: 'Unauthorized: Sales CRM access is restricted to Admin.' }
        }
        try {
          const { todayIST } = getCurrentISTYearMonth()
          const [leadsRes, reportRes] = await Promise.all([
            getSalesLeadsAction().catch(() => ({ success: false, data: [] })),
            getSalesReportDataAction().catch(() => ({ success: false, data: undefined })),
          ])

          const leads: any[] = leadsRes?.success && Array.isArray(leadsRes.data)
            ? leadsRes.data
            : reportRes?.data?.leads || []
          const report: any = reportRes?.data?.report || null

          const activeLeads = leads.filter(
            (l) => l.status !== 'WON' && l.status !== 'LOST' && l.status !== 'Won' && l.status !== 'Lost'
          )

          const todayFollowups = activeLeads.filter((l) => l.next_followup_date === todayIST)
          const overdueFollowups = activeLeads.filter(
            (l) => l.next_followup_date && l.next_followup_date < todayIST
          )

          const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000
          const staleLeads = activeLeads.filter((l) => {
            if (l.is_stale) return true
            const ref = l.last_activity_at || l.updated_at || l.created_at
            if (!ref) return false
            const ts = new Date(ref).getTime()
            return !isNaN(ts) && ts < sevenDaysAgoMs
          })

          const statusFunnelCounts: Record<string, number> = {}
          const currencyTotals: Record<string, number> = {}
          for (const l of leads) {
            const st = String(l.status || 'UNKNOWN')
            statusFunnelCounts[st] = (statusFunnelCounts[st] || 0) + 1
            const cur = String(l.currency || 'INR').toUpperCase()
            const val = Number(l.deal_value ?? l.estimated_value ?? 0)
            if (val > 0) {
              currencyTotals[cur] = (currencyTotals[cur] || 0) + val
            }
          }

          let matchedLeads: any[] = []
          if (search && search.trim()) {
            const q = search.trim().toLowerCase()
            matchedLeads = leads
              .filter((l) =>
                [l.lead_name, l.company_name, l.email, l.service, l.status]
                  .filter(Boolean)
                  .some((v) => String(v).toLowerCase().includes(q))
              )
              .slice(0, 25)
          }

          const mapLead = (l: any) => ({
            id: l.id,
            leadName: l.lead_name || l.name || null,
            companyName: l.company_name || null,
            status: l.status,
            currency: l.currency || 'INR',
            dealValue: Number(l.deal_value ?? l.estimated_value ?? 0),
            nextFollowupDate: l.next_followup_date || null,
            ownerName: l.owner_name || null,
          })

          return {
            todayIST,
            focus,
            totalLeadsCount: leads.length,
            statusFunnelCounts,
            winRate: report?.winRate ?? null,
            currencyTotals: report?.currencyTotals ?? currencyTotals,
            todayFollowupsCount: todayFollowups.length,
            todayFollowups: todayFollowups.slice(0, 15).map(mapLead),
            overdueFollowupsCount: overdueFollowups.length,
            overdueFollowups: overdueFollowups.slice(0, 15).map(mapLead),
            staleLeadsCount: staleLeads.length,
            staleLeads: staleLeads.slice(0, 15).map(mapLead),
            matchedLeads: matchedLeads.map(mapLead),
          }
        } catch (err) {
          return toSafeError(err, 'Failed to fetch Sales CRM summary.')
        }
      },
    })
  }

  return tools
}
