'use client'

import { useState, useEffect, useMemo } from 'react'
import { RecurringExpenseRule, ExpenseScope, Vendor } from '@/types/accounting'
import {
  createRecurringExpenseAction,
  updateRecurringExpenseAction,
  getVendors,
} from '@/lib/actions/accounting'
import { getProjects } from '@/lib/actions/projects'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dropdown } from '@/components/ui/Dropdown'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { getTodayIST } from '@/lib/utils/date'
import { toast } from 'sonner'
import { Building2, FolderKanban } from 'lucide-react'

export const EXPENSE_CATEGORIES = [
  'Salary',
  'Software',
  'EMI',
  'Rent',
  'Hosting',
  'Utilities',
  'Marketing',
  'Other',
] as const

interface CreateRecurringExpenseModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  ruleToEdit?: RecurringExpenseRule | null
}

export function CreateRecurringExpenseModal({
  isOpen,
  onClose,
  onSuccess,
  ruleToEdit,
}: CreateRecurringExpenseModalProps) {
  const [internalName, setInternalName] = useState('')
  const [vendorName, setVendorName] = useState('')
  const [vendorId, setVendorId] = useState('')
  const [monthlyAmount, setMonthlyAmount] = useState('')
  const [category, setCategory] = useState('Software')
  const [firstPaymentDate, setFirstPaymentDate] = useState(getTodayIST())
  const [dueDayOfMonth, setDueDayOfMonth] = useState('1')
  const [expenseScope, setExpenseScope] = useState<ExpenseScope>('IN_HOUSE_OVERHEAD')
  const [projectId, setProjectId] = useState('')
  const [projects, setProjects] = useState<Array<{ id: string; name: string; client_name?: string }>>([])
  const [vendors, setVendors] = useState<Vendor[]>([])
  const [loading, setLoading] = useState(false)

  const categoryOptions = useMemo(() => {
    return EXPENSE_CATEGORIES.map((cat) => ({ value: cat, label: cat }))
  }, [])

  useEffect(() => {
    async function loadAuxData() {
      try {
        const [projRes, vendRes] = await Promise.all([getProjects(), getVendors()])
        if (projRes.success && projRes.data) setProjects(projRes.data)
        if (vendRes.success && vendRes.data) setVendors(vendRes.data)
      } catch {
        // ignore
      }
    }
    loadAuxData()
  }, [])

  useEffect(() => {
    if (isOpen) {
      if (ruleToEdit) {
        setInternalName(ruleToEdit.internal_name || '')
        setVendorName(ruleToEdit.vendor_name || '')
        setVendorId(ruleToEdit.vendor_id || '')
        setMonthlyAmount(ruleToEdit.monthly_amount ? String(ruleToEdit.monthly_amount) : '')
        setCategory(ruleToEdit.category || 'Software')
        setFirstPaymentDate(ruleToEdit.first_payment_date || getTodayIST())
        setDueDayOfMonth(ruleToEdit.due_day_of_month ? String(ruleToEdit.due_day_of_month) : '1')
        setExpenseScope(ruleToEdit.expense_scope || 'IN_HOUSE_OVERHEAD')
        setProjectId(ruleToEdit.project_id || '')
      } else {
        setInternalName('')
        setVendorName('')
        setVendorId('')
        setMonthlyAmount('')
        setCategory('Software')
        setFirstPaymentDate(getTodayIST())
        setDueDayOfMonth('1')
        setExpenseScope('IN_HOUSE_OVERHEAD')
        setProjectId('')
      }
    }
  }, [isOpen, ruleToEdit])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!internalName.trim()) {
      toast.error('Please enter an internal name.')
      return
    }

    const amount = parseFloat(monthlyAmount)
    if (isNaN(amount) || amount <= 0) {
      toast.error('Please enter a valid monthly amount.')
      return
    }

    const day = parseInt(dueDayOfMonth, 10)
    if (isNaN(day) || day < 1 || day > 31) {
      toast.error('Due day of month must be between 1 and 31.')
      return
    }

    if (expenseScope !== 'IN_HOUSE_OVERHEAD' && !projectId) {
      toast.error('Please select an active project for project-specific recurring expenses.')
      return
    }

    setLoading(true)

    try {
      if (ruleToEdit) {
        const res = await updateRecurringExpenseAction({
          id: ruleToEdit.id,
          internal_name: internalName.trim(),
          vendor_name: vendorName.trim() || null,
          vendor_id: vendorId || null,
          monthly_amount: amount,
          category: category.trim(),
          first_payment_date: firstPaymentDate,
          due_day_of_month: day,
          status: 'Active',
          expense_scope: expenseScope,
          project_id: expenseScope === 'IN_HOUSE_OVERHEAD' ? null : projectId,
        })

        if (res.success) {
          toast.success('Recurring expense rule updated successfully!')
          onSuccess()
          onClose()
        } else {
          toast.error(res.error || 'Failed to update recurring rule.')
        }
      } else {
        const res = await createRecurringExpenseAction({
          internal_name: internalName.trim(),
          vendor_name: vendorName.trim() || undefined,
          vendor_id: vendorId || undefined,
          monthly_amount: amount,
          category: category.trim(),
          first_payment_date: firstPaymentDate,
          due_day_of_month: day,
          status: 'Active',
          expense_scope: expenseScope,
          project_id: expenseScope === 'IN_HOUSE_OVERHEAD' ? null : projectId,
        })

        if (res.success) {
          toast.success('Recurring expense rule created successfully!')
          onSuccess()
          onClose()
        } else {
          toast.error(res.error || 'Failed to create recurring rule.')
        }
      }
    } catch (err: any) {
      toast.error(err.message || 'An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-lg p-5 sm:p-7 rounded-2xl bg-card border border-border shadow-2xl">
        <DialogHeader className="pb-4 border-b border-border">
          <DialogTitle className="text-lg font-bold text-foreground">
            {ruleToEdit ? 'Manage Recurring Expense' : 'Create Recurring Expense'}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground mt-0.5">
            Configure automated monthly overhead commitments, subscriptions, or fixed disbursements.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {/* Scope Selector */}
          <div className="space-y-1.5">
            <Label className="block text-xs font-semibold text-foreground">
              Expense Scope <span className="text-destructive">*</span>
            </Label>
            <div className="grid grid-cols-3 gap-2">
              <Button
                type="button"
                variant={expenseScope === 'IN_HOUSE_OVERHEAD' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setExpenseScope('IN_HOUSE_OVERHEAD')}
                className="text-xs h-8"
              >
                In-House Overhead
              </Button>
              <Button
                type="button"
                variant={expenseScope === 'PROJECT_DIRECT' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setExpenseScope('PROJECT_DIRECT')}
                className="text-xs h-8"
              >
                Project Direct
              </Button>
              <Button
                type="button"
                variant={expenseScope === 'CLIENT_BILLABLE' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setExpenseScope('CLIENT_BILLABLE')}
                className="text-xs h-8"
              >
                Client Billable
              </Button>
            </div>
          </div>

          {/* Project Selector (conditional) */}
          {expenseScope !== 'IN_HOUSE_OVERHEAD' && (
            <div className="space-y-1.5 p-3 rounded-lg border border-border bg-muted/20">
              <Label className="block text-xs font-semibold text-foreground">
                Target Project <span className="text-destructive">*</span>
              </Label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full h-9 text-xs rounded-lg bg-background border border-border px-3 font-medium"
                required
              >
                <option value="">-- Select Project --</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.client_name ? `(${p.client_name})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Row 1: Internal Name & Vendor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label className="block text-xs font-semibold text-foreground">
                Internal Name <span className="text-destructive">*</span>
              </Label>
              <Input
                type="text"
                placeholder="e.g. AWS Cloud Hosting"
                value={internalName}
                onChange={(e) => setInternalName(e.target.value)}
                className="h-9 text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="block text-xs font-semibold text-foreground">
                Vendor <span className="text-muted-foreground font-normal">(Optional)</span>
              </Label>
              {vendors.length > 0 ? (
                <select
                  value={vendorId}
                  onChange={(e) => {
                    const selId = e.target.value
                    setVendorId(selId)
                    const v = vendors.find((vend) => vend.id === selId)
                    if (v) setVendorName(v.name)
                  }}
                  className="w-full h-9 text-xs rounded-lg bg-background border border-border px-2.5 font-medium"
                >
                  <option value="">-- Select Vendor or enter manually --</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <Input
                type="text"
                placeholder="Vendor Name / Payee"
                value={vendorName}
                onChange={(e) => {
                  setVendorName(e.target.value)
                  if (!e.target.value) setVendorId('')
                }}
                className="h-9 text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30 mt-1"
              />
            </div>
          </div>

          {/* Row 2: Monthly Amount & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label className="block text-xs font-semibold text-foreground">
                Monthly Amount (₹) <span className="text-destructive">*</span>
              </Label>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-muted-foreground font-medium text-xs select-none">
                  ₹
                </span>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={monthlyAmount}
                  onChange={(e) => setMonthlyAmount(e.target.value)}
                  className="pl-7 h-9 font-mono text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="block text-xs font-semibold text-foreground">
                Category <span className="text-destructive">*</span>
              </Label>
              <Dropdown
                value={category}
                onChange={setCategory}
                options={categoryOptions}
                placeholder="Select category..."
                buttonClassName="w-full h-9 text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg"
              />
            </div>
          </div>

          {/* Row 3: First Payment Date & Due Day */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label className="block text-xs font-semibold text-foreground">
                First Payment Date <span className="text-destructive">*</span>
              </Label>
              <DatePicker
                value={firstPaymentDate}
                onChange={(d) => setFirstPaymentDate(d || getTodayIST())}
                className="w-full h-9 text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="block text-xs font-semibold text-foreground">
                Due Day of Month <span className="text-destructive">*</span>
              </Label>
              <Input
                type="number"
                min="1"
                max="31"
                placeholder="1"
                value={dueDayOfMonth}
                onChange={(e) => setDueDayOfMonth(e.target.value)}
                className="h-9 text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                required
              />
            </div>
          </div>

          {/* Footer - Aligned Bottom Right with System Theme Button */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border mt-5">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={loading}
              className="rounded-lg px-5 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={loading}
              isLoading={loading}
              className="rounded-lg px-7 py-2 text-xs sm:text-sm font-semibold shadow-sm cursor-pointer transition-all"
            >
              {ruleToEdit ? 'Save Changes' : 'Create Recurring Expense'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
