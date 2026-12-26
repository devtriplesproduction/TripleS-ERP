'use client'

import { useState, useEffect } from 'react'
import { format } from 'date-fns'
import { IndianRupee } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown } from '@/components/ui/Dropdown'
import { recordLoanRepaymentAction } from '@/lib/actions/accounting-loans'
import type { LoanWithStats } from '@/types/accounting-treasury'

interface LoanRepaymentModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loan: LoanWithStats | null
  onSuccess: () => void
}

export function LoanRepaymentModal({
  open,
  onOpenChange,
  loan,
  onSuccess,
}: LoanRepaymentModalProps) {
  const today = format(new Date(), 'yyyy-MM-dd')
  const [paymentDate, setPaymentDate] = useState(today)
  const [amountPaid, setAmountPaid] = useState('')
  const [principalComp, setPrincipalComp] = useState('')
  const [interestComp, setInterestComp] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open || !loan) return
    const defaultTotal = loan.emi_amount > 0 ? loan.emi_amount : loan.outstanding_principal
    const monthlyRate = loan.interest_rate_annual / 12 / 100
    const estInterest =
      loan.interest_type === 'FLAT'
        ? Math.round(loan.principal_amount * monthlyRate * 100) / 100
        : Math.round(loan.outstanding_principal * monthlyRate * 100) / 100
    const clampedInterest = Math.min(defaultTotal, Math.max(0, estInterest))
    const estPrincipal = Math.max(0, Math.round((defaultTotal - clampedInterest) * 100) / 100)

    setPaymentDate(today)
    setAmountPaid(String(defaultTotal))
    setPrincipalComp(String(estPrincipal))
    setInterestComp(String(clampedInterest))
    setPaymentMethod('BANK_TRANSFER')
    setReferenceNumber('')
    setNotes('')
  }, [open, loan, today])

  if (!loan) return null

  const handleTotalChange = (val: string) => {
    setAmountPaid(val)
    const tot = parseFloat(val) || 0
    const intVal = parseFloat(interestComp) || 0
    setPrincipalComp(String(Math.max(0, Math.round((tot - intVal) * 100) / 100)))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const totalVal = parseFloat(amountPaid)
    const pVal = parseFloat(principalComp) || 0
    const iVal = parseFloat(interestComp) || 0

    if (isNaN(totalVal) || totalVal <= 0) {
      toast.error('Amount paid must be greater than 0')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await recordLoanRepaymentAction({
        loan_id: loan.id,
        payment_date: paymentDate,
        amount_paid: totalVal,
        principal_component: pVal,
        interest_component: iVal,
        payment_method: paymentMethod,
        reference_number: referenceNumber.trim() || null,
        notes: notes.trim() || null,
      })

      if (!res.success) {
        toast.error(res.error || 'Failed to record payment')
        return
      }

      toast.success('Repayment recorded')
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
              <IndianRupee className="h-4 w-4 text-primary" />
            </div>
              <DialogTitle className="text-lg font-bold">Record EMI / Payment</DialogTitle>
            </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 custom-scrollbar">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/70 bg-muted/20 p-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Outstanding Principal
                </p>
                <p className="text-sm font-bold font-mono text-foreground tabular-nums mt-0.5">
                  ₹{loan.outstanding_principal.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Total Interest Paid
                </p>
                <p className="text-sm font-bold font-mono text-rose-600/90 dark:text-rose-400/85 tabular-nums mt-0.5">
                  ₹{loan.interest_paid.toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Payment Date *
                </Label>
                <DatePicker
                  value={paymentDate}
                  displayFormat="DD MMM YYYY"
                  onChange={(d) => d && setPaymentDate(d)}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Total Amount Paid (₹) *
                </Label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amountPaid}
                  onChange={(e) => handleTotalChange(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Principal Component (₹)
                </Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={principalComp}
                  onChange={(e) => setPrincipalComp(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Interest Component (₹)
                </Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={interestComp}
                  onChange={(e) => {
                    setInterestComp(e.target.value)
                    const tot = parseFloat(amountPaid) || 0
                    const iVal = parseFloat(e.target.value) || 0
                    setPrincipalComp(String(Math.max(0, Math.round((tot - iVal) * 100) / 100)))
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Payment Mode</Label>
                <Dropdown
                  searchable={false}
                  value={paymentMethod}
                  onChange={setPaymentMethod}
                  options={[
                    { value: 'BANK_TRANSFER', label: 'Bank Transfer / Auto-Debit' },
                    { value: 'UPI', label: 'UPI' },
                    { value: 'CASH', label: 'Cash' },
                  ]}
                  contentClassName="z-[220]"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Reference / UTR</Label>
                <Input
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="Optional"
                />
              </div>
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
              {isSubmitting ? 'Saving...' : 'Record Payment'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
