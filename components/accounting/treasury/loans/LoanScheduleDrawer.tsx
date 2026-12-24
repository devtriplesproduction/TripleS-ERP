'use client'

import { useState, useMemo } from 'react'
import { addMonths, format, parseISO } from 'date-fns'
import { Calendar, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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
import { deleteLoanRepaymentAction } from '@/lib/actions/accounting-loans'
import type { LoanRepayment, LoanWithStats } from '@/types/accounting-treasury'

interface LoanScheduleDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loan: LoanWithStats | null
  repayments: LoanRepayment[]
  onSuccess: () => void
}

const ITEMS_PER_PAGE = 10

export function LoanScheduleDrawer({
  open,
  onOpenChange,
  loan,
  repayments,
  onSuccess,
}: LoanScheduleDrawerProps) {
  const [viewMode, setViewMode] = useState<'history' | 'schedule'>('history')
  const [page, setPage] = useState(1)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const loanRepayments = useMemo(() => {
    if (!loan) return []
    return repayments.filter((r) => r.loan_id === loan.id)
  }, [repayments, loan])

  const amortizationRows = useMemo(() => {
    if (!loan) return []
    const rows: Array<{
      installment: number
      dueDate: string
      emi: number
      principal: number
      interest: number
      balance: number
    }> = []

    let balance = loan.principal_amount
    const r = loan.interest_rate_annual / 12 / 100
    const emi = loan.emi_amount > 0 ? loan.emi_amount : balance / loan.tenure_months
    const baseDate = (() => {
      try {
        const d = parseISO(loan.start_date)
        return isNaN(d.getTime()) ? new Date() : d
      } catch {
        return new Date()
      }
    })()

    for (let i = 1; i <= loan.tenure_months && balance > 0.01; i++) {
      const interest =
        loan.interest_type === 'FLAT'
          ? Math.round(loan.principal_amount * r * 100) / 100
          : Math.round(balance * r * 100) / 100
      const principalPart = Math.min(balance, Math.max(0, Math.round((emi - interest) * 100) / 100))
      balance = Math.max(0, Math.round((balance - principalPart) * 100) / 100)
      rows.push({
        installment: i,
        dueDate: format(addMonths(baseDate, i), 'MMM dd, yyyy'),
        emi: Math.round((principalPart + interest) * 100) / 100,
        principal: principalPart,
        interest,
        balance,
      })
    }
    return rows
  }, [loan])

  if (!loan) return null

  const activeRows = viewMode === 'history' ? loanRepayments : amortizationRows
  const totalPages = Math.max(1, Math.ceil(activeRows.length / ITEMS_PER_PAGE))
  const safePage = Math.min(page, totalPages)
  const sliceStart = (safePage - 1) * ITEMS_PER_PAGE

  const handleConfirmDelete = async () => {
    if (!deleteId) return
    setIsDeleting(true)
    try {
      const res = await deleteLoanRepaymentAction(deleteId)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete repayment')
        return
      }
      toast.success('Repayment deleted')
      setDeleteId(null)
      onSuccess()
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          overlayClassName="!backdrop-blur-none data-closed:!animate-none"
          className="max-w-2xl sm:max-w-3xl bg-card border-border text-foreground rounded-2xl !p-0 flex flex-col max-h-[88dvh] overflow-hidden shadow-2xl data-closed:!animate-none"
        >
          <DialogHeader className="!static shrink-0 px-5 sm:px-6 py-4 border-b border-border/60">
            <div className="flex items-center gap-3 pr-8">
              <div className="w-9 h-9 rounded-xl bg-muted/60 border border-border flex items-center justify-center shrink-0">
                <Calendar className="h-4 w-4 text-primary" />
              </div>
              <DialogTitle className="text-lg font-bold">{loan.loan_name}</DialogTitle>
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 custom-scrollbar">
            <div className="inline-flex items-center p-1 rounded-xl bg-muted/40 border border-border/60 gap-1">
              <button
                type="button"
                onClick={() => {
                  setViewMode('history')
                  setPage(1)
                }}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                  viewMode === 'history'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Paid Installments ({loanRepayments.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('schedule')
                  setPage(1)
                }}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                  viewMode === 'schedule'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Amortization Schedule ({amortizationRows.length})
              </button>
            </div>

            {viewMode === 'history' ? (
              <div className="rounded-xl border border-border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border">
                      <TableHead className="text-xs text-muted-foreground pl-4">#</TableHead>
                      <TableHead className="text-xs text-muted-foreground">Date</TableHead>
                      <TableHead className="text-right text-xs text-muted-foreground">Principal</TableHead>
                      <TableHead className="text-right text-xs text-muted-foreground">Interest</TableHead>
                      <TableHead className="text-right text-xs text-muted-foreground">Total Paid</TableHead>
                      <TableHead className="text-right text-xs text-muted-foreground pr-4" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loanRepayments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-20 text-center text-xs text-muted-foreground">
                          No repayments recorded yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      loanRepayments
                        .slice(sliceStart, sliceStart + ITEMS_PER_PAGE)
                        .map((r) => (
                          <TableRow key={r.id} className="border-border">
                            <TableCell className="pl-4 text-xs font-mono">
                              #{r.installment_number}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {r.payment_date}
                              {r.reference_number && (
                                <Badge variant="outline" className="ml-2 text-[10px]">
                                  {r.reference_number}
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs">
                              ₹{r.principal_component.toLocaleString('en-IN')}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs text-muted-foreground">
                              ₹{r.interest_component.toLocaleString('en-IN')}
                            </TableCell>
                            <TableCell className="text-right font-mono font-semibold text-xs">
                              ₹{r.amount_paid.toLocaleString('en-IN')}
                            </TableCell>
                            <TableCell className="text-right pr-4">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                className="hover:text-destructive"
                                onClick={() => setDeleteId(r.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                    )}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="rounded-xl border border-border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border">
                      <TableHead className="text-xs text-muted-foreground pl-4">Inst #</TableHead>
                      <TableHead className="text-xs text-muted-foreground">Due Date</TableHead>
                      <TableHead className="text-right text-xs text-muted-foreground">EMI</TableHead>
                      <TableHead className="text-right text-xs text-muted-foreground">Principal</TableHead>
                      <TableHead className="text-right text-xs text-muted-foreground">Interest</TableHead>
                      <TableHead className="text-right text-xs text-muted-foreground pr-4">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {amortizationRows
                      .slice(sliceStart, sliceStart + ITEMS_PER_PAGE)
                      .map((row) => (
                        <TableRow key={row.installment} className="border-border">
                          <TableCell className="pl-4 text-xs font-mono">
                            {row.installment}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {row.dueDate}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold">
                            ₹{row.emi.toLocaleString('en-IN')}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            ₹{row.principal.toLocaleString('en-IN')}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground">
                            ₹{row.interest.toLocaleString('en-IN')}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs pr-4">
                            ₹{row.balance.toLocaleString('en-IN')}
                          </TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </div>
            )}

            <Pagination
              total={activeRows.length}
              page={safePage}
              pageSize={ITEMS_PER_PAGE}
              onPageChange={setPage}
              itemLabel={viewMode === 'history' ? 'repayments' : 'installments'}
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

      <ConfirmModal
        open={Boolean(deleteId)}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title="Delete Repayment"
        description="Remove this repayment record and recalculate outstanding principal?"
        confirmText="Delete"
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </>
  )
}
