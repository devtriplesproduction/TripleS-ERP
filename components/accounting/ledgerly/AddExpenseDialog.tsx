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
import type { PaymentMethod } from '@/types/accounting'

interface AddExpenseDialogProps {
  onSuccess: () => void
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

export function AddExpenseDialog({ onSuccess }: AddExpenseDialogProps) {
  const [open, setOpen] = useState(false)
  const [formData, setFormData] = useState({
    vendor: '',
    category: 'Variable Cost',
    amount: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    paymentMethod: 'Bank Transfer' as PaymentMethod,
    status: 'PAID',
  })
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
        paymentMethod: 'Bank Transfer',
        status: 'PAID',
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
              <Select
                value={formData.category}
                onValueChange={(val) => val && setFormData({ ...formData, category: val })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[200]">
                  {EXPENSE_CATEGORIES.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
                  onValueChange={(val) => val && setFormData({ ...formData, paymentMethod: val as PaymentMethod })}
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
          </div>

          <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleSave} disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : 'Save Expense'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
