'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { Plus, IndianRupee } from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { createExpenseAction } from '@/lib/actions/accounting'
import { Dropdown } from '@/components/ui/Dropdown'
import { ExpenseCategorySelect } from './ExpenseCategorySelect'
import type { PaymentMethod } from '@/types/accounting'

interface AddExpenseDialogProps {
  onSuccess: () => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
  bankAccounts?: Array<{ id: string; bank_name?: string; account_name?: string }>
}

const PAYMENT_VIA_DEFAULT_KEY = 'tsp_expense_default_payment_method'
const VALID_PAYMENT_METHODS: PaymentMethod[] = ['Bank Transfer', 'Credit Card', 'UPI', 'Cash']

function getDefaultPaymentMethod(): PaymentMethod {
  if (typeof window === 'undefined') return 'Bank Transfer'
  const stored = localStorage.getItem(PAYMENT_VIA_DEFAULT_KEY) as PaymentMethod | null
  if (stored && VALID_PAYMENT_METHODS.includes(stored)) {
    return stored
  }
  return 'Bank Transfer'
}

export function AddExpenseDialog({
  onSuccess,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  bankAccounts = [],
}: AddExpenseDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false)
  const open = controlledOpen ?? internalOpen
  const setOpen = controlledOnOpenChange ?? setInternalOpen
  const [formData, setFormData] = useState(() => ({
    vendor: '',
    category: 'Variable Cost',
    amount: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    paymentMethod: getDefaultPaymentMethod(),
    status: 'PAID',
    bank_account_id: bankAccounts[0]?.id || '',
  }))
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSave = async () => {
    const cleanAmount = formData.amount.replace(/[^0-9.]/g, '')
    const amountVal = parseFloat(cleanAmount)

    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error('Please enter a valid amount')
      return
    }
    if (!formData.vendor.trim()) {
      toast.error('Please enter a merchant name')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await createExpenseAction({
        expense_date: formData.date,
        vendor_payee: formData.vendor.trim(),
        description: formData.vendor.trim(),
        category: formData.category,
        amount: amountVal,
        payment_method: formData.paymentMethod,
        bank_account_id: formData.bank_account_id || null,
        cheque_status: formData.status === 'PAID' ? 'Cleared' : 'Pending',
        expense_scope: 'IN_HOUSE_OVERHEAD',
      })

      if (!res.success) {
        toast.error(res.error || 'Error saving expense')
        return
      }

      toast.success('Expense recorded')
      setOpen(false)
      setFormData({
        vendor: '',
        category: 'Variable Cost',
        amount: '',
        date: format(new Date(), 'yyyy-MM-dd'),
        paymentMethod: getDefaultPaymentMethod(),
        status: 'PAID',
        bank_account_id: bankAccounts[0]?.id || '',
      })
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Add Expense
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Record Expense</DialogTitle>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Category</Label>
              <ExpenseCategorySelect
                value={formData.category}
                onChange={(val) => setFormData({ ...formData, category: val })}
                contentClassName="z-[200]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Amount</Label>
                <div className="relative">
                  <IndianRupee size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="number"
                    className="pl-9"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Date</Label>
                <DatePicker
                  value={formData.date}
                  onChange={(d) => d && setFormData({ ...formData, date: d })}
                  className="h-10"
                  contentClassName="z-[220]"
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Merchant</Label>
              <Input
                value={formData.vendor}
                onChange={(e) => setFormData({ ...formData, vendor: e.target.value })}
                placeholder="E.g. AWS, Office Rent"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Payment Via</Label>
                <Select
                  value={formData.paymentMethod}
                  onValueChange={(val) => {
                    if (!val) return
                    const nextMethod = val as PaymentMethod
                    setFormData({ ...formData, paymentMethod: nextMethod })
                    if (typeof window !== 'undefined') {
                      localStorage.setItem(PAYMENT_VIA_DEFAULT_KEY, nextMethod)
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="Credit Card">Credit Card</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Status</Label>
                <Select
                  value={formData.status}
                  onValueChange={(val) => val && setFormData({ ...formData, status: val })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{formData.status === 'PAID' ? 'Paid' : 'Pending / Unpaid'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="PAID">Paid</SelectItem>
                    <SelectItem value="UNPAID">Pending / Unpaid</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {bankAccounts.length > 0 && (
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Paid From Bank Account</Label>
                <Dropdown
                  searchable
                  searchPlaceholder="Search bank account..."
                  value={formData.bank_account_id}
                  onChange={(val) => setFormData({ ...formData, bank_account_id: val })}
                  options={[
                    { value: '', label: 'Auto / Default Account' },
                    ...bankAccounts.map((b) => ({
                      value: b.id,
                      label: b.account_name || b.bank_name || b.id,
                    })),
                  ]}
                  contentClassName="z-[220]"
                />
              </div>
            )}
          </div>

          <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border grid grid-cols-2 gap-2.5 sm:flex sm:flex-row sm:justify-center">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="w-full sm:w-auto"
              onClick={handleSave}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : 'Save Expense'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
