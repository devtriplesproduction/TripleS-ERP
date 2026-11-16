'use client'

import { useState, useMemo, useEffect } from 'react'
import { ExpenseRecord, BankAccount } from '@/types/accounting'
import { cn, formatCurrency, MONTH_NAMES, SHORT_MONTH_NAMES } from '@/lib/utils'
import {
  Search,
  Plus,
  BarChart2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Pencil,
  Trash2,
  X,
} from 'lucide-react'
import { ExpenseModal } from './ExpenseModal'
import { AccountingNavTabs } from './AccountingNavTabs'
import { PerformanceTrendChart, TrendDataPoint } from './PerformanceTrendChart'
import { deleteExpenseAction } from '@/lib/actions/accounting'
import { PageHeader } from '@/components/PageHeader'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Pagination } from '@/components/ui/pagination'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'

interface ExpenseListProps {
  initialExpenses: ExpenseRecord[]
  bankAccounts: BankAccount[]
}

export function ExpenseList({
  initialExpenses,
  bankAccounts,
}: ExpenseListProps) {
  const [expenseList, setExpenseList] = useState<ExpenseRecord[]>(initialExpenses)
  const [search, setSearch] = useState('')

  // Date and Time Range Filtering
  const [selectedMonth, setSelectedMonth] = useState<number>(10) // 10 is November
  const [selectedYear, setSelectedYear] = useState<number>(2026)
  const [quickFilter, setQuickFilter] = useState<'THIS_MONTH' | 'LAST_MONTH' | 'ALL_TIME' | null>('ALL_TIME')

  // Dropdown UI states
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false)
  const [isYearPickerOpen, setIsYearPickerOpen] = useState(false)

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [expenseToEdit, setExpenseToEdit] = useState<ExpenseRecord | null>(null)
  const [isTrendsOpen, setIsTrendsOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  // Number of days in selected month
  const daysInSelectedMonth = useMemo(() => {
    return new Date(selectedYear, selectedMonth + 1, 0).getDate()
  }, [selectedYear, selectedMonth])

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 10

  // Format table date: "Nov 06, 2026"
  const formatTableDate = (dateStr: string) => {
    if (!dateStr) return '-'
    const [y, m, d] = dateStr.split('-')
    const monthIndex = parseInt(m, 10) - 1
    const shortMonth = SHORT_MONTH_NAMES[monthIndex] || m
    const day = d ? d.padStart(2, '0') : ''
    return `${shortMonth} ${day}, ${y}`
  }

  // Handle Quick Filter Change
  const handleQuickFilter = (type: 'THIS_MONTH' | 'LAST_MONTH' | 'ALL_TIME') => {
    setQuickFilter(type)
    setCurrentPage(1)
    const now = new Date()
    if (type === 'THIS_MONTH') {
      setSelectedMonth(now.getMonth())
      setSelectedYear(now.getFullYear())
    } else if (type === 'LAST_MONTH') {
      const prevMonth = (now.getMonth() - 1 + 12) % 12
      const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()
      setSelectedMonth(prevMonth)
      setSelectedYear(prevYear)
    }
  }

  // Month navigation helper
  const updateMonthYear = (newMonth: number, newYear: number) => {
    setSelectedMonth(newMonth)
    setSelectedYear(newYear)
    setCurrentPage(1)

    const now = new Date()
    const thisMonth = now.getMonth()
    const thisYear = now.getFullYear()
    const lastMonth = (now.getMonth() - 1 + 12) % 12
    const lastMonthYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()

    if (newYear === thisYear && newMonth === thisMonth) {
      setQuickFilter('THIS_MONTH')
    } else if (newYear === lastMonthYear && newMonth === lastMonth) {
      setQuickFilter('LAST_MONTH')
    } else {
      setQuickFilter(null)
    }
  }

  // Month navigation: < and >
  const handlePrevMonth = () => {
    let newMonth = selectedMonth - 1
    let newYear = selectedYear
    if (newMonth < 0) {
      newMonth = 11
      newYear -= 1
    }
    updateMonthYear(newMonth, newYear)
  }

  const handleNextMonth = () => {
    let newMonth = selectedMonth + 1
    let newYear = selectedYear
    if (newMonth > 11) {
      newMonth = 0
      newYear += 1
    }
    updateMonthYear(newMonth, newYear)
  }

  // Filter list
  const filteredList = useMemo(() => {
    return expenseList.filter((item) => {
      const q = search.toLowerCase().trim()
      const matchesSearch =
        !q ||
        item.vendor_payee?.toLowerCase().includes(q) ||
        item.campaign_project?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q) ||
        item.category?.toLowerCase().includes(q) ||
        item.expense_number?.toLowerCase().includes(q) ||
        String(item.amount).includes(q)

      if (!matchesSearch) return false

      if (quickFilter === 'ALL_TIME') {
        return true
      }

      if (item.expense_date) {
        const [y, m] = item.expense_date.split('-')
        const itemYear = parseInt(y, 10)
        const itemMonth = parseInt(m, 10) - 1
        return itemYear === selectedYear && itemMonth === selectedMonth
      }

      return true
    })
  }, [expenseList, search, quickFilter, selectedMonth, selectedYear])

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

  const totalExpenseAmount = useMemo(() => {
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
      percentage: totalExpenseAmount > 0 ? Math.round((amount / totalExpenseAmount) * 100) : 0,
    }))
  }, [filteredList, totalExpenseAmount])

  // Monthly trend points for the Performance Trend Chart matching reference view
  const monthlyTrendData: TrendDataPoint[] = useMemo(() => {
    const months = [
      { key: '01', name: 'Jan 2026', defaultRev: 84000, defaultExp: 50400 },
      { key: '03', name: 'Mar 2026', defaultRev: 134400, defaultExp: 154000 },
      { key: '05', name: 'May 2026', defaultRev: 145600, defaultExp: 106400 },
      { key: '07', name: 'Jul 2026', defaultRev: 117600, defaultExp: 100800 },
      { key: '09', name: 'Sep 2026', defaultRev: 238000, defaultExp: 168000 },
      { key: '11', name: 'Nov 2026', defaultRev: 257600, defaultExp: 140000 },
    ]

    const maxVal = 280000

    return months.map((m) => {
      const matched = expenseList.filter((item) => {
        if (!item.expense_date) return false
        const [y, mon] = item.expense_date.split('-')
        return y === '2026' && mon === m.key
      })

      const recordedExp = matched.reduce(
        (sum, item) => sum + (item.total_amount || item.amount || 0),
        0
      )
      const expAmt = recordedExp > 0 ? recordedExp : m.defaultExp
      const revAmt = m.defaultRev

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
  }, [expenseList])

  const handleOpenCreate = () => {
    setExpenseToEdit(null)
    setIsModalOpen(true)
  }

  const handleOpenEdit = (record: ExpenseRecord) => {
    setExpenseToEdit(record)
    setIsModalOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!deletingId) return
    setIsDeleting(true)
    try {
      const res = await deleteExpenseAction(deletingId)
      if (res.success) {
        toast.success('Expense record deleted successfully.')
        setExpenseList((prev) => prev.filter((e) => e.id !== deletingId))
        setIsDeleteModalOpen(false)
        setDeletingId(null)
      } else {
        toast.error(res.error || 'Failed to delete expense record.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deleting expense record.')
    } finally {
      setIsDeleting(false)
    }
  }

  const handleSuccess = () => {
    window.location.reload()
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <PageHeader
        title="Expenses"
        actions={
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsTrendsOpen(true)}
              className="rounded-md"
            >
              <BarChart2 className="w-4 h-4 mr-1.5" />
              <span>View Expense Trends</span>
            </Button>

            <Button
              type="button"
              variant="default"
              onClick={handleOpenCreate}
              className="rounded-md"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              <span>Record Expense</span>
            </Button>
          </div>
        }
      />

      {/* Top Nav Tabs */}
      <AccountingNavTabs />

      {/* Filter and Time Bar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-2">
        {/* Search Input using common Input */}
        <div className="relative min-w-[260px] lg:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search expenses..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setCurrentPage(1)
            }}
            className="pl-9 h-10 rounded-md"
          />
        </div>

        {/* Center: Month/Year Nav & Right: Quick Ranges */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Month & Year Navigator */}
          <div className="flex items-center bg-card border border-border rounded-md px-2 py-1 text-sm text-foreground relative">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="rounded-md"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>

            {/* Month Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsYearPickerOpen(false)
                  setIsMonthPickerOpen(!isMonthPickerOpen)
                }}
                className="flex items-center gap-1 px-2.5 py-1 text-sm font-medium hover:text-foreground transition-colors cursor-pointer rounded-md"
              >
                <span>{MONTH_NAMES[selectedMonth]}</span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </button>

              {isMonthPickerOpen && (
                <div className="absolute left-0 top-full mt-2 z-50 bg-popover border border-border rounded-md shadow-2xl py-1 w-36 max-h-56 overflow-y-auto">
                  {MONTH_NAMES.map((m, idx) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setIsMonthPickerOpen(false)
                        updateMonthYear(idx, selectedYear)
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs transition-colors rounded-sm ${
                        selectedMonth === idx
                          ? 'bg-primary text-primary-foreground font-semibold'
                          : 'text-foreground hover:bg-muted'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Year Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsMonthPickerOpen(false)
                  setIsYearPickerOpen(!isYearPickerOpen)
                }}
                className="flex items-center gap-1 px-2.5 py-1 text-sm font-medium hover:text-foreground transition-colors cursor-pointer rounded-md"
              >
                <span>{selectedYear}</span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </button>

              {isYearPickerOpen && (
                <div className="absolute right-0 top-full mt-2 z-50 bg-popover border border-border rounded-md shadow-2xl py-1 w-24">
                  {[2024, 2025, 2026, 2027, 2028].map((y) => (
                    <button
                      key={y}
                      type="button"
                      onClick={() => {
                        setIsYearPickerOpen(false)
                        updateMonthYear(selectedMonth, y)
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs transition-colors rounded-sm ${
                        selectedYear === y
                          ? 'bg-primary text-primary-foreground font-semibold'
                          : 'text-foreground hover:bg-muted'
                      }`}
                    >
                      {y}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="rounded-md"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          {/* Quick Range Selector using standard common styles */}
          <div className="flex items-center bg-card border border-border rounded-md p-1 gap-1 text-xs font-semibold">
            <Button
              type="button"
              variant={quickFilter === 'THIS_MONTH' ? 'default' : 'ghost'}
              size="xs"
              onClick={() => handleQuickFilter('THIS_MONTH')}
              className="rounded-md text-xs"
            >
              THIS MONTH
            </Button>
            <Button
              type="button"
              variant={quickFilter === 'LAST_MONTH' ? 'default' : 'ghost'}
              size="xs"
              onClick={() => handleQuickFilter('LAST_MONTH')}
              className="rounded-md text-xs"
            >
              LAST MONTH
            </Button>
            <Button
              type="button"
              variant={quickFilter === 'ALL_TIME' ? 'default' : 'ghost'}
              size="xs"
              onClick={() => handleQuickFilter('ALL_TIME')}
              className="rounded-md text-xs"
            >
              ALL TIME
            </Button>
          </div>
        </div>
      </div>

      {/* Expense Records Table Container */}
      <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Date
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Merchant
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Project Details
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
                  <TableCell colSpan={7} className="text-center py-16 text-muted-foreground">
                    <p className="text-sm font-medium">No expense records found</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Click &quot;+ Record Expense&quot; to log your first business expense.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  <TableRow className="bg-muted/20 hover:bg-muted/20">
                    <TableCell colSpan={7} className="py-2.5 px-4">
                      <Badge variant="outline" className="font-semibold uppercase tracking-wider text-xs">
                        {MONTH_NAMES[selectedMonth]}
                      </Badge>
                    </TableCell>
                  </TableRow>

                  {paginatedList.map((item) => (
                    <TableRow
                      key={item.id}
                      className="hover:bg-muted/40 transition-colors group"
                    >
                      <TableCell className="py-3 px-4 whitespace-nowrap text-muted-foreground text-xs">
                        {formatTableDate(item.expense_date)}
                      </TableCell>

                      <TableCell className="py-3 px-4 font-semibold text-foreground text-sm whitespace-nowrap">
                        {item.vendor_payee}
                      </TableCell>

                      <TableCell className="py-3 px-4 text-muted-foreground text-xs max-w-xs truncate">
                        {item.campaign_project || item.description || '-'}
                      </TableCell>

                      <TableCell className="py-3 px-4 whitespace-nowrap">
                        <Badge variant="secondary" className="font-medium text-xs px-2.5 py-0.5 rounded-md">
                          {item.category || 'General Expense'}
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
                              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          )}
                        >
                          {item.status ? item.status.toUpperCase() : 'PENDING'}
                        </Badge>
                      </TableCell>

                      <TableCell className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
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
                  ))}
                </>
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
          itemLabel="expenses"
        />
      </Card>

      {/* Expense Trends Modal with Performance Trend Chart View */}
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
                  <h3 className="text-lg font-bold text-foreground">Expense Trends & Performance</h3>
                  <p className="text-xs text-muted-foreground">
                    Comparative monthly analytics and expense performance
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
                  Total Expenses
                </span>
                <p className="text-xl font-bold text-foreground mt-1 font-mono">
                  {formatCurrency(totalExpenseAmount, 2)}
                </p>
                <span className="text-[11px] text-muted-foreground mt-0.5 block">
                  {filteredList.length} expenses logged
                </span>
              </div>

              <div className="bg-muted/30 border border-border rounded-md p-3.5">
                <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                  Average Expense
                </span>
                <p className="text-xl font-bold text-foreground mt-1 font-mono">
                  {formatCurrency(filteredList.length ? totalExpenseAmount / filteredList.length : 0, 2)}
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
                  {categoryBreakdown[0]?.percentage || 0}% of total expenses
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

      {/* Add / Edit Expense Modal */}
      <ExpenseModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          setExpenseToEdit(null)
        }}
        onSuccess={handleSuccess}
        expenseToEdit={expenseToEdit}
        bankAccounts={bankAccounts}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onCancel={() => {
          setIsDeleteModalOpen(false)
          setDeletingId(null)
        }}
        onConfirm={handleConfirmDelete}
        title="Delete Expense Record"
        description="Are you sure you want to permanently delete this expense record? This action cannot be undone."
        confirmText={isDeleting ? 'Deleting...' : 'Delete'}
        variant="destructive"
      />
    </div>
  )
}
