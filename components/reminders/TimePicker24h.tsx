'use client'

import React, { useState, useMemo } from 'react'
import { Clock } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface TimePicker24hProps {
  value: string // HH:mm
  onChange: (value: string) => void
  className?: string
}

const OUTER_HOURS = ['00', '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11']
const INNER_HOURS = ['12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23']
const MINUTE_MARKS = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']

function getCurrentISTTime(): string {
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

export function TimePicker24h({ value, onChange, className }: TimePicker24hProps) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'hour' | 'minute'>('hour')

  const [hourNum, minuteNum] = useMemo(() => {
    const [hStr = '09', mStr = '00'] = (value || '09:00').split(':')
    const h = Math.max(0, Math.min(23, parseInt(hStr, 10) || 0))
    const m = Math.max(0, Math.min(59, parseInt(mStr, 10) || 0))
    return [h, m]
  }, [value])

  const hourStr = String(hourNum).padStart(2, '0')
  const minuteStr = String(minuteNum).padStart(2, '0')

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen) {
      setMode('hour')
    }
  }

  const selectHour = (h: number) => {
    onChange(`${String(h).padStart(2, '0')}:${minuteStr}`)
    setMode('minute')
  }

  const selectMinute = (m: number) => {
    onChange(`${hourStr}:${String(m).padStart(2, '0')}`)
  }

  // Clock hand geometry (center = 104, 104 in a 208x208 box)
  const center = 104
  const isInnerHour = mode === 'hour' && hourNum >= 12
  const handRadius = mode === 'hour' ? (isInnerHour ? 52 : 82) : 82
  const angleDeg =
    mode === 'hour'
      ? ((hourNum % 12) * 30 - 90)
      : (minuteNum * 6 - 90)
  const angleRad = (angleDeg * Math.PI) / 180
  const handX = center + handRadius * Math.cos(angleRad)
  const handY = center + handRadius * Math.sin(angleRad)

  const handleDialClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mode !== 'minute') return
    const rect = e.currentTarget.getBoundingClientRect()
    const dx = e.clientX - (rect.left + center)
    const dy = e.clientY - (rect.top + center)
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90
    if (deg < 0) deg += 360
    const m = Math.round(deg / 6) % 60
    selectMinute(m)
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        className={cn(
          'flex h-8 w-full items-center gap-1.5 rounded-md border border-input bg-input-bg hover:border-input-hover px-2.5 py-1 text-xs font-medium text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 cursor-pointer',
          className
        )}
      >
        <Clock className="h-3.5 w-3.5 text-muted-foreground opacity-70 shrink-0" />
        <span className="tabular-nums">{hourStr}:{minuteStr}</span>
      </PopoverTrigger>

      <PopoverContent
        align="center"
        sideOffset={6}
        className="w-[236px] p-3 rounded-2xl shadow-2xl glass-popover z-[130]"
      >
        {/* Top Digital Display + Mode Toggle */}
        <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-border/50">
          <div className="flex items-center gap-1 text-lg font-bold tabular-nums">
            <button
              type="button"
              onClick={() => setMode('hour')}
              className={cn(
                'px-2 py-0.5 rounded-lg transition-colors cursor-pointer',
                mode === 'hour'
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              )}
            >
              {hourStr}
            </button>
            <span className="text-muted-foreground">:</span>
            <button
              type="button"
              onClick={() => setMode('minute')}
              className={cn(
                'px-2 py-0.5 rounded-lg transition-colors cursor-pointer',
                mode === 'minute'
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              )}
            >
              {minuteStr}
            </button>
          </div>

          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {mode === 'hour' ? 'Select Hour' : 'Select Min'}
          </span>
        </div>

        {/* Circular 24h Clock Dial */}
        <div
          onClick={handleDialClick}
          className="relative mx-auto w-[208px] h-[208px] rounded-full bg-muted/50 border border-border/60 select-none"
        >
          {/* Center dot & hand */}
          <svg
            width="208"
            height="208"
            className="absolute inset-0 pointer-events-none"
          >
            <line
              x1={center}
              y1={center}
              x2={handX}
              y2={handY}
              stroke="currentColor"
              strokeWidth="2"
              className="text-foreground/70"
            />
            <circle
              cx={center}
              cy={center}
              r="3.5"
              fill="currentColor"
              className="text-foreground"
            />
          </svg>

          {mode === 'hour' ? (
            <>
              {/* Outer ring: 00 - 11 */}
              {OUTER_HOURS.map((label, idx) => {
                const angle = ((idx * 30 - 90) * Math.PI) / 180
                const x = center + 82 * Math.cos(angle)
                const y = center + 82 * Math.sin(angle)
                const isSelected = hourNum === idx
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => selectHour(idx)}
                    style={{ left: x - 13, top: y - 13 }}
                    className={cn(
                      'absolute w-[26px] h-[26px] rounded-full text-[11px] font-semibold flex items-center justify-center transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-foreground text-background shadow-xs'
                        : 'text-foreground hover:bg-accent'
                    )}
                  >
                    {label}
                  </button>
                )
              })}

              {/* Inner ring: 12 - 23 */}
              {INNER_HOURS.map((label, idx) => {
                const hVal = idx + 12
                const angle = ((idx * 30 - 90) * Math.PI) / 180
                const x = center + 52 * Math.cos(angle)
                const y = center + 52 * Math.sin(angle)
                const isSelected = hourNum === hVal
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => selectHour(hVal)}
                    style={{ left: x - 12, top: y - 12 }}
                    className={cn(
                      'absolute w-[24px] h-[24px] rounded-full text-[10px] font-semibold flex items-center justify-center transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-foreground text-background shadow-xs'
                        : 'text-muted-foreground hover:text-foreground hover:bg-accent'
                    )}
                  >
                    {label}
                  </button>
                )
              })}
            </>
          ) : (
            /* Minute ring: 00, 05, ..., 55 */
            MINUTE_MARKS.map((label, idx) => {
              const mVal = idx * 5
              const angle = ((idx * 30 - 90) * Math.PI) / 180
              const x = center + 82 * Math.cos(angle)
              const y = center + 82 * Math.sin(angle)
              const isSelected = minuteNum === mVal
              return (
                <button
                  key={label}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    selectMinute(mVal)
                  }}
                  style={{ left: x - 13, top: y - 13 }}
                  className={cn(
                    'absolute w-[26px] h-[26px] rounded-full text-[11px] font-semibold flex items-center justify-center transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-foreground text-background shadow-xs'
                      : 'text-foreground hover:bg-accent'
                  )}
                >
                  {label}
                </button>
              )
            })
          )}
        </div>

        {/* Footer: Now & Done */}
        <div className="flex items-center justify-between mt-3 pt-2 border-t border-border/50">
          <button
            type="button"
            onClick={() => onChange(getCurrentISTTime())}
            className="text-[11px] font-medium text-muted-foreground hover:text-foreground px-1.5 py-1 rounded cursor-pointer"
          >
            Now
          </button>
          <Button
            type="button"
            size="sm"
            onClick={() => setOpen(false)}
            className="h-7 px-3 text-xs rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer"
          >
            Done
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
