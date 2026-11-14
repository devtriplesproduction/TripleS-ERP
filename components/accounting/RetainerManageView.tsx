'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { RetainerContract, RetainerPriceVersion, RetainerBillingRecord } from '@/types/accounting'
import {
  toggleRetainerStatusAction,
  addRetainerPriceVersionAction,
  toggleRetainerBillingRecordStatusAction,
} from '@/lib/actions/accounting'
import { formatCurrency, formatDateReadable, cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  ArrowLeft,
  Clock,
  History,
  Plus,
  Play,
  Pause,
  Receipt,
  FileText,
  Calendar,
  CheckCircle2,
  Clock3,
  X,
} from 'lucide-react'
import { toast } from 'sonner'

interface RetainerManageViewProps {
  initialContract: RetainerContract
}

export function RetainerManageView({ initialContract }: RetainerManageViewProps) {
  const router = useRouter()
  const [contract, setContract] = useState<RetainerContract>(initialContract)

  // Status toggle loading
  const [isTogglingStatus, setIsTogglingStatus] = useState(false)

  // New Price Modal state
  const [isPriceModalOpen, setIsPriceModalOpen] = useState(false)
  const [newPrice, setNewPrice] = useState('')
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().split('T')[0])
  const [priceNotes, setPriceNotes] = useState('')
  const [isSavingPrice, setIsSavingPrice] = useState(false)

  // Breakdown Modal state
  const [selectedBilling, setSelectedBilling] = useState<RetainerBillingRecord | null>(null)
  const [isTogglingBilling, setIsTogglingBilling] = useState(false)

  // Price versions list (sorted newest first)
  const priceVersions: RetainerPriceVersion[] = contract.price_versions && contract.price_versions.length > 0
    ? contract.price_versions
    : [
        {
          id: 'pv-default',
          monthly_price: contract.monthly_price,
          effective_date: contract.start_date || contract.created_at?.split('T')[0] || '2026-08-01',
          is_current: true,
          notes: 'Standard contract plan',
        },
      ]

  // Billing history list
  const billingHistory: RetainerBillingRecord[] = contract.billing_history || []

  // Toggle Active / Paused status
  const handleToggleStatus = async () => {
    setIsTogglingStatus(true)
    try {
      const res = await toggleRetainerStatusAction(contract.id)
      if (res.success && res.data) {
        setContract((prev) => ({ ...prev, status: res.data!.status }))
        toast.success(`Retainer is now ${res.data.status}`)
      } else {
        toast.error(res.error || 'Failed to update status')
      }
    } catch {
      toast.error('An unexpected error occurred')
    } finally {
      setIsTogglingStatus(false)
    }
  }

  // Handle saving new price version
  const handleSaveNewPrice = async (e: React.FormEvent) => {
    e.preventDefault()
    const parsedPrice = parseFloat(newPrice)
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      toast.error('Please enter a valid monthly price')
      return
    }
    if (!effectiveDate) {
      toast.error('Please select an effective date')
      return
    }

    setIsSavingPrice(true)
    try {
      const res = await addRetainerPriceVersionAction({
        contractId: contract.id,
        monthly_price: parsedPrice,
        effective_date: effectiveDate,
        notes: priceNotes.trim() || undefined,
      })

      if (res.success && res.data) {
        setContract(res.data)
        toast.success(`New price of ${formatCurrency(parsedPrice)}/mo saved`)
        setIsPriceModalOpen(false)
        setNewPrice('')
        setPriceNotes('')
      } else {
        toast.error(res.error || 'Failed to save new price')
      }
    } catch {
      toast.error('An unexpected error occurred')
    } finally {
      setIsSavingPrice(false)
    }
  }

  // Toggle billing item status (Paid <-> Pending)
  const handleToggleBillingStatus = async (billingId: string) => {
    setIsTogglingBilling(true)
    try {
      const res = await toggleRetainerBillingRecordStatusAction({
        contractId: contract.id,
        billingId,
      })
      if (res.success && res.data) {
        setContract(res.data)
        const updatedItem = (res.data.billing_history || []).find((b) => b.id === billingId)
        if (updatedItem) {
          setSelectedBilling(updatedItem)
          toast.success(`${updatedItem.month_label} marked as ${updatedItem.status}`)
        }
      } else {
        toast.error(res.error || 'Failed to update billing status')
      }
    } catch {
      toast.error('An unexpected error occurred')
    } finally {
      setIsTogglingBilling(false)
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 animate-in fade-in duration-200">
      {/* Top Navigation & Contract Header */}
      <div className="space-y-3">
        <Link
          href="/accounting/retainers"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors group cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
          <span>Back to Recurring Income</span>
        </Link>

        {/* Main Title Banner matching system card styling */}
        <div className="p-5 rounded-xl border border-border bg-card shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                {contract.contract_name}
              </h1>
              <Badge
                variant={contract.status === 'Active' ? 'default' : 'secondary'}
                className={cn(
                  "text-xs font-semibold px-2.5 py-0.5 rounded-md capitalize",
                  contract.status === 'Active'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                    : 'bg-muted text-muted-foreground border border-border'
                )}
              >
                {contract.status}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{contract.client_name}</span>
              <span className="mx-1.5 text-border">•</span>
              <span>{contract.service}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isTogglingStatus}
              onClick={handleToggleStatus}
              className="rounded-md h-9 text-xs font-semibold px-3.5 gap-1.5 border-border hover:bg-muted"
            >
              {contract.status === 'Active' ? (
                <>
                  <Pause className="w-4 h-4 text-muted-foreground" />
                  <span>Pause Contract</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 text-emerald-500 fill-emerald-500" />
                  <span>Resume Contract</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Two Column Grid matching screenshot layout with system theme */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ======================================================== */}
        {/* COLUMN 1: VERSION HISTORY (5 cols) */}
        {/* ======================================================== */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-foreground tracking-tight">
                Version History
              </h2>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setNewPrice(String(contract.monthly_price))
                setIsPriceModalOpen(true)
              }}
              className="rounded-md h-8 px-3 text-xs font-semibold gap-1.5 border-border hover:bg-muted"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Price</span>
            </Button>
          </div>

          {/* Price Version Cards */}
          <div className="space-y-3">
            {priceVersions.map((v) => {
              const isCurrent = v.is_current

              return (
                <Card
                  key={v.id}
                  className={cn(
                    "rounded-xl border shadow-xs transition-all",
                    isCurrent
                      ? "border-primary/40 bg-card ring-1 ring-primary/20"
                      : "border-border/60 bg-muted/20 opacity-80"
                  )}
                >
                  <CardContent className="p-4 sm:p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-1">
                        <span className="font-mono text-2xl font-bold text-foreground tracking-tight">
                          {formatCurrency(v.monthly_price)}
                        </span>
                        <span className="text-xs font-normal text-muted-foreground">/mo</span>
                      </div>

                      {isCurrent ? (
                        <Badge
                          variant="outline"
                          className="text-xs px-2.5 py-0.5 font-semibold bg-primary/10 text-primary border-primary/30 rounded-md uppercase tracking-wider"
                        >
                          Current
                        </Badge>
                      ) : (
                        <Badge
                          variant="secondary"
                          className="text-xs px-2.5 py-0.5 font-medium rounded-md text-muted-foreground"
                        >
                          Previous
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>Effective from {formatDateReadable(v.effective_date)}</span>
                    </p>

                    {v.notes && (
                      <p className="text-xs text-muted-foreground italic border-t border-border/40 pt-2 mt-1">
                        {v.notes}
                      </p>
                    )}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </div>

        {/* ======================================================== */}
        {/* COLUMN 2: BILLING HISTORY (7 cols) */}
        {/* ======================================================== */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-primary shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-foreground tracking-tight">
                Billing History
              </h2>
            </div>
            <span className="text-xs text-muted-foreground font-mono">
              {billingHistory.length} cycle{billingHistory.length === 1 ? '' : 's'}
            </span>
          </div>

          {/* Billing List */}
          <div className="space-y-3">
            {billingHistory.length === 0 ? (
              <Card className="rounded-xl border border-border bg-card shadow-xs p-8 text-center text-muted-foreground">
                <Receipt className="w-8 h-8 mx-auto mb-2 text-muted-foreground/60" />
                <p className="text-sm font-semibold text-foreground">No billing records yet</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Automated monthly billing records will be tracked here.
                </p>
              </Card>
            ) : (
              billingHistory.map((item) => {
                const isPaid = item.status === 'Paid'

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedBilling(item)}
                    className="p-4 rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all flex items-center justify-between cursor-pointer group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {/* Month Circular/Rounded Badge */}
                      <div className="w-10 h-10 rounded-lg bg-muted/60 border border-border flex items-center justify-center font-mono font-bold text-xs uppercase text-foreground shrink-0 group-hover:border-primary/40 transition-colors">
                        {item.month_code}
                      </div>

                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                          {item.month_label}
                        </p>
                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                          Click to view breakdown
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 ml-3 flex flex-col items-end gap-1">
                      <span className="font-mono text-base font-bold text-foreground tracking-tight">
                        {formatCurrency(item.amount)}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-xs px-2.5 py-0.5 font-semibold rounded-md uppercase tracking-wider",
                          isPaid
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                            : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                        )}
                      >
                        {item.status.toUpperCase()}
                      </Badge>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* New Price Modal */}
      <Dialog open={isPriceModalOpen} onOpenChange={setIsPriceModalOpen}>
        <DialogContent className="sm:max-w-[420px] rounded-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">Update Plan Pricing</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Create a new pricing tier version for {contract.contract_name}. Previous versions will remain in version history.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveNewPrice} className="space-y-4 pt-2">
            <div>
              <Label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                New Monthly Rate (₹)
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder="0.00"
                className="h-9 font-mono text-sm rounded-md"
              />
            </div>

            <div>
              <Label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Effective Date
              </Label>
              <Input
                type="date"
                required
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="h-9 text-sm rounded-md"
              />
            </div>

            <div>
              <Label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Notes / Change Reason (Optional)
              </Label>
              <Input
                type="text"
                value={priceNotes}
                onChange={(e) => setPriceNotes(e.target.value)}
                placeholder="e.g. Scope increase, annual indexation"
                className="h-9 text-xs rounded-md"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/40">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsPriceModalOpen(false)}
                className="rounded-md text-xs font-semibold h-8"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="default"
                size="sm"
                disabled={isSavingPrice}
                className="rounded-md text-xs font-semibold h-8 px-4"
              >
                {isSavingPrice ? 'Saving...' : 'Save New Price'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Billing Breakdown Modal */}
      <Dialog open={!!selectedBilling} onOpenChange={(open) => !open && setSelectedBilling(null)}>
        <DialogContent className="sm:max-w-[440px] rounded-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Receipt className="w-4 h-4 text-primary" />
              <span>{selectedBilling?.month_label} Billing Breakdown</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Review cycle settlement, invoice allocation, and status for this monthly period.
            </DialogDescription>
          </DialogHeader>

          {selectedBilling && (
            <div className="space-y-4 pt-2">
              {/* Summary Box */}
              <div className="p-3 rounded-md bg-muted/40 border border-border/60 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Client Name:</span>
                  <span className="font-semibold text-foreground">{contract.client_name}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Service Retainer:</span>
                  <span className="font-medium text-foreground">{contract.service}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Cycle Period:</span>
                  <span className="font-mono text-xs text-foreground">
                    {formatDateReadable(selectedBilling.period_start)} – {formatDateReadable(selectedBilling.period_end)}
                  </span>
                </div>
                <div className="pt-2 border-t border-border/40 flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Due:</span>
                  <span className="font-mono text-base font-bold text-foreground">
                    {formatCurrency(selectedBilling.amount)}
                  </span>
                </div>
              </div>

              {/* Status Section */}
              <div className="p-3.5 rounded-lg border border-border/60 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-foreground">Payment Status</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {selectedBilling.status === 'Paid'
                      ? `Settled on ${selectedBilling.paid_date ? formatDateReadable(selectedBilling.paid_date) : 'due date'}`
                      : 'Pending invoice settlement'}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={selectedBilling.status === 'Paid' ? 'outline' : 'default'}
                  disabled={isTogglingBilling}
                  onClick={() => handleToggleBillingStatus(selectedBilling.id)}
                  className="rounded-md h-8 text-xs font-semibold px-3"
                >
                  {selectedBilling.status === 'Paid' ? 'Mark as Pending' : 'Mark as Paid'}
                </Button>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedBilling(null)}
                  className="rounded-md text-xs font-semibold h-8 px-4"
                >
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
