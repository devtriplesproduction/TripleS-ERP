"use client"

import { useState, useEffect } from "react"
import {
  Loader2,
  Clock,
} from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Pagination } from "@/components/ui/pagination"
import { useUrlPagination } from "@/hooks/useUrlPagination"
import { toast } from "sonner"
import { getWorklogDataAction, WorklogData } from "@/lib/actions/worklog"

interface WorklogViewProps {
  selectedMonth: number
  selectedYear: number
}

export function WorklogView({ selectedMonth, selectedYear }: WorklogViewProps) {
  const [data, setData] = useState<WorklogData | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(true)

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
    <div className="space-y-6 w-full min-w-0">
      {/* 2. Four Summary KPI Cards matching WorkLedger Layout */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {/* Card 1: TOTAL MONTH HOURS */}
        <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs transition-all flex flex-col justify-between min-h-[110px] relative overflow-hidden">
          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              TOTAL MONTH HOURS
            </span>
            <div className="flex items-baseline gap-1.5 pt-1">
              <span className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground font-sans tabular-nums">
                {isLoading ? "—" : kpis.totalMonthHours.toFixed(1)}
              </span>
              <span className="text-sm font-medium text-muted-foreground font-sans">
                hrs
              </span>
            </div>
          </div>
          <span className="text-[11px] text-muted-foreground/75 truncate block mt-2">
            Approved EOD hours in {data?.monthName || "month"}
          </span>
        </div>

        {/* Card 2: THIS WEEK */}
        <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs transition-all flex flex-col justify-between min-h-[110px]">
          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              THIS WEEK
            </span>
            <div className="flex items-baseline gap-1.5 pt-1">
              <span className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground font-sans tabular-nums">
                {isLoading ? "—" : kpis.thisWeekHours.toFixed(1)}
              </span>
              <span className="text-sm font-medium text-muted-foreground font-sans">
                hrs
              </span>
            </div>
          </div>
          <span className="text-[11px] text-muted-foreground/75 truncate block mt-2">
            Monday–Sunday current week
          </span>
        </div>

        {/* Card 3: TODAY */}
        <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs transition-all flex flex-col justify-between min-h-[110px]">
          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              TODAY
            </span>
            <div className="flex items-baseline gap-1.5 pt-1">
              <span className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground font-sans tabular-nums">
                {isLoading ? "—" : kpis.todayHours.toFixed(1)}
              </span>
              <span className="text-sm font-medium text-muted-foreground font-sans">
                hrs
              </span>
            </div>
          </div>
          <span className="text-[11px] text-muted-foreground/75 truncate block mt-2">
            Approved work today (IST)
          </span>
        </div>

        {/* Card 4: AVERAGE DAILY */}
        <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs transition-all flex flex-col justify-between min-h-[110px]">
          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              AVERAGE DAILY
            </span>
            <div className="flex items-baseline gap-1.5 pt-1">
              <span className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground font-sans tabular-nums">
                {isLoading ? "—" : kpis.averageDailyHours.toFixed(1)}
              </span>
              <span className="text-sm font-medium text-muted-foreground font-sans">
                hrs
              </span>
            </div>
          </div>
          <span className="text-[11px] text-muted-foreground/75 truncate block mt-2">
            {kpis.activeDaysCount > 0
              ? `Across ${kpis.activeDaysCount} active ${kpis.activeDaysCount === 1 ? 'day' : 'days'}`
              : "No active days recorded"}
          </span>
        </div>
      </div>

      {/* 3. Contribution Breakdown Card matching WorkLedger Layout */}
      <div className="rounded-2xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs space-y-4">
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

                return (
                  <div
                    key={emp.id}
                    className="flex items-center gap-3 sm:gap-4 py-3 sm:py-3.5 hover:bg-muted/20 px-2 rounded-xl transition-colors group"
                  >
                    {/* Left: Avatar & Name */}
                    <div className="flex items-center gap-3 w-44 sm:w-56 shrink-0 min-w-0">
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

                    {/* Middle: Progress Bar */}
                    <div className="flex-1 min-w-[70px] sm:min-w-[120px] h-2 bg-secondary/70 dark:bg-zinc-800/80 rounded-full overflow-hidden relative">
                      <div
                        className="h-full bg-foreground rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, Math.max(0, emp.percentage))}%`
                        }}
                      />
                    </div>

                    {/* Right: Percentage */}
                    <div className="w-14 sm:w-16 text-right text-xs font-mono font-medium text-muted-foreground shrink-0">
                      {emp.percentage.toFixed(1)}%
                    </div>

                    {/* Right: Total Approved Hours */}
                    <div className="w-20 sm:w-24 text-right text-xs sm:text-sm font-mono font-bold text-foreground shrink-0">
                      {emp.approvedHours.toFixed(1)} hrs
                    </div>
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
