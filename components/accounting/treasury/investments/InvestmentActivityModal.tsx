'use client'

import { useState, useEffect } from 'react'
import { format } from 'date-fns'
import { Activity } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown } from '@/components/ui/Dropdown'
import { recordInvestmentActivityAction } from '@/lib/actions/accounting-investments'
import type { InvestmentTxType, InvestmentWithStats } from '@/types/accounting-treasury'

interface InvestmentActivityModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  investment: InvestmentWithStats | null
  onSuccess: () => void
}

export function InvestmentActivityModal({
  open,
  onOpenChange,
  investment,
  onSuccess,
}: InvestmentActivityModalProps) {
  const today = format(new Date(), 'yyyy-MM-dd')
  const [txType, setTxType] = useState<InvestmentTxType>('ADD_CAPITAL')
  const [txDate, setTxDate] = useState(today)
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open || !investment) return
    setTxType('ADD_CAPITAL')
    setTxDate(today)
    setAmount('')
    setNotes('')
  }, [open, investment, today])

  if (!investment) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const amt = parseFloat(amount)
    if (isNaN(amt) || amt < 0) {
      toast.error('Enter a valid amount')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await recordInvestmentActivityAction({
        investment_id: investment.id,
        tx_type: txType,
        tx_date: txDate,
        amount: amt,
        notes: notes.trim() || null,
      })

      if (!res.success) {
        toast.error(res.error || 'Failed to record activity')
        return
      }
      toast.success('Investment activity recorded')
      onOpenChange(false)
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="!backdrop-blur-none data-closed:!animate-none"
        className="max-w-lg sm:max-w-xl bg-card border-border text-foreground rounded-2xl !p-0 flex flex-col max-h-[88dvh] overflow-hidden shadow-2xl data-closed:!animate-none"
      >
        <DialogHeader className="!static shrink-0 px-5 sm:px-6 py-4 border-b border-border/60">
          <div className="flex items-center gap-3 pr-8">
            <div className="w-9 h-9 rounded-xl bg-muted/60 border border-border flex items-center justify-center shrink-0">
              <Activity className="h-4 w-4 text-primary" />
            </div>
              <DialogTitle className="text-lg font-bold">Log Investment Activity</DialogTitle>
            </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 custom-scrollbar">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Activity Type *</Label>
                <Dropdown
                  searchable={false}
                  value={txType}
                  onChange={(v) => setTxType(v as InvestmentTxType)}
                  options={[
                    { value: 'ADD_CAPITAL', label: 'Add Capital / SIP' },
                    { value: 'VALUATION_UPDATE', label: 'Update Current Value' },
                    { value: 'DIVIDEND_INTEREST', label: 'Record Dividend / Interest' },
                    { value: 'REDEEM', label: 'Redeem / Withdraw' },
                  ]}
                  contentClassName="z-[220]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Date *</Label>
                <DatePicker
                  value={txDate}
                  displayFormat="DD MMM YYYY"
                  onChange={(d) => d && setTxDate(d)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                {txType === 'VALUATION_UPDATE' ? 'New Current Value (₹) *' : 'Amount (₹) *'}
              </Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={txType === 'VALUATION_UPDATE' ? String(investment.current_value) : '10000'}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Notes</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional remarks"
              />
            </div>
          </div>

          <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/20 grid grid-cols-2 sm:flex sm:items-center sm:justify-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto h-9"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" className="w-full sm:w-auto h-9 btn-primary-glow" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : 'Save Activity'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
