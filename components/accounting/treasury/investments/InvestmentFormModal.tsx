'use client'

import { useState, useEffect } from 'react'
import { format } from 'date-fns'
import { TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown } from '@/components/ui/Dropdown'
import { upsertInvestmentAction } from '@/lib/actions/accounting-investments'
import type {
  InvestmentStatus,
  InvestmentWithStats,
} from '@/types/accounting-treasury'

type InvestmentMode = 'ONE_TIME' | 'LUMPSUM' | 'MONTHLY_SIP'

const INVESTMENT_MODE_LABELS: Record<InvestmentMode, string> = {
  ONE_TIME: 'One-Time Investment',
  LUMPSUM: 'Lumpsum Investment',
  MONTHLY_SIP: 'Monthly (SIP)',
}

interface InvestmentFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  investmentToEdit?: InvestmentWithStats | null
  onSuccess: () => void
}

export function InvestmentFormModal({
  open,
  onOpenChange,
  investmentToEdit,
  onSuccess,
}: InvestmentFormModalProps) {
  const isEditing = Boolean(investmentToEdit)
  const today = format(new Date(), 'yyyy-MM-dd')

  const [name, setName] = useState('')
  const [investmentMode, setInvestmentMode] = useState<InvestmentMode>('ONE_TIME')
  const [investedAmount, setInvestedAmount] = useState('')
  const [startDate, setStartDate] = useState(today)
  const [status, setStatus] = useState<InvestmentStatus>('ACTIVE')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (investmentToEdit) {
      setName(investmentToEdit.name)
      const rawPlatform = (investmentToEdit.platform_or_institution || '').toLowerCase()
      setInvestmentMode(
        rawPlatform.includes('monthly') || rawPlatform.includes('sip')
          ? 'MONTHLY_SIP'
          : rawPlatform.includes('lumpsum')
            ? 'LUMPSUM'
            : 'ONE_TIME'
      )
      setInvestedAmount(String(investmentToEdit.invested_amount))
      setStartDate(investmentToEdit.start_date)
      setStatus(investmentToEdit.status)
    } else {
      setName('')
      setInvestmentMode('ONE_TIME')
      setInvestedAmount('')
      setStartDate(today)
      setStatus('ACTIVE')
    }
  }, [open, investmentToEdit, today])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('Investment name is required')
      return
    }
    const invAmt = parseFloat(investedAmount)
    if (isNaN(invAmt) || invAmt < 0) {
      toast.error('Enter a valid amount')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await upsertInvestmentAction({
        id: investmentToEdit?.id,
        name: name.trim(),
        investment_type: investmentToEdit?.investment_type || 'OTHER',
        platform_or_institution: INVESTMENT_MODE_LABELS[investmentMode],
        folio_or_account_no: investmentToEdit?.folio_or_account_no || null,
        invested_amount: invAmt,
        current_value: isEditing ? investmentToEdit!.current_value : invAmt,
        expected_return_rate: investmentToEdit?.expected_return_rate || 0,
        start_date: startDate,
        maturity_date: investmentToEdit?.maturity_date || null,
        status,
        notes: investmentToEdit?.notes || null,
      })

      if (!res.success) {
        toast.error(res.error || 'Failed to save investment')
        return
      }
      toast.success(isEditing ? 'Investment updated' : 'Investment added')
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
              <TrendingUp className="h-4 w-4 text-primary" />
            </div>
              <DialogTitle className="text-lg font-bold">
                {isEditing ? 'Edit Investment' : 'Add Company Investment'}
              </DialogTitle>
            </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 custom-scrollbar">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Investment Name *
                </Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., HDFC Corporate FD, Nifty 50 Index"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Type *</Label>
                <Dropdown
                  searchable={false}
                  value={investmentMode}
                  onChange={(v) => setInvestmentMode(v as InvestmentMode)}
                  options={[
                    { value: 'ONE_TIME', label: 'One-Time Investment' },
                    { value: 'LUMPSUM', label: 'Lumpsum Investment' },
                    { value: 'MONTHLY_SIP', label: 'Monthly (SIP)' },
                  ]}
                  contentClassName="z-[220]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-medium text-muted-foreground truncate block">
                  Invested Amount (₹) *
                </Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={investedAmount}
                  onChange={(e) => setInvestedAmount(e.target.value)}
                  placeholder="100000"
                  required
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-medium text-muted-foreground">Start Date *</Label>
                <DatePicker
                  value={startDate}
                  displayFormat="DD MMM YYYY"
                  onChange={(d) => d && setStartDate(d)}
                />
              </div>
            </div>

            {isEditing && (
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Status</Label>
                <Dropdown
                  searchable={false}
                  value={status}
                  onChange={(v) => setStatus(v as InvestmentStatus)}
                  options={[
                    { value: 'ACTIVE', label: 'Active' },
                    { value: 'MATURED', label: 'Matured' },
                    { value: 'REDEEMED', label: 'Redeemed' },
                  ]}
                  contentClassName="z-[220]"
                />
              </div>
            )}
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
              {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Investment'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
