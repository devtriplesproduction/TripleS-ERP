'use client'

import React from 'react'
import { Clock, Video } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { EmployeeReportItem } from '@/lib/actions/time-tracking'

interface EmployeeReportCardProps {
  employee: EmployeeReportItem
  onClick?: () => void
}

/**
 * EmployeeReportCard component
 * Displays an individual employee time tracking summary card with:
 * - Color-coded themes (Vibrant Emerald for active/working staff, Pink for other/clocked out)
 * - Harmonized for both light screens (white theme) and black/dark screens
 * - Circular avatar with uppercase initial and pulsing online indicator for active staff
 * - Name with high-visibility "Active" badge and subtitle ("Yet to start work" or "Worked for 1 day")
 * - Active percentage and "Active Time" label in bold emerald
 * - Middle pill badge ("{N} apps used")
 * - Bottom row with Checked-in time, shift progress bar, and Hours worked
 */
export function EmployeeReportCard({ employee, onClick }: EmployeeReportCardProps) {
  // 1. Calculate active time percentage
  // Active time % = activeMinutes / workedMinutes * 100
  const activePct = employee.workedMinutes > 0
    ? Math.min(100, Math.round((employee.activeMinutes / employee.workedMinutes) * 100))
    : 0

  // 2. Subtitle: "Yet to start work" (if 0 workedMinutes or Not Started) or "Worked for 1 day"
  const isYetToStart = employee.status === 'Not Started' || (employee.workedMinutes === 0 && employee.activeMinutes === 0)
  const subtitle = isYetToStart ? 'Yet to start work' : 'Worked for 1 day'

  // 3. Middle badge: "{N} apps used"
  const appCount = employee.applications?.length || 0

  // 4. Formatted check-in time (e.g. "10:12 am", "09:59 am", "00:00")
  let displayClockIn = '00:00'
  if (!isYetToStart && employee.clockInTime && employee.clockInTime !== '-' && employee.clockInTime !== '--') {
    const clean = employee.clockInTime.trim().toLowerCase()
    const match = clean.match(/^(\d{1,2}):(\d{2})(?:\s*([ap]m))?$/)
    if (match) {
      const hh = match[1].padStart(2, '0')
      const mm = match[2]
      const meridiem = match[3] ? ` ${match[3]}` : ''
      displayClockIn = `${hh}:${mm}${meridiem}`
    } else {
      displayClockIn = clean
    }
  }

  // 5. Formatted 2-digit worked hours (e.g. "09h 16m", "08h 27m", "00h 00m")
  const h = Math.floor((employee.workedMinutes || 0) / 60)
  const m = (employee.workedMinutes || 0) % 60
  const displayWorkedHours = isYetToStart
    ? '00h 00m'
    : `${h.toString().padStart(2, '0')}h ${m.toString().padStart(2, '0')}m`

  const actH = Math.floor((employee.activeMinutes || 0) / 60)
  const actM = (employee.activeMinutes || 0) % 60
  const displayActiveHours = isYetToStart
    ? '00h 00m'
    : `${actH.toString().padStart(2, '0')}h ${actM.toString().padStart(2, '0')}m`

  // 6. Progress percentage for 9-hour workday shift (540 minutes)
  const progressPercent = isYetToStart
    ? 0
    : Math.min(100, Math.max(0, Math.round((employee.workedMinutes / 540) * 100)))

  // 7. Status Category & Harmonized Color Schemes for Active & Inactive Employees:
  // - In Meeting: Distinctive Violet/Purple with pulsing indicator & video icon
  // - Active Employee (Working): Vibrant Emerald Green with pulsing online indicator
  // - On Break Employee: Subtle Warm Amber
  // - Idle Employee: Balanced Slate
  // - Clocked Out Employee: Neutral Card with Clocked Out status
  // - Inactive / Not Started: Clean Muted Card with Inactive badge
  const statusLower = (employee.status || '').toLowerCase()
  const isInMeeting = statusLower === 'in meeting' || Boolean(employee.isInMeeting)
  const isActive = (statusLower === 'working' || statusLower === 'active') && !isInMeeting
  const isOnBreak = statusLower === 'on break'
  const isIdle = statusLower === 'idle'
  const isClockedOut = statusLower === 'clocked out'

  const avatarStatus = (() => {
    if (isInMeeting) {
      return {
        cardClass: "bg-purple-500/10 border-purple-500/30 hover:border-purple-500/50",
        timeClass: "text-purple-600 dark:text-purple-400",
        label: "In a meeting",
      }
    }
    if (isOnBreak) {
      return {
        cardClass: "bg-yellow-500/10 border-yellow-500/30 hover:border-yellow-500/50",
        timeClass: "text-yellow-600 dark:text-yellow-400",
        label: "On Break",
      }
    }
    if (isActive) {
      return {
        cardClass: "bg-green-500/10 border-green-500/30 hover:border-green-500/50",
        timeClass: "text-green-600 dark:text-green-400",
        label: "Active",
      }
    }
    return {
      cardClass: "bg-card border-border/80 dark:border-white/10 hover:border-border dark:hover:border-white/20",
      timeClass: "text-muted-foreground",
      label: "Inactive",
    }
  })()

  const isNeutralMuted = isClockedOut || isYetToStart
  const initial = (employee.name || 'U').trim().charAt(0).toUpperCase()

  return (
    <div
      onClick={onClick}
      className={cn(
        "rounded-xl border p-3 sm:p-3.5 transition-all duration-200 cursor-pointer shadow-xs hover:shadow-md flex flex-col justify-between select-none group min-h-[148px] sm:min-h-[154px]",
        avatarStatus.cardClass
      )}
    >
      {/* Top Section */}
      <div className="flex items-start justify-between gap-2.5">
        {/* Left: Avatar + Name + Subtitle */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            title={avatarStatus.label}
            aria-label={avatarStatus.label}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-border/80 dark:border-white/10 bg-muted/60 dark:bg-zinc-800/80 text-foreground dark:text-zinc-200 font-bold flex items-center justify-center shrink-0 text-xs sm:text-sm shadow-2xs font-sans"
          >
            {initial}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h4 className="font-bold text-neutral-900 dark:text-neutral-100 text-xs sm:text-sm leading-tight truncate group-hover:text-primary transition-colors font-sans">
                {employee.name}
              </h4>
            </div>
            <p className="text-[11px] text-neutral-600 dark:text-neutral-400 font-medium mt-0.5 truncate font-sans">
              {subtitle}
            </p>
          </div>
        </div>

        {/* Right: Active percentage & Exact Active Time */}
        <div className="text-right shrink-0">
          <div className={cn(
            "text-xl sm:text-2xl font-semibold tracking-tight leading-none font-sans",
            isNeutralMuted ? "text-muted-foreground" : "text-foreground"
          )}>
            {activePct}%
          </div>
          <div className={cn(
            "text-xs sm:text-[13px] font-bold tracking-tight mt-0.5 font-sans",
            avatarStatus.timeClass
          )}>
            {displayActiveHours}
          </div>
        </div>
      </div>

      {/* Middle: Pill Badges */}
      <div className="flex items-center justify-center gap-1.5 flex-wrap my-2 sm:my-2.5">
        <span className="inline-flex items-center px-3 py-0.5 rounded-lg text-xs font-medium shadow-2xs font-sans border bg-muted/40 text-muted-foreground border-border/70 dark:bg-white/5 dark:text-zinc-300 dark:border-white/10">
          {appCount} apps used
        </span>
        {((employee.meetingCount && employee.meetingCount > 0) || (employee.meetings && employee.meetings.length > 0)) && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-medium shadow-2xs font-sans border bg-muted/40 text-muted-foreground border-border/70 dark:bg-white/5 dark:text-zinc-300 dark:border-white/10">
            <Video size={11} className="shrink-0" />
            {employee.meetingCount || employee.meetings?.length || 0} {((employee.meetingCount || employee.meetings?.length || 0) === 1) ? 'meeting' : 'meetings'}
            {employee.totalMeetingHours ? ` • ${employee.totalMeetingHours}` : ''}
          </span>
        )}
      </div>

      {/* Bottom Section: Check-in, Progress Bar, Hours worked */}
      <div className="space-y-1 font-sans">
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Check-in time with small clock logo */}
          <div className="text-left shrink-0 flex items-center gap-1">
            <Clock size={11} className="text-neutral-500 dark:text-neutral-400 shrink-0" />
            <span className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-neutral-100 whitespace-nowrap leading-none font-sans">
              {displayClockIn}
            </span>
          </div>

          {/* Progress Timeline Bar */}
          <div className="flex-1 min-w-[36px] sm:min-w-[50px] px-0.5">
            <div className="h-3 sm:h-3.5 w-full rounded-sm bg-zinc-200 dark:bg-zinc-800 overflow-hidden relative border border-border/50 dark:border-white/10">
              <div
                className="h-full rounded-sm transition-all duration-300 bg-zinc-700 dark:bg-zinc-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Hours worked with small clock logo */}
          <div className="text-right shrink-0 flex items-center gap-1 justify-end">
            <Clock size={11} className="text-neutral-500 dark:text-neutral-400 shrink-0" />
            <span className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-neutral-100 whitespace-nowrap leading-none font-sans">
              {displayWorkedHours}
            </span>
          </div>
        </div>

        {/* Labels row directly below times */}
        <div className="flex items-center justify-between text-[11px] text-neutral-600 dark:text-neutral-400 font-medium font-sans">
          <span>Checked-in</span>
          <span>Hours worked</span>
        </div>
      </div>
    </div>
  )
}
