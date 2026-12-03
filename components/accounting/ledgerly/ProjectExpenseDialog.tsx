'use client'

import { useState, useEffect } from 'react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { IndianRupee, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
  createExpenseAction,
  updateExpenseAction,
  deleteExpenseAction,
} from '@/lib/actions/accounting'
import type { ExpenseRecord, PaymentMethod } from '@/types/accounting'

const EXPENSE_CATEGORIES = [
  'Fixed Cost',
  'Variable Cost',
  'Recurring',
  'Subscriptions',
  'Software & Tools',
  'Rent & Utilities',
  'Marketing & Ads',
  'Payroll & Freelancers',
  'Travel & Meals',
]

interface ProjectExpenseDialogProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  projectId: string
  projectName: string
  expenseToEdit?: ExpenseRecord | null
}

export function ProjectExpenseDialog({
  isOpen,
  onClose,
  onSuccess,
  projectId,
  projectName,
  expenseToEdit,
}: ProjectExpenseDialogProps) {
  const isEditing = !!expenseToEdit
  const [formData, setFormData] = useState({
    vendor: '',
    category: 'Variable Cost',
    amount: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    description: '',
    paymentMethod: 'Bank Transfer' as PaymentMethod,
    status: 'PAID',
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  useEffect(() => {
    if (expenseToEdit) {
      setFormData({
        vendor: expenseToEdit.vendor_payee || '',
        category: expenseToEdit.category || 'Variable Cost',
        amount: String(expenseToEdit.total_amount ?? expenseToEdit.amount ?? ''),
        date: expenseToEdit.expense_date ? expenseToEdit.expense_date.slice(0, 10) : format(new Date(), 'yyyy-MM-dd'),
        description: expenseToEdit.description || '',
        paymentMethod: (expenseToEdit.payment_method as PaymentMethod) || 'Bank Transfer',
        status: expenseToEdit.cheque_status === 'Pending' ? 'UNPAID' : 'PAID',
      })
    } else {
      setFormData({
        vendor: '',
        category: 'Variable Cost',
        amount: '',
        date: format(new Date(), 'yyyy-MM-dd'),
        description: '',
        paymentMethod: 'Bank Transfer',
        status: 'PAID',
      })
    }
  }, [expenseToEdit, isOpen])

  const handleSave = async () => {
    const cleanAmount = formData.amount.replace(/[^0-9.]/g, '')
    const amountVal = parseFloat(cleanAmount)

    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error('Please enter a valid amount')
      return
    }
    if (!formData.vendor.trim()) {
      toast.error('Please enter a merchant / vendor name')
      return
    }

    setIsSubmitting(true)
    try {
      if (isEditing && expenseToEdit) {
        const res = await updateExpenseAction({
          id: expenseToEdit.id,
          expense_date: formData.date,
          vendor_payee: formData.vendor.trim(),
          description: formData.description.trim() || formData.vendor.trim(),
          category: formData.category,
          amount: amountVal,
          payment_method: formData.paymentMethod,
          cheque_status: formData.status === 'PAID' ? 'Cleared' : 'Pending',
          expense_scope: 'PROJECT_DIRECT',
          project_id: projectId,
          project_name: projectName,
        })
        if (!res.success) {
          toast.error(res.error || 'Error updating expense')
          return
        }
        toast.success('Project expense updated')
      } else {
        const res = await createExpenseAction({
          expense_date: formData.date,
          vendor_payee: formData.vendor.trim(),
          description: formData.description.trim() || formData.vendor.trim(),
          category: formData.category,
          amount: amountVal,
          payment_method: formData.paymentMethod,
          cheque_status: formData.status === 'PAID' ? 'Cleared' : 'Pending',
          expense_scope: 'PROJECT_DIRECT',
          project_id: projectId,
          project_name: projectName,
        })
        if (!res.success) {
          toast.error(res.error || 'Error recording expense')
          return
        }
        toast.success('Project expense recorded')
      }

      onClose()
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!expenseToEdit) return
    setIsSubmitting(true)
    try {
      const res = await deleteExpenseAction(expenseToEdit.id)
      if (!res.success) {
        toast.error(res.error || 'Error deleting expense')
        return
      }
      toast.success('Expense deleted')
      setConfirmDeleteOpen(false)
      onClose()
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Project Expense' : 'Record Project Expense'}</DialogTitle>
          <p className="text-xs text-muted-foreground">Project: {projectName}</p>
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
                {EXPENSE_CATEGORIES.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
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
            <Label className="text-xs text-muted-foreground">Merchant / Vendor</Label>
            <Input
              value={formData.vendor}
              onChange={(e) => setFormData({ ...formData, vendor: e.target.value })}
              placeholder="E.g. AWS, Freelancer, Software License"
            />
          </div>

          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground">Description (Optional)</Label>
            <Input
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Expense notes..."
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
          {isEditing && (
            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirmDeleteOpen(true)}
              disabled={isSubmitting}
            >
              <Trash2 size={15} /> Delete
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSave} disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Expense'}
          </Button>
        </DialogFooter>
      </DialogContent>

      <ConfirmModal
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete Project Expense"
        description="Are you sure you want to delete this expense record? This action cannot be undone."
        confirmText="Delete"
        onConfirm={handleDelete}
        isLoading={isSubmitting}
      />
    </Dialog>
  )
}
