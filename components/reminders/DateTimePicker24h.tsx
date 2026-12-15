'use client'

import React, { useEffect, useMemo, useRef } from 'react'
import { Calendar as CalendarIcon, Clock } from 'lucide-react'
import { Calendar } from '@/components/ui/calendar'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatDateReadable, getTodayIST, parseDate, toISODateString } from '@/lib/utils/date'

export function formatTime12h(time24: string): string {
  const [hStr = '09', mStr = '00'] = (time24 || '09:00').split(':')
  const h24 = Math.max(0, Math.min(23, parseInt(hStr, 10) || 0))
  const m = Math.max(0, Math.min(59, parseInt(mStr, 10) || 0))
  const period = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`
}

function to24h(hour12: number, minuteStr: string, period: 'AM' | 'PM'): string {
  let h24 = hour12 % 12
  if (period === 'PM') h24 += 12
  return `${String(h24).padStart(2, '0')}:${minuteStr}`
}

interface DateTimeTriggerProps {
  date: string
  time: string
  isOpen: boolean
  onToggle: () => void
  className?: string
}

export function DateTimeTrigger({
  date,
  time,
  isOpen,
  onToggle,
  className,
}: DateTimeTriggerProps) {
  const dateValue = useMemo(() => (date ? parseDate(date) || undefined : undefined), [date])

  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        'flex h-8 w-full items-center gap-2 rounded-md border border-input bg-input-bg hover:border-input-hover px-2.5 py-1 text-xs font-medium text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 cursor-pointer',
        isOpen && 'border-foreground/50 ring-1 ring-ring/30',
        className
      )}
    >
      <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground opacity-70 shrink-0" />
      <span className="truncate tabular-nums">
        {dateValue ? formatDateReadable(dateValue) : 'Select date'}, {formatTime12h(time)}
      </span>
    </button>
  )
}

interface DateTimeInlinePanelProps {
  date: string
  time: string
  onDateChange: (date: string) => void
  onTimeChange: (time: string) => void
  onDone: () => void
}

function getCurrentISTTime24(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date())
    const h = parts.find((p) => p.type === 'hour')?.value || '09'
    const m = parts.find((p) => p.type === 'minute')?.value || '00'
    return `${h}:${m}`
  } catch {
    return '09:00'
  }
}

const SCROLL_COL_CLASS =
  'h-[108px] overflow-y-auto overscroll-contain space-y-0.5 pr-0.5 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border/60 hover:[&::-webkit-scrollbar-thumb]:bg-border'

export function DateTimeInlinePanel({
  date,
  time,
  onDateChange,
  onTimeChange,
  onDone,
}: DateTimeInlinePanelProps) {
  const dateValue = useMemo(() => (date ? parseDate(date) || undefined : undefined), [date])

  const { hour12Str, minuteStr, period } = useMemo(() => {
    const [hStr = '09', mStr = '00'] = (time || '09:00').split(':')
    const h24 = Math.max(0, Math.min(23, parseInt(hStr, 10) || 0))
    const m = Math.max(0, Math.min(59, parseInt(mStr, 10) || 0))
    const p: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM'
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12
    return {
      hour12Str: String(h12).padStart(2, '0'),
      minuteStr: String(m).padStart(2, '0'),
      period: p,
    }
  }, [time])

  const hours12 = useMemo(
    () => Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')),
    []
  )
  const minutes60 = useMemo(
    () => Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')),
    []
  )

  const hourListRef = useRef<HTMLDivElement>(null)
  const minuteListRef = useRef<HTMLDivElement>(null)

  const centerSelectedItems = () => {
    const hourEl = hourListRef.current?.querySelector<HTMLElement>('[data-selected="true"]')
    const minEl = minuteListRef.current?.querySelector<HTMLElement>('[data-selected="true"]')
    hourEl?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    minEl?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  }

  useEffect(() => {
    centerSelectedItems()
  }, [])

  const handleSetNow = () => {
    onDateChange(getTodayIST())
    onTimeChange(getCurrentISTTime24())
    requestAnimationFrame(centerSelectedItems)
  }

  return (
    <div className="rounded-xl border border-border/80 bg-background/95 p-2 shadow-lg animate-in fade-in-0 zoom-in-98 duration-150">
      <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
        {/* Left side: Calendar */}
        <div className="flex justify-center shrink-0">
          <Calendar
            mode="single"
            selected={dateValue}
            onSelect={(d) => {
              if (d) onDateChange(toISODateString(d))
            }}
            defaultMonth={dateValue}
            startMonth={new Date(2020, 0)}
            endMonth={new Date(new Date().getFullYear() + 5, 11)}
            className="p-0 [--cell-size:1.65rem]"
          />
        </div>

        {/* Right side: 12-hour Time Selection */}
        <div className="flex-1 flex flex-col justify-between gap-2 border-t sm:border-t-0 sm:border-l border-border/50 pt-2 sm:pt-0.5 sm:pl-2.5 min-w-[144px]">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Clock className="w-3.5 h-3.5" />
                <span>Time</span>
              </div>
              <button
                type="button"
                onClick={handleSetNow}
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
              >
                Now
              </button>
            </div>

            {/* Dual Scrollable Hour & Minute Columns */}
            <div className="rounded-lg border border-border/60 bg-muted/20 p-1">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 pb-0.5">
                <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/70 text-center">
                  Hr
                </span>
                <span className="w-2" />
                <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/70 text-center">
                  Min
                </span>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
                <div ref={hourListRef} className={SCROLL_COL_CLASS}>
                  {hours12.map((h) => {
                    const isSelected = h === hour12Str
                    return (
                      <button
                        key={h}
                        type="button"
                        data-selected={isSelected}
                        onClick={() => onTimeChange(to24h(Number(h), minuteStr, period))}
                        className={cn(
                          'h-7 w-full rounded-md text-xs font-semibold tabular-nums flex items-center justify-center transition-colors cursor-pointer',
                          isSelected
                            ? 'bg-foreground text-background shadow-xs'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                        )}
                      >
                        {h}
                      </button>
                    )
                  })}
                </div>

                <span className="text-xs font-bold text-muted-foreground/60 select-none">:</span>

                <div ref={minuteListRef} className={SCROLL_COL_CLASS}>
                  {minutes60.map((m) => {
                    const isSelected = m === minuteStr
                    return (
                      <button
                        key={m}
                        type="button"
                        data-selected={isSelected}
                        onClick={() => onTimeChange(to24h(Number(hour12Str), m, period))}
                        className={cn(
                          'h-7 w-full rounded-md text-xs font-semibold tabular-nums flex items-center justify-center transition-colors cursor-pointer',
                          isSelected
                            ? 'bg-foreground text-background shadow-xs'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                        )}
                      >
                        {m}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* AM / PM Segmented Toggle */}
            <div className="grid grid-cols-2 rounded-lg border border-border/60 bg-muted/30 p-0.5 gap-0.5">
              {(['AM', 'PM'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onTimeChange(to24h(Number(hour12Str), minuteStr, p))}
                  className={cn(
                    'h-6 rounded-md text-[11px] font-semibold transition-colors cursor-pointer',
                    period === p
                      ? 'bg-foreground text-background shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={onDone}
            className="h-7 w-full text-xs font-medium rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer"
          >
            Done
          </Button>
        </div>
      </div>
    </div>
  )
}
