'use client'

import { useState, useEffect } from 'react'
import { format } from 'date-fns'
import { Banknote } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown } from '@/components/ui/Dropdown'
import { upsertPettyCashEntryAction } from '@/lib/actions/accounting-petty-cash'
import type {
  PettyCashEntry,
  PettyCashEntryType,
  PettyCashFundWithStats,
  PettyCashPaymentMethod,
} from '@/types/accounting-treasury'

interface PettyCashTransactionModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  funds: PettyCashFundWithStats[]
  defaultFundId?: string
  defaultType?: PettyCashEntryType
  entryToEdit?: PettyCashEntry | null
  onSuccess: () => void
}

const EXPENSE_CATEGORIES = [
  'Office Supplies',
  'Tea / Snacks',
  'Local Travel',
  'Courier / Postage',
  'Cleaning / Maintenance',
  'Misc Shoot Expense',
  'Other',
]

const TOPUP_CATEGORIES = ['Cash Withdrawal', 'Bank Replenishment', 'Imprest Top-Up', 'Other']

export function PettyCashTransactionModal({
  open,
  onOpenChange,
  funds,
  defaultFundId,
  defaultType = 'EXPENSE',
  entryToEdit,
  onSuccess,
}: PettyCashTransactionModalProps) {
  const isEditing = Boolean(entryToEdit)
  const today = format(new Date(), 'yyyy-MM-dd')

  const [fundId, setFundId] = useState('')
  const [entryType, setEntryType] = useState<PettyCashEntryType>(defaultType)
  const [entryDate, setEntryDate] = useState(today)
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0])
  const [description, setDescription] = useState('')
  const [recipientName, setRecipientName] = useState('')
  const [voucherNumber, setVoucherNumber] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PettyCashPaymentMethod>('CASH')
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [allowOverdraft, setAllowOverdraft] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (entryToEdit) {
      setFundId(entryToEdit.fund_id)
      setEntryType(entryToEdit.entry_type)
      setEntryDate(entryToEdit.entry_date)
      setCategory(entryToEdit.category)
      setDescription(entryToEdit.description)
      setRecipientName(entryToEdit.recipient_name || '')
      setVoucherNumber(entryToEdit.voucher_number || '')
      setPaymentMethod(entryToEdit.payment_method)
      setAmount(String(entryToEdit.amount))
      setNotes(entryToEdit.notes || '')
      setAllowOverdraft(false)
    } else {
      const initialFund = defaultFundId || funds[0]?.id || ''
      setFundId(initialFund)
      setEntryType(defaultType)
      setEntryDate(today)
      setCategory(defaultType === 'TOPUP' ? TOPUP_CATEGORIES[0] : EXPENSE_CATEGORIES[0])
      setDescription('')
      setRecipientName('')
      setVoucherNumber('')
      setPaymentMethod(defaultType === 'TOPUP' ? 'BANK_TRANSFER' : 'CASH')
      setAmount('')
      setNotes('')
      setAllowOverdraft(false)
    }
  }, [open, entryToEdit, defaultFundId, defaultType, funds, today])

  const selectedFund = funds.find((f) => f.id === fundId)
  const parsedAmt = parseFloat(amount) || 0
  const exceedsBalance =
    entryType === 'EXPENSE' &&
    selectedFund &&
    parsedAmt > selectedFund.current_balance + (isEditing && entryToEdit?.entry_type === 'EXPENSE' ? entryToEdit.amount : 0)

  const categoryOptions = (entryType === 'TOPUP' ? TOPUP_CATEGORIES : EXPENSE_CATEGORIES).map(
    (c) => ({ value: c, label: c })
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!fundId) {
      toast.error('Please select a cash box')
      return
    }
    if (!description.trim()) {
      toast.error('Description is required')
      return
    }
    if (isNaN(parsedAmt) || parsedAmt <= 0) {
      toast.error('Enter a valid amount greater than 0')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await upsertPettyCashEntryAction({
        id: entryToEdit?.id,
        fund_id: fundId,
        entry_type: entryType,
        entry_date: entryDate,
        category,
        description: description.trim(),
        recipient_name: recipientName.trim() || null,
        voucher_number: voucherNumber.trim() || null,
        payment_method: paymentMethod,
        amount: parsedAmt,
        notes: notes.trim() || null,
        allow_overdraft: allowOverdraft,
      })

      if (!res.success) {
        toast.error(res.error || 'Failed to save entry')
        return
      }

      toast.success(isEditing ? 'Entry updated' : 'Entry recorded')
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
              <Banknote className="h-4 w-4 text-primary" />
            </div>
              <DialogTitle className="text-lg font-bold">
                {isEditing
                  ? 'Edit Petty Cash Entry'
                  : entryType === 'TOPUP'
                    ? 'Top Up Petty Cash'
                    : 'Record Petty Expense'}
              </DialogTitle>
            </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 custom-scrollbar">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Cash Box *</Label>
                <Dropdown
                  searchable
                  searchPlaceholder="Search cash box..."
                  value={fundId}
                  onChange={setFundId}
                  options={funds.map((f) => ({
                    value: f.id,
                    label: `${f.name} (₹${f.current_balance.toLocaleString('en-IN')})`,
                  }))}
                  contentClassName="z-[220]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Entry Type *</Label>
                <Dropdown
                  searchable={false}
                  value={entryType}
                  onChange={(v) => {
                    const next = v as PettyCashEntryType
                    setEntryType(next)
                    setCategory(next === 'TOPUP' ? TOPUP_CATEGORIES[0] : EXPENSE_CATEGORIES[0])
                  }}
                  options={[
                    { value: 'EXPENSE', label: 'Petty Expense (-)' },
                    { value: 'TOPUP', label: 'Top-Up Cash (+)' },
                    { value: 'ADJUSTMENT', label: 'Adjustment (+)' },
                  ]}
                  contentClassName="z-[220]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-medium text-muted-foreground">Date *</Label>
                <DatePicker
                  value={entryDate}
                  displayFormat="DD MMM YYYY"
                  onChange={(d) => d && setEntryDate(d)}
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-medium text-muted-foreground">Category *</Label>
                <Dropdown
                  searchable
                  searchPlaceholder="Search category..."
                  value={category}
                  onChange={setCategory}
                  options={categoryOptions}
                  contentClassName="z-[220]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Description *</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Courier, tea & snacks"
                required
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-medium text-muted-foreground">Amount (₹) *</Label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="500"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Payment Mode</Label>
                <Dropdown
                  searchable={false}
                  value={paymentMethod}
                  onChange={(v) => setPaymentMethod(v as PettyCashPaymentMethod)}
                  options={[
                    { value: 'CASH', label: 'Cash' },
                    { value: 'UPI', label: 'UPI' },
                    { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
                  ]}
                  contentClassName="z-[220]"
                />
              </div>

              <div className="col-span-2 sm:col-span-1 space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Voucher #</Label>
                <Input
                  value={voucherNumber}
                  onChange={(e) => setVoucherNumber(e.target.value)}
                  placeholder="PCV-001"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-medium text-muted-foreground truncate block">
                  Recipient / Handed To
                </Label>
                <Input
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-medium text-muted-foreground">Notes</Label>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional remarks"
                />
              </div>
            </div>

            {exceedsBalance && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
                <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                  Expense (₹{parsedAmt.toLocaleString('en-IN')}) exceeds available cash balance (₹
                  {selectedFund?.current_balance.toLocaleString('en-IN')}).
                </p>
                <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                  <Checkbox
                    checked={allowOverdraft}
                    onCheckedChange={(c) => setAllowOverdraft(Boolean(c))}
                  />
                  <span>Allow negative balance override</span>
                </label>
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
              {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Entry'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
