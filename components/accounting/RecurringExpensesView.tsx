'use client'

import { useState } from 'react'
import { RecurringExpenseRule } from '@/types/accounting'
import { AccountingNavTabs } from './AccountingNavTabs'
import { CreateRecurringExpenseModal } from './CreateRecurringExpenseModal'
import { PageHeader } from '@/components/PageHeader'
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
import { formatCurrency, formatOrdinal, cn } from '@/lib/utils'
import {
  Plus,
  Calendar,
  Repeat,
} from 'lucide-react'

interface RecurringExpensesViewProps {
  initialRules: RecurringExpenseRule[]
}

export function RecurringExpensesView({
  initialRules,
}: RecurringExpensesViewProps) {
  const [rules, setRules] = useState<RecurringExpenseRule[]>(initialRules)
  const [isCreateOpen, setIsCreateOpen] = useState(false)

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
            onClick={() => setIsCreateOpen(true)}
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
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-32 text-right">
                  Status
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

                    {/* Status */}
                    <TableCell className="py-3 px-4 text-right whitespace-nowrap w-32">
                      <Badge
                        variant={rule.status === 'Active' ? 'default' : 'secondary'}
                        className={cn(
                          "text-xs font-semibold px-2.5 py-0.5 rounded-md",
                          rule.status === 'Active'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                            : 'bg-muted text-muted-foreground border border-border'
                        )}
                      >
                        {rule.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Create Modal */}
      <CreateRecurringExpenseModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={() => window.location.reload()}
      />
    </div>
  )
}
