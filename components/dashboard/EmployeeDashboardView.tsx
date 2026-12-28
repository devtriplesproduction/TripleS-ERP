'use client'

import React, { useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dayjs from 'dayjs'
import {
  Activity,
  Award,
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardList,
  CreditCard,
  ExternalLink,
  Eye,
  FileText,
  Megaphone,
  Trophy,
  Zap,
} from 'lucide-react'
import { AuthUser } from '@/lib/auth'
import { Project, Task } from '@/types/project-management'
import { markAnnouncementAsRead } from '@/lib/actions/announcements'
const TaskDetailsWizardModal = dynamic(
  () =>
    import('@/components/tasks/TaskDetailsWizardModal').then(
      (mod) => mod.TaskDetailsWizardModal
    ),
  { ssr: false }
)
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import { getInitials } from '@/lib/utils/top-contributor'
import { DashboardWelcomeHeader } from '@/components/dashboard/DashboardWelcomeHeader'
import { DashboardDailyQuickTasksCard } from '@/components/dashboard/DashboardDailyQuickTasksCard'
import type { QuickTask } from '@/types/quick-tasks'

interface EmployeeDashboardViewProps {
  user: AuthUser
  announcements: any[]
  myProjects: Project[]
  taskData: any
  eodHistory: any[]
  eodStreak: number
  dailyQuickTasks?: QuickTask[]
  todayIST: string
}

const PRIORITY_TEXT_COLORS: Record<string, string> = {
  URGENT: 'text-destructive',
  HIGH: 'text-red-500 dark:text-red-400',
  MEDIUM: 'text-amber-600 dark:text-amber-400',
  LOW: 'text-muted-foreground',
}

const ANNOUNCEMENT_PRIORITY_STYLES: Record<string, string> = {
  urgent: 'bg-destructive/15 text-destructive border-destructive/30',
  high: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30',
  medium: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
  low: 'bg-secondary text-muted-foreground border-border',
}

const TARGET_MONTHLY_HOURS = 200

export function EmployeeDashboardView({
  user,
  announcements = [],
  myProjects = [],
  taskData,
  eodHistory = [],
  eodStreak = 0,
  dailyQuickTasks = [],
  todayIST,
}: EmployeeDashboardViewProps) {
  const router = useRouter()
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<any | null>(null)

  const displayName = user.employee_name || 'Team Member'
  const roleSubtitle = user.designation || user.role || 'Employee'

  const projectOptions = useMemo(
    () => myProjects.map((p) => ({ id: p.id, name: p.name })),
    [myProjects]
  )

  // Logged-in employee's own tasks
  const allAssignedTasks: Task[] = useMemo(
    () => taskData?.allAssignedTasks || [],
    [taskData]
  )

  const pendingTasksCount = useMemo(
    () => allAssignedTasks.filter((t) => t.status !== 'DONE').length,
    [allAssignedTasks]
  )

  const completedTasksCount = useMemo(
    () => (taskData?.completedTasks || []).length,
    [taskData]
  )

  // My Task Runway: overdue -> today -> upcoming -> pending (deduplicated, non-DONE)
  const runwayTasks = useMemo(() => {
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
    return combined
  }, [taskData])

  // Logged-in employee's own EOD metrics
  const todayEod = useMemo(
    () => eodHistory.find((e) => e.report_date === todayIST) || null,
    [eodHistory, todayIST]
  )

  const todayEodStatusLabel = useMemo(() => {
    if (!todayEod) return 'In Progress'
    const s = (todayEod.status || '').toLowerCase()
    if (s === 'approved') return 'Approved'
    if (s === 'rejected') return 'Rejected'
    return 'Submitted'
  }, [todayEod])

  const { monthlyPresenceDays, monthlyHoursLogged } = useMemo(() => {
    const currentMonthPrefix = todayIST ? todayIST.slice(0, 7) : dayjs().format('YYYY-MM')
    const thisMonthEods = eodHistory.filter(
      (e) => typeof e.report_date === 'string' && e.report_date.startsWith(currentMonthPrefix)
    )
    const uniqueDays = new Set(thisMonthEods.map((e) => e.report_date))
    const totalHours = thisMonthEods.reduce(
      (sum, e) => sum + (Number(e.office_hours) || 0),
      0
    )
    return {
      monthlyPresenceDays: uniqueDays.size,
      monthlyHoursLogged: Math.round(totalHours),
    }
  }, [eodHistory, todayIST])

  const monthPacePercent = Math.min(
    100,
    Math.round((monthlyHoursLogged / TARGET_MONTHLY_HOURS) * 100)
  )
  const remainingHours = Math.max(0, TARGET_MONTHLY_HOURS - monthlyHoursLogged)

  // Performance Score (derived from own completed tasks ratio if tasks exist, else 0)
  const performanceScore = useMemo(() => {
    if (allAssignedTasks.length === 0) return 0
    return Math.round((completedTasksCount / allAssignedTasks.length) * 100)
  }, [allAssignedTasks.length, completedTasksCount])

  const performanceGrade =
    performanceScore >= 85
      ? 'Excellent'
      : performanceScore >= 60
        ? 'Strong'
        : 'Stable'

  const rawPhoto = user.profile_photo || user.avatar_url || null
  const avatarUrl = rawPhoto ? getProfilePhotoUrl(rawPhoto) : null

  const handleOpenAnnouncement = async (announcement: any) => {
    setSelectedAnnouncement(announcement)
    if (announcement && announcement.isRead === false) {
      await markAnnouncementAsRead(announcement.id)
      router.refresh()
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Welcome Header */}
      <DashboardWelcomeHeader
        name={displayName}
        subtitle={`${roleSubtitle} | Overview for today`}
      />

      {/* 2. 4 KPI Cards (including Performance Score card) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="rounded-2xl border border-foreground/20 bg-gradient-to-br from-secondary/80 via-card to-card p-3.5 sm:p-5 shadow-xs min-w-0">
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-muted-foreground uppercase truncate">
            PERFORMANCE SCORE
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-foreground mt-1.5 sm:mt-2 tabular-nums">
            {performanceScore}/100
          </p>
          <p className="text-[11px] sm:text-xs text-muted-foreground mt-1 truncate">Grade: {performanceGrade}</p>
        </div>

        <Link
          href="/my-tasks"
          className="rounded-2xl border border-border bg-card p-3.5 sm:p-5 shadow-xs hover:border-border-strong transition-colors block min-w-0"
        >
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-muted-foreground uppercase truncate">
            PENDING TASKS
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-foreground mt-1.5 sm:mt-2 tabular-nums">
            {pendingTasksCount}
          </p>
          <p className="text-[11px] sm:text-xs text-muted-foreground mt-1 truncate">Active Sprint</p>
        </Link>

        <Link
          href="/eod"
          className="rounded-2xl border border-border bg-card p-3.5 sm:p-5 shadow-xs hover:border-border-strong transition-colors block min-w-0"
        >
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-muted-foreground uppercase truncate">
            EOD STATUS
          </p>
          <p className="text-xl sm:text-3xl font-bold text-foreground mt-1.5 sm:mt-2 truncate">{todayEodStatusLabel}</p>
          <p className="text-[11px] sm:text-xs text-muted-foreground mt-1 truncate">Daily Check-in</p>
        </Link>

        <Link
          href="/attendance"
          className="rounded-2xl border border-border bg-card p-3.5 sm:p-5 shadow-xs hover:border-border-strong transition-colors block min-w-0"
        >
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-muted-foreground uppercase truncate">
            MONTHLY PRESENCE
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-foreground mt-1.5 sm:mt-2 tabular-nums">
            {monthlyPresenceDays} {monthlyPresenceDays === 1 ? 'Day' : 'Days'}
          </p>
          <p className="text-[11px] sm:text-xs text-muted-foreground mt-1 truncate">Active Days this month</p>
        </Link>
      </div>

      {/* 3. Main 3-Column Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Daily Quick Tasks + My Task Runway */}
        <div className="lg:col-span-5 space-y-5">
          <DashboardDailyQuickTasksCard
            userId={user.id}
            userRole={user.role}
            initialTasks={dailyQuickTasks}
          />

          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-foreground shrink-0" />
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                My Task Runway
              </h2>
            </div>
            <Link
              href="/my-tasks"
              className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              View All
            </Link>
          </div>

          {runwayTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-14 text-center">
              <p className="text-xs text-muted-foreground">No active tasks on your runway.</p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {runwayTasks.map((task) => {
                const isOverdue = Boolean(task.is_overdue)
                const priorityColor =
                  PRIORITY_TEXT_COLORS[task.priority] || 'text-muted-foreground'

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

                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </button>
                )
              })}
            </div>
          )}
          </div>
        </div>

        {/* MIDDLE COLUMN: Announcements + Top Performers (Self Summary) */}
        <div className="lg:col-span-4 space-y-5">
          {/* Announcements */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-foreground shrink-0" />
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Announcements
                </h2>
              </div>
              <Link
                href="/announcements"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-border bg-card-nested hover:bg-accent text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                <span>View all</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>

            {announcements.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-8 text-center">
                <p className="text-xs text-muted-foreground">No active announcements.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {announcements.slice(0, 3).map((announcement) => {
                  const priorityKey = (announcement.priority || 'low').toLowerCase()
                  const priorityBadge =
                    ANNOUNCEMENT_PRIORITY_STYLES[priorityKey] || ANNOUNCEMENT_PRIORITY_STYLES.low

                  return (
                    <button
                      key={announcement.id}
                      type="button"
                      onClick={() => handleOpenAnnouncement(announcement)}
                      className={cn(
                        'w-full text-left rounded-xl border border-border bg-card-nested/50 hover:bg-accent/50 p-3.5 transition-colors cursor-pointer block',
                        priorityKey === 'urgent' && 'border-l-2 border-l-destructive'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-foreground line-clamp-2 leading-snug">
                          {announcement.title}
                        </h3>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] uppercase font-bold px-1.5 py-0 rounded border',
                              priorityBadge
                            )}
                          >
                            {announcement.priority || 'INFO'}
                          </Badge>
                          <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground line-clamp-1 mt-1.5">
                        {announcement.message}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-2">
                        {dayjs(announcement.published_at || announcement.created_at).format('DD MMM')}
                      </p>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Top Performers (Employee's Own Monthly Summary) */}
          <div className="hidden md:block rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-foreground shrink-0" />
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Top Performers
                </h2>
              </div>
              <span className="text-[11px] font-medium text-muted-foreground">This Month</span>
            </div>

            <div className="rounded-xl border border-border bg-card-nested/60 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar className="h-9 w-9 shrink-0 border border-border">
                  {avatarUrl && (
                    <AvatarImage src={avatarUrl} alt={displayName} className="object-cover" />
                  )}
                  <AvatarFallback className="text-xs font-bold bg-secondary text-foreground">
                    {getInitials(displayName)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">{displayName}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {completedTasksCount} tasks done · {eodStreak}d EOD streak
                  </p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md border border-border bg-card text-xs font-semibold text-foreground tabular-nums shrink-0">
                {monthlyHoursLogged}h
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Actions / Culture Quick Links + Month Pace */}
        <div className="lg:col-span-3 space-y-5">
          {/* Actions / Quick Links */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center gap-2 mb-4">
              <Zap className="w-4 h-4 text-foreground shrink-0" />
              <h2 className="text-base font-semibold tracking-tight text-foreground">Actions</h2>
            </div>

            <div className="space-y-2.5">
              <Link
                href="/eod"
                className={cn(
                  buttonVariants({ variant: 'default' }),
                  'hidden md:inline-flex w-full h-10 rounded-xl text-xs font-semibold gap-2 shadow-xs'
                )}
              >
                <FileText className="w-4 h-4" />
                <span>Submit EOD</span>
              </Link>

              <Link
                href="/payroll"
                className={cn(
                  buttonVariants({ variant: 'default' }),
                  'inline-flex md:hidden w-full h-10 rounded-xl text-xs font-semibold gap-2 shadow-xs'
                )}
              >
                <CreditCard className="w-4 h-4" />
                <span>My Payroll</span>
              </Link>

              <Link
                href="/my-tasks"
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'w-full h-10 rounded-xl text-xs font-medium gap-2 bg-card-nested hover:bg-accent'
                )}
              >
                <ClipboardList className="w-4 h-4" />
                <span>My Tasks</span>
              </Link>

              <Link
                href="/leave"
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'w-full h-10 rounded-xl text-xs font-medium gap-2 bg-card-nested hover:bg-accent'
                )}
              >
                <Calendar className="w-4 h-4" />
                <span>Request Leave</span>
              </Link>

              <Link
                href="/rulebook"
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'w-full h-10 rounded-xl text-xs font-medium gap-2 bg-card-nested hover:bg-accent'
                )}
              >
                <BookOpen className="w-4 h-4" />
                <span>Company Rulebook</span>
              </Link>
            </div>
          </div>

          {/* Month Pace */}
          <div className="hidden md:block rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-foreground shrink-0" />
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Month Pace
                </h2>
              </div>
              <span className="text-xs font-semibold text-foreground tabular-nums">
                {monthPacePercent}%
              </span>
            </div>

            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-foreground tabular-nums">
                {monthlyHoursLogged}h
              </span>
              <span className="text-xs text-muted-foreground">logged this month</span>
            </div>

            <div className="mt-3 h-1.5 w-full bg-secondary rounded-full overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-500"
                style={{ width: `${monthPacePercent}%` }}
              />
            </div>

            <div className="flex items-center justify-between mt-2 text-[11px] text-muted-foreground tabular-nums">
              <span>Target: {TARGET_MONTHLY_HOURS}h</span>
              <span>{remainingHours}h left</span>
            </div>
          </div>
        </div>
      </div>

      {/* Shared Task Details Wizard Modal */}
      <TaskDetailsWizardModal
        task={selectedTask}
        isOpen={Boolean(selectedTask)}
        onClose={() => setSelectedTask(null)}
        onSuccess={() => {
          setSelectedTask(null)
          router.refresh()
        }}
        projects={projectOptions}
        employees={[]}
        canManage={user.role === 'Manager' || Boolean(user.is_hod)}
      />

      {/* Announcement Reader Dialog */}
      <Dialog
        open={Boolean(selectedAnnouncement)}
        onOpenChange={(open) => {
          if (!open) setSelectedAnnouncement(null)
        }}
      >
        <DialogContent className="sm:max-w-[600px]">
          {selectedAnnouncement && (
            <>
              <DialogHeader>
                <DialogTitle className="text-xl flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] uppercase font-bold px-2 py-0.5 rounded-md border',
                        ANNOUNCEMENT_PRIORITY_STYLES[
                          (selectedAnnouncement.priority || 'low').toLowerCase()
                        ] || ANNOUNCEMENT_PRIORITY_STYLES.low
                      )}
                    >
                      {selectedAnnouncement.priority}
                    </Badge>
                  </div>
                  <span className="leading-tight">{selectedAnnouncement.title}</span>
                </DialogTitle>
                <div className="text-sm text-muted-foreground font-medium pt-1">
                  By{' '}
                  <span className="capitalize">
                    {selectedAnnouncement.created_by_profile?.first_name || 'Admin'}{' '}
                    {selectedAnnouncement.created_by_profile?.last_name || ''}
                  </span>{' '}
                  •{' '}
                  {dayjs(
                    selectedAnnouncement.published_at || selectedAnnouncement.created_at
                  ).format('DD MMM YYYY, h:mm A')}
                </div>
              </DialogHeader>
              <div className="py-4 whitespace-pre-wrap text-[15px] leading-relaxed text-foreground">
                {selectedAnnouncement.message}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
