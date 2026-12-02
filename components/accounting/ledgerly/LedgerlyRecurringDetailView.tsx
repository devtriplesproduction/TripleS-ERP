'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Clock, History, Plus, CheckCircle2, PauseCircle, PlayCircle } from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import {
  getRetainerContractById,
  addRetainerPriceVersionAction,
  toggleRetainerBillingRecordStatusAction,
  toggleRetainerStatusAction,
} from '@/lib/actions/accounting'
import type { RetainerContract } from '@/types/accounting'

interface LedgerlyRecurringDetailViewProps {
  initialContract: RetainerContract
}

export function LedgerlyRecurringDetailView({ initialContract }: LedgerlyRecurringDetailViewProps) {
  const router = useRouter()
  const [contract, setContract] = useState<RetainerContract>(initialContract)
  const [isNewVerOpen, setIsNewVerOpen] = useState(false)
  const [newPrice, setNewPrice] = useState('')
  const [effectiveDate, setEffectiveDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [isSubmitting, setIsSubmitting] = useState(false)

  const refreshContract = async () => {
    const res = await getRetainerContractById(contract.id)
    if (res.success && res.data) {
      setContract(res.data)
    }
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

  const versions = contract.price_versions || []
  const billingHistory = contract.billing_history || []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mb-2 pl-0 text-muted-foreground hover:text-foreground"
            onClick={() => router.push('/accounting/recurring')}
          >
            <ArrowLeft className="h-4 w-4" /> Back to Retainer Contracts
          </Button>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{contract.contract_name}</h1>
            <Badge
              variant="outline"
              className={cn(
                contract.status === 'Active'
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
              )}
            >
              {contract.status}
            </Badge>
          </div>
          <p className="text-muted-foreground mt-0.5 text-xs sm:text-sm">
            {contract.client_name} • {contract.service} • ₹{Number(contract.monthly_price).toLocaleString('en-IN')}/mo
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={handleToggleContractStatus}>
            {contract.status === 'Active' ? (
              <>
                <PauseCircle className="h-4 w-4" /> Pause Contract
              </>
            ) : (
              <>
                <PlayCircle className="h-4 w-4" /> Resume Contract
              </>
            )}
          </Button>
          <Button type="button" onClick={() => setIsNewVerOpen(true)}>
            <Plus className="h-4 w-4" /> New Price Version
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="bg-card border border-border rounded-xl shadow-xs">
          <CardHeader className="px-5 py-4 border-b border-border">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <History size={16} className="text-primary" /> Price Versions
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-3">
            {versions.length === 0 ? (
              <p className="text-xs text-muted-foreground">No price versions recorded.</p>
            ) : (
              versions.map((v, idx) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between p-3.5 rounded-lg bg-muted/30 border border-border"
                >
                  <div>
                    <p className="text-sm font-bold text-foreground">
                      ₹{Number(v.monthly_price).toLocaleString('en-IN')}/mo
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Effective from {v.effective_date}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px]">
                    {v.is_current ? 'Current' : `v${versions.length - idx}`}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="bg-card border border-border rounded-xl shadow-xs">
          <CardHeader className="px-5 py-4 border-b border-border">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Clock size={16} className="text-primary" /> Billing Schedule & History
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-3">
            {billingHistory.length === 0 ? (
              <p className="text-xs text-muted-foreground">No billing instances recorded yet.</p>
            ) : (
              billingHistory.map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between p-3.5 rounded-lg bg-muted/30 border border-border"
                >
                  <div>
                    <p className="text-sm font-semibold text-foreground">{rec.month_label}</p>
                    <p className="text-xs text-muted-foreground">
                      ₹{Number(rec.amount).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleToggleBillingStatus(rec.id)}
                    className={cn(
                      rec.status === 'Paid'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                        : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                    )}
                  >
                    <CheckCircle2 size={14} />
                    {rec.status}
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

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
