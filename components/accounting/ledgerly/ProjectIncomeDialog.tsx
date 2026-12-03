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
import { ServiceCategorySelector } from './ServiceCategorySelector'
import { CONTENT_SERVICES } from '@/lib/constants/project-services'
import {
  createIncomeAction,
  updateIncomeAction,
  deleteIncomeAction,
} from '@/lib/actions/accounting'
import type { IncomeRecord, PaymentMethod } from '@/types/accounting'

interface ProjectIncomeDialogProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  projectId: string
  projectName: string
  clientId?: string | null
  clientName?: string | null
  defaultService?: string
  incomeToEdit?: IncomeRecord | null
}

export function ProjectIncomeDialog({
  isOpen,
  onClose,
  onSuccess,
  projectId,
  projectName,
  clientId,
  clientName,
  defaultService,
  incomeToEdit,
}: ProjectIncomeDialogProps) {
  const isEditing = !!incomeToEdit
  const fallbackService = defaultService || (CONTENT_SERVICES[0] as string)

  const [formData, setFormData] = useState({
    category: fallbackService,
    amount: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    description: '',
    paymentMethod: 'Bank Transfer' as PaymentMethod,
    status: 'RECEIVED',
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  useEffect(() => {
    if (incomeToEdit) {
      setFormData({
        category: incomeToEdit.category || fallbackService,
        amount: String(incomeToEdit.total_amount ?? incomeToEdit.amount ?? ''),
        date: incomeToEdit.income_date ? incomeToEdit.income_date.slice(0, 10) : format(new Date(), 'yyyy-MM-dd'),
        description: incomeToEdit.description || '',
        paymentMethod: (incomeToEdit.payment_method as PaymentMethod) || 'Bank Transfer',
        status: incomeToEdit.cheque_status === 'Pending' ? 'PENDING' : 'RECEIVED',
      })
    } else {
      setFormData({
        category: fallbackService,
        amount: '',
        date: format(new Date(), 'yyyy-MM-dd'),
        description: '',
        paymentMethod: 'Bank Transfer',
        status: 'RECEIVED',
      })
    }
  }, [incomeToEdit, isOpen, fallbackService])

  const handleSave = async () => {
    const cleanAmount = formData.amount.replace(/[^0-9.]/g, '')
    const amountVal = parseFloat(cleanAmount)

    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error('Please enter a valid amount')
      return
    }

    setIsSubmitting(true)
    try {
      if (isEditing && incomeToEdit) {
        const res = await updateIncomeAction({
          id: incomeToEdit.id,
          income_date: formData.date,
          client_id: clientId || incomeToEdit.client_id || null,
          customer_name: clientName || incomeToEdit.customer_name || undefined,
          description: formData.description.trim() || `${projectName} payment`,
          category: formData.category || fallbackService,
          amount: amountVal,
          payment_method: formData.paymentMethod,
          cheque_status: formData.status === 'RECEIVED' ? 'Cleared' : 'Pending',
          income_scope: 'PROJECT_SERVICE',
          project_id: projectId,
          project_name: projectName,
        })
        if (!res.success) {
          toast.error(res.error || 'Failed to update income')
          return
        }
        toast.success('Project income updated')
      } else {
        const res = await createIncomeAction({
          income_date: formData.date,
          client_id: clientId || null,
          customer_name: clientName || undefined,
          description: formData.description.trim() || `${projectName} payment`,
          category: formData.category || fallbackService,
          amount: amountVal,
          payment_method: formData.paymentMethod,
          cheque_status: formData.status === 'RECEIVED' ? 'Cleared' : 'Pending',
          income_scope: 'PROJECT_SERVICE',
          project_id: projectId,
          project_name: projectName,
        })
        if (!res.success) {
          toast.error(res.error || 'Failed to record income')
          return
        }
        toast.success('Project income recorded')
      }

      onClose()
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!incomeToEdit) return
    setIsSubmitting(true)
    try {
      const res = await deleteIncomeAction(incomeToEdit.id)
      if (!res.success) {
        toast.error(res.error || 'Error deleting income')
        return
      }
      toast.success('Income record deleted')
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
          <DialogTitle>{isEditing ? 'Edit Project Income' : 'Record Project Income'}</DialogTitle>
          <p className="text-xs text-muted-foreground">
            Project: {projectName}
            {clientName ? ` • Client: ${clientName}` : ''}
          </p>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <ServiceCategorySelector
            value={formData.category}
            onChange={(val) => setFormData({ ...formData, category: val })}
          />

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
            <Label className="text-xs text-muted-foreground">Project Details / Description</Label>
            <Input
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="e.g. Milestone 1 Payment"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Payment Via</Label>
              <Select
                value={formData.paymentMethod}
                onValueChange={(val) =>
                  val && setFormData({ ...formData, paymentMethod: val as PaymentMethod })
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[200]">
                  <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                  <SelectItem value="UPI">UPI</SelectItem>
                  <SelectItem value="Credit Card">Credit Card</SelectItem>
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
                  <SelectValue>{formData.status === 'RECEIVED' ? 'Received' : 'Pending'}</SelectValue>
                </SelectTrigger>
                <SelectContent className="z-[200]">
                  <SelectItem value="RECEIVED">Received</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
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
            {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Income'}
          </Button>
        </DialogFooter>
      </DialogContent>

      <ConfirmModal
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete Project Income"
        description="Are you sure you want to delete this income record? This action cannot be undone."
        confirmText="Delete"
        onConfirm={handleDelete}
        isLoading={isSubmitting}
      />
    </Dialog>
  )
}
