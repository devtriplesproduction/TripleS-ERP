import type { Project, Task } from '@/types/project-management'

export type DeadlineBucket = 'overdue' | 'today' | 'week' | 'upcoming'

export type DeadlineItemKind = 'task' | 'project' | 'milestone'

export interface DeadlineItem {
  id: string
  kind: DeadlineItemKind
  title: string
  subtitle: string | null
  dueDateKey: string // YYYY-MM-DD in IST
  bucket: DeadlineBucket
  daysDelta: number // negative = overdue days, 0 = today, positive = days ahead
  priority?: string | null
  status?: string | null
  href: string
}

export interface GroupedDeadlines {
  overdue: DeadlineItem[]
  today: DeadlineItem[]
  week: DeadlineItem[]
  upcoming: DeadlineItem[]
}

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/**
 * Returns YYYY-MM-DD in IST (Asia/Kolkata) for a given Date or ISO/date string.
 */
export function toISTDateKey(input: Date | string): string | null {
  if (typeof input === 'string') {
    const trimmed = input.trim()
    if (!trimmed) return null
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed
    }
    const parsed = new Date(trimmed)
    if (Number.isNaN(parsed.getTime())) return null
    return IST_DATE_FORMATTER.format(parsed)
  }
  if (Number.isNaN(input.getTime())) return null
  return IST_DATE_FORMATTER.format(input)
}

/**
 * Computes signed day difference between two YYYY-MM-DD keys (target - reference).
 */
export function diffDateKeysInDays(targetKey: string, referenceKey: string): number {
  const [ty, tm, td] = targetKey.split('-').map(Number)
  const [ry, rm, rd] = referenceKey.split('-').map(Number)
  const targetMs = Date.UTC(ty, tm - 1, td)
  const refMs = Date.UTC(ry, rm - 1, rd)
  return Math.round((targetMs - refMs) / 86_400_000)
}

export function classifyDeadlineBucket(daysDelta: number): DeadlineBucket {
  if (daysDelta < 0) return 'overdue'
  if (daysDelta === 0) return 'today'
  if (daysDelta <= 7) return 'week'
  return 'upcoming'
}

export function formatDeadlineCountdown(daysDelta: number): string {
  if (daysDelta < 0) {
    const abs = Math.abs(daysDelta)
    return `${abs}d overdue`
  }
  if (daysDelta === 0) return 'Due today'
  if (daysDelta === 1) return 'Tomorrow'
  return `In ${daysDelta}d`
}

export function buildDeadlineItems(params: {
  tasks: Task[]
  projects: Project[]
  taskBaseHref: '/tasks' | '/my-tasks'
  referenceDate?: Date
}): DeadlineItem[] {
  const todayKey = toISTDateKey(params.referenceDate ?? new Date())
  if (!todayKey) return []

  const items: DeadlineItem[] = []

  for (const task of params.tasks) {
    if (task.status === 'DONE' || !task.due_date) continue
    const dueKey = toISTDateKey(task.due_date)
    if (!dueKey) continue
    const daysDelta = diffDateKeysInDays(dueKey, todayKey)
    items.push({
      id: `task-${task.id}`,
      kind: 'task',
      title: task.title,
      subtitle: task.project_name || task.task_id_display || null,
      dueDateKey: dueKey,
      bucket: classifyDeadlineBucket(daysDelta),
      daysDelta,
      priority: task.priority,
      status: task.status,
      href: task.project_id ? `/projects/${task.project_id}` : params.taskBaseHref,
    })
  }

  for (const project of params.projects) {
    if (project.status === 'COMPLETED' || project.status === 'CANCELLED') continue

    if (project.deadline) {
      const dueKey = toISTDateKey(project.deadline)
      if (dueKey) {
        const daysDelta = diffDateKeysInDays(dueKey, todayKey)
        items.push({
          id: `project-${project.id}`,
          kind: 'project',
          title: project.name,
          subtitle: project.client_name || project.project_id_display || null,
          dueDateKey: dueKey,
          bucket: classifyDeadlineBucket(daysDelta),
          daysDelta,
          priority: project.priority,
          status: project.status,
          href: `/projects/${project.id}`,
        })
      }
    }

    if (Array.isArray(project.milestones)) {
      project.milestones.forEach((milestone, idx) => {
        if (milestone.status === 'COMPLETED' || !milestone.due_date) return
        const dueKey = toISTDateKey(milestone.due_date)
        if (!dueKey) return
        const daysDelta = diffDateKeysInDays(dueKey, todayKey)
        items.push({
          id: `milestone-${project.id}-${milestone.id || idx}`,
          kind: 'milestone',
          title: `${project.name} — ${milestone.name}`,
          subtitle: milestone.deliverables || project.client_name || 'Milestone',
          dueDateKey: dueKey,
          bucket: classifyDeadlineBucket(daysDelta),
          daysDelta,
          priority: project.priority,
          status: milestone.status || project.status,
          href: `/projects/${project.id}`,
        })
      })
    }
  }

  items.sort((a, b) => {
    if (a.daysDelta !== b.daysDelta) return a.daysDelta - b.daysDelta
    return a.title.localeCompare(b.title)
  })

  return items
}

export function groupDeadlineItems(items: DeadlineItem[]): GroupedDeadlines {
  const grouped: GroupedDeadlines = {
    overdue: [],
    today: [],
    week: [],
    upcoming: [],
  }
  for (const item of items) {
    grouped[item.bucket].push(item)
  }
  return grouped
}
