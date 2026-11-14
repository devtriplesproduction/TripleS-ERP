'use client'

import { useState } from 'react'
import { RecurringExpenseRule } from '@/types/accounting'
import { AccountingNavTabs } from './AccountingNavTabs'
import { CreateRecurringExpenseModal } from './CreateRecurringExpenseModal'
import { toggleRecurringExpenseStatusAction, deleteRecurringExpenseAction } from '@/lib/actions/accounting'
import { PageHeader } from '@/components/PageHeader'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatCurrency, formatOrdinal } from '@/lib/utils'
import {
  Plus,
  Trash2,
  Calendar,
  Repeat,
  Pencil,
  Play,
  Pause,
} from 'lucide-react'
import { toast } from 'sonner'

interface RecurringExpensesViewProps {
  initialRules: RecurringExpenseRule[]
}

export function RecurringExpensesView({
  initialRules,
}: RecurringExpensesViewProps) {
  const [rules, setRules] = useState<RecurringExpenseRule[]>(initialRules)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<RecurringExpenseRule | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const handleToggleStatus = async (id: string) => {
    try {
      const res = await toggleRecurringExpenseStatusAction(id)
      if (res.success && res.data) {
        setRules((prev) =>
          prev.map((r) => (r.id === id ? { ...r, status: res.data!.status } : r))
        )
        toast.success(`Recurring rule status updated to ${res.data.status}`)
      } else {
        toast.error(res.error || 'Failed to update rule status')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error updating status')
    }
  }

  const handleDeleteConfirm = async () => {
    if (!deletingId) return
    setIsDeleting(true)
    try {
      const res = await deleteRecurringExpenseAction(deletingId)
      if (res.success) {
        setRules((prev) => prev.filter((r) => r.id !== deletingId))
        toast.success('Recurring expense rule deleted successfully')
        setIsDeleteOpen(false)
        setDeletingId(null)
      } else {
        toast.error(res.error || 'Failed to delete rule')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deleting rule')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <PageHeader
        title="Recurring Expenses"
        subtitle="Manage fixed monthly obligations (Rent, Hosting, salaries)."
        icon={Repeat}
        actions={
          <Button
            type="button"
            variant="default"
            onClick={() => {
              setEditingRule(null)
              setIsCreateOpen(true)
            }}
            className="rounded-md"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            <span>Add Recurring Rule</span>
          </Button>
        }
      />

      {/* Top Nav Tabs */}
      <AccountingNavTabs />

      {/* Recurring Expenses Table Card */}
      <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Rule Name
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-40">
                  Amount
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-44">
                  Category
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-40">
                  Schedule
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-36 text-right">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                    <p className="text-sm font-medium">No recurring expense rules found</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Click &quot;+ Add Recurring Rule&quot; to automate recurring disbursements.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                rules.map((rule) => (
                  <TableRow
                    key={rule.id}
                    className="hover:bg-muted/40 transition-colors group"
                  >
                    {/* Rule Name */}
                    <TableCell className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-secondary/80 border border-border/60 flex items-center justify-center text-muted-foreground shrink-0">
                          <Repeat className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground text-sm truncate">{rule.internal_name}</p>
                          <p className="text-xs text-muted-foreground truncate mt-0.5">{rule.vendor_name || rule.internal_name}</p>
                        </div>
                      </div>
                    </TableCell>

                    {/* Amount */}
                    <TableCell className="py-3 px-4 font-bold font-mono text-foreground text-sm whitespace-nowrap w-40">
                      {formatCurrency(rule.monthly_amount)}
                    </TableCell>

                    {/* Category */}
                    <TableCell className="py-3 px-4 whitespace-nowrap w-44">
                      <Badge variant="secondary" className="px-2.5 py-0.5 font-medium text-xs rounded-md">
                        {rule.category}
                      </Badge>
                    </TableCell>

                    {/* Schedule */}
                    <TableCell className="py-3 px-4 whitespace-nowrap w-40 text-muted-foreground">
                      <div className="flex items-center gap-1.5 text-xs">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>Due on {formatOrdinal(rule.due_day_of_month || 1)}</span>
                      </div>
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="py-3 px-4 text-right whitespace-nowrap w-36">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(rule.id)}
                          className="cursor-pointer"
                          title="Click to toggle Active / Paused"
                        >
                          {rule.status === 'Active' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              <Play className="w-2.5 h-2.5 fill-current" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-muted text-muted-foreground border border-border">
                              <Pause className="w-2.5 h-2.5 fill-current" />
                              Paused
                            </span>
                          )}
                        </button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setEditingRule(rule)}
                          title="Edit rule"
                          className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => {
                            setDeletingId(rule.id)
                            setIsDeleteOpen(true)
                          }}
                          className="h-8 w-8 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          title="Delete rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Create / Edit Modal */}
      <CreateRecurringExpenseModal
        isOpen={isCreateOpen || !!editingRule}
        ruleToEdit={editingRule}
        onClose={() => {
          setIsCreateOpen(false)
          setEditingRule(null)
        }}
        onSuccess={() => window.location.reload()}
      />

      {/* Delete Modal */}
      <ConfirmModal
        isOpen={isDeleteOpen}
        onCancel={() => {
          setIsDeleteOpen(false)
          setDeletingId(null)
        }}
        onConfirm={handleDeleteConfirm}
        title="Delete Recurring Expense Rule"
        description="Are you sure you want to delete this recurring expense rule? Upcoming automated billings will be stopped."
        confirmText={isDeleting ? 'Deleting...' : 'Delete'}
        variant="destructive"
      />
    </div>
  )
}
