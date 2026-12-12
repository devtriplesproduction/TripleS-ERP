'use client'

import { useState, useEffect, Fragment as Blank, Suspense, useCallback } from 'react'
import { startOfMonth, endOfMonth, format } from 'date-fns'
import { Search, Pencil, ArrowUpRight } from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Pagination } from '@/components/ui/pagination'
import { MonthFilter } from './MonthFilter'
import { AddExpenseDialog } from './AddExpenseDialog'
import { EditExpenseDialog, type LedgerlyExpenseRow } from './EditExpenseDialog'
import { getExpenseRecords } from '@/lib/actions/accounting'
import type { ExpenseRecord } from '@/types/accounting'

interface LedgerlyExpensesViewProps {
  initialExpenses: ExpenseRecord[]
}

function mapExpenseRecord(item: ExpenseRecord): LedgerlyExpenseRow {
  return {
    id: item.id,
    date: item.expense_date,
    description: item.description || '',
    category: item.category || 'General',
    amount: Number(item.total_amount ?? item.amount ?? 0),
    payment_method: item.payment_method || 'Bank Transfer',
    vendor: item.vendor_payee || item.description || 'Unknown',
    status: item.cheque_status === 'Pending' ? 'UNPAID' : 'PAID',
  }
}

export function LedgerlyExpensesView({ initialExpenses }: LedgerlyExpensesViewProps) {
  const [editingExpense, setEditingExpense] = useState<LedgerlyExpenseRow | null>(null)
  const [expensesData, setExpensesData] = useState<LedgerlyExpenseRow[]>(() =>
    initialExpenses.map(mapExpenseRecord)
  )
  const [isLoading, setIsLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [page, setPage] = useState(1)
  const ITEMS_PER_PAGE = 15

  const [dateRange, setDateRange] = useState<{ from: Date; to: Date }>(() => {
    const now = new Date()
    return { from: startOfMonth(now), to: endOfMonth(now) }
  })

  useEffect(() => {
    const updateDateRangeFromURL = () => {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search)
        const fromParam = params.get('from')
        const toParam = params.get('to')
        if (fromParam && toParam) {
          const newFrom = new Date(fromParam)
          const newTo = new Date(toParam)
          if (!isNaN(newFrom.getTime()) && !isNaN(newTo.getTime())) {
            if (
              newFrom.getTime() !== dateRange.from.getTime() ||
              newTo.getTime() !== dateRange.to.getTime()
            ) {
              setDateRange({ from: newFrom, to: newTo })
              setPage(1)
            }
          }
        }
      }
    }
    const interval = setInterval(updateDateRangeFromURL, 300)
    return () => clearInterval(interval)
  }, [dateRange])

  const fetchExpenses = useCallback(async () => {
    setIsLoading(true)
    try {
      const fromStr = format(dateRange.from, 'yyyy-MM-dd')
      const toStr = format(dateRange.to, 'yyyy-MM-dd')
      const res = await getExpenseRecords({ startDate: fromStr, endDate: toStr })
      if (res.success && res.data) {
        setExpensesData(res.data.map(mapExpenseRecord))
      }
    } finally {
      setIsLoading(false)
    }
  }, [dateRange])

  useEffect(() => {
    fetchExpenses()
  }, [fetchExpenses])

  const filteredExpenses = expensesData.filter(
    (item) =>
      item.vendor.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.category.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const totalPages = Math.max(1, Math.ceil(filteredExpenses.length / ITEMS_PER_PAGE))
  const safePage = Math.min(page, totalPages)
  const paginatedExpenses = filteredExpenses.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        subtitle="Track operational costs and expenses."
        icon={ArrowUpRight}
        actions={<AddExpenseDialog onSuccess={fetchExpenses} />}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 bg-card p-3 rounded-xl border border-border shadow-xs">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search expenses..."
            className="pl-9 w-64 h-9"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setPage(1)
            }}
          />
        </div>

        <Suspense fallback={<div className="h-9 w-64 bg-muted rounded-lg animate-pulse" />}>
          <MonthFilter />
        </Suspense>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <Table>
          <TableHeader>
            <TableRow className="border-border">
              <TableHead className="w-[150px] text-xs font-semibold uppercase tracking-wider text-muted-foreground pl-6">
                Date
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Merchant
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Category
              </TableHead>
              <TableHead className="w-[100px] text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Status
              </TableHead>
              <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Amount
              </TableHead>
              <TableHead className="w-[80px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                  Loading...
                </TableCell>
              </TableRow>
            ) : paginatedExpenses.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                  No records found.
                </TableCell>
              </TableRow>
            ) : (
              Object.entries(
                paginatedExpenses.reduce((acc: Record<string, LedgerlyExpenseRow[]>, item) => {
                  const d = new Date(item.date)
                  const monthKey = isNaN(d.getTime()) ? 'Other' : format(d, 'MMMM')
                  if (!acc[monthKey]) acc[monthKey] = []
                  acc[monthKey].push(item)
                  return acc
                }, {})
              ).map(([month, items]) => (
                <Blank key={month}>
                  <TableRow className="border-border pointer-events-none">
                    <TableCell colSpan={6} className="py-2 pl-6">
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-2 py-0.5 rounded-md border border-primary/20">
                          {month}
                        </span>
                        <div className="h-px flex-1 bg-border" />
                      </div>
                    </TableCell>
                  </TableRow>
                  {items.map((item) => (
                    <TableRow key={item.id} className="border-border hover:bg-muted/30 transition-colors">
                      <TableCell className="font-medium text-muted-foreground pl-6">
                        {isNaN(new Date(item.date).getTime())
                          ? item.date
                          : format(new Date(item.date), 'MMM dd')}
                      </TableCell>
                      <TableCell className="font-semibold text-foreground">{item.vendor}</TableCell>
                      <TableCell>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-muted text-muted-foreground border border-border uppercase">
                          {item.category}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <span
                          className={`text-[10px] font-bold ${
                            item.status === 'PAID'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {item.status}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-bold text-foreground font-mono">
                        ₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setEditingExpense(item)}
                          >
                            <Pencil size={14} />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </Blank>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Pagination
        total={filteredExpenses.length}
        page={safePage}
        pageSize={ITEMS_PER_PAGE}
        onPageChange={setPage}
        itemLabel="expenses"
      />

      <EditExpenseDialog
        open={!!editingExpense}
        onOpenChange={(open) => !open && setEditingExpense(null)}
        expense={editingExpense}
        onSuccess={fetchExpenses}
      />
    </div>
  )
}
