'use client'

import { useState } from 'react'
import { Plus, IndianRupee, PlayCircle, PauseCircle, Trash2, Pencil, CreditCard } from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ExpenseCategorySelect } from './ExpenseCategorySelect'
import {
  getRecurringExpenses,
  createRecurringExpenseAction,
  updateRecurringExpenseAction,
  toggleRecurringExpenseStatusAction,
  deleteRecurringExpenseAction,
} from '@/lib/actions/accounting'
import type { RecurringExpenseRule } from '@/types/accounting'

interface LedgerlyRecurringExpensesViewProps {
  initialRules: RecurringExpenseRule[]
}

function getOrdinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return s[(v - 20) % 10] || s[v] || s[0]
}

export function LedgerlyRecurringExpensesView({
  initialRules,
}: LedgerlyRecurringExpensesViewProps) {
  const [rules, setRules] = useState<RecurringExpenseRule[]>(initialRules)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [formData, setFormData] = useState({
    name: '',
    vendor: '',
    amount: '',
    category: 'Software',
    start_month: format(new Date(), 'yyyy-MM-dd'),
    due_day: '1',
    payment_mode: 'manual' as 'manual' | 'autopay',
  })

  const refreshRules = async () => {
    const res = await getRecurringExpenses()
    if (res.success && res.data) {
      setRules(res.data)
    }
  }

  const resetForm = () => {
    setEditingId(null)
    setFormData({
      name: '',
      vendor: '',
      amount: '',
      category: 'Software',
      start_month: format(new Date(), 'yyyy-MM-dd'),
      due_day: '1',
      payment_mode: 'manual',
    })
  }

  const handleEditClick = (rule: RecurringExpenseRule) => {
    setEditingId(rule.id)
    setFormData({
      name: rule.internal_name,
      vendor: rule.vendor_name || '',
      amount: rule.monthly_amount.toString(),
      category: rule.category,
      start_month: rule.first_payment_date || format(new Date(), 'yyyy-MM-dd'),
      due_day: rule.due_day_of_month.toString(),
      payment_mode: rule.payment_mode === 'autopay' ? 'autopay' : 'manual',
    })
    setIsAddModalOpen(true)
  }

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault()
    const amountVal = parseFloat(formData.amount)
    const dueDayVal = parseInt(formData.due_day, 10) || 1

    if (!formData.name.trim() || isNaN(amountVal) || amountVal <= 0) {
      toast.error('Please enter a valid rule name and amount')
      return
    }

    setIsSubmitting(true)
    try {
      if (editingId) {
        const res = await updateRecurringExpenseAction({
          id: editingId,
          internal_name: formData.name.trim(),
          vendor_name: formData.vendor.trim() || formData.name.trim(),
          monthly_amount: amountVal,
          category: formData.category.trim() || 'Software',
          first_payment_date: formData.start_month,
          due_day_of_month: Math.min(28, Math.max(1, dueDayVal)),
          payment_mode: formData.payment_mode,
        })
        if (!res.success) {
          toast.error(res.error || 'Error updating rule')
          return
        }
        toast.success('Recurring expense rule updated')
      } else {
        const res = await createRecurringExpenseAction({
          internal_name: formData.name.trim(),
          vendor_name: formData.vendor.trim() || formData.name.trim(),
          monthly_amount: amountVal,
          category: formData.category.trim() || 'Software',
          first_payment_date: formData.start_month,
          due_day_of_month: Math.min(28, Math.max(1, dueDayVal)),
          payment_mode: formData.payment_mode,
          status: 'Active',
        })
        if (!res.success) {
          toast.error(res.error || 'Error creating rule')
          return
        }
        toast.success('Recurring expense rule created')
      }

      setIsAddModalOpen(false)
      resetForm()
      await refreshRules()
    } finally {
      setIsSubmitting(false)
    }
  }

  const toggleStatus = async (id: string) => {
    const res = await toggleRecurringExpenseStatusAction(id)
    if (!res.success) {
      toast.error(res.error || 'Failed to update status')
      return
    }
    toast.success(`Rule ${res.data?.status}`)
    await refreshRules()
  }

  const handleDeleteRule = async () => {
    if (!deleteId) return
    setIsSubmitting(true)
    try {
      const res = await deleteRecurringExpenseAction(deleteId)
      if (!res.success) {
        toast.error(res.error || 'Error deleting rule')
        return
      }
      toast.success('Recurring expense rule deleted')
      setDeleteId(null)
      setIsAddModalOpen(false)
      await refreshRules()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recurring Expenses"
        subtitle="Manage fixed monthly obligations (Rent, Hosting, salaries)."
        icon={CreditCard}
        actions={
          <Button
            type="button"
            onClick={() => {
              resetForm()
              setIsAddModalOpen(true)
            }}
          >
            <Plus className="h-4 w-4" />
            Add Recurring Rule
          </Button>
        }
      />

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <Table>
          <TableHeader>
            <TableRow className="border-border">
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground pl-6">
                Rule Name
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Vendor
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Category
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Schedule
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Status
              </TableHead>
              <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Monthly Amount
              </TableHead>
              <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground pr-6">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  No recurring expense rules found.
                </TableCell>
              </TableRow>
            ) : (
              rules.map((rule) => (
                <TableRow key={rule.id} className="border-border hover:bg-muted/30 transition-colors">
                  <TableCell className="font-semibold text-foreground pl-6">{rule.internal_name}</TableCell>
                  <TableCell className="text-muted-foreground">{rule.vendor_name || rule.internal_name}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-muted text-muted-foreground border border-border uppercase">
                      {rule.category}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    <div className="flex flex-col gap-1">
                      <span>
                        {rule.due_day_of_month}
                        {getOrdinal(rule.due_day_of_month)} of every month
                      </span>
                      <span
                        className={cn(
                          'inline-flex w-fit items-center rounded border px-1.5 py-0.5 text-[10px] font-medium',
                          rule.payment_mode === 'autopay'
                            ? 'border-sky-500/20 bg-sky-500/10 text-sky-400'
                            : 'border-border bg-muted/60 text-muted-foreground'
                        )}
                      >
                        {rule.payment_mode === 'autopay' ? 'Auto Pay' : 'Manual Pay'}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] font-semibold border',
                        rule.status === 'Active'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                          : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                      )}
                    >
                      {rule.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-bold text-foreground font-mono">
                    ₹{Number(rule.monthly_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="text-right pr-6">
                    <div className="flex justify-end gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => toggleStatus(rule.id)}
                        title={rule.status === 'Active' ? 'Pause rule' : 'Resume rule'}
                      >
                        {rule.status === 'Active' ? <PauseCircle size={15} /> : <PlayCircle size={15} />}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleEditClick(rule)}
                        title="Edit rule"
                      >
                        <Pencil size={14} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="hover:text-destructive"
                        onClick={() => setDeleteId(rule.id)}
                        title="Delete rule"
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog
        open={isAddModalOpen}
        onOpenChange={(open) => {
          setIsAddModalOpen(open)
          if (!open) resetForm()
        }}
      >
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>
              {editingId ? 'Edit Recurring Expense Rule' : 'New Recurring Expense Rule'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveRule} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Internal Name</Label>
                <Input
                  placeholder="e.g. AWS Bill"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Vendor (Optional)</Label>
                <Input
                  placeholder="Specific Vendor Name"
                  value={formData.vendor}
                  onChange={(e) => setFormData({ ...formData, vendor: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Monthly Amount</Label>
                <div className="relative">
                  <IndianRupee size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="number"
                    className="pl-8"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Category</Label>
                <ExpenseCategorySelect
                  value={formData.category}
                  onChange={(val) => setFormData({ ...formData, category: val })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Start Month</Label>
                <DatePicker
                  value={formData.start_month}
                  onChange={(d) => d && setFormData({ ...formData, start_month: d })}
                  className="h-10"
                  contentClassName="z-[220]"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Due Day of Month (1-28)</Label>
                <Input
                  type="number"
                  min={1}
                  max={28}
                  value={formData.due_day}
                  onChange={(e) => setFormData({ ...formData, due_day: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Payment Method</Label>
              <Select
                value={formData.payment_mode}
                onValueChange={(val) =>
                  setFormData({ ...formData, payment_mode: val as 'manual' | 'autopay' })
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select payment method" />
                </SelectTrigger>
                <SelectContent className="z-[220]">
                  <SelectItem value="manual">Manual Pay (You log it when paid)</SelectItem>
                  <SelectItem value="autopay">Auto Pay (Automatically marked paid)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsAddModalOpen(false)
                  resetForm()
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : editingId ? 'Update Rule' : 'Save Rule'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmModal
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete Recurring Rule"
        description="Are you sure you want to delete this recurring rule? Past recorded expenses will be preserved."
        confirmText="Delete"
        onConfirm={handleDeleteRule}
        isLoading={isSubmitting}
      />
    </div>
  )
}
