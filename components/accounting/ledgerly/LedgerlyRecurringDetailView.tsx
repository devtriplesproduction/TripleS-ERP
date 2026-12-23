'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Clock,
  History,
  Plus,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  Package,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import { format, parseISO, subDays, addMonths } from 'date-fns'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  getRetainerContractById,
  addRetainerPriceVersionAction,
  toggleRetainerBillingRecordStatusAction,
  toggleRetainerMilestoneStatusAction,
  toggleRetainerStatusAction,
  payRetainerBulkPackageAction,
} from '@/lib/actions/accounting'
import type { RetainerContract, RetainerBillingRecord } from '@/types/accounting'

interface LedgerlyRecurringDetailViewProps {
  initialContract: RetainerContract
}

function formatReadableDate(dateStr?: string | null): string {
  if (!dateStr) return '-'
  try {
    const parsed = parseISO(dateStr)
    if (isNaN(parsed.getTime())) return dateStr
    return format(parsed, 'MMM d, yyyy')
  } catch {
    return dateStr
  }
}

export function LedgerlyRecurringDetailView({ initialContract }: LedgerlyRecurringDetailViewProps) {
  const router = useRouter()
  const [contract, setContract] = useState<RetainerContract>(initialContract)
  const [expandedBillId, setExpandedBillId] = useState<string | null>(null)
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null)
  const [isNewVerOpen, setIsNewVerOpen] = useState(false)
  const [newPrice, setNewPrice] = useState('')
  const [effectiveDate, setEffectiveDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Bulk Package modal state
  const [isPkgOpen, setIsPkgOpen] = useState(false)
  const [pkgDurationMode, setPkgDurationMode] = useState<'3' | '6' | '12' | 'custom'>('3')
  const [customMonths, setCustomMonths] = useState('4')
  const [pkgStartDate, setPkgStartDate] = useState(() => format(addMonths(new Date(), 1), 'yyyy-MM-01'))
  const [pkgPaymentDate, setPkgPaymentDate] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [pkgTotalPrice, setPkgTotalPrice] = useState(() => String(Number(initialContract.monthly_price || 0) * 3))
  const [pkgPaymentMethod, setPkgPaymentMethod] = useState('Bank Transfer')

  const refreshContract = async () => {
    const res = await getRetainerContractById(contract.id)
    if (res.success && res.data) {
      setContract(res.data)
    }
  }

  const versions = useMemo(() => {
    const list = [...(contract.price_versions || [])]
    return list.sort((a, b) => String(b.effective_date || '').localeCompare(String(a.effective_date || '')))
  }, [contract.price_versions])

  const billingHistory = useMemo(() => {
    const list = [...(contract.billing_history || [])]
    return list.sort((a, b) => String(b.period_start || '').localeCompare(String(a.period_start || '')))
  }, [contract.billing_history])

  const groupedBillingRows = useMemo(() => {
    type Row =
      | { kind: 'single'; key: string; record: RetainerBillingRecord }
      | {
          kind: 'group'
          key: string
          label: string
          subtitle: string
          totalAmount: number
          badgeLabel: string
          badgeClass: string
          records: RetainerBillingRecord[]
        }

    const groups = new Map<string, RetainerBillingRecord[]>()
    const order: Array<{ type: 'single' | 'group'; key: string; record?: RetainerBillingRecord }> = []

    billingHistory.forEach((rec) => {
      const note = (rec.notes || '').trim()
      if (note.toLowerCase().startsWith('bulk package')) {
        const gKey = `pkg::${note}::${rec.paid_date || ''}::${rec.status}`
        if (!groups.has(gKey)) {
          groups.set(gKey, [])
          order.push({ type: 'group', key: gKey })
        }
        groups.get(gKey)!.push(rec)
      } else {
        order.push({ type: 'single', key: rec.id, record: rec })
      }
    })

    const rows: Row[] = []
    order.forEach((entry) => {
      if (entry.type === 'single' && entry.record) {
        rows.push({ kind: 'single', key: entry.key, record: entry.record })
        return
      }
      const list = groups.get(entry.key) || []
      if (list.length <= 1) {
        if (list[0]) rows.push({ kind: 'single', key: list[0].id, record: list[0] })
        return
      }
      // Compute chronological range label (e.g., "Aug to Dec 2027")
      const asc = [...list].sort((a, b) =>
        String(a.period_start || '').localeCompare(String(b.period_start || ''))
      )
      const first = asc[0]
      const last = asc[asc.length - 1]
      const fDate = parseISO(first.period_start)
      const lDate = parseISO(last.period_start)
      let rangeLabel = `${first.month_label} – ${last.month_label}`
      if (!isNaN(fDate.getTime()) && !isNaN(lDate.getTime())) {
        rangeLabel =
          fDate.getFullYear() === lDate.getFullYear()
            ? `${format(fDate, 'MMM')} to ${format(lDate, 'MMM yyyy')}`
            : `${format(fDate, 'MMM yyyy')} to ${format(lDate, 'MMM yyyy')}`
      }
      const totalAmount = list.reduce((s, r) => s + Number(r.amount || 0), 0)
      const allPaid = list.every((r) => r.status === 'Paid')
      rows.push({
        kind: 'group',
        key: entry.key,
        label: allPaid ? `${rangeLabel} Received` : rangeLabel,
        subtitle: `${list[0].notes || 'Bulk Package'} • ${list.length} entries`,
        totalAmount,
        badgeLabel: allPaid ? 'Received' : list[0].status,
        badgeClass: allPaid
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
          : 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/25',
        records: list, // already sorted newest first
      })
    })
    return rows
  }, [billingHistory])

  const openBulkPackageModal = () => {
    // Default start date to the 1st of the month after the latest billing cycle
    let defaultStart = format(addMonths(new Date(), 1), 'yyyy-MM-01')
    const latest = billingHistory[0]?.period_start
    if (latest) {
      try {
        const d = parseISO(latest)
        if (!isNaN(d.getTime())) {
          defaultStart = format(addMonths(d, 1), 'yyyy-MM-01')
        }
      } catch {
        // fallback already set
      }
    }
    const basePrice = Number(contract.monthly_price || 0)
    setPkgDurationMode('3')
    setPkgStartDate(defaultStart)
    setPkgPaymentDate(format(new Date(), 'yyyy-MM-dd'))
    setPkgTotalPrice(String(Math.round(basePrice * 3 * 100) / 100))
    setPkgPaymentMethod('Bank Transfer')
    setIsPkgOpen(true)
  }

  const handleSelectDuration = (mode: '3' | '6' | '12' | 'custom') => {
    setPkgDurationMode(mode)
    const months = mode === 'custom' ? Math.max(1, parseInt(customMonths, 10) || 1) : Number(mode)
    setPkgTotalPrice(String(Math.round(Number(contract.monthly_price || 0) * months * 100) / 100))
  }

  const handleCustomMonthsChange = (val: string) => {
    setCustomMonths(val)
    const months = Math.max(1, parseInt(val, 10) || 1)
    setPkgTotalPrice(String(Math.round(Number(contract.monthly_price || 0) * months * 100) / 100))
  }

  const handleToggleContractStatus = async () => {
    const res = await toggleRetainerStatusAction(contract.id)
    if (!res.success) {
      toast.error(res.error || 'Failed to toggle contract status')
      return
    }
    toast.success(`Contract ${res.data?.status}`)
    await refreshContract()
  }

  const handleNewVersion = async (e: React.FormEvent) => {
    e.preventDefault()
    const price = parseFloat(newPrice)
    if (isNaN(price) || price <= 0) {
      toast.error('Please enter a valid monthly price')
      return
    }
    if (!effectiveDate) {
      toast.error('Please select an effective date')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await addRetainerPriceVersionAction({
        contractId: contract.id,
        monthly_price: price,
        effective_date: effectiveDate,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to add price version')
        return
      }
      toast.success('Price version added')
      setIsNewVerOpen(false)
      setNewPrice('')
      await refreshContract()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleConfirmBulkPackage = async (e: React.FormEvent) => {
    e.preventDefault()
    const months =
      pkgDurationMode === 'custom'
        ? Math.max(1, parseInt(customMonths, 10) || 0)
        : Number(pkgDurationMode)
    const price = parseFloat(pkgTotalPrice)

    if (!months || months <= 0) {
      toast.error('Please enter a valid number of months')
      return
    }
    if (isNaN(price) || price <= 0) {
      toast.error('Please enter a valid total package price')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await payRetainerBulkPackageAction({
        contractId: contract.id,
        months,
        startDate: pkgStartDate,
        paymentDate: pkgPaymentDate,
        totalPrice: price,
        paymentMethod: pkgPaymentMethod,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to record bulk package payment')
        return
      }
      toast.success(`Paid ${months}-month package (₹${price.toLocaleString('en-IN')})`)
      setIsPkgOpen(false)
      await refreshContract()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleBillingStatus = async (recordId: string) => {
    const res = await toggleRetainerBillingRecordStatusAction({
      contractId: contract.id,
      billingId: recordId,
    })
    if (!res.success) {
      toast.error(res.error || 'Failed to update billing record')
      return
    }
    toast.success('Billing status updated')
    await refreshContract()
  }

  const handleToggleMilestone = async (billingId: string, milestoneId: string) => {
    const res = await toggleRetainerMilestoneStatusAction({
      contractId: contract.id,
      billingId,
      milestoneId,
    })
    if (!res.success) {
      toast.error(res.error || 'Failed to update milestone')
      return
    }
    toast.success('Milestone status updated')
    await refreshContract()
  }

  const todayYm = format(new Date(), 'yyyy-MM')

  const getBillStatusMeta = (rec: RetainerBillingRecord) => {
    const milestones = rec.milestones || []
    const paidCount = milestones.filter((m) => m.status === 'PAID').length
    const isFuture = String(rec.period_start || '').slice(0, 7) > todayYm

    if (rec.status === 'Paid' || (milestones.length > 0 && paidCount === milestones.length)) {
      return {
        label: 'Paid',
        className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
      }
    }
    if (paidCount > 0 && paidCount < milestones.length) {
      return {
        label: 'Partial',
        className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25',
      }
    }
    if (rec.status === 'Upcoming' || isFuture) {
      return {
        label: 'Scheduled',
        className: 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/25',
      }
    }
    return {
      label: 'Generated',
      className: 'bg-muted text-muted-foreground border-border',
    }
  }

  return (
    <div className="space-y-8">
      {/* Header matching Ledgerly */}
      <div className="flex items-start gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="mt-0.5 text-muted-foreground hover:text-foreground shrink-0"
          onClick={() => router.push('/accounting/recurring')}
          title="Back to Retainer Contracts"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {contract.contract_name}
            </h1>
            <Badge
              variant="outline"
              className={cn(
                'text-[11px] font-medium px-2.5 py-0.5',
                contract.status === 'Active'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30'
              )}
            >
              {contract.status}
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={handleToggleContractStatus}
            >
              {contract.status === 'Active' ? (
                <>
                  <PauseCircle className="h-3.5 w-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <PlayCircle className="h-3.5 w-3.5" />
                  Resume
                </>
              )}
            </Button>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {contract.client_name} • {contract.service}
          </p>
        </div>
      </div>

      {/* Main 2-column Ledgerly Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-8 items-start">
        {/* Left: Version History */}
        <div className="space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary shrink-0" />
              <h2 className="text-base font-semibold text-foreground leading-tight">
                Version History
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1 h-8 px-3 text-xs font-medium"
                onClick={() => setIsNewVerOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                New Price
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1 h-8 px-3 text-xs font-medium"
                onClick={openBulkPackageModal}
              >
                <Package className="h-3.5 w-3.5" />
                Pay Package
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {versions.length === 0 ? (
              <div className="rounded-xl border border-border bg-card p-5 text-xs text-muted-foreground">
                No price versions recorded.
              </div>
            ) : (
              versions.map((v, idx) => {
                const isCurrent = v.is_current || idx === 0
                let expiresText: string | null = null
                if (idx > 0 && versions[idx - 1]?.effective_date) {
                  try {
                    const prevStart = parseISO(versions[idx - 1].effective_date)
                    if (!isNaN(prevStart.getTime())) {
                      expiresText = format(subDays(prevStart, 1), 'MMM d, yyyy')
                    }
                  } catch {
                    expiresText = null
                  }
                }

                return (
                  <div
                    key={v.id}
                    className={cn(
                      'rounded-xl border bg-card p-4 space-y-1.5 transition-colors',
                      isCurrent ? 'border-foreground/40 ring-1 ring-foreground/10' : 'border-border'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-lg font-bold text-foreground tabular-nums">
                        ₹{Number(v.monthly_price).toLocaleString('en-IN')}
                        <span className="text-xs font-normal text-muted-foreground ml-1">/mo</span>
                      </p>
                      {isCurrent && (
                        <Badge className="text-[10px] font-semibold px-2 py-0.5">
                          Current
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Effective from{' '}
                      <span className="text-foreground/90 font-medium">
                        {formatReadableDate(v.effective_date)}
                      </span>
                    </p>
                    {!isCurrent && expiresText && (
                      <p className="text-[11px] text-muted-foreground">
                        Expires <span className="text-foreground/80">{expiresText}</span>
                      </p>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Right: Billing History */}
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-primary shrink-0" />
            <h2 className="text-base font-semibold text-foreground">Billing History</h2>
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden divide-y divide-border">
            {groupedBillingRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No billing instances recorded yet.
              </div>
            ) : (
              groupedBillingRows.map((row) => {
                if (row.kind === 'group') {
                  const isGroupOpen = expandedGroupKey === row.key
                  return (
                    <div key={row.key} className="transition-colors">
                      <button
                        type="button"
                        onClick={() => setExpandedGroupKey(isGroupOpen ? null : row.key)}
                        className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-muted/30 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted border border-border text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                            {row.records.length}M
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground truncate">
                              {row.label}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {row.subtitle} • Click to {isGroupOpen ? 'collapse' : 'expand'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right space-y-1">
                            <p className="text-sm font-semibold text-foreground font-mono tabular-nums">
                              ₹{Number(row.totalAmount).toLocaleString('en-IN')}
                            </p>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] font-medium px-2 py-0 h-5',
                                row.badgeClass
                              )}
                            >
                              {row.badgeLabel}
                            </Badge>
                          </div>
                          {isGroupOpen ? (
                            <ChevronUp className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          )}
                        </div>
                      </button>

                      {isGroupOpen && (
                        <div className="border-t border-border/70 bg-muted/15 divide-y divide-border/60">
                          {row.records.map((rec) => {
                            const isExpanded = expandedBillId === rec.id
                            const meta = getBillStatusMeta(rec)
                            const milestones = rec.milestones || []
                            return (
                              <div key={rec.id}>
                                <button
                                  type="button"
                                  onClick={() => setExpandedBillId(isExpanded ? null : rec.id)}
                                  className="w-full flex items-center justify-between gap-4 pl-12 pr-5 py-3 text-left hover:bg-muted/30 transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-card border border-border text-[9px] font-bold tracking-wider text-muted-foreground uppercase">
                                      {rec.month_code || String(rec.month_label || '').slice(0, 3)}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold text-foreground truncate">
                                        {rec.month_label}
                                      </p>
                                      <p className="text-[10px] text-muted-foreground">
                                        {rec.paid_date ? `Paid ${formatReadableDate(rec.paid_date)}` : 'Click to view breakdown'}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2.5 shrink-0">
                                    <span className="text-xs font-semibold text-foreground font-mono tabular-nums">
                                      ₹{Number(rec.amount).toLocaleString('en-IN')}
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        'text-[10px] font-medium px-2 py-0 h-5',
                                        meta.className
                                      )}
                                    >
                                      {meta.label}
                                    </Badge>
                                    {isExpanded ? (
                                      <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                                    )}
                                  </div>
                                </button>
                                {isExpanded && (
                                  <div className="border-t border-border/60 bg-muted/25 pl-12 pr-5 py-3 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                                        Period: {formatReadableDate(rec.period_start)} – {formatReadableDate(rec.period_end)}
                                      </p>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2.5 text-xs"
                                        onClick={() => handleToggleBillingStatus(rec.id)}
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        {rec.status === 'Paid' ? 'Mark Pending' : 'Mark Full Month Paid'}
                                      </Button>
                                    </div>
                                    {milestones.map((ms) => {
                                      const isPaid = ms.status === 'PAID'
                                      return (
                                        <div
                                          key={ms.id}
                                          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2"
                                        >
                                          <div className="min-w-0">
                                            <p className="text-xs font-medium text-foreground truncate">
                                              {ms.milestone_label}
                                            </p>
                                            <p className="text-[10px] text-muted-foreground">
                                              Due {formatReadableDate(ms.expected_date || ms.date)}
                                              {ms.paid_date ? ` • Paid ${formatReadableDate(ms.paid_date)}` : ''}
                                            </p>
                                          </div>
                                          <div className="flex items-center gap-2 shrink-0">
                                            <span className="text-xs font-semibold font-mono text-foreground tabular-nums">
                                              ₹{Number(ms.amount || 0).toLocaleString('en-IN')}
                                            </span>
                                            <Button
                                              type="button"
                                              size="sm"
                                              variant="outline"
                                              onClick={() => handleToggleMilestone(rec.id, ms.id)}
                                              className={cn(
                                                'h-6 px-2 text-[10px] font-semibold',
                                                isPaid
                                                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
                                                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25'
                                              )}
                                            >
                                              {isPaid ? 'Paid' : 'Pending'}
                                            </Button>
                                          </div>
                                        </div>
                                      )
                                    })}
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                }

                const rec = row.record
                const isExpanded = expandedBillId === rec.id
                const meta = getBillStatusMeta(rec)
                const milestones = rec.milestones || []

                return (
                  <div key={rec.id} className="transition-colors">
                    <button
                      type="button"
                      onClick={() => setExpandedBillId(isExpanded ? null : rec.id)}
                      className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-muted/30 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted border border-border text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                          {rec.month_code || String(rec.month_label || '').slice(0, 3)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">
                            {rec.month_label}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {rec.notes ? rec.notes : 'Click to view breakdown'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right space-y-1">
                          <p className="text-sm font-semibold text-foreground font-mono tabular-nums">
                            ₹{Number(rec.amount).toLocaleString('en-IN')}
                          </p>
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] font-medium px-2 py-0 h-5',
                              meta.className
                            )}
                          >
                            {meta.label}
                          </Badge>
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-border/70 bg-muted/20 px-5 py-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Period: {formatReadableDate(rec.period_start)} – {formatReadableDate(rec.period_end)}
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs"
                            onClick={() => handleToggleBillingStatus(rec.id)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {rec.status === 'Paid' ? 'Mark Pending' : 'Mark Full Month Paid'}
                          </Button>
                        </div>

                        {milestones.length > 0 && (
                          <div className="space-y-2">
                            {milestones.map((ms) => {
                              const isPaid = ms.status === 'PAID'
                              return (
                                <div
                                  key={ms.id}
                                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium text-foreground truncate">
                                      {ms.milestone_label}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                      Due {formatReadableDate(ms.expected_date || ms.date)}
                                      {ms.paid_date ? ` • Paid ${formatReadableDate(ms.paid_date)}` : ''}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2.5 shrink-0">
                                    <span className="text-xs font-semibold font-mono text-foreground tabular-nums">
                                      ₹{Number(ms.amount || 0).toLocaleString('en-IN')}
                                    </span>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handleToggleMilestone(rec.id, ms.id)}
                                      className={cn(
                                        'h-6 px-2 text-[10px] font-semibold',
                                        isPaid
                                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
                                          : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25'
                                      )}
                                    >
                                      {isPaid ? 'Paid' : 'Pending'}
                                    </Button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Create Bulk Package Modal (Pay Package) */}
      <Dialog open={isPkgOpen} onOpenChange={setIsPkgOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-4 w-4 text-primary" />
              Create Bulk Package
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleConfirmBulkPackage} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Package Duration</Label>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { key: '3', label: '3 Months' },
                    { key: '6', label: '6 Months' },
                    { key: '12', label: '12 Months' },
                    { key: 'custom', label: 'Custom...' },
                  ] as const
                ).map((opt) => (
                  <Button
                    key={opt.key}
                    type="button"
                    variant={pkgDurationMode === opt.key ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => handleSelectDuration(opt.key)}
                    className="h-9 text-xs font-medium"
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
              {pkgDurationMode === 'custom' && (
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={customMonths}
                  onChange={(e) => handleCustomMonthsChange(e.target.value)}
                  placeholder="Number of months"
                  className="mt-2"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Package Start Date</Label>
                <DatePicker
                  value={pkgStartDate}
                  onChange={(d) => d && setPkgStartDate(d)}
                  className="h-10"
                  contentClassName="z-[220]"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Payment Date</Label>
                <DatePicker
                  value={pkgPaymentDate}
                  onChange={(d) => d && setPkgPaymentDate(d)}
                  className="h-10"
                  contentClassName="z-[220]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Total Package Price</Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                    ₹
                  </span>
                  <Input
                    type="number"
                    className="pl-7"
                    value={pkgTotalPrice}
                    onChange={(e) => setPkgTotalPrice(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Payment Method</Label>
                <Select
                  value={pkgPaymentMethod}
                  onValueChange={(v) => v && setPkgPaymentMethod(v)}
                >
                  <SelectTrigger className="w-full h-10">
                    <SelectValue placeholder="Select method" />
                  </SelectTrigger>
                  <SelectContent className="z-[220]">
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                    <SelectItem value="Card">Card</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
              <Button type="button" variant="outline" onClick={() => setIsPkgOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Processing...' : 'Confirm & Pay'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* New Price Version Modal */}
      <Dialog open={isNewVerOpen} onOpenChange={setIsNewVerOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>New Price Version</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleNewVersion} className="space-y-4 pt-2">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Monthly Price (₹)</Label>
              <Input
                type="number"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder="0.00"
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Effective Start Date</Label>
              <DatePicker
                value={effectiveDate}
                onChange={(d) => d && setEffectiveDate(d)}
                className="h-10"
                contentClassName="z-[220]"
              />
            </div>
            <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
              <Button type="button" variant="outline" onClick={() => setIsNewVerOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'Save Version'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
