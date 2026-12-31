'use client'

import { useMemo } from 'react'
import { format, parseISO } from 'date-fns'
import { Pencil, Trash2, Plane, Building2, UtensilsCrossed, Package } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  CAMPAIGN_CATEGORY_LABELS,
  CAMPAIGN_PAYMENT_METHOD_LABELS,
  type AccountingCampaignExpense,
  type CampaignCategoryBreakdown,
  type CampaignExpenseCategory,
} from '@/types/accounting-campaigns'

interface CategoryOverviewModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  category: CampaignExpenseCategory | null
  breakdown?: CampaignCategoryBreakdown | null
  expenses: AccountingCampaignExpense[]
  onEditExpense: (expense: AccountingCampaignExpense) => void
  onDeleteExpense: (expense: AccountingCampaignExpense) => void
}

const CATEGORY_ICON_MAP: Record<
  CampaignExpenseCategory,
  { icon: typeof Plane; iconClass: string; bgClass: string; barClass: string }
> = {
  TRAVEL: {
    icon: Plane,
    iconClass: 'text-sky-600/85 dark:text-sky-300/80',
    bgClass: 'bg-sky-500/8 border-sky-500/20',
    barClass: 'bg-sky-500/70',
  },
  ACCOMMODATION: {
    icon: Building2,
    iconClass: 'text-violet-600/85 dark:text-violet-300/80',
    bgClass: 'bg-violet-500/8 border-violet-500/20',
    barClass: 'bg-violet-500/70',
  },
  FOOD: {
    icon: UtensilsCrossed,
    iconClass: 'text-amber-600/85 dark:text-amber-300/80',
    bgClass: 'bg-amber-500/8 border-amber-500/20',
    barClass: 'bg-amber-500/70',
  },
  OTHER: {
    icon: Package,
    iconClass: 'text-emerald-600/85 dark:text-emerald-300/80',
    bgClass: 'bg-emerald-500/8 border-emerald-500/20',
    barClass: 'bg-emerald-500/70',
  },
}

const PAYMENT_BADGE_MAP: Record<string, string> = {
  ONLINE: 'bg-indigo-500/8 text-indigo-600/85 dark:text-indigo-300/80 border-indigo-500/20',
  CASH: 'bg-emerald-500/8 text-emerald-600/85 dark:text-emerald-300/80 border-emerald-500/20',
  UPI: 'bg-cyan-500/8 text-cyan-600/85 dark:text-cyan-300/80 border-cyan-500/20',
  CARD: 'bg-purple-500/8 text-purple-600/85 dark:text-purple-300/80 border-purple-500/20',
  BANK_TRANSFER: 'bg-blue-500/8 text-blue-600/85 dark:text-blue-300/80 border-blue-500/20',
}

function formatShortDate(dateStr: string): string {
  try {
    const parsed = parseISO(dateStr)
    if (isNaN(parsed.getTime())) return dateStr
    return format(parsed, 'MMM d')
  } catch {
    return dateStr
  }
}

export function CategoryOverviewModal({
  open,
  onOpenChange,
  category,
  breakdown,
  expenses,
  onEditExpense,
  onDeleteExpense,
}: CategoryOverviewModalProps) {
  const filteredExpenses = useMemo(() => {
    if (!category) return []
    return expenses.filter((e) => e.category === category)
  }, [expenses, category])

  if (!category || !breakdown) return null

  const meta = CATEGORY_ICON_MAP[category]
  const Icon = meta.icon
  const hasLimit = breakdown.allocated > 0
  const isOver = hasLimit && breakdown.spent > breakdown.allocated
  const progressPct = hasLimit
    ? Math.min(100, Math.round((breakdown.spent / breakdown.allocated) * 100))
    : 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[88dvh] flex flex-col bg-card border-border rounded-2xl gap-4 p-5 sm:p-6">
        <DialogHeader className="!static !pb-0">
          <div className="flex items-center gap-3 pr-8">
            <div
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
                meta.bgClass
              )}
            >
              <Icon className={cn('h-5 w-5', meta.iconClass)} />
            </div>
            <div>
              <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                Category Overview
              </p>
              <DialogTitle className="text-xl font-bold">
                {CAMPAIGN_CATEGORY_LABELS[category]}
              </DialogTitle>
            </div>
          </div>
        </DialogHeader>

        {/* 3 Metric Boxes */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-xl border border-border bg-muted/20 p-2.5 sm:p-3.5 space-y-1 min-w-0">
            <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
              Allocated
            </p>
            <p className="text-base sm:text-lg font-bold font-mono text-foreground tabular-nums truncate">
              {hasLimit ? `₹${breakdown.allocated.toLocaleString('en-IN')}` : 'No limit set'}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-2.5 sm:p-3.5 space-y-1.5 min-w-0">
            <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
              Consumed
            </p>
            <p className="text-base sm:text-lg font-bold font-mono text-primary tabular-nums truncate">
              ₹{breakdown.spent.toLocaleString('en-IN')}
            </p>
            {hasLimit && (
              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className={cn(
                    'h-full rounded-full transition-all',
                    isOver ? 'bg-rose-500/75' : meta.barClass
                  )}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>

          <div className="col-span-2 sm:col-span-1 flex items-center justify-between sm:block rounded-xl border border-border bg-muted/20 px-3 py-2.5 sm:p-3.5 sm:space-y-1 min-w-0">
            <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
              Available
            </p>
            <p
              className={cn(
                'text-base sm:text-lg font-bold font-mono tabular-nums',
                !hasLimit
                  ? 'text-muted-foreground'
                  : breakdown.remaining >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {hasLimit
                ? `${breakdown.remaining < 0 ? '-' : ''}₹${Math.abs(
                    breakdown.remaining
                  ).toLocaleString('en-IN')}`
                : '—'}
            </p>
          </div>
        </div>

        {/* Transaction History */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2">
            <span className={cn('h-3.5 w-0.5 rounded-full', meta.barClass)} />
            <h3 className="text-xs font-bold tracking-wider text-foreground uppercase">
              Transaction History
            </h3>
          </div>
          <span className="text-xs text-muted-foreground">
            {filteredExpenses.length} {filteredExpenses.length === 1 ? 'Entry' : 'Entries'}
          </span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto rounded-xl border border-border bg-background/40">
          {/* Mobile List (< 640px) */}
          <div className="sm:hidden divide-y divide-border">
            {filteredExpenses.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No expenses recorded in this category yet.
              </div>
            ) : (
              filteredExpenses.map((exp) => (
                <div key={exp.id} className="p-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground break-words min-w-0 flex-1">
                      {exp.description}
                    </span>
                    <span className="text-xs font-mono font-bold text-foreground whitespace-nowrap shrink-0">
                      ₹{Number(exp.amount).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                        {formatShortDate(exp.expense_date)}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[9px] font-semibold uppercase px-1.5 py-0',
                          PAYMENT_BADGE_MAP[exp.payment_method] || 'bg-muted text-muted-foreground border-border'
                        )}
                      >
                        {CAMPAIGN_PAYMENT_METHOD_LABELS[exp.payment_method] || exp.payment_method}
                      </Badge>
                    </div>
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        title="Edit expense"
                        onClick={() => onEditExpense(exp)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        title="Delete expense"
                        className="hover:text-destructive"
                        onClick={() => onDeleteExpense(exp)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <Table className="hidden sm:table">
            <TableHeader>
              <TableRow className="border-border">
                <TableHead className="text-[11px] font-semibold text-muted-foreground pl-4">
                  Date
                </TableHead>
                <TableHead className="text-[11px] font-semibold text-muted-foreground">
                  Description
                </TableHead>
                <TableHead className="text-[11px] font-semibold text-muted-foreground">
                  Method
                </TableHead>
                <TableHead className="text-right text-[11px] font-semibold text-muted-foreground">
                  Amount
                </TableHead>
                <TableHead className="text-right text-[11px] font-semibold text-muted-foreground pr-4">
                  Action
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredExpenses.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center text-xs text-muted-foreground">
                    No expenses recorded in this category yet.
                  </TableCell>
                </TableRow>
              ) : (
                filteredExpenses.map((exp) => (
                  <TableRow key={exp.id} className="border-border hover:bg-muted/30">
                    <TableCell className="text-xs text-muted-foreground pl-4 whitespace-nowrap">
                      {formatShortDate(exp.expense_date)}
                    </TableCell>
                    <TableCell className="text-sm font-medium text-foreground">
                      {exp.description}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-semibold uppercase',
                          PAYMENT_BADGE_MAP[exp.payment_method] || 'bg-muted text-muted-foreground border-border'
                        )}
                      >
                        {CAMPAIGN_PAYMENT_METHOD_LABELS[exp.payment_method] || exp.payment_method}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold text-foreground whitespace-nowrap">
                      ₹{Number(exp.amount).toLocaleString('en-IN')}
                    </TableCell>
                    <TableCell className="text-right pr-4">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          title="Edit expense"
                          onClick={() => onEditExpense(exp)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          title="Delete expense"
                          className="hover:text-destructive"
                          onClick={() => onDeleteExpense(exp)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  )
}
