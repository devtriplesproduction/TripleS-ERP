'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Trash2, IndianRupee } from 'lucide-react'
import { toast } from 'sonner'
import { updateExpenseAction, deleteExpenseAction } from '@/lib/actions/accounting'
import { Dropdown } from '@/components/ui/Dropdown'
import { ExpenseCategorySelect } from './ExpenseCategorySelect'
import type { PaymentMethod } from '@/types/accounting'

export interface LedgerlyExpenseRow {
  id: string
  date: string
  description: string
  category: string
  amount: number
  payment_method: string
  vendor: string
  status: string
  bank_account_id?: string | null
  bank_name?: string | null
}

interface EditExpenseDialogProps {
  expense: LedgerlyExpenseRow | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
  bankAccounts?: Array<{ id: string; bank_name?: string; account_name?: string }>
}

const EXPENSE_CATEGORIES = [
  { value: 'Fixed Cost', label: 'Fixed Cost' },
  { value: 'Variable Cost', label: 'Variable Cost' },
  { value: 'Recurring', label: 'Recurring' },
  { value: 'Subscriptions', label: 'Subscriptions' },
  { value: 'Software & Tools', label: 'Software & Tools' },
  { value: 'Rent & Utilities', label: 'Rent & Utilities' },
  { value: 'Marketing & Ads', label: 'Marketing & Ads' },
  { value: 'Payroll & Freelancers', label: 'Payroll & Freelancers' },
  { value: 'Travel & Meals', label: 'Travel & Meals' },
]

export function EditExpenseDialog({
  expense,
  open,
  onOpenChange,
  onSuccess,
  bankAccounts = [],
}: EditExpenseDialogProps) {
  const [formData, setFormData] = useState({
    vendor: '',
    category: 'Variable Cost',
    amount: '',
    date: '',
    paymentMethod: 'Bank Transfer' as PaymentMethod,
    status: 'PAID',
    bank_account_id: '',
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  useEffect(() => {
    if (expense) {
      setFormData({
        vendor: expense.vendor || '',
        category: expense.category || 'Variable Cost',
        amount: expense.amount.toString(),
        date: expense.date ? expense.date.slice(0, 10) : '',
        paymentMethod: (expense.payment_method as PaymentMethod) || 'Bank Transfer',
        status: expense.status || 'PAID',
        bank_account_id: expense.bank_account_id || '',
      })
    }
  }, [expense])

  const handleSave = async () => {
    if (!expense) return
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
      const res = await updateExpenseAction({
        id: expense.id,
        expense_date: formData.date,
        vendor_payee: formData.vendor.trim(),
        description: formData.vendor.trim(),
        category: formData.category,
        amount: amountVal,
        payment_method: formData.paymentMethod,
        bank_account_id: formData.bank_account_id || null,
        cheque_status: formData.status === 'PAID' ? 'Cleared' : 'Pending',
      })

      if (!res.success) {
        toast.error(res.error || 'Error saving expense')
        return
      }

      toast.success('Expense updated')
      onOpenChange(false)
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!expense) return

    setIsSubmitting(true)
    try {
      const res = await deleteExpenseAction(expense.id)
      if (!res.success) {
        toast.error(res.error || 'Error deleting expense')
        return
      }
      toast.success('Expense deleted')
      setConfirmDeleteOpen(false)
      onOpenChange(false)
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Edit Expense</DialogTitle>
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

        <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
          <Button
            type="button"
            variant="destructive"
            onClick={() => setConfirmDeleteOpen(true)}
            disabled={isSubmitting}
          >
            <Trash2 size={15} /> Delete
          </Button>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSave} disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
      <ConfirmModal
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete Expense"
        description="Are you sure you want to delete this expense record? This action cannot be undone."
        confirmText="Delete"
        onConfirm={handleDelete}
        isLoading={isSubmitting}
      />
    </Dialog>
  )
}
