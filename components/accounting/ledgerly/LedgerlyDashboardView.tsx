'use client'

import { useState, useEffect } from 'react'
import { TrendingUp, Activity, Wallet, Plus, Calendar as CalendarIcon } from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { CONTENT_SERVICES } from '@/lib/constants/project-services'
import { ServiceCategorySelector } from './ServiceCategorySelector'
import { ExpenseCategorySelect } from './ExpenseCategorySelect'
import { ClientDropdownSelector } from './ClientDropdownSelector'
import { Counter } from './Counter'
import { RevenueAreaChart } from './RevenueAreaChart'
import { IncomeExpenseBarChart } from './IncomeExpenseBarChart'
import { FinancialSchedule } from './FinancialSchedule'
import { UpcomingSection } from './UpcomingSection'
import { PayrollCommunicationsPanel } from '@/components/accounting/PayrollCommunicationsPanel'
import { createIncomeAction, createExpenseAction } from '@/lib/actions/accounting'
import {
  getLedgerlyDashboardPayloadAction,
  type LedgerlyDashboardPayload,
} from '@/lib/actions/ledgerly-accounting'
import type { PaymentMethod } from '@/types/accounting'

interface LedgerlyDashboardViewProps {
  initialData: LedgerlyDashboardPayload
  userName?: string
  hideHeader?: boolean
}

const RESET_CATEGORY = CONTENT_SERVICES[0] as string

export function LedgerlyDashboardView({ initialData, userName, hideHeader = false }: LedgerlyDashboardViewProps) {
  const [payload, setPayload] = useState<LedgerlyDashboardPayload>(initialData)
  const [isAddTransactionOpen, setIsAddTransactionOpen] = useState(false)
  const [greeting, setGreeting] = useState('')
  const [currentDate, setCurrentDate] = useState('')
  const [forecastRange, setForecastRange] = useState('30')
  const [kpiPeriod, setKpiPeriod] = useState<'lifetime' | 'monthly'>('lifetime')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [formData, setFormData] = useState({
    amount: '',
    description: '',
    category: CONTENT_SERVICES[0] as string,
    date: format(new Date(), 'yyyy-MM-dd'),
    type: 'income' as 'income' | 'expense',
    client_id: '',
    client_name: '',
    paymentMethod: 'Bank Transfer' as PaymentMethod,
    status: 'RECEIVED',
  })

  useEffect(() => {
    const hour = new Date().getHours()
    setGreeting(hour < 12 ? 'Good Morning' : hour < 18 ? 'Good Afternoon' : 'Good Evening')
    setCurrentDate(
      new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      })
    )
  }, [])

  const refreshDashboard = async () => {
    const res = await getLedgerlyDashboardPayloadAction()
    if (res.success && res.data) {
      setPayload(res.data)
    }
  }

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanAmount = formData.amount.replace(/[^0-9.]/g, '')
    const amountVal = parseFloat(cleanAmount)

    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error('Please enter a valid amount')
      return
    }

    setIsSubmitting(true)
    try {
      if (formData.type === 'income') {
        const res = await createIncomeAction({
          income_date: formData.date,
          amount: amountVal,
          description: formData.description.trim() || undefined,
          category: formData.category || 'General',
          client_id: formData.client_id || null,
          customer_name: formData.client_name || undefined,
          payment_method: formData.paymentMethod,
          cheque_status: formData.status === 'RECEIVED' ? 'Cleared' : 'Pending',
          income_scope: formData.category === 'Retainer Services' ? 'RETAINER' : 'IN_HOUSE_OTHER',
        })
        if (!res.success) {
          toast.error(res.error || 'Failed to add income')
          return
        }
      } else {
        if (!formData.description.trim()) {
          toast.error('Please enter a vendor / description')
          setIsSubmitting(false)
          return
        }
        const res = await createExpenseAction({
          expense_date: formData.date,
          amount: amountVal,
          vendor_payee: formData.description.trim(),
          description: formData.description.trim(),
          category: formData.category || 'General',
          payment_method: formData.paymentMethod,
          cheque_status: formData.status === 'PAID' ? 'Cleared' : 'Pending',
          expense_scope: 'IN_HOUSE_OVERHEAD',
        })
        if (!res.success) {
          toast.error(res.error || 'Failed to add expense')
          return
        }
      }

      toast.success('Transaction added successfully!')
      setIsAddTransactionOpen(false)
      setFormData({
        type: 'income',
        amount: '',
        description: '',
        paymentMethod: 'Bank Transfer',
        category: RESET_CATEGORY,
        client_id: '',
        client_name: '',
        date: format(new Date(), 'yyyy-MM-dd'),
        status: 'RECEIVED',
      })
      await refreshDashboard()
    } finally {
      setIsSubmitting(false)
    }
  }

  const { financials, performanceTrend, receivables, payables, recentTransactions, clients } = payload

  return (
    <div className="space-y-6">
      {hideHeader ? (
        <div className="flex justify-end">
          <Button type="button" onClick={() => setIsAddTransactionOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Transaction
          </Button>
        </div>
      ) : (
        <PageHeader
          title={greeting ? `${greeting}, ${userName || 'Founder'}.` : 'Accounting Dashboard'}
          subtitle={
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <CalendarIcon className="h-3.5 w-3.5 text-primary" />
              <span>Today • {currentDate || '...'}</span>
            </span>
          }
          actions={
            <Button type="button" onClick={() => setIsAddTransactionOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Transaction
            </Button>
          }
        />
      )}

      <Dialog open={isAddTransactionOpen} onOpenChange={setIsAddTransactionOpen}>
        <DialogContent className="sm:max-w-[500px] gap-2.5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-primary" />
              New Entry
            </DialogTitle>
            <p className="text-xs text-muted-foreground">Record income or an expense</p>
          </DialogHeader>

          <form onSubmit={handleAddTransaction} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="type" className="text-xs font-medium text-muted-foreground">
                  Nature
                </Label>
                <Select
                  value={formData.type}
                  onValueChange={(val) => {
                    if (!val) return
                    const newType = val as 'income' | 'expense'
                    const newStatus = newType === 'income' ? 'RECEIVED' : 'PAID'
                    setFormData({
                      ...formData,
                      type: newType,
                      status: newStatus,
                      category: newType === 'income' ? RESET_CATEGORY : 'Variable Cost',
                    })
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {formData.type === 'income' ? 'Income Entry' : 'Expense Entry'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="income">Income Entry</SelectItem>
                    <SelectItem value="expense">Expense Entry</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="amount" className="text-xs font-medium text-muted-foreground">
                  Amount (₹)
                </Label>
                <Input
                  id="amount"
                  type="number"
                  placeholder="0.00"
                  className="font-mono"
                  value={formData.amount}
                  onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="desc" className="text-xs font-medium text-muted-foreground">
                {formData.type === 'income' ? 'Client & Description' : 'Vendor & Description'}
              </Label>
              <div className="space-y-2.5">
                {formData.type === 'income' && (
                  <ClientDropdownSelector
                    clients={clients}
                    value={formData.client_id}
                    onChange={(id, name) =>
                      setFormData({ ...formData, client_id: id, client_name: name })
                    }
                  />
                )}
                <Input
                  id="desc"
                  placeholder={
                    formData.type === 'income'
                      ? 'Project details (e.g. Website Redesign)'
                      : 'e.g. Server Costs'
                  }
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                />
              </div>
            </div>

            {formData.type === 'income' ? (
              <div className="space-y-4">
                <ServiceCategorySelector
                  value={formData.category}
                  onChange={(val) => setFormData({ ...formData, category: val })}
                />
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Date</Label>
                  <DatePicker
                    value={formData.date}
                    onChange={(d) => d && setFormData({ ...formData, date: d })}
                    className="h-10"
                    contentClassName="z-[220]"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Category
                  </Label>
                  <ExpenseCategorySelect
                    value={formData.category}
                    onChange={(val) => setFormData({ ...formData, category: val })}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Date</Label>
                  <DatePicker
                    value={formData.date}
                    onChange={(d) => d && setFormData({ ...formData, date: d })}
                    className="h-10"
                    contentClassName="z-[220]"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="method" className="text-xs font-medium text-muted-foreground">
                  Payment Via
                </Label>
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
                    <SelectItem value="Credit Card">Credit Card</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="status" className="text-xs font-medium text-muted-foreground">
                  Status
                </Label>
                <Select
                  value={formData.status}
                  onValueChange={(val) => val && setFormData({ ...formData, status: val })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {formData.type === 'income'
                        ? formData.status === 'RECEIVED'
                          ? 'Received (Full)'
                          : 'Pending Receipt'
                        : formData.status === 'PAID'
                          ? 'Paid (Full)'
                          : 'Unpaid / Owed'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    {formData.type === 'income' ? (
                      <>
                        <SelectItem value="RECEIVED">Received (Full)</SelectItem>
                        <SelectItem value="PENDING">Pending Receipt</SelectItem>
                      </>
                    ) : (
                      <>
                        <SelectItem value="PAID">Paid (Full)</SelectItem>
                        <SelectItem value="UNPAID">Unpaid / Owed</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAddTransactionOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'Save Entry'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Top 3 KPI Cards */}
      {(() => {
        const activeFinancials =
          kpiPeriod === 'monthly'
            ? payload.monthlyFinancials || { revenue: 0, expenses: 0, netProfit: 0, margin: 0 }
            : financials

        const toggleKpiPeriod = () =>
          setKpiPeriod((prev) => (prev === 'lifetime' ? 'monthly' : 'lifetime'))

        return (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="bg-card border border-border rounded-xl shadow-xs py-0">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
                  <span>Total Revenue</span>
                  <TrendingUp className="h-4 w-4 text-emerald-500" />
                </div>
                <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                  <Counter value={activeFinancials.revenue} prefix="₹" />
                </div>
                <button
                  type="button"
                  onClick={toggleKpiPeriod}
                  title="Click to switch between Monthly and Lifetime"
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border mt-2.5 transition-colors cursor-pointer',
                    kpiPeriod === 'monthly'
                      ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/20'
                      : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                  )}
                >
                  {kpiPeriod === 'monthly' ? 'Monthly' : 'Lifetime'}
                </button>
              </CardContent>
            </Card>

            <Card className="bg-card border border-border rounded-xl shadow-xs py-0">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
                  <span>Total Expenses</span>
                  <Activity className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                  <Counter value={activeFinancials.expenses} prefix="₹" />
                </div>
                <button
                  type="button"
                  onClick={toggleKpiPeriod}
                  title="Click to switch between Monthly and Lifetime"
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border mt-2.5 transition-colors cursor-pointer',
                    kpiPeriod === 'monthly'
                      ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/20'
                      : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                  )}
                >
                  {kpiPeriod === 'monthly' ? 'Monthly' : 'Lifetime'}
                </button>
              </CardContent>
            </Card>

            <Card className="bg-card border border-border rounded-xl shadow-xs py-0">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
                  <span>Net Profit</span>
                  <Wallet className="h-4 w-4 text-primary" />
                </div>
                <div
                  className={cn(
                    'mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight',
                    activeFinancials.netProfit >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  )}
                >
                  <Counter value={activeFinancials.netProfit} prefix="₹" />
                </div>
                <div className="flex items-center gap-2 mt-2.5">
                  <span
                    className={cn(
                      'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border',
                      activeFinancials.netProfit >= 0
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                    )}
                  >
                    {activeFinancials.margin.toFixed(1)}% Margin
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        )
      })()}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 space-y-6 flex flex-col">
          <Card className="bg-card border border-border rounded-xl shadow-xs flex-1 flex flex-col overflow-hidden py-0 gap-0">
            <CardHeader className="px-5 py-3 border-b border-border flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base font-semibold text-foreground">
                Cashflow Forecast
              </CardTitle>
              <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1 border border-border">
                {['30', '60', '90'].map((range) => (
                  <Button
                    key={range}
                    type="button"
                    size="xs"
                    variant={forecastRange === range ? 'default' : 'ghost'}
                    onClick={() => setForecastRange(range)}
                  >
                    {range}D
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col p-3">
              <RevenueAreaChart range={forecastRange} />
            </CardContent>
          </Card>

          <Card className="bg-card border border-border rounded-xl shadow-xs flex-1 flex flex-col overflow-hidden py-0 gap-0">
            <CardHeader className="px-5 py-3 border-b border-border">
              <CardTitle className="text-base font-semibold text-foreground">
                Performance Trend
              </CardTitle>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col p-3">
              <IncomeExpenseBarChart initialData={performanceTrend} />
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-2 flex flex-col gap-6">
          <div className="flex-1 min-h-[300px]">
            <FinancialSchedule
              receivables={receivables}
              payables={payables}
              onUpdated={refreshDashboard}
            />
          </div>

          <div className="flex-1 min-h-[300px]">
            <UpcomingSection transactions={recentTransactions} />
          </div>
        </div>
      </div>

      {/* Payroll & Salary Slip Communication Center (Admin / HR only) */}
      <PayrollCommunicationsPanel />
    </div>
  )
}
