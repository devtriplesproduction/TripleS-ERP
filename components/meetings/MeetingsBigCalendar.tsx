'use client'

import { useState, useMemo } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Video,
  MapPin,
  Clapperboard,
  Plus,
  Clock,
  ExternalLink,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import {
  formatISTRange,
  formatISTTime,
  getEffectiveMeetingStatus,
  getISTDateKey,
  getMeetingCountdownLabel,
  toISTDateTimeParts,
} from '@/lib/utils/meetings'
import type { ErpMeeting } from '@/types/meetings'

export type CalendarViewMode = 'month' | 'week' | 'day'

interface MeetingsBigCalendarProps {
  meetings: ErpMeeting[]
  onSelectMeeting: (meeting: ErpMeeting) => void
  onCreateForDate?: (dateKey: string) => void
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const START_HOUR = 7 // 7 AM IST
const END_HOUR = 22 // 10 PM IST
const TOTAL_HOURS = END_HOUR - START_HOUR + 1
const WEEK_HOUR_HEIGHT = 48
const DAY_HOUR_HEIGHT = 60

function parseDateKey(dateKey: string): Date {
  // Parse at noon IST to avoid DST/midnight edge cases
  return new Date(`${dateKey}T12:00:00+05:30`)
}

function addDaysToKey(dateKey: string, deltaDays: number): string {
  const d = parseDateKey(dateKey)
  d.setUTCDate(d.getUTCDate() + deltaDays)
  return getISTDateKey(d)
}

function getMonthGridKeys(anchorKey: string): { key: string; inMonth: boolean }[] {
  const [yStr, mStr] = anchorKey.split('-')
  const year = Number(yStr)
  const monthIdx = Number(mStr) - 1 // 0-based

  const firstOfMonth = new Date(`${year}-${String(monthIdx + 1).padStart(2, '0')}-01T12:00:00+05:30`)
  const firstWeekday = firstOfMonth.getUTCDay() // 0 = Sun
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate()

  const cells: { key: string; inMonth: boolean }[] = []

  // Leading days from previous month
  const startKey = addDaysToKey(getISTDateKey(firstOfMonth), -firstWeekday)
  const totalCells = firstWeekday + daysInMonth > 35 ? 42 : 35

  for (let i = 0; i < totalCells; i++) {
    const key = addDaysToKey(startKey, i)
    const inMonth = key.startsWith(`${year}-${String(monthIdx + 1).padStart(2, '0')}-`)
    cells.push({ key, inMonth })
  }

  return cells
}

function getWeekDayKeys(anchorKey: string): string[] {
  const d = parseDateKey(anchorKey)
  const weekday = d.getUTCDay()
  const sundayKey = addDaysToKey(anchorKey, -weekday)
  return Array.from({ length: 7 }, (_, i) => addDaysToKey(sundayKey, i))
}

function formatMonthHeading(anchorKey: string): string {
  const d = parseDateKey(anchorKey)
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'long',
    year: 'numeric',
  }).format(d)
}

function formatDayHeading(anchorKey: string): string {
  const d = parseDateKey(anchorKey)
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d)
}

function formatShortDay(dateKey: string): string {
  const d = parseDateKey(dateKey)
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
  }).format(d)
}

function formatHourLabel(hour: number): string {
  if (hour === 0) return '12 AM'
  if (hour === 12) return '12 PM'
  return hour < 12 ? `${hour} AM` : `${hour - 12} PM`
}

interface PositionedEvent {
  meeting: ErpMeeting
  top: number
  height: number
  col: number
  totalCols: number
}

function layoutDayEvents(meetings: ErpMeeting[], hourHeight: number): PositionedEvent[] {
  const sorted = [...meetings].sort(
    (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
  )

  const items = sorted.map((meeting) => {
    const startParts = toISTDateTimeParts(meeting.start_time)
    const endParts = toISTDateTimeParts(meeting.end_time)
    const [sh, sm] = startParts.time.split(':').map(Number)
    const [eh, em] = endParts.time.split(':').map(Number)

    const startMin = Math.max(START_HOUR * 60, sh * 60 + sm)
    let endMin = Math.min((END_HOUR + 1) * 60, eh * 60 + em)
    if (endMin <= startMin) endMin = startMin + 30

    const top = ((startMin - START_HOUR * 60) / 60) * hourHeight
    const height = Math.max(26, ((endMin - startMin) / 60) * hourHeight)

    return { meeting, startMin, endMin, top, height, col: 0, totalCols: 1 }
  })

  // Simple overlap grouping for side-by-side layout
  let group: typeof items = []
  let groupEnd = -1

  const flushGroup = () => {
    if (group.length === 0) return
    const colEnds: number[] = []
    for (const item of group) {
      let placed = -1
      for (let c = 0; c < colEnds.length; c++) {
        if (colEnds[c] <= item.startMin) {
          placed = c
          break
        }
      }
      if (placed === -1) {
        placed = colEnds.length
        colEnds.push(item.endMin)
      } else {
        colEnds[placed] = item.endMin
      }
      item.col = placed
    }
    const totalCols = Math.max(1, colEnds.length)
    for (const item of group) {
      item.totalCols = totalCols
    }
    group = []
    groupEnd = -1
  }

  for (const item of items) {
    if (group.length > 0 && item.startMin >= groupEnd) {
      flushGroup()
    }
    group.push(item)
    groupEnd = Math.max(groupEnd, item.endMin)
  }
  flushGroup()

  return items
}

export function MeetingsBigCalendar({
  meetings,
  onSelectMeeting,
  onCreateForDate,
}: MeetingsBigCalendarProps) {
  const todayKey = getISTDateKey(new Date())
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month')
  const [anchorKey, setAnchorKey] = useState<string>(todayKey)

  const meetingsByDay = useMemo(() => {
    const map = new Map<string, ErpMeeting[]>()
    for (const m of meetings) {
      const key = getISTDateKey(m.start_time)
      const list = map.get(key) || []
      list.push(m)
      map.set(key, list)
    }
    for (const [, list] of map) {
      list.sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
    }
    return map
  }, [meetings])

  const nowParts = toISTDateTimeParts(new Date().toISOString())
  const [nowH, nowM] = nowParts.time.split(':').map(Number)
  const nowMinutes = nowH * 60 + nowM
  const isNowInGrid = nowMinutes >= START_HOUR * 60 && nowMinutes <= (END_HOUR + 1) * 60

  const navigate = (direction: -1 | 1) => {
    if (viewMode === 'month') {
      const [yStr, mStr] = anchorKey.split('-')
      let y = Number(yStr)
      let m = Number(mStr) + direction
      if (m < 1) {
        m = 12
        y -= 1
      } else if (m > 12) {
        m = 1
        y += 1
      }
      setAnchorKey(`${y}-${String(m).padStart(2, '0')}-01`)
    } else if (viewMode === 'week') {
      setAnchorKey(addDaysToKey(anchorKey, direction * 7))
    } else {
      setAnchorKey(addDaysToKey(anchorKey, direction))
    }
  }

  const weekKeys = useMemo(() => getWeekDayKeys(anchorKey), [anchorKey])
  const monthCells = useMemo(() => getMonthGridKeys(anchorKey), [anchorKey])
  const hours = useMemo(
    () => Array.from({ length: TOTAL_HOURS }, (_, i) => START_HOUR + i),
    []
  )

  const heading = (() => {
    if (viewMode === 'month') return formatMonthHeading(anchorKey)
    if (viewMode === 'week') return `${formatShortDay(weekKeys[0])} – ${formatShortDay(weekKeys[6])}`
    return formatDayHeading(anchorKey)
  })()

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
      {/* Calendar Header Toolbar */}
      <div className="px-3.5 sm:px-5 py-3 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-muted/15">
        <div className="flex items-center gap-2 min-w-0">
          <div className="inline-flex items-center rounded-lg border border-border/60 bg-background/40 p-0.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => navigate(-1)}
              aria-label="Previous"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2.5 text-xs font-medium"
              onClick={() => setAnchorKey(todayKey)}
            >
              Today
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => navigate(1)}
              aria-label="Next"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <h2 className="text-sm sm:text-base font-semibold text-foreground truncate ml-1">
            {heading}
          </h2>
        </div>

        {/* View Mode Switcher */}
        <div className="inline-flex rounded-lg border border-border/60 bg-background/40 p-0.5 self-start sm:self-auto shrink-0">
          {(['month', 'week', 'day'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={cn(
                'px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer',
                viewMode === mode
                  ? 'bg-accent text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* MONTH VIEW */}
      {viewMode === 'month' && (
        <>
          {/* Mobile Agenda + 7-Day Week Strip (< 640px) */}
          <div className="sm:hidden p-3 space-y-3">
            <div className="grid grid-cols-7 gap-1">
              {getWeekDayKeys(anchorKey).map((dayKey) => {
                const dayDate = parseDateKey(dayKey)
                const weekdayLetter = WEEKDAYS[dayDate.getUTCDay()].slice(0, 1)
                const dayNum = Number(dayKey.split('-')[2])
                const isSelected = dayKey === anchorKey
                const isToday = dayKey === todayKey
                const hasMeetings = (meetingsByDay.get(dayKey) || []).length > 0

                return (
                  <button
                    key={dayKey}
                    type="button"
                    onClick={() => setAnchorKey(dayKey)}
                    className={cn(
                      'flex flex-col items-center justify-center py-2 rounded-xl border transition-colors cursor-pointer min-h-[54px]',
                      isSelected
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : isToday
                          ? 'bg-primary/10 text-foreground border-primary/40'
                          : 'bg-background/50 text-foreground border-border/50 hover:bg-accent'
                    )}
                  >
                    <span
                      className={cn(
                        'text-[10px] font-medium uppercase',
                        isSelected ? 'text-primary-foreground/80' : 'text-muted-foreground'
                      )}
                    >
                      {weekdayLetter}
                    </span>
                    <span className="text-sm font-bold leading-tight mt-0.5">{dayNum}</span>
                    <span
                      className={cn(
                        'mt-1 h-1 w-1 rounded-full',
                        hasMeetings
                          ? isSelected
                            ? 'bg-primary-foreground'
                            : 'bg-primary'
                          : 'bg-transparent'
                      )}
                    />
                  </button>
                )
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-xs font-semibold text-muted-foreground">
                {formatDayHeading(anchorKey)}
              </p>
              {onCreateForDate && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onCreateForDate(anchorKey)}
                  className="h-8 px-2.5 text-xs shrink-0"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Add
                </Button>
              )}
            </div>

            {(() => {
              const selectedDayMeetings = meetingsByDay.get(anchorKey) || []
              if (selectedDayMeetings.length === 0) {
                return (
                  <div className="rounded-xl border border-dashed border-border/70 bg-muted/15 p-5 text-center space-y-2">
                    <p className="text-xs font-medium text-foreground">No meetings on this day</p>
                    <p className="text-[11px] text-muted-foreground">
                      Tap another date above or schedule a new meeting.
                    </p>
                  </div>
                )
              }

              return (
                <div className="space-y-2">
                  {selectedDayMeetings.map((m) => {
                    const isOnline = m.meeting_mode === 'ONLINE'
                    const effective = getEffectiveMeetingStatus(m)
                    const isLive = effective === 'LIVE'
                    const isCompleted = effective === 'COMPLETED'
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSelectMeeting(m)}
                        className={cn(
                          'w-full text-left p-3 rounded-xl border transition-all active:scale-[0.99] cursor-pointer space-y-1.5',
                          isCompleted
                            ? 'bg-emerald-500/10 border-emerald-500/35'
                            : 'bg-background/70 border-border/70 hover:border-border',
                          isLive && 'ring-1 ring-primary/50'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                            {isLive && (
                              <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
                            )}
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            {formatISTRange(m.start_time, m.end_time)}
                          </span>
                          <Badge variant="outline" className="text-[10px] shrink-0">
                            {isOnline ? (
                              <><Video className="h-3 w-3 mr-1" />Online</>
                            ) : (
                              <><MapPin className="h-3 w-3 mr-1" />In-Person</>
                            )}
                          </Badge>
                        </div>
                        <p className="text-sm font-semibold text-foreground line-clamp-2">
                          {m.title}
                        </p>
                      </button>
                    )
                  })}
                </div>
              )
            })()}
          </div>

          {/* Desktop/Tablet 7-Column Month Grid (>= 640px) */}
          <div className="hidden sm:block overflow-x-auto">
          <div className="min-w-[680px]">
            {/* Weekday headers */}
            <div className="grid grid-cols-7 border-b border-border/60 bg-muted/10">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  {day}
                </div>
              ))}
            </div>

            {/* Day grid */}
            <div className="grid grid-cols-7 divide-x divide-y divide-border/40">
              {monthCells.map(({ key, inMonth }) => {
                const dayMeetings = meetingsByDay.get(key) || []
                const isToday = key === todayKey
                const dayNum = Number(key.split('-')[2])
                const visible = dayMeetings.slice(0, 3)
                const extraCount = dayMeetings.length - visible.length

                return (
                  <div
                    key={key}
                    className={cn(
                      'min-h-[104px] sm:min-h-[120px] p-1.5 sm:p-2 flex flex-col gap-1 group transition-colors',
                      !inMonth && 'bg-muted/15 opacity-60',
                      isToday && 'bg-primary/5'
                    )}
                  >
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAnchorKey(key)
                          setViewMode('day')
                        }}
                        className={cn(
                          'h-6 w-6 rounded-full text-xs font-medium flex items-center justify-center transition-colors cursor-pointer',
                          isToday
                            ? 'bg-primary text-primary-foreground font-bold'
                            : 'text-foreground hover:bg-accent'
                        )}
                        title={`View ${formatShortDay(key)}`}
                      >
                        {dayNum}
                      </button>

                      {onCreateForDate && (
                        <button
                          type="button"
                          onClick={() => onCreateForDate(key)}
                          className="opacity-0 group-hover:opacity-100 h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-opacity cursor-pointer"
                          title={`Schedule meeting on ${formatShortDay(key)}`}
                          aria-label={`Schedule meeting on ${formatShortDay(key)}`}
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-1 min-w-0">
                      {visible.map((m) => {
                        const isOnline = m.meeting_mode === 'ONLINE'
                        const isShooting = m.meeting_mode === 'SHOOTING'
                        const effective = getEffectiveMeetingStatus(m)
                        const isLive = effective === 'LIVE'
                        const isCompleted = effective === 'COMPLETED'
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => onSelectMeeting(m)}
                            className={cn(
                              'w-full text-left px-1.5 py-1 rounded-md text-[11px] leading-tight border truncate flex items-center gap-1 transition-all hover:brightness-110 cursor-pointer',
                              isCompleted
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                : isShooting
                                  ? 'bg-violet-500/15 border-violet-500/40 text-violet-700 dark:text-violet-300'
                                  : isOnline
                                    ? 'bg-accent/80 border-border/80 text-foreground'
                                    : 'bg-amber-500/12 border-amber-500/30 text-amber-700 dark:text-amber-300',
                              isLive && 'ring-1 ring-foreground/40'
                            )}
                            title={`${m.title} (${formatISTRange(m.start_time, m.end_time)})`}
                          >
                            {isLive && (
                              <span className="h-1.5 w-1.5 rounded-full bg-foreground animate-pulse shrink-0" />
                            )}
                            {isShooting && !isLive && (
                              <Clapperboard className="h-2.5 w-2.5 shrink-0 opacity-90" />
                            )}
                            <span className="font-semibold shrink-0">
                              {formatISTTime(m.start_time, false)}
                            </span>
                            <span className="truncate">{m.title}</span>
                          </button>
                        )
                      })}

                      {extraCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setAnchorKey(key)
                            setViewMode('day')
                          }}
                          className="w-full text-left px-1.5 text-[10px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          +{extraCount} more
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
          </div>
        </>
      )}

      {/* WEEK VIEW */}
      {viewMode === 'week' && (
        <div className="overflow-x-auto">
          <div className="min-w-[780px]">
            {/* Day column headers */}
            <div className="grid grid-cols-[60px_repeat(7,1fr)] border-b border-border/60 bg-muted/10">
              <div className="py-2 px-1 text-center text-[10px] font-medium text-muted-foreground flex items-center justify-center">
                IST
              </div>
              {weekKeys.map((key, idx) => {
                const isToday = key === todayKey
                const dayNum = Number(key.split('-')[2])
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setAnchorKey(key)
                      setViewMode('day')
                    }}
                    className={cn(
                      'py-2 border-l border-border/40 flex flex-col items-center gap-0.5 hover:bg-accent/40 transition-colors cursor-pointer',
                      isToday && 'bg-primary/5'
                    )}
                  >
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {WEEKDAYS[idx]}
                    </span>
                    <span
                      className={cn(
                        'h-6 w-6 rounded-full text-xs font-semibold flex items-center justify-center',
                        isToday ? 'bg-primary text-primary-foreground' : 'text-foreground'
                      )}
                    >
                      {dayNum}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Hourly grid */}
            <div className="relative grid grid-cols-[60px_repeat(7,1fr)] max-h-[600px] overflow-y-auto">
              {/* Time labels column */}
              <div className="relative" style={{ height: TOTAL_HOURS * WEEK_HOUR_HEIGHT }}>
                {hours.map((h, i) => (
                  <div
                    key={h}
                    className="absolute right-2 -translate-y-2 text-[10px] text-muted-foreground"
                    style={{ top: i * WEEK_HOUR_HEIGHT }}
                  >
                    {i === 0 ? '' : formatHourLabel(h)}
                  </div>
                ))}
              </div>

              {/* 7 day columns */}
              {weekKeys.map((key) => {
                const isToday = key === todayKey
                const positioned = layoutDayEvents(meetingsByDay.get(key) || [], WEEK_HOUR_HEIGHT)
                const nowTop = ((nowMinutes - START_HOUR * 60) / 60) * WEEK_HOUR_HEIGHT

                return (
                  <div
                    key={key}
                    className={cn(
                      'relative border-l border-border/40',
                      isToday && 'bg-primary/[0.03]'
                    )}
                    style={{ height: TOTAL_HOURS * WEEK_HOUR_HEIGHT }}
                  >
                    {hours.map((h, i) => (
                      <div
                        key={h}
                        className="absolute inset-x-0 border-t border-border/30"
                        style={{ top: i * WEEK_HOUR_HEIGHT }}
                      />
                    ))}

                    {isToday && isNowInGrid && (
                      <div
                        className="absolute inset-x-0 z-20 flex items-center pointer-events-none"
                        style={{ top: nowTop }}
                      >
                        <span className="h-2 w-2 rounded-full bg-red-500 -ml-1 shrink-0" />
                        <span className="h-[1.5px] flex-1 bg-red-500" />
                      </div>
                    )}

                    {positioned.map(({ meeting, top, height, col, totalCols }) => {
                      const isOnline = meeting.meeting_mode === 'ONLINE'
                      const isShooting = meeting.meeting_mode === 'SHOOTING'
                      const effective = getEffectiveMeetingStatus(meeting)
                      const isLive = effective === 'LIVE'
                      const isCompleted = effective === 'COMPLETED'
                      const widthPct = 100 / totalCols
                      const leftPct = col * widthPct

                      return (
                        <button
                          key={meeting.id}
                          type="button"
                          onClick={() => onSelectMeeting(meeting)}
                          style={{
                            top: top + 1,
                            height: Math.max(22, height - 2),
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                          }}
                          className={cn(
                            'absolute z-10 rounded-md px-1.5 py-1 border text-left overflow-hidden flex flex-col gap-0.5 transition-all hover:z-30 hover:brightness-110 cursor-pointer',
                            isCompleted
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                              : isShooting
                                ? 'bg-violet-500/15 border-violet-500/40 text-violet-200'
                                : isOnline
                                  ? 'bg-accent/80 border-border/80 text-foreground'
                                  : 'bg-amber-500/15 border-amber-500/40 text-amber-200',
                            isLive && 'ring-1 ring-foreground/45'
                          )}
                          title={`${meeting.title} • ${formatISTRange(meeting.start_time, meeting.end_time)}`}
                        >
                          <span className="text-[11px] font-semibold leading-tight truncate flex items-center gap-1">
                            {isLive && (
                              <span className="h-1.5 w-1.5 rounded-full bg-foreground animate-pulse shrink-0" />
                            )}
                            {isShooting && !isLive && (
                              <Clapperboard className="h-2.5 w-2.5 shrink-0" />
                            )}
                            <span className="truncate">{meeting.title}</span>
                          </span>
                          {height >= 36 && (
                            <span className="text-[10px] opacity-80 truncate">
                              {formatISTTime(meeting.start_time, true)}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* DAY VIEW */}
      {viewMode === 'day' && (
        <div className="relative grid grid-cols-[64px_1fr] max-h-[640px] overflow-y-auto">
          {/* Hour labels */}
          <div className="relative bg-muted/5" style={{ height: TOTAL_HOURS * DAY_HOUR_HEIGHT }}>
            {hours.map((h, i) => (
              <div
                key={h}
                className="absolute right-2.5 -translate-y-2 text-[11px] text-muted-foreground"
                style={{ top: i * DAY_HOUR_HEIGHT }}
              >
                {i === 0 ? '' : formatHourLabel(h)}
              </div>
            ))}
          </div>

          {/* Day events column */}
          <div
            className={cn(
              'relative border-l border-border/50',
              anchorKey === todayKey && 'bg-primary/[0.02]'
            )}
            style={{ height: TOTAL_HOURS * DAY_HOUR_HEIGHT }}
          >
            {hours.map((h, i) => (
              <div
                key={h}
                className="absolute inset-x-0 border-t border-border/30"
                style={{ top: i * DAY_HOUR_HEIGHT }}
              />
            ))}

            {anchorKey === todayKey && isNowInGrid && (
              <div
                className="absolute inset-x-0 z-20 flex items-center pointer-events-none"
                style={{ top: ((nowMinutes - START_HOUR * 60) / 60) * DAY_HOUR_HEIGHT }}
              >
                <span className="h-2.5 w-2.5 rounded-full bg-red-500 -ml-1.5 shrink-0" />
                <span className="h-[2px] flex-1 bg-red-500" />
              </div>
            )}

            {layoutDayEvents(meetingsByDay.get(anchorKey) || [], DAY_HOUR_HEIGHT).map(
              ({ meeting, top, height, col, totalCols }) => {
                const isOnline = meeting.meeting_mode === 'ONLINE'
                const isShooting = meeting.meeting_mode === 'SHOOTING'
                const effective = getEffectiveMeetingStatus(meeting)
                const isLive = effective === 'LIVE'
                const isCompleted = effective === 'COMPLETED'
                const countdown = getMeetingCountdownLabel(meeting)
                const widthPct = 100 / totalCols
                const leftPct = col * widthPct

                return (
                  <div
                    key={meeting.id}
                    onClick={() => onSelectMeeting(meeting)}
                    style={{
                      top: top + 2,
                      height: Math.max(44, height - 4),
                      left: `calc(${leftPct}% + 6px)`,
                      width: `calc(${widthPct}% - 12px)`,
                    }}
                    className={cn(
                      'absolute z-10 rounded-xl px-3 py-2 border overflow-hidden flex flex-col justify-between gap-1 cursor-pointer transition-all hover:z-30 hover:brightness-110',
                      isCompleted
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : isShooting
                          ? 'bg-violet-500/15 border-violet-500/40 text-violet-200'
                          : isOnline
                            ? 'bg-accent/80 border-border/80 text-foreground'
                            : 'bg-amber-500/12 border-amber-500/35 text-amber-200',
                      isLive && 'ring-1 ring-foreground/45'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-sm font-semibold text-foreground truncate">
                          {meeting.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] opacity-85 mt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 shrink-0" />
                            {formatISTRange(meeting.start_time, meeting.end_time)}
                          </span>
                          {isShooting ? (
                            <span className="inline-flex items-center gap-1">
                              <Clapperboard className="h-3 w-3 shrink-0" />
                              Shoot{meeting.location ? ` • ${meeting.location}` : ''}
                            </span>
                          ) : isOnline ? (
                            <span className="inline-flex items-center gap-1">
                              <Video className="h-3 w-3 shrink-0" />
                              Google Meet
                            </span>
                          ) : (
                            meeting.location && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3 shrink-0" />
                                {meeting.location}
                              </span>
                            )
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] hidden sm:inline-flex',
                            isLive
                              ? 'border-foreground/40 bg-foreground/10 text-foreground animate-pulse'
                              : 'border-border/60 text-muted-foreground'
                          )}
                        >
                          {countdown}
                        </Badge>
                        {isOnline && meeting.meet_link && (
                          <a
                            href={meeting.meet_link}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-secondary/80 hover:bg-secondary border border-border/80 text-foreground text-[10px] font-medium transition-colors"
                          >
                            Join
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                )
              }
            )}

            {(meetingsByDay.get(anchorKey) || []).length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <p className="text-xs text-muted-foreground bg-background/60 px-3 py-1.5 rounded-lg border border-border/50">
                  No meetings scheduled for {formatShortDay(anchorKey)}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
