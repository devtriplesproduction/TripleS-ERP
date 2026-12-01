'use client'

import React, { useMemo } from 'react'
import { Calendar as CalendarIcon, Clock } from 'lucide-react'
import { Calendar } from '@/components/ui/calendar'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { formatDateReadable, parseDate, toISODateString } from '@/lib/utils/date'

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
        <div className="flex-1 flex flex-col justify-between border-t sm:border-t-0 sm:border-l border-border/50 pt-2 sm:pt-0.5 sm:pl-2.5 min-w-[130px]">
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Clock className="w-3.5 h-3.5" />
              <span>Time</span>
            </div>

            <div className="flex items-center gap-1">
              <Select
                value={hour12Str}
                onValueChange={(val) => val && onTimeChange(to24h(Number(val), minuteStr, period))}
              >
                <SelectTrigger size="sm" className="h-7 px-2 text-xs font-semibold tabular-nums rounded-md flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[150] max-h-48 min-w-[64px]">
                  {hours12.map((h) => (
                    <SelectItem key={h} value={h} className="text-xs tabular-nums">
                      {h}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-muted-foreground font-bold">:</span>
              <Select
                value={minuteStr}
                onValueChange={(val) => val && onTimeChange(to24h(Number(hour12Str), val, period))}
              >
                <SelectTrigger size="sm" className="h-7 px-2 text-xs font-semibold tabular-nums rounded-md flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[150] max-h-48 min-w-[64px]">
                  {minutes60.map((m) => (
                    <SelectItem key={m} value={m} className="text-xs tabular-nums">
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex h-7 w-full rounded-md border border-input bg-input-bg p-0.5 text-[10px] font-semibold">
              {(['AM', 'PM'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onTimeChange(to24h(Number(hour12Str), minuteStr, p))}
                  className={cn(
                    'flex-1 rounded transition-colors cursor-pointer',
                    period === p
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="button"
              size="sm"
              onClick={onDone}
              className="h-7 w-full text-xs rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer"
            >
              Done
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
