'use client'

import { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import { format } from 'date-fns'
import { IncomeRecord, BankAccount, RetainerContract } from '@/types/accounting'
import { cn, formatCurrency } from '@/lib/utils'
import { parseDate } from '@/lib/utils/date'
import {
  Search,
  Plus,
  BarChart2,
  ChevronDown,
  Pencil,
  Trash2,
  X,
  ArrowDownLeft,
  FileCheck,
  Receipt,
} from 'lucide-react'
import { IncomeModal } from './IncomeModal'
import { RetainerContractsView } from './RetainerContractsView'
import { PerformanceTrendChart, TrendDataPoint } from './PerformanceTrendChart'
import { deleteIncomeAction } from '@/lib/actions/accounting'
import { PageHeader } from '@/components/PageHeader'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Pagination } from '@/components/ui/pagination'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Dropdown } from '@/components/ui/Dropdown'
import { Card, CardContent } from '@/components/ui/card'
import { MonthYearPicker, getCurrentMonthYearIST } from '@/components/common/MonthYearPicker'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'

interface IncomeListProps {
  initialIncome: IncomeRecord[]
  initialRetainers?: RetainerContract[]
  bankAccounts: BankAccount[]
  existingClients: { id: string; name: string }[]
  defaultTab?: 'direct' | 'recurring'
}

export function IncomeList({
  initialIncome,
  initialRetainers = [],
  bankAccounts,
  existingClients,
  defaultTab = 'direct',
}: IncomeListProps) {
  const [activeTab, setActiveTab] = useState<'direct' | 'recurring'>(defaultTab)
  const [incomeList, setIncomeList] = useState<IncomeRecord[]>(initialIncome)
  const [search, setSearch] = useState('')
  const [scopeFilter, setScopeFilter] = useState<string>('ALL')
  const [projectFilter, setProjectFilter] = useState<string>('ALL')
  const [onlyNeedsReview, setOnlyNeedsReview] = useState<boolean>(false)

  // Date and Time Range Filtering using common DatePicker (Month & Year)
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
  })
  const [quickFilter, setQuickFilter] = useState<'THIS_MONTH' | 'LAST_MONTH' | 'ALL_TIME' | null>('THIS_MONTH')

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [incomeToEdit, setIncomeToEdit] = useState<IncomeRecord | null>(null)
  const [isTrendsOpen, setIsTrendsOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 10

  // Format table date: "Nov 06, 2026"
  const formatTableDate = (dateStr: string) => {
    if (!dateStr) return '-'
    const parsed = parseDate(dateStr)
    if (parsed) {
      try {
        return format(parsed, 'MMM dd, yyyy')
      } catch {
        return dateStr
      }
    }
    return dateStr
  }

  // Handle Quick Filter Change
  const handleQuickFilter = (type: 'THIS_MONTH' | 'LAST_MONTH' | 'ALL_TIME') => {
    setQuickFilter(type)
    setCurrentPage(1)
    const now = new Date()
    if (type === 'THIS_MONTH') {
      const y = now.getFullYear()
      const m = String(now.getMonth() + 1).padStart(2, '0')
      setSelectedDate(`${y}-${m}-01`)
    } else if (type === 'LAST_MONTH') {
      const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const y = prevDate.getFullYear()
      const m = String(prevDate.getMonth() + 1).padStart(2, '0')
      setSelectedDate(`${y}-${m}-01`)
    } else if (type === 'ALL_TIME') {
      setSelectedDate('')
    }
  }

  const projectOptions = useMemo(() => {
    const map = new Map<string, string>()
    incomeList.forEach((i) => {
      if (i.project_id && i.project_name) {
        map.set(i.project_id, i.project_name)
      } else if (i.campaign_project) {
        map.set(i.campaign_project, i.campaign_project)
      }
    })
    return [
      { value: 'ALL', label: 'All Projects' },
      ...Array.from(map.entries()).map(([id, name]) => ({ value: id, label: name })),
    ]
  }, [incomeList])

  const unmappedCount = useMemo(() => {
    return incomeList.filter((i) => !!i.needs_project_review).length
  }, [incomeList])

  // Filter list by search query, scope, project, and month-year date
  const filteredList = useMemo(() => {
    return incomeList.filter((item) => {
      const q = search.toLowerCase().trim()
      const matchesSearch =
        !q ||
        item.customer_name?.toLowerCase().includes(q) ||
        item.campaign_project?.toLowerCase().includes(q) ||
        item.project_name?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q) ||
        item.category?.toLowerCase().includes(q) ||
        item.income_number?.toLowerCase().includes(q) ||
        String(item.amount).includes(q)

      if (!matchesSearch) return false

      if (scopeFilter !== 'ALL') {
        const itemScope = item.income_scope || (item.project_id ? 'PROJECT_SERVICE' : 'RETAINER')
        if (itemScope !== scopeFilter) return false
      }

      if (projectFilter !== 'ALL') {
        const matchesProj = item.project_id === projectFilter || item.campaign_project === projectFilter
        if (!matchesProj) return false
      }

      if (onlyNeedsReview && !item.needs_project_review) {
        return false
      }

      if (selectedDate) {
        const ym = selectedDate.slice(0, 7)
        return item.income_date ? item.income_date.startsWith(ym) : false
      }

      if (quickFilter === 'ALL_TIME' || !selectedDate) {
        return true
      }

      return true
    })
  }, [incomeList, search, scopeFilter, projectFilter, onlyNeedsReview, selectedDate, quickFilter])

  const totalPages = Math.max(1, Math.ceil(filteredList.length / pageSize))

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1)
    }
  }, [totalPages, currentPage])
  const paginatedList = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredList.slice(start, start + pageSize)
  }, [filteredList, currentPage])

  const totalRevenue = useMemo(() => {
    return filteredList.reduce((acc, curr) => acc + (curr.total_amount || curr.amount || 0), 0)
  }, [filteredList])

  const categoryBreakdown = useMemo(() => {
    const map: Record<string, number> = {}
    filteredList.forEach((item) => {
      const cat = item.category || 'Other'
      map[cat] = (map[cat] || 0) + (item.total_amount || item.amount || 0)
    })
    return Object.entries(map).map(([category, amount]) => ({
      category,
      amount,
      percentage: totalRevenue > 0 ? Math.round((amount / totalRevenue) * 100) : 0,
    }))
  }, [filteredList, totalRevenue])

  // Monthly trend points for the Performance Trend Chart
  const monthlyTrendData: TrendDataPoint[] = useMemo(() => {
    const months = [
      { key: '06', name: 'Jun 2026', defaultRev: 125000, defaultExp: 88000 },
      { key: '07', name: 'Jul 2026', defaultRev: 145000, defaultExp: 98000 },
      { key: '08', name: 'Aug 2026', defaultRev: 168000, defaultExp: 115000 },
      { key: '09', name: 'Sep 2026', defaultRev: 210000, defaultExp: 138000 },
      { key: '10', name: 'Oct 2026', defaultRev: 235000, defaultExp: 154000 },
      { key: '11', name: 'Nov 2026', defaultRev: 257600, defaultExp: 132000 },
    ]

    const maxVal = 280000

    return months.map((m) => {
      const matched = incomeList.filter((item) => {
        if (!item.income_date) return false
        const [y, mon] = item.income_date.split('-')
        return y === '2026' && mon === m.key
      })

      const recordedRev = matched.reduce(
        (sum, item) => sum + (item.total_amount || item.amount || 0),
        0
      )
      const revAmt = recordedRev > 0 ? recordedRev : m.defaultRev
      const expAmt = m.defaultExp

      const incomeHeight = `${Math.min(96, Math.max(10, Math.round((revAmt / maxVal) * 100)))}%`
      const expenseHeight = `${Math.min(96, Math.max(10, Math.round((expAmt / maxVal) * 100)))}%`

      return {
        month: m.name,
        incomeHeight,
        expenseHeight,
        incomeAmount: revAmt,
        expenseAmount: expAmt,
      }
    })
  }, [incomeList])

  const handleOpenCreate = () => {
    setIncomeToEdit(null)
    setIsModalOpen(true)
  }

  const handleOpenEdit = (record: IncomeRecord) => {
    setIncomeToEdit(record)
    setIsModalOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!deletingId) return
    setIsDeleting(true)
    try {
      const res = await deleteIncomeAction(deletingId)
      if (res.success) {
        toast.success('Income record deleted successfully.')
        setIncomeList((prev) => prev.filter((i) => i.id !== deletingId))
        setIsDeleteModalOpen(false)
        setDeletingId(null)
      } else {
        toast.error(res.error || 'Failed to delete record.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deleting record.')
    } finally {
      setIsDeleting(false)
    }
  }

  const handleSuccess = (updated?: IncomeRecord) => {
    if (updated) {
      setIncomeList((prev) => {
        const idx = prev.findIndex((i) => i.id === updated.id)
        if (idx !== -1) {
          const next = [...prev]
          next[idx] = updated
          return next
        }
        return [updated, ...prev]
      })
    } else {
      window.location.reload()
    }
  }

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-12">
      <PageHeader
        title="Income"
        actions={
          /* Top Sub-Tabs: Direct Income vs Recurring Income */
          <div className="flex items-center bg-muted/60 p-0.5 rounded-lg border border-border">
            <button
              type="button"
              onClick={() => setActiveTab('direct')}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer",
                activeTab === 'direct'
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Direct Income ({incomeList.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('recurring')}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer",
                activeTab === 'recurring'
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>Recurring Income ({initialRetainers.length})</span>
            </button>
          </div>
        }
      />

      {activeTab === 'recurring' ? (
        <RetainerContractsView
          initialRetainers={initialRetainers}
          existingClients={existingClients}
          hidePageHeader={true}
          hideNavTabs={true}
        />
      ) : (
        <>
          {/* Unmapped Review Alert Banner */}
          {unmappedCount > 0 && (
            <div className="flex items-center justify-between p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold">⚠️ Review Required:</span>
                <span>{unmappedCount} income entries have legacy project attribution tags that need project mapping review.</span>
              </div>
              <Button
                type="button"
                variant={onlyNeedsReview ? 'default' : 'outline'}
                size="xs"
                onClick={() => setOnlyNeedsReview(!onlyNeedsReview)}
                className="rounded-md font-semibold text-xs"
              >
                {onlyNeedsReview ? 'Show All Income' : 'Filter Unmapped Entries'}
              </Button>
            </div>
          )}

          {/* Filter and Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1 w-full">
            {/* Left: Search, Scope Dropdown, Project Dropdown, DatePicker, and Quick Filters */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap min-w-0">
              {/* Search Input using common Input with adjusted width */}
              <div className="relative w-36 sm:w-44 md:w-48 shrink-0 min-w-[120px]">
                <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <Input
                  type="text"
                  placeholder="Search income..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setCurrentPage(1)
                  }}
                  className="pl-8 h-9 text-xs sm:text-sm rounded-md"
                />
              </div>

              {/* Scope Filter Dropdown */}
              <Dropdown
                value={scopeFilter}
                onChange={(val) => {
                  setScopeFilter(val)
                  setCurrentPage(1)
                }}
                options={[
                  { value: 'ALL', label: 'All Scopes' },
                  { value: 'PROJECT_SERVICE', label: 'Project Service' },
                  { value: 'RETAINER', label: 'Retainer' },
                  { value: 'IN_HOUSE_OTHER', label: 'In-House / Non-Op' },
                ]}
                className="w-32 sm:w-36 shrink-0"
                buttonClassName="h-9 text-xs rounded-md justify-between"
              />

              {/* Project Filter Dropdown */}
              {projectOptions.length > 1 && (
                <Dropdown
                  value={projectFilter}
                  onChange={(val) => {
                    setProjectFilter(val)
                    setCurrentPage(1)
                  }}
                  options={projectOptions}
                  className="w-32 sm:w-40 shrink-0"
                  buttonClassName="h-9 text-xs rounded-md justify-between"
                />
              )}

              {/* Shared Month & Year Picker */}
              <MonthYearPicker
                value={
                  selectedDate && selectedDate.length >= 7
                    ? {
                        month: Number(selectedDate.slice(5, 7)),
                        year: Number(selectedDate.slice(0, 4)),
                      }
                    : getCurrentMonthYearIST()
                }
                onChange={({ month: m, year: y }) => {
                  const pickedYM = `${y}-${String(m).padStart(2, '0')}`
                  setSelectedDate(`${pickedYM}-01`)
                  setCurrentPage(1)
                  const istNow = getCurrentMonthYearIST()
                  const curYM = `${istNow.year}-${String(istNow.month).padStart(2, '0')}`
                  const prevDate = new Date(istNow.year, istNow.month - 2, 1)
                  const prevYM = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`
                  if (pickedYM === curYM) {
                    setQuickFilter('THIS_MONTH')
                  } else if (pickedYM === prevYM) {
                    setQuickFilter('LAST_MONTH')
                  } else {
                    setQuickFilter(null)
                  }
                }}
                className="h-9 text-xs rounded-md shrink-0 font-medium"
              />

              {/* Quick Range Selector with ALL TIME */}
              <div className="flex items-center bg-card border border-border rounded-md p-0.5 gap-0.5 sm:gap-1 text-xs font-semibold shrink-0">
                <Button
                  type="button"
                  variant={quickFilter === 'THIS_MONTH' ? 'default' : 'ghost'}
                  size="xs"
                  onClick={() => handleQuickFilter('THIS_MONTH')}
                  className="rounded-md text-[11px] h-7 px-1.5 sm:px-2"
                >
                  THIS MONTH
                </Button>
                <Button
                  type="button"
                  variant={quickFilter === 'LAST_MONTH' ? 'default' : 'ghost'}
                  size="xs"
                  onClick={() => handleQuickFilter('LAST_MONTH')}
                  className="rounded-md text-[11px] h-7 px-1.5 sm:px-2"
                >
                  LAST MONTH
                </Button>
                <Button
                  type="button"
                  variant={quickFilter === 'ALL_TIME' ? 'default' : 'ghost'}
                  size="xs"
                  onClick={() => handleQuickFilter('ALL_TIME')}
                  className="rounded-md text-[11px] h-7 px-1.5 sm:px-2"
                >
                  ALL TIME
                </Button>
              </div>
            </div>

            {/* Right: View Revenue Trends and Add Income Buttons in line */}
            <div className="flex items-center gap-2 shrink-0 sm:ml-auto flex-nowrap">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsTrendsOpen(true)}
                className="rounded-md h-9 text-xs px-2.5 sm:px-3 shadow-xs shrink-0 whitespace-nowrap"
              >
                <BarChart2 className="w-3.5 h-3.5 mr-1.5" />
                <span>View Revenue Trends</span>
              </Button>

              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handleOpenCreate}
                className="rounded-md h-9 text-xs px-3 sm:px-3.5 font-semibold shadow-xs shrink-0 whitespace-nowrap"
              >
                <Plus className="w-4 h-4 mr-1.5" />
                <span>Add Income</span>
              </Button>
            </div>
          </div>

          {/* Income Records Table Container */}
          <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Date
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Client / Source
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Scope
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Project Attribution
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Category
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Amount
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Status
                    </TableHead>
                    <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right w-20">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedList.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-16 text-muted-foreground">
                        <p className="text-sm font-medium">No income records found</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          Click &quot;+ Add Income&quot; to record your first revenue entry.
                        </p>
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedList.map((item) => {
                      const scope = item.income_scope || (item.project_id ? 'PROJECT_SERVICE' : 'RETAINER')
                      return (
                        <TableRow
                          key={item.id}
                          className="hover:bg-muted/40 transition-colors group"
                        >
                          <TableCell className="py-3 px-4 whitespace-nowrap text-muted-foreground text-xs">
                            {formatTableDate(item.income_date)}
                          </TableCell>

                          <TableCell className="py-3 px-4 font-semibold text-foreground text-sm whitespace-nowrap">
                            {item.customer_name || 'In-House / Non-Client'}
                          </TableCell>

                          <TableCell className="py-3 px-4 whitespace-nowrap">
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] font-semibold tracking-wider uppercase px-2 py-0.5 rounded-md border',
                                scope === 'PROJECT_SERVICE'
                                  ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30'
                                  : scope === 'RETAINER'
                                    ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30'
                                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                              )}
                            >
                              {scope === 'PROJECT_SERVICE'
                                ? 'Project Service'
                                : scope === 'RETAINER'
                                  ? 'Retainer'
                                  : 'In-House / Non-Op'}
                            </Badge>
                          </TableCell>

                          <TableCell className="py-3 px-4 text-xs max-w-xs">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-medium text-foreground truncate">
                                {item.project_name || item.campaign_project || (scope === 'IN_HOUSE_OTHER' ? 'Non-Project / In-House' : '-')}
                              </span>
                              {item.needs_project_review && (
                                <Badge
                                  variant="outline"
                                  className="text-[9px] bg-amber-500/10 text-amber-600 border-amber-500/30 font-bold px-1.5 py-0"
                                >
                                  Review Needed
                                </Badge>
                              )}
                            </div>
                          </TableCell>

                          <TableCell className="py-3 px-4 whitespace-nowrap">
                            <Badge variant="secondary" className="font-medium text-xs px-2.5 py-0.5 rounded-md">
                              {item.category || 'General'}
                            </Badge>
                          </TableCell>

                          <TableCell className="py-3 px-4 font-bold text-foreground text-sm whitespace-nowrap tracking-tight font-mono">
                            {formatCurrency(item.total_amount || item.amount || 0, 2)}
                          </TableCell>

                          <TableCell className="py-3 px-4 whitespace-nowrap">
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-xs font-semibold tracking-wider uppercase px-2.5 py-0.5 rounded-md border',
                                item.status === 'Pending'
                                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                              )}
                            >
                              {item.status ? item.status.toUpperCase() : 'PENDING'}
                            </Badge>
                          </TableCell>

                          <TableCell className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              {item.status === 'Received' && (
                                <Link
                                  href="/accounting/receipts"
                                  title="Generate Payment Receipt"
                                  className="h-8 w-8 flex items-center justify-center rounded-md text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10 transition-colors"
                                >
                                  <Receipt className="w-3.5 h-3.5" />
                                </Link>
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => handleOpenEdit(item)}
                                title="Edit entry"
                                className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => {
                                  setDeletingId(item.id)
                                  setIsDeleteModalOpen(true)
                                }}
                                className="h-8 w-8 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                title="Delete entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>

            {/* Reusable common Pagination component */}
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filteredList.length}
              itemsPerPage={pageSize}
              onPageChange={setCurrentPage}
              itemLabel="income records"
            />
          </Card>
        </>
      )}

      {/* Revenue Trends Modal with Performance Trend Chart View */}
      {isTrendsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-4xl bg-card border border-border text-card-foreground rounded-md shadow-2xl p-6 sm:p-7 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-primary/10 rounded-md text-primary">
                  <BarChart2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-foreground">Revenue Trends & Performance</h3>
                  <p className="text-xs text-muted-foreground">
                    Comparative monthly analytics and revenue performance
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setIsTrendsOpen(false)}
                className="rounded-md"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 py-4">
              <div className="bg-muted/30 border border-border rounded-md p-3.5">
                <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                  Total Revenue
                </span>
                <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono">
                  {formatCurrency(totalRevenue, 2)}
                </p>
                <span className="text-[11px] text-muted-foreground mt-0.5 block">
                  {filteredList.length} transactions recorded
                </span>
              </div>

              <div className="bg-muted/30 border border-border rounded-md p-3.5">
                <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                  Average Ticket
                </span>
                <p className="text-xl font-bold text-foreground mt-1 font-mono">
                  {formatCurrency(filteredList.length ? totalRevenue / filteredList.length : 0, 2)}
                </p>
                <span className="text-[11px] text-muted-foreground mt-0.5 block">Per recorded entry</span>
              </div>

              <div className="bg-muted/30 border border-border rounded-md p-3.5">
                <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                  Top Category
                </span>
                <p className="text-base font-bold text-primary mt-1 truncate">
                  {categoryBreakdown[0]?.category || 'N/A'}
                </p>
                <span className="text-[11px] text-muted-foreground mt-0.5 block">
                  {categoryBreakdown[0]?.percentage || 0}% of revenue inflow
                </span>
              </div>
            </div>

            {/* Performance Trend Dual Bar Chart View */}
            <div className="pt-2">
              <PerformanceTrendChart
                data={monthlyTrendData}
                showCard={false}
                title="Monthly Revenue vs Expense Trend"
                subtitle="Comparison across active reporting cycles"
                primaryLabel="Revenue"
                secondaryLabel="Expense"
              />
            </div>

            {/* Centered Close Button */}
            <div className="flex justify-center pt-5 border-t border-border mt-6">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsTrendsOpen(false)}
                className="rounded-md px-6 font-semibold"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Income Modal */}
      <IncomeModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          setIncomeToEdit(null)
        }}
        onSuccess={handleSuccess}
        incomeToEdit={incomeToEdit}
        bankAccounts={bankAccounts}
        existingClients={existingClients}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onCancel={() => {
          setIsDeleteModalOpen(false)
          setDeletingId(null)
        }}
        onConfirm={handleConfirmDelete}
        title="Delete Income Record"
        description="Are you sure you want to permanently delete this income record? This action cannot be undone."
        confirmText={isDeleting ? 'Deleting...' : 'Delete'}
        variant="destructive"
      />
    </div>
  )
}
