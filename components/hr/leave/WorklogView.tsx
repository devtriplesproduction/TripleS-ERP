"use client"

import { useState, useEffect } from "react"
import {
  Loader2,
  Clock,
  ChevronDown,
} from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Pagination } from "@/components/ui/pagination"
import { useUrlPagination } from "@/hooks/useUrlPagination"
import { toast } from "sonner"
import { getWorklogDataAction, WorklogData } from "@/lib/actions/worklog"
import { cn } from "@/lib/utils"

interface WorklogViewProps {
  selectedMonth: number
  selectedYear: number
}

export function WorklogView({ selectedMonth, selectedYear }: WorklogViewProps) {
  const [data, setData] = useState<WorklogData | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [expandedEmpId, setExpandedEmpId] = useState<string | null>(null)
  const [avgMode, setAvgMode] = useState<'employee' | 'company'>('employee')

  const { page, pageSize, setPage, setPageSize, resetPage, hydrated } = useUrlPagination({
    defaultPageSize: 10,
    total: data?.total ?? data?.contributions?.length,
  })

  const loadData = async (targetPage = page, targetPageSize = pageSize) => {
    try {
      setIsLoading(true)
      const res = await getWorklogDataAction(selectedYear, selectedMonth, {
        page: targetPage,
        pageSize: targetPageSize,
      })
      if (res.success && res.data) {
        setData(res.data)
      } else {
        toast.error(res.error || "Failed to load worklog data")
      }
    } catch (err: any) {
      console.error("Worklog fetch error:", err)
      toast.error(err.message || "Failed to load worklog data")
    } finally {
      setIsLoading(false)
    }
  }

  // Reset to page 1 when month or year changes
  useEffect(() => {
    setExpandedEmpId(null)
    if (!hydrated) return
    resetPage()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, selectedYear])

  // Load when month, year, page, or pageSize changes
  useEffect(() => {
    if (!hydrated) return
    loadData(page, pageSize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, selectedYear, page, pageSize, hydrated])

  const kpis = data?.kpis || {
    totalMonthHours: 0,
    thisWeekHours: 0,
    todayHours: 0,
    averageDailyHours: 0,
    activeDaysCount: 0
  }

  const totalContributions = data?.total ?? data?.contributions?.length ?? 0
  const paginatedContributions = data?.items ?? data?.contributions ?? []

  return (
    <div className="space-y-3.5 sm:space-y-6 w-full min-w-0">
      {/* 2. Four Summary KPI Cards matching WorkLedger Layout */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {/* Card 1: TOTAL MONTH HOURS */}
        <div className="rounded-2xl border border-border/80 bg-card p-3 sm:p-5 shadow-xs transition-all flex flex-col justify-between min-h-[76px] sm:min-h-[110px] relative overflow-hidden min-w-0">
          <div className="space-y-1">
            <span className="text-[10px] sm:text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block truncate">
              TOTAL MONTH HOURS
            </span>
            <div className="flex items-baseline gap-1 sm:gap-1.5 pt-0.5 sm:pt-1">
              <span className="text-2xl sm:text-4xl font-bold tracking-tight text-foreground font-sans tabular-nums">
                {isLoading ? "—" : kpis.totalMonthHours.toFixed(1)}
              </span>
              <span className="text-xs sm:text-sm font-medium text-muted-foreground font-sans">
                hrs
              </span>
            </div>
          </div>
          <span className="hidden sm:block text-[11px] text-muted-foreground/75 truncate mt-2">
            Approved EOD hours in {data?.monthName || "month"}
          </span>
        </div>

        {/* Card 2: THIS WEEK */}
        <div className="rounded-2xl border border-border/80 bg-card p-3 sm:p-5 shadow-xs transition-all flex flex-col justify-between min-h-[76px] sm:min-h-[110px] min-w-0">
          <div className="space-y-1">
            <span className="text-[10px] sm:text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block truncate">
              THIS WEEK
            </span>
            <div className="flex items-baseline gap-1 sm:gap-1.5 pt-0.5 sm:pt-1">
              <span className="text-2xl sm:text-4xl font-bold tracking-tight text-foreground font-sans tabular-nums">
                {isLoading ? "—" : kpis.thisWeekHours.toFixed(1)}
              </span>
              <span className="text-xs sm:text-sm font-medium text-muted-foreground font-sans">
                hrs
              </span>
            </div>
          </div>
          <span className="hidden sm:block text-[11px] text-muted-foreground/75 truncate mt-2">
            Monday–Sunday current week
          </span>
        </div>

        {/* Card 3: TODAY */}
        <div className="rounded-2xl border border-border/80 bg-card p-3 sm:p-5 shadow-xs transition-all flex flex-col justify-between min-h-[76px] sm:min-h-[110px] min-w-0">
          <div className="space-y-1">
            <span className="text-[10px] sm:text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block truncate">
              TODAY
            </span>
            <div className="flex items-baseline gap-1 sm:gap-1.5 pt-0.5 sm:pt-1">
              <span className="text-2xl sm:text-4xl font-bold tracking-tight text-foreground font-sans tabular-nums">
                {isLoading ? "—" : kpis.todayHours.toFixed(1)}
              </span>
              <span className="text-xs sm:text-sm font-medium text-muted-foreground font-sans">
                hrs
              </span>
            </div>
          </div>
          <span className="hidden sm:block text-[11px] text-muted-foreground/75 truncate mt-2">
            Approved work today (IST)
          </span>
        </div>

        {/* Card 4: AVERAGE DAILY */}
        <div className="rounded-2xl border border-border/80 bg-card p-3 sm:p-5 shadow-xs transition-all flex flex-col justify-between min-h-[76px] sm:min-h-[110px] min-w-0">
          <div className="space-y-1">
            <span className="text-[10px] sm:text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block truncate">
              AVERAGE DAILY
            </span>
            <div className="flex items-baseline gap-1 sm:gap-1.5 pt-0.5 sm:pt-1">
              <span className="text-2xl sm:text-4xl font-bold tracking-tight text-foreground font-sans tabular-nums">
                {isLoading ? "—" : kpis.averageDailyHours.toFixed(1)}
              </span>
              <span className="text-xs sm:text-sm font-medium text-muted-foreground font-sans">
                hrs
              </span>
            </div>
          </div>
          <span className="hidden sm:block text-[11px] text-muted-foreground/75 truncate mt-2">
            {kpis.activeDaysCount > 0
              ? `Across ${kpis.activeDaysCount} active ${kpis.activeDaysCount === 1 ? 'day' : 'days'}`
              : "No active days recorded"}
          </span>
        </div>
      </div>

      {/* 3. Contribution Breakdown Card matching WorkLedger Layout */}
      <div className="rounded-2xl border border-border/80 bg-card p-3.5 sm:p-6 shadow-xs space-y-3 sm:space-y-4">
        {/* Card Header */}
        <div className="flex items-center justify-between pb-1">
          <h3 className="text-sm font-bold text-foreground tracking-tight">
            Contribution Breakdown
          </h3>
          <span className="text-xs text-muted-foreground font-medium">
            {totalContributions} {totalContributions === 1 ? 'employee' : 'employees'}
          </span>
        </div>

        {/* Loading Skeleton (initial load) or Keep Previous Data Visible */}
        {isLoading && !data ? (
          <div className="space-y-3 py-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 py-2.5 px-2 animate-pulse">
                <div className="w-9 h-9 rounded-full bg-muted shrink-0" />
                <div className="w-36 h-4 rounded bg-muted shrink-0" />
                <div className="flex-1 h-2 rounded-full bg-muted" />
                <div className="w-16 h-4 rounded bg-muted shrink-0" />
              </div>
            ))}
          </div>
        ) : totalContributions === 0 ? (
          <div className="py-14 text-center text-muted-foreground border border-dashed border-border/70 rounded-xl">
            <Clock className="w-8 h-8 text-muted-foreground/50 mx-auto mb-2" />
            <p className="font-semibold text-sm text-foreground">No approved worklogs found</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              There are no approved EOD reports for {data?.monthName} {selectedYear}.
            </p>
          </div>
        ) : (
          <div className={isLoading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <div className="divide-y divide-border/50">
              {paginatedContributions.map((emp) => {
                // Extract initials for fallback
                const initials = emp.name
                  .split(" ")
                  .filter(Boolean)
                  .map((n) => n[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()

                const isExpanded = expandedEmpId === emp.id

                return (
                  <div key={emp.id} className="transition-colors">
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedEmpId((prev) => (prev === emp.id ? null : emp.id))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault()
                          setExpandedEmpId((prev) => (prev === emp.id ? null : emp.id))
                        }
                      }}
                      className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 py-3 sm:py-3.5 hover:bg-muted/20 px-1.5 sm:px-2 rounded-xl transition-colors group cursor-pointer select-none"
                    >
                      {/* Top row on mobile / Left+Right on desktop */}
                      <div className="flex items-center justify-between gap-2.5 sm:contents">
                        {/* Left: Avatar & Name */}
                        <div className="flex items-center gap-2.5 sm:gap-3 flex-1 sm:flex-initial sm:w-56 shrink-0 min-w-0">
                          <Avatar className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 border border-border/80">
                            <AvatarImage src={emp.profilePhoto || ""} alt={emp.name} />
                            <AvatarFallback className="text-xs font-semibold bg-secondary text-foreground">
                              {initials}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                              {emp.name}
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {emp.department && emp.department !== '—' ? emp.department : emp.jobTitle}
                            </div>
                          </div>
                        </div>

                        {/* Mobile Right: Approved Hours + Percentage + Chevron */}
                        <div className="flex sm:hidden items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-bold font-sans tabular-nums text-foreground">
                              {emp.approvedHours.toFixed(1)} hrs
                            </div>
                            <div className="text-[10px] font-sans tabular-nums text-muted-foreground">
                              {emp.percentage.toFixed(1)}%
                            </div>
                          </div>
                          <ChevronDown
                            className={cn(
                              "w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-200",
                              isExpanded && "rotate-180 text-foreground"
                            )}
                          />
                        </div>
                      </div>

                      {/* Mobile Progress Bar */}
                      <div className="sm:hidden pl-[42px] pr-6">
                        <div className="h-1.5 w-full bg-secondary/70 dark:bg-zinc-800/80 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-foreground rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(100, Math.max(0, emp.percentage))}%`
                            }}
                          />
                        </div>
                      </div>

                      {/* Desktop Middle: Progress Bar */}
                      <div className="hidden sm:block flex-1 min-w-[120px] h-2 bg-secondary/70 dark:bg-zinc-800/80 rounded-full overflow-hidden relative">
                        <div
                          className="h-full bg-foreground rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(100, Math.max(0, emp.percentage))}%`
                          }}
                        />
                      </div>

                      {/* Desktop Right: Percentage */}
                      <div className="hidden sm:block w-16 text-right text-xs font-sans tabular-nums font-medium text-muted-foreground shrink-0">
                        {emp.percentage.toFixed(1)}%
                      </div>

                      {/* Desktop Right: Total Approved Hours */}
                      <div className="hidden sm:block w-24 text-right text-sm font-sans tabular-nums font-bold text-foreground shrink-0">
                        {emp.approvedHours.toFixed(1)} hrs
                      </div>

                      {/* Desktop Expand Chevron */}
                      <ChevronDown
                        className={cn(
                          "hidden sm:block w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-200",
                          isExpanded && "rotate-180 text-foreground"
                        )}
                      />
                    </div>

                    {isExpanded && (
                      <div className="px-2 pb-3 pt-1 space-y-2.5">
                        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2">
                          <span className="text-[11px] text-muted-foreground leading-relaxed">
                            {avgMode === "employee"
                              ? "Calculated on employee's worked days"
                              : "Calculated on company working days (incl. worked Sundays & holidays)"}
                          </span>
                          <div
                            role="tablist"
                            aria-label="Average calculation mode"
                            className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto h-9 p-1 glass rounded-lg border border-border/60 shrink-0 items-center"
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={avgMode === "employee"}
                              onClick={(e) => {
                                e.stopPropagation()
                                setAvgMode("employee")
                              }}
                              className={cn(
                                "h-7 px-2.5 text-[11px] font-medium rounded-md transition-all cursor-pointer whitespace-nowrap flex items-center justify-center",
                                avgMode === "employee"
                                  ? "glass-active font-semibold text-foreground"
                                  : "text-muted-foreground hover:text-foreground"
                              )}
                            >
                              Employee Active
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={avgMode === "company"}
                              onClick={(e) => {
                                e.stopPropagation()
                                setAvgMode("company")
                              }}
                              className={cn(
                                "h-7 px-2.5 text-[11px] font-medium rounded-md transition-all cursor-pointer whitespace-nowrap flex items-center justify-center",
                                avgMode === "company"
                                  ? "glass-active font-semibold text-foreground"
                                  : "text-muted-foreground hover:text-foreground"
                              )}
                            >
                              Company Active
                            </button>
                          </div>
                        </div>

                        {(() => {
                          const dailyAvg = avgMode === "company" ? emp.companyDailyAverageHours : emp.dailyAverageHours
                          const weeklyAvg = avgMode === "company" ? emp.companyWeeklyAverageHours : emp.weeklyAverageHours
                          const monthlyAvg = avgMode === "company" ? emp.companyMonthlyAverageHours : emp.monthlyAverageHours
                          const daysCount = avgMode === "company" ? emp.companyActiveDays : emp.activeDays
                          const weeksCount = avgMode === "company" ? emp.companyActiveWeeks : emp.activeWeeks
                          const monthsCount = avgMode === "company" ? emp.companyActiveMonths : emp.activeMonths
                          const dayLabel = avgMode === "company" ? "working" : "active"

                          return (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
                              <div className="rounded-lg border border-border/50 bg-card/80 p-2.5 sm:px-3.5 sm:py-2.5">
                                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                                  Daily Average
                                </span>
                                <div className="flex items-baseline gap-1 mt-1">
                                  <span className="text-base sm:text-lg font-bold text-foreground font-sans tabular-nums">
                                    {dailyAvg.toFixed(1)}
                                  </span>
                                  <span className="text-[11px] sm:text-xs text-muted-foreground">hrs / day</span>
                                </div>
                                <span className="hidden sm:block text-[11px] text-muted-foreground/80 mt-0.5">
                                  {daysCount > 0
                                    ? `Across ${daysCount} ${dayLabel} ${daysCount === 1 ? "day" : "days"}`
                                    : `No ${dayLabel} days in month`}
                                </span>
                              </div>

                              <div className="rounded-lg border border-border/50 bg-card/80 p-2.5 sm:px-3.5 sm:py-2.5">
                                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                                  Weekly Average
                                </span>
                                <div className="flex items-baseline gap-1 mt-1">
                                  <span className="text-base sm:text-lg font-bold text-foreground font-sans tabular-nums">
                                    {weeklyAvg.toFixed(1)}
                                  </span>
                                  <span className="text-[11px] sm:text-xs text-muted-foreground">hrs / week</span>
                                </div>
                                <span className="hidden sm:block text-[11px] text-muted-foreground/80 mt-0.5">
                                  {weeksCount > 0
                                    ? `Across ${weeksCount} ${dayLabel} ${weeksCount === 1 ? "week" : "weeks"}`
                                    : `No ${dayLabel} weeks in month`}
                                </span>
                              </div>

                              <div className="col-span-2 sm:col-span-1 flex items-center justify-between sm:block rounded-lg border border-border/50 bg-card/80 px-3 py-2.5 sm:px-3.5 sm:py-2.5">
                                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                                  Monthly Average
                                </span>
                                <div className="flex items-baseline gap-1 sm:mt-1">
                                  <span className="text-base sm:text-lg font-bold text-foreground font-sans tabular-nums">
                                    {monthlyAvg.toFixed(1)}
                                  </span>
                                  <span className="text-[11px] sm:text-xs text-muted-foreground">hrs / month</span>
                                </div>
                                <span className="hidden sm:block text-[11px] text-muted-foreground/80 mt-0.5">
                                  {monthsCount > 0
                                    ? `Across ${monthsCount} ${dayLabel} ${monthsCount === 1 ? "month" : "months"}`
                                    : `No ${dayLabel} months recorded`}
                                </span>
                              </div>
                            </div>
                          )
                        })()}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Worklog Pagination Footer */}
            <Pagination
              total={totalContributions}
              page={page}
              pageSize={pageSize}
              defaultPageSize={10}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel="employees"
              className="mt-3 rounded-2xl border border-border/60 bg-card px-4 py-3"
            />
          </div>
        )}
      </div>
    </div>
  )
}
