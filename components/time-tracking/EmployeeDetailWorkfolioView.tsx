'use client'

import React, { useState, useMemo, useEffect } from 'react'
import {
  Search,
  ArrowLeft,
  Calendar,
  Camera,
  Clock,
  Laptop,
  Globe,
  Video,
  MessageCircle,
  Folder,
  Scissors,
  Code,
  Building2,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  Check
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { isTimeTrackingExcluded } from '@/lib/utils/time-tracking'
import {
  getEmployeeRecentActivitiesAction,
  type EmployeeReportItem,
  type EmployeeDailyActivityPoint,
} from '@/lib/actions/time-tracking'
import { EmployeeScreenshotsGallery } from './EmployeeScreenshotsGallery'
import { DatePicker } from '@/components/ui/date-picker'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { toast } from 'sonner'

interface EmployeeDetailWorkfolioViewProps {
  selectedEmployee: EmployeeReportItem
  allEmployees: EmployeeReportItem[]
  onSelectEmployee: (emp: EmployeeReportItem) => void
  onBack: () => void
  selectedDate: string
  onDateChange?: (date: string) => void
  onRefresh?: () => void
  loading?: boolean
}

// Pastel pill and donut slice colors matching Workfolio design
const APP_COLORS = [
  { bg: 'bg-[#ede7f6] dark:bg-purple-950/40', text: 'text-[#512da8] dark:text-purple-300', border: 'border-[#d1c4e9] dark:border-purple-800/40', hex: '#b39ddb' },
  { bg: 'bg-[#fce4ec] dark:bg-pink-950/40', text: 'text-[#ad1457] dark:text-pink-300', border: 'border-[#f8bbd0] dark:border-pink-800/40', hex: '#f48fb1' },
  { bg: 'bg-[#e8f5e9] dark:bg-emerald-950/40', text: 'text-[#2e7d32] dark:text-emerald-300', border: 'border-[#c8e6c9] dark:border-emerald-800/40', hex: '#a5d6a7' },
  { bg: 'bg-[#fbe9e7] dark:bg-orange-950/40', text: 'text-[#d84315] dark:text-orange-300', border: 'border-[#ffccbc] dark:border-orange-800/40', hex: '#ffab91' },
  { bg: 'bg-[#fff8e1] dark:bg-amber-950/40', text: 'text-[#b78103] dark:text-amber-300', border: 'border-[#ffecb3] dark:border-amber-800/40', hex: '#ffe082' },
  { bg: 'bg-[#e0f7fa] dark:bg-cyan-950/40', text: 'text-[#00838f] dark:text-cyan-300', border: 'border-[#b2ebf2] dark:border-cyan-800/40', hex: '#80deea' },
  { bg: 'bg-[#e8eaf6] dark:bg-indigo-950/40', text: 'text-[#3949ab] dark:text-indigo-300', border: 'border-[#c5cae9] dark:border-indigo-800/40', hex: '#9fa8da' },
  { bg: 'bg-[#f3e5f5] dark:bg-fuchsia-950/40', text: 'text-[#7b1fa2] dark:text-fuchsia-300', border: 'border-[#e1bee7] dark:border-fuchsia-800/40', hex: '#ce93d8' }
]

function formatHms(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600).toString().padStart(2, '0')
  const m = Math.floor((totalSeconds % 3600) / 60).toString().padStart(2, '0')
  const s = Math.floor(totalSeconds % 60).toString().padStart(2, '0')
  return `${h}h ${m}m ${s}s`
}

function formatTimeAmPm(isoOrTimeStr: string | null | undefined): string {
  if (!isoOrTimeStr) return '-'
  try {
    const d = new Date(isoOrTimeStr)
    if (!isNaN(d.getTime())) {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }).format(d)
    }
    return isoOrTimeStr
  } catch {
    return isoOrTimeStr
  }
}

function formatFullDate(dateStr: string): string {
  try {
    const parts = dateStr.split('-').map(Number)
    if (parts.length === 3) {
      const d = new Date(parts[0], parts[1] - 1, parts[2])
      return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
      }).format(d)
    }
  } catch {
    // fallback
  }
  return dateStr
}

function formatDateShort(dateStr: string): string {
  try {
    const parts = dateStr.split('-').map(Number)
    if (parts.length === 3) {
      const d = new Date(parts[0], parts[1] - 1, parts[2])
      return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: '2-digit'
      }).format(d)
    }
  } catch {
    // fallback
  }
  return dateStr
}

function AppIcon({ name }: { name: string }) {
  const lower = name.toLowerCase()
  if (lower.includes('chrome') || lower.includes('google.com') || lower.includes('brave') || lower.includes('browser')) {
    return <Globe size={13} className="shrink-0 opacity-80" />
  }
  if (lower.includes('meet') || lower.includes('zoom') || lower.includes('teams')) {
    return <Video size={13} className="shrink-0 opacity-80" />
  }
  if (lower.includes('whatsapp') || lower.includes('slack')) {
    return <MessageCircle size={13} className="shrink-0 opacity-80" />
  }
  if (lower.includes('snipping') || lower.includes('screenshot')) {
    return <Scissors size={13} className="shrink-0 opacity-80" />
  }
  if (lower.includes('code') || lower.includes('terminal') || lower.includes('git')) {
    return <Code size={13} className="shrink-0 opacity-80" />
  }
  if (lower.includes('desktop') || lower.includes('explorer') || lower.includes('shell')) {
    return <Folder size={13} className="shrink-0 opacity-80" />
  }
  return <Laptop size={13} className="shrink-0 opacity-80" />
}

/**
 * Donut Chart rendering application distribution
 */
function ApplicationsDonutChart({
  applications
}: {
  applications: Array<{ name: string; percent: number; duration: string }>
}) {
  const [hoveredApp, setHoveredApp] = useState<{ name: string; percent: number; duration: string } | null>(null)

  const radius = 68
  const strokeWidth = 34
  const circumference = 2 * Math.PI * radius

  // Calculate cumulative stroke offsets
  let accumulatedPercent = 0
  const slices = applications.map((app, idx) => {
    const dashLength = (app.percent / 100) * circumference
    const strokeDasharray = `${dashLength} ${circumference - dashLength}`
    const strokeDashoffset = -((accumulatedPercent / 100) * circumference)
    accumulatedPercent += app.percent
    const color = APP_COLORS[idx % APP_COLORS.length]

    return {
      ...app,
      color: color.hex,
      strokeDasharray,
      strokeDashoffset
    }
  })

  if (applications.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-6 text-center text-xs text-muted-foreground">
        <div className="w-40 h-40 rounded-full border-8 border-muted border-dashed flex items-center justify-center">
          <span>No apps</span>
        </div>
      </div>
    )
  }

  return (
    <div className="relative flex flex-col items-center justify-center">
      <svg width="210" height="210" viewBox="0 0 210 210" className="transform -rotate-90">
        {/* Background track circle */}
        <circle
          cx="105"
          cy="105"
          r={radius}
          fill="transparent"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-muted/30"
        />

        {/* Donut slices */}
        {slices.map((slice, idx) => (
          <circle
            key={idx}
            cx="105"
            cy="105"
            r={radius}
            fill="transparent"
            stroke={slice.color}
            strokeWidth={strokeWidth}
            strokeDasharray={slice.strokeDasharray}
            strokeDashoffset={slice.strokeDashoffset}
            className="transition-all duration-300 cursor-pointer hover:opacity-85"
            onMouseEnter={() => setHoveredApp(slice)}
            onMouseLeave={() => setHoveredApp(null)}
          />
        ))}
      </svg>

      {/* Center Hole Tooltip / Summary */}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none p-4">
        {hoveredApp ? (
          <div className="animate-in fade-in zoom-in-95 max-w-[120px]">
            <div className="text-xs font-bold text-foreground truncate">{hoveredApp.name}</div>
            <div className="text-sm font-extrabold text-primary">{hoveredApp.percent}%</div>
            <div className="text-[10px] text-muted-foreground">{hoveredApp.duration}</div>
          </div>
        ) : (
          <div>
            <div className="text-base font-extrabold text-foreground">{applications.length}</div>
            <div className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">Apps</div>
          </div>
        )}
      </div>
    </div>
  )
}

export function EmployeeDetailWorkfolioView({
  selectedEmployee,
  allEmployees,
  onSelectEmployee,
  onBack,
  selectedDate,
  onDateChange,
  onRefresh,
  loading = false
}: EmployeeDetailWorkfolioViewProps) {
  const [memberSearch, setMemberSearch] = useState('')
  const [memberDropdownOpen, setMemberDropdownOpen] = useState(false)
  const [viewTab, setViewTab] = useState<'overview' | 'screenshots'>('overview')
  const [rightTab, setRightTab] = useState<'clock' | 'meetings'>('clock')
  const [recentDays, setRecentDays] = useState<EmployeeDailyActivityPoint[]>([])
  const [activitiesLoading, setActivitiesLoading] = useState(true)
  const [activitiesError, setActivitiesError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setActivitiesLoading(true)
    setActivitiesError(null)

    const reqParams = {
      employeeId: selectedEmployee.id,
      endDate: selectedDate,
    }
    console.log('[ActivitiesChart] Fetching 4-day activities:', reqParams)

    getEmployeeRecentActivitiesAction(reqParams)
      .then((res) => {
        if (cancelled) return
        console.log('[ActivitiesChart] Raw response:', res)
        if (res.success && Array.isArray(res.days)) {
          // Ensure the selected date bar matches the member card's activeMinutes exactly
          const synced = res.days.map((d) =>
            d.date === selectedDate
              ? {
                  ...d,
                  activeSeconds: (selectedEmployee.activeMinutes || 0) * 60,
                  activeMinutes: selectedEmployee.activeMinutes || 0,
                  workedMinutes: selectedEmployee.workedMinutes || 0,
                  clockInTime: selectedEmployee.clockInTime || d.clockInTime,
                  clockOutTime: selectedEmployee.clockOutTime || d.clockOutTime,
                }
              : d
          )
          console.log('[ActivitiesChart] Grouped result:', synced)
          setRecentDays(synced)
        } else {
          const msg = res.error || 'Failed to load recent activities.'
          setActivitiesError(msg)
          toast.error(msg, { position: 'bottom-right' })
        }
      })
      .catch((err: any) => {
        if (cancelled) return
        const msg = err?.message || 'Failed to load recent activities.'
        setActivitiesError(msg)
        toast.error(msg, { position: 'bottom-right' })
      })
      .finally(() => {
        if (!cancelled) setActivitiesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedEmployee.id, selectedEmployee.activeMinutes, selectedEmployee.workedMinutes, selectedEmployee.clockInTime, selectedEmployee.clockOutTime, selectedDate])

  // Filter members list: exclude admin and test users by role or ID, and filter by search query
  const filteredMembers = useMemo(() => {
    const baseList = (allEmployees || []).filter(e => !isTimeTrackingExcluded(e))
    if (!memberSearch.trim()) return baseList
    const q = memberSearch.toLowerCase().trim()
    return baseList.filter(e =>
      e.name.toLowerCase().includes(q) ||
      (e.department && e.department.toLowerCase().includes(q)) ||
      (e.employee_id && e.employee_id.toLowerCase().includes(q))
    )
  }, [allEmployees, memberSearch])

  // Build Clock In & Out Summary intervals
  const summaryIntervals = useMemo(() => {
    const formattedDate = formatFullDate(selectedDate)
    const intervals: Array<{
      id: string
      date: string
      startTime: string
      endTime: string
      durationText: string
      isWork: boolean
      isMeeting?: boolean
      startMs?: number
    }> = []

    if (!selectedEmployee.sessions || selectedEmployee.sessions.length === 0) {
      if (selectedEmployee.workedMinutes > 0) {
        intervals.push({
          id: 'sess-summary',
          date: formattedDate,
          startTime: selectedEmployee.clockInTime || '09:00 AM',
          endTime: selectedEmployee.clockOutTime === 'In Progress' ? 'Working On' : (selectedEmployee.clockOutTime || '06:00 PM'),
          durationText: selectedEmployee.clockOutTime === 'In Progress' ? 'Working On' : `Worked for ${formatHms(selectedEmployee.workedMinutes * 60)}`,
          isWork: true,
          startMs: 0
        })
      } else {
        intervals.push({
          id: 'empty',
          date: formattedDate,
          startTime: '-',
          endTime: '-',
          durationText: 'No clock in / clock out records',
          isWork: false,
          startMs: 0
        })
      }
    } else {
      const sortedSessions = [...selectedEmployee.sessions].sort((a, b) =>
        new Date(a.clock_in).getTime() - new Date(b.clock_in).getTime()
      )

      sortedSessions.forEach((session, sIdx) => {
        const sessionBreaks = (session.breaks || []).sort((a, b) =>
          new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
        )

        if (sessionBreaks.length === 0) {
          const isWorkingNow = !session.clock_out
          const durationSecs = (session.worked_minutes || 0) * 60
          intervals.push({
            id: `sess-${session.id}`,
            date: formattedDate,
            startTime: formatTimeAmPm(session.clock_in),
            endTime: isWorkingNow ? 'Working On' : (session.clock_out ? formatTimeAmPm(session.clock_out) : '-'),
            durationText: isWorkingNow ? 'Working On' : `Worked for ${formatHms(durationSecs)}`,
            isWork: true,
            startMs: new Date(session.clock_in).getTime()
          })
        } else {
          let currentWorkStart = session.clock_in

          sessionBreaks.forEach((brk, bIdx) => {
            const startMs = new Date(currentWorkStart).getTime()
            const breakStartMs = new Date(brk.start_time).getTime()
            const workSecs = Math.max(0, Math.round((breakStartMs - startMs) / 1000))

            if (workSecs > 10) {
              intervals.push({
                id: `sess-${session.id}-w-${bIdx}`,
                date: formattedDate,
                startTime: formatTimeAmPm(currentWorkStart),
                endTime: formatTimeAmPm(brk.start_time),
                durationText: `Worked for ${formatHms(workSecs)}`,
                isWork: true,
                startMs: startMs
              })
            }

            intervals.push({
              id: `sess-${session.id}-b-${bIdx}`,
              date: formattedDate,
              startTime: formatTimeAmPm(brk.start_time),
              endTime: brk.end_time ? formatTimeAmPm(brk.end_time) : 'In Progress',
              durationText: brk.reason || 'Internet interrupted',
              isWork: false,
              startMs: breakStartMs
            })

            if (brk.end_time) {
              currentWorkStart = brk.end_time
            }
          })

          const lastBreak = sessionBreaks[sessionBreaks.length - 1]
          if (lastBreak.end_time) {
            const lastBreakEndMs = new Date(lastBreak.end_time).getTime()
            if (!session.clock_out) {
              intervals.push({
                id: `sess-${session.id}-w-end`,
                date: formattedDate,
                startTime: formatTimeAmPm(lastBreak.end_time),
                endTime: 'Working On',
                durationText: 'Working On',
                isWork: true,
                startMs: lastBreakEndMs
              })
            } else {
              const sessionEndMs = new Date(session.clock_out).getTime()
              const workSecs = Math.max(0, Math.round((sessionEndMs - lastBreakEndMs) / 1000))
              intervals.push({
                id: `sess-${session.id}-w-end`,
                date: formattedDate,
                startTime: formatTimeAmPm(lastBreak.end_time),
                endTime: formatTimeAmPm(session.clock_out),
                durationText: `Worked for ${formatHms(workSecs)}`,
                isWork: true,
                startMs: lastBreakEndMs
              })
            }
          }
        }

        if (sIdx < sortedSessions.length - 1 && session.clock_out) {
          const nextSession = sortedSessions[sIdx + 1]
          intervals.push({
            id: `gap-${session.id}`,
            date: formattedDate,
            startTime: formatTimeAmPm(session.clock_out),
            endTime: formatTimeAmPm(nextSession.clock_in),
            durationText: 'Internet interrupted',
            isWork: false,
            startMs: new Date(session.clock_out).getTime()
          })
        }
      })
    }

    // Include meetings in the intervals list
    if (selectedEmployee.meetings && selectedEmployee.meetings.length > 0) {
      selectedEmployee.meetings.forEach((m) => {
        const durationText = m.isOpen
          ? `${m.title || 'In a Meeting'} (Active)`
          : `${m.title || 'In a Meeting'} (${m.durationFormatted || `${m.durationMinutes}m`})`

        intervals.push({
          id: `meet-${m.id}`,
          date: formattedDate,
          startTime: m.startTimeFormatted,
          endTime: m.endTimeFormatted,
          durationText,
          isWork: false,
          isMeeting: true,
          startMs: new Date(m.startTime).getTime()
        })
      })
    }

    // Sort intervals chronologically
    return intervals.sort((a, b) => (a.startMs || 0) - (b.startMs || 0))
  }, [selectedEmployee, selectedDate])

  // 4-day Activities chart scale & formatting helpers
  const activityScale = useMemo(() => {
    const maxHours = Math.max(...recentDays.map((d) => d.activeSeconds / 3600), 0)
    const axisMax = Math.max(1, Math.ceil(maxHours))
    const halfTick = axisMax % 2 === 0 ? `${axisMax / 2}h` : `${(axisMax / 2).toFixed(1)}h`
    const hasAnyActivity = recentDays.some((d) => d.activeSeconds > 0)
    return { axisMax, halfTick, hasAnyActivity }
  }, [recentDays])

  const formatAxisDateLabel = (dateStr: string): string => {
    try {
      const parts = dateStr.split('-').map(Number)
      if (parts.length === 3) {
        const d = new Date(parts[0], parts[1] - 1, parts[2])
        return new Intl.DateTimeFormat('en-GB', {
          day: '2-digit',
          month: 'short',
        }).format(d)
      }
    } catch {
      // fallback
    }
    return dateStr
  }

  const formatActiveDuration = (seconds: number): string => {
    const totalMins = Math.floor(seconds / 60)
    const h = Math.floor(totalMins / 60)
    const m = totalMins % 60
    return `${h}h ${String(m).padStart(2, '0')}m`
  }

  // Applications list
  const appsList = selectedEmployee.applications || []

  return (
    <div className="space-y-4">
      {/* Top Action / Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 sm:p-4 rounded-2xl border border-border bg-card shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Dashboard"
            title="Back to Dashboard"
            className="h-10 w-10 flex items-center justify-center rounded-xl border border-border bg-muted/30 hover:bg-muted text-foreground transition-all shadow-xs cursor-pointer shrink-0"
          >
            <ArrowLeft size={15} />
          </button>
          <div className="h-5 w-px bg-border hidden sm:block shrink-0" />

          {/* Searchable Members Dropdown */}
          <Popover
            open={memberDropdownOpen}
            onOpenChange={(open) => {
              setMemberDropdownOpen(open)
              if (!open) setMemberSearch('')
            }}
          >
            <PopoverTrigger className="h-10 flex items-center gap-2.5 px-2.5 rounded-xl border border-border/80 bg-muted/20 hover:bg-muted/50 transition-colors cursor-pointer min-w-0 max-w-full">
              <div className="w-7 h-7 rounded-full bg-muted border border-border flex items-center justify-center font-bold text-xs text-foreground shrink-0">
                {(selectedEmployee.name || 'U').trim().charAt(0).toUpperCase()}
              </div>
              <div className="text-left min-w-0">
                <div className="text-xs sm:text-sm font-bold text-foreground truncate leading-tight">
                  {selectedEmployee.name}
                </div>
                <div className="text-[11px] text-muted-foreground font-medium truncate leading-tight">
                  {selectedEmployee.department}
                </div>
              </div>
              <ChevronDown size={14} className="text-muted-foreground shrink-0 ml-0.5" />
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-2 gap-2 rounded-xl border border-border bg-card shadow-lg z-[140]">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search members..."
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-border bg-muted/30 text-foreground placeholder:text-muted-foreground outline-none focus:border-foreground/40 transition-colors"
                />
              </div>
              <div className="space-y-0.5 max-h-64 overflow-y-auto pr-0.5">
                {filteredMembers.length > 0 ? (
                  filteredMembers.map((emp) => {
                    const isSelected = emp.id === selectedEmployee.id
                    const initial = (emp.name || 'U').trim().charAt(0).toUpperCase()
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => {
                          onSelectEmployee(emp)
                          setMemberDropdownOpen(false)
                          setMemberSearch('')
                        }}
                        className={cn(
                          "w-full flex items-center gap-2.5 px-2.5 py-2 text-xs text-left rounded-lg transition-colors cursor-pointer",
                          isSelected
                            ? "bg-accent text-accent-foreground font-semibold"
                            : "text-foreground hover:bg-muted/60"
                        )}
                      >
                        <div className="w-7 h-7 rounded-full bg-muted border border-border flex items-center justify-center font-bold text-[11px] text-foreground shrink-0">
                          {initial}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium leading-tight">{emp.name}</div>
                          <div className="text-[10px] text-muted-foreground truncate leading-tight">
                            {emp.department || 'Staff'}
                          </div>
                        </div>
                        <Check className={cn("h-3.5 w-3.5 shrink-0", isSelected ? "opacity-100" : "opacity-0")} />
                      </button>
                    )
                  })
                ) : (
                  <div className="py-4 text-center text-xs text-muted-foreground">
                    No members found
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Segmented Toggle matching Leave & WFH page */}
        <div className="flex w-fit p-0.5 sm:p-1 glass rounded-xl shrink-0 h-10 items-center overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => {
              setViewTab('overview')
              setRightTab('clock')
            }}
            className={cn(
              "px-2.5 sm:px-3 py-1 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 h-8 whitespace-nowrap shrink-0 cursor-pointer",
              viewTab === 'overview' && rightTab === 'clock'
                ? "glass-active font-semibold"
                : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
            )}
          >
            <Clock size={13} className="shrink-0" />
            <span>Clock In &amp; Out Summary</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewTab('overview')
              setRightTab('meetings')
            }}
            className={cn(
              "px-2.5 sm:px-3 py-1 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 h-8 whitespace-nowrap shrink-0 cursor-pointer",
              viewTab === 'overview' && rightTab === 'meetings'
                ? "glass-active font-semibold"
                : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
            )}
          >
            <Video size={13} className="shrink-0" />
            <span>Meeting Telemetry</span>
          </button>

          <button
            type="button"
            onClick={() => setViewTab('screenshots')}
            className={cn(
              "px-2.5 sm:px-3 py-1 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 h-8 whitespace-nowrap shrink-0 cursor-pointer",
              viewTab === 'screenshots'
                ? "glass-active font-semibold"
                : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
            )}
          >
            <Camera size={13} className="shrink-0" />
            <span>
              Screenshots
              {(selectedEmployee.screenshotCount || selectedEmployee.screenshots?.length || 0) > 0
                ? ` (${selectedEmployee.screenshotCount || selectedEmployee.screenshots?.length})`
                : ''}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Interactive DatePicker Component */}
          <div className="w-[150px]">
            <DatePicker
              value={selectedDate}
              onChange={(d) => {
                if (d && onDateChange) {
                  onDateChange(d)
                }
              }}
              iconLeft
              formatStr="dd MMM, yyyy"
              className="h-10 text-xs font-medium rounded-xl border border-border bg-card hover:bg-muted text-foreground transition-colors shadow-2xs"
            />
          </div>
        </div>
      </div>

      {viewTab === 'screenshots' ? (
        <EmployeeScreenshotsGallery
          key={`${selectedEmployee.id}-${selectedDate}`}
          screenshots={selectedEmployee.screenshots || []}
          employeeName={selectedEmployee.name}
          selectedEmployeeId={selectedEmployee.id}
          selectedEmployeeMeta={{
            name: selectedEmployee.name,
            employee_id: selectedEmployee.employee_id || null,
            department: selectedEmployee.department || null
          }}
          selectedDate={selectedDate}
          onDateChange={onDateChange}
          sessions={selectedEmployee.sessions}
        />
      ) : (
        /* Restructured 2-Column Layout: Left (~330px) Donut + Activities, Right (flex-1) Segmented Toggle + Panel */
        <div className="flex flex-col lg:flex-row gap-5 items-start">
          {/* LEFT COLUMN (Desktop): Apps Donut + Activities (renders below toggle panel on mobile/tablet) */}
          <div className="order-2 lg:order-1 w-full lg:w-[330px] lg:shrink-0 space-y-5 min-w-0">
            {/* 1. Observed Applications Donut Chart + App List Below */}
            <div className="p-5 rounded-2xl border border-border bg-card shadow-xs space-y-4">
              <div className="flex flex-col items-center justify-center">
                <ApplicationsDonutChart applications={appsList} />
              </div>

              <div className="border-t border-border/60 pt-4 space-y-2 max-h-72 overflow-y-auto pr-1">
                {appsList.length > 0 ? (
                  appsList.map((app, idx) => {
                    const color = APP_COLORS[idx % APP_COLORS.length]
                    return (
                      <div
                        key={idx}
                        className={cn(
                          "flex items-center justify-between px-3.5 py-2 rounded-full border text-xs transition-colors",
                          color.bg, color.text, color.border
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <AppIcon name={app.name} />
                          <span className="truncate font-medium">{app.name}</span>
                        </div>
                        <span className="text-[10px] text-muted-foreground/80 shrink-0 ml-2">
                          neutral
                        </span>
                      </div>
                    )
                  })
                ) : (
                  <div className="py-6 text-center text-xs text-muted-foreground italic">
                    No applications recorded for this date.
                  </div>
                )}
              </div>
            </div>

            {/* 2. Activities Bar Chart (Last 4 Days) */}
            <div className="p-5 rounded-2xl border border-border bg-card shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold text-foreground">Activities</h3>
                <span className="text-[11px] text-muted-foreground font-medium">Last 4 days</span>
              </div>

              {activitiesLoading ? (
                <div className="h-48 pt-2 flex flex-col justify-between">
                  <div className="h-full pl-10 grid grid-cols-4 gap-3 items-end pb-2">
                    <div className="w-8 sm:w-10 mx-auto h-16 rounded-t-md bg-muted/50 animate-pulse" />
                    <div className="w-8 sm:w-10 mx-auto h-28 rounded-t-md bg-muted/50 animate-pulse" />
                    <div className="w-8 sm:w-10 mx-auto h-20 rounded-t-md bg-muted/50 animate-pulse" />
                    <div className="w-8 sm:w-10 mx-auto h-32 rounded-t-md bg-muted/50 animate-pulse" />
                  </div>
                  <div className="pl-10 grid grid-cols-4 gap-3">
                    <div className="h-3 w-10 mx-auto rounded bg-muted/40 animate-pulse" />
                    <div className="h-3 w-10 mx-auto rounded bg-muted/40 animate-pulse" />
                    <div className="h-3 w-10 mx-auto rounded bg-muted/40 animate-pulse" />
                    <div className="h-3 w-10 mx-auto rounded bg-muted/40 animate-pulse" />
                  </div>
                </div>
              ) : activitiesError ? (
                <div className="h-48 flex flex-col items-center justify-center text-center text-xs text-muted-foreground rounded-xl border border-dashed border-border/70 bg-muted/10 px-4">
                  <AlertCircle size={18} className="mb-1.5 opacity-60 text-destructive" />
                  <span>Unable to load activity data.</span>
                </div>
              ) : !activityScale.hasAnyActivity ? (
                <div className="h-48 flex flex-col items-center justify-center text-center text-xs text-muted-foreground rounded-xl border border-dashed border-border/70 bg-muted/10">
                  <Clock size={18} className="mb-1.5 opacity-40" />
                  <span>No activity</span>
                </div>
              ) : (
                <div className="pt-2">
                  {/* Plot area with explicit height so percentage bar heights resolve */}
                  <div className="relative h-48">
                    {/* Y-axis horizontal guidelines & tick labels (0, half, max) */}
                    <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="w-8 text-right tabular-nums shrink-0">{activityScale.axisMax}h</span>
                        <div className="flex-1 border-b border-border/40 border-dashed" />
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="w-8 text-right tabular-nums shrink-0">{activityScale.halfTick}</span>
                        <div className="flex-1 border-b border-border/40 border-dashed" />
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="w-8 text-right tabular-nums shrink-0">0h</span>
                        <div className="flex-1 border-b border-border" />
                      </div>
                    </div>

                    {/* 4 Bars aligned to the bottom baseline */}
                    <div className="relative z-10 h-full pl-10 pb-[7px] pt-[7px] grid grid-cols-4 gap-3 items-end">
                      {recentDays.map((day) => {
                        const hours = day.activeSeconds / 3600
                        const heightPct = Math.min(100, (hours / activityScale.axisMax) * 100)
                        const isEmpty = day.activeSeconds <= 0
                        const labelDate = formatAxisDateLabel(day.date)
                        const activeLabel = formatActiveDuration(day.activeSeconds)
                        const clockLabel =
                          day.clockInTime && day.clockInTime !== '-'
                            ? `${day.clockInTime} – ${day.clockOutTime || '-'}`
                            : 'No clock-in'

                        return (
                          <div
                            key={day.date}
                            className="h-full flex flex-col items-center justify-end relative group"
                          >
                            {/* Hover Tooltip */}
                            <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-2 -translate-y-full left-1/2 -translate-x-1/2 px-2.5 py-1.5 rounded-lg bg-popover text-popover-foreground text-[11px] shadow-md whitespace-nowrap pointer-events-none border border-border z-20 text-center">
                              <div className="font-semibold text-foreground">{labelDate}</div>
                              <div className="font-medium text-foreground/90">{activeLabel} active</div>
                              <div className="text-[10px] text-muted-foreground">{clockLabel}</div>
                            </div>

                            {isEmpty ? (
                              <div className="flex flex-col items-center gap-1 w-full">
                                <span className="text-[10px] text-muted-foreground/80 font-medium leading-none">
                                  0h
                                </span>
                                <div className="w-8 sm:w-10 h-[3px] rounded-t-sm bg-border/80" />
                              </div>
                            ) : (
                              <div
                                className={cn(
                                  "w-8 sm:w-10 rounded-t-md transition-all duration-300 cursor-pointer",
                                  day.isToday
                                    ? "bg-foreground dark:bg-zinc-200 hover:opacity-90"
                                    : "bg-zinc-400/75 dark:bg-zinc-500/75 hover:bg-zinc-400 dark:hover:bg-zinc-400"
                                )}
                                style={{ height: `${heightPct}%`, minHeight: '6px' }}
                              />
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Separate X-axis labels row below the plot baseline */}
                  <div className="pl-10 pt-2 grid grid-cols-4 gap-3 text-center">
                    {recentDays.map((day) => (
                      <span
                        key={day.date}
                        className={cn(
                          "text-[11px] truncate",
                          day.isToday
                            ? "text-foreground font-semibold"
                            : "text-muted-foreground font-medium"
                        )}
                      >
                        {formatAxisDateLabel(day.date)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN (Desktop): Selected Panel (renders first below header on mobile/tablet) */}
          <div className="order-1 lg:order-2 w-full lg:flex-1 space-y-4 min-w-0">
            {rightTab === 'meetings' ? (
              /* Meetings Telemetry Metric Card */
              <div className="p-5 rounded-2xl border border-border bg-card shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center border border-purple-500/20">
                      <Video size={15} />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-foreground">Meetings Telemetry</h3>
                      <p className="text-[11px] text-muted-foreground">Recorded meeting activities & sync telemetry</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {selectedEmployee.isInMeeting && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30 animate-pulse">
                        <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                        Currently In a Meeting
                      </span>
                    )}
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/50 border border-border text-xs font-medium text-foreground">
                      <span className="font-bold text-purple-600 dark:text-purple-400">
                        {selectedEmployee.meetingCount || selectedEmployee.meetings?.length || 0}
                      </span>
                      <span>{(selectedEmployee.meetingCount || selectedEmployee.meetings?.length || 0) === 1 ? 'Meeting' : 'Meetings'}</span>
                      <span className="text-muted-foreground">•</span>
                      <span className="text-muted-foreground">
                        {selectedEmployee.totalMeetingHours || '0m total'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Detailed list of all meetings */}
                {(selectedEmployee.meetings && selectedEmployee.meetings.length > 0) ? (
                  <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/40 text-muted-foreground font-semibold border-b border-border">
                        <tr>
                          <th className="py-2.5 px-4">Meeting Title</th>
                          <th className="py-2.5 px-4">Start Time</th>
                          <th className="py-2.5 px-4">End Time</th>
                          <th className="py-2.5 px-4">Duration</th>
                          <th className="py-2.5 px-4 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {selectedEmployee.meetings.map((m) => (
                          <tr key={m.id} className="hover:bg-muted/30 transition-colors">
                            <td className="py-3 px-4 font-medium text-foreground">
                              <div className="flex items-center gap-2">
                                <Video size={13} className="text-purple-600 dark:text-purple-400 shrink-0" />
                                <span className="truncate max-w-[200px] sm:max-w-xs">{m.title || 'In a Meeting'}</span>
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap font-mono text-foreground/90">
                              {m.startTimeFormatted}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap font-mono text-foreground/90">
                              {m.endTimeFormatted}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap font-mono">
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20">
                                {m.durationFormatted}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap text-right">
                              {m.isOpen ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30">
                                  <span className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
                                  In Progress
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-muted text-muted-foreground border border-border">
                                  <CheckCircle2 size={10} className="text-emerald-500" />
                                  Completed
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-6 px-4 rounded-xl border border-dashed border-border/80 text-center text-xs text-muted-foreground bg-muted/10">
                    <Video size={20} className="mx-auto mb-1.5 opacity-40 text-muted-foreground" />
                    <span>No meetings recorded for this date.</span>
                  </div>
                )}
              </div>
            ) : (
              /* Clock In & Out Summary Table */
              <div className="p-5 rounded-2xl border border-border bg-card shadow-xs space-y-3">
                <div className="flex items-center gap-2">
                  <Clock size={14} className="text-foreground shrink-0" />
                  <h3 className="text-sm sm:text-base font-bold text-foreground">Clock In & Out Summary</h3>
                </div>

                {summaryIntervals.length === 0 || (summaryIntervals.length === 1 && summaryIntervals[0].id === 'empty') ? (
                  <div className="py-6 px-4 rounded-xl border border-dashed border-border/80 text-center text-xs text-muted-foreground bg-muted/10">
                    <Clock size={20} className="mx-auto mb-1.5 opacity-40 text-muted-foreground" />
                    <span>No clock in / clock out records for this date.</span>
                  </div>
                ) : (
                  <div className="overflow-x-auto overflow-y-auto max-h-[360px] rounded-xl border border-border custom-scrollbar">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-muted text-muted-foreground font-semibold border-b border-border">
                        <tr>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Start Time</th>
                          <th className="py-3 px-4">End Time</th>
                          <th className="py-3 px-4">Activity Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {summaryIntervals.map((row) => (
                          <tr
                            key={row.id}
                            className={cn(
                              "transition-colors",
                              row.isMeeting
                                ? "bg-purple-50/80 dark:bg-purple-950/25 text-purple-700 dark:text-purple-300 font-medium"
                                : row.isWork
                                  ? "bg-[#eaf8ec] dark:bg-emerald-950/25 text-[#1b5e20] dark:text-emerald-200 font-medium"
                                  : "bg-card text-muted-foreground"
                            )}
                          >
                            <td className="py-3 px-4 whitespace-nowrap">{row.date}</td>
                            <td className="py-3 px-4 whitespace-nowrap font-medium">
                              <span className="inline-flex items-center gap-1 font-mono">
                                {row.isMeeting ? (
                                  <Video size={11} className="text-purple-600 dark:text-purple-400 shrink-0" />
                                ) : (
                                  row.startTime !== '-' && <Clock size={11} className="text-muted-foreground shrink-0" />
                                )}
                                <span>{row.startTime}</span>
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap font-medium">
                              <span className="inline-flex items-center gap-1 font-mono">
                                {row.isMeeting ? (
                                  row.endTime !== 'In Progress' && <Clock size={11} className="text-purple-600 dark:text-purple-400 shrink-0" />
                                ) : (
                                  row.endTime !== '-' && row.endTime !== 'Working On' && <Clock size={11} className="text-muted-foreground shrink-0" />
                                )}
                                <span>{row.endTime}</span>
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">{row.durationText}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

