'use client'

import { useState, useMemo } from 'react'
import { format, parseISO } from 'date-fns'
import {
  Landmark,
  Calendar,
  CheckCircle2,
  Percent,
  Plus,
  Pencil,
  Trash2,
  IndianRupee,
  ListChecks,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { LoanFormModal } from './LoanFormModal'
import { LoanRepaymentModal } from './LoanRepaymentModal'
import { LoanScheduleDrawer } from './LoanScheduleDrawer'
import { getLoansDataAction, deleteLoanAction } from '@/lib/actions/accounting-loans'
import {
  LOAN_TYPE_LABELS,
  type LoanDirection,
  type LoansPayload,
  type LoanWithStats,
} from '@/types/accounting-treasury'

interface LoansTabProps {
  initialData: LoansPayload
}

function formatDate(d?: string | null): string {
  if (!d) return '—'
  try {
    const parsed = parseISO(d)
    return isNaN(parsed.getTime()) ? d : format(parsed, 'MMM dd, yyyy')
  } catch {
    return d
  }
}

export function LoansTab({ initialData }: LoansTabProps) {
  const [data, setData] = useState<LoansPayload>(initialData)
  const [directionFilter, setDirectionFilter] = useState<'ALL' | LoanDirection>('ALL')
  const [isLoanModalOpen, setIsLoanModalOpen] = useState(false)
  const [editingLoan, setEditingLoan] = useState<LoanWithStats | null>(null)
  const [repaymentLoan, setRepaymentLoan] = useState<LoanWithStats | null>(null)
  const [scheduleLoan, setScheduleLoan] = useState<LoanWithStats | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<LoanWithStats | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const refresh = async () => {
    const res = await getLoansDataAction()
    if (res.success && res.data) {
      setData(res.data)
    }
  }

  const filteredLoans = useMemo(() => {
    if (directionFilter === 'ALL') return data.loans
    return data.loans.filter((l) => l.loan_direction === directionFilter)
  }, [data.loans, directionFilter])

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setIsDeleting(true)
    try {
      const res = await deleteLoanAction(target.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete loan')
        return
      }
      setDeleteTarget(null)
      setData((prev) => {
        const nextLoans = prev.loans.filter((l) => l.id !== target.id)
        const nextRepayments = prev.repayments.filter((r) => r.loan_id !== target.id)
        return {
          loans: nextLoans,
          repayments: nextRepayments,
          kpis: {
            totalOutstandingPrincipal: Math.round(
              nextLoans
                .filter((l) => l.status === 'ACTIVE')
                .reduce((s, l) => s + l.outstanding_principal, 0) * 100
            ) / 100,
            monthlyEmiCommitment: Math.round(
              nextLoans
                .filter((l) => l.status === 'ACTIVE' && l.loan_direction === 'BORROWED')
                .reduce((s, l) => s + l.emi_amount, 0) * 100
            ) / 100,
            totalPrincipalRepaid: Math.round(
              nextLoans.reduce((s, l) => s + l.principal_repaid, 0) * 100
            ) / 100,
            totalInterestPaid: Math.round(
              nextLoans.reduce((s, l) => s + l.interest_paid, 0) * 100
            ) / 100,
          },
        }
      })
      toast.success('Loan deleted')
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
            <span className="truncate">Principal Balance</span>
            <Landmark className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-foreground tabular-nums truncate">
            ₹{data.kpis.totalOutstandingPrincipal.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Monthly EMI</span>
            <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-amber-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-amber-600 dark:text-amber-400 tabular-nums truncate">
            ₹{data.kpis.monthlyEmiCommitment.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Principal Repaid</span>
            <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums truncate">
            ₹{data.kpis.totalPrincipalRepaid.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Total Interest Paid</span>
            <Percent className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-rose-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-rose-600 dark:text-rose-400 tabular-nums truncate">
            ₹{data.kpis.totalInterestPaid.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Filter & Add Loan */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex w-full sm:w-auto overflow-x-auto no-scrollbar items-center min-h-9 p-1 rounded-lg bg-muted/40 border border-border/60 gap-1">
          {(
            [
              { key: 'ALL', label: `All Loans (${data.loans.length})` },
              {
                key: 'BORROWED',
                label: `Loans Taken (${
                  data.loans.filter((l) => l.loan_direction === 'BORROWED').length
                })`,
              },
              {
                key: 'LENT',
                label: `Loans Given (${
                  data.loans.filter((l) => l.loan_direction === 'LENT').length
                })`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setDirectionFilter(tab.key)}
              className={cn(
                'shrink-0 inline-flex items-center h-7 px-2.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                directionFilter === tab.key
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Button
          type="button"
          className="w-full sm:w-auto h-9 sm:h-8 text-xs px-3 btn-primary-glow"
          onClick={() => {
            setEditingLoan(null)
            setIsLoanModalOpen(true)
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          Add Loan
        </Button>
      </div>

      {/* Loan Cards Grid */}
      {filteredLoans.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground bg-card rounded-xl border border-border border-dashed">
          <p className="text-sm">No loans recorded yet.</p>
          <Button
            type="button"
            variant="link"
            onClick={() => {
              setEditingLoan(null)
              setIsLoanModalOpen(true)
            }}
          >
            Add your first loan
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredLoans.map((loan) => (
            <div
              key={loan.id}
              className="bg-card border border-border rounded-xl p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-foreground truncate">{loan.loan_name}</h3>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {loan.lender_or_party} • {LOAN_TYPE_LABELS[loan.loan_type]}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] font-bold uppercase shrink-0 mr-1',
                      loan.status === 'ACTIVE'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                        : 'bg-muted text-muted-foreground border-border'
                    )}
                  >
                    {loan.status}
                  </Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    title="Edit loan"
                    onClick={() => {
                      setEditingLoan(loan)
                      setIsLoanModalOpen(true)
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    title="Delete loan"
                    className="hover:text-destructive"
                    onClick={() => setDeleteTarget(loan)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-border/50 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Principal</span>
                  <span className="font-mono font-bold text-foreground">
                    ₹{loan.principal_amount.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Remaining Balance</span>
                  <span className="font-mono font-bold text-primary">
                    ₹{loan.outstanding_principal.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${loan.progress_percent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{loan.progress_percent}% repaid</span>
                    <span>
                      {loan.interest_rate_annual}% p.a. • EMI ₹
                      {loan.emi_amount.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Next EMI Due</span>
                  <span className="text-foreground font-medium">
                    {formatDate(loan.next_due_date)}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-border/50 flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-3 text-xs flex-1"
                  onClick={() => setScheduleLoan(loan)}
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  Schedule
                </Button>
                {loan.status === 'ACTIVE' && (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 px-3 text-xs flex-1"
                    onClick={() => setRepaymentLoan(loan)}
                  >
                    <IndianRupee className="h-3.5 w-3.5" />
                    Record EMI
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <LoanFormModal
        open={isLoanModalOpen}
        onOpenChange={setIsLoanModalOpen}
        loanToEdit={editingLoan}
        onSuccess={refresh}
      />

      <LoanRepaymentModal
        open={Boolean(repaymentLoan)}
        onOpenChange={(o) => !o && setRepaymentLoan(null)}
        loan={repaymentLoan}
        onSuccess={refresh}
      />

      <LoanScheduleDrawer
        open={Boolean(scheduleLoan)}
        onOpenChange={(o) => !o && setScheduleLoan(null)}
        loan={scheduleLoan}
        repayments={data.repayments}
        onSuccess={refresh}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Loan"
        description={`Delete "${deleteTarget?.loan_name}" and all its repayment history?`}
        confirmText="Delete"
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
