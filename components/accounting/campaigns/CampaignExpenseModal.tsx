'use client'

import { useState, useEffect } from 'react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown } from '@/components/ui/Dropdown'
import {
  createCampaignExpenseAction,
  updateCampaignExpenseAction,
} from '@/lib/actions/accounting-campaigns'
import type {
  AccountingCampaignExpense,
  CampaignExpenseCategory,
  CampaignPaymentMethod,
} from '@/types/accounting-campaigns'

interface CampaignExpenseModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  campaignId: string
  expenseToEdit?: AccountingCampaignExpense | null
  defaultCategory?: CampaignExpenseCategory
  onSuccess: () => void
}

export function CampaignExpenseModal({
  open,
  onOpenChange,
  campaignId,
  expenseToEdit,
  defaultCategory = 'TRAVEL',
  onSuccess,
}: CampaignExpenseModalProps) {
  const isEditing = Boolean(expenseToEdit)
  const today = format(new Date(), 'yyyy-MM-dd')

  const [expenseDate, setExpenseDate] = useState(today)
  const [category, setCategory] = useState<CampaignExpenseCategory>(defaultCategory)
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<CampaignPaymentMethod>('ONLINE')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (expenseToEdit) {
      setExpenseDate(expenseToEdit.expense_date)
      setCategory(expenseToEdit.category)
      setDescription(expenseToEdit.description)
      setAmount(String(expenseToEdit.amount))
      setPaymentMethod(expenseToEdit.payment_method)
    } else {
      setExpenseDate(today)
      setCategory(defaultCategory)
      setDescription('')
      setAmount('')
      setPaymentMethod('ONLINE')
    }
  }, [open, expenseToEdit, defaultCategory, today])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!description.trim()) {
      toast.error('Description is required')
      return
    }
    const amt = parseFloat(amount)
    if (isNaN(amt) || amt <= 0) {
      toast.error('Please enter a valid amount greater than 0')
      return
    }

    setIsSubmitting(true)
    try {
      const payload = {
        campaign_id: campaignId,
        expense_date: expenseDate,
        category,
        description: description.trim(),
        amount: amt,
        payment_method: paymentMethod,
      }

      const res = isEditing && expenseToEdit
        ? await updateCampaignExpenseAction(expenseToEdit.id, payload)
        : await createCampaignExpenseAction(payload)

      if (!res.success) {
        toast.error(res.error || 'Failed to save campaign expense')
        return
      }

      toast.success(isEditing ? 'Expense updated' : 'Expense saved')
      onOpenChange(false)
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px] bg-card border-border rounded-2xl gap-3">
        <DialogHeader className="!static !pb-2">
          <DialogTitle className="text-lg font-bold">
            {isEditing ? 'Edit Campaign Expense' : 'Add Campaign Expense'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Date *</Label>
              <DatePicker
                value={expenseDate}
                displayFormat="DD MMM YYYY"
                onChange={(val) => val && setExpenseDate(val)}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Category *</Label>
              <Dropdown
                searchable={false}
                value={category}
                onChange={(val) => setCategory(val as CampaignExpenseCategory)}
                options={[
                  { value: 'TRAVEL', label: 'Travel' },
                  { value: 'ACCOMMODATION', label: 'Accommodation' },
                  { value: 'FOOD', label: 'Food' },
                  { value: 'OTHER', label: 'Other Expense' },
                ]}
                contentClassName="z-[220]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Description *</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Pune to Mumbai flight"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Amount (₹) *</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  ₹
                </span>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="pl-7"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="1500"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Payment Method *</Label>
              <Dropdown
                searchable={false}
                value={paymentMethod}
                onChange={(val) => setPaymentMethod(val as CampaignPaymentMethod)}
                options={[
                  { value: 'ONLINE', label: 'Online' },
                  { value: 'CASH', label: 'Cash' },
                  { value: 'UPI', label: 'UPI' },
                  { value: 'CARD', label: 'Card' },
                  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
                ]}
                contentClassName="z-[220]"
              />
            </div>
          </div>

          <DialogFooter className="!static !bg-transparent !backdrop-blur-none !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border grid grid-cols-2 gap-2.5 sm:flex sm:flex-row sm:justify-center">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto h-9"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" className="w-full sm:w-auto h-9" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving...'
                : isEditing
                  ? 'Update Expense'
                  : 'Save Expense'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
