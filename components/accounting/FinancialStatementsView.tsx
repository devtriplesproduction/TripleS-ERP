'use client'

import { useState, useEffect } from 'react'
import {
  BalanceSheetResponse,
  ProfitAndLossStatementResponse,
  CashFlowStatementResponse,
} from '@/types/accounting'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  getBalanceSheetAction,
  getProfitAndLossAction,
  getCashFlowStatementAction,
  closeAccountingPeriodAction,
} from '@/lib/actions/accounting'
import { getProjects } from '@/lib/actions/projects'
import { cn, formatCurrency } from '@/lib/utils'
import { toast } from 'sonner'
import {
  FileText,
  Lock,
  Unlock,
  CheckCircle2,
  Calendar,
  FileSpreadsheet,
  Printer,
  TrendingUp,
  TrendingDown,
  Building2,
  ShieldCheck,
  ArrowRight,
  Layers,
  Loader2,
} from 'lucide-react'

interface FinancialStatementsViewProps {
  initialBalanceSheet: BalanceSheetResponse
  initialProfitAndLoss: ProfitAndLossStatementResponse
  initialCashFlow: CashFlowStatementResponse
  closedThroughDate?: string | null
}

export function FinancialStatementsView({
  initialBalanceSheet,
  initialProfitAndLoss,
  initialCashFlow,
  closedThroughDate: initialLockDate,
}: FinancialStatementsViewProps) {
  const [activeTab, setActiveTab] = useState<'bs' | 'pl' | 'cf'>('bs')

  // Data states
  const [balanceSheet, setBalanceSheet] = useState<BalanceSheetResponse>(initialBalanceSheet)
  const [profitAndLoss, setProfitAndLoss] = useState<ProfitAndLossStatementResponse>(initialProfitAndLoss)
  const [cashFlow, setCashFlow] = useState<CashFlowStatementResponse>(initialCashFlow)

  // Filters
  const [bsDate, setBsDate] = useState(initialBalanceSheet.as_of_date)
  const [plStart, setPlStart] = useState(initialProfitAndLoss.start_date)
  const [plEnd, setPlEnd] = useState(initialProfitAndLoss.end_date)
  const [plProjectFilter, setPlProjectFilter] = useState('all')
  const [projects, setProjects] = useState<Array<{ id: string; name: string; client_name?: string }>>([])
  const [cfStart, setCfStart] = useState(initialCashFlow.start_date)
  const [cfEnd, setCfEnd] = useState(initialCashFlow.end_date)

  const [closedThrough, setClosedThrough] = useState<string | null>(initialLockDate || null)
  const [isLockModalOpen, setIsLockModalOpen] = useState(false)
  const [newLockDate, setNewLockDate] = useState('')
  const [isSavingLock, setIsSavingLock] = useState(false)

  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    async function loadProjects() {
      try {
        const res = await getProjects()
        if (res.success && res.data) {
          setProjects(res.data)
        }
      } catch {
        // ignore
      }
    }
    loadProjects()
  }, [])

  const handleUpdateBSDate = async (newDate: string) => {
    setBsDate(newDate)
    setIsLoading(true)
    try {
      const res = await getBalanceSheetAction(newDate)
      if (res.success && res.data) {
        setBalanceSheet(res.data)
      } else {
        toast.error(res.error || 'Failed to update Balance Sheet')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error updating Balance Sheet')
    } finally {
      setIsLoading(false)
    }
  }

  const handleUpdatePLDates = async (start: string, end: string, projectFilter: string = plProjectFilter) => {
    setPlStart(start)
    setPlEnd(end)
    setIsLoading(true)
    try {
      const res = await getProfitAndLossAction(start, end, projectFilter)
      if (res.success && res.data) {
        setProfitAndLoss(res.data)
      } else {
        toast.error(res.error || 'Failed to update Profit & Loss Statement')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error updating Profit & Loss Statement')
    } finally {
      setIsLoading(false)
    }
  }

  const handleUpdatePLProjectFilter = async (filter: string) => {
    setPlProjectFilter(filter)
    await handleUpdatePLDates(plStart, plEnd, filter)
  }

  const handleUpdateCFDates = async (start: string, end: string) => {
    setCfStart(start)
    setCfEnd(end)
    setIsLoading(true)
    try {
      const res = await getCashFlowStatementAction(start, end)
      if (res.success && res.data) {
        setCashFlow(res.data)
      } else {
        toast.error(res.error || 'Failed to update Cash Flow Statement')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error updating Cash Flow Statement')
    } finally {
      setIsLoading(false)
    }
  }

  const handleSavePeriodLock = async () => {
    setIsSavingLock(true)
    try {
      const res = await closeAccountingPeriodAction(newLockDate)
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to update closed accounting period')
        return
      }

      setClosedThrough(res.data.closed_through_date || null)
      toast.success(
        res.data.closed_through_date
          ? `Accounting period closed through ${res.data.closed_through_date}. Prior transactions are locked.`
          : 'Accounting period lock cleared. All dates open.'
      )
      setIsLockModalOpen(false)
    } catch (err: any) {
      toast.error(err.message || 'Error updating period lock')
    } finally {
      setIsSavingLock(false)
    }
  }

  const handlePrint = () => {
    window.print()
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Statements"
        subtitle="Balance sheet, profit, and loss statements"
        actions={
          <div className="flex items-center gap-2">
            {/* Period Lock Control */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setNewLockDate(closedThrough || '')
                setIsLockModalOpen(true)
              }}
              className={cn(
                'h-9',
                closedThrough
                  ? 'border-amber-500/30 text-amber-500 bg-amber-500/10'
                  : 'border-border text-muted-foreground'
              )}
            >
              {closedThrough ? (
                <>
                  <Lock className="w-4 h-4 mr-1.5" />
                  Locked Thru: {closedThrough}
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4 mr-1.5" />
                  Period: Open
                </>
              )}
            </Button>

            <Button variant="outline" size="sm" onClick={handlePrint}>
              <Printer className="w-4 h-4 mr-1.5" />
              Print Statement
            </Button>
          </div>
        }
      />

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center border-b border-border gap-2">
        <button
          onClick={() => setActiveTab('bs')}
          className={cn(
            'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px',
            activeTab === 'bs'
              ? 'border-primary text-primary font-semibold'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          )}
        >
          Balance Sheet
        </button>
        <button
          onClick={() => setActiveTab('pl')}
          className={cn(
            'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px',
            activeTab === 'pl'
              ? 'border-primary text-primary font-semibold'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          )}
        >
          Profit & Loss Statement (P&L)
        </button>
        <button
          onClick={() => setActiveTab('cf')}
          className={cn(
            'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px',
            activeTab === 'cf'
              ? 'border-primary text-primary font-semibold'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          )}
        >
          Cash Flow Statement
        </button>
      </div>

      {/* ========================================== */}
      {/* 1. BALANCE SHEET TAB */}
      {/* ========================================== */}
      {activeTab === 'bs' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card p-3 rounded-lg border border-border">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground font-medium">As of Date:</span>
              <Input
                type="date"
                value={bsDate}
                onChange={(e) => handleUpdateBSDate(e.target.value)}
                className="w-[145px] h-8 text-xs bg-background"
                disabled={isLoading}
              />
            </div>

            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className={cn(
                  'text-xs font-semibold px-2.5 py-1',
                  balanceSheet.is_balanced
                    ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-500 border-amber-500/30'
                )}
              >
                {balanceSheet.is_balanced ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                    Balanced: Assets = Liabilities + Equity
                  </>
                ) : (
                  'Out of Balance'
                )}
              </Badge>
            </div>
          </div>

          {/* Balance Sheet Breakdown Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* ASSETS COLUMN */}
            <div className="space-y-4">
              <Card className="bg-card border-border">
                <CardHeader className="py-3 px-4 bg-muted/40 border-b border-border flex flex-row items-center justify-between">
                  <CardTitle className="text-sm font-bold uppercase tracking-wider text-emerald-500">
                    Assets
                  </CardTitle>
                  <span className="font-mono text-base font-bold text-foreground">
                    {formatCurrency(balanceSheet.total_assets)}
                  </span>
                </CardHeader>
                <CardContent className="p-0">
                  {balanceSheet.assets.map((cat, cIdx) => (
                    <div key={cIdx} className="border-b border-border last:border-b-0">
                      <div className="bg-muted/20 px-4 py-2 text-xs font-semibold text-muted-foreground flex justify-between">
                        <span>{cat.category}</span>
                        <span className="font-mono">{formatCurrency(cat.total)}</span>
                      </div>
                      <Table>
                        <TableBody>
                          {cat.items.map((item) => (
                            <TableRow key={item.account_id} className="border-border text-xs hover:bg-muted/30">
                              <TableCell className="py-2">
                                <span className="font-mono text-primary font-medium mr-2">
                                  {item.account_code}
                                </span>
                                {item.account_name}
                              </TableCell>
                              <TableCell className="text-right font-mono py-2">
                                {formatCurrency(item.balance)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            {/* LIABILITIES & EQUITY COLUMN */}
            <div className="space-y-6">
              {/* Liabilities */}
              <Card className="bg-card border-border">
                <CardHeader className="py-3 px-4 bg-muted/40 border-b border-border flex flex-row items-center justify-between">
                  <CardTitle className="text-sm font-bold uppercase tracking-wider text-amber-500">
                    Liabilities
                  </CardTitle>
                  <span className="font-mono text-base font-bold text-foreground">
                    {formatCurrency(balanceSheet.total_liabilities)}
                  </span>
                </CardHeader>
                <CardContent className="p-0">
                  {balanceSheet.liabilities.map((cat, cIdx) => (
                    <div key={cIdx} className="border-b border-border last:border-b-0">
                      <div className="bg-muted/20 px-4 py-2 text-xs font-semibold text-muted-foreground flex justify-between">
                        <span>{cat.category}</span>
                        <span className="font-mono">{formatCurrency(cat.total)}</span>
                      </div>
                      <Table>
                        <TableBody>
                          {cat.items.map((item) => (
                            <TableRow key={item.account_id} className="border-border text-xs hover:bg-muted/30">
                              <TableCell className="py-2">
                                <span className="font-mono text-primary font-medium mr-2">
                                  {item.account_code}
                                </span>
                                {item.account_name}
                              </TableCell>
                              <TableCell className="text-right font-mono py-2">
                                {formatCurrency(item.balance)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Equity */}
              <Card className="bg-card border-border">
                <CardHeader className="py-3 px-4 bg-muted/40 border-b border-border flex flex-row items-center justify-between">
                  <CardTitle className="text-sm font-bold uppercase tracking-wider text-purple-500">
                    Equity & Retained Earnings
                  </CardTitle>
                  <span className="font-mono text-base font-bold text-foreground">
                    {formatCurrency(balanceSheet.total_equity)}
                  </span>
                </CardHeader>
                <CardContent className="p-0">
                  {balanceSheet.equity.map((cat, cIdx) => (
                    <div key={cIdx} className="border-b border-border last:border-b-0">
                      <Table>
                        <TableBody>
                          {cat.items.map((item) => (
                            <TableRow key={item.account_id} className="border-border text-xs hover:bg-muted/30">
                              <TableCell className="py-2">
                                <span className="font-mono text-primary font-medium mr-2">
                                  {item.account_code}
                                </span>
                                {item.account_name}
                              </TableCell>
                              <TableCell className="text-right font-mono py-2">
                                {formatCurrency(item.balance)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Liabilities + Equity Total Verification Card */}
              <div className="p-4 rounded-xl border border-border bg-card flex items-center justify-between font-mono">
                <div>
                  <span className="text-xs uppercase tracking-wider text-muted-foreground block font-sans">
                    Total Liabilities & Equity
                  </span>
                  <span className="text-xl font-bold text-foreground">
                    {formatCurrency(balanceSheet.total_liabilities_and_equity)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xs uppercase tracking-wider text-muted-foreground block font-sans">
                    Total Assets
                  </span>
                  <span className="text-xl font-bold text-emerald-500">
                    {formatCurrency(balanceSheet.total_assets)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 2. PROFIT & LOSS STATEMENT TAB */}
      {/* ========================================== */}
      {activeTab === 'pl' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card p-3 rounded-lg border border-border">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground font-medium">Period:</span>
              <Input
                type="date"
                value={plStart}
                onChange={(e) => handleUpdatePLDates(e.target.value, plEnd)}
                className="w-[130px] h-8 text-xs bg-background"
                disabled={isLoading}
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                value={plEnd}
                onChange={(e) => handleUpdatePLDates(plStart, e.target.value)}
                className="w-[130px] h-8 text-xs bg-background"
                disabled={isLoading}
              />

              <div className="flex items-center gap-1.5 sm:ml-2 sm:border-l sm:border-border sm:pl-3">
                <span className="text-xs text-muted-foreground font-medium">Scope / Project:</span>
                <select
                  value={plProjectFilter}
                  onChange={(e) => handleUpdatePLProjectFilter(e.target.value)}
                  disabled={isLoading}
                  className="h-8 text-xs bg-background border border-border rounded-md px-2.5 font-medium cursor-pointer"
                >
                  <option value="all">Consolidated (Company-wide)</option>
                  <option value="in_house">In-House Only (Overhead & Other)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      Project: {p.name} {p.client_name ? `(${p.client_name})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {profitAndLoss.operating_profit !== undefined && (
                <div className="font-mono text-xs">
                  <span className="text-muted-foreground mr-1.5 font-sans">Operating Profit:</span>
                  <span className={profitAndLoss.operating_profit >= 0 ? 'text-blue-500 font-bold' : 'text-amber-500 font-bold'}>
                    {formatCurrency(profitAndLoss.operating_profit)}
                  </span>
                </div>
              )}
              <div className="font-mono text-sm font-bold">
                <span className="text-xs text-muted-foreground mr-2 font-sans">Net Result:</span>
                <span
                  className={
                    profitAndLoss.net_profit_or_loss >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  }
                >
                  {formatCurrency(profitAndLoss.net_profit_or_loss)}
                </span>
              </div>
            </div>
          </div>

          {/* Revenue & Expenses Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Revenue */}
            <Card className="bg-card border-border">
              <CardHeader className="py-3 px-4 bg-muted/40 border-b border-border flex flex-row items-center justify-between">
                <CardTitle className="text-sm font-bold uppercase tracking-wider text-blue-500">
                  Total Income / Revenue
                </CardTitle>
                <span className="font-mono text-base font-bold text-blue-500">
                  {formatCurrency(profitAndLoss.total_revenue)}
                </span>
              </CardHeader>
              <CardContent className="p-0 divide-y divide-border">
                {profitAndLoss.revenue.map((cat, cIdx) => (
                  <div key={cIdx}>
                    <div className="py-2 px-4 bg-muted/20 border-b border-border flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        {cat.category}
                      </span>
                      <span className="font-mono text-xs font-bold text-foreground">
                        {formatCurrency(cat.total)}
                      </span>
                    </div>
                    <Table>
                      <TableBody>
                        {cat.items.length === 0 ? (
                          <TableRow className="border-border text-xs">
                            <TableCell colSpan={2} className="py-3 text-center text-muted-foreground italic">
                              No revenue entries in selected period
                            </TableCell>
                          </TableRow>
                        ) : (
                          cat.items.map((item) => (
                            <TableRow key={item.account_id} className="border-border text-xs hover:bg-muted/30">
                              <TableCell className="py-2.5">
                                <span className="font-mono text-primary font-medium mr-2">
                                  {item.account_code}
                                </span>
                                {item.account_name}
                              </TableCell>
                              <TableCell className="text-right font-mono py-2.5 font-medium">
                                {formatCurrency(item.amount)}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Expenses */}
            <Card className="bg-card border-border">
              <CardHeader className="py-3 px-4 bg-muted/40 border-b border-border flex flex-row items-center justify-between">
                <CardTitle className="text-sm font-bold uppercase tracking-wider text-rose-500">
                  Operating Expenses
                </CardTitle>
                <span className="font-mono text-base font-bold text-rose-500">
                  {formatCurrency(profitAndLoss.total_expenses)}
                </span>
              </CardHeader>
              <CardContent className="p-0">
                {profitAndLoss.expenses.map((cat, cIdx) => (
                  <div key={cIdx}>
                    <Table>
                      <TableBody>
                        {cat.items.map((item) => (
                          <TableRow key={item.account_id} className="border-border text-xs hover:bg-muted/30">
                            <TableCell className="py-2.5">
                              <span className="font-mono text-primary font-medium mr-2">
                                {item.account_code}
                              </span>
                              {item.account_name}
                            </TableCell>
                            <TableCell className="text-right font-mono py-2.5 font-medium">
                              {formatCurrency(item.amount)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Bottom Net Profit / Loss Banner */}
          <div
            className={cn(
              'p-5 rounded-xl border flex items-center justify-between',
              profitAndLoss.net_profit_or_loss >= 0
                ? 'bg-emerald-500/10 border-emerald-500/30'
                : 'bg-rose-500/10 border-rose-500/30'
            )}
          >
            <div className="flex items-center gap-3">
              {profitAndLoss.net_profit_or_loss >= 0 ? (
                <TrendingUp className="w-8 h-8 text-emerald-500" />
              ) : (
                <TrendingDown className="w-8 h-8 text-rose-500" />
              )}
              <div>
                <h3
                  className={cn(
                    'text-lg font-bold',
                    profitAndLoss.net_profit_or_loss >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  )}
                >
                  {profitAndLoss.net_profit_or_loss >= 0
                    ? 'Net Operating Profit'
                    : 'Net Operating Deficit'}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Calculated from Total Revenue ({formatCurrency(profitAndLoss.total_revenue)}) minus
                  Total Expenses ({formatCurrency(profitAndLoss.total_expenses)}) for the selected period.
                </p>
              </div>
            </div>

            <div className="text-right font-mono">
              <span
                className={cn(
                  'text-2xl font-black block',
                  profitAndLoss.net_profit_or_loss >= 0 ? 'text-emerald-500' : 'text-rose-500'
                )}
              >
                {formatCurrency(profitAndLoss.net_profit_or_loss)}
              </span>
              <span className="text-xs text-muted-foreground font-sans">
                {profitAndLoss.total_revenue > 0
                  ? `${Math.round((profitAndLoss.net_profit_or_loss / profitAndLoss.total_revenue) * 1000) / 10}% Net Margin`
                  : '0% Net Margin'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 3. CASH FLOW STATEMENT TAB */}
      {/* ========================================== */}
      {activeTab === 'cf' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card p-3 rounded-lg border border-border">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground font-medium">Period:</span>
              <Input
                type="date"
                value={cfStart}
                onChange={(e) => handleUpdateCFDates(e.target.value, cfEnd)}
                className="w-[140px] h-8 text-xs bg-background"
                disabled={isLoading}
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                value={cfEnd}
                onChange={(e) => handleUpdateCFDates(cfStart, e.target.value)}
                className="w-[140px] h-8 text-xs bg-background"
                disabled={isLoading}
              />
            </div>

            <div className="font-mono text-sm font-bold">
              <span className="text-xs text-muted-foreground mr-2 font-sans">Net Cash Flow:</span>
              <span
                className={
                  cashFlow.net_cash_flow >= 0 ? 'text-emerald-500' : 'text-rose-500'
                }
              >
                {formatCurrency(cashFlow.net_cash_flow)}
              </span>
            </div>
          </div>

          {/* Cash Flow Activities Cards */}
          <div className="space-y-4">
            {/* Operating Activities */}
            <Card className="bg-card border-border">
              <CardHeader className="py-3 px-4 bg-muted/40 border-b border-border flex flex-row items-center justify-between">
                <CardTitle className="text-sm font-bold text-foreground">
                  1. {cashFlow.operating_activities.title}
                </CardTitle>
                <span className="font-mono text-sm font-bold">
                  {formatCurrency(cashFlow.operating_activities.net_amount)}
                </span>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableBody>
                    {cashFlow.operating_activities.items.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={2} className="text-center text-xs text-muted-foreground py-4">
                          No operating transactions recorded in this period.
                        </TableCell>
                      </TableRow>
                    ) : (
                      cashFlow.operating_activities.items.map((item, idx) => (
                        <TableRow key={idx} className="border-border text-xs hover:bg-muted/30">
                          <TableCell className="py-2">{item.description}</TableCell>
                          <TableCell className="text-right font-mono py-2">
                            {formatCurrency(item.amount)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* Reconciliation Summary Card */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="bg-card border-border">
                <CardContent className="p-4">
                  <span className="text-xs font-medium text-muted-foreground">Opening Cash Balance</span>
                  <div className="text-xl font-bold mt-1 font-mono text-foreground">
                    {formatCurrency(cashFlow.opening_cash_balance)}
                  </div>
                  <span className="text-[11px] text-muted-foreground">At start of period</span>
                </CardContent>
              </Card>

              <Card className="bg-card border-border">
                <CardContent className="p-4">
                  <span className="text-xs font-medium text-muted-foreground">Net Cash Generated / (Used)</span>
                  <div
                    className={cn(
                      'text-xl font-bold mt-1 font-mono',
                      cashFlow.net_cash_flow >= 0 ? 'text-emerald-500' : 'text-rose-500'
                    )}
                  >
                    {formatCurrency(cashFlow.net_cash_flow)}
                  </div>
                  <span className="text-[11px] text-muted-foreground">Net period change</span>
                </CardContent>
              </Card>

              <Card className="bg-card border-border">
                <CardContent className="p-4">
                  <span className="text-xs font-medium text-muted-foreground">Closing Cash Balance</span>
                  <div className="text-xl font-bold mt-1 font-mono text-primary">
                    {formatCurrency(cashFlow.closing_cash_balance)}
                  </div>
                  <span className="text-[11px] text-muted-foreground">At end of period</span>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* Accounting Period Lock Dialog */}
      <Dialog open={isLockModalOpen} onOpenChange={setIsLockModalOpen}>
        <DialogContent className="max-w-md bg-card text-card-foreground border-border">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Lock className="w-5 h-5 text-amber-500" />
              Accounting Period Lock
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-sm">
            <p className="text-muted-foreground">
              Closing an accounting period locks all transactions dated on or prior to the selected date.
              This prevents unauthorized creation, modification, or deletion of past financial records.
            </p>

            <div className="space-y-1.5">
              <Label htmlFor="lockDate">Close Through Date</Label>
              <Input
                id="lockDate"
                type="date"
                value={newLockDate}
                onChange={(e) => setNewLockDate(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                Leave empty or clear to keep all historical accounting periods unlocked.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setNewLockDate('')
              }}
              className="text-xs text-destructive hover:bg-destructive/10"
              disabled={isSavingLock}
            >
              Clear Lock (Open All)
            </Button>
            <Button
              type="button"
              onClick={handleSavePeriodLock}
              disabled={isSavingLock}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isSavingLock && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Save Period Lock
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
