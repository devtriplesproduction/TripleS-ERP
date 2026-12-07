'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { RetainerContract, RetainerPriceVersion, RetainerBillingRecord, RetainerMilestone, MilestoneConfig } from '@/types/accounting'
import {
  toggleRetainerStatusAction,
  addRetainerPriceVersionAction,
  toggleRetainerBillingRecordStatusAction,
  toggleRetainerMilestoneStatusAction,
  addRetainerMilestoneAction,
  deleteRetainerMilestoneAction,
} from '@/lib/actions/accounting'
import { EditMilestoneModal } from './EditMilestoneModal'
import { DynamicMilestoneStructureBuilder } from './DynamicMilestoneStructureBuilder'
import { formatCurrency, formatDateReadable, cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import { getTodayIST } from '@/lib/utils/date'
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
  Milestone,
  Edit,
  Trash2,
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
  const [effectiveDate, setEffectiveDate] = useState(getTodayIST())
  const [priceNotes, setPriceNotes] = useState('')
  const [newStructure, setNewStructure] = useState<MilestoneConfig[]>([
    { name: 'Milestone 1 - Upfront Advance (50%)', type: 'percent', value: 50, day_offset: 1 },
    { name: 'Milestone 2 - Deliverable & Review (50%)', type: 'remainder', day_offset: 15 },
  ])
  const [isSavingPrice, setIsSavingPrice] = useState(false)

  // Breakdown Modal state
  const [selectedBilling, setSelectedBilling] = useState<RetainerBillingRecord | null>(null)
  const [isTogglingBilling, setIsTogglingBilling] = useState(false)
  const [editingMilestone, setEditingMilestone] = useState<RetainerMilestone | null>(null)
  const [togglingMilestoneId, setTogglingMilestoneId] = useState<string | null>(null)

  // Ad-hoc milestone creation & deletion state
  const [isAddingMilestone, setIsAddingMilestone] = useState(false)
  const [newMsLabel, setNewMsLabel] = useState('')
  const [newMsAmount, setNewMsAmount] = useState('')
  const [newMsDate, setNewMsDate] = useState(getTodayIST())
  const [isSavingMilestone, setIsSavingMilestone] = useState(false)
  const [deletingMilestoneId, setDeletingMilestoneId] = useState<string | null>(null)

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
        payment_structure: newStructure,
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

  // Handle adding ad-hoc milestone to selected cycle
  const handleAddAdHocMilestone = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedBilling) return

    if (!newMsLabel.trim()) {
      toast.error('Please enter a milestone label')
      return
    }

    const amt = parseFloat(newMsAmount)
    if (isNaN(amt) || amt <= 0) {
      toast.error('Please enter a valid milestone amount')
      return
    }

    if (!newMsDate) {
      toast.error('Please select milestone due date')
      return
    }

    setIsSavingMilestone(true)
    try {
      const res = await addRetainerMilestoneAction({
        contractId: contract.id,
        billingId: selectedBilling.id,
        milestone_label: newMsLabel.trim(),
        amount: amt,
        date: newMsDate,
        status: 'EXPECTED',
      })

      if (res.success && res.data) {
        setContract(res.data)
        const updatedB = (res.data.billing_history || []).find((b) => b.id === selectedBilling.id)
        if (updatedB) setSelectedBilling(updatedB)
        toast.success('Ad-hoc milestone added successfully')
        setIsAddingMilestone(false)
        setNewMsLabel('')
        setNewMsAmount('')
        setNewMsDate(getTodayIST())
      } else {
        toast.error(res.error || 'Failed to add milestone')
      }
    } catch {
      toast.error('An unexpected error occurred adding milestone')
    } finally {
      setIsSavingMilestone(false)
    }
  }

  // Handle deleting milestone from selected cycle
  const handleDeleteMilestone = async (milestoneId: string) => {
    if (!selectedBilling) return
    setDeletingMilestoneId(milestoneId)
    try {
      const res = await deleteRetainerMilestoneAction({
        contractId: contract.id,
        billingId: selectedBilling.id,
        milestoneId,
      })

      if (res.success && res.data) {
        setContract(res.data)
        const updatedB = (res.data.billing_history || []).find((b) => b.id === selectedBilling.id)
        if (updatedB) setSelectedBilling(updatedB)
        toast.success('Milestone removed')
      } else {
        toast.error(res.error || 'Failed to remove milestone')
      }
    } catch {
      toast.error('An unexpected error occurred removing milestone')
    } finally {
      setDeletingMilestoneId(null)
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
                setNewStructure(
                  contract.payment_structure && contract.payment_structure.length > 0
                    ? contract.payment_structure
                    : [
                      { name: 'Milestone 1 - Upfront Advance (50%)', type: 'percent', value: 50, day_offset: 1 },
                      { name: 'Milestone 2 - Deliverable & Review (50%)', type: 'remainder', day_offset: 15 },
                    ]
                )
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
        <DialogContent className="sm:max-w-[620px] max-h-[90vh] overflow-y-auto rounded-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">Update Plan Pricing</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Create a new pricing tier version for {contract.contract_name}. Configure new rates and payment milestone structures dynamically.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveNewPrice} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                <DatePicker
                  value={effectiveDate}
                  onChange={(d) => setEffectiveDate(d || getTodayIST())}
                  className="w-full h-9 text-sm rounded-md"
                />
              </div>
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

            {/* Dynamic Milestone Structure Builder */}
            <div>
              <DynamicMilestoneStructureBuilder
                structure={newStructure}
                onChange={setNewStructure}
                monthlyPrice={parseFloat(newPrice) || 0}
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

      {/* Billing Breakdown Modal with Payment Milestones */}
      <Dialog open={!!selectedBilling} onOpenChange={(open) => !open && setSelectedBilling(null)}>
        <DialogContent className="sm:max-w-[580px] rounded-md max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Receipt className="w-4 h-4 text-primary" />
              <span>{selectedBilling?.month_label} Billing Breakdown</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Review cycle settlement, invoice allocation, and discrete payment milestones for this period.
            </DialogDescription>
          </DialogHeader>

          {selectedBilling && (
            <div className="space-y-4 pt-2">
              {/* Summary Box */}
              <div className="p-3.5 rounded-lg bg-muted/40 border border-border/60 space-y-2">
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
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Cycle Value:</span>
                  <span className="font-mono text-base font-bold text-foreground">
                    {formatCurrency(selectedBilling.amount)}
                  </span>
                </div>
              </div>

              {/* Generated Payment Milestones Breakdown (Ledgerly Pattern) */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <Milestone className="w-3.5 h-3.5 text-primary" />
                    <span>Payment Milestones</span>
                  </h4>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground font-mono">
                      {(selectedBilling.milestones || []).length} milestone{(selectedBilling.milestones || []).length === 1 ? '' : 's'}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setIsAddingMilestone((prev) => !prev)
                        setNewMsLabel(`Milestone ${(selectedBilling.milestones || []).length + 1}`)
                        setNewMsAmount('')
                        setNewMsDate(selectedBilling.period_start || getTodayIST())
                      }}
                      className="h-6 text-[11px] px-2 rounded-md font-medium gap-1 text-primary border-primary/30 hover:bg-primary/5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Milestone</span>
                    </Button>
                  </div>
                </div>

                {/* Inline Add Ad-Hoc Milestone Form */}
                {isAddingMilestone && (
                  <form onSubmit={handleAddAdHocMilestone} className="p-3 rounded-lg border border-primary/30 bg-primary/5 space-y-2.5 mb-2 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-primary">New Ad-Hoc Milestone</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setIsAddingMilestone(false)}
                        className="h-5 w-5 p-0 text-muted-foreground hover:text-foreground"
                      >
                        <X className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-1">
                        <Label className="text-[10px] text-muted-foreground uppercase font-semibold">Label</Label>
                        <Input
                          type="text"
                          required
                          value={newMsLabel}
                          onChange={(e) => setNewMsLabel(e.target.value)}
                          placeholder="e.g. Scope Addon"
                          className="h-7 text-xs rounded-md bg-background"
                        />
                      </div>
                      <div>
                        <Label className="text-[10px] text-muted-foreground uppercase font-semibold">Amount (₹)</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={newMsAmount}
                          onChange={(e) => setNewMsAmount(e.target.value)}
                          placeholder="0.00"
                          className="h-7 font-mono text-xs rounded-md bg-background"
                        />
                      </div>
                      <div>
                        <Label className="text-[10px] text-muted-foreground uppercase font-semibold">Due Date</Label>
                        <DatePicker
                          value={newMsDate}
                          onChange={(d) => setNewMsDate(d || getTodayIST())}
                          className="w-full h-7 text-xs rounded-md bg-background"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-1.5 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setIsAddingMilestone(false)}
                        className="h-7 text-xs px-2.5 rounded-md"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={isSavingMilestone}
                        className="h-7 text-xs px-3 rounded-md bg-primary text-primary-foreground hover:bg-primary/90"
                      >
                        {isSavingMilestone ? 'Adding...' : 'Add Milestone'}
                      </Button>
                    </div>
                  </form>
                )}

                <div className="space-y-2">
                  {(!selectedBilling.milestones || selectedBilling.milestones.length === 0) ? (
                    <div className="text-xs text-muted-foreground italic p-3 text-center border border-dashed rounded-lg">
                      No milestones recorded for this cycle.
                    </div>
                  ) : (
                    selectedBilling.milestones.map((ms) => {
                      const isPaid = ms.status === 'PAID'
                      return (
                        <div
                          key={ms.id}
                          className="p-2.5 rounded-lg border border-border/70 bg-card hover:border-foreground/20 transition-colors flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-foreground truncate">{ms.milestone_label}</p>
                            <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-2">
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-muted-foreground/70" />
                                {formatDateReadable(ms.date)}
                              </span>
                              {ms.paid_date && (
                                <span className="text-emerald-500 font-medium">
                                  Paid: {formatDateReadable(ms.paid_date)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono font-bold text-foreground">
                              {formatCurrency(ms.amount)}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] px-2 py-0.5 font-semibold uppercase tracking-wider rounded-sm",
                                isPaid
                                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                                  : ms.status === 'PENDING'
                                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                                    : "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                              )}
                            >
                              {ms.status}
                            </Badge>

                            {/* Quick Actions */}
                            <div className="flex items-center border-l border-border/60 pl-1.5 ml-1 gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className={cn(
                                  "h-7 w-7 p-0 rounded-md transition-colors",
                                  isPaid
                                    ? "text-emerald-500 hover:text-emerald-600 hover:bg-emerald-500/10"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                                title={isPaid ? "Mark as Pending" : "Mark Milestone as Paid"}
                                disabled={togglingMilestoneId === ms.id}
                                onClick={async (e) => {
                                  e.stopPropagation()
                                  setTogglingMilestoneId(ms.id)
                                  try {
                                    const res = await toggleRetainerMilestoneStatusAction({
                                      contractId: contract.id,
                                      billingId: selectedBilling.id,
                                      milestoneId: ms.id,
                                    })
                                    if (res.success && res.data) {
                                      setContract(res.data)
                                      const updatedB = (res.data.billing_history || []).find((b) => b.id === selectedBilling.id)
                                      if (updatedB) setSelectedBilling(updatedB)
                                      toast.success(`Milestone updated to ${isPaid ? 'PENDING' : 'PAID'}`)
                                    } else {
                                      toast.error(res.error || 'Failed to update milestone status')
                                    }
                                  } catch {
                                    toast.error('An error occurred updating milestone')
                                  } finally {
                                    setTogglingMilestoneId(null)
                                  }
                                }}
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </Button>

                              {/* Generate Invoice (if pending) / Generate Receipt (if paid) */}
                              {isPaid ? (
                                <Link
                                  href="/accounting/receipts"
                                  onClick={(e) => e.stopPropagation()}
                                  title="Generate Payment Receipt"
                                  className="h-7 w-7 flex items-center justify-center rounded-md text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10 transition-colors"
                                >
                                  <Receipt className="w-3.5 h-3.5" />
                                </Link>
                              ) : (
                                <Link
                                  href="/accounting/invoices"
                                  onClick={(e) => e.stopPropagation()}
                                  title="Generate Tax Invoice"
                                  className="h-7 w-7 flex items-center justify-center rounded-md text-blue-600 hover:text-blue-700 hover:bg-blue-500/10 transition-colors"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                </Link>
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 rounded-md text-muted-foreground hover:text-foreground"
                                title="Edit Milestone"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setEditingMilestone(ms)
                                }}
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                title="Delete Milestone"
                                disabled={deletingMilestoneId === ms.id || (selectedBilling.milestones || []).length <= 1}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  if ((selectedBilling.milestones || []).length <= 1) {
                                    toast.error('A cycle must have at least one payment milestone.')
                                    return
                                  }
                                  if (confirm(`Remove milestone "${ms.milestone_label}"?`)) {
                                    handleDeleteMilestone(ms.id)
                                  }
                                }}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>

              {/* Status Section */}
              <div className="p-3 rounded-lg border border-border/60 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-foreground">Cycle Settlement</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {selectedBilling.status === 'Paid'
                      ? `All milestones settled on ${selectedBilling.paid_date ? formatDateReadable(selectedBilling.paid_date) : 'due date'}`
                      : 'Pending milestone realization'}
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
                  {selectedBilling.status === 'Paid' ? 'Mark All Pending' : 'Mark All Paid'}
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

      {/* Edit Milestone Modal */}
      {selectedBilling && (
        <EditMilestoneModal
          contractId={contract.id}
          billingId={selectedBilling.id}
          milestone={editingMilestone}
          isOpen={!!editingMilestone}
          onClose={() => setEditingMilestone(null)}
          onSuccess={(updatedContract) => {
            setContract(updatedContract)
            const updatedB = (updatedContract.billing_history || []).find((b) => b.id === selectedBilling.id)
            if (updatedB) setSelectedBilling(updatedB)
          }}
        />
      )}
    </div>
  )
}
