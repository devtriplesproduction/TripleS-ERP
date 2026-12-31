'use client'

import { useState, useMemo } from 'react'
import { differenceInDays, format, parseISO } from 'date-fns'
import {
  TrendingUp,
  Briefcase,
  Coins,
  Plus,
  Pencil,
  Trash2,
  Eye,
  Activity,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { InvestmentFormModal } from './InvestmentFormModal'
import { InvestmentActivityModal } from './InvestmentActivityModal'
import { InvestmentDetailModal } from './InvestmentDetailModal'
import {
  getInvestmentsDataAction,
  deleteInvestmentAction,
} from '@/lib/actions/accounting-investments'
import {
  INVESTMENT_TYPE_LABELS,
  type InvestmentsPayload,
  type InvestmentWithStats,
} from '@/types/accounting-treasury'

interface InvestmentsTabProps {
  initialData: InvestmentsPayload
}

function getMaturityBadge(maturityDate?: string | null): string | null {
  if (!maturityDate) return null
  try {
    const d = parseISO(maturityDate)
    if (isNaN(d.getTime())) return null
    const days = differenceInDays(d, new Date())
    if (days < 0) return `Matured (${format(d, 'MMM dd, yyyy')})`
    if (days <= 30) return `Matures in ${days}d`
    return `Matures ${format(d, 'MMM dd, yyyy')}`
  } catch {
    return null
  }
}

function getInvestmentTypeBadgeLabel(inv: InvestmentWithStats): string {
  const p = (inv.platform_or_institution || '').toLowerCase()
  if (p.includes('monthly') || p.includes('sip')) return 'Monthly (SIP)'
  if (p.includes('lumpsum')) return 'Lumpsum'
  if (p.includes('one-time') || p.includes('one time')) return 'One-Time'
  return INVESTMENT_TYPE_LABELS[inv.investment_type]
}

export function InvestmentsTab({ initialData }: InvestmentsTabProps) {
  const [data, setData] = useState<InvestmentsPayload>(initialData)
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'MATURED' | 'REDEEMED'>('ALL')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingInv, setEditingInv] = useState<InvestmentWithStats | null>(null)
  const [activityInv, setActivityInv] = useState<InvestmentWithStats | null>(null)
  const [detailInv, setDetailInv] = useState<InvestmentWithStats | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<InvestmentWithStats | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const refresh = async () => {
    const res = await getInvestmentsDataAction()
    if (res.success && res.data) {
      setData(res.data)
      if (detailInv) {
        const updated = res.data.investments.find((i) => i.id === detailInv.id) || null
        setDetailInv(updated)
      }
    }
  }

  const filteredInvestments = useMemo(() => {
    if (statusFilter === 'ALL') return data.investments
    return data.investments.filter((i) => i.status === statusFilter)
  }, [data.investments, statusFilter])

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setIsDeleting(true)
    try {
      const res = await deleteInvestmentAction(target.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete investment')
        return
      }
      setDeleteTarget(null)
      setData((prev) => {
        const nextInvestments = prev.investments.filter((i) => i.id !== target.id)
        const nextTransactions = prev.transactions.filter((t) => t.investment_id !== target.id)
        const totalInvested = nextInvestments.reduce((s, i) => s + i.invested_amount, 0)
        const currentValue = nextInvestments.reduce((s, i) => s + i.current_value, 0)
        const gainLoss = Math.round((currentValue - totalInvested) * 100) / 100
        return {
          investments: nextInvestments,
          transactions: nextTransactions,
          kpis: {
            totalInvestedCapital: Math.round(totalInvested * 100) / 100,
            currentPortfolioValue: Math.round(currentValue * 100) / 100,
            totalGainLoss: gainLoss,
            totalGainLossPercent:
              totalInvested > 0 ? Math.round((gainLoss / totalInvested) * 1000) / 10 : 0,
            totalDividendsInterest: Math.round(
              nextInvestments.reduce((s, i) => s + i.dividend_interest_earned, 0) * 100
            ) / 100,
          },
        }
      })
      toast.success('Investment deleted')
    } finally {
      setIsDeleting(false)
    }
  }

  const isPortfolioPositive = data.kpis.totalGainLoss >= 0

  return (
    <div className="space-y-6">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Invested Capital</span>
            <Briefcase className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-foreground tabular-nums truncate">
            ₹{data.kpis.totalInvestedCapital.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Portfolio Value</span>
            <TrendingUp className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-foreground tabular-nums truncate">
            ₹{data.kpis.currentPortfolioValue.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Total Gain / Loss</span>
            <TrendingUp
              className={cn(
                'h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0',
                isPortfolioPositive ? 'text-emerald-500' : 'text-rose-500'
              )}
            />
          </div>
          <p
            className={cn(
              'text-lg sm:text-2xl font-extrabold font-mono tabular-nums truncate',
              isPortfolioPositive
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            )}
          >
            {isPortfolioPositive ? '+' : '-'}₹
            {Math.abs(data.kpis.totalGainLoss).toLocaleString('en-IN')}
            <span className="text-[10px] sm:text-xs font-semibold ml-1">
              ({isPortfolioPositive ? '+' : ''}
              {data.kpis.totalGainLossPercent}%)
            </span>
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 sm:p-4 shadow-xs space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">Dividends &amp; Interest</span>
            <Coins className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums truncate">
            ₹{data.kpis.totalDividendsInterest.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Filter & Add Investment */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex w-full sm:w-auto overflow-x-auto no-scrollbar items-center min-h-9 p-1 rounded-lg bg-muted/40 border border-border/60 gap-1">
          {(['ALL', 'ACTIVE', 'MATURED', 'REDEEMED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={cn(
                'shrink-0 inline-flex items-center h-7 px-2.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                statusFilter === st
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {st === 'ALL'
                ? `All (${data.investments.length})`
                : st === 'ACTIVE'
                  ? `Active (${data.investments.filter((i) => i.status === 'ACTIVE').length})`
                  : st === 'MATURED'
                    ? `Matured (${data.investments.filter((i) => i.status === 'MATURED').length})`
                    : `Redeemed (${data.investments.filter((i) => i.status === 'REDEEMED').length})`}
            </button>
          ))}
        </div>

        <Button
          type="button"
          className="w-full sm:w-auto h-9 sm:h-8 text-xs px-3 btn-primary-glow"
          onClick={() => {
            setEditingInv(null)
            setIsFormOpen(true)
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          Add Investment
        </Button>
      </div>

      {/* Portfolio Grid */}
      {filteredInvestments.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground bg-card rounded-xl border border-border border-dashed">
          <p className="text-sm">No investments recorded yet.</p>
          <Button
            type="button"
            variant="link"
            onClick={() => {
              setEditingInv(null)
              setIsFormOpen(true)
            }}
          >
            Add your first investment
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredInvestments.map((inv) => {
            const isGain = inv.gain_loss >= 0
            const maturityLabel = getMaturityBadge(inv.maturity_date)

            return (
              <div
                key={inv.id}
                className="bg-card border border-border rounded-xl p-5 shadow-xs flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-foreground truncate">{inv.name}</h3>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {inv.platform_or_institution}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge variant="outline" className="text-[10px] font-semibold">
                      {getInvestmentTypeBadgeLabel(inv)}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] font-bold uppercase',
                        inv.status === 'ACTIVE'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                          : 'bg-muted text-muted-foreground border-border'
                      )}
                    >
                      {inv.status}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-border/50 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Invested</span>
                    <span className="font-mono font-bold text-foreground">
                      ₹{inv.invested_amount.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Current Value</span>
                    <span className="font-mono font-bold text-primary">
                      ₹{inv.current_value.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Gain / Loss</span>
                    <span
                      className={cn(
                        'font-mono font-bold',
                        isGain
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {isGain ? '+' : '-'}₹{Math.abs(inv.gain_loss).toLocaleString('en-IN')} (
                      {isGain ? '+' : ''}
                      {inv.gain_loss_percent}%)
                    </span>
                  </div>
                  {maturityLabel && (
                    <div className="pt-1">
                      <Badge variant="outline" className="text-[10px] text-muted-foreground">
                        {maturityLabel}
                      </Badge>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-border/50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => setDetailInv(inv)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      History
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => setActivityInv(inv)}
                    >
                      <Activity className="h-3.5 w-3.5" />
                      Activity
                    </Button>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => {
                        setEditingInv(inv)
                        setIsFormOpen(true)
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="hover:text-destructive"
                      onClick={() => setDeleteTarget(inv)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <InvestmentFormModal
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        investmentToEdit={editingInv}
        onSuccess={refresh}
      />

      <InvestmentActivityModal
        open={Boolean(activityInv)}
        onOpenChange={(o) => !o && setActivityInv(null)}
        investment={activityInv}
        onSuccess={refresh}
      />

      <InvestmentDetailModal
        open={Boolean(detailInv)}
        onOpenChange={(o) => !o && setDetailInv(null)}
        investment={detailInv}
        transactions={data.transactions}
        onLogActivity={(inv) => setActivityInv(inv)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Investment"
        description={`Delete "${deleteTarget?.name}" and its transaction history?`}
        confirmText="Delete"
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
