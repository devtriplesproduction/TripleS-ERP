"use client"

import { useState, useEffect, useMemo } from "react"
import { createClient } from "@/lib/supabase/client"
import { useRouter } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card } from "@/components/ui/card"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Search, ChevronRight, Loader2, CalendarCheck2 } from "lucide-react"
import { getAttendanceEmployees, DerivedAttendance, AttendanceStatus } from "@/lib/actions/attendance"
import { PageHeader } from "@/components/PageHeader"
import { EmployeePagination } from "@/components/ui/pagination"
import { MonthYearPicker, getCurrentMonthYearIST } from "@/components/common/MonthYearPicker"

export function AttendanceList({
  basePath = '/hr/attendance',
  initialEmployees
}: {
  basePath?: string
  initialEmployees?: any[]
}) {
  const [employees, setEmployees] = useState<any[]>(initialEmployees || [])
  const [loading, setLoading] = useState(initialEmployees === undefined)
  const [search, setSearch] = useState("")
  const [department, setDepartment] = useState("All")
  const initialPeriod = useMemo(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search)
      const m = Number(params.get("month"))
      const y = Number(params.get("year"))
      if (m >= 1 && m <= 12 && y >= 1900 && y <= 2100) {
        return { month: m, year: y }
      }
    }
    return getCurrentMonthYearIST()
  }, [])
  const [month, setMonth] = useState(initialPeriod.month)
  const [year, setYear] = useState(initialPeriod.year)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(12)
  const router = useRouter()

  useEffect(() => {
    async function loadEmployees() {
      setLoading(true)
      try {
        const data = await getAttendanceEmployees(month, year)
        setEmployees(data || [])
      } catch (err) {
        console.error("Error loading employees:", err)
        setEmployees([])
      } finally {
        setLoading(false)
      }
    }
    loadEmployees()
  }, [month, year])

  // Reset page when filters change
  useEffect(() => {
    setPage(1)
  }, [search, department, month, year])

  const filtered = useMemo(() => {
    return employees.filter(e => {
      if (department !== "All" && e.department !== department) return false
      if (search) {
        const q = search.toLowerCase()
        if (!(e.first_name || '').toLowerCase().includes(q) &&
          !(e.last_name || '').toLowerCase().includes(q) &&
          !(e.employee_id || '').toLowerCase().includes(q)) {
          return false
        }
      }
      return true
    })
  }, [employees, department, search])

  const totalPages = Math.ceil(filtered.length / pageSize) || 1
  const paginatedEmployees = useMemo(() => {
    const start = (page - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, page, pageSize])

  const departments = useMemo(() => {
    return ["All", ...Array.from(new Set(employees.map(e => e.department).filter(Boolean)))]
  }, [employees])

  if (loading) {
    return <div className="flex h-[50vh] items-center justify-center"><Loader2 className="w-8 h-8 animate-spin" /></div>
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Attendance"
        subtitle="Monitor attendance across the organization"
        icon={CalendarCheck2}
        actions={
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
            <div className="relative w-full sm:w-[170px] shrink-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Search name or ID..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="h-9 pl-9 rounded-lg border-border/80 bg-muted/40 dark:bg-[#141416] text-xs sm:text-sm"
              />
            </div>
            <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
              <Select value={department} onValueChange={v => setDepartment(v || "All")}>
                <SelectTrigger className="!h-9 flex-1 sm:flex-none sm:w-[170px] rounded-lg border-border/80 bg-muted/40 dark:bg-[#141416] text-xs sm:text-sm min-w-0">
                  <span className="truncate flex-1 text-left">
                    {department === "All" ? "All Departments" : department}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {departments.map(d => (
                    <SelectItem key={d} value={d}>
                      {d === "All" ? "All Departments" : d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <MonthYearPicker
                value={{ month, year }}
                onChange={({ month: m, year: y }) => {
                  setMonth(m)
                  setYear(y)
                  if (typeof window !== "undefined") {
                    const url = new URL(window.location.href)
                    url.searchParams.set("month", String(m))
                    url.searchParams.set("year", String(y))
                    window.history.replaceState({}, "", url.toString())
                  }
                }}
              />
            </div>
          </div>
        }
      />

      <div className="grid gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
        {paginatedEmployees.map(emp => (
          <Card key={emp.id} className="p-4 sm:p-5 bg-card hover:bg-muted/50 transition-colors cursor-pointer border-border" onClick={() => router.push(`${basePath}/${emp.id}`)}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar className="h-10 w-10 shrink-0">
                  <AvatarImage src={emp.profile_photo || ''} />
                  <AvatarFallback>{emp.first_name?.[0]}{emp.last_name?.[0]}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <h3 className="font-semibold text-foreground text-sm sm:text-base truncate">{emp.first_name} {emp.last_name}</h3>
                  <p className="text-xs text-muted-foreground truncate">{emp.employee_id} • {emp.department}</p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0 mt-1" />
            </div>

            <div className="mt-4 grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs sm:text-sm bg-card-nested rounded-lg p-2">
              <div>
                <div className="text-emerald-500 font-semibold">{emp.summary.present}</div>
                <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase tracking-tight">Present</div>
              </div>
              <div>
                <div className="text-[#8b5cf6] font-semibold">{emp.summary.holidayWork}</div>
                <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase tracking-tight">Hol. Work</div>
              </div>
              <div>
                <div className="text-blue-500 font-semibold">{emp.summary.wfh}</div>
                <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase tracking-tight">WFH</div>
              </div>
              <div>
                <div className="text-orange-500 font-semibold">{emp.summary.leave}</div>
                <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase tracking-tight">Leave</div>
              </div>
              <div>
                <div className="text-red-500 font-semibold">{emp.summary.absent}</div>
                <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase tracking-tight">Absent</div>
              </div>
              <div>
                <div className="text-amber-500 font-semibold">{emp.summary.pending}</div>
                <div className="text-[9px] sm:text-[10px] text-muted-foreground uppercase tracking-tight">Pending</div>
              </div>
            </div>
          </Card>
        ))}
        {filtered.length === 0 && (
          <div className="col-span-full py-12 text-center text-muted-foreground">
            {search || department !== 'All'
              ? 'No employees found matching your criteria.'
              : `No attendance records found for ${new Date(year, month - 1).toLocaleString('default', { month: 'long' })} ${year}.`}
          </div>
        )}
      </div>

      {/* Employee Attendance Pagination */}
      {filtered.length > 0 && (
        <EmployeePagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={filtered.length}
          itemsPerPage={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize)
            setPage(1)
          }}
          showPageSizeSelector={true}
          pageSizeOptions={[9, 12, 24, 48]}
          itemLabel="employees"
          className="rounded-xl border border-border shadow-xs mt-4"
        />
      )}
    </div>
  )
}
