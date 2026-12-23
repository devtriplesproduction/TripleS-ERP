'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, IndianRupee, PlayCircle, PauseCircle, Trash2, Pencil, CreditCard, FileText, Calendar, ChevronRight } from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
  const router = useRouter()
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

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {rules.map((rule) => (
          <Card
            key={rule.id}
            onClick={() => router.push(`/accounting/recurring-expenses/${rule.id}`)}
            className="border-border bg-card hover:border-border/80 transition-all relative group cursor-pointer shadow-xs"
          >
            <CardContent className="p-4">
              <div className="absolute top-4 right-4">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground hover:text-destructive"
                  title="Delete rule"
                  onClick={(e) => {
                    e.stopPropagation()
                    setDeleteId(rule.id)
                  }}
                >
                  <Trash2 size={14} />
                </Button>
              </div>

              <div className="mb-3 pr-8">
                <h3 className="font-semibold text-base text-foreground truncate">{rule.internal_name}</h3>
                <p className="text-xs text-muted-foreground mt-0.5 truncate">
                  {rule.vendor_name || rule.internal_name}
                </p>
              </div>

              <div className="mb-4 flex flex-wrap items-center gap-2">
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
                <span className="text-xs font-mono text-primary font-semibold">
                  ₹{Number(rule.monthly_amount).toLocaleString('en-IN')}/mo
                </span>
                <span
                  className={cn(
                    'inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium',
                    rule.payment_mode === 'autopay'
                      ? 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-400'
                      : 'border-border bg-muted/60 text-muted-foreground'
                  )}
                >
                  {rule.payment_mode === 'autopay' ? 'Auto Pay' : 'Manual Pay'}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center text-xs text-muted-foreground">
                  <FileText size={13} className="mr-2 opacity-70 shrink-0" />
                  <span className="truncate">{rule.category}</span>
                </div>
                <div className="flex items-center text-xs text-muted-foreground">
                  <Calendar size={13} className="mr-2 opacity-70 shrink-0" />
                  <span>
                    {rule.due_day_of_month}
                    {getOrdinal(rule.due_day_of_month)} of every month
                  </span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-border flex justify-between items-center">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleStatus(rule.id)
                  }}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  {rule.status === 'Active' ? (
                    <>
                      <PauseCircle size={13} />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <PlayCircle size={13} />
                      <span>Resume</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleEditClick(rule)
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-muted-foreground font-semibold tracking-wide uppercase hover:text-foreground transition-colors cursor-pointer"
                >
                  <Pencil size={12} />
                  Edit
                  <ChevronRight size={14} />
                </button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {rules.length === 0 && (
        <div className="text-center py-16 text-muted-foreground bg-card rounded-xl border border-border border-dashed">
          <p className="text-sm">No recurring expense rules found.</p>
          <Button
            type="button"
            variant="link"
            onClick={() => {
              resetForm()
              setIsAddModalOpen(true)
            }}
          >
            Create one now
          </Button>
        </div>
      )}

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
                  <SelectValue placeholder="Select payment method">
                    {formData.payment_mode === 'autopay' ? 'Auto Pay' : 'Manual Pay'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="z-[220]">
                  <SelectItem value="manual">Manual Pay</SelectItem>
                  <SelectItem value="autopay">Auto Pay</SelectItem>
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
