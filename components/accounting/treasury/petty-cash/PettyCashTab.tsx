'use client'

import { useState, useMemo } from 'react'
import { format, parseISO } from 'date-fns'
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Users,
  Plus,
  Search,
  Pencil,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { DatePicker } from '@/components/ui/date-picker'
import { Pagination } from '@/components/ui/pagination'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { PettyCashFundModal } from './PettyCashFundModal'
import { PettyCashTransactionModal } from './PettyCashTransactionModal'
import {
  getPettyCashDataAction,
  deletePettyCashEntryAction,
} from '@/lib/actions/accounting-petty-cash'
import {
  PETTY_CASH_ENTRY_TYPE_LABELS,
  PETTY_CASH_PAYMENT_LABELS,
  type PettyCashEntry,
  type PettyCashEntryType,
  type PettyCashFundWithStats,
  type PettyCashPayload,
} from '@/types/accounting-treasury'

interface PettyCashTabProps {
  initialData: PettyCashPayload
}

const ITEMS_PER_PAGE = 15

function formatDate(d: string): string {
  try {
    const parsed = parseISO(d)
    return isNaN(parsed.getTime()) ? d : format(parsed, 'MMM dd, yyyy')
  } catch {
    return d
  }
}

export function PettyCashTab({ initialData }: PettyCashTabProps) {
  const [data, setData] = useState<PettyCashPayload>(initialData)
  const [selectedFundId, setSelectedFundId] = useState<string>('ALL')
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'TOPUP' | 'EXPENSE'>('ALL')
  const [search, setSearch] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(1)

  const [isFundModalOpen, setIsFundModalOpen] = useState(false)
  const [editingFund, setEditingFund] = useState<PettyCashFundWithStats | null>(null)
  const [isTxModalOpen, setIsTxModalOpen] = useState(false)
  const [txDefaultType, setTxDefaultType] = useState<PettyCashEntryType>('EXPENSE')
  const [editingEntry, setEditingEntry] = useState<PettyCashEntry | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<PettyCashEntry | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const refresh = async () => {
    const res = await getPettyCashDataAction()
    if (res.success && res.data) {
      setData(res.data)
    }
  }

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase()
    return data.entries.filter((e) => {
      if (selectedFundId !== 'ALL' && e.fund_id !== selectedFundId) return false
      if (typeFilter !== 'ALL' && e.entry_type !== typeFilter) return false
      if (fromDate && e.entry_date < fromDate) return false
      if (toDate && e.entry_date > toDate) return false
      if (!q) return true
      return (
        e.description.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.recipient_name ? e.recipient_name.toLowerCase().includes(q) : false) ||
        (e.voucher_number ? e.voucher_number.toLowerCase().includes(q) : false)
      )
    })
  }, [data.entries, selectedFundId, typeFilter, search, fromDate, toDate])

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / ITEMS_PER_PAGE))
  const safePage = Math.min(page, totalPages)
  const paginatedEntries = filteredEntries.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  )

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setIsDeleting(true)
    try {
      const res = await deletePettyCashEntryAction(target.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete entry')
        return
      }
      setDeleteTarget(null)
      setData((prev) => {
        const nextEntries = prev.entries.filter((e) => e.id !== target.id)
        const nextFunds = prev.funds.map((f) => {
          if (f.id !== target.fund_id) return f
          const delta =
            target.entry_type === 'EXPENSE' ? target.amount : -target.amount
          return {
            ...f,
            current_balance: Math.round((f.current_balance + delta) * 100) / 100,
            total_topups:
              target.entry_type === 'TOPUP'
                ? Math.max(0, Math.round((f.total_topups - target.amount) * 100) / 100)
                : f.total_topups,
            total_expenses:
              target.entry_type === 'EXPENSE'
                ? Math.max(0, Math.round((f.total_expenses - target.amount) * 100) / 100)
                : f.total_expenses,
            entry_count: Math.max(0, f.entry_count - 1),
          }
        })
        const currentMonth = new Date().toISOString().slice(0, 7)
        const isCurrentMonth = target.entry_date.startsWith(currentMonth)
        return {
          ...prev,
          funds: nextFunds,
          entries: nextEntries,
          kpis: {
            ...prev.kpis,
            totalCashBalance: Math.round(
              nextFunds.reduce((s, f) => s + f.current_balance, 0) * 100
            ) / 100,
            monthlyTopUps:
              isCurrentMonth && target.entry_type === 'TOPUP'
                ? Math.max(0, Math.round((prev.kpis.monthlyTopUps - target.amount) * 100) / 100)
                : prev.kpis.monthlyTopUps,
            monthlyExpenses:
              isCurrentMonth && target.entry_type === 'EXPENSE'
                ? Math.max(0, Math.round((prev.kpis.monthlyExpenses - target.amount) * 100) / 100)
                : prev.kpis.monthlyExpenses,
          },
        }
      })
      toast.success('Entry deleted')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Total Cash Balance</span>
            <Wallet className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-foreground tabular-nums truncate">
            ₹{data.kpis.totalCashBalance.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Monthly Top-Ups</span>
            <ArrowDownLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums truncate">
            ₹{data.kpis.monthlyTopUps.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Monthly Expenses</span>
            <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-rose-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-rose-600 dark:text-rose-400 tabular-nums truncate">
            ₹{data.kpis.monthlyExpenses.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Active Cash Boxes</span>
            <Users className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-muted-foreground shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-foreground tabular-nums truncate">
            {data.kpis.activeFundsCount}
          </p>
        </div>
      </div>

      {/* Cash Boxes Selector + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedFundId('ALL')
              setPage(1)
            }}
            className={cn(
              'inline-flex items-center h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer',
              selectedFundId === 'ALL'
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-card text-muted-foreground border-border hover:text-foreground'
            )}
          >
            All Boxes ({data.funds.length})
          </button>

          {data.funds.map((fund) => {
            const isSelected = selectedFundId === fund.id
            return (
              <div
                key={fund.id}
                className={cn(
                  'inline-flex items-stretch h-8 rounded-lg border overflow-hidden transition-colors',
                  isSelected ? 'border-primary' : 'border-border'
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFundId(fund.id)
                    setPage(1)
                  }}
                  className={cn(
                    'inline-flex items-center px-3 text-xs font-semibold transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-card text-foreground hover:bg-muted/40'
                  )}
                >
                  {fund.name} • ₹{fund.current_balance.toLocaleString('en-IN')}
                </button>
                <button
                  type="button"
                  title="Edit cash box"
                  onClick={() => {
                    setEditingFund(fund)
                    setIsFundModalOpen(true)
                  }}
                  className={cn(
                    'inline-flex items-center justify-center px-2 border-l bg-card text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors cursor-pointer',
                    isSelected ? 'border-primary/40' : 'border-border'
                  )}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            )
          })}

          <Button
            type="button"
            variant="outline"
            className="h-8 text-xs px-3"
            onClick={() => {
              setEditingFund(null)
              setIsFundModalOpen(true)
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            New Cash Box
          </Button>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto h-8 text-xs px-3"
            disabled={data.funds.length === 0}
            onClick={() => {
              setEditingEntry(null)
              setTxDefaultType('TOPUP')
              setIsTxModalOpen(true)
            }}
          >
            <Plus className="h-4 w-4" />
            Top Up Cash
          </Button>
          <Button
            type="button"
            className="w-full sm:w-auto h-8 text-xs px-3 btn-primary-glow"
            disabled={data.funds.length === 0}
            onClick={() => {
              setEditingEntry(null)
              setTxDefaultType('EXPENSE')
              setIsTxModalOpen(true)
            }}
          >
            <Plus className="h-4 w-4" />
            <span className="sm:hidden">Petty Expense</span>
            <span className="hidden sm:inline">Record Petty Expense</span>
          </Button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-2.5 rounded-xl border border-border shadow-xs">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Search entries..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="inline-flex items-center h-9 p-1 rounded-lg bg-muted/40 border border-border/60 gap-1">
            {(['ALL', 'TOPUP', 'EXPENSE'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTypeFilter(t)
                  setPage(1)
                }}
                className={cn(
                  'inline-flex items-center h-full px-2.5 rounded-md text-xs font-semibold transition-all cursor-pointer',
                  typeFilter === t
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t === 'ALL' ? 'All' : t === 'TOPUP' ? 'Top-Ups' : 'Expenses'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-36">
            <DatePicker
              value={fromDate}
              displayFormat="DD MMM YYYY"
              placeholder="From date"
              className="!h-8 text-xs"
              onChange={(d) => {
                setFromDate(d || '')
                setPage(1)
              }}
            />
          </div>
          <div className="w-36">
            <DatePicker
              value={toDate}
              displayFormat="DD MMM YYYY"
              placeholder="To date"
              className="!h-8 text-xs"
              onChange={(d) => {
                setToDate(d || '')
                setPage(1)
              }}
            />
          </div>
        </div>
      </div>

      {/* Mobile Ledger Cards (< 768px) */}
      <div className="md:hidden rounded-xl border border-border bg-card divide-y divide-border shadow-xs overflow-hidden">
        {paginatedEntries.length === 0 ? (
          <div className="py-8 px-4 text-center text-xs text-muted-foreground leading-relaxed">
            {data.funds.length === 0
              ? 'Create a Petty Cash Box first to start recording cash movements.'
              : 'No petty cash entries found.'}
          </div>
        ) : (
          paginatedEntries.map((entry) => {
            const isInflow = entry.entry_type === 'TOPUP' || entry.entry_type === 'ADJUSTMENT'
            return (
              <div key={entry.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-foreground truncate">
                      {entry.description}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>{formatDate(entry.entry_date)}</span>
                      <span>•</span>
                      <span>{entry.fund_name || 'Cash Box'}</span>
                      {entry.recipient_name && (
                        <>
                          <span>•</span>
                          <span className="truncate">To: {entry.recipient_name}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div
                    className={cn(
                      'text-right font-mono text-sm font-bold whitespace-nowrap shrink-0',
                      isInflow
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    )}
                  >
                    {isInflow ? '+' : '-'}₹
                    {Number(entry.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    <div className="text-[10px] font-normal text-muted-foreground font-sans">
                      {PETTY_CASH_ENTRY_TYPE_LABELS[entry.entry_type]}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/60">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <Badge variant="outline" className="text-[10px] font-semibold uppercase">
                      {entry.category}
                    </Badge>
                    <Badge variant="outline" className="text-[10px] font-semibold uppercase">
                      {PETTY_CASH_PAYMENT_LABELS[entry.payment_method] || entry.payment_method}
                    </Badge>
                    {entry.voucher_number && (
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {entry.voucher_number}
                      </span>
                    )}
                  </div>
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => {
                        setEditingEntry(entry)
                        setIsTxModalOpen(true)
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="hover:text-destructive"
                      onClick={() => setDeleteTarget(entry)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Ledger Table (Desktop >= 768px) */}
      <div className="hidden md:block rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <Table>
          <TableHeader>
            <TableRow className="border-border">
              <TableHead className="text-xs font-semibold text-muted-foreground pl-5">Date</TableHead>
              <TableHead className="text-xs font-semibold text-muted-foreground">Cash Box</TableHead>
              <TableHead className="text-xs font-semibold text-muted-foreground">Voucher / Category</TableHead>
              <TableHead className="text-xs font-semibold text-muted-foreground">Description & Recipient</TableHead>
              <TableHead className="text-xs font-semibold text-muted-foreground">Mode</TableHead>
              <TableHead className="text-right text-xs font-semibold text-muted-foreground">Amount</TableHead>
              <TableHead className="text-right text-xs font-semibold text-muted-foreground pr-5">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedEntries.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  {data.funds.length === 0
                    ? 'Create a Petty Cash Box first to start recording cash movements.'
                    : 'No petty cash entries found.'}
                </TableCell>
              </TableRow>
            ) : (
              paginatedEntries.map((entry) => {
                const isInflow = entry.entry_type === 'TOPUP' || entry.entry_type === 'ADJUSTMENT'
                return (
                  <TableRow key={entry.id} className="border-border hover:bg-muted/30 transition-colors">
                    <TableCell className="text-xs text-muted-foreground pl-5 whitespace-nowrap">
                      {formatDate(entry.entry_date)}
                    </TableCell>
                    <TableCell className="text-xs font-medium text-foreground">
                      {entry.fund_name || 'Cash Box'}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px] font-semibold uppercase">
                          {entry.category}
                        </Badge>
                        {entry.voucher_number && (
                          <span className="text-[11px] font-mono text-muted-foreground">
                            {entry.voucher_number}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm font-medium text-foreground">{entry.description}</div>
                      {entry.recipient_name && (
                        <div className="text-xs text-muted-foreground">To: {entry.recipient_name}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px] font-semibold uppercase">
                        {PETTY_CASH_PAYMENT_LABELS[entry.payment_method] || entry.payment_method}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right font-mono font-bold whitespace-nowrap',
                        isInflow
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {isInflow ? '+' : '-'}₹
                      {Number(entry.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      <div className="text-[10px] font-normal text-muted-foreground">
                        {PETTY_CASH_ENTRY_TYPE_LABELS[entry.entry_type]}
                      </div>
                    </TableCell>
                    <TableCell className="text-right pr-5">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => {
                            setEditingEntry(entry)
                            setIsTxModalOpen(true)
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="hover:text-destructive"
                          onClick={() => setDeleteTarget(entry)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <Pagination
        total={filteredEntries.length}
        page={safePage}
        pageSize={ITEMS_PER_PAGE}
        onPageChange={setPage}
        itemLabel="entries"
      />

      <PettyCashFundModal
        open={isFundModalOpen}
        onOpenChange={setIsFundModalOpen}
        custodians={data.custodians}
        fundToEdit={editingFund}
        onSuccess={refresh}
      />

      <PettyCashTransactionModal
        open={isTxModalOpen}
        onOpenChange={setIsTxModalOpen}
        funds={data.funds}
        defaultFundId={selectedFundId !== 'ALL' ? selectedFundId : data.funds[0]?.id}
        defaultType={txDefaultType}
        entryToEdit={editingEntry}
        onSuccess={refresh}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title="Delete Petty Cash Entry"
        description={`Delete "${deleteTarget?.description}" (₹${Number(
          deleteTarget?.amount || 0
        ).toLocaleString('en-IN')})?`}
        confirmText="Delete"
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
