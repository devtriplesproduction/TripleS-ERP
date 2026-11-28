import { isPartTimeEmployment } from '@/lib/utils/time'

export const DAILY_WORKING_HOURS_LIMIT = 8
export const PART_TIME_DAILY_WORKING_HOURS_LIMIT = 6

export function getDailyWorkingHoursLimit(employmentType?: string | null): number {
  return isPartTimeEmployment(employmentType)
    ? PART_TIME_DAILY_WORKING_HOURS_LIMIT
    : DAILY_WORKING_HOURS_LIMIT
}

export interface MemberAvailabilityInfo {
  bookedHours: number
  remainingHours: number
  dailyLimitHours?: number
  employmentType?: string | null
  afterTaskRemainingHours?: number
  exceedsLimit?: boolean
  limitingDate?: string
}

export function roundHours(value: number): number {
  return Math.round(value * 100) / 100
}

export function normalizeTaskDate(dateStr?: string | null): string | null {
  if (!dateStr) return null
  const trimmed = String(dateStr).trim()
  if (!trimmed) return null
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/)
  return match ? match[1] : null
}

/**
 * Returns the list of YYYY-MM-DD dates covered by a task's Start Date / Due Date.
 * Caps expansion at 31 days (still including both endpoints) to avoid unbounded loops.
 */
export function getTargetTaskDates(startDate?: string | null, dueDate?: string | null): string[] {
  const start = normalizeTaskDate(startDate)
  const due = normalizeTaskDate(dueDate)

  if (!start && !due) return []
  if (start && !due) return [start]
  if (!start && due) return [due]
  if (start === due) return [start!]

  const first = start! <= due! ? start! : due!
  const last = start! <= due! ? due! : start!

  const dates: string[] = []
  const cursor = new Date(`${first}T00:00:00Z`)
  const end = new Date(`${last}T00:00:00Z`)

  let safety = 0
  while (cursor <= end && safety < 31) {
    dates.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
    safety += 1
  }

  if (!dates.includes(last)) {
    dates.push(last)
  }

  return dates
}

/**
 * Checks whether an existing task applies to a given YYYY-MM-DD date.
 */
export function doesTaskApplyToDate(
  taskStartDate?: string | null,
  taskDueDate?: string | null,
  targetDate?: string | null
): boolean {
  const d = normalizeTaskDate(targetDate)
  if (!d) return false

  const start = normalizeTaskDate(taskStartDate)
  const due = normalizeTaskDate(taskDueDate)

  if (start && due) {
    const first = start <= due ? start : due
    const last = start <= due ? due : start
    return d >= first && d <= last
  }
  if (start) return d === start
  if (due) return d === due
  return false
}

export function formatRemainingHoursBadge(remainingHours: number): string {
  const clamped = Math.max(0, roundHours(remainingHours))
  if (clamped <= 0) return 'Fully booked'
  return `${clamped}h left`
}
