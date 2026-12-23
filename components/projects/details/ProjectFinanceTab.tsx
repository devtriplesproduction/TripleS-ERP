'use client'

import { useState, useEffect, useMemo } from 'react'
import { Project, ProjectMilestoneConfig } from '@/types/project-management'
import {
  ExpenseRecord,
  IncomeRecord,
  ReceivableRecord,
  ProjectFinancialSummary,
  ProjectExpenseByCategory,
  BankAccount,
} from '@/types/accounting'
import {
  getProjectFinancialSummaryAction,
  getProjectExpenseByCategoryAction,
  getExpenseRecords,
  getIncomeRecords,
  getReceivables,
  getBankAccounts,
  createReceivableFromMilestoneAction,
} from '@/lib/actions/accounting'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatCurrency, cn, formatDateReadable } from '@/lib/utils'
import { ProjectExpenseDialog } from '@/components/accounting/ledgerly/ProjectExpenseDialog'
import { ProjectIncomeDialog } from '@/components/accounting/ledgerly/ProjectIncomeDialog'
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  AlertCircle,
  Plus,
  Receipt,
  ArrowUpRight,
  ArrowDownLeft,
  Calendar,
  Layers,
  Milestone,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'

interface ProjectFinanceTabProps {
  project: Project
}

export function ProjectFinanceTab({ project }: ProjectFinanceTabProps) {
  const [summary, setSummary] = useState<ProjectFinancialSummary | null>(null)
  const [categoryExpenses, setCategoryExpenses] = useState<ProjectExpenseByCategory[]>([])
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([])
  const [income, setIncome] = useState<IncomeRecord[]>([])
  const [receivables, setReceivables] = useState<ReceivableRecord[]>([])
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([])

  const [activeSubTab, setActiveSubTab] = useState<'expenses' | 'income' | 'milestones'>('expenses')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  // Modals
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false)
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false)
  const [expenseToEdit, setExpenseToEdit] = useState<ExpenseRecord | null>(null)
  const [incomeToEdit, setIncomeToEdit] = useState<IncomeRecord | null>(null)
  const [generatingMilestone, setGeneratingMilestone] = useState<string | null>(null)

  const loadFinancialData = async () => {
    setLoading(true)
    try {
      const [sumRes, catRes, expRes, incRes, recRes, bankRes] = await Promise.all([
        getProjectFinancialSummaryAction(project.id),
        getProjectExpenseByCategoryAction(project.id),
        getExpenseRecords({ projectId: project.id }),
        getIncomeRecords({ projectId: project.id }),
        getReceivables({ projectId: project.id }),
        getBankAccounts(),
      ])

      if (sumRes.success && sumRes.data) setSummary(sumRes.data)
      if (catRes.success && catRes.data) setCategoryExpenses(catRes.data)
      if (expRes.success && expRes.data) setExpenses(expRes.data)
      if (incRes.success && incRes.data) setIncome(incRes.data)
      if (recRes.success && recRes.data) setReceivables(recRes.data)
      if (bankRes.success && bankRes.data) setBankAccounts(bankRes.data)
    } catch (err) {
      console.error('[ProjectFinanceTab] Error loading finance data:', err)
      toast.error('Failed to load project financial records')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadFinancialData()
  }, [project.id])

  // Milestone Invoicing Calculation
  const milestonesWithBilling = useMemo(() => {
    const list = project.milestones || []
    const budget = summary?.allocated_budget || project.allocated_budget || 0

    return list.map((m, idx) => {
      let calcAmount = 0
      if (m.type === 'percent') {
        calcAmount = Math.round((budget * (m.value || 0)) / 100)
      } else if (m.type === 'fixed') {
        calcAmount = m.value || 0
      } else if (m.type === 'remainder') {
        let allocated = 0
        for (const other of list) {
          if (other.type === 'percent') allocated += (budget * (other.value || 0)) / 100
          if (other.type === 'fixed') allocated += other.value || 0
        }
        calcAmount = Math.max(0, Math.round(budget - allocated))
      }

      // Check if receivable exists
      const matchedRec = receivables.find(
        (r) =>
          r.milestone_id === `m-${idx}` ||
          r.project_plan?.toLowerCase().includes(m.name.toLowerCase()) ||
          r.notes?.toLowerCase().includes(m.name.toLowerCase())
      )

      // Check if income exists
      const matchedInc = income.find(
        (i) =>
          i.campaign_project?.toLowerCase().includes(m.name.toLowerCase()) ||
          i.description?.toLowerCase().includes(m.name.toLowerCase())
      )

      let billingStatus: 'NOT_BILLED' | 'INVOICED_PENDING' | 'PAID' = 'NOT_BILLED'
      if (matchedInc && matchedInc.status === 'Received') {
        billingStatus = 'PAID'
      } else if (matchedRec && matchedRec.status === 'Received') {
        billingStatus = 'PAID'
      } else if (matchedRec) {
        billingStatus = 'INVOICED_PENDING'
      }

      return {
        milestone: m,
        index: idx,
        calculatedAmount: calcAmount,
        billingStatus,
        receivable: matchedRec,
        income: matchedInc,
      }
    })
  }, [project.milestones, summary, receivables, income])

  const handleGenerateInvoiceFromMilestone = async (item: (typeof milestonesWithBilling)[0]) => {
    setGeneratingMilestone(item.milestone.name)
    try {
      const clientName = project.client_name || (project as any).clients?.name || 'Project Client'
      const clientId = project.client_id || (project as any).clients?.id || null

      const res = await createReceivableFromMilestoneAction({
        project_id: project.id,
        project_name: project.name,
        milestone_id: `m-${item.index}`,
        milestone_name: item.milestone.name,
        client_id: clientId,
        client_name: clientName,
        amount: item.calculatedAmount,
      })

      if (res.success && res.data) {
        toast.success(`Receivable created for milestone: ${item.milestone.name}`)
        setReceivables((prev) => [res.data!, ...prev])
      } else {
        toast.error(res.error || 'Failed to create receivable for milestone')
      }
    } catch {
      toast.error('An unexpected error occurred while creating receivable.')
    } finally {
      setGeneratingMilestone(null)
    }
  }

  // Filtered lists
  const filteredExpenses = useMemo(() => {
    const q = search.toLowerCase().trim()
    return expenses.filter(
      (e) =>
        !q ||
        e.vendor_payee?.toLowerCase().includes(q) ||
        e.category?.toLowerCase().includes(q) ||
        e.description?.toLowerCase().includes(q) ||
        e.expense_number?.toLowerCase().includes(q)
    )
  }, [expenses, search])

  const filteredIncome = useMemo(() => {
    const q = search.toLowerCase().trim()
    return income.filter(
      (i) =>
        !q ||
        i.customer_name?.toLowerCase().includes(q) ||
        i.category?.toLowerCase().includes(q) ||
        i.description?.toLowerCase().includes(q) ||
        i.income_number?.toLowerCase().includes(q)
    )
  }, [income, search])

  const allocated = summary?.allocated_budget || project.allocated_budget || 0
  const totalExp = summary?.total_expenses || 0
  const utilizationPct = summary?.budget_utilization_pct || (allocated > 0 ? Math.round((totalExp / allocated) * 1000) / 10 : 0)
  const remainingBudget = summary?.budget_remaining !== undefined ? summary.budget_remaining : allocated - totalExp

  return (
    <div className="space-y-6">
      {/* 1. OVER-BUDGET ALERT BANNERS */}
      {utilizationPct >= 100 && (
        <div className="p-4 rounded-2xl bg-destructive/10 border border-destructive/40 text-destructive flex items-start gap-3 shadow-sm animate-in fade-in">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <h4 className="font-bold text-sm tracking-tight">🚨 Critical Over-Budget Alert</h4>
            <p className="text-xs leading-relaxed">
              This project has exceeded its allocated budget of {formatCurrency(allocated, 0)}. Actual expenses stand at{' '}
              <span className="font-bold font-mono">{formatCurrency(totalExp, 0)}</span> ({utilizationPct}% utilization), exceeding allocation by{' '}
              <span className="font-bold font-mono">{formatCurrency(Math.abs(remainingBudget), 0)}</span>.
            </p>
          </div>
        </div>
      )}

      {utilizationPct >= 80 && utilizationPct < 100 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 flex items-start gap-3 shadow-sm animate-in fade-in">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <h4 className="font-bold text-sm tracking-tight">⚠️ Budget Utilization Warning (80%+ Consumed)</h4>
            <p className="text-xs leading-relaxed">
              Project expenditure is at <span className="font-bold font-mono">{utilizationPct}%</span> of the allocated budget. Only{' '}
              <span className="font-bold font-mono">{formatCurrency(remainingBudget, 0)}</span> remaining before allocation is breached.
            </p>
          </div>
        </div>
      )}

      {/* 2. FINANCIAL KPI CARDS GRID */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {/* Allocated Budget */}
        <Card className="border-border bg-card shadow-xs py-0">
          <CardContent className="px-4 py-3.5 h-full flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground font-medium">
              <span>Allocated Budget</span>
              <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <Layers className="w-3.5 h-3.5 text-primary" />
              </div>
            </div>
            <div className="text-xl font-bold font-mono text-foreground tracking-tight">
              {formatCurrency(allocated, 0)}
            </div>
          </CardContent>
        </Card>

        {/* Actual Expenses */}
        <Card className="border-border bg-card shadow-xs py-0">
          <CardContent className="px-4 py-3.5 h-full flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground font-medium">
              <span>Actual Expenses</span>
              <div className="w-7 h-7 rounded-lg bg-red-500/10 flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-3.5 h-3.5 text-red-500" />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-xl font-bold font-mono text-foreground tracking-tight">
                {formatCurrency(totalExp, 0)}
              </div>
              <div className="w-full bg-muted/60 h-1.5 rounded-full overflow-hidden">
                <div
                  className={cn(
                    'h-full rounded-full transition-all',
                    utilizationPct >= 100 ? 'bg-destructive' : utilizationPct >= 80 ? 'bg-amber-500' : 'bg-primary'
                  )}
                  style={{ width: `${Math.min(100, utilizationPct)}%` }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Budget Remaining */}
        <Card className="border-border bg-card shadow-xs py-0">
          <CardContent className="px-4 py-3.5 h-full flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground font-medium">
              <span>Budget Remaining</span>
              <Badge
                variant="outline"
                className={cn(
                  'text-[10px] px-2 py-0.5 font-semibold shrink-0',
                  remainingBudget >= 0 ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30' : 'bg-destructive/10 text-destructive border-destructive/30'
                )}
              >
                {utilizationPct}% Used
              </Badge>
            </div>
            <div
              className={cn(
                'text-xl font-bold font-mono tracking-tight',
                remainingBudget >= 0 ? 'text-foreground' : 'text-destructive'
              )}
            >
              {formatCurrency(remainingBudget, 0)}
            </div>
          </CardContent>
        </Card>

        {/* Total Invoiced */}
        <Card className="border-border bg-card shadow-xs py-0">
          <CardContent className="px-4 py-3.5 h-full flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground font-medium">
              <span>Total Invoiced</span>
              <div className="w-7 h-7 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0">
                <Receipt className="w-3.5 h-3.5 text-blue-500" />
              </div>
            </div>
            <div className="text-xl font-bold font-mono text-foreground tracking-tight">
              {formatCurrency(summary?.total_invoiced || 0, 0)}
            </div>
          </CardContent>
        </Card>

        {/* Total Received */}
        <Card className="border-border bg-card shadow-xs py-0">
          <CardContent className="px-4 py-3.5 h-full flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground font-medium">
              <span>Revenue Received</span>
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 flex items-center justify-center shrink-0">
                <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500" />
              </div>
            </div>
            <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 tracking-tight">
              {formatCurrency(summary?.total_received || 0, 0)}
            </div>
          </CardContent>
        </Card>

        {/* Outstanding Receivable */}
        <Card className="border-border bg-card shadow-xs py-0">
          <CardContent className="px-4 py-3.5 h-full flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground font-medium">
              <span>Outstanding Due</span>
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 flex items-center justify-center shrink-0">
                <Clock className="w-3.5 h-3.5 text-amber-500" />
              </div>
            </div>
            <div className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400 tracking-tight">
              {formatCurrency(summary?.outstanding_receivable || 0, 0)}
            </div>
          </CardContent>
        </Card>

        {/* Net Profit & Margin % */}
        <Card className="border-border bg-card shadow-xs py-0 sm:col-span-2">
          <CardContent className="px-4 py-3.5 h-full flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground font-medium">
              <span>Project Net Profit & Operating Margin</span>
              <Badge
                variant="outline"
                className={cn(
                  'text-[10px] font-semibold px-2 py-0.5 border shrink-0',
                  (summary?.net_profit || 0) >= 0
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                    : 'bg-destructive/10 text-destructive border-destructive/30'
                )}
              >
                {(summary?.margin_pct || 0)}% Margin
              </Badge>
            </div>
            <div
              className={cn(
                'text-xl sm:text-2xl font-bold font-mono tracking-tight',
                (summary?.net_profit || 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'
              )}
            >
              {formatCurrency(summary?.net_profit || 0, 0)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 3. BUDGET VS ACTUAL BY CATEGORY */}
      {project.budget_breakdown && project.budget_breakdown.length > 0 && (
        <Card className="border-border bg-card shadow-xs rounded-2xl">
          <CardHeader className="pb-3 border-b border-border/50">
            <CardTitle className="text-sm font-bold flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-primary" />
                Budget vs. Actual Spend by Category
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                Comparing allocated category quotas with recorded GL expenses
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-3.5">
            {project.budget_breakdown.map((cat, idx) => {
              const matchedActual = categoryExpenses.find(
                (c) => c.category.toLowerCase() === cat.category.toLowerCase()
              )
              const spent = matchedActual?.actual_spent || 0
              const budgeted = cat.amount || 0
              const catPct = budgeted > 0 ? Math.round((spent / budgeted) * 1000) / 10 : 0
              const isOver = spent > budgeted

              return (
                <div key={idx} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-foreground">{cat.category}</span>
                      {isOver && (
                        <Badge variant="destructive" className="text-[9px] px-1.5 py-0 font-bold">
                          Over Budget (+{formatCurrency(spent - budgeted, 0)})
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className={cn('font-bold', isOver ? 'text-destructive' : 'text-foreground')}>
                        {formatCurrency(spent, 0)}
                      </span>
                      <span className="text-muted-foreground">/ {formatCurrency(budgeted, 0)}</span>
                      <span className="text-muted-foreground font-semibold text-[11px]">({catPct}%)</span>
                    </div>
                  </div>
                  <div className="w-full bg-muted/60 h-2 rounded-full overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all',
                        isOver ? 'bg-destructive' : catPct >= 80 ? 'bg-amber-500' : 'bg-primary'
                      )}
                      style={{ width: `${Math.min(100, catPct)}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}

      {/* 4. TABS FOR TRANSACTIONS & MILESTONES */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          {/* Sub-Tabs Segmented Control */}
          <div className="inline-flex items-center p-1 rounded-xl bg-muted/40 border border-border/60 gap-1">
            <button
              type="button"
              onClick={() => setActiveSubTab('expenses')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                activeSubTab === 'expenses'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <ArrowUpRight className="w-3.5 h-3.5 text-red-700 dark:text-red-400" />
              Expenses ({expenses.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('income')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                activeSubTab === 'income'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              Income ({income.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('milestones')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                activeSubTab === 'milestones'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Milestone className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              Milestones ({milestonesWithBilling.length})
            </button>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 ml-auto">
            {activeSubTab !== 'milestones' && (
              <Input
                placeholder={`Search ${activeSubTab}...`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-44 text-xs"
              />
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setExpenseToEdit(null)
                setIsExpenseModalOpen(true)
              }}
              className="rounded-lg h-9 px-3 text-xs font-semibold text-red-500 border-red-500/30 hover:bg-red-500/10 shrink-0"
            >
              <Plus className="w-3.5 h-3.5 mr-1" /> Add Expense
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setIncomeToEdit(null)
                setIsIncomeModalOpen(true)
              }}
              className="rounded-lg h-9 px-3 text-xs font-semibold text-emerald-500 border-emerald-500/30 hover:bg-emerald-500/10 shrink-0"
            >
              <Plus className="w-3.5 h-3.5 mr-1" /> Add Income
            </Button>
          </div>
        </div>

        {/* TAB 1: EXPENSES TABLE */}
        {activeSubTab === 'expenses' && (
          <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden py-0">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border bg-muted/40">
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Date</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Vendor / Payee</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Scope</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Category</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Payment Via</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Amount</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredExpenses.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-12 text-muted-foreground text-xs">
                        No direct expenses recorded for this project yet. Click &quot;+ Add Expense&quot; to log project direct expenditure.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredExpenses.map((exp) => (
                      <TableRow key={exp.id} className="hover:bg-muted/30">
                        <TableCell className="py-2.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                          {formatDateReadable(exp.expense_date)}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 text-xs font-semibold text-foreground">
                          {exp.vendor_payee}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 whitespace-nowrap">
                          <Badge variant="outline" className="text-[10px] px-2 py-0 border-blue-500/30 text-blue-500">
                            {exp.expense_scope === 'CLIENT_BILLABLE' ? 'Client Billable' : 'Project Direct'}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                          {exp.category || 'General'}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                          {exp.payment_method}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 font-mono font-bold text-xs text-foreground whitespace-nowrap">
                          {formatCurrency(exp.total_amount || exp.amount, 2)}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] font-semibold uppercase px-2 py-0',
                              exp.status === 'Paid'
                                ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                                : 'bg-red-500/10 text-red-600 border-red-500/30'
                            )}
                          >
                            {exp.status}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {/* TAB 2: INCOME TABLE */}
        {activeSubTab === 'income' && (
          <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden py-0">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border bg-muted/40">
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Date</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Client</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Category / Service</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Memo / Milestone</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Payment Via</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Amount</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredIncome.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-12 text-muted-foreground text-xs">
                        No income entries logged for this project yet. Click &quot;+ Add Income&quot; to log client milestone payments.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredIncome.map((inc) => (
                      <TableRow key={inc.id} className="hover:bg-muted/30">
                        <TableCell className="py-2.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                          {formatDateReadable(inc.income_date)}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 text-xs font-semibold text-foreground">
                          {inc.customer_name}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                          {inc.category}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 text-xs text-muted-foreground truncate max-w-xs">
                          {inc.campaign_project || inc.description || '-'}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                          {inc.payment_method}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 font-mono font-bold text-xs text-foreground whitespace-nowrap">
                          {formatCurrency(inc.total_amount || inc.amount, 2)}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] font-semibold uppercase px-2 py-0',
                              inc.status === 'Received'
                                ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                                : 'bg-rose-500/10 text-rose-600 border-rose-500/30'
                            )}
                          >
                            {inc.status}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {/* TAB 3: MILESTONE BILLING LINKAGE */}
        {activeSubTab === 'milestones' && (
          <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden py-0">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border bg-muted/40">
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Milestone Stage</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Allocation</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Billing Amount</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold">Billing Status</TableHead>
                    <TableHead className="py-2.5 px-4 text-xs font-semibold text-right">Invoice Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {milestonesWithBilling.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-12 text-muted-foreground text-xs">
                        No billing milestones configured for this project. Milestones can be added during project creation or edit.
                      </TableCell>
                    </TableRow>
                  ) : (
                    milestonesWithBilling.map((item, idx) => (
                      <TableRow key={idx} className="hover:bg-muted/30">
                        <TableCell className="py-2.5 px-4 text-xs font-semibold text-foreground">
                          <div className="flex items-center gap-1.5">
                            <Milestone className="w-3.5 h-3.5 text-primary" />
                            <span>{item.milestone.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="py-2.5 px-4 text-xs text-muted-foreground font-mono">
                          {item.milestone.type === 'percent'
                            ? `${item.milestone.value}%`
                            : item.milestone.type === 'remainder'
                            ? 'Remainder'
                            : 'Fixed'}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 font-mono font-bold text-xs text-foreground">
                          {formatCurrency(item.calculatedAmount, 0)}
                        </TableCell>
                        <TableCell className="py-2.5 px-4">
                          {item.billingStatus === 'PAID' ? (
                            <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 border-emerald-500/30">
                              <CheckCircle2 className="w-3 h-3 mr-1" /> Paid & Cleared
                            </Badge>
                          ) : item.billingStatus === 'INVOICED_PENDING' ? (
                            <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-600 border-amber-500/30">
                              <Clock className="w-3 h-3 mr-1" /> Invoiced (Receivable Pending)
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-muted-foreground border-border">
                              Ready for Billing
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="py-2.5 px-4 text-right">
                          {item.billingStatus === 'NOT_BILLED' ? (
                            <Button
                              type="button"
                              size="xs"
                              disabled={generatingMilestone === item.milestone.name}
                              onClick={() => handleGenerateInvoiceFromMilestone(item)}
                              className="font-semibold text-[11px] h-7"
                            >
                              <Receipt className="w-3 h-3 mr-1" />
                              {generatingMilestone === item.milestone.name ? 'Creating...' : 'Create Receivable'}
                            </Button>
                          ) : (
                            <span className="text-[11px] font-medium text-muted-foreground">Invoiced ✓</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </div>

      {/* MODALS */}
      {isExpenseModalOpen && (
        <ProjectExpenseDialog
          isOpen={isExpenseModalOpen}
          onClose={() => {
            setIsExpenseModalOpen(false)
            setExpenseToEdit(null)
          }}
          onSuccess={() => {
            loadFinancialData()
          }}
          projectId={project.id}
          projectName={project.name}
          expenseToEdit={expenseToEdit}
        />
      )}

      {isIncomeModalOpen && (
        <ProjectIncomeDialog
          isOpen={isIncomeModalOpen}
          onClose={() => {
            setIsIncomeModalOpen(false)
            setIncomeToEdit(null)
          }}
          onSuccess={() => {
            loadFinancialData()
          }}
          projectId={project.id}
          projectName={project.name}
          clientId={project.client_id}
          clientName={project.client_name}
          defaultService={project.services?.[0]}
          incomeToEdit={incomeToEdit}
        />
      )}
    </div>
  )
}
