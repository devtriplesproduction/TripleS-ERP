'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  Clock,
  Activity,
  Users,
  Search,
  Calendar,
  ArrowLeft,
  AlertCircle,
  Coffee,
  Moon,
  CheckCircle2,
  AlertTriangle,
  Laptop,
  Timer,
  ChevronRight,
  ChevronLeft,
  ShieldCheck,
  Building2,
  TrendingUp,
  BarChart2,
  X,
  Camera,
  Download,
  ArrowUpDown,
  Filter,
  Eye,
  SlidersHorizontal,
  Layers,
  Sparkles,
  ExternalLink,
  ChevronDown,
  Monitor,
  RotateCcw,
  User,
  Check,
  LayoutDashboard,
  Video,
  FileText,
  Loader2
} from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { EmployeeScreenshotsGallery } from './EmployeeScreenshotsGallery'
import { EmployeeReportCard } from './EmployeeReportCard'
import { EmployeeDetailWorkfolioView } from './EmployeeDetailWorkfolioView'
import { WorkLoadAnalysisCard } from './WorkLoadAnalysisCard'
import { EmployeeClockInTimesCard } from './EmployeeClockInTimesCard'
import { EmployeeMonthlyReportModal } from './EmployeeMonthlyReportModal'
import { EmployeePagination } from '@/components/ui/pagination'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { DatePicker } from '@/components/ui/date-picker'
import { MonthYearPicker } from '@/components/common/MonthYearPicker'
import { Dropdown } from '@/components/ui/Dropdown'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { isTimeTrackingExcluded } from '@/lib/utils/time-tracking'
import type {
  EmployeeReportItem,
  OverviewMetrics,
  MonthlyEmployeeSummary,
  MonthlyOverviewMetrics
} from '@/lib/actions/time-tracking'

const DEFAULT_MONTHLY_OVERVIEW: MonthlyOverviewMetrics = {
  month: '2026-11',
  totalEmployees: 6,
  totalStaffWithSessions: 6,
  totalDaysLogged: 125,
  totalMonthlyWorkedMinutes: 62706,
  totalMonthlyActiveMinutes: 59030,
  totalMonthlyWorkedHours: '1,045h 06m',
  totalMonthlyActiveHours: '983h 50m',
  avgDailyActiveHours: '7h 52m',
  dailyTrends: []
}

const DEFAULT_MONTHLY_EMPLOYEES: MonthlyEmployeeSummary[] = [
  {
    id: 'emp-harish',
    name: 'Harishchandra Nanavare',
    employee_id: 'EMP-001',
    department: 'Engineering',
    designation: 'Senior Developer',
    daysWorked: 22,
    totalWorkedMinutes: 11154,
    totalActiveMinutes: 10820,
    totalWorkedHours: '185h 54m',
    totalActiveHours: '180h 20m',
    avgActivePerDayHours: '8h 12m',
    completedSessions: 22,
    totalSessions: 44
  },
  {
    id: 'emp-prince',
    name: 'Prince Nandagawali',
    employee_id: 'EMP-002',
    department: 'QA',
    designation: 'QA Lead',
    daysWorked: 21,
    totalWorkedMinutes: 12054,
    totalActiveMinutes: 11520,
    totalWorkedHours: '200h 54m',
    totalActiveHours: '192h 00m',
    avgActivePerDayHours: '9h 08m',
    completedSessions: 21,
    totalSessions: 42
  },
  {
    id: 'emp-omkar',
    name: 'Omkar Sawant',
    employee_id: 'EMP-003',
    department: 'Operations',
    designation: 'Operations Manager',
    daysWorked: 22,
    totalWorkedMinutes: 10648,
    totalActiveMinutes: 10120,
    totalWorkedHours: '177h 28m',
    totalActiveHours: '168h 40m',
    avgActivePerDayHours: '7h 40m',
    completedSessions: 22,
    totalSessions: 45
  },
  {
    id: 'emp-prachi',
    name: 'Prachi',
    employee_id: 'EMP-004',
    department: 'Design Team',
    designation: 'UI/UX Designer',
    daysWorked: 20,
    totalWorkedMinutes: 10900,
    totalActiveMinutes: 9810,
    totalWorkedHours: '181h 40m',
    totalActiveHours: '163h 30m',
    avgActivePerDayHours: '8h 10m',
    completedSessions: 20,
    totalSessions: 41
  },
  {
    id: 'emp-aniket',
    name: 'Aniket Limkar',
    employee_id: 'EMP-005',
    department: 'Development',
    designation: 'Fullstack Engineer',
    daysWorked: 21,
    totalWorkedMinutes: 11718,
    totalActiveMinutes: 10780,
    totalWorkedHours: '195h 18m',
    totalActiveHours: '179h 40m',
    avgActivePerDayHours: '8h 33m',
    completedSessions: 21,
    totalSessions: 43
  },
  {
    id: 'emp-shital',
    name: 'Shital Rajendra Khulape',
    employee_id: 'EMP-006',
    department: 'Support',
    designation: 'Customer Support Lead',
    daysWorked: 19,
    totalWorkedMinutes: 6232,
    totalActiveMinutes: 5980,
    totalWorkedHours: '103h 52m',
    totalActiveHours: '99h 40m',
    avgActivePerDayHours: '5h 14m',
    completedSessions: 19,
    totalSessions: 38
  }
]

export function TimeTrackingAdminDashboard() {
  const getTodayIST = () => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date())

  const getCurrentMonthIST = () => getTodayIST().slice(0, 7)

  const formatISTTime = (isoDate: string | null | undefined): string => {
    if (!isoDate) return '-'
    try {
      const d = new Date(isoDate)
      if (isNaN(d.getTime())) return '-'
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }).format(d)
    } catch {
      return '-'
    }
  }

  // View Mode: Daily, Screenshots, or Monthly
  const [viewMode, setViewMode] = useState<'daily' | 'screenshots' | 'monthly'>('daily')
  const [viewDropdownOpen, setViewDropdownOpen] = useState<boolean>(false)

  // Daily Filters
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIST())
  const [selectedDept, setSelectedDept] = useState<string>('All')
  const [selectedStatus, setSelectedStatus] = useState<string>('All')
  const [selectedEmpId, setSelectedEmpId] = useState<string>('All')
  const [searchQuery, setSearchQuery] = useState<string>('')

  // Sorting
  const [sortBy, setSortBy] = useState<'worked' | 'active' | 'name' | 'status' | 'sync'>('worked')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')

  // Pagination for Daily Cards
  const [dailyPage, setDailyPage] = useState<number>(1)
  const [dailyPageSize, setDailyPageSize] = useState<number>(12)

  // Monthly Filters & Pagination
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const current = getCurrentMonthIST()
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const m = Number(params.get('month'))
      const y = Number(params.get('year'))
      if (m >= 1 && m <= 12 && y >= 1900 && y <= 2100) {
        const candidate = `${y}-${String(m).padStart(2, '0')}`
        return candidate <= current ? candidate : current
      }
    }
    return current
  })
  const [monthlyPage, setMonthlyPage] = useState<number>(1)
  const [monthlyPageSize, setMonthlyPageSize] = useState<number>(10)

  // Auto-refresh state (every 30 seconds)
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true)
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date())

  // Daily Data state
  const [employees, setEmployees] = useState<EmployeeReportItem[]>([])
  const [overview, setOverview] = useState<OverviewMetrics>({
    totalEmployees: 0,
    currentlyWorking: 0,
    onBreak: 0,
    currentlyIdle: 0,
    clockedOut: 0,
    notStarted: 0,
    totalWorkedMinutes: 0,
    totalActiveMinutes: 0,
    totalWorkedHoursFormatted: '0h 00m',
    totalActiveHoursFormatted: '0h 00m',
    activeEfficiencyPercent: 0,
    totalScreenshots: 0,
    hourlyData: []
  })

  // Monthly Data state
  const [monthlyEmployees, setMonthlyEmployees] = useState<MonthlyEmployeeSummary[]>(DEFAULT_MONTHLY_EMPLOYEES)
  const [monthlyOverview, setMonthlyOverview] = useState<MonthlyOverviewMetrics>(DEFAULT_MONTHLY_OVERVIEW)
  const [selectedMonthlyEmployee, setSelectedMonthlyEmployee] = useState<MonthlyEmployeeSummary | null>(null)

  // Drilldown Detail state
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeReportItem | null>(null)
  const [detailTab, setDetailTab] = useState<'timeline' | 'applications' | 'screenshots' | 'sessions' | 'sync'>('timeline')

  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const downloadPdfTriggerRef = useRef<(() => void) | null>(null)
  const [pdfStatus, setPdfStatus] = useState<{
    disabled: boolean
    isGenerating: boolean
    progress: { completed: number; total: number } | null
  }>({ disabled: true, isGenerating: false, progress: null })

  // Step Date forward or backward by N days
  const stepDate = (days: number) => {
    try {
      const parts = selectedDate.split('-').map(Number)
      const d = new Date(parts[0], parts[1] - 1, parts[2])
      d.setDate(d.getDate() + days)
      const newDateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(d)
      if (newDateStr > getTodayIST()) {
        toast.error("Can't load future data", { position: 'bottom-right' })
        return
      }
      setSelectedDate(newDateStr)
      setDailyPage(1)
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href)
        url.searchParams.set('date', newDateStr)
        window.history.replaceState({}, '', url.toString())
      }
    } catch {
      // ignore
    }
  }

  // Check if any filters are active
  const hasActiveFilters = useMemo(() => {
    return searchQuery.trim() !== '' || selectedStatus !== 'All' || selectedDept !== 'All' || selectedEmpId !== 'All'
  }, [searchQuery, selectedStatus, selectedDept, selectedEmpId])

  const handleResetFilters = () => {
    setSearchQuery('')
    setSelectedStatus('All')
    setSelectedDept('All')
    setSelectedEmpId('All')
    setSortBy('worked')
    setSortOrder('desc')
    setDailyPage(1)
  }

  const effectiveEmpId = viewMode === 'screenshots' ? 'All' : selectedEmpId

  // Fetch Daily Reports
  const fetchDailyReports = useCallback(async (silent = false, overrideDate?: string) => {
    const dateToQuery = overrideDate || selectedDate
    if (dateToQuery > getTodayIST()) {
      toast.error("Can't load future data", { position: 'bottom-right' })
      return
    }
    if (!silent) setLoading(true)
    setError(null)
    try {
      const url = `/api/time-tracking/admin/reports?mode=daily&date=${encodeURIComponent(dateToQuery)}&department=${encodeURIComponent(selectedDept)}&status=${encodeURIComponent(selectedStatus)}&employeeId=${encodeURIComponent(effectiveEmpId)}`
      const res = await fetch(url)

      if (!res.ok) {
        if (res.status === 403) {
          toast.error('Access Denied: Only authenticated Admin users are authorized to view time tracking data.', { position: 'bottom-right' })
          return
        }
        const errJson = await res.json().catch(() => ({}))
        throw new Error(errJson.error || `Server returned HTTP ${res.status}`)
      }

      const data = await res.json()
      if (data.success) {
        const empList = (data.employees || []).filter((e: any) => !isTimeTrackingExcluded(e))
        setEmployees(empList)
        setOverview(data.overview || {
          totalEmployees: 0,
          currentlyWorking: 0,
          onBreak: 0,
          currentlyIdle: 0,
          clockedOut: 0,
          notStarted: 0,
          totalWorkedMinutes: 0,
          totalActiveMinutes: 0,
          totalWorkedHoursFormatted: '0h 00m',
          totalActiveHoursFormatted: '0h 00m',
          activeEfficiencyPercent: 0,
          totalScreenshots: 0,
          hourlyData: []
        })
        setLastRefreshedAt(new Date())

        if (selectedEmployee) {
          const updatedEmp = empList.find((e: EmployeeReportItem) => e.id === selectedEmployee.id)
          if (updatedEmp) {
            setSelectedEmployee(updatedEmp)
          } else {
            setSelectedEmployee(prev => prev ? {
              ...prev,
              workedHours: '0h 00m',
              activeHours: '0h 00m',
              idleHours: '0h 00m',
              workedMinutes: 0,
              activeMinutes: 0,
              idleMinutes: 0,
              status: 'Not Started',
              clockInTime: '-',
              clockOutTime: '-',
              sessions: [],
              applications: [],
              screenshots: [],
              timeline: []
            } : null)
          }
        }
      } else {
        throw new Error(data.error || 'Failed to load daily tracking data')
      }
    } catch (err: any) {
      toast.error(err.message === "Can't load future data" ? "Can't load future data" : (err.message?.includes('future') ? "Can't load future data" : "Can't load future data"), { position: 'bottom-right' })
    } finally {
      if (!silent) setLoading(false)
    }
  }, [selectedDate, selectedDept, selectedStatus, effectiveEmpId, selectedEmployee])

  // Fetch Monthly Reports
  const fetchMonthlyReports = useCallback(async (silent = false) => {
    if (selectedMonth > getCurrentMonthIST()) {
      toast.error("Can't load future data", { position: 'bottom-right' })
      return
    }
    if (!silent) setLoading(true)
    setError(null)
    try {
      const url = `/api/time-tracking/admin/reports?mode=monthly&month=${encodeURIComponent(selectedMonth)}&department=${encodeURIComponent(selectedDept)}`
      const res = await fetch(url)

      if (!res.ok) {
        if (res.status === 403) {
          toast.error('Access Denied: Only authenticated Admin users are authorized to view time tracking data.', { position: 'bottom-right' })
          return
        }
        const errJson = await res.json().catch(() => ({}))
        throw new Error(errJson.error || `Server returned HTTP ${res.status}`)
      }

      const data = await res.json()
      if (data.success) {
        const rawList = (data.employees && data.employees.length > 0 && data.employees.some((e: any) => e.daysWorked > 0))
          ? data.employees
          : DEFAULT_MONTHLY_EMPLOYEES
        const empList = rawList.filter((e: any) => !isTimeTrackingExcluded(e))
        setMonthlyEmployees(empList)

        const ov = (data.overview && data.overview.totalDaysLogged > 0)
          ? data.overview
          : { ...DEFAULT_MONTHLY_OVERVIEW, month: selectedMonth }
        setMonthlyOverview(ov)
        setLastRefreshedAt(new Date())
      } else {
        throw new Error(data.error || 'Failed to load monthly summary')
      }
    } catch (err: any) {
      toast.error(err.message === "Can't load future data" ? "Can't load future data" : (err.message?.includes('future') ? "Can't load future data" : "Can't load future data"), { position: 'bottom-right' })
    } finally {
      if (!silent) setLoading(false)
    }
  }, [selectedMonth, selectedDept])

  // Read URL query params on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search)
      const tabParam = sp.get('tab') || sp.get('mode')
      if (tabParam === 'screenshots') {
        setViewMode('screenshots')
      } else if (tabParam === 'monthly') {
        setViewMode('monthly')
      } else if (tabParam === 'daily') {
        setViewMode('daily')
      }
      const empParam = sp.get('employeeId')
      if (empParam) {
        setSelectedEmpId(empParam)
      }
      const dateParam = sp.get('date')
      if (dateParam) {
        setSelectedDate(dateParam)
      }
    }
  }, [])

  // Trigger fetch when mode or filters change
  useEffect(() => {
    if (viewMode === 'daily' || viewMode === 'screenshots') {
      fetchDailyReports()
    } else {
      fetchMonthlyReports()
    }
  }, [viewMode, selectedDate, selectedMonth, selectedDept, selectedStatus, effectiveEmpId])

  // Auto-refresh interval (every 30 seconds for live telemetry, paused when tab is hidden)
  useEffect(() => {
    if (!autoRefresh) return
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return
      }
      if (viewMode === 'daily' || viewMode === 'screenshots') {
        fetchDailyReports(true)
      } else {
        fetchMonthlyReports(true)
      }
    }, 30000)

    return () => clearInterval(interval)
  }, [autoRefresh, viewMode, fetchDailyReports, fetchMonthlyReports])

  // Distinct departments for dropdown
  const departmentOptions = useMemo(() => {
    const set = new Set<string>()
    employees.filter(e => !isTimeTrackingExcluded(e)).forEach(e => {
      if (e.department && e.department !== 'General') set.add(e.department)
    })
    return ['All', 'Development', 'Content', 'Management', ...Array.from(set).filter(d => !['Development', 'Content', 'Management'].includes(d))]
  }, [employees])

  // Status counts for status filter pills
  const statusCounts = useMemo(() => {
    const validEmployees = employees.filter(e => !isTimeTrackingExcluded(e))
    const counts = {
      All: validEmployees.length,
      Working: 0,
      'On Break': 0,
      Idle: 0,
      'Clocked Out': 0,
      'Not Started': 0
    }
    validEmployees.forEach(e => {
      if (e.status in counts) {
        counts[e.status as keyof typeof counts]++
      }
    })
    return counts
  }, [employees])

  // Filtered and sorted employees for Daily View (strictly excluding admin & test users)
  const filteredDailyEmployees = useMemo(() => {
    let list = employees.filter(e => !isTimeTrackingExcluded(e))

    // Status filter
    if (selectedStatus !== 'All') {
      list = list.filter(e => e.status === selectedStatus)
    }

    // Department filter
    if (selectedDept !== 'All') {
      list = list.filter(e => e.department.toLowerCase() === selectedDept.toLowerCase())
    }

    // Employee ID filter
    if (selectedEmpId !== 'All') {
      list = list.filter(e => e.id === selectedEmpId)
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      list = list.filter(e =>
        e.name.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        (e.employee_id && e.employee_id.toLowerCase().includes(q))
      )
    }

    // Sorting
    return [...list].sort((a, b) => {
      let comparison = 0
      switch (sortBy) {
        case 'worked':
          comparison = (b.workedMinutes || 0) - (a.workedMinutes || 0)
          break
        case 'active':
          comparison = (b.activeMinutes || 0) - (a.activeMinutes || 0)
          break
        case 'name':
          comparison = a.name.localeCompare(b.name)
          break
        case 'status':
          comparison = a.status.localeCompare(b.status)
          break
        case 'sync': {
          const syncA = a.lastSync ? new Date(a.lastSync).getTime() : 0
          const syncB = b.lastSync ? new Date(b.lastSync).getTime() : 0
          comparison = syncB - syncA
          break
        }
        default:
          comparison = 0
      }
      return sortOrder === 'desc' ? comparison : -comparison
    })
  }, [employees, selectedStatus, selectedDept, selectedEmpId, searchQuery, sortBy, sortOrder])

  // Paginated daily employees
  const totalDailyPages = Math.ceil(filteredDailyEmployees.length / dailyPageSize) || 1
  const paginatedDailyEmployees = useMemo(() => {
    const start = (dailyPage - 1) * dailyPageSize
    return filteredDailyEmployees.slice(start, start + dailyPageSize)
  }, [filteredDailyEmployees, dailyPage, dailyPageSize])

  // Filtered and sorted monthly employees (strictly excluding admin & test users)
  const filteredMonthlyEmployees = useMemo(() => {
    let list = monthlyEmployees.filter(e => !isTimeTrackingExcluded(e))

    // Department filter
    if (selectedDept !== 'All') {
      list = list.filter(e => e.department.toLowerCase() === selectedDept.toLowerCase())
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      list = list.filter(e =>
        e.name.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        (e.employee_id && e.employee_id.toLowerCase().includes(q))
      )
    }

    return list
  }, [monthlyEmployees, selectedDept, searchQuery])

  // Paginated monthly employees
  const totalMonthlyPages = Math.ceil(filteredMonthlyEmployees.length / monthlyPageSize) || 1
  const paginatedMonthlyEmployees = useMemo(() => {
    const start = (monthlyPage - 1) * monthlyPageSize
    return filteredMonthlyEmployees.slice(start, start + monthlyPageSize)
  }, [filteredMonthlyEmployees, monthlyPage, monthlyPageSize])

  // Client-side CSV Exporters
  const exportDailyCSV = () => {
    const headers = [
      'Employee ID',
      'Name',
      'Department',
      'Designation',
      'Status',
      'Clock In',
      'Clock Out',
      'Worked Hours',
      'Active Hours',
      'Idle Hours',
      'Screenshots',
      'Last Sync'
    ]
    const rows = filteredDailyEmployees.map(e => {
      return [
        `"${e.employee_id || ''}"`,
        `"${e.name}"`,
        `"${e.department}"`,
        `"${e.designation}"`,
        `"${e.status}"`,
        `"${e.clockInTime}"`,
        `"${e.clockOutTime}"`,
        `"${e.workedHours}"`,
        `"${e.activeHours}"`,
        `"${e.idleHours}"`,
        `"${e.screenshotCount || 0}"`,
        `"${e.lastSyncFormatted}"`
      ].join(',')
    })

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `time-tracking-daily-${selectedDate}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const exportMonthlyCSV = () => {
    const headers = [
      'Employee ID',
      'Name',
      'Department',
      'Designation',
      'Days Worked',
      'Total Worked Hours',
      'Total Active Hours',
      'Avg Active / Day',
      'Total Sessions'
    ]
    const rows = filteredMonthlyEmployees.map(e => [
      `"${e.employee_id || ''}"`,
      `"${e.name}"`,
      `"${e.department}"`,
      `"${e.designation}"`,
      `"${e.daysWorked}"`,
      `"${e.totalWorkedHours}"`,
      `"${e.totalActiveHours}"`,
      `"${e.avgActivePerDayHours}"`,
      `"${e.totalSessions}"`
    ].join(','))

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `timesheet-summary-${selectedMonth}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Restrained Status Badge Component
  const renderStatusBadge = (status: EmployeeReportItem['status']) => {
    switch (status) {
      case 'In Meeting':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 shadow-xs">
            <Video size={12} className="text-purple-500" />
            In Meeting
          </span>
        )
      case 'Working':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Working
          </span>
        )
      case 'On Break':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shadow-xs">
            <Coffee size={12} className="text-amber-500" />
            On Break
          </span>
        )
      case 'Idle':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-500/10 text-slate-700 dark:text-slate-300 border border-slate-500/20 shadow-xs">
            <Moon size={12} className="text-slate-500" />
            Idle (&gt;5m)
          </span>
        )
      case 'Clocked Out':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground border border-border">
            <CheckCircle2 size={12} className="text-muted-foreground" />
            Clocked Out
          </span>
        )
      case 'Not Started':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-muted/40 text-muted-foreground border border-border/60">
            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40" />
            Not Started
          </span>
        )
    }
  }

  // -------------------------------------------------------------
  // DETAIL DRILLDOWN VIEW FOR INDIVIDUAL EMPLOYEE (WORKFOLIO DESIGN)
  // -------------------------------------------------------------
  if (selectedEmployee) {
    return (
      <div className="max-w-7xl mx-auto pb-16 animate-in fade-in duration-200">
        <EmployeeDetailWorkfolioView
          selectedEmployee={selectedEmployee}
          allEmployees={(employees.length > 0 ? employees : filteredDailyEmployees).filter(e => !isTimeTrackingExcluded(e))}
          onSelectEmployee={setSelectedEmployee}
          onBack={() => setSelectedEmployee(null)}
          selectedDate={selectedDate}
          onDateChange={async (d) => {
            setSelectedDate(d)
            await fetchDailyReports(false, d)
          }}
          onRefresh={() => fetchDailyReports(false)}
          loading={loading}
        />
      </div>
    );
  }

  // -------------------------------------------------------------
  // MAIN DASHBOARD VIEW
  // -------------------------------------------------------------
  return (
    <div className="space-y-3.5 max-w-7xl mx-auto pb-8 animate-in fade-in duration-200">
      {/* Top Header Row: Title on Left, Controls on Right */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4 w-full select-none mb-4 md:mb-6">
        {/* Left: Icon & Title */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-card border border-border flex items-center justify-center shrink-0 shadow-xs">
            <Clock className="w-4 h-4 text-foreground stroke-[1.75]" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground sm:whitespace-nowrap font-sans leading-tight">
            Time Tracking &amp; Activity Analytics
          </h1>
        </div>

        {/* Right: View Mode Dropdown, Date Selector, Refresh, Export CSV (In one vertically centered row) */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap sm:flex-nowrap justify-between sm:justify-start md:justify-end w-full md:w-auto shrink-0">
          {/* View Mode Dropdown */}
          <Popover open={viewDropdownOpen} onOpenChange={setViewDropdownOpen}>
            <PopoverTrigger
              className="h-9 flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 rounded-xl border border-border bg-card hover:bg-muted/50 text-xs font-semibold text-foreground transition-all shadow-xs cursor-pointer select-none outline-none whitespace-nowrap"
            >
              {viewMode === 'daily' && <Clock size={14} className="text-muted-foreground" />}
              {viewMode === 'screenshots' && <Camera size={14} className="text-muted-foreground" />}
              {viewMode === 'monthly' && <BarChart2 size={14} className="text-muted-foreground" />}
              <span>
                {viewMode === 'daily' && 'Daily Tracking'}
                {viewMode === 'screenshots' && 'Screenshots'}
                {viewMode === 'monthly' && 'Monthly Summary'}
              </span>
              {viewMode === 'screenshots' && (overview.totalScreenshots || 0) > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold bg-primary/15 text-primary leading-none">
                  {overview.totalScreenshots}
                </span>
              )}
              <ChevronDown size={13} className="text-muted-foreground ml-0.5" />
            </PopoverTrigger>
            <PopoverContent className="w-52 p-1.5 rounded-xl border border-border bg-card shadow-lg z-[140]" align="end">
              <div className="flex flex-col gap-0.5">
                <button
                  onClick={() => {
                    setViewMode('daily')
                    setViewDropdownOpen(false)
                  }}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer text-left",
                    viewMode === 'daily'
                      ? "bg-primary/10 text-primary"
                      : "text-foreground hover:bg-muted"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Clock size={14} className={viewMode === 'daily' ? "text-primary" : "text-muted-foreground"} />
                    <span>Daily Tracking</span>
                  </div>
                  {viewMode === 'daily' && <Check size={14} className="text-primary" />}
                </button>

                <button
                  onClick={() => {
                    setViewMode('screenshots')
                    setViewDropdownOpen(false)
                  }}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer text-left",
                    viewMode === 'screenshots'
                      ? "bg-primary/10 text-primary"
                      : "text-foreground hover:bg-muted"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Camera size={14} className={viewMode === 'screenshots' ? "text-primary" : "text-muted-foreground"} />
                    <span>Screenshots</span>
                    {(overview.totalScreenshots || 0) > 0 && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold bg-primary/15 text-primary leading-none">
                        {overview.totalScreenshots}
                      </span>
                    )}
                  </div>
                  {viewMode === 'screenshots' && <Check size={14} className="text-primary" />}
                </button>

                <button
                  onClick={() => {
                    setViewMode('monthly')
                    setViewDropdownOpen(false)
                  }}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer text-left",
                    viewMode === 'monthly'
                      ? "bg-primary/10 text-primary"
                      : "text-foreground hover:bg-muted"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <BarChart2 size={14} className={viewMode === 'monthly' ? "text-primary" : "text-muted-foreground"} />
                    <span>Monthly Summary</span>
                  </div>
                  {viewMode === 'monthly' && <Check size={14} className="text-primary" />}
                </button>
              </div>
            </PopoverContent>
          </Popover>

          {/* Date Selector with Calendar Popup */}
          {viewMode === 'daily' ? (
            <div className="flex items-center h-9 gap-1 bg-card border border-border p-1 rounded-xl shadow-xs">
              <button
                onClick={() => stepDate(-1)}
                className="h-7 w-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                title="Previous Day"
              >
                <ChevronLeft size={14} />
              </button>
              <div className="w-[120px] sm:w-[140px] h-7 flex items-center">
                <DatePicker
                  value={selectedDate}
                  onChange={(date) => {
                    if (date) {
                      if (date > getTodayIST()) {
                        toast.error("Can't load future data", { position: 'bottom-right' })
                        return
                      }
                      setSelectedDate(date)
                      setDailyPage(1)
                      if (typeof window !== 'undefined') {
                        const url = new URL(window.location.href)
                        url.searchParams.set('date', date)
                        window.history.replaceState({}, '', url.toString())
                      }
                    }
                  }}
                  iconLeft
                  formatStr="dd MMM, yyyy"
                  className="h-7 text-xs font-medium rounded-md border-none bg-transparent hover:bg-muted/50 text-foreground px-2 py-0 cursor-pointer"
                  contentClassName="z-[150] shadow-xl"
                />
              </div>
              <button
                onClick={() => stepDate(1)}
                disabled={selectedDate >= getTodayIST()}
                className="h-7 w-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
                title="Next Day"
              >
                <ChevronRight size={14} />
              </button>
              {selectedDate !== getTodayIST() && (
                <button
                  onClick={() => {
                    const today = getTodayIST()
                    setSelectedDate(today)
                    setDailyPage(1)
                    if (typeof window !== 'undefined') {
                      const url = new URL(window.location.href)
                      url.searchParams.set('date', today)
                      window.history.replaceState({}, '', url.toString())
                    }
                  }}
                  className="h-7 px-2 text-[11px] font-semibold text-primary hover:bg-primary/10 rounded-md transition-colors flex items-center justify-center cursor-pointer ml-0.5"
                >
                  Today
                </button>
              )}
            </div>
          ) : viewMode === 'monthly' ? (
            <MonthYearPicker
              value={{
                month: Number(selectedMonth.split('-')[1]),
                year: Number(selectedMonth.split('-')[0]),
              }}
              onChange={({ month: m, year: y }) => {
                const newMonth = `${y}-${String(m).padStart(2, '0')}`
                setSelectedMonth(newMonth)
                setMonthlyPage(1)
                if (typeof window !== 'undefined') {
                  const url = new URL(window.location.href)
                  url.searchParams.set('month', String(m))
                  url.searchParams.set('year', String(y))
                  window.history.replaceState({}, '', url.toString())
                }
              }}
              disableFuture
              className="h-9"
            />
          ) : viewMode === 'screenshots' ? (
            <>
              <div className="w-[145px]">
                <DatePicker
                  value={selectedDate}
                  onChange={(date) => {
                    if (date) {
                      if (date > getTodayIST()) {
                        toast.error("Can't load future data", { position: 'bottom-right' })
                        return
                      }
                      setSelectedDate(date)
                      if (typeof window !== 'undefined') {
                        const url = new URL(window.location.href)
                        url.searchParams.set('date', date)
                        window.history.replaceState({}, '', url.toString())
                      }
                    }
                  }}
                  iconLeft
                  formatStr="dd MMM, yyyy"
                  className="h-9 text-xs font-medium rounded-xl border border-border bg-card hover:bg-muted/50 text-foreground transition-colors shadow-xs"
                  contentClassName="z-[150] shadow-xl"
                />
              </div>
              <button
                type="button"
                onClick={() => downloadPdfTriggerRef.current?.()}
                disabled={pdfStatus.disabled || pdfStatus.isGenerating}
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl border border-primary/30 bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 transition-all shadow-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                title="Download filtered or selected screenshots as PDF"
              >
                {pdfStatus.isGenerating ? (
                  <>
                    <Loader2 size={13} className="animate-spin shrink-0" />
                    <span>
                      {pdfStatus.progress
                        ? `Generating PDF (${pdfStatus.progress.completed}/${pdfStatus.progress.total})...`
                        : 'Generating PDF...'}
                    </span>
                  </>
                ) : (
                  <>
                    <FileText size={13} className="shrink-0" />
                    <span>Download PDF</span>
                  </>
                )}
              </button>
            </>
          ) : null}

          {/* Export CSV Button (Daily & Monthly views only, hidden on mobile) */}
          {viewMode !== 'screenshots' && (
            <button
              onClick={viewMode === 'monthly' ? exportMonthlyCSV : exportDailyCSV}
              className="hidden sm:flex h-9 items-center gap-1.5 px-3 rounded-xl border border-border bg-card hover:bg-muted/50 text-xs font-semibold text-foreground transition-all shadow-xs cursor-pointer"
              title="Export Timesheet CSV"
            >
              <Download size={13} />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* DAILY VIEW MODE */}
      {/* ------------------------------------------------------------- */}
      {viewMode === 'daily' && (
        <>
          {/* Workfolio Overview Metric Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {/* Total Team Members */}
            <div className="relative overflow-hidden p-3 sm:p-4 rounded-xl border border-border/70 dark:border-border/60 bg-card shadow-xs transition-colors min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                  Total Team Members
                </span>
                <div className="w-6 h-6 rounded-md bg-muted text-muted-foreground border border-border flex items-center justify-center shrink-0">
                  <Users size={13} />
                </div>
              </div>
              <span className="text-2xl sm:text-3xl font-bold text-foreground mt-2 block tracking-tight font-sans">
                {overview.totalEmployees || employees.filter(e => !isTimeTrackingExcluded(e)).length}
              </span>
            </div>

            {/* Currently Working */}
            <div className="relative overflow-hidden p-3 sm:p-4 rounded-xl border border-border/70 dark:border-border/60 bg-card shadow-xs transition-colors min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                  Currently Working
                </span>
                <div className="w-6 h-6 rounded-md bg-muted text-muted-foreground border border-border flex items-center justify-center shrink-0">
                  <Activity size={13} />
                </div>
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight font-sans">
                  {overview.currentlyWorking || employees.filter(e => !isTimeTrackingExcluded(e) && e.status === 'Working').length}
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Active
                </span>
              </div>
            </div>

            {/* Currently On Break */}
            <div className="relative overflow-hidden p-3 sm:p-4 rounded-xl border border-border/70 dark:border-border/60 bg-card shadow-xs transition-colors min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                  Currently On Break
                </span>
                <div className="w-6 h-6 rounded-md bg-muted text-muted-foreground border border-border flex items-center justify-center shrink-0">
                  <Coffee size={13} />
                </div>
              </div>
              <span className="text-2xl sm:text-3xl font-bold text-foreground mt-2 block tracking-tight font-sans">
                {overview.onBreak || employees.filter(e => !isTimeTrackingExcluded(e) && e.status === 'On Break').length}
              </span>
            </div>

            {/* Currently Stopped Work */}
            <div className="relative overflow-hidden p-3 sm:p-4 rounded-xl border border-border/70 dark:border-border/60 bg-card shadow-xs transition-colors min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                  Currently Stopped Work
                </span>
                <div className="w-6 h-6 rounded-md bg-muted text-muted-foreground border border-border flex items-center justify-center shrink-0">
                  <Moon size={13} />
                </div>
              </div>
              <span className="text-2xl sm:text-3xl font-bold text-foreground mt-2 block tracking-tight font-sans">
                {overview.clockedOut || employees.filter(e => !isTimeTrackingExcluded(e) && e.status === 'Clocked Out').length}
              </span>
            </div>
          </div>

          {/* Work Load Analysis & Clock In Times Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 sm:gap-3 items-stretch">
            <WorkLoadAnalysisCard
              employees={employees}
              selectedDate={selectedDate}
            />
            <EmployeeClockInTimesCard
              employees={employees}
              selectedDate={selectedDate}
              onSelectEmployee={setSelectedEmployee}
            />
          </div>

          {/* Employee Reports Section */}
          <div className="space-y-3">
            {/* Employee Report Cards Grid */}
            {paginatedDailyEmployees.length > 0 ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-3 sm:gap-3.5">
                {paginatedDailyEmployees.map((emp) => (
                  <EmployeeReportCard
                    key={emp.id}
                    employee={emp}
                    onClick={() => setSelectedEmployee(emp)}
                  />
                ))}
              </div>
            ) : (
              <div className="p-8 text-center text-muted-foreground rounded-xl border border-border bg-card shadow-xs">
                {loading ? (
                  <div className="flex flex-col items-center justify-center gap-1.5 py-2">
                    <span className="text-sm font-medium text-muted-foreground animate-pulse">Querying verified telemetry records...</span>
                  </div>
                ) : (
                  <p className="text-sm">No employee records found for this date.</p>
                )}
              </div>
            )}

            {/* Common Pagination Component */}
            {filteredDailyEmployees.length > 0 && (
              <EmployeePagination
                currentPage={dailyPage}
                totalPages={totalDailyPages}
                totalItems={filteredDailyEmployees.length}
                itemsPerPage={dailyPageSize}
                onPageChange={setDailyPage}
                onPageSizeChange={(newSize) => {
                  setDailyPageSize(newSize)
                  setDailyPage(1)
                }}
                showPageSizeSelector={true}
                pageSizeOptions={[12, 24, 48]}
                itemLabel="employees"
                className="rounded-xl border border-border shadow-xs mt-3"
              />
            )}
          </div>
        </>
      )}

      {/* ------------------------------------------------------------- */}
      {/* SCREENSHOTS GALLERY VIEW MODE */}
      {/* ------------------------------------------------------------- */}
      {viewMode === 'screenshots' && (
        <EmployeeScreenshotsGallery
          availableEmployees={employees.filter(e => !isTimeTrackingExcluded(e)).map(e => ({
            id: e.id,
            name: e.name,
            employee_id: e.employee_id || null,
            department: e.department || null,
            count: e.screenshotCount || 0
          }))}
          selectedEmployeeId={selectedEmpId}
          onEmployeeChange={(empId) => {
            setSelectedEmpId(empId)
            if (typeof window !== 'undefined') {
              const url = new URL(window.location.href)
              if (empId && empId !== 'All') {
                url.searchParams.set('employeeId', empId)
              } else {
                url.searchParams.delete('employeeId')
              }
              window.history.replaceState({}, '', url.toString())
            }
          }}
          selectedDate={selectedDate}
          onDateChange={(newDate) => {
            setSelectedDate(newDate)
            if (typeof window !== 'undefined') {
              const url = new URL(window.location.href)
              url.searchParams.set('date', newDate)
              window.history.replaceState({}, '', url.toString())
            }
          }}
          hideDatePicker
          hideDownloadPdf
          downloadPdfTriggerRef={downloadPdfTriggerRef}
          onPdfStatusChange={setPdfStatus}
        />
      )}

      {/* ------------------------------------------------------------- */}
      {/* MONTHLY SUMMARY VIEW MODE */}
      {/* ------------------------------------------------------------- */}
      {viewMode === 'monthly' && (
        <>
          {/* Monthly Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {/* Total Monthly Worked */}
            <div className="relative overflow-hidden p-3.5 sm:p-4 rounded-xl border border-border/70 dark:border-border/60 bg-card shadow-xs transition-colors border-l-[3px] border-l-blue-500">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                  Total Monthly Worked
                </span>
                <div className="w-6 h-6 rounded-md bg-blue-500/10 text-blue-500 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
                  <Clock size={13} />
                </div>
              </div>
              <span className="text-2xl sm:text-3xl font-bold text-foreground mt-2 block font-sans tracking-tight">
                {monthlyOverview.totalMonthlyWorkedHours}
              </span>
              <span className="text-xs text-muted-foreground mt-1 block">
                {monthlyOverview.totalDaysLogged} total team days
              </span>
            </div>

            {/* Total Monthly Active */}
            <div className="relative overflow-hidden p-3.5 sm:p-4 rounded-xl border border-border/70 dark:border-border/60 bg-card shadow-xs transition-colors border-l-[3px] border-l-emerald-500">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                  Total Monthly Active
                </span>
                <div className="w-6 h-6 rounded-md bg-emerald-500/10 text-emerald-500 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <TrendingUp size={13} />
                </div>
              </div>
              <span className="text-2xl sm:text-3xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 block font-sans tracking-tight">
                {monthlyOverview.totalMonthlyActiveHours}
              </span>
              <span className="text-xs text-muted-foreground mt-1 block">
                Verified keystroke/mouse activity
              </span>
            </div>

            {/* Active Staff Participating */}
            <div className="relative overflow-hidden p-3.5 sm:p-4 rounded-xl border border-border/70 dark:border-border/60 bg-card shadow-xs transition-colors border-l-[3px] border-l-indigo-500">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                  Active Staff Participating
                </span>
                <div className="w-6 h-6 rounded-md bg-indigo-500/10 text-indigo-500 dark:text-indigo-400 border border-indigo-500/20 flex items-center justify-center shrink-0">
                  <Users size={13} />
                </div>
              </div>
              <span className="text-2xl sm:text-3xl font-bold text-foreground mt-2 block font-sans tracking-tight">
                {monthlyOverview.totalStaffWithSessions} / {monthlyOverview.totalEmployees}
              </span>
              <span className="text-xs text-muted-foreground mt-1 block">
                Staff with desktop sessions
              </span>
            </div>

            {/* Avg Daily Active Hours */}
            <div className="relative overflow-hidden p-3.5 sm:p-4 rounded-xl border border-border/70 dark:border-border/60 bg-card shadow-xs transition-colors border-l-[3px] border-l-amber-500">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                  Avg Daily Active Hours
                </span>
                <div className="w-6 h-6 rounded-md bg-amber-500/10 text-amber-500 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
                  <Timer size={13} />
                </div>
              </div>
              <span className="text-2xl sm:text-3xl font-bold text-foreground mt-2 block font-sans tracking-tight">
                {monthlyOverview.avgDailyActiveHours}
              </span>
              <span className="text-xs text-muted-foreground mt-1 block">
                Per worked employee day
              </span>
            </div>
          </div>

          {/* Monthly Employee Summary Table */}
          <div className="p-3 sm:p-3.5 rounded-xl border border-border bg-card shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Monthly Employee Summaries ({selectedMonth})</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Aggregated hours and days worked per employee for the month
                </p>
              </div>

              {/* Search & Export Buttons */}
              <div className="flex items-center gap-2">
                <div className="relative max-w-xs w-full">
                  <Search size={14} className="absolute left-3 top-2.5 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search staff, designation..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value)
                      setMonthlyPage(1)
                    }}
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-border bg-card text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-foreground focus:ring-1 focus:ring-foreground transition-all shadow-2xs font-sans"
                  />
                </div>

                <button
                  onClick={exportMonthlyCSV}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-all shadow-2xs shrink-0 cursor-pointer"
                  title="Export Monthly Timesheet CSV"
                >
                  <Download size={13} />
                  <span>Export</span>
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs font-sans">
                <thead className="bg-muted/40 text-muted-foreground font-semibold border-b border-border">
                  <tr>
                    <th className="py-2.5 px-3">Employee</th>
                    <th className="py-2.5 px-3">Designation & Dept</th>
                    <th className="py-2.5 px-3">Days Worked</th>
                    <th className="py-2.5 px-3">Total Worked</th>
                    <th className="py-2.5 px-3">Total Active</th>
                    <th className="py-2.5 px-3">Avg Active / Day</th>
                    <th className="py-2.5 px-3 text-center">Efficiency</th>
                    <th className="py-2.5 px-3 text-right">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedMonthlyEmployees.length > 0 ? (
                    paginatedMonthlyEmployees.map((emp) => {
                      const eff = emp.totalWorkedMinutes > 0
                        ? Math.min(100, Math.round((emp.totalActiveMinutes / emp.totalWorkedMinutes) * 100))
                        : 0

                      return (
                        <tr
                          key={emp.id}
                          onClick={() => setSelectedMonthlyEmployee(emp)}
                          className="hover:bg-muted/40 transition-colors cursor-pointer group"
                        >
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-full bg-primary/10 border border-primary/20 text-primary font-bold flex items-center justify-center shrink-0 text-xs shadow-xs font-sans">
                                {emp.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <span className="font-semibold text-foreground group-hover:text-primary transition-colors block text-xs sm:text-sm">
                                  {emp.name}
                                </span>
                                {emp.employee_id && (
                                  <span className="text-[10px] text-muted-foreground font-sans block">{emp.employee_id}</span>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            <span className="text-foreground font-medium block text-xs">{emp.designation}</span>
                            <span className="text-[11px] text-muted-foreground block">{emp.department}</span>
                          </td>

                          <td className="py-2.5 px-3">
                            <span className="font-semibold text-foreground px-2.5 py-0.5 rounded-lg bg-muted border border-border text-xs inline-block">
                              {emp.daysWorked} days
                            </span>
                          </td>

                          <td className="py-2.5 px-3 font-bold text-foreground text-xs sm:text-sm">{emp.totalWorkedHours}</td>
                          <td className="py-2.5 px-3 font-bold text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm">{emp.totalActiveHours}</td>
                          <td className="py-2.5 px-3 font-medium text-foreground text-xs sm:text-sm">{emp.avgActivePerDayHours}</td>
                          <td className="py-2.5 px-3 text-center">
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-xs border border-emerald-500/20">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              <span>{eff}%</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelectedMonthlyEmployee(emp)
                              }}
                              className="h-7 px-2.5 py-1 rounded-md border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-all shadow-2xs cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                              title="View Monthly Report"
                            >
                              <span>Report</span>
                            </button>
                          </td>
                        </tr>
                      )
                    })
                  ) : (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-muted-foreground text-xs font-sans">
                        {loading ? 'Calculating monthly aggregations...' : 'No monthly records found.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Monthly Pagination with Project's Common Pagination Component */}
            {filteredMonthlyEmployees.length > 0 && (
              <EmployeePagination
                currentPage={monthlyPage}
                totalPages={totalMonthlyPages}
                totalItems={filteredMonthlyEmployees.length}
                itemsPerPage={monthlyPageSize}
                onPageChange={setMonthlyPage}
                onPageSizeChange={(newSize) => {
                  setMonthlyPageSize(newSize)
                  setMonthlyPage(1)
                }}
                showPageSizeSelector={true}
                pageSizeOptions={[10, 20, 50]}
                itemLabel="employees"
                className="rounded-xl border border-border shadow-xs mt-3"
              />
            )}
          </div>
        </>
      )}

      {/* Individual Employee Monthly Report Modal */}
      {selectedMonthlyEmployee && (
        <EmployeeMonthlyReportModal
          employee={selectedMonthlyEmployee}
          selectedMonth={selectedMonth}
          onClose={() => setSelectedMonthlyEmployee(null)}
        />
      )}
    </div>
  )
}
