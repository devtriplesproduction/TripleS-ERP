'use client'

import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import Link from 'next/link'
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Video,
  MapPin,
  Clapperboard,
  ExternalLink,
  Plus,
  ArrowRight,
  Clock,
} from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { getNavbarUpcomingMeetingsAction } from '@/lib/actions/meetings'
import {
  formatISTDate,
  formatISTRange,
  getEffectiveMeetingStatus,
  getISTDateKey,
  getMeetingCountdownLabel,
} from '@/lib/utils/meetings'
import type { ErpMeeting, NavbarMeetingsPayload } from '@/types/meetings'

const POLL_INTERVAL_MS = 60_000

const EMPTY_PAYLOAD: NavbarMeetingsPayload = {
  liveMeeting: null,
  nextMeeting: null,
  upcoming: [],
  totalToday: 0,
}

const MINI_WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

function getMiniMonthCells(monthAnchorKey: string): { key: string; inMonth: boolean }[] {
  const [yStr, mStr] = monthAnchorKey.split('-')
  const year = Number(yStr)
  const monthIdx = Number(mStr) - 1
  const first = new Date(`${year}-${String(monthIdx + 1).padStart(2, '0')}-01T12:00:00+05:30`)
  const firstWeekday = first.getUTCDay()
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate()
  const totalCells = firstWeekday + daysInMonth > 35 ? 42 : 35
  const start = new Date(first)
  start.setUTCDate(start.getUTCDate() - firstWeekday)

  const prefix = `${year}-${String(monthIdx + 1).padStart(2, '0')}-`
  const cells: { key: string; inMonth: boolean }[] = []
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(start)
    d.setUTCDate(start.getUTCDate() + i)
    const key = getISTDateKey(d)
    cells.push({ key, inMonth: key.startsWith(prefix) })
  }
  return cells
}

function shiftMonthKey(anchorKey: string, delta: -1 | 1): string {
  const [yStr, mStr] = anchorKey.split('-')
  let y = Number(yStr)
  let m = Number(mStr) + delta
  if (m < 1) {
    m = 12
    y -= 1
  } else if (m > 12) {
    m = 1
    y += 1
  }
  return `${y}-${String(m).padStart(2, '0')}-01`
}

function formatMiniMonthLabel(anchorKey: string): string {
  const d = new Date(`${anchorKey}T12:00:00+05:30`)
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    year: 'numeric',
  }).format(d)
}

export function MeetingsNavbarWidget() {
  const [isOpen, setIsOpen] = useState(false)
  const [data, setData] = useState<NavbarMeetingsPayload>(EMPTY_PAYLOAD)
  const [nowTick, setNowTick] = useState<number>(() => Date.now())
  const todayInitialKey = getISTDateKey(new Date(nowTick))
  const [monthAnchor, setMonthAnchor] = useState<string>(todayInitialKey)
  const [selectedDayKey, setSelectedDayKey] = useState<string>(todayInitialKey)
  const isMountedRef = useRef(true)

  const fetchUpcoming = useCallback(async () => {
    try {
      const res = await getNavbarUpcomingMeetingsAction()
      if (!isMountedRef.current || !res.success || !res.data) return
      setData(res.data)
      setNowTick(Date.now())
    } catch {
      // Ignore transient network errors during background refresh
    }
  }, [])

  useEffect(() => {
    isMountedRef.current = true
    fetchUpcoming()

    const intervalId = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchUpcoming()
      }
    }, POLL_INTERVAL_MS)

    const handleUpdate = () => fetchUpcoming()
    const handleFocus = () => fetchUpcoming()
    window.addEventListener('erp-meetings-updated', handleUpdate)
    window.addEventListener('focus', handleFocus)

    return () => {
      isMountedRef.current = false
      clearInterval(intervalId)
      window.removeEventListener('erp-meetings-updated', handleUpdate)
      window.removeEventListener('focus', handleFocus)
    }
  }, [fetchUpcoming])

  const now = new Date(nowTick)
  const featured: ErpMeeting | null = data.liveMeeting || data.nextMeeting
  const isFeaturedLive = Boolean(data.liveMeeting)
  const hasUpcoming = data.upcoming.length > 0

  const todayKey = getISTDateKey(now)

  const meetingsByDay = useMemo(() => {
    const map = new Map<string, ErpMeeting[]>()
    for (const m of data.upcoming) {
      const k = getISTDateKey(m.start_time)
      const list = map.get(k) || []
      list.push(m)
      map.set(k, list)
    }
    return map
  }, [data.upcoming])

  const miniCells = useMemo(() => getMiniMonthCells(monthAnchor), [monthAnchor])
  const selectedDayMeetings = meetingsByDay.get(selectedDayKey) || []

  const renderMeetingRow = (meeting: ErpMeeting) => {
    const effective = getEffectiveMeetingStatus(meeting, now)
    const isLive = effective === 'LIVE'
    const isOnline = meeting.meeting_mode === 'ONLINE'
    const isShooting = meeting.meeting_mode === 'SHOOTING'
    const countdown = getMeetingCountdownLabel(meeting, now)
    const isToday = getISTDateKey(meeting.start_time) === todayKey

    return (
      <div
        key={meeting.id}
        className={cn(
          'px-4 py-2.5 hover:bg-accent/40 transition-colors space-y-1.5',
          isLive && 'bg-accent/40'
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs sm:text-sm font-semibold text-foreground truncate">
              {meeting.title}
            </p>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Clock className="h-3 w-3 shrink-0" />
              <span>
                {isToday ? 'Today' : formatISTDate(meeting.start_time)} •{' '}
                {formatISTRange(meeting.start_time, meeting.end_time)}
              </span>
            </div>
          </div>

          <Badge
            variant="outline"
            className={cn(
              'text-[10px] shrink-0',
              isLive
                ? 'border-foreground/40 bg-foreground/10 text-foreground animate-pulse'
                : 'border-border/60 text-muted-foreground'
            )}
          >
            {countdown}
          </Badge>
        </div>

        <div className="flex items-center justify-between gap-2">
          {isOnline ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-foreground font-medium">
              <Video className="h-3 w-3 shrink-0" />
              Online • Meet
            </span>
          ) : isShooting ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-violet-300 font-medium truncate">
              <Clapperboard className="h-3 w-3 shrink-0" />
              <span className="truncate">Shoot{meeting.location ? ` • ${meeting.location}` : ''}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 font-medium truncate">
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">{meeting.location || 'In-person'}</span>
            </span>
          )}

          {isOnline && meeting.meet_link && (
            <a
              href={meeting.meet_link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-secondary/80 hover:bg-secondary border border-border/80 text-foreground text-[11px] font-medium transition-colors shrink-0"
            >
              Join Meet
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
        </div>
      </div>
    )
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        data-testid="meetings-navbar-trigger"
        className="relative p-1.5 sm:p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent data-[state=open]:bg-accent data-[state=open]:text-foreground transition-colors outline-none cursor-pointer group shrink-0"
        aria-label={
          isFeaturedLive
            ? `Live meeting: ${data.liveMeeting?.title}`
            : featured
              ? `Next meeting: ${featured.title}`
              : 'Upcoming meetings'
        }
        title={featured ? featured.title : 'Upcoming Meetings'}
      >
        <CalendarClock
          className={cn(
            'h-4.5 w-4.5 sm:h-5 sm:w-5 transition-transform group-hover:scale-105',
            isFeaturedLive && 'text-foreground'
          )}
        />

        {/* Red dot indicator when a meeting is assigned / upcoming / live */}
        {(isFeaturedLive || hasUpcoming) && (
          <span
            data-testid="meetings-navbar-dot"
            className={cn(
              'absolute top-1.5 right-1.5 z-10 flex h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-background pointer-events-none',
              isFeaturedLive && 'animate-pulse'
            )}
            aria-hidden="true"
          />
        )}
      </PopoverTrigger>

        <PopoverContent
          align="end"
          sideOffset={8}
          className="w-[calc(100vw-1rem)] sm:w-[400px] max-w-[400px] max-h-[75dvh] sm:max-h-none overflow-y-auto p-0 shadow-2xl glass-popover rounded-2xl overflow-x-hidden border-border/70"
        >
          {/* Popover Header */}
          <div className="px-4 py-3 border-b border-border/60 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-foreground leading-tight">Upcoming Meetings</h3>
              <p className="text-[11px] text-muted-foreground truncate">
                Today & next 48 hours (IST)
              </p>
            </div>
            <Badge variant="outline" className="text-[10px] border-border/60 shrink-0">
              {data.totalToday} today
            </Badge>
          </div>

          {/* Calendar Body (fixed max-h so popover never grows taller) */}
          <div className="max-h-[340px] overflow-y-auto">
              {/* Mini Month Navigation */}
              <div className="px-3.5 py-2 border-b border-border/40 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setMonthAnchor((k) => shiftMonthKey(k, -1))}
                  className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMonthAnchor(todayKey)
                    setSelectedDayKey(todayKey)
                  }}
                  className="text-xs font-semibold text-foreground hover:text-primary cursor-pointer"
                >
                  {formatMiniMonthLabel(monthAnchor)}
                </button>
                <button
                  type="button"
                  onClick={() => setMonthAnchor((k) => shiftMonthKey(k, 1))}
                  className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
                  aria-label="Next month"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Compact 7-col Grid */}
              <div className="px-3 py-2 border-b border-border/40">
                <div className="grid grid-cols-7 mb-1">
                  {MINI_WEEKDAYS.map((d, idx) => (
                    <span
                      key={idx}
                      className="text-[10px] font-medium text-muted-foreground text-center"
                    >
                      {d}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-y-0.5">
                  {miniCells.map(({ key, inMonth }) => {
                    const dayList = meetingsByDay.get(key) || []
                    const isToday = key === todayKey
                    const isSelected = key === selectedDayKey
                    const dayNum = Number(key.split('-')[2])
                    const hasOnline = dayList.some((m) => m.meeting_mode === 'ONLINE')
                    const hasOffline = dayList.some((m) => m.meeting_mode === 'OFFLINE')
                    const hasShooting = dayList.some((m) => m.meeting_mode === 'SHOOTING')

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedDayKey(key)}
                        className={cn(
                          'h-7 rounded-md flex flex-col items-center justify-center text-[11px] transition-colors cursor-pointer relative',
                          !inMonth && 'opacity-35',
                          isSelected
                            ? 'bg-primary text-primary-foreground font-semibold'
                            : isToday
                              ? 'bg-accent text-foreground font-semibold ring-1 ring-primary/50'
                              : 'text-foreground hover:bg-accent/60'
                        )}
                      >
                        <span className="leading-none">{dayNum}</span>
                        {(hasOnline || hasOffline || hasShooting) && (
                          <span className="flex items-center gap-0.5 mt-0.5">
                            {hasOnline && (
                              <span
                                className={cn(
                                  'h-1 w-1 rounded-full',
                                  isSelected ? 'bg-primary-foreground' : 'bg-foreground'
                                )}
                              />
                            )}
                            {hasOffline && (
                              <span
                                className={cn(
                                  'h-1 w-1 rounded-full',
                                  isSelected ? 'bg-primary-foreground/80' : 'bg-amber-400'
                                )}
                              />
                            )}
                            {hasShooting && (
                              <span
                                className={cn(
                                  'h-1 w-1 rounded-full',
                                  isSelected ? 'bg-primary-foreground/80' : 'bg-violet-400'
                                )}
                              />
                            )}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Selected Day Meetings */}
              <div className="divide-y divide-border/40">
                {selectedDayMeetings.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground text-center py-4">
                    No meetings on {selectedDayKey === todayKey ? 'today' : selectedDayKey}
                  </p>
                ) : (
                  selectedDayMeetings.map(renderMeetingRow)
                )}
              </div>
          </div>

          {/* Footer Quick Links */}
          <div className="px-3 py-2.5 border-t border-border/60 bg-muted/20 flex items-center justify-between gap-2">
            <Link
              href="/meetings?new=1"
              onClick={() => setIsOpen(false)}
              className="inline-flex items-center gap-1 text-xs font-medium text-foreground hover:text-primary transition-colors px-2 py-1 rounded-md hover:bg-accent"
            >
              <Plus className="h-3.5 w-3.5" />
              New Meeting
            </Link>
            <Link
              href="/meetings"
              onClick={() => setIsOpen(false)}
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded-md hover:bg-accent"
            >
              Open Meetings
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </PopoverContent>
      </Popover>
  )
}
