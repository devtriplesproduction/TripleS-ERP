'use client'

import { useState, useEffect } from 'react'
import { format } from 'date-fns'
import { Landmark } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown } from '@/components/ui/Dropdown'
import { upsertLoanAction } from '@/lib/actions/accounting-loans'
import type {
  LoanDirection,
  LoanInterestType,
  LoanStatus,
  LoanType,
  LoanWithStats,
} from '@/types/accounting-treasury'

interface LoanFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loanToEdit?: LoanWithStats | null
  onSuccess: () => void
}

function computeEstimatedEmi(
  principal: number,
  annualRate: number,
  tenureMonths: number,
  interestType: LoanInterestType
): number {
  if (principal <= 0 || tenureMonths <= 0) return 0
  if (annualRate <= 0) return Math.round((principal / tenureMonths) * 100) / 100

  if (interestType === 'FLAT') {
    const totalInterest = principal * (annualRate / 100) * (tenureMonths / 12)
    return Math.round(((principal + totalInterest) / tenureMonths) * 100) / 100
  }

  const r = annualRate / 12 / 100
  const factor = Math.pow(1 + r, tenureMonths)
  const emi = (principal * r * factor) / (factor - 1)
  return Math.round(emi * 100) / 100
}

export function LoanFormModal({
  open,
  onOpenChange,
  loanToEdit,
  onSuccess,
}: LoanFormModalProps) {
  const isEditing = Boolean(loanToEdit)
  const today = format(new Date(), 'yyyy-MM-dd')

  const [loanName, setLoanName] = useState('')
  const [lenderOrParty, setLenderOrParty] = useState('')
  const [direction, setDirection] = useState<LoanDirection>('BORROWED')
  const [loanType, setLoanType] = useState<LoanType>('TERM_LOAN')
  const [principal, setPrincipal] = useState('')
  const [interestRate, setInterestRate] = useState('10')
  const [interestType, setInterestType] = useState<LoanInterestType>('REDUCING')
  const [tenureMonths, setTenureMonths] = useState('12')
  const [emiAmount, setEmiAmount] = useState('')
  const [emiTouched, setEmiTouched] = useState(false)
  const [startDate, setStartDate] = useState(today)
  const [paymentAccount, setPaymentAccount] = useState('')
  const [status, setStatus] = useState<LoanStatus>('ACTIVE')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (loanToEdit) {
      setLoanName(loanToEdit.loan_name)
      setLenderOrParty(loanToEdit.lender_or_party)
      setDirection(loanToEdit.loan_direction)
      setLoanType(loanToEdit.loan_type)
      setPrincipal(String(loanToEdit.principal_amount))
      setInterestRate(String(loanToEdit.interest_rate_annual))
      setInterestType(loanToEdit.interest_type)
      setTenureMonths(String(loanToEdit.tenure_months))
      setEmiAmount(String(loanToEdit.emi_amount))
      setEmiTouched(true)
      setStartDate(loanToEdit.start_date)
      setPaymentAccount(loanToEdit.payment_account || '')
      setStatus(loanToEdit.status)
      setNotes(loanToEdit.notes || '')
    } else {
      setLoanName('')
      setLenderOrParty('')
      setDirection('BORROWED')
      setLoanType('TERM_LOAN')
      setPrincipal('')
      setInterestRate('10')
      setInterestType('REDUCING')
      setTenureMonths('12')
      setEmiAmount('')
      setEmiTouched(false)
      setStartDate(today)
      setPaymentAccount('')
      setStatus('ACTIVE')
      setNotes('')
    }
  }, [open, loanToEdit, today])

  const recalcEmi = (p: string, r: string, t: string, iType: LoanInterestType, force = false) => {
    if (emiTouched && !force) return
    const est = computeEstimatedEmi(parseFloat(p) || 0, parseFloat(r) || 0, parseInt(t, 10) || 0, iType)
    setEmiAmount(est > 0 ? String(est) : '')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!loanName.trim() || !lenderOrParty.trim()) {
      toast.error('Loan name and lender/party are required')
      return
    }
    const pVal = parseFloat(principal)
    if (isNaN(pVal) || pVal <= 0) {
      toast.error('Principal must be greater than 0')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await upsertLoanAction({
        id: loanToEdit?.id,
        loan_name: loanName.trim(),
        lender_or_party: lenderOrParty.trim(),
        loan_direction: direction,
        loan_type: loanType,
        principal_amount: pVal,
        interest_rate_annual: parseFloat(interestRate) || 0,
        interest_type: interestType,
        tenure_months: parseInt(tenureMonths, 10) || 12,
        emi_amount: parseFloat(emiAmount) || 0,
        start_date: startDate,
        next_due_date: loanToEdit?.next_due_date || null,
        payment_account: paymentAccount.trim() || null,
        status,
        notes: notes.trim() || null,
      })

      if (!res.success) {
        toast.error(res.error || 'Failed to save loan')
        return
      }
      toast.success(isEditing ? 'Loan updated' : 'Loan added')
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
              <Landmark className="h-4 w-4 text-primary" />
            </div>
              <DialogTitle className="text-lg font-bold">
                {isEditing ? 'Edit Loan' : 'Add Loan / Credit Facility'}
              </DialogTitle>
            </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 custom-scrollbar">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Loan Name *</Label>
                <Input
                  value={loanName}
                  onChange={(e) => setLoanName(e.target.value)}
                  placeholder="e.g., Camera Equipment Loan"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Lender / Party *
                </Label>
                <Input
                  value={lenderOrParty}
                  onChange={(e) => setLenderOrParty(e.target.value)}
                  placeholder="e.g., HDFC Bank, Janakalyan Bank"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Direction *</Label>
                <Dropdown
                  searchable={false}
                  value={direction}
                  onChange={(v) => setDirection(v as LoanDirection)}
                  options={[
                    { value: 'BORROWED', label: 'Loan Taken (Liability)' },
                    { value: 'LENT', label: 'Loan Given (Receivable)' },
                  ]}
                  contentClassName="z-[220]"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Loan Type *</Label>
                <Dropdown
                  searchable={false}
                  value={loanType}
                  onChange={(v) => setLoanType(v as LoanType)}
                  options={[
                    { value: 'TERM_LOAN', label: 'Term Loan' },
                    { value: 'VEHICLE', label: 'Vehicle Loan' },
                    { value: 'EQUIPMENT', label: 'Equipment Loan' },
                    { value: 'WORKING_CAPITAL', label: 'Working Capital' },
                    { value: 'PERSONAL', label: 'Personal / Director' },
                    { value: 'OTHER', label: 'Other' },
                  ]}
                  contentClassName="z-[220]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Principal (₹) *</Label>
                <Input
                  type="number"
                  min="1"
                  step="0.01"
                  value={principal}
                  onChange={(e) => {
                    setPrincipal(e.target.value)
                    recalcEmi(e.target.value, interestRate, tenureMonths, interestType)
                  }}
                  placeholder="500000"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Interest (% p.a.)
                </Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={interestRate}
                  onChange={(e) => {
                    setInterestRate(e.target.value)
                    recalcEmi(principal, e.target.value, tenureMonths, interestType)
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Tenure (Months)</Label>
                <Input
                  type="number"
                  min="1"
                  value={tenureMonths}
                  onChange={(e) => {
                    setTenureMonths(e.target.value)
                    recalcEmi(principal, interestRate, e.target.value, interestType)
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Interest Type</Label>
                <Dropdown
                  searchable={false}
                  value={interestType}
                  onChange={(v) => {
                    const next = v as LoanInterestType
                    setInterestType(next)
                    recalcEmi(principal, interestRate, tenureMonths, next, true)
                  }}
                  options={[
                    { value: 'REDUCING', label: 'Reducing Balance' },
                    { value: 'FLAT', label: 'Flat Rate' },
                  ]}
                  contentClassName="z-[220]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Monthly EMI (₹)
                </Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={emiAmount}
                  onChange={(e) => {
                    setEmiTouched(true)
                    setEmiAmount(e.target.value)
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Start Date *</Label>
                <DatePicker
                  value={startDate}
                  displayFormat="DD MMM YYYY"
                  onChange={(d) => d && setStartDate(d)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Payment Account / Bank
                </Label>
                <Input
                  value={paymentAccount}
                  onChange={(e) => setPaymentAccount(e.target.value)}
                  placeholder="e.g., HDFC Corporate Current"
                />
              </div>
              {isEditing && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Status</Label>
                  <Dropdown
                    searchable={false}
                    value={status}
                    onChange={(v) => setStatus(v as LoanStatus)}
                    options={[
                      { value: 'ACTIVE', label: 'Active' },
                      { value: 'CLOSED', label: 'Closed' },
                      { value: 'DEFAULTED', label: 'Defaulted' },
                    ]}
                    contentClassName="z-[220]"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Notes</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional loan account number or remarks"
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
              {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Loan'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
