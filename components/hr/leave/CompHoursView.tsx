"use client"

import React, { useState, useMemo, useEffect, useTransition } from "react"
import {
  Clock,
  Search,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Undo2,
  Calendar,
  Sparkles,
  ChevronDown,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Layers,
  FileText,
  Copy,
  Check,
  List,
} from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Dropdown } from "@/components/ui/Dropdown"
import { EmployeePagination } from "@/components/ui/pagination"
import { cn } from "@/lib/utils"
import { formatHoursMinutes, formatKolkataDateTime, formatCanonicalDuration, canonicalOfficeHoursToMinutes, getWorkPolicy } from "@/lib/utils/time"
import { formatDateReadable } from "@/lib/utils/date"
import { format } from "date-fns"
import {
  CompOffOverviewData,
  EmployeeCompOffSummary,
  getCompOffOverview,
  getEmployeeCompOffDetails,
} from "@/lib/actions/compoff"
import { getProfilePhotoUrl } from "@/lib/utils/profile-photos"
import { toast } from "sonner"

interface CompHoursViewProps {
  initialData?: CompOffOverviewData | null
}

export function CompHoursView({ initialData }: CompHoursViewProps) {
  const [data, setData] = useState<CompOffOverviewData | null>(initialData || null)
  const [isLoading, setIsLoading] = useState(!initialData)
  const [isRefreshing, startRefresh] = useTransition()
  const [search, setSearch] = useState("")
  const [department, setDepartment] = useState("ALL")
  const [eligibilityFilter, setEligibilityFilter] = useState("ALL")
  const [sortBy, setSortBy] = useState<"avail_desc" | "avail_asc" | "name_asc" | "earned_desc">("avail_desc")
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // Detailed Modal state
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null)
  const [detailData, setDetailData] = useState<any | null>(null)
  const [isDetailLoading, setIsDetailLoading] = useState(false)
  const [ledgerSortOrder, setLedgerSortOrder] = useState<"desc" | "asc">("desc")
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(new Set())
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // Infinite scroll state for employee ledger (7-day increments)
  const [daysLoaded, setDaysLoaded] = useState(7)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const sentinelRef = React.useRef<HTMLDivElement | null>(null)
  const tableContainerRef = React.useRef<HTMLDivElement | null>(null)

  // Fetch or refresh overview
  const loadOverview = async (showToast = false) => {
    try {
      if (!data) setIsLoading(true)
      const res = await getCompOffOverview()
      setData(res)
      if (showToast) toast.success("Credits overview updated")
    } catch (err: any) {
      console.error("Failed to load comp off overview:", err)
      toast.error(err.message || "Failed to load comp off data")
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (!initialData) {
      loadOverview()
    }
  }, [initialData])

  // Open detailed employee ledger modal
  const handleOpenDetails = async (empId: string) => {
    setSelectedEmployeeId(empId)
    setIsDetailLoading(true)
    setDetailData(null)
    setDaysLoaded(7)
    setIsLoadingMore(false)
    setExpandedRowIds(new Set())
    try {
      const details = await getEmployeeCompOffDetails(empId)
      setDetailData(details)
    } catch (err: any) {
      console.error("Failed to fetch employee comp off details:", err)
      toast.error(err.message || "Failed to load employee ledger details")
    } finally {
      setIsDetailLoading(false)
    }
  }

  const handleCopyId = (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    navigator.clipboard.writeText(id)
    setCopiedId(id)
    toast.success("Source Reference ID copied")
    setTimeout(() => setCopiedId(null), 2000)
  }

  const toggleRowExpand = (id: string) => {
    setExpandedRowIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const getEntryDateTimestamp = (entry: any): number => {
    let dateVal: any = null
    if (entry.transaction_type === "CREDIT") {
      dateVal = entry.eod?.submitted_at || (entry.eod?.report_date ? `${entry.eod.report_date}T18:00:00+05:30` : null) || entry.created_at
    } else if (entry.transaction_type === "DEBIT" || entry.transaction_type === "REVERSAL") {
      dateVal = entry.leave?.created_at || (entry.leave?.start_date ? `${entry.leave.start_date}T09:00:00+05:30` : null) || entry.created_at
    } else {
      dateVal = entry.created_at
    }
    if (!dateVal) return 0
    const t = new Date(dateVal).getTime()
    return isNaN(t) ? 0 : t
  }

  const getFormattedDateTime = (entry: any): string => {
    let dateVal: any = null
    if (entry.transaction_type === "CREDIT") {
      dateVal = entry.eod?.submitted_at || (entry.eod?.report_date ? `${entry.eod.report_date}T18:00:00+05:30` : null) || entry.created_at
    } else if (entry.transaction_type === "DEBIT" || entry.transaction_type === "REVERSAL") {
      dateVal = entry.leave?.created_at || (entry.leave?.start_date ? `${entry.leave.start_date}T09:00:00+05:30` : null) || entry.created_at
    } else {
      dateVal = entry.created_at
    }
    return formatKolkataDateTime(dateVal).replace(/am|pm/i, (m) => m.toUpperCase())
  }

  const formatWorkedHours = (officeHours: any): string => {
    const num = Number(officeHours)
    if (!num || isNaN(num) || num <= 0) return "0h 00m"
    const totalMinutes = canonicalOfficeHoursToMinutes(num)
    const h = Math.floor(totalMinutes / 60)
    const m = totalMinutes % 60
    return `${h}h ${String(m).padStart(2, "0")}m`
  }

  const formatLedgerAmount = (hours: number, transactionType: string): string => {
    const totalMinutes = Math.round(Math.abs(hours) * 60)
    const h = Math.floor(totalMinutes / 60)
    const m = totalMinutes % 60
    const sign = transactionType === "DEBIT" ? "-" : "+"
    if (transactionType === "DEBIT" && m === 0) {
      return `${sign}${h}h`
    }
    if (m === 0) {
      return `${sign}${h}h 00m`
    }
    return `${sign}${h}h ${String(m).padStart(2, "0")}m`
  }

  // Selected employee overview fallback (if detailData is loading)
  const selectedEmpOverview = useMemo(() => {
    if (!selectedEmployeeId || !data?.employees) return null
    return data.employees.find((e) => e.id === selectedEmployeeId) || null
  }, [selectedEmployeeId, data?.employees])

  // Extract departments
  const departments = useMemo(() => {
    if (!data?.employees) return ["ALL"]
    const activeEmps = data.employees.filter((e) => {
      const s = (e.employment_status || "").toLowerCase().trim()
      return s !== "inactive" && s !== "terminated"
    })
    const unique = Array.from(new Set(activeEmps.map((e) => e.department).filter(Boolean))).sort()
    return ["ALL", ...unique]
  }, [data?.employees])

  // Filter and sort employees
  const filteredEmployees = useMemo(() => {
    if (!data?.employees) return []

    return data.employees
      .filter((emp) => {
        // Exclude inactive/terminated employees
        if (emp.employment_status) {
          const s = emp.employment_status.toLowerCase().trim()
          if (s === "inactive" || s === "terminated") {
            return false
          }
        }

        // Search filter
        if (search.trim()) {
          const q = search.toLowerCase()
          const fullName = `${emp.first_name} ${emp.last_name}`.toLowerCase()
          const empId = (emp.employee_id_number || "").toLowerCase()
          const dept = (emp.department || "").toLowerCase()
          if (!fullName.includes(q) && !empId.includes(q) && !dept.includes(q)) {
            return false
          }
        }

        // Department filter
        if (department !== "ALL" && emp.department !== department) {
          return false
        }

        // Eligibility filter (6h/day for Part Time, 8h/day otherwise)
        const minHoursForDay = emp.compOffDayHours ?? getWorkPolicy(emp.employment_type).compOffDayHours
        if (eligibilityFilter === "ELIGIBLE" && emp.availableHours < minHoursForDay) return false
        if (eligibilityFilter === "HAS_BALANCE" && emp.availableHours <= 0) return false
        if (eligibilityFilter === "ZERO" && emp.availableHours > 0) return false

        return true
      })
      .sort((a, b) => {
        if (sortBy === "avail_desc") return b.availableHours - a.availableHours
        if (sortBy === "avail_asc") return a.availableHours - b.availableHours
        if (sortBy === "earned_desc") return b.earnedHours - a.earnedHours
        if (sortBy === "name_asc") return a.first_name.localeCompare(b.first_name)
        return 0
      })
  }, [data?.employees, search, department, eligibilityFilter, sortBy])

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / pageSize))
  const paginatedEmployees = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredEmployees.slice(start, start + pageSize)
  }, [filteredEmployees, currentPage, pageSize])

  // Sorted Ledger Entries
  const sortedLedgerEntries = useMemo(() => {
    if (!detailData?.entries) return []
    const list = [...detailData.entries]
    return list.sort((a, b) => {
      const timeA = getEntryDateTimestamp(a)
      const timeB = getEntryDateTimestamp(b)
      return ledgerSortOrder === "desc" ? timeB - timeA : timeA - timeB
    })
  }, [detailData?.entries, ledgerSortOrder])

  // Determine anchor date for 7 calendar days increments (end of today in calendar time)
  const anchorTimestamp = useMemo(() => {
    const endOfToday = new Date()
    endOfToday.setHours(23, 59, 59, 999)
    return endOfToday.getTime()
  }, [])

  // Cutoff timestamp for visible entries based on calendar days
  const cutoffTimestamp = useMemo(() => {
    return anchorTimestamp - daysLoaded * 24 * 60 * 60 * 1000
  }, [anchorTimestamp, daysLoaded])

  // Visible ledger entries for latest X calendar days with duplicate prevention
  const visibleLedgerEntries = useMemo(() => {
    if (!sortedLedgerEntries.length) return []
    const matching = sortedLedgerEntries.filter((entry) => {
      const t = getEntryDateTimestamp(entry)
      return t >= cutoffTimestamp
    })

    // Absolute duplicate prevention by entry.id
    const seen = new Set<string>()
    const unique: typeof matching = []
    for (const item of matching) {
      if (!seen.has(item.id)) {
        seen.add(item.id)
        unique.push(item)
      }
    }
    return unique
  }, [sortedLedgerEntries, cutoffTimestamp])

  const hasMoreEntries = useMemo(() => {
    if (!sortedLedgerEntries.length) return false
    return visibleLedgerEntries.length < sortedLedgerEntries.length
  }, [visibleLedgerEntries.length, sortedLedgerEntries.length])

  // Auto-expand daysLoaded if employee has records but none fall within the initial 7 calendar days
  useEffect(() => {
    if (sortedLedgerEntries.length > 0 && visibleLedgerEntries.length === 0 && !isLoadingMore) {
      const newestTime = Math.max(...sortedLedgerEntries.map(getEntryDateTimestamp))
      if (newestTime > 0) {
        const diffMs = anchorTimestamp - newestTime
        const daysNeeded = Math.max(7, Math.ceil(diffMs / (24 * 60 * 60 * 1000)))
        const initialDays = Math.ceil(daysNeeded / 7) * 7
        setDaysLoaded(initialDays)
      }
    }
  }, [sortedLedgerEntries, visibleLedgerEntries.length, isLoadingMore, anchorTimestamp])

  // Automatically load and append the next seven calendar days
  const loadNextSevenDays = React.useCallback(() => {
    if (!hasMoreEntries || isLoadingMore) return

    setIsLoadingMore(true)
    setTimeout(() => {
      setDaysLoaded((prev) => {
        let nextDays = prev + 7
        // Expand until either more entries appear or all entries are covered
        while (nextDays < 3650) {
          const nextCutoff = anchorTimestamp - nextDays * 24 * 60 * 60 * 1000
          const count = sortedLedgerEntries.filter((e) => getEntryDateTimestamp(e) >= nextCutoff).length
          if (count > visibleLedgerEntries.length || count >= sortedLedgerEntries.length) {
            break
          }
          nextDays += 7
        }
        return nextDays
      })
      setIsLoadingMore(false)
    }, 120)
  }, [hasMoreEntries, isLoadingMore, anchorTimestamp, sortedLedgerEntries, visibleLedgerEntries.length])

  // Scroll listener for table container
  const handleTableScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget
    if (scrollHeight - scrollTop - clientHeight < 120) {
      loadNextSevenDays()
    }
  }

  // IntersectionObserver for bottom sentinel
  useEffect(() => {
    if (!sentinelRef.current || !hasMoreEntries || isLoadingMore) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadNextSevenDays()
        }
      },
      {
        root: null,
        rootMargin: "150px",
        threshold: 0.1,
      }
    )

    observer.observe(sentinelRef.current)
    return () => observer.disconnect()
  }, [hasMoreEntries, isLoadingMore, loadNextSevenDays])

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1)
  }, [search, department, eligibilityFilter, sortBy])

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-4">
        <Loader2 className="w-9 h-9 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground font-medium">Loading Credits overview...</p>
      </div>
    )
  }

  return (
    <div className="space-y-3.5 sm:space-y-6 w-full min-w-0">
      {/* Horizontal Filters Row matching 44px standard */}
      <div className="grid grid-cols-2 lg:flex lg:flex-row items-center gap-2 lg:gap-3 w-full">
        {/* Search + Refresh (paired on mobile, refresh moves to end on desktop) */}
        <div className="col-span-2 flex items-center gap-2 lg:contents">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee..."
              className="!h-9 w-full !bg-muted/40 dark:!bg-[#141416] hover:!bg-muted/60 dark:hover:!bg-[#1a1a1d] !border !border-border/80 hover:!border-border dark:hover:!border-border focus-visible:!border-neutral-500 !rounded-xl !pl-9 sm:!pl-10 !pr-3 sm:!pr-4 !text-xs sm:!text-sm !text-foreground placeholder:!text-muted-foreground !shadow-none transition-colors"
            />
          </div>

          {/* Refresh button */}
          <Button
            variant="outline"
            onClick={() => startRefresh(() => loadOverview(true))}
            disabled={isRefreshing}
            className="lg:order-last h-9 w-9 p-0 shrink-0 rounded-xl !bg-muted/40 dark:!bg-[#141416] hover:!bg-muted/60 dark:hover:!bg-[#1a1a1d] border border-border/80 text-muted-foreground hover:text-foreground transition-colors"
            title="Refresh Credits"
          >
            <RefreshCw className={cn("w-4 h-4", isRefreshing && "animate-spin")} />
          </Button>
        </div>

        {/* Department Filter */}
        <div className="col-span-1 w-full lg:w-[190px] shrink-0">
          <Dropdown
            className="!space-y-0 !w-full"
            buttonClassName="!h-9 !w-full !rounded-xl !bg-muted/40 dark:!bg-[#141416] hover:!bg-muted/60 dark:hover:!bg-[#1a1a1d] !border !border-border/80 hover:!border-border focus:!border-neutral-500 !text-xs sm:!text-sm !text-foreground !px-3 sm:!px-3.5 !shadow-none !justify-between transition-colors"
            value={department}
            onChange={(val) => setDepartment(val as string)}
            placeholder="Department"
            options={departments.map((d) => ({
              label: d === "ALL" ? "All Departments" : d,
              value: d,
            }))}
          />
        </div>

        {/* Eligibility Filter */}
        <div className="col-span-1 w-full lg:w-[190px] shrink-0">
          <Dropdown
            className="!space-y-0 !w-full"
            buttonClassName="!h-9 !w-full !rounded-xl !bg-muted/40 dark:!bg-[#141416] hover:!bg-muted/60 dark:hover:!bg-[#1a1a1d] !border !border-border/80 hover:!border-border focus:!border-neutral-500 !text-xs sm:!text-sm !text-foreground !px-3 sm:!px-3.5 !shadow-none !justify-between transition-colors"
            value={eligibilityFilter}
            onChange={(val) => setEligibilityFilter(val as string)}
            placeholder="Eligibility"
            options={[
              { label: "All Balances", value: "ALL" },
              { label: "Eligible (≥ 1 day)", value: "ELIGIBLE" },
              { label: "Has Balance (> 0)", value: "HAS_BALANCE" },
              { label: "Zero Balance", value: "ZERO" },
            ]}
          />
        </div>

        {/* Sort Filter */}
        <div className="col-span-2 w-full lg:w-[210px] shrink-0">
          <Dropdown
            className="!space-y-0 !w-full"
            buttonClassName="!h-9 !w-full !rounded-xl !bg-muted/40 dark:!bg-[#141416] hover:!bg-muted/60 dark:hover:!bg-[#1a1a1d] !border !border-border/80 hover:!border-border focus:!border-neutral-500 !text-xs sm:!text-sm !text-foreground !px-3 sm:!px-3.5 !shadow-none !justify-between transition-colors"
            value={sortBy}
            onChange={(val) => setSortBy(val as any)}
            placeholder="Sort by"
            options={[
              { label: "Available Hours (High-Low)", value: "avail_desc" },
              { label: "Available Hours (Low-High)", value: "avail_asc" },
              { label: "Earned Hours (High-Low)", value: "earned_desc" },
              { label: "Employee Name (A-Z)", value: "name_asc" },
            ]}
          />
        </div>
      </div>

      {/* 3. Employee Comp-Off Table */}
      <div className="rounded-2xl border border-border/80 bg-card overflow-hidden shadow-xs">
        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/40 dark:bg-secondary/30 border-b border-border text-muted-foreground text-[11px] font-semibold">
              <tr>
                <th className="py-3.5 px-4 whitespace-nowrap">Employee</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Employee ID</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Department</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Earned</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Used</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Available Hours</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Available Days</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {paginatedEmployees.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center text-muted-foreground">
                    <Clock className="w-8 h-8 text-muted-foreground/50 mx-auto mb-2" />
                    <p className="font-medium text-sm text-foreground">No employees found</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Try adjusting your search query or filters.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedEmployees.map((emp) => {
                  const dayHours = emp.compOffDayHours ?? getWorkPolicy(emp.employment_type).compOffDayHours
                  const isEligible = emp.availableHours >= dayHours

                  return (
                    <tr
                      key={emp.id}
                      className="hover:bg-muted/30 dark:hover:bg-white/[0.02] transition-colors group cursor-pointer"
                      onClick={() => handleOpenDetails(emp.id)}
                    >
                      {/* Employee Name & Avatar */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar className="w-9 h-9 shrink-0 border border-border/80">
                            <AvatarImage src={getProfilePhotoUrl(emp.profile_photo) || ""} />
                            <AvatarFallback className="text-xs font-semibold bg-secondary/80 text-foreground">
                              {emp.first_name?.[0]}
                              {emp.last_name?.[0]}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="font-semibold text-foreground text-sm truncate group-hover:text-primary transition-colors">
                              {emp.first_name} {emp.last_name}
                            </div>
                            <div className="text-xs text-muted-foreground truncate flex items-center gap-1.5">
                              <span className="truncate">{emp.job_title}</span>
                              {dayHours === 6 && (
                                <span className="shrink-0 text-[10px] font-medium px-1.5 py-0.2 rounded bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20">
                                  Part Time (6h/d)
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Employee ID */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-mono text-xs text-muted-foreground font-medium px-2 py-0.5 rounded-md bg-secondary/50 dark:bg-zinc-900 border border-border/70">
                          {emp.employee_id_number}
                        </span>
                      </td>

                      {/* Department */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="text-xs text-foreground/90 font-medium">
                          {emp.department}
                        </span>
                      </td>

                      {/* Earned */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <span className="text-xs font-medium text-foreground">
                          {formatHoursMinutes(emp.earnedHours)}
                        </span>
                      </td>

                      {/* Used */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <span className="text-xs font-medium text-muted-foreground">
                          {emp.usedHours > 0 ? `-${formatHoursMinutes(emp.usedHours)}` : "0h"}
                        </span>
                      </td>

                      {/* Available Hours */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <span
                          className={cn(
                            "text-sm font-bold tracking-tight",
                            emp.availableHours > 0 ? "text-foreground" : "text-muted-foreground"
                          )}
                        >
                          {formatHoursMinutes(emp.availableHours)}
                        </span>
                      </td>

                      {/* Available Days */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {isEligible ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                            <Sparkles className="w-3 h-3 shrink-0" />
                            <span>
                              {emp.availableDays} {emp.availableDays === 1 ? "day" : "days"}
                            </span>
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground font-medium">
                            {emp.availableDays} days
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card View (<768px) */}
        <div className="md:hidden divide-y divide-border/60">
          {paginatedEmployees.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              <Clock className="w-8 h-8 text-muted-foreground/50 mx-auto mb-2" />
              <p className="font-medium text-sm text-foreground">No employees found</p>
              <p className="text-xs text-muted-foreground mt-0.5">Try adjusting filters.</p>
            </div>
          ) : (
            paginatedEmployees.map((emp) => {
              const dayHours = emp.compOffDayHours ?? getWorkPolicy(emp.employment_type).compOffDayHours
              const isEligible = emp.availableHours >= dayHours
              return (
                <div
                  key={emp.id}
                  onClick={() => handleOpenDetails(emp.id)}
                  className="p-4 space-y-3 hover:bg-muted/20 transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar className="w-10 h-10 shrink-0 border border-border">
                        <AvatarImage src={emp.profile_photo || ""} />
                        <AvatarFallback className="text-xs font-semibold bg-secondary text-foreground">
                          {emp.first_name?.[0]}
                          {emp.last_name?.[0]}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="font-semibold text-foreground text-sm truncate">
                          {emp.first_name} {emp.last_name}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">
                          {emp.employee_id_number} • {emp.department}
                        </div>
                      </div>
                    </div>
                    {isEligible && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 shrink-0">
                        {emp.availableDays}d Eligible
                      </span>
                    )}
                  </div>

                  {/* Metrics Bar */}
                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-secondary/30 border border-border/70 text-center text-xs">
                    <div>
                      <div className="text-[10px] text-muted-foreground font-medium">Earned</div>
                      <div className="font-semibold text-foreground mt-0.5">
                        {formatHoursMinutes(emp.earnedHours)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground font-medium">Used</div>
                      <div className="font-semibold text-muted-foreground mt-0.5">
                        {formatHoursMinutes(emp.usedHours)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground font-medium">Available</div>
                      <div className="font-bold text-foreground mt-0.5">
                        {formatHoursMinutes(emp.availableHours)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-[11px] text-muted-foreground">
                      Updated: {emp.lastUpdated ? formatDateReadable(emp.lastUpdated) : "—"}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleOpenDetails(emp.id)
                      }}
                      className="h-7 px-2 text-xs font-medium text-foreground hover:bg-secondary/50"
                    >
                      View Ledger →
                    </Button>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Pagination Bar */}
        {filteredEmployees.length > 0 && (
          <EmployeePagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredEmployees.length}
            itemsPerPage={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(sz) => {
              setPageSize(sz)
              setCurrentPage(1)
            }}
            showPageSizeSelector
            itemLabel="employees"
            className="px-4 sm:px-6 py-4 border-t border-border bg-card"
          />
        )}
      </div>

      {/* 4. Detailed Employee Ledger Modal */}
      <Dialog open={!!selectedEmployeeId} onOpenChange={(open) => !open && setSelectedEmployeeId(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-4xl h-[92vh] sm:h-[86vh] max-h-[820px] flex flex-col !overflow-hidden bg-card border-border text-foreground !p-4 sm:!p-5 rounded-2xl sm:rounded-3xl shadow-2xl !gap-0">
          <DialogHeader className="shrink-0 pb-3 pr-12 sm:pr-14 bg-transparent">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              {/* Left: Employee Details & Available Balance */}
              {(detailData?.employee || selectedEmpOverview) ? (
                <div className="flex items-center gap-4 sm:gap-5 shrink-0 flex-wrap sm:flex-nowrap">
                  {/* Employee Info */}
                  <div className="flex items-center gap-2.5">
                    <Avatar className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 border border-border/80 shadow-xs">
                      <AvatarImage
                        src={
                          getProfilePhotoUrl(
                            detailData?.employee?.profile_photo || selectedEmpOverview?.profile_photo
                          ) || ""
                        }
                      />
                      <AvatarFallback className="text-xs font-semibold bg-secondary text-foreground">
                        {(detailData?.employee?.first_name || selectedEmpOverview?.first_name)?.[0]}
                        {(detailData?.employee?.last_name || selectedEmpOverview?.last_name)?.[0]}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="font-bold text-sm sm:text-base text-foreground leading-tight tracking-tight truncate">
                        {detailData?.employee?.first_name || selectedEmpOverview?.first_name}{" "}
                        {detailData?.employee?.last_name || selectedEmpOverview?.last_name}
                      </div>
                    </div>
                  </div>

                  {/* Vertical line between Employee Details and Available Balance */}
                  <div className="hidden sm:block h-10 w-px bg-border/80 shrink-0 mx-1" />

                  {/* Available Balance */}
                  <div className="text-left shrink-0 flex flex-col justify-center">
                    <div className="font-bold text-base sm:text-lg text-foreground tracking-tight leading-tight">
                      {formatHoursMinutes(
                        detailData?.balance?.availableHours ?? selectedEmpOverview?.availableHours ?? 0
                      )}
                    </div>
                    <div className="mt-1">
                      {(() => {
                        const dayHours =
                          selectedEmpOverview?.compOffDayHours ??
                          getWorkPolicy(selectedEmpOverview?.employment_type).compOffDayHours
                        const days =
                          detailData?.balance?.availableDays ??
                          (selectedEmpOverview ? Math.floor(selectedEmpOverview.availableHours / dayHours) : 0)
                        return (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/30">
                            {days} full {days === 1 ? "day" : "days"} ({dayHours}h/day)
                          </span>
                        )
                      })()}
                    </div>
                  </div>
                </div>
              ) : (
                <div />
              )}

              {/* Right: Header Title */}
              <div className="min-w-0 flex items-center sm:justify-end">
                <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2 text-foreground shrink-0">
                  <Clock className="w-5 h-5 text-foreground shrink-0" />
                  <span>Comp-Off Ledger Details</span>
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Official audit ledger and historical records for this employee.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {isDetailLoading ? (
            <div className="flex flex-col items-center justify-center py-16 space-y-3 flex-1">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground font-medium">Loading employee audit records...</p>
            </div>
          ) : detailData ? (
            <div className="flex-1 min-h-0 flex flex-col space-y-3 pt-1 overflow-hidden">
              {/* 3 Summary KPI Cards (Fixed) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0">
                {/* Total Earned */}
                <div className="bg-[#ecfdf3] dark:bg-emerald-950/20 border border-[#d1fadf] dark:border-emerald-800/40 rounded-xl px-3.5 py-2.5 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#d1fadf] dark:bg-emerald-900/50 text-[#027a48] dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-muted-foreground font-medium block">Total Earned</span>
                    <span className="text-lg font-bold text-[#027a48] dark:text-emerald-400 leading-tight block truncate">
                      {detailData.balance.earnedHours > 0 ? formatHoursMinutes(detailData.balance.earnedHours) : "0h"}
                    </span>
                  </div>
                </div>

                {/* Total Used */}
                <div className="bg-[#fef3f2] dark:bg-rose-950/20 border border-[#fee4e2] dark:border-rose-800/40 rounded-xl px-3.5 py-2.5 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#fee4e2] dark:bg-rose-950/50 text-[#b42318] dark:text-rose-400 flex items-center justify-center shrink-0">
                    <ArrowUp className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-muted-foreground font-medium block">Total Used</span>
                    <span className="text-lg font-bold text-[#b42318] dark:text-rose-400 leading-tight block truncate">
                      {detailData.balance.usedHours > 0 ? formatHoursMinutes(detailData.balance.usedHours) : "0h"}
                    </span>
                  </div>
                </div>

                {/* Total Ledger Entries */}
                <div className="bg-[#eff8ff] dark:bg-blue-950/20 border border-[#d1e9ff] dark:border-blue-800/40 rounded-xl px-3.5 py-2.5 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#d1e9ff] dark:bg-blue-950/50 text-[#175cd3] dark:text-blue-400 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-muted-foreground font-medium block">Total Ledger Entries</span>
                    <span className="text-lg font-bold text-foreground leading-tight block truncate">
                      {detailData.entries.length}
                    </span>
                  </div>
                </div>
              </div>

              {/* Transaction Audit History Section */}
              <div className="flex-1 min-h-0 flex flex-col pt-3 sm:pt-4 space-y-3 overflow-hidden">
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <List className="w-4 h-4 text-foreground shrink-0" />
                    <h4 className="text-sm sm:text-base font-bold text-foreground">Transaction Audit History</h4>
                  </div>
                  {sortedLedgerEntries.length > 0 && (
                    <div className="text-[11px] text-muted-foreground font-medium">
                      Showing latest <span className="text-foreground font-semibold">{daysLoaded} calendar days</span> ({visibleLedgerEntries.length} of {sortedLedgerEntries.length} entries)
                    </div>
                  )}
                </div>

                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  <div
                    ref={tableContainerRef}
                    onScroll={handleTableScroll}
                    className="flex-1 min-h-0 overflow-y-auto overflow-x-auto rounded-xl border border-border/70 relative bg-card shadow-xs"
                  >
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#f4f6f8] dark:bg-[#18181b] text-muted-foreground font-semibold border-b border-border/60 sticky top-0 z-10 shadow-xs">
                        <tr>
                          <th
                            onClick={() => {
                              setLedgerSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))
                            }}
                            className="py-2.5 px-3.5 font-semibold text-xs text-foreground/80 cursor-pointer select-none group/th hover:text-foreground transition-colors w-[24%]"
                            title="Click to sort date"
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <span>Date & Time</span>
                              <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground group-hover/th:text-foreground transition-colors" />
                            </div>
                          </th>
                          <th className="py-2.5 px-3.5 font-semibold text-xs text-foreground/80 w-[15%]">
                            Type
                          </th>
                          <th className="py-2.5 px-3.5 font-semibold text-xs text-foreground/80 w-[46%]">
                            Description
                          </th>
                          <th className="py-2.5 px-3.5 font-semibold text-xs text-foreground/80 text-right w-[15%]">
                            Hours
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50 bg-card">
                        {visibleLedgerEntries.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-xs text-muted-foreground">
                              No audit records found for this employee.
                            </td>
                          </tr>
                        ) : (
                          visibleLedgerEntries.map((entry: any) => {
                          const isCredit = entry.transaction_type === "CREDIT"
                          const isDebit = entry.transaction_type === "DEBIT"
                          const isReversal = entry.transaction_type === "REVERSAL"
                          const isExpanded = expandedRowIds.has(entry.id)

                          const displayDate = getFormattedDateTime(entry)

                          let descriptionText = "Comp-Off Entry"
                          if (isDebit) {
                            descriptionText = entry.leave
                              ? `Comp-Off Leave (${entry.leave.start_date} to ${entry.leave.end_date})`
                              : "Comp-Off Leave"
                          } else if (isCredit) {
                            descriptionText = entry.eod
                              ? `Approved EOD Report (${formatWorkedHours(entry.eod.office_hours)} worked hours)`
                              : "Approved EOD Report"
                          } else if (isReversal) {
                            descriptionText = entry.leave
                              ? `Comp-Off Leave Reversal (${entry.leave.start_date} to ${entry.leave.end_date})`
                              : "Comp-Off Leave Reversal"
                          }

                          return (
                            <React.Fragment key={entry.id}>
                              <tr
                                onClick={() => toggleRowExpand(entry.id)}
                                className={cn(
                                  "hover:bg-muted/30 dark:hover:bg-white/[0.02] transition-colors cursor-pointer group",
                                  isExpanded && "bg-muted/20 dark:bg-muted/10"
                                )}
                                title="Click to expand source-reference details"
                              >
                                {/* Date & Time */}
                                <td className="py-2 px-3.5 font-normal text-foreground/90 whitespace-nowrap">
                                  {displayDate}
                                </td>

                                {/* Type */}
                                <td className="py-2 px-3.5 whitespace-nowrap">
                                  {isDebit && (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#fee4e2] text-[#b42318] dark:bg-rose-500/15 dark:text-rose-400">
                                      <ArrowDown className="w-3 h-3 shrink-0" />
                                      Debit
                                    </span>
                                  )}
                                  {isCredit && (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#d1fadf] text-[#027a48] dark:bg-emerald-500/15 dark:text-emerald-400">
                                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                                      Credit
                                    </span>
                                  )}
                                  {isReversal && (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#d1e9ff] text-[#175cd3] dark:bg-blue-500/15 dark:text-blue-400">
                                      <Undo2 className="w-3 h-3 shrink-0" />
                                      Reversal
                                    </span>
                                  )}
                                </td>

                                {/* Description */}
                                <td className="py-2 px-3.5 text-foreground/90">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate">{descriptionText}</span>
                                    <ChevronDown
                                      className={cn(
                                        "w-3.5 h-3.5 text-muted-foreground/70 shrink-0 transition-transform duration-200 group-hover:text-foreground",
                                        isExpanded && "rotate-180 text-foreground"
                                      )}
                                    />
                                  </div>
                                </td>

                                {/* Hours */}
                                <td className="py-2 px-3.5 text-right whitespace-nowrap">
                                  <span
                                    className={cn(
                                      "font-bold text-xs sm:text-sm font-mono text-right inline-block",
                                      isDebit && "text-[#b42318] dark:text-rose-400",
                                      isCredit && "text-[#027a48] dark:text-emerald-400",
                                      isReversal && "text-[#175cd3] dark:text-blue-400"
                                    )}
                                  >
                                    {formatLedgerAmount(entry.hours, entry.transaction_type)}
                                  </span>
                                </td>
                              </tr>

                              {/* Expandable source-reference details */}
                              {isExpanded && (
                                <tr className="bg-muted/20 dark:bg-muted/10 border-b border-border/60">
                                  <td colSpan={4} className="p-3 sm:p-3.5">
                                    <div className="rounded-xl border border-border/80 bg-card p-3.5 space-y-3 shadow-xs">
                                      <div className="flex items-center justify-between gap-3 flex-wrap">
                                        <div className="flex items-center gap-2">
                                          <span className="font-bold text-xs text-foreground">
                                            {isCredit
                                              ? "Approved EOD Report Audit Source"
                                              : isDebit
                                              ? "Comp-Off Leave Audit Source"
                                              : "Audit Reference Record"}
                                          </span>
                                          <span className="text-[10px] px-2 py-0.5 rounded-md font-mono bg-secondary text-muted-foreground border border-border/60 font-semibold">
                                            {entry.transaction_type}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[11px] text-muted-foreground font-medium">Source reference ID:</span>
                                          <code className="font-mono text-xs font-semibold bg-muted/80 text-foreground px-2 py-0.5 rounded border border-border/60">
                                            {entry.reference_id || "None"}
                                          </code>
                                          {entry.reference_id && (
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              className="h-6 w-6 text-muted-foreground hover:text-foreground"
                                              title="Copy Source Reference ID"
                                              onClick={(e) => handleCopyId(e, entry.reference_id)}
                                            >
                                              {copiedId === entry.reference_id ? (
                                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                                              ) : (
                                                <Copy className="w-3.5 h-3.5" />
                                              )}
                                            </Button>
                                          )}
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs pt-0.5">
                                        <div>
                                          <span className="text-[10px] text-muted-foreground block font-medium">Audit Recorded</span>
                                          <span className="text-xs text-foreground font-medium mt-0.5 block">
                                            {entry.created_at ? formatKolkataDateTime(entry.created_at).replace(/am|pm/i, (m) => m.toUpperCase()) : "—"}
                                          </span>
                                        </div>

                                        {isCredit && entry.eod && (
                                          <>
                                            <div>
                                              <span className="text-[10px] text-muted-foreground block font-medium">Report Date</span>
                                              <span className="text-xs text-foreground font-medium mt-0.5 block">
                                                {entry.eod.report_date}
                                              </span>
                                            </div>
                                            <div>
                                              <span className="text-[10px] text-muted-foreground block font-medium">EOD Status</span>
                                              <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5 block">
                                                {entry.eod.status}
                                              </span>
                                            </div>
                                            <div>
                                              <span className="text-[10px] text-muted-foreground block font-medium">Submitted At</span>
                                              <span className="text-xs text-foreground font-medium mt-0.5 block">
                                                {entry.eod.submitted_at ? formatKolkataDateTime(entry.eod.submitted_at).replace(/am|pm/i, (m) => m.toUpperCase()) : "—"}
                                              </span>
                                            </div>
                                          </>
                                        )}

                                        {(isDebit || isReversal) && entry.leave && (
                                          <>
                                            <div>
                                              <span className="text-[10px] text-muted-foreground block font-medium">Leave Period</span>
                                              <span className="text-xs text-foreground font-medium mt-0.5 block">
                                                {entry.leave.start_date} to {entry.leave.end_date}
                                              </span>
                                            </div>
                                            <div>
                                              <span className="text-[10px] text-muted-foreground block font-medium">Leave Status</span>
                                              <span className="text-xs text-foreground font-semibold mt-0.5 block">
                                                {entry.leave.status} ({entry.leave.is_half_day ? "Half Day" : "Full Day"})
                                              </span>
                                            </div>
                                            <div>
                                              <span className="text-[10px] text-muted-foreground block font-medium">Requested At</span>
                                              <span className="text-xs text-foreground font-medium mt-0.5 block">
                                                {entry.leave.created_at ? formatKolkataDateTime(entry.leave.created_at).replace(/am|pm/i, (m) => m.toUpperCase()) : "—"}
                                              </span>
                                            </div>
                                          </>
                                        )}
                                      </div>

                                      {isCredit && entry.eod?.tasks_accomplished && (
                                        <div className="pt-2 border-t border-border/50">
                                          <span className="text-[10px] text-muted-foreground block font-medium mb-1">
                                            Tasks Accomplished
                                          </span>
                                          <p className="text-xs text-foreground/90 bg-muted/40 p-2.5 rounded-lg border border-border/40 whitespace-pre-wrap leading-relaxed max-h-32 overflow-y-auto">
                                            {entry.eod.tasks_accomplished}
                                          </p>
                                        </div>
                                      )}

                                      {(isDebit || isReversal) && entry.leave?.reason && (
                                        <div className="pt-2 border-t border-border/50">
                                          <span className="text-[10px] text-muted-foreground block font-medium mb-1">
                                            Leave Reason
                                          </span>
                                          <p className="text-xs text-foreground/90 bg-muted/40 p-2.5 rounded-lg border border-border/40 whitespace-pre-wrap leading-relaxed">
                                            {entry.leave.reason}
                                          </p>
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          )
                        }))}
                      </tbody>
                    </table>

                    {/* Loading state indicator */}
                    {isLoadingMore && (
                      <div className="py-2.5 flex items-center justify-center gap-2 text-xs text-muted-foreground bg-muted/30 border-t border-border/40">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                        <span>Loading next 7 days...</span>
                      </div>
                    )}

                    {/* All loaded indicator */}
                    {!hasMoreEntries && sortedLedgerEntries.length > 0 && (
                      <div className="py-2 px-3 text-center text-[11px] text-muted-foreground/75 border-t border-border/40 bg-muted/10">
                        All {sortedLedgerEntries.length} audit records loaded
                      </div>
                    )}

                    {/* Bottom sentinel for infinite scroll */}
                    <div ref={sentinelRef} className="h-1 w-full pointer-events-none" />
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
