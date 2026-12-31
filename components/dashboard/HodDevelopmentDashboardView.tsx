'use client'

import React, { useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dayjs from 'dayjs'
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FolderKanban,
  User,
  Users,
  Zap,
} from 'lucide-react'
import { AuthUser } from '@/lib/auth'
import { Project, Task } from '@/types/project-management'
import { AssignableEmployee } from '@/lib/actions/team'
const TaskDetailsWizardModal = dynamic(
  () =>
    import('@/components/tasks/TaskDetailsWizardModal').then(
      (mod) => mod.TaskDetailsWizardModal
    ),
  { ssr: false }
)
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import { getInitials, getRankColor } from '@/lib/utils/top-contributor'
import { DashboardWelcomeHeader } from '@/components/dashboard/DashboardWelcomeHeader'
import { DashboardDailyQuickTasksCard } from '@/components/dashboard/DashboardDailyQuickTasksCard'
import type { QuickTask } from '@/types/quick-tasks'

interface HodDevelopmentDashboardViewProps {
  user: AuthUser
  projects: Project[]
  tasks: Task[]
  employees: AssignableEmployee[]
  dailyQuickTasks?: QuickTask[]
  hideHeader?: boolean
}

type TaskStatusFilter = 'ALL' | 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE'

const normalizeTaskStatusKey = (status?: string | null) => {
  const s = (status || '').trim().toUpperCase().replace(/\s+/g, '_')
  if (s === 'COMPLETED') return 'DONE'
  return s
}

const countTasksByStatus = (taskList: Task[]) => {
  const counts = { ALL: taskList.length, TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, DONE: 0 }
  for (const t of taskList) {
    const k = normalizeTaskStatusKey(t.status)
    if (k === 'TODO') counts.TODO += 1
    else if (k === 'IN_PROGRESS') counts.IN_PROGRESS += 1
    else if (k === 'IN_REVIEW') counts.IN_REVIEW += 1
    else if (k === 'DONE') counts.DONE += 1
  }
  return counts
}

const filterTasksByStatus = (taskList: Task[], filter: TaskStatusFilter) =>
  filter === 'ALL'
    ? taskList
    : taskList.filter((t) => normalizeTaskStatusKey(t.status) === filter)

const PROJECT_STATUS_STYLES: Record<string, string> = {
  IN_PROGRESS: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  PLANNED: 'bg-secondary text-muted-foreground border-border',
  ON_HOLD: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
  COMPLETED: 'bg-primary/10 text-foreground border-border',
  CANCELLED: 'bg-destructive/10 text-destructive border-destructive/25',
}

export function HodDevelopmentDashboardView({
  user,
  projects: rawProjects = [],
  tasks: rawTasks = [],
  employees = [],
  dailyQuickTasks = [],
  hideHeader = false,
}: HodDevelopmentDashboardViewProps) {
  const router = useRouter()

  // Strictly scope Developer Dashboard to Development department projects & their tasks
  const projects = useMemo(
    () => rawProjects.filter((p) => (p.department || '').trim().toLowerCase() === 'development'),
    [rawProjects]
  )

  const tasks = useMemo(() => {
    const devProjectIds = new Set(projects.map((p) => p.id))
    return rawTasks.filter((t) => {
      const pid = t.project_id || (t as any).project?.id
      return Boolean(pid && devProjectIds.has(pid))
    })
  }, [rawTasks, projects])
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null)
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [workloadMember, setWorkloadMember] = useState<AssignableEmployee | null>(null)
  const [workloadProject, setWorkloadProject] = useState<Project | null>(null)
  const [workloadStatusFilter, setWorkloadStatusFilter] = useState<TaskStatusFilter>('ALL')
  const [reviewMember, setReviewMember] = useState<{
    id: string | null
    name: string
    photoUrl: string | null
  } | null>(null)
  const [reviewStatusFilter, setReviewStatusFilter] = useState<TaskStatusFilter>('ALL')

  const displayName = user.employee_name || 'Head of Development'

  const isProjectInProgress = (status?: string | null) =>
    (status || '').trim().toUpperCase().replace(/\s+/g, '_') === 'IN_PROGRESS'

  const isProjectCompleted = (status?: string | null) =>
    (status || '').trim().toUpperCase() === 'COMPLETED'

  const isProjectCancelled = (status?: string | null) =>
    (status || '').trim().toUpperCase() === 'CANCELLED'

  const isTaskDone = (status?: string | null) => {
    const s = (status || '').trim().toUpperCase()
    return s === 'DONE' || s === 'COMPLETED'
  }

  // 1. Top 4 KPIs
  const ongoingProjectsCount = useMemo(
    () => projects.filter((p) => isProjectInProgress(p.status)).length,
    [projects]
  )

  const completedThisMonthCount = useMemo(() => {
    const now = dayjs()
    return projects.filter(
      (p) => isProjectCompleted(p.status) && p.updated_at && dayjs(p.updated_at).isSame(now, 'month')
    ).length
  }, [projects])

  const overdueProjectsCount = useMemo(() => {
    const today = dayjs().startOf('day')
    return projects.filter((p) => {
      if (isProjectCompleted(p.status) || isProjectCancelled(p.status)) return false
      if (p.is_overdue) return true
      return Boolean(p.deadline && dayjs(p.deadline).isBefore(today, 'day'))
    }).length
  }, [projects])

  const overdueTasksCount = useMemo(() => {
    const today = dayjs().startOf('day')
    return tasks.filter((t) => {
      if (isTaskDone(t.status)) return false
      if (t.is_overdue) return true
      return Boolean(t.due_date && dayjs(t.due_date).isBefore(today, 'day'))
    }).length
  }, [tasks])

  // 2. Recent Projects (sorted newest first)
  // 2. Recent Projects (In Progress only, sorted newest first)
  const recentProjects = useMemo(() => {
    return projects
      .filter((p) => isProjectInProgress(p.status))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 10)
  }, [projects])

  // Development team members (fallback to all assignable employees if department isn't tagged)
  const devMembers = useMemo(() => {
    const devOnly = employees.filter((e) => e.department?.toLowerCase() === 'development')
    return devOnly.length > 0 ? devOnly : employees
  }, [employees])

  // 3. Team Workload: profile picture, task count and project count per member, sorted by highest project count first
  const teamWorkload = useMemo(() => {
    return devMembers
      .map((member) => {
        const projectCount = projects.filter(
          (p) =>
            p.project_manager_id === member.id ||
            p.members?.some((m) => m.user_id === member.id)
        ).length

        const taskCount = tasks.filter((t) =>
          t.assignees?.some((a) => a.user_id === member.id)
        ).length

        return {
          ...member,
          projectCount,
          taskCount,
        }
      })
      .sort((a, b) => {
        if (b.projectCount !== a.projectCount) return b.projectCount - a.projectCount
        return b.taskCount - a.taskCount
      })
  }, [devMembers, projects, tasks])

  const projectOptions = useMemo(
    () => projects.map((p) => ({ id: p.id, name: p.name })),
    [projects]
  )

  // 4. Leaderboard: completed tasks per Development member, counting only ongoing (In Progress) projects
  const leaderboard = useMemo(() => {
    const ongoingProjectIds = new Set(
      projects.filter((p) => isProjectInProgress(p.status)).map((p) => p.id)
    )

    const devMemberIds = new Set(devMembers.map((m) => m.id))

    const counts = new Map<
      string,
      { id: string; name: string; avatarUrl: string | null; completedCount: number; tasks: Task[] }
    >()

    // Seed lookup with all employees so photo/name are available
    const memberLookup = new Map<string, AssignableEmployee>()
    for (const emp of employees) {
      memberLookup.set(emp.id, emp)
    }

    for (const task of tasks) {
      if (!isTaskDone(task.status)) continue
      const projectId = task.project_id || (task as any).project?.id
      if (!projectId || !ongoingProjectIds.has(projectId)) continue

      for (const assignee of task.assignees || []) {
        const uid = assignee.user_id || assignee.profile?.id
        if (!uid) continue
        if (devMemberIds.size > 0 && !devMemberIds.has(uid)) continue

        const existing = counts.get(uid)
        if (existing) {
          existing.completedCount += 1
          existing.tasks.push(task)
        } else {
          const emp = memberLookup.get(uid)
          const profileName = assignee.profile
            ? `${assignee.profile.first_name || ''} ${assignee.profile.last_name || ''}`.trim()
            : ''
          const rawPhoto = (assignee.profile as any)?.profile_photo
          counts.set(uid, {
            id: uid,
            name: emp?.name || profileName || 'Team Member',
            avatarUrl: emp?.profile_photo || (rawPhoto ? getProfilePhotoUrl(rawPhoto) : null),
            completedCount: 1,
            tasks: [task],
          })
        }
      }
    }

    return Array.from(counts.values())
      .sort((a, b) => b.completedCount - a.completedCount)
      .map((entry, idx) => ({
        ...entry,
        rank: idx + 1,
      }))
  }, [projects, tasks, employees, devMembers])

  // 5. Tasks for Review (same as AdminDashboardView)
  const tasksForReview = useMemo(
    () => tasks.filter((t) => (t.status || '').trim().toUpperCase() === 'IN_REVIEW'),
    [tasks]
  )

  const reviewMemberTasks = useMemo(() => {
    if (!reviewMember) return []
    if (!reviewMember.id) {
      return tasks.filter((t) => !t.assignees || t.assignees.length === 0)
    }
    return tasks.filter((t) =>
      t.assignees?.some((a) => (a.user_id || a.profile?.id) === reviewMember.id)
    )
  }, [tasks, reviewMember])

  const reviewStatusCounts = useMemo(
    () => countTasksByStatus(reviewMemberTasks),
    [reviewMemberTasks]
  )

  const filteredReviewMemberTasks = useMemo(
    () => filterTasksByStatus(reviewMemberTasks, reviewStatusFilter),
    [reviewMemberTasks, reviewStatusFilter]
  )

  // Team Workload Popup data
  const workloadMemberProjects = useMemo(() => {
    if (!workloadMember) return []
    return projects.filter(
      (p) =>
        p.project_manager_id === workloadMember.id ||
        p.members?.some((m) => m.user_id === workloadMember.id)
    )
  }, [projects, workloadMember])

  const workloadProjectTasks = useMemo(() => {
    if (!workloadMember || !workloadProject) return []
    return tasks.filter((t) => {
      const pid = t.project_id || (t as any).project?.id
      if (pid !== workloadProject.id) return false
      return t.assignees?.some((a) => (a.user_id || a.profile?.id) === workloadMember.id)
    })
  }, [tasks, workloadMember, workloadProject])

  const workloadStatusCounts = useMemo(
    () => countTasksByStatus(workloadProjectTasks),
    [workloadProjectTasks]
  )

  const filteredWorkloadProjectTasks = useMemo(
    () => filterTasksByStatus(workloadProjectTasks, workloadStatusFilter),
    [workloadProjectTasks, workloadStatusFilter]
  )

  const renderStatusFilterChips = (
    counts: ReturnType<typeof countTasksByStatus>,
    activeFilter: TaskStatusFilter,
    onChange: (next: TaskStatusFilter) => void
  ) => (
    <div className="flex flex-wrap items-center gap-1.5">
      {(
        [
          { key: 'ALL', label: 'All', count: counts.ALL },
          { key: 'TODO', label: 'Todo', count: counts.TODO },
          { key: 'IN_PROGRESS', label: 'In Progress', count: counts.IN_PROGRESS },
          { key: 'IN_REVIEW', label: 'Review', count: counts.IN_REVIEW },
          { key: 'DONE', label: 'Done', count: counts.DONE },
        ] as const
      ).map((chip) => {
        const active = activeFilter === chip.key
        return (
          <button
            key={chip.key}
            type="button"
            onClick={() => onChange(chip.key)}
            className={cn(
              'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
              active
                ? 'glass-active'
                : 'glass text-muted-foreground hover:text-foreground'
            )}
          >
            {chip.label} ({chip.count})
          </button>
        )
      })}
    </div>
  )

  const renderPopupTaskRows = (taskList: Task[], emptyMessage: string) =>
    taskList.length === 0 ? (
      <div className="h-full flex items-center justify-center rounded-xl border border-dashed border-border p-8 text-center">
        <p className="text-xs text-muted-foreground">{emptyMessage}</p>
      </div>
    ) : (
      <div className="space-y-2.5">
        {taskList.map((task) => (
          <button
            key={task.id}
            type="button"
            onClick={() => setSelectedTask(task)}
            className="w-full rounded-xl border border-border bg-card-nested/50 hover:bg-accent/50 px-3.5 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{task.title}</p>
                <Badge
                  variant="outline"
                  className="shrink-0 text-[10px] font-semibold uppercase px-1.5 py-0 rounded border border-border bg-card text-muted-foreground"
                >
                  {task.status.replace('_', ' ')}
                </Badge>
              </div>
              <div className="flex items-center gap-2 mt-1 text-[11px] text-muted-foreground">
                {task.project_name && (
                  <>
                    <span className="truncate max-w-[180px]">{task.project_name}</span>
                    <span>·</span>
                  </>
                )}
                <span className="uppercase font-semibold">{task.priority}</span>
                {task.due_date && (
                  <>
                    <span>·</span>
                    <span>Due {dayjs(task.due_date).format('DD MMM')}</span>
                  </>
                )}
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
          </button>
        ))}
      </div>
    )

  return (
    <div className="space-y-6">
      {/* Welcome Header */}
      {!hideHeader && (
        <DashboardWelcomeHeader
          name={displayName}
          subtitle="Head of Development | Overview for today"
        />
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        <Link
          href="/projects"
          className="rounded-2xl border border-border bg-card p-3.5 sm:p-5 shadow-xs hover:border-border-strong transition-colors block min-w-0"
        >
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-muted-foreground uppercase truncate">
            ONGOING PROJECTS
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-foreground mt-1.5 sm:mt-2 tabular-nums">
            {ongoingProjectsCount}
          </p>
        </Link>

        <Link
          href="/projects"
          className="rounded-2xl border border-border bg-card p-3.5 sm:p-5 shadow-xs hover:border-border-strong transition-colors block min-w-0"
        >
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-muted-foreground uppercase truncate">
            COMPLETED THIS MONTH
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-foreground mt-1.5 sm:mt-2 tabular-nums">
            {completedThisMonthCount}
          </p>
        </Link>

        <Link
          href="/projects"
          className="rounded-2xl border border-border bg-card p-3.5 sm:p-5 shadow-xs hover:border-border-strong transition-colors block min-w-0"
        >
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-muted-foreground uppercase truncate">
            OVERDUE PROJECTS
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-foreground mt-1.5 sm:mt-2 tabular-nums">
            {overdueProjectsCount}
          </p>
        </Link>

        <Link
          href="/tasks"
          className="rounded-2xl border border-foreground/20 bg-gradient-to-br from-secondary/80 via-card to-card p-3.5 sm:p-5 shadow-xs hover:border-border-strong transition-colors block min-w-0"
        >
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-muted-foreground uppercase truncate">
            OVERDUE TASKS
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-foreground mt-1.5 sm:mt-2 tabular-nums">
            {overdueTasksCount}
          </p>
        </Link>
      </div>

      {/* 1) Recent Projects (Accordion List like EOD Review Rows) */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-foreground shrink-0" />
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Recent Projects
            </h2>
          </div>
          <Link
            href="/projects"
            className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            View All
          </Link>
        </div>

        {recentProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-8 text-center">
            <p className="text-xs text-muted-foreground">No in-progress projects found.</p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
            {recentProjects.map((project) => {
              const isExpanded = expandedProjectId === project.id
              const statusStyle =
                PROJECT_STATUS_STYLES[project.status] || PROJECT_STATUS_STYLES.PLANNED

              return (
                <div
                  key={project.id}
                  className="bg-card-nested/50 text-card-foreground border border-border rounded-xl overflow-hidden transition-all duration-200"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedProjectId((prev) => (prev === project.id ? null : project.id))
                    }
                    aria-expanded={isExpanded}
                    className="w-full px-4 py-3 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_165px_165px_210px_24px] lg:items-center gap-2.5 lg:gap-4 hover:bg-accent/40 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2.5 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-sm font-semibold text-foreground truncate">
                          {project.name}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn(
                            'shrink-0 text-[10px] font-semibold uppercase px-1.5 py-0 rounded border',
                            statusStyle
                          )}
                        >
                          {project.status.replace('_', ' ')}
                        </Badge>
                      </div>
                      <span className="lg:hidden shrink-0 text-muted-foreground">
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 lg:contents text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>Start:</span>
                        <span className="font-medium text-foreground tabular-nums">
                          {project.start_date
                            ? dayjs(project.start_date).format('DD MMM YYYY')
                            : 'Not set'}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>End:</span>
                        <span className="font-medium text-foreground tabular-nums">
                          {project.deadline
                            ? dayjs(project.deadline).format('DD MMM YYYY')
                            : 'Not set'}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <User className="w-3.5 h-3.5 shrink-0" />
                        <span className="shrink-0">Manager:</span>
                        <span className="font-medium text-foreground truncate">
                          {project.project_manager_name || 'Unassigned'}
                        </span>
                      </span>
                    </div>

                    <div className="hidden lg:flex items-center justify-end shrink-0 text-muted-foreground">
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-border bg-muted/20 px-4 py-3.5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Objective
                        </p>
                        <p className="text-foreground/90 mt-1 leading-relaxed whitespace-pre-wrap">
                          {project.objective?.trim() || 'No objective specified.'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Description
                        </p>
                        <p className="text-muted-foreground mt-1 leading-relaxed whitespace-pre-wrap">
                          {project.description?.trim() || 'No description provided.'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Daily Recurring Quick Tasks */}
      <DashboardDailyQuickTasksCard
        userId={user.id}
        userRole={user.role}
        initialTasks={dailyQuickTasks}
        hideWhenEmpty={user.role === 'Admin'}
      />

      {/* 3-Column Bento Grid: Team Workload | Leaderboard | Tasks for Review */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 2) Team Workload */}
        <div className="lg:col-span-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-foreground shrink-0" />
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Team Workload
              </h2>
            </div>
            <span className="text-[11px] font-medium text-muted-foreground">
              {teamWorkload.length} Members
            </span>
          </div>

          {teamWorkload.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-8 text-center">
              <p className="text-xs text-muted-foreground">No development team members found.</p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[196px] overflow-y-auto pr-1">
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
                      {member.designation && (
                        <p className="text-[11px] text-muted-foreground truncate">
                          {member.designation}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-xs tabular-nums">
                    <button
                      type="button"
                      onClick={() => {
                        setWorkloadMember(member)
                        setWorkloadProject(null)
                        setWorkloadStatusFilter('ALL')
                      }}
                      className="px-2 py-0.5 rounded-md border border-border bg-card hover:bg-accent hover:border-border-strong text-foreground font-semibold transition-colors cursor-pointer"
                    >
                      {member.projectCount} {member.projectCount === 1 ? 'Project' : 'Projects'}
                    </button>
                    <span className="text-muted-foreground font-medium">
                      {member.taskCount} {member.taskCount === 1 ? 'Task' : 'Tasks'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3) Leaderboard: Completed Tasks per Member (Ongoing Projects Only) */}
        <div className="lg:col-span-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-foreground shrink-0" />
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Leaderboard
              </h2>
            </div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Ongoing Projects
            </span>
          </div>

          {leaderboard.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-8 text-center">
              <p className="text-xs text-muted-foreground">
                No completed tasks in ongoing projects yet.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[176px] overflow-y-auto pr-1">
              {leaderboard.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    if (entry.tasks[0]) setSelectedTask(entry.tasks[0])
                  }}
                  className="w-full rounded-xl border border-border bg-card-nested/50 hover:bg-accent/50 px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={cn(
                        'w-6 shrink-0 text-xs font-bold tabular-nums',
                        getRankColor(entry.rank)
                      )}
                    >
                      #{entry.rank}
                    </span>
                    <Avatar className="h-7 w-7 rounded-lg shrink-0 border border-border">
                      {entry.avatarUrl && (
                        <AvatarImage
                          src={entry.avatarUrl}
                          alt={entry.name}
                          className="object-cover"
                        />
                      )}
                      <AvatarFallback className="rounded-lg text-[10px] font-semibold bg-secondary text-foreground">
                        {getInitials(entry.name)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-sm font-medium text-foreground truncate">
                      {entry.name}
                    </span>
                  </div>

                  <span className="px-2 py-0.5 rounded-md border border-border bg-card text-xs font-semibold text-foreground tabular-nums shrink-0">
                    {entry.completedCount}{' '}
                    {entry.completedCount === 1 ? 'task' : 'tasks'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 4) Tasks for Review (Same as Admin Dashboard) */}
        <div className="lg:col-span-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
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
              <p className="text-xs text-muted-foreground">
                No tasks currently awaiting review.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[176px] overflow-y-auto pr-1">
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
                          <AvatarImage
                            src={photoUrl}
                            alt={assigneeName}
                            className="object-cover"
                          />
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
                      onClick={() => {
                        const assigneeId = firstAssignee?.id || task.assignees?.[0]?.user_id || null
                        const matchedEmp = assigneeId
                          ? employees.find((e) => e.id === assigneeId)
                          : undefined
                        setReviewStatusFilter('ALL')
                        setReviewMember({
                          id: assigneeId,
                          name: matchedEmp?.name || assigneeName,
                          photoUrl: matchedEmp?.profile_photo || photoUrl,
                        })
                      }}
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

      {/* Team Workload Projects & Tasks Popup (Fixed Size) */}
      <Dialog
        open={Boolean(workloadMember)}
        onOpenChange={(open) => {
          if (!open) {
            setWorkloadMember(null)
            setWorkloadProject(null)
            setWorkloadStatusFilter('ALL')
          }
        }}
      >
        <DialogContent className="w-[95vw] sm:max-w-3xl sm:w-full h-[85vh] flex flex-col p-0 overflow-hidden gap-0">
          {workloadMember && (
            <>
              <DialogHeader className="px-5 py-4 border-b border-border shrink-0 space-y-2.5">
                <div className="flex items-center gap-3 pr-6">
                  <Avatar className="h-10 w-10 shrink-0 border border-border">
                    {workloadMember.profile_photo && (
                      <AvatarImage
                        src={workloadMember.profile_photo}
                        alt={workloadMember.name}
                        className="object-cover"
                      />
                    )}
                    <AvatarFallback className="text-xs font-semibold bg-secondary text-foreground">
                      {getInitials(workloadMember.name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="text-base font-semibold text-foreground truncate">
                      {workloadMember.name}
                    </DialogTitle>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {workloadProject
                        ? `${workloadProject.name} · ${workloadProjectTasks.length} ${workloadProjectTasks.length === 1 ? 'Task' : 'Tasks'}`
                        : `${workloadMemberProjects.length} Assigned ${workloadMemberProjects.length === 1 ? 'Project' : 'Projects'}`}
                    </p>
                  </div>
                </div>

                {workloadProject && (
                  <>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setWorkloadProject(null)
                          setWorkloadStatusFilter('ALL')
                        }}
                        className="h-7 px-2.5 rounded-lg text-xs font-medium gap-1.5"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </Button>
                      <span className="text-xs font-semibold text-foreground truncate">
                        {workloadProject.name}
                      </span>
                    </div>
                    {renderStatusFilterChips(
                      workloadStatusCounts,
                      workloadStatusFilter,
                      setWorkloadStatusFilter
                    )}
                  </>
                )}
              </DialogHeader>

              <div className="flex-1 overflow-y-auto p-5">
                {!workloadProject ? (
                  workloadMemberProjects.length === 0 ? (
                    <div className="h-full flex items-center justify-center rounded-xl border border-dashed border-border p-8 text-center">
                      <p className="text-xs text-muted-foreground">
                        No projects assigned to this employee.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {workloadMemberProjects.map((project) => {
                        const statusStyle =
                          PROJECT_STATUS_STYLES[project.status] || PROJECT_STATUS_STYLES.PLANNED
                        const memberTaskCount = tasks.filter((t) => {
                          const pid = t.project_id || (t as any).project?.id
                          if (pid !== project.id) return false
                          return t.assignees?.some(
                            (a) => (a.user_id || a.profile?.id) === workloadMember.id
                          )
                        }).length
                        const isManager = project.project_manager_id === workloadMember.id

                        return (
                          <button
                            key={project.id}
                            type="button"
                            onClick={() => {
                              setWorkloadProject(project)
                              setWorkloadStatusFilter('ALL')
                            }}
                            className="w-full rounded-xl border border-border bg-card-nested/50 hover:bg-accent/50 px-3.5 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-sm font-semibold text-foreground truncate">
                                  {project.name}
                                </span>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'shrink-0 text-[10px] font-semibold uppercase px-1.5 py-0 rounded border',
                                    statusStyle
                                  )}
                                >
                                  {project.status.replace('_', ' ')}
                                </Badge>
                              </div>
                              <p className="text-[11px] text-muted-foreground mt-1">
                                {isManager ? 'Project Manager' : 'Team Member'} · {memberTaskCount}{' '}
                                {memberTaskCount === 1 ? 'Task' : 'Tasks'}
                              </p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                          </button>
                        )
                      })}
                    </div>
                  )
                ) : (
                  renderPopupTaskRows(
                    filteredWorkloadProjectTasks,
                    `No tasks found for ${workloadMember.name} in this status.`
                  )
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Tasks for Review Employee Popup (Fixed Size, All Statuses with Filter Chips) */}
      <Dialog
        open={Boolean(reviewMember)}
        onOpenChange={(open) => {
          if (!open) {
            setReviewMember(null)
            setReviewStatusFilter('ALL')
          }
        }}
      >
        <DialogContent className="w-[95vw] sm:max-w-3xl sm:w-full h-[85vh] flex flex-col p-0 overflow-hidden gap-0">
          {reviewMember && (
            <>
              <DialogHeader className="px-5 py-4 border-b border-border shrink-0 space-y-3">
                <div className="flex items-center gap-3 pr-6">
                  <Avatar className="h-10 w-10 shrink-0 border border-border">
                    {reviewMember.photoUrl && (
                      <AvatarImage
                        src={reviewMember.photoUrl}
                        alt={reviewMember.name}
                        className="object-cover"
                      />
                    )}
                    <AvatarFallback className="text-xs font-semibold bg-secondary text-foreground">
                      {getInitials(reviewMember.name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="text-base font-semibold text-foreground truncate">
                      {reviewMember.name}
                    </DialogTitle>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {reviewMemberTasks.length}{' '}
                      {reviewMemberTasks.length === 1 ? 'Task' : 'Tasks'} Assigned
                    </p>
                  </div>
                </div>

                {renderStatusFilterChips(
                  reviewStatusCounts,
                  reviewStatusFilter,
                  setReviewStatusFilter
                )}
              </DialogHeader>

              <div className="flex-1 overflow-y-auto p-5">
                {renderPopupTaskRows(
                  filteredReviewMemberTasks,
                  `No tasks found for ${reviewMember.name} in this status.`
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Task Details Wizard Modal */}
      <TaskDetailsWizardModal
        task={selectedTask}
        isOpen={Boolean(selectedTask)}
        onClose={() => setSelectedTask(null)}
        onSuccess={() => {
          setSelectedTask(null)
          router.refresh()
        }}
        projects={projectOptions}
        employees={employees}
        canManage={true}
      />
    </div>
  )
}
