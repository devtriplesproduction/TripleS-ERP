'use client'

import { useState, useEffect, Suspense, useCallback } from 'react'
import { useRouter } from 'next/navigation'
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
  bankAccounts?: Array<{ id: string; bank_name?: string; account_name?: string }>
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
    bank_account_id: item.bank_account_id || null,
    bank_name: item.bank_name || null,
  }
}

export function LedgerlyExpensesView({
  initialExpenses,
  bankAccounts = [],
}: LedgerlyExpensesViewProps) {
  const router = useRouter()
  const [addExpenseOpen, setAddExpenseOpen] = useState(false)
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
            setDateRange((prev) => {
              if (
                newFrom.getTime() !== prev.from.getTime() ||
                newTo.getTime() !== prev.to.getTime()
              ) {
                setPage(1)
                return { from: newFrom, to: newTo }
              }
              return prev
            })
          }
        }
      }
    }
    updateDateRangeFromURL()
    window.addEventListener('popstate', updateDateRangeFromURL)
    return () => window.removeEventListener('popstate', updateDateRangeFromURL)
  }, [])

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

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      if (params.get('new') === '1') {
        setAddExpenseOpen(true)
        router.replace('/accounting/expenses', { scroll: false })
      }
    }
  }, [router])

  const filteredExpenses = expensesData.filter(
    (item) =>
      item.vendor.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.category.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const totalPages = Math.max(1, Math.ceil(filteredExpenses.length / ITEMS_PER_PAGE))
  const safePage = Math.min(page, totalPages)
  const paginatedExpenses = filteredExpenses.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE)

  const selectedMonthExpense = filteredExpenses
    .filter((item) => item.status === 'PAID')
    .reduce((sum, item) => sum + Number(item.amount || 0), 0)

  const selectedPeriodLabel =
    format(dateRange.from, 'yyyy-MM') === format(dateRange.to, 'yyyy-MM')
      ? `${format(dateRange.from, 'MMM yyyy')} Expense`
      : 'Period Expense'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expense Ledger"
        subtitle="Track operational costs and expenses."
        icon={ArrowUpRight}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="h-9 px-3 rounded-lg border border-border bg-card flex items-center gap-2 shadow-xs">
              <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
                {selectedPeriodLabel}:
              </span>
              <span className="text-sm font-bold font-mono text-rose-600 dark:text-rose-400 whitespace-nowrap">
                ₹{selectedMonthExpense.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <AddExpenseDialog
              onSuccess={fetchExpenses}
              open={addExpenseOpen}
              onOpenChange={setAddExpenseOpen}
              bankAccounts={bankAccounts}
            />
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 bg-card p-3 rounded-xl border border-border shadow-xs">
        <div className="relative w-full sm:w-auto">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search expenses..."
            className="pl-9 w-full sm:w-64 h-9"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setPage(1)
            }}
          />
        </div>

        <Suspense fallback={<div className="h-9 w-full sm:w-64 bg-muted rounded-lg animate-pulse" />}>
          <MonthFilter />
        </Suspense>
      </div>

      {/* Mobile Expense Cards (< 768px) */}
      <div className="md:hidden rounded-xl border border-border bg-card divide-y divide-border shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            Loading...
          </div>
        ) : paginatedExpenses.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No records found.
          </div>
        ) : (
          paginatedExpenses.map((item) => {
            const bankName =
              item.bank_name ||
              (item.bank_account_id &&
                bankAccounts.find((b) => b.id === item.bank_account_id)?.account_name)
            const formattedDate = isNaN(new Date(item.date).getTime())
              ? item.date
              : format(new Date(item.date), 'MMM dd')

            return (
              <div key={item.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-foreground truncate">
                      {item.vendor}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>{formattedDate}</span>
                      <span>•</span>
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-muted text-muted-foreground border border-border uppercase">
                        {item.category}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-foreground font-mono">
                      ₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                    <span
                      className={`text-[10px] font-bold ${
                        item.status === 'PAID'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60">
                  <span className="text-[11px] text-muted-foreground truncate">
                    {bankName || '—'}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setEditingExpense(item)}
                    className="h-7 px-2.5 text-[11px] gap-1 shrink-0"
                  >
                    <Pencil size={12} />
                    Edit
                  </Button>
                </div>
              </div>
            )
          })
        )}
      </div>

      <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto shadow-xs">
        <Table>
 <TableHeader>
            <TableRow className="border-border">
 <TableHead className="w-[150px] text-xs font-semibold text-muted-foreground pl-6">
                Date
              </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                Merchant
              </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                Category
              </TableHead>
 <TableHead className="w-[100px] text-right text-xs font-semibold text-muted-foreground">
                Status
              </TableHead>
 <TableHead className="text-right text-xs font-semibold text-muted-foreground">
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
              paginatedExpenses.map((item) => (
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
                    <div className="flex flex-col items-end">
                      <span
                        className={`text-[10px] font-bold ${
                          item.status === 'PAID'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {item.status}
                      </span>
                      {(item.bank_name ||
                        (item.bank_account_id &&
                          bankAccounts.find((b) => b.id === item.bank_account_id)?.account_name)) && (
                        <span className="text-[10px] text-muted-foreground truncate max-w-[140px]">
                          {item.bank_name ||
                            bankAccounts.find((b) => b.id === item.bank_account_id)?.account_name}
                        </span>
                      )}
                    </div>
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
        bankAccounts={bankAccounts}
      />
    </div>
  )
}
