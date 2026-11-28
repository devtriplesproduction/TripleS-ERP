'use client'

import React, { useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dayjs from 'dayjs'
import {
  Activity,
  Bell,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  FolderPlus,
  Megaphone,
  Plus,
  Users,
  Zap,
} from 'lucide-react'
import { AuthUser } from '@/lib/auth'
import { Client, Project, Task } from '@/types/project-management'
import { AssignableEmployee } from '@/lib/actions/team'
import { markAnnouncementAsRead } from '@/lib/actions/announcements'
import { TopContributorCard } from '@/components/dashboard/TopContributorCard'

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
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import { getInitials } from '@/lib/utils/top-contributor'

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
  topContributorData: any
  clients: Client[]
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

export function AdminDashboardView({
  user,
  announcements = [],
  adminAnnouncements = [],
  myProjects = [],
  allProjects = [],
  taskData,
  allTasks = [],
  assignableEmployees = [],
  todayEODs = [],
  topContributorData,
  clients = [],
}: AdminDashboardViewProps) {
  const router = useRouter()

  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false)
  const [isNewProjectOpen, setIsNewProjectOpen] = useState(false)
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<any | null>(null)

  const projectOptions = useMemo(() => {
    const source = allProjects.length > 0 ? allProjects : myProjects
    return source.map((p) => ({ id: p.id, name: p.name }))
  }, [allProjects, myProjects])

  // KPI metrics
  const totalHeadcount = assignableEmployees.length
  const activeTasksCount = useMemo(
    () => allTasks.filter((t) => t.status !== 'DONE').length,
    [allTasks]
  )
  const tasksForReview = useMemo(
    () => allTasks.filter((t) => t.status === 'IN_REVIEW'),
    [allTasks]
  )

  // My Task Runway: combine overdue, today, upcoming, pending (deduplicated, non-DONE)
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
    if (combined.length > 0) return combined
    // Fallback to all active tasks if admin has no directly assigned tasks
    return allTasks.filter((t) => t.status !== 'DONE').slice(0, 12)
  }, [taskData, allTasks])

  // Announcements: prefer unread/dashboard announcements, fallback to published admin announcements
  const displayAnnouncements = useMemo(() => {
    const source = announcements.length > 0 ? announcements : adminAnnouncements
    return source.slice(0, 3)
  }, [announcements, adminAnnouncements])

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

  const handleOpenAnnouncement = async (announcement: any) => {
    setSelectedAnnouncement(announcement)
    if (announcement && announcement.isRead === false) {
      await markAnnouncementAsRead(announcement.id)
      router.refresh()
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Link
          href="/employees"
          className="rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-border-strong transition-colors block"
        >
          <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            TOTAL HEADCOUNT
          </p>
          <p className="text-3xl font-bold text-foreground mt-2 tabular-nums">
            {totalHeadcount}
          </p>
        </Link>

        <Link
          href="/tasks"
          className="rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-border-strong transition-colors block"
        >
          <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            ACTIVE TASKS
          </p>
          <p className="text-3xl font-bold text-foreground mt-2 tabular-nums">
            {activeTasksCount}
          </p>
        </Link>

        <Link
          href="/tasks"
          className="rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-border-strong transition-colors block"
        >
          <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            PENDING APPROVAL
          </p>
          <p className="text-3xl font-bold text-foreground mt-2 tabular-nums">
            {tasksForReview.length}
          </p>
        </Link>

        <div className="rounded-2xl border border-foreground/20 bg-gradient-to-br from-secondary/80 via-card to-card p-5 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            AVG TEAM SCORE
          </p>
          <p className="text-3xl font-bold text-foreground mt-2 tabular-nums">
            0.0/100
          </p>
        </div>
      </div>

      {/* 3. Main 3-Column Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Command Center + Top Contributor */}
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

          {/* Top Contributor Leaderboard */}
          {topContributorData && (
            <TopContributorCard
              data={topContributorData}
              className="w-full max-w-none sm:w-full rounded-2xl sm:rounded-2xl"
            />
          )}
        </div>

        {/* MIDDLE COLUMN: My Task Runway + Tasks for Review */}
        <div className="lg:col-span-5 space-y-5">
          {/* My Task Runway */}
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
              <div className="rounded-xl border border-dashed border-border py-8 text-center">
                <p className="text-xs text-muted-foreground">No active tasks on your runway.</p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                {runwayTasks.map((task) => {
                  const isOverdue = Boolean(task.is_overdue)
                  const priorityColor = PRIORITY_TEXT_COLORS[task.priority] || 'text-muted-foreground'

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

          {/* Tasks for Review */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Tasks for Review
              </h2>
              <Link
                href="/tasks"
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                View All
              </Link>
            </div>

            {tasksForReview.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-8 text-center">
                <p className="text-xs text-muted-foreground">No tasks currently awaiting review.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {tasksForReview.slice(0, 6).map((task) => {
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
                        <span className="text-sm font-medium text-foreground truncate">
                          {task.title}
                        </span>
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
        </div>

        {/* RIGHT COLUMN: Announcements + EOD Submission Status */}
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

            {displayAnnouncements.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-8 text-center">
                <p className="text-xs text-muted-foreground">No active announcements.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {displayAnnouncements.map((announcement) => {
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

          {/* EOD Submission Status */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                EOD Submission Status
              </h2>
              <Link
                href="/admin-eod"
                className={cn(
                  'text-[10px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full border transition-colors',
                  pendingEodSubmissionCount > 0
                    ? 'bg-destructive/10 text-destructive border-destructive/25 hover:bg-destructive/20'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                )}
              >
                {pendingEodSubmissionCount} PENDING
              </Link>
            </div>

            {eodStatusRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-8 text-center">
                <p className="text-xs text-muted-foreground">No active employees found.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[192px] overflow-y-auto pr-1">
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
