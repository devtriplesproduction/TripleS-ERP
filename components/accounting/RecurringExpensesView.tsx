'use client'

import { useState } from 'react'
import { RecurringExpenseRule } from '@/types/accounting'
import { CreateRecurringExpenseModal } from './CreateRecurringExpenseModal'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatCurrency, formatOrdinal, cn } from '@/lib/utils'
import { deleteRecurringExpenseAction } from '@/lib/actions/accounting'
import {
  Plus,
  Calendar,
  Repeat,
  Pencil,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'

interface RecurringExpensesViewProps {
  initialRules: RecurringExpenseRule[]
  hidePageHeader?: boolean
  hideNavTabs?: boolean
}

export function RecurringExpensesView({
  initialRules,
  hidePageHeader = false,
  hideNavTabs = false,
}: RecurringExpensesViewProps) {
  const [rules, setRules] = useState<RecurringExpenseRule[]>(initialRules)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<RecurringExpenseRule | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const handleDeleteConfirm = async () => {
    if (!deletingId) return
    setIsDeleting(true)
    try {
      const res = await deleteRecurringExpenseAction(deletingId)
      if (res.success) {
        setRules((prev) => prev.filter((r) => r.id !== deletingId))
        toast.success('Recurring expense rule deleted successfully.')
      } else {
        toast.error(res.error || 'Failed to delete rule.')
      }
    } catch {
      toast.error('An unexpected error occurred.')
    } finally {
      setIsDeleting(false)
      setDeletingId(null)
    }
  }

  return (
    <div className={cn("max-w-7xl mx-auto", hidePageHeader ? "space-y-4" : "space-y-6 pb-12")}>
      {!hidePageHeader && (
        <PageHeader
          title="Recurring Expenses"
          subtitle="Track recurring expenses and obligations"
          icon={Repeat}
          actions={
            <Button
              type="button"
              variant="default"
              onClick={() => setIsCreateOpen(true)}
              className="rounded-md"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              <span>Add Recurring Rule</span>
            </Button>
          }
        />
      )}

      {hidePageHeader && (
        <div className="flex items-center justify-between pb-1">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Fixed Recurring Overhead Rules</h3>
            <p className="text-xs text-muted-foreground">Monthly overheads, rent, utilities, and operational commitments</p>
          </div>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="rounded-md text-xs font-semibold h-8 px-3 shadow-xs"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            <span>Add Recurring Rule</span>
          </Button>
        </div>
      )}

      {/* Recurring Expenses Table Card */}
      <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Rule Name
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-36">
                  Scope
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-36">
                  Amount
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-36">
                  Category
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-36">
                  Schedule
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-28 text-right">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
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

                    {/* Scope */}
                    <TableCell className="py-3 px-4 whitespace-nowrap w-36">
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-medium px-2 py-0.5 rounded-md border',
                          rule.expense_scope === 'PROJECT_DIRECT'
                            ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                            : rule.expense_scope === 'CLIENT_BILLABLE'
                            ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                            : 'bg-blue-500/10 text-blue-500 border-blue-500/20'
                        )}
                      >
                        {rule.expense_scope === 'PROJECT_DIRECT'
                          ? 'Project Direct'
                          : rule.expense_scope === 'CLIENT_BILLABLE'
                          ? 'Client Billable'
                          : 'In-House'}
                      </Badge>
                    </TableCell>

                    {/* Amount */}
                    <TableCell className="py-3 px-4 font-bold font-mono text-foreground text-sm whitespace-nowrap w-36">
                      {formatCurrency(rule.monthly_amount)}
                    </TableCell>

                    {/* Category */}
                    <TableCell className="py-3 px-4 whitespace-nowrap w-36">
                      <Badge variant="secondary" className="px-2.5 py-0.5 font-medium text-xs rounded-md">
                        {rule.category}
                      </Badge>
                    </TableCell>

                    {/* Schedule */}
                    <TableCell className="py-3 px-4 whitespace-nowrap w-36 text-muted-foreground">
                      <div className="flex items-center gap-1.5 text-xs">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>Due on {formatOrdinal(rule.due_day_of_month || 1)}</span>
                      </div>
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="py-3 px-4 text-right whitespace-nowrap w-28">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setEditingRule(rule)}
                          title="Edit rule"
                          className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setDeletingId(rule.id)}
                          title="Delete rule"
                          className="h-8 w-8 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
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

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={!!deletingId}
        onCancel={() => setDeletingId(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Recurring Expense"
        description="Are you sure you want to delete this recurring expense rule? Upcoming monthly projections and automated disbursements will stop."
        confirmText={isDeleting ? 'Deleting...' : 'Delete'}
        variant="destructive"
      />
    </div>
  )
}
