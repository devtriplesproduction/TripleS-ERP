'use client'

import React, { useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dayjs from 'dayjs'
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  FolderKanban,
  FolderPlus,
  Plus,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from 'lucide-react'
import { AuthUser } from '@/lib/auth'
import { Client, Project, Task } from '@/types/project-management'
import { ContentItem } from '@/types/content-management'
import { AssignableEmployee } from '@/lib/actions/team'

const TaskFormModal = dynamic(
  () => import('@/components/tasks/TaskFormModal').then((mod) => mod.TaskFormModal),
  { ssr: false }
)
const TaskDetailsWizardModal = dynamic(
  () =>
    import('@/components/tasks/TaskDetailsWizardModal').then(
      (mod) => mod.TaskDetailsWizardModal
    ),
  { ssr: false }
)
const ProjectModal = dynamic(
  () => import('@/components/projects/ProjectModal').then((mod) => mod.ProjectModal),
  { ssr: false }
)
const ClientModal = dynamic(
  () => import('@/components/clients/ClientModal').then((mod) => mod.ClientModal),
  { ssr: false }
)
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import { getInitials } from '@/lib/utils/top-contributor'
import { DashboardDailyQuickTasksCard } from '@/components/dashboard/DashboardDailyQuickTasksCard'
import type { QuickTask } from '@/types/quick-tasks'

export interface DashboardTimeTrackingSummary {
  id: string
  status: string
  clockInTime: string
  clockOutTime: string
  workedHours: string
  activeHours: string
  meetingCount: number
  totalMeetingHours: string
}

interface AdminDashboardViewProps {
  user: AuthUser
  announcements: any[]
  adminAnnouncements?: any[]
  myProjects: Project[]
  allProjects: Project[]
  taskData: any
  allTasks: Task[]
  assignableEmployees: AssignableEmployee[]
  todayEODs: any[]
  todayTimeTracking?: DashboardTimeTrackingSummary[]
  topContributorData: any
  clients: Client[]
  contentItems?: ContentItem[]
  dailyQuickTasks?: QuickTask[]
}

const PRIORITY_TEXT_COLORS: Record<string, string> = {
  URGENT: 'text-destructive',
  HIGH: 'text-red-500 dark:text-red-400',
  MEDIUM: 'text-amber-600 dark:text-amber-400',
  LOW: 'text-muted-foreground',
}

export function AdminDashboardView({
  user,
  myProjects = [],
  allProjects = [],
  taskData,
  allTasks = [],
  assignableEmployees = [],
  todayEODs = [],
  todayTimeTracking = [],
  clients = [],
  contentItems = [],
  dailyQuickTasks = [],
}: AdminDashboardViewProps) {
  const router = useRouter()

  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false)
  const [isNewClientOpen, setIsNewClientOpen] = useState(false)
  const [isNewProjectOpen, setIsNewProjectOpen] = useState(false)
  const [isAddPaymentOpen, setIsAddPaymentOpen] = useState(false)
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [middleCardView, setMiddleCardView] = useState<'runway' | 'review'>('runway')
  const [workloadDeptFilter, setWorkloadDeptFilter] = useState<'DEVELOPMENT' | 'CONTENT'>('DEVELOPMENT')
  const [eodCardView, setEodCardView] = useState<'eod' | 'tracking'>('eod')

  const projectOptions = useMemo(() => {
    const source = allProjects.length > 0 ? allProjects : myProjects
    return source.map((p) => ({ id: p.id, name: p.name }))
  }, [allProjects, myProjects])

  const projectDeptById = useMemo(() => {
    const map = new Map<string, string>()
    const source = allProjects.length > 0 ? allProjects : myProjects
    for (const p of source) {
      if (p.id && p.department) {
        map.set(p.id, p.department.trim().toLowerCase())
      }
    }
    return map
  }, [allProjects, myProjects])

  const isContentTask = (task: Task) => {
    const pid = task.project_id || (task as any).project?.id
    const dept =
      (pid ? projectDeptById.get(pid) : undefined) ||
      ((task as any).project?.department || '').trim().toLowerCase()
    return dept.includes('content') || dept.includes('marketing')
  }

  const tasksForReview = useMemo(
    () => allTasks.filter((t) => t.status === 'IN_REVIEW' && !isContentTask(t)),
    [allTasks, projectDeptById]
  )
  const contentTasksForReview = useMemo(
    () => allTasks.filter((t) => t.status === 'IN_REVIEW' && isContentTask(t)),
    [allTasks, projectDeptById]
  )
  const contentItemsForReview = useMemo(
    () => contentItems.filter((c) => (c.status || '').trim().toLowerCase() === 'in review'),
    [contentItems]
  )
  const totalReviewCount =
    tasksForReview.length + contentTasksForReview.length + contentItemsForReview.length

  const employeeById = useMemo(() => {
    const map = new Map<string, AssignableEmployee>()
    for (const emp of assignableEmployees) {
      if (emp.id) map.set(emp.id, emp)
    }
    return map
  }, [assignableEmployees])

  // My Task Runway: combine overdue, today, upcoming, pending (deduplicated, non-DONE),
  // sorted with overdue tasks first, then upcoming tasks by nearest due date.
  const runwayTasks = useMemo(() => {
    const todayStart = dayjs().startOf('day')
    const buckets: Task[] = [
      ...(taskData?.overdueTasks || []),
      ...(taskData?.todayTasks || []),
      ...(taskData?.upcomingTasks || []),
      ...(taskData?.pendingTasks || []),
    ]
    const seen = new Set<string>()
    const combined: Task[] = []
    for (const t of buckets) {
      if (!seen.has(t.id) && t.status !== 'DONE') {
        seen.add(t.id)
        combined.push(t)
      }
    }

    const baseList =
      combined.length > 0
        ? combined
        : allTasks.filter((t) => t.status !== 'DONE')

    const isTaskOverdue = (task: Task) =>
      Boolean(task.is_overdue) ||
      (Boolean(task.due_date) && dayjs(task.due_date).startOf('day').isBefore(todayStart))

    return [...baseList]
      .sort((a, b) => {
        const aOverdue = isTaskOverdue(a)
        const bOverdue = isTaskOverdue(b)
        if (aOverdue !== bOverdue) return aOverdue ? -1 : 1

        if (a.due_date && b.due_date) {
          return new Date(a.due_date).getTime() - new Date(b.due_date).getTime()
        }
        if (a.due_date && !b.due_date) return -1
        if (!a.due_date && b.due_date) return 1
        return 0
      })
      .slice(0, 12)
  }, [taskData, allTasks])

  // EOD Submission Status for today across active employees
  const eodStatusRows = useMemo(() => {
    const eodByEmployee = new Map<string, any>()
    for (const eod of todayEODs) {
      if (eod.employee_id) {
        eodByEmployee.set(eod.employee_id, eod)
      }
    }

    return assignableEmployees
      .map((emp) => {
        const eod = eodByEmployee.get(emp.id)
        const rawStatus = (eod?.status || '').toLowerCase()
        let state: 'pending_submission' | 'pending_review' | 'approved' | 'rejected' = 'pending_submission'
        if (eod) {
          if (rawStatus === 'approved') state = 'approved'
          else if (rawStatus === 'rejected') state = 'rejected'
          else state = 'pending_review'
        }
        return {
          ...emp,
          eod,
          state,
        }
      })
      .sort((a, b) => {
        const rank = (s: string) => (s === 'pending_submission' ? 0 : s === 'pending_review' ? 1 : 2)
        return rank(a.state) - rank(b.state)
      })
  }, [assignableEmployees, todayEODs])

  const pendingEodSubmissionCount = useMemo(
    () => eodStatusRows.filter((r) => r.state === 'pending_submission').length,
    [eodStatusRows]
  )

  const pendingEodReviewCount = useMemo(
    () => eodStatusRows.filter((r) => r.state === 'pending_review').length,
    [eodStatusRows]
  )

  const timeTrackingRows = useMemo(() => {
    const trackingByEmployee = new Map<string, DashboardTimeTrackingSummary>()
    for (const item of todayTimeTracking) {
      if (item.id) trackingByEmployee.set(item.id, item)
    }

    return assignableEmployees
      .map((emp) => {
        const tracking = trackingByEmployee.get(emp.id)
        return {
          ...emp,
          status: tracking?.status || 'Not Started',
          clockInTime: tracking?.clockInTime || '--',
          clockOutTime: tracking?.clockOutTime || '--',
          workedHours: tracking?.workedHours || '0h 00m',
          activeHours: tracking?.activeHours || '0h 00m',
          meetingCount: tracking?.meetingCount ?? 0,
          totalMeetingHours: tracking?.totalMeetingHours || '0h 00m',
        }
      })
      .sort((a, b) => {
        const aStarted = a.status !== 'Not Started' ? 0 : 1
        const bStarted = b.status !== 'Not Started' ? 0 : 1
        return aStarted - bStarted
      })
  }, [assignableEmployees, todayTimeTracking])

  const clockedInTodayCount = useMemo(
    () => timeTrackingRows.filter((r) => r.status !== 'Not Started').length,
    [timeTrackingRows]
  )

  const nearOverdueProjects = useMemo(() => {
    const source = allProjects.length > 0 ? allProjects : myProjects
    const todayStart = dayjs().startOf('day')

    return source
      .filter((p) => {
        const status = (p.status || '').toUpperCase()
        if (status === 'COMPLETED' || status === 'CANCELLED') return false
        if (!p.deadline) return false
        const diffDays = dayjs(p.deadline).startOf('day').diff(todayStart, 'day')
        return diffDays <= 7
      })
      .map((p) => {
        const daysRemaining = dayjs(p.deadline!).startOf('day').diff(todayStart, 'day')
        return {
          ...p,
          daysRemaining,
        }
      })
      .sort((a, b) => a.daysRemaining - b.daysRemaining)
  }, [allProjects, myProjects])

  const projectSummary = useMemo(() => {
    const source = allProjects.length > 0 ? allProjects : myProjects
    const startOfMonth = dayjs().startOf('month')
    const endOfMonth = dayjs().endOf('month')

    let newProjects = 0
    let activeProjects = 0
    let completedProjects = 0

    for (const p of source) {
      if (p.created_at) {
        const created = dayjs(p.created_at)
        if (!created.isBefore(startOfMonth) && !created.isAfter(endOfMonth)) {
          newProjects += 1
        }
      }
      const status = (p.status || '').toUpperCase()
      if (status === 'IN_PROGRESS' || status === 'PLANNED') {
        activeProjects += 1
      } else if (status === 'COMPLETED') {
        completedProjects += 1
      }
    }

    return {
      newProjects,
      totalProjects: source.length,
      activeProjects,
      completedProjects,
    }
  }, [allProjects, myProjects])

  const teamWorkload = useMemo(() => {
    const projectSource = allProjects.length > 0 ? allProjects : myProjects

    return assignableEmployees
      .map((member) => {
        const projectCount = projectSource.filter(
          (p) =>
            p.project_manager_id === member.id ||
            p.members?.some((m) => m.user_id === member.id)
        ).length

        const devTaskCount = allTasks.filter(
          (t) =>
            !isContentTask(t) &&
            t.assignees?.some((a) => (a.user_id || a.profile?.id) === member.id)
        ).length

        const contentBoardTaskCount = allTasks.filter(
          (t) =>
            isContentTask(t) &&
            t.assignees?.some((a) => (a.user_id || a.profile?.id) === member.id)
        ).length

        const contentTaskCount =
          contentBoardTaskCount +
          contentItems.filter((c) => (c.assigned_to_id || c.owner_id) === member.id).length

        const taskCount = devTaskCount + contentTaskCount
        const deptLower = (member.department || '').toLowerCase()

        return {
          ...member,
          deptLower,
          projectCount,
          devTaskCount,
          contentTaskCount,
          taskCount,
        }
      })
      .filter((member) => {
        if (workloadDeptFilter === 'DEVELOPMENT') {
          return member.deptLower.includes('dev') || member.devTaskCount > 0
        }
        if (workloadDeptFilter === 'CONTENT') {
          return (
            member.deptLower.includes('content') ||
            member.deptLower.includes('marketing') ||
            member.contentTaskCount > 0
          )
        }
        return true
      })
      .sort((a, b) => {
        if (b.projectCount !== a.projectCount) return b.projectCount - a.projectCount
        return b.taskCount - a.taskCount
      })
  }, [assignableEmployees, allProjects, myProjects, allTasks, contentItems, workloadDeptFilter])

  return (
    <div className="space-y-6">
      {/* Mobile-only Admin Quick Actions (2x2 Grid) */}
      <section aria-label="Admin Quick Actions" className="md:hidden space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Quick Actions
          </h2>
          <span className="text-[11px] font-medium text-muted-foreground">
            Admin Shortcuts
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {/* 1. Meetings */}
          <div className="relative min-w-0">
            <Link
              href="/meetings"
              className="flex flex-col justify-between min-h-[82px] rounded-2xl border border-border bg-card shadow-xs hover:bg-accent/40 p-3.5 pr-10 active:scale-[0.98] transition-all"
            >
              <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div className="mt-2.5 min-w-0">
                <p className="text-sm font-semibold text-foreground leading-tight truncate">
                  Meetings
                </p>
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  View &amp; schedule
                </p>
              </div>
            </Link>
            <Link
              href="/meetings?new=1"
              aria-label="Schedule new meeting"
              className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg border border-border/80 bg-card-nested hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground active:scale-95 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* 2. Add Payment */}
          <button
            type="button"
            onClick={() => setIsAddPaymentOpen(true)}
            className="flex flex-col justify-between text-left min-h-[82px] rounded-2xl border border-border bg-card shadow-xs hover:bg-accent/40 p-3.5 active:scale-[0.98] transition-all cursor-pointer min-w-0"
          >
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Wallet className="w-4 h-4" />
            </div>
            <div className="mt-2.5 min-w-0">
              <p className="text-sm font-semibold text-foreground leading-tight truncate">
                Add Payment
              </p>
              <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                Income or Expense
              </p>
            </div>
          </button>

          {/* 3. New Lead */}
          <Link
            href="/sales?new=1"
            className="flex flex-col justify-between min-h-[82px] rounded-2xl border border-border bg-card shadow-xs hover:bg-accent/40 p-3.5 active:scale-[0.98] transition-all min-w-0"
          >
            <div className="w-8 h-8 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div className="mt-2.5 min-w-0">
              <p className="text-sm font-semibold text-foreground leading-tight truncate">
                New Lead
              </p>
              <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                Add Sales CRM lead
              </p>
            </div>
          </Link>

          {/* 4. Review EOD */}
          <Link
            href="/eod"
            className="flex flex-col justify-between min-h-[82px] rounded-2xl border border-border bg-card shadow-xs hover:bg-accent/40 p-3.5 active:scale-[0.98] transition-all min-w-0"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                <ClipboardList className="w-4 h-4" />
              </div>
              <span
                className={cn(
                  'inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums',
                  pendingEodReviewCount > 0
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                    : 'bg-muted text-muted-foreground border border-border/60'
                )}
              >
                {pendingEodReviewCount > 0 ? pendingEodReviewCount : todayEODs.length}
              </span>
            </div>
            <div className="mt-2.5 min-w-0">
              <p className="text-sm font-semibold text-foreground leading-tight truncate">
                Review EOD
              </p>
              <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                Approve team logs
              </p>
            </div>
          </Link>
        </div>
      </section>

      {/* Main 3-Column Bento Grid (Only Command Center shown on mobile; rest >= 768px) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Command Center */}
        <div className="lg:col-span-3 space-y-5">
          {/* Command Center */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center gap-2 mb-4">
              <Activity className="w-4 h-4 text-foreground shrink-0" />
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Command Center
              </h2>
            </div>

            <div className="space-y-2.5">
              <Button
                type="button"
                onClick={() => setIsNewTaskOpen(true)}
                className="w-full h-10 rounded-xl text-xs font-semibold gap-2 shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>New Task</span>
              </Button>

              <Link
                href="/employees"
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'w-full h-10 rounded-xl text-xs font-medium gap-2 bg-card-nested hover:bg-accent'
                )}
              >
                <Users className="w-4 h-4" />
                <span>Manage Employees</span>
              </Link>

              <Button
                type="button"
                variant="outline"
                onClick={() => setIsNewClientOpen(true)}
                className="w-full h-10 rounded-xl text-xs font-medium gap-2 bg-card-nested hover:bg-accent"
              >
                <Building2 className="w-4 h-4" />
                <span>Create Client</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => setIsNewProjectOpen(true)}
                className="w-full h-10 rounded-xl text-xs font-medium gap-2 bg-card-nested hover:bg-accent"
              >
                <FolderPlus className="w-4 h-4" />
                <span>Create Project</span>
              </Button>

              <Link
                href="/announcements"
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'w-full h-10 rounded-xl text-xs font-medium gap-2 bg-card-nested hover:bg-accent'
                )}
              >
                <Bell className="w-4 h-4" />
                <span>Send Broadcast</span>
              </Link>
            </div>
          </div>

          <div className="hidden md:block">
            <DashboardDailyQuickTasksCard
              userId={user.id}
              userRole={user.role}
              initialTasks={dailyQuickTasks}
              hideWhenEmpty
            />
          </div>

          {/* Project Stats */}
          <div className="hidden md:block rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2 min-w-0">
                <FolderKanban className="w-4 h-4 text-foreground shrink-0" />
                <h2 className="text-base font-semibold tracking-tight text-foreground truncate">
                  Project Stats
                </h2>
              </div>
              <Link
                href="/projects"
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors shrink-0"
              >
                View All
              </Link>
            </div>

            <div className="space-y-2">
              <Link
                href="/projects"
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card-nested/60 hover:bg-accent/50 px-3.5 py-2.5 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground">New Projects</p>
                  <p className="text-[10px] text-muted-foreground">This month</p>
                </div>
                <span className="text-lg font-bold text-foreground tabular-nums shrink-0">
                  {projectSummary.newProjects}
                </span>
              </Link>

              <Link
                href="/projects"
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card-nested/60 hover:bg-accent/50 px-3.5 py-2.5 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground">Total Projects</p>
                  <p className="text-[10px] text-muted-foreground">All time</p>
                </div>
                <span className="text-lg font-bold text-foreground tabular-nums shrink-0">
                  {projectSummary.totalProjects}
                </span>
              </Link>

              <Link
                href="/projects"
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card-nested/60 hover:bg-accent/50 px-3.5 py-2.5 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground">Active Projects</p>
                  <p className="text-[10px] text-muted-foreground">In progress</p>
                </div>
                <span className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums shrink-0">
                  {projectSummary.activeProjects}
                </span>
              </Link>

              <Link
                href="/projects"
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card-nested/60 hover:bg-accent/50 px-3.5 py-2.5 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground">Completed Projects</p>
                  <p className="text-[10px] text-muted-foreground">Delivered</p>
                </div>
                <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                  {projectSummary.completedProjects}
                </span>
              </Link>
            </div>
          </div>
        </div>

        {/* MIDDLE COLUMN: Task Runway / Review Tasks */}
        <div className="hidden md:block lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 min-w-0">
                <Zap className="w-4 h-4 text-foreground shrink-0" />
                <h2 className="text-base font-semibold tracking-tight text-foreground truncate">
                  {middleCardView === 'runway' ? 'Task Runway' : 'Task Reviews'}
                </h2>
              </div>
              <Link
                href={middleCardView === 'runway' ? '/my-tasks' : '/tasks'}
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors shrink-0"
              >
                View All
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-muted/60 border border-border mb-3">
              <button
                type="button"
                onClick={() => setMiddleCardView('runway')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                  middleCardView === 'runway'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Task Runway ({runwayTasks.length})
              </button>
              <button
                type="button"
                onClick={() => setMiddleCardView('review')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                  middleCardView === 'review'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Review Tasks ({totalReviewCount})
              </button>
            </div>

            {middleCardView === 'runway' ? (
              runwayTasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border py-8 text-center">
                  <p className="text-xs text-muted-foreground">No active tasks on your runway.</p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[224px] overflow-y-auto pr-1">
                  {runwayTasks.map((task) => {
                    const isOverdue =
                      Boolean(task.is_overdue) ||
                      (Boolean(task.due_date) &&
                        dayjs(task.due_date).startOf('day').isBefore(dayjs().startOf('day')))
                    const priorityColor = PRIORITY_TEXT_COLORS[task.priority] || 'text-muted-foreground'
                    const assignees = (task.assignees || []).filter((a) => a?.profile)

                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => setSelectedTask(task)}
                        className={cn(
                          'w-full text-left rounded-xl border p-3 transition-colors flex items-center justify-between gap-3 cursor-pointer',
                          isOverdue
                            ? 'border-destructive/30 bg-destructive/5 hover:bg-destructive/10'
                            : 'border-border bg-card-nested/60 hover:bg-accent/50'
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            {isOverdue && (
                              <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-destructive/15 text-destructive border border-destructive/25">
                                OVERDUE
                              </span>
                            )}
                            <span className="text-sm font-semibold text-foreground truncate">
                              {task.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-1 text-[11px] text-muted-foreground">
                            <span className={cn('font-semibold uppercase', priorityColor)}>
                              {task.priority}
                            </span>
                            <span>·</span>
                            <span>
                              {task.due_date ? dayjs(task.due_date).format('DD MMM') : 'No due date'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {assignees.length > 0 && (
                            <div className="flex items-center -space-x-1.5">
                              {assignees.slice(0, 3).map((assignee) => {
                                const profile = assignee.profile!
                                const fullName =
                                  `${profile.first_name || ''} ${profile.last_name || ''}`.trim() ||
                                  'Member'
                                const rawPhoto = (profile as any)?.profile_photo
                                const photoUrl = rawPhoto ? getProfilePhotoUrl(rawPhoto) : null

                                return (
                                  <Avatar
                                    key={assignee.id || assignee.user_id}
                                    className="h-6 w-6 border border-border ring-2 ring-card"
                                    title={fullName}
                                  >
                                    {photoUrl && (
                                      <AvatarImage
                                        src={photoUrl}
                                        alt={fullName}
                                        className="object-cover"
                                      />
                                    )}
                                    <AvatarFallback className="text-[9px] font-semibold bg-secondary text-foreground">
                                      {getInitials(fullName)}
                                    </AvatarFallback>
                                  </Avatar>
                                )
                              })}
                              {assignees.length > 3 && (
                                <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-secondary border border-border ring-2 ring-card text-[9px] font-semibold text-muted-foreground">
                                  +{assignees.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                          <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                        </div>
                      </button>
                    )
                  })}
                </div>
              )
            ) : (
              <div className="space-y-4 max-h-[224px] overflow-y-auto pr-1">
                {/* Development Department Reviews */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Development ({tasksForReview.length})
                    </span>
                    <Link
                      href="/tasks"
                      className="text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Open Tasks
                    </Link>
                  </div>

                  {tasksForReview.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border py-5 text-center">
                      <p className="text-xs text-muted-foreground">
                        No development tasks awaiting review.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {tasksForReview.map((task) => {
                        const firstAssignee = task.assignees?.[0]?.profile
                        const assigneeName = firstAssignee
                          ? `${firstAssignee.first_name || ''} ${firstAssignee.last_name || ''}`.trim()
                          : 'Unassigned'
                        const rawPhoto = (firstAssignee as any)?.profile_photo
                        const photoUrl = rawPhoto ? getProfilePhotoUrl(rawPhoto) : null

                        return (
                          <div
                            key={task.id}
                            className="rounded-xl border border-border bg-card-nested/50 px-3.5 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar className="h-7 w-7 rounded-lg shrink-0 border border-border">
                                {photoUrl && (
                                  <AvatarImage src={photoUrl} alt={assigneeName} className="object-cover" />
                                )}
                                <AvatarFallback className="rounded-lg text-[10px] font-semibold bg-secondary text-foreground">
                                  {getInitials(assigneeName)}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-foreground truncate">
                                  {task.title}
                                </p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  Development · {assigneeName}
                                </p>
                              </div>
                            </div>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedTask(task)}
                              className="h-7 px-3 rounded-lg text-xs font-semibold shrink-0"
                            >
                              Review
                            </Button>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Content Department Reviews */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Content ({contentTasksForReview.length + contentItemsForReview.length})
                    </span>
                    <Link
                      href="/dashboard?view=content"
                      className="text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Open Content
                    </Link>
                  </div>

                  {contentTasksForReview.length === 0 && contentItemsForReview.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border py-5 text-center">
                      <p className="text-xs text-muted-foreground">
                        No content items awaiting review.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {contentTasksForReview.map((task) => {
                        const firstAssignee = task.assignees?.[0]?.profile
                        const assigneeName = firstAssignee
                          ? `${firstAssignee.first_name || ''} ${firstAssignee.last_name || ''}`.trim()
                          : 'Unassigned'
                        const rawPhoto = (firstAssignee as any)?.profile_photo
                        const photoUrl = rawPhoto ? getProfilePhotoUrl(rawPhoto) : null

                        return (
                          <div
                            key={task.id}
                            className="rounded-xl border border-border bg-card-nested/50 px-3.5 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar className="h-7 w-7 rounded-lg shrink-0 border border-border">
                                {photoUrl && (
                                  <AvatarImage src={photoUrl} alt={assigneeName} className="object-cover" />
                                )}
                                <AvatarFallback className="rounded-lg text-[10px] font-semibold bg-secondary text-foreground">
                                  {getInitials(assigneeName)}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-foreground truncate">
                                  {task.title}
                                </p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  Content · {assigneeName}
                                </p>
                              </div>
                            </div>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedTask(task)}
                              className="h-7 px-3 rounded-lg text-xs font-semibold shrink-0"
                            >
                              Review
                            </Button>
                          </div>
                        )
                      })}
                      {contentItemsForReview.map((item) => {
                        const memberId = item.assigned_to_id || item.owner_id
                        const member = memberId ? employeeById.get(memberId) : undefined
                        const assigneeName =
                          item.assigned_to_name || item.owner_name || member?.name || 'Unassigned'
                        const photoUrl = member?.profile_photo || null

                        return (
                          <div
                            key={item.id}
                            className="rounded-xl border border-border bg-card-nested/50 px-3.5 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar className="h-7 w-7 rounded-lg shrink-0 border border-border">
                                {photoUrl && (
                                  <AvatarImage src={photoUrl} alt={assigneeName} className="object-cover" />
                                )}
                                <AvatarFallback className="rounded-lg text-[10px] font-semibold bg-secondary text-foreground">
                                  {getInitials(assigneeName)}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-foreground truncate">
                                  {item.title}
                                </p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  Content · {assigneeName}
                                </p>
                              </div>
                            </div>

                            <Link
                              href="/dashboard?view=content"
                              className={cn(
                                buttonVariants({ variant: 'outline', size: 'sm' }),
                                'h-7 px-3 rounded-lg text-xs font-semibold shrink-0'
                              )}
                            >
                              Review
                            </Link>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Team Workload (Development + Content) */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-foreground shrink-0" />
                <h2 className="text-base font-semibold tracking-tight text-foreground truncate">
                  Team Workload
                </h2>
              </div>
              <span className="text-[11px] font-medium text-muted-foreground shrink-0">
                {teamWorkload.length} Members
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-muted/60 border border-border mb-3">
              {(
                [
                  { key: 'DEVELOPMENT', label: 'Development' },
                  { key: 'CONTENT', label: 'Content' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setWorkloadDeptFilter(tab.key)}
                  className={cn(
                    'px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer truncate',
                    workloadDeptFilter === tab.key
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {teamWorkload.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-8 text-center">
                <p className="text-xs text-muted-foreground">No team members found.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[192px] overflow-y-auto pr-1">
                {teamWorkload.map((member) => (
                  <div
                    key={member.id}
                    className="rounded-xl border border-border bg-card-nested/50 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar className="h-8 w-8 shrink-0 border border-border">
                        {member.profile_photo && (
                          <AvatarImage
                            src={member.profile_photo}
                            alt={member.name}
                            className="object-cover"
                          />
                        )}
                        <AvatarFallback className="text-[11px] font-semibold bg-secondary text-foreground">
                          {getInitials(member.name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">
                          {member.name}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {member.department || member.designation || 'Team Member'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-xs tabular-nums">
                      <Link
                        href="/projects"
                        className="px-2 py-0.5 rounded-md border border-border bg-card hover:bg-accent hover:border-border-strong text-foreground font-semibold transition-colors"
                      >
                        {member.projectCount} {member.projectCount === 1 ? 'Project' : 'Projects'}
                      </Link>
                      <span className="text-muted-foreground font-medium">
                        {member.taskCount} {member.taskCount === 1 ? 'Task' : 'Tasks'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Projects Near Overdue + EOD Submission Status & Time Tracking */}
        <div className="hidden md:block lg:col-span-4 space-y-5">
          {/* Projects Near Overdue */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                <h2 className="text-base font-semibold tracking-tight text-foreground truncate">
                  Near Overdue
                </h2>
              </div>
              <Link
                href="/projects"
                className={cn(
                  'text-[10px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full border transition-colors shrink-0',
                  nearOverdueProjects.length > 0
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25 hover:bg-amber-500/20'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                )}
              >
                {nearOverdueProjects.length} AT RISK
              </Link>
            </div>

            {nearOverdueProjects.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-8 text-center">
                <p className="text-xs text-muted-foreground">No projects near overdue.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                {nearOverdueProjects.map((project) => {
                  const isOverdue = project.daysRemaining < 0
                  const isDueToday = project.daysRemaining === 0
                  const urgencyLabel = isOverdue
                    ? `${Math.abs(project.daysRemaining)}d overdue`
                    : isDueToday
                      ? 'Due today'
                      : project.daysRemaining === 1
                        ? 'Due tomorrow'
                        : `In ${project.daysRemaining}d`

                  return (
                    <Link
                      key={project.id}
                      href="/projects"
                      className={cn(
                        'flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-colors',
                        isOverdue || isDueToday
                          ? 'border-destructive/30 bg-destructive/5 hover:bg-destructive/10'
                          : 'border-border bg-card-nested/50 hover:bg-accent/50'
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-sm font-medium text-foreground truncate">
                          {project.name}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-muted-foreground">
                          <span>{dayjs(project.deadline).format('DD MMM')}</span>
                          {project.client_name && (
                            <>
                              <span>·</span>
                              <span className="truncate">{project.client_name}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <span
                        className={cn(
                          'text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full border shrink-0',
                          isOverdue || isDueToday
                            ? 'bg-destructive/15 text-destructive border-destructive/25'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                        )}
                      >
                        {urgencyLabel}
                      </span>
                    </Link>
                  )
                })}
              </div>
            )}
          </div>

          {/* EOD Submission Status & Time Tracking */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-base font-semibold tracking-tight text-foreground truncate">
                {eodCardView === 'eod' ? 'EOD Status' : 'Time Tracking'}
              </h2>
              <Link
                href={eodCardView === 'eod' ? '/admin-eod' : '/time-tracking'}
                className={cn(
                  'text-[10px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full border transition-colors shrink-0',
                  eodCardView === 'eod'
                    ? pendingEodSubmissionCount > 0
                      ? 'bg-destructive/10 text-destructive border-destructive/25 hover:bg-destructive/20'
                      : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                    : clockedInTodayCount > 0
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25 hover:bg-emerald-500/20'
                      : 'bg-muted text-muted-foreground border-border'
                )}
              >
                {eodCardView === 'eod'
                  ? `${pendingEodSubmissionCount} PENDING`
                  : `${clockedInTodayCount} CLOCKED IN`}
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-muted/60 border border-border mb-3">
              <button
                type="button"
                onClick={() => setEodCardView('eod')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                  eodCardView === 'eod'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                EOD Status
              </button>
              <button
                type="button"
                onClick={() => setEodCardView('tracking')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                  eodCardView === 'tracking'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Time Tracking
              </button>
            </div>

            {eodCardView === 'eod' ? (
              eodStatusRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border py-8 text-center">
                  <p className="text-xs text-muted-foreground">No active employees found.</p>
                </div>
              ) : (
                  <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                    {eodStatusRows.map((emp) => {
                      const statusConfig =
                        emp.state === 'approved'
                          ? {
                            label: 'APPROVED',
                            dot: 'bg-emerald-500',
                            text: 'text-emerald-600 dark:text-emerald-400',
                          }
                          : emp.state === 'pending_review'
                            ? {
                              label: 'SUBMITTED · PENDING REVIEW',
                              dot: 'bg-amber-500',
                              text: 'text-amber-600 dark:text-amber-400',
                            }
                            : emp.state === 'rejected'
                              ? {
                                label: 'REJECTED',
                                dot: 'bg-destructive',
                                text: 'text-destructive',
                              }
                              : {
                                label: 'PENDING SUBMISSION',
                                dot: 'bg-destructive',
                                text: 'text-destructive',
                              }

                      return (
                        <Link
                          key={emp.id}
                          href="/admin-eod"
                          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card-nested/50 hover:bg-accent/50 px-3 py-2.5 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar className="h-8 w-8 shrink-0 border border-border">
                              {emp.profile_photo && (
                                <AvatarImage
                                  src={emp.profile_photo}
                                  alt={emp.name}
                                  className="object-cover"
                                />
                              )}
                              <AvatarFallback className="text-[11px] font-semibold bg-secondary text-foreground">
                                {getInitials(emp.name)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-medium text-foreground truncate">
                                {emp.name}
                              </p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', statusConfig.dot)} />
                                <span
                                  className={cn(
                                    'text-[10px] font-semibold uppercase tracking-wide truncate',
                                    statusConfig.text
                                  )}
                                >
                                  {statusConfig.label}
                                </span>
                              </div>
                            </div>
                          </div>

                          {emp.state === 'approved' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-muted-foreground shrink-0" />
                          )}
                        </Link>
                      )
                    })}
                  </div>
                  )
                  ) : timeTrackingRows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border py-8 text-center">
                    <p className="text-xs text-muted-foreground">No active employees found.</p>
                  </div>
                  ) : (
                  <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                    {timeTrackingRows.map((emp) => {
                      const isWorking = emp.status === 'Working' || emp.status === 'In Meeting'
                      const statusDot =
                        isWorking
                          ? 'bg-emerald-500'
                          : emp.status === 'On Break' || emp.status === 'Idle'
                            ? 'bg-amber-500'
                            : emp.status === 'Clocked Out'
                              ? 'bg-blue-500'
                              : 'bg-muted-foreground/50'

                      return (
                        <Link
                          key={emp.id}
                          href="/time-tracking"
                          className="block rounded-xl border border-border bg-card-nested/50 hover:bg-accent/50 px-3 py-2.5 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Avatar className="h-7 w-7 shrink-0 border border-border">
                                {emp.profile_photo && (
                                  <AvatarImage
                                    src={emp.profile_photo}
                                    alt={emp.name}
                                    className="object-cover"
                                  />
                                )}
                                <AvatarFallback className="text-[10px] font-semibold bg-secondary text-foreground">
                                  {getInitials(emp.name)}
                                </AvatarFallback>
                              </Avatar>
                              <p className="text-xs font-medium text-foreground truncate">
                                {emp.name}
                              </p>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground shrink-0">
                              <span className={cn('w-1.5 h-1.5 rounded-full', statusDot)} />
                              {emp.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-[1.5fr_1fr] gap-2 pt-1.5 border-t border-border/60 text-[10px]">
                            <div className="min-w-0">
                              <p className="text-muted-foreground uppercase tracking-wider font-semibold text-[9px]">
                                In / Out
                              </p>
                              <p className="font-sans tabular-nums text-foreground font-medium truncate leading-tight mt-0.5">
                                {emp.clockInTime} / {emp.clockOutTime}
                              </p>
                            </div>
                            <div className="min-w-0 text-right">
                              <p className="text-muted-foreground uppercase tracking-wider font-semibold text-[9px]">
                                Worked
                              </p>
                              <p className="font-sans tabular-nums text-foreground font-medium truncate mt-0.5">
                                {emp.workedHours}
                              </p>
                            </div>
                          </div>
                        </Link>
                      )
                    })}
                  </div>
            )}
                </div>
        </div>
        </div>

        {/* Modals for Command Center & Task Review */}
        <TaskFormModal
          isOpen={isNewTaskOpen}
          onClose={() => setIsNewTaskOpen(false)}
          onSuccess={() => {
            setIsNewTaskOpen(false)
            router.refresh()
          }}
          projects={projectOptions}
          employees={assignableEmployees}
          canManage={true}
        />

        <ClientModal
          isOpen={isNewClientOpen}
          onClose={() => setIsNewClientOpen(false)}
          onSuccess={() => {
            setIsNewClientOpen(false)
            router.refresh()
          }}
        />

        <ProjectModal
          isOpen={isNewProjectOpen}
          onClose={() => setIsNewProjectOpen(false)}
          onSuccess={() => {
            setIsNewProjectOpen(false)
            router.refresh()
          }}
          clients={clients}
          employees={assignableEmployees}
          currentUserId={user.id}
          currentUserRole={user.role}
          isCurrentUserHod={user.is_hod}
          currentUserDepartment={user.department}
        />

        <TaskDetailsWizardModal
          task={selectedTask}
          isOpen={Boolean(selectedTask)}
          onClose={() => setSelectedTask(null)}
          onSuccess={() => {
            setSelectedTask(null)
            router.refresh()
          }}
          projects={projectOptions}
          employees={assignableEmployees}
          canManage={true}
        />

        <Dialog open={isAddPaymentOpen} onOpenChange={setIsAddPaymentOpen}>
          <DialogContent className="sm:max-w-[400px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <Wallet className="w-4 h-4 text-primary" />
                Add Payment
              </DialogTitle>
              <DialogDescription className="text-xs">
                Choose the accounting entry type to record.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-1 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setIsAddPaymentOpen(false)
                  router.push('/accounting/income?new=1')
                }}
                className="flex items-center gap-3.5 min-h-[68px] w-full rounded-2xl glass-card p-3.5 text-left active:scale-[0.98] transition-all cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                  <ArrowDownLeft className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground leading-tight">
                    Add Income
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Record client payment or revenue
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsAddPaymentOpen(false)
                  router.push('/accounting/expenses?new=1')
                }}
                className="flex items-center gap-3.5 min-h-[68px] w-full rounded-2xl glass-card p-3.5 text-left active:scale-[0.98] transition-all cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-rose-500/12 border border-rose-500/25 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground leading-tight">
                    Add Expense
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Record vendor bill or operational cost
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
              </button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      )
}
