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
  ChevronDown,
  ChevronUp,
  Building2,
  Mail,
  Phone,
  FileText,
  Calendar,
} from 'lucide-react'
import { format, parseISO, subDays } from 'date-fns'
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
  getRecurringExpenseById,
  addRecurringExpensePriceVersionAction,
  toggleRecurringExpenseBillingStatusAction,
  toggleRecurringExpenseStatusAction,
} from '@/lib/actions/accounting'
import type {
  RecurringExpenseRule,
  RecurringExpenseBillingRecord,
  PaymentMethod,
  Vendor,
} from '@/types/accounting'

interface LedgerlyRecurringExpenseDetailViewProps {
  initialRule: RecurringExpenseRule
  vendor?: Vendor | null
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

function getOrdinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return s[(v - 20) % 10] || s[v] || s[0]
}

export function LedgerlyRecurringExpenseDetailView({
  initialRule,
  vendor = null,
}: LedgerlyRecurringExpenseDetailViewProps) {
  const router = useRouter()
  const [rule, setRule] = useState<RecurringExpenseRule>(initialRule)
  const [expandedBillId, setExpandedBillId] = useState<string | null>(null)
  const [isNewVerOpen, setIsNewVerOpen] = useState(false)
  const [newAmount, setNewAmount] = useState('')
  const [effectiveDate, setEffectiveDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const refreshRule = async () => {
    const res = await getRecurringExpenseById(rule.id)
    if (res.success && res.data) {
      setRule(res.data)
    }
  }

  const versions = useMemo(() => {
    const list = [...(rule.price_versions || [])]
    return list.sort((a, b) =>
      String(b.effective_date || '').localeCompare(String(a.effective_date || ''))
    )
  }, [rule.price_versions])

  const billingHistory = useMemo(() => {
    const list = [...(rule.billing_history || [])]
    return list.sort((a, b) =>
      String(b.period_start || '').localeCompare(String(a.period_start || ''))
    )
  }, [rule.billing_history])

  const getBillStatusMeta = (rec: RecurringExpenseBillingRecord) => {
    if (rec.status === 'Paid') {
      return {
        label: 'Paid',
        className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
      }
    }
    if (rec.status === 'Overdue') {
      return {
        label: 'Overdue',
        className: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
      }
    }
    return {
      label: 'Upcoming',
      className: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    }
  }

  const handleToggleRuleStatus = async () => {
    setIsSubmitting(true)
    try {
      const res = await toggleRecurringExpenseStatusAction(rule.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to update status')
        return
      }
      toast.success(`Rule ${res.data?.status === 'Active' ? 'resumed' : 'paused'}`)
      await refreshRule()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleAddPriceVersion = async (e: React.FormEvent) => {
    e.preventDefault()
    const amountVal = parseFloat(newAmount)
    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error('Enter a valid monthly amount')
      return
    }
    setIsSubmitting(true)
    try {
      const res = await addRecurringExpensePriceVersionAction(rule.id, amountVal, effectiveDate)
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to add new price version')
        return
      }
      setRule(res.data)
      toast.success('New monthly amount added')
      setIsNewVerOpen(false)
      setNewAmount('')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleBillStatus = async (billId: string) => {
    setIsSubmitting(true)
    try {
      const res = await toggleRecurringExpenseBillingStatusAction(rule.id, billId, paymentMethod)
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to update payment status')
        return
      }
      setRule(res.data)
      toast.success('Payment status updated')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={() => router.push('/accounting/recurring-expenses')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors w-fit cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Recurring Expenses
        </button>

        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                {rule.internal_name}
              </h1>
              <Badge
                variant="outline"
                className={cn(
                  'text-[11px] font-semibold px-2.5 py-0.5 border',
                  rule.status === 'Active'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                )}
              >
                {rule.status}
              </Badge>
              <Badge
                variant="outline"
                className={cn(
                  'text-[11px] font-medium px-2.5 py-0.5',
                  rule.payment_mode === 'autopay'
                    ? 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-400'
                    : 'border-border bg-muted/60 text-muted-foreground'
                )}
              >
                {rule.payment_mode === 'autopay' ? 'Auto Pay' : 'Manual Pay'}
              </Badge>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={handleToggleRuleStatus}
            >
              {rule.status === 'Active' ? (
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
            {rule.vendor_name || rule.internal_name} • {rule.category} • Due{' '}
            {rule.due_day_of_month}
            {getOrdinal(rule.due_day_of_month)} of every month
          </p>
        </div>
      </div>

      {/* Main 2-column Ledgerly Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-8 items-start">
        {/* Left: Version History */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary shrink-0" />
              <h2 className="text-base font-semibold text-foreground leading-tight">
                Version History
              </h2>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-3 text-xs font-medium shrink-0"
              onClick={() => setIsNewVerOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              New Price
            </Button>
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
                        ₹{Number(v.monthly_amount).toLocaleString('en-IN')}
                        <span className="text-xs font-normal text-muted-foreground ml-1">/mo</span>
                      </p>
                      {isCurrent && (
                        <Badge className="text-[10px] font-semibold px-2 py-0.5">Current</Badge>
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

          {/* Vendor Details */}
          <div className="pt-2 space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary shrink-0" />
              <h2 className="text-base font-semibold text-foreground leading-tight">
                Vendor Details
              </h2>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {vendor?.name || rule.vendor_name || rule.internal_name}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {rule.category} • Payment Terms: {vendor?.payment_terms || 'Net 30'}
                </p>
              </div>

              <div className="space-y-2 pt-2.5 border-t border-border/60 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Phone className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    Phone
                  </span>
                  <span className="text-foreground/90 font-medium tabular-nums">
                    {vendor?.contact_phone || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Mail className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    Email
                  </span>
                  <span className="text-foreground/90 font-medium truncate max-w-[190px]">
                    {vendor?.contact_email || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <FileText className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    GSTIN
                  </span>
                  <span className="text-foreground/90 font-mono text-[11px]">
                    {vendor?.gstin || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <FileText className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    PAN
                  </span>
                  <span className="text-foreground/90 font-mono text-[11px]">
                    {vendor?.pan || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/40 text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    Schedule
                  </span>
                  <span className="text-[11px]">
                    Starts {formatReadableDate(rule.first_payment_date)} • Due{' '}
                    {rule.due_day_of_month}
                    {getOrdinal(rule.due_day_of_month)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Payment History */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary shrink-0" />
              <h2 className="text-base font-semibold text-foreground">Payment History</h2>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground hidden sm:inline">Payment Via:</span>
              <Select
                value={paymentMethod}
                onValueChange={(val) => val && setPaymentMethod(val as PaymentMethod)}
              >
                <SelectTrigger className="h-8 w-[145px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[200]">
                  <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                  <SelectItem value="UPI">UPI</SelectItem>
                  <SelectItem value="Credit Card">Credit Card</SelectItem>
                  <SelectItem value="Cash">Cash</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden divide-y divide-border">
            {billingHistory.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No payment schedule generated yet.
              </div>
            ) : (
              billingHistory.map((rec) => {
                const isExpanded = expandedBillId === rec.id
                const meta = getBillStatusMeta(rec)

                return (
                  <div key={rec.id}>
                    <button
                      type="button"
                      onClick={() => setExpandedBillId(isExpanded ? null : rec.id)}
                      className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-muted/30 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted border border-border text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                          {rec.month_code}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">
                            {rec.month_label}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {rec.status === 'Paid' && rec.paid_date
                              ? `Paid ${formatReadableDate(rec.paid_date)}`
                              : `Due ${formatReadableDate(rec.due_date)}`}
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
                            className={cn('text-[10px] font-medium px-2 py-0 h-5', meta.className)}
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
                      <div className="border-t border-border/60 bg-muted/20 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-muted-foreground space-y-0.5">
                          <p>
                            Period: <span className="text-foreground">{formatReadableDate(rec.period_start)}</span> –{' '}
                            <span className="text-foreground">{formatReadableDate(rec.period_end)}</span>
                          </p>
                          {rec.payment_method && rec.status === 'Paid' && (
                            <p>
                              Paid via <span className="text-foreground">{rec.payment_method}</span>
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={rec.status === 'Paid' ? 'outline' : 'default'}
                          disabled={isSubmitting}
                          onClick={() => handleToggleBillStatus(rec.id)}
                          className="h-8 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {rec.status === 'Paid' ? 'Mark Pending' : 'Mark Paid'}
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Add Price Version Modal */}
      <Dialog open={isNewVerOpen} onOpenChange={setIsNewVerOpen}>
        <DialogContent className="sm:max-w-[420px] gap-2">
          <DialogHeader className="!static !pb-2">
            <DialogTitle>Add New Monthly Amount</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddPriceVersion} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">New Monthly Amount (₹)</Label>
              <Input
                type="number"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                placeholder={String(rule.monthly_amount)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Effective From</Label>
              <DatePicker
                value={effectiveDate}
                onChange={(val) => setEffectiveDate(val || format(new Date(), 'yyyy-MM-dd'))}
              />
            </div>
            <DialogFooter className="!static !bg-transparent !backdrop-blur-none !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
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
