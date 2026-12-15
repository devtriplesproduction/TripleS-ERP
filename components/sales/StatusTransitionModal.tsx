'use client'

import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  SALES_CURRENCIES,
  SALES_LOST_REASONS,
  type SalesCurrency,
  type SalesLead,
  type SalesLostReason,
  type SalesStatus,
} from '@/types/sales'
import { getTodayISTDateString, isOpenSalesStatus } from '@/lib/validations/sales'
import { updateSalesLeadStatusAction } from '@/lib/actions/sales'

interface StatusTransitionModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lead: SalesLead | null
  targetStatus: SalesStatus | null
  onSuccess?: (updatedLead: SalesLead) => void
}

export function StatusTransitionModal({
  open,
  onOpenChange,
  lead,
  targetStatus,
  onSuccess,
}: StatusTransitionModalProps) {
  const [submitting, setSubmitting] = useState(false)
  const [nextFollowUpDate, setNextFollowUpDate] = useState(getTodayISTDateString())
  const [finalDealValue, setFinalDealValue] = useState('')
  const [finalDealCurrency, setFinalDealCurrency] = useState<SalesCurrency>('INR')
  const [lostReason, setLostReason] = useState<SalesLostReason | ''>('')
  const [lostReasonNote, setLostReasonNote] = useState('')

  useEffect(() => {
    if (!open || !lead) return
    setNextFollowUpDate(lead.next_follow_up_date || getTodayISTDateString())
    setFinalDealValue(
      lead.final_deal_value != null
        ? String(lead.final_deal_value)
        : lead.latest_quote_amount != null
        ? String(lead.latest_quote_amount)
        : ''
    )
    setFinalDealCurrency(lead.final_deal_currency || lead.latest_quote_currency || 'INR')
    setLostReason(lead.lost_reason || '')
    setLostReasonNote(lead.lost_reason_note || '')
  }, [open, lead, targetStatus])

  if (!lead || !targetStatus) return null

  const isOpenTarget = isOpenSalesStatus(targetStatus)

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault()

    if (isOpenTarget && !nextFollowUpDate) {
      toast.error('Next follow-up date is required for open statuses.')
      return
    }
    if (targetStatus === 'Lost' && !lostReason) {
      toast.error('Please select a Lost reason.')
      return
    }
    if (targetStatus === 'Lost' && lostReason === 'Other' && !lostReasonNote.trim()) {
      toast.error('Please enter details for "Other" lost reason.')
      return
    }

    setSubmitting(true)
    try {
      const res = await updateSalesLeadStatusAction({
        leadId: lead.id,
        status: targetStatus,
        next_follow_up_date: isOpenTarget ? nextFollowUpDate : null,
        final_deal_value:
          targetStatus === 'Won' && finalDealValue ? Number(finalDealValue) : null,
        final_deal_currency: targetStatus === 'Won' ? finalDealCurrency : null,
        lost_reason: targetStatus === 'Lost' ? lostReason : null,
        lost_reason_note: targetStatus === 'Lost' ? lostReasonNote : null,
      })

      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to update status')
        return
      }

      toast.success(`Moved ${lead.lead_code} to ${targetStatus}`)
      onOpenChange(false)
      onSuccess?.(res.data)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90dvh] p-0 overflow-hidden flex flex-col gap-0">
        <DialogHeader className="static px-5 sm:px-6 pt-5 pb-3.5 border-b border-border/60 bg-popover shrink-0">
          <DialogTitle>
            Move {lead.lead_code} to {targetStatus}
          </DialogTitle>
          <DialogDescription>
            {lead.name}
            {lead.business_name ? ` (${lead.business_name})` : ''}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirm} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
          {isOpenTarget && (
            <div className="space-y-1.5">
              <Label>Next Follow-Up Date *</Label>
              <DatePicker
                value={nextFollowUpDate}
                onChange={(d) => setNextFollowUpDate(d)}
                displayFormat="DD MMM YYYY"
                placeholder="Pick follow-up date"
              />
            </div>
          )}

          {targetStatus === 'Won' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="transition-deal-val">Final Deal Value</Label>
                <Input
                  id="transition-deal-val"
                  type="number"
                  min="0"
                  step="0.01"
                  value={finalDealValue}
                  onChange={(e) => setFinalDealValue(e.target.value)}
                  placeholder="Amount"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Currency</Label>
                <Select
                  value={finalDealCurrency}
                  onValueChange={(val) => {
                    if (val) setFinalDealCurrency(val as SalesCurrency)
                  }}
                >
                  <SelectTrigger className="w-full h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SALES_CURRENCIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {targetStatus === 'Lost' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Lost Reason *</Label>
                <Select
                  value={lostReason || '__none__'}
                  onValueChange={(val) =>
                    setLostReason(val === '__none__' || !val ? '' : (val as SalesLostReason))
                  }
                >
                  <SelectTrigger className="w-full h-9">
                    <SelectValue>{lostReason || 'Select reason...'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {SALES_LOST_REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="transition-lost-note">
                  Notes {lostReason === 'Other' ? '*' : '(optional)'}
                </Label>
                <Textarea
                  id="transition-lost-note"
                  value={lostReasonNote}
                  onChange={(e) => setLostReasonNote(e.target.value)}
                  rows={2}
                  required={lostReason === 'Other'}
                />
              </div>
            </div>
          )}

          </div>

          <DialogFooter className="static mx-0 mb-0 mt-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/30 flex-row justify-center sm:justify-center gap-3 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Confirm Move
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
