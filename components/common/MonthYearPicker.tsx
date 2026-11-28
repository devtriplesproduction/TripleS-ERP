"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

export interface MonthYearValue {
  month: number
  year: number
}

/**
 * Returns the current month (1-12) and year in Asia/Kolkata (IST) using date parts.
 */
export function getCurrentMonthYearIST(): MonthYearValue {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date())

  const year = Number(parts.find((p) => p.type === "year")?.value)
  const month = Number(parts.find((p) => p.type === "month")?.value)
  return { month, year }
}

export interface MonthYearPickerProps {
  value?: MonthYearValue
  onChange: (value: MonthYearValue) => void
  minMonth?: number
  minYear?: number
  maxMonth?: number
  maxYear?: number
  disableFuture?: boolean
  disabled?: boolean
  align?: "start" | "center" | "end"
  className?: string
}

/**
 * Shared month-and-year selector popover used across ERP modules.
 */
export function MonthYearPicker({
  value,
  onChange,
  minMonth,
  minYear,
  maxMonth,
  maxYear,
  disableFuture = false,
  disabled = false,
  align = "end",
  className,
}: MonthYearPickerProps) {
  const istNow = getCurrentMonthYearIST()
  const activeValue = value ?? istNow

  const effectiveMaxYear = disableFuture
    ? maxYear !== undefined
      ? Math.min(maxYear, istNow.year)
      : istNow.year
    : maxYear

  const effectiveMaxMonth =
    disableFuture && effectiveMaxYear === istNow.year
      ? maxMonth !== undefined
        ? Math.min(maxMonth, istNow.month)
        : istNow.month
      : maxMonth

  const [open, setOpen] = useState(false)
  const [browsingYear, setBrowsingYear] = useState(activeValue.year)
  const [viewMode, setViewMode] = useState<"months" | "years">("months")
  const [yearRangeStart, setYearRangeStart] = useState(() => Math.floor(activeValue.year / 12) * 12)

  const gridRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setBrowsingYear(activeValue.year)
      setViewMode("months")
      setYearRangeStart(Math.floor(activeValue.year / 12) * 12)
    }
  }, [open, activeValue.year])

  const label = `${MONTH_NAMES[activeValue.month - 1] || "Month"} ${activeValue.year}`
  const isPrevYearDisabled = minYear !== undefined && browsingYear <= minYear
  const isNextYearDisabled = effectiveMaxYear !== undefined && browsingYear >= effectiveMaxYear
  const isPrevRangeDisabled = minYear !== undefined && yearRangeStart <= minYear
  const isNextRangeDisabled =
    effectiveMaxYear !== undefined && yearRangeStart + 11 >= effectiveMaxYear
  const yearRange = Array.from({ length: 12 }, (_, idx) => yearRangeStart + idx)

  const handleGridKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]
    if (!keys.includes(e.key)) return

    const container = gridRef.current
    if (!container) return
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>("button"))
    const currentIndex = buttons.findIndex((btn) => btn === document.activeElement)
    if (currentIndex === -1) return

    e.preventDefault()
    const delta =
      e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" ? -3 : 3

    let nextIndex = currentIndex + delta
    while (nextIndex >= 0 && nextIndex < buttons.length && buttons[nextIndex].disabled) {
      nextIndex += delta
    }
    if (nextIndex >= 0 && nextIndex < buttons.length && !buttons[nextIndex].disabled) {
      buttons[nextIndex].focus()
    }
  }, [])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        disabled={disabled}
        className={cn(
          "h-10 px-3 rounded-xl border border-border/80 bg-muted/40 dark:bg-[#141416] hover:bg-muted/60 dark:hover:bg-[#1a1a1d] hover:border-border text-xs sm:text-sm font-medium text-foreground flex items-center gap-2 shrink-0 whitespace-nowrap transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:pointer-events-none",
          className
        )}
        aria-label="Select month and year"
      >
        <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
        <span>{label}</span>
        <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
      </PopoverTrigger>
      <PopoverContent
        align={align}
        collisionPadding={12}
        className="w-[280px] p-3 rounded-xl z-[130]"
      >
        <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-border/70">
          <button
            type="button"
            disabled={viewMode === "months" ? isPrevYearDisabled : isPrevRangeDisabled}
            onClick={() => {
              if (viewMode === "months") {
                setBrowsingYear((y) => y - 1)
              } else {
                setYearRangeStart((start) => start - 12)
              }
            }}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
            aria-label={viewMode === "months" ? "Previous year" : "Previous years"}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (viewMode === "months") {
                setYearRangeStart(Math.floor(browsingYear / 12) * 12)
                setViewMode("years")
              } else {
                setViewMode("months")
              }
            }}
            className="px-2.5 py-1 rounded-lg text-sm font-semibold text-foreground hover:bg-accent transition-colors cursor-pointer"
            aria-label={viewMode === "months" ? "Select year" : "Back to months"}
          >
            {viewMode === "months" ? browsingYear : `${yearRangeStart} – ${yearRangeStart + 11}`}
          </button>

          <button
            type="button"
            disabled={viewMode === "months" ? isNextYearDisabled : isNextRangeDisabled}
            onClick={() => {
              if (viewMode === "months") {
                setBrowsingYear((y) => y + 1)
              } else {
                setYearRangeStart((start) => start + 12)
              }
            }}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
            aria-label={viewMode === "months" ? "Next year" : "Next years"}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div
          ref={gridRef}
          onKeyDown={handleGridKeyDown}
          className="grid grid-cols-3 gap-1.5"
        >
          {viewMode === "months"
            ? MONTH_SHORT_NAMES.map((shortName, idx) => {
                const monthNum = idx + 1
                const isSelected =
                  monthNum === activeValue.month && browsingYear === activeValue.year
                const isCurrentMonth =
                  monthNum === istNow.month && browsingYear === istNow.year
                const isBeforeMin =
                  minYear !== undefined &&
                  (browsingYear < minYear ||
                    (browsingYear === minYear && minMonth !== undefined && monthNum < minMonth))
                const isAfterMax =
                  effectiveMaxYear !== undefined &&
                  (browsingYear > effectiveMaxYear ||
                    (browsingYear === effectiveMaxYear &&
                      effectiveMaxMonth !== undefined &&
                      monthNum > effectiveMaxMonth))
                const isDisabled = isBeforeMin || isAfterMax
                return (
                  <button
                    key={shortName}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      onChange({ month: monthNum, year: browsingYear })
                      setOpen(false)
                    }}
                    className={cn(
                      "h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30 disabled:pointer-events-none",
                      isSelected
                        ? "glass-active font-semibold"
                        : isCurrentMonth
                          ? "ring-1 ring-border text-foreground font-semibold hover:bg-black/5 dark:hover:bg-white/10"
                          : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
                    )}
                  >
                    {shortName}
                  </button>
                )
              })
            : yearRange.map((y) => {
                const isSelected = y === activeValue.year
                const isCurrentYear = y === istNow.year
                const isBrowsing = y === browsingYear && y !== activeValue.year
                const isDisabled =
                  (minYear !== undefined && y < minYear) ||
                  (effectiveMaxYear !== undefined && y > effectiveMaxYear)
                return (
                  <button
                    key={y}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      setBrowsingYear(y)
                      setViewMode("months")
                    }}
                    className={cn(
                      "h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30 disabled:pointer-events-none",
                      isSelected
                        ? "glass-active font-semibold"
                        : isBrowsing
                          ? "bg-black/5 dark:bg-white/10 text-foreground font-medium"
                          : isCurrentYear
                            ? "ring-1 ring-border text-foreground font-semibold hover:bg-black/5 dark:hover:bg-white/10"
                            : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
                    )}
                  >
                    {y}
                  </button>
                )
              })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
