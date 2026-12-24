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
  InvestmentType,
  InvestmentWithStats,
} from '@/types/accounting-treasury'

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
  const [investmentType, setInvestmentType] = useState<InvestmentType>('FD')
  const [platform, setPlatform] = useState('')
  const [folioNo, setFolioNo] = useState('')
  const [investedAmount, setInvestedAmount] = useState('')
  const [currentValue, setCurrentValue] = useState('')
  const [expectedRate, setExpectedRate] = useState('7.5')
  const [startDate, setStartDate] = useState(today)
  const [maturityDate, setMaturityDate] = useState('')
  const [status, setStatus] = useState<InvestmentStatus>('ACTIVE')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (investmentToEdit) {
      setName(investmentToEdit.name)
      setInvestmentType(investmentToEdit.investment_type)
      setPlatform(investmentToEdit.platform_or_institution)
      setFolioNo(investmentToEdit.folio_or_account_no || '')
      setInvestedAmount(String(investmentToEdit.invested_amount))
      setCurrentValue(String(investmentToEdit.current_value))
      setExpectedRate(String(investmentToEdit.expected_return_rate))
      setStartDate(investmentToEdit.start_date)
      setMaturityDate(investmentToEdit.maturity_date || '')
      setStatus(investmentToEdit.status)
      setNotes(investmentToEdit.notes || '')
    } else {
      setName('')
      setInvestmentType('FD')
      setPlatform('')
      setFolioNo('')
      setInvestedAmount('')
      setCurrentValue('')
      setExpectedRate('7.5')
      setStartDate(today)
      setMaturityDate('')
      setStatus('ACTIVE')
      setNotes('')
    }
  }, [open, investmentToEdit, today])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !platform.trim()) {
      toast.error('Investment name and platform/institution are required')
      return
    }
    const invAmt = parseFloat(investedAmount)
    const curVal = currentValue === '' ? invAmt : parseFloat(currentValue)
    if (isNaN(invAmt) || invAmt < 0 || isNaN(curVal) || curVal < 0) {
      toast.error('Enter valid amounts')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await upsertInvestmentAction({
        id: investmentToEdit?.id,
        name: name.trim(),
        investment_type: investmentType,
        platform_or_institution: platform.trim(),
        folio_or_account_no: folioNo.trim() || null,
        invested_amount: invAmt,
        current_value: curVal,
        expected_return_rate: parseFloat(expectedRate) || 0,
        start_date: startDate,
        maturity_date: maturityDate || null,
        status,
        notes: notes.trim() || null,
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
                  value={investmentType}
                  onChange={(v) => setInvestmentType(v as InvestmentType)}
                  options={[
                    { value: 'FD', label: 'Fixed Deposit (FD)' },
                    { value: 'MUTUAL_FUND', label: 'Mutual Fund' },
                    { value: 'EQUITY', label: 'Equity / Stocks' },
                    { value: 'GOLD', label: 'Gold' },
                    { value: 'BONDS', label: 'Bonds' },
                    { value: 'REAL_ESTATE', label: 'Real Estate' },
                    { value: 'EQUIPMENT_ASSET', label: 'Equipment Asset' },
                    { value: 'OTHER', label: 'Other' },
                  ]}
                  contentClassName="z-[220]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Platform / Institution *
                </Label>
                <Input
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  placeholder="e.g., HDFC Bank, Zerodha Coin"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Folio / Account No.
                </Label>
                <Input
                  value={folioNo}
                  onChange={(e) => setFolioNo(e.target.value)}
                  placeholder="Optional"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Invested Amount (₹) *
                </Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={investedAmount}
                  onChange={(e) => {
                    setInvestedAmount(e.target.value)
                    if (!isEditing && currentValue === '') {
                      setCurrentValue(e.target.value)
                    }
                  }}
                  placeholder="100000"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Current Value (₹) *
                </Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={currentValue}
                  onChange={(e) => setCurrentValue(e.target.value)}
                  placeholder="100000"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Expected Return (% p.a.)
                </Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={expectedRate}
                  onChange={(e) => setExpectedRate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Start Date *</Label>
                <DatePicker
                  value={startDate}
                  displayFormat="DD MMM YYYY"
                  onChange={(d) => d && setStartDate(d)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Maturity Date (Optional)
                </Label>
                <DatePicker
                  value={maturityDate}
                  displayFormat="DD MMM YYYY"
                  placeholder="Optional"
                  onChange={(d) => setMaturityDate(d || '')}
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

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Notes</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional remarks"
              />
            </div>
          </div>

          <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/20 flex items-center justify-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              className="h-9"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" className="h-9 btn-primary-glow" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Investment'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
