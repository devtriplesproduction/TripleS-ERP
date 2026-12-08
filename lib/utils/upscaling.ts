import type { UpscalingWindowInfo } from '@/types/upscaling'

export interface ISTDateParts {
  year: number
  month: number
  day: number
}

/**
 * Returns the current year, month (1-12), and day (1-31) in Asia/Kolkata (IST).
 */
export function getISTDateParts(date: Date = new Date()): ISTDateParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  const year = Number(parts.find((p) => p.type === 'year')?.value)
  const month = Number(parts.find((p) => p.type === 'month')?.value)
  const day = Number(parts.find((p) => p.type === 'day')?.value)

  return { year, month, day }
}

/**
 * Computes whether the First-Week Monthly Planning Window (Day 1 to Day 7 in IST)
 * is open for the given target (year, month).
 */
export function getUpscalingPlanningWindow(
  targetYear?: number,
  targetMonth?: number,
  now: Date = new Date()
): UpscalingWindowInfo {
  const ist = getISTDateParts(now)
  const year = targetYear ?? ist.year
  const month = targetMonth ?? ist.month

  const isCurrentISTMonth = year === ist.year && month === ist.month
  const isFirstWeekOpen = isCurrentISTMonth && ist.day >= 1 && ist.day <= 7
  const remainingDays = isFirstWeekOpen ? 7 - ist.day + 1 : 0
  const isPastMonth = year < ist.year || (year === ist.year && month < ist.month)
  const isFutureMonth = year > ist.year || (year === ist.year && month > ist.month)
  const daysInMonth = new Date(year, month, 0).getDate()
  const auditWindowStartDay = Math.max(1, daysInMonth - 6)
  const isLastWeekAuditOpen =
    isPastMonth || (isCurrentISTMonth && ist.day >= auditWindowStartDay)

  return {
    currentYear: ist.year,
    currentMonth: ist.month,
    currentDay: ist.day,
    targetYear: year,
    targetMonth: month,
    isCurrentISTMonth,
    isFirstWeekOpen,
    remainingDays,
    isLastWeekAuditOpen,
    auditWindowStartDay,
    daysInMonth,
    isPastMonth,
    isFutureMonth,
  }
}

/**
 * Formats total minutes as "Xh Ym" (e.g. 90 -> "1h 30m", 45 -> "45m", 0 -> "0m").
 */
export function formatMinutesToDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes || 0))
  const hours = Math.floor(safe / 60)
  const minutes = safe % 60
  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}
