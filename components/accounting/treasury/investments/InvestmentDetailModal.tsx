'use client'

import { useState, useMemo } from 'react'
import { TrendingUp, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Pagination } from '@/components/ui/pagination'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  INVESTMENT_TX_TYPE_LABELS,
  INVESTMENT_TYPE_LABELS,
  type InvestmentTransaction,
  type InvestmentWithStats,
} from '@/types/accounting-treasury'

interface InvestmentDetailModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  investment: InvestmentWithStats | null
  transactions: InvestmentTransaction[]
  onLogActivity: (inv: InvestmentWithStats) => void
}

const ITEMS_PER_PAGE = 10

export function InvestmentDetailModal({
  open,
  onOpenChange,
  investment,
  transactions,
  onLogActivity,
}: InvestmentDetailModalProps) {
  const [page, setPage] = useState(1)

  const invTxs = useMemo(() => {
    if (!investment) return []
    return transactions.filter((t) => t.investment_id === investment.id)
  }, [transactions, investment])

  if (!investment) return null

  const totalPages = Math.max(1, Math.ceil(invTxs.length / ITEMS_PER_PAGE))
  const safePage = Math.min(page, totalPages)
  const paginated = invTxs.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="!backdrop-blur-none data-closed:!animate-none"
        className="max-w-2xl sm:max-w-3xl bg-card border-border text-foreground rounded-2xl !p-0 flex flex-col max-h-[88dvh] overflow-hidden shadow-2xl data-closed:!animate-none"
      >
        <DialogHeader className="!static shrink-0 px-5 sm:px-6 py-4 border-b border-border/60">
          <div className="flex items-center gap-3 pr-8">
            <div className="w-9 h-9 rounded-xl bg-muted/60 border border-border flex items-center justify-center shrink-0">
              <TrendingUp className="h-4 w-4 text-primary" />
            </div>
            <DialogTitle className="text-lg font-bold">{investment.name}</DialogTitle>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 custom-scrollbar">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-xl border border-border bg-muted/20 p-2.5 sm:p-3.5 space-y-1 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground truncate">
                Invested Capital
              </p>
              <p className="text-base sm:text-lg font-bold font-mono truncate">
                ₹{investment.invested_amount.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-muted/20 p-2.5 sm:p-3.5 space-y-1 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground truncate">
                Current Value
              </p>
              <p className="text-base sm:text-lg font-bold font-mono text-primary truncate">
                ₹{investment.current_value.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 flex items-center justify-between sm:block rounded-xl border border-border bg-muted/20 px-3 py-2.5 sm:p-3.5 sm:space-y-1 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Gain / Loss
              </p>
              <p
                className={cn(
                  'text-base sm:text-lg font-bold font-mono',
                  investment.gain_loss >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                )}
              >
                {investment.gain_loss >= 0 ? '+' : '-'}₹
                {Math.abs(investment.gain_loss).toLocaleString('en-IN')} (
                {investment.gain_loss_percent}%)
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
              Activity History ({invTxs.length})
            </h3>
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              onClick={() => onLogActivity(investment)}
            >
              <Plus className="h-3.5 w-3.5" />
              Log Activity
            </Button>
          </div>

          <div className="rounded-xl border border-border overflow-hidden">
            {/* Mobile Activity List (< 640px) */}
            <div className="sm:hidden divide-y divide-border">
              {paginated.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  No transactions recorded yet.
                </div>
              ) : (
                paginated.map((tx) => (
                  <div key={tx.id} className="p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="text-[10px] font-semibold">
                        {INVESTMENT_TX_TYPE_LABELS[tx.tx_type]}
                      </Badge>
                      <span className="font-mono text-xs font-bold text-foreground">
                        ₹{tx.amount.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span className="truncate">{tx.notes || '—'}</span>
                      <span className="shrink-0">{tx.tx_date}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <Table className="hidden sm:table">
              <TableHeader>
                <TableRow className="border-border">
                  <TableHead className="text-xs text-muted-foreground pl-4">Date</TableHead>
                  <TableHead className="text-xs text-muted-foreground">Activity</TableHead>
                  <TableHead className="text-xs text-muted-foreground">Notes</TableHead>
                  <TableHead className="text-right text-xs text-muted-foreground pr-4">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginated.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="h-20 text-center text-xs text-muted-foreground">
                      No transactions recorded yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  paginated.map((tx) => (
                    <TableRow key={tx.id} className="border-border">
                      <TableCell className="pl-4 text-xs text-muted-foreground whitespace-nowrap">
                        {tx.tx_date}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px] font-semibold">
                          {INVESTMENT_TX_TYPE_LABELS[tx.tx_type]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {tx.notes || '—'}
                      </TableCell>
                      <TableCell className="text-right pr-4 font-mono text-xs font-semibold">
                        ₹{tx.amount.toLocaleString('en-IN')}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <Pagination
            total={invTxs.length}
            page={safePage}
            pageSize={ITEMS_PER_PAGE}
            onPageChange={setPage}
            itemLabel="activities"
          />
        </div>

        <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/20 flex items-center justify-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            className="h-9"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
