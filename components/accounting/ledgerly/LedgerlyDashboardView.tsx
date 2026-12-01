'use client'

import { useState, useEffect } from 'react'
import { TrendingUp, Activity, Wallet, Calendar as CalendarIcon } from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { CONTENT_SERVICES } from '@/lib/constants/project-services'
import { ServiceCategorySelector } from './ServiceCategorySelector'
import { Counter } from './Counter'
import { RevenueAreaChart } from './RevenueAreaChart'
import { IncomeExpenseBarChart } from './IncomeExpenseBarChart'
import { FinancialSchedule } from './FinancialSchedule'
import { UpcomingSection } from './UpcomingSection'
import { createIncomeAction, createExpenseAction } from '@/lib/actions/accounting'
import {
  getLedgerlyDashboardPayloadAction,
  type LedgerlyDashboardPayload,
} from '@/lib/actions/ledgerly-accounting'
import type { PaymentMethod } from '@/types/accounting'

interface LedgerlyDashboardViewProps {
  initialData: LedgerlyDashboardPayload
  userName?: string
}

const RESET_CATEGORY = CONTENT_SERVICES[0] as string

export function LedgerlyDashboardView({ initialData, userName }: LedgerlyDashboardViewProps) {
  const [payload, setPayload] = useState<LedgerlyDashboardPayload>(initialData)
  const [isAddTransactionOpen, setIsAddTransactionOpen] = useState(false)
  const [greeting, setGreeting] = useState('')
  const [currentDate, setCurrentDate] = useState('')
  const [forecastRange, setForecastRange] = useState('30')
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
      <div className="min-h-screen bg-transparent text-foreground font-sans space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight text-foreground min-h-[42px]">
              {greeting ? `${greeting}, ${userName || 'Founder'}.` : <span className="opacity-0">Loading...</span>}
            </h1>
            <div className="mt-2 flex items-center gap-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center justify-center h-8 w-8 rounded-full bg-primary/10 border border-border text-foreground">
                  <CalendarIcon size={14} />
                </div>
                <div className="flex flex-col justify-center">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground leading-none mb-0.5">Today</span>
                  <span className="text-xs font-bold text-foreground leading-none">{currentDate || '...'}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <Button
              type="button"
              onClick={() => setIsAddTransactionOpen(true)}
              className="rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm h-10 px-5 text-[13px] font-semibold border-0"
            >
              + Add Transaction
            </Button>

            <Dialog open={isAddTransactionOpen} onOpenChange={setIsAddTransactionOpen}>
              <DialogContent className="bg-card border border-border text-foreground sm:max-w-[500px] p-5 sm:p-6 gap-0 shadow-2xl">
                <DialogHeader className="pb-3 sm:pb-4 border-b border-border bg-transparent">
                  <div>
                    <DialogTitle className="text-[17px] font-bold text-foreground tracking-tight flex items-center gap-2">
                      <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center border border-border">
                        <Wallet size={12} className="text-foreground" />
                      </div>
                      New Entry
                    </DialogTitle>
                    <p className="text-[11px] text-muted-foreground font-medium mt-0.5 ml-8">
                      Record income or an expense
                    </p>
                  </div>
                </DialogHeader>

                <form onSubmit={handleAddTransaction} className="space-y-4 pt-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="type" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Nature
                      </Label>
                      <Select
                        value={formData.type}
                        onValueChange={(val) => {
                          if (!val) return
                          const newType = val as 'income' | 'expense'
                          const newStatus = newType === 'income' ? 'RECEIVED' : 'PAID'
                          setFormData({ ...formData, type: newType, status: newStatus })
                        }}
                      >
                        <SelectTrigger className="bg-muted/40 border-border h-10 text-foreground w-full focus:ring-ring/20">
                          <SelectValue>
                            {formData.type === 'income' ? 'Income Entry' : 'Expense Entry'}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent className="bg-popover border-border text-popover-foreground z-[200]">
                          <SelectItem value="income">Income Entry</SelectItem>
                          <SelectItem value="expense">Expense Entry</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="amount" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Amount (₹)
                      </Label>
                      <Input
                        id="amount"
                        type="number"
                        placeholder="0.00"
                        className="bg-muted/40 border-border h-10 text-foreground focus-visible:ring-ring/20 font-mono"
                        value={formData.amount}
                        onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="desc" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {formData.type === 'income' ? 'Client & Description' : 'Vendor & Description'}
                    </Label>
                    <div className="space-y-2.5">
                      {formData.type === 'income' && (
                        <Select
                          value={formData.client_id || ''}
                          onValueChange={(val) => {
                            if (!val) return
                            const found = clients.find((c) => c.id === val)
                            setFormData({
                              ...formData,
                              client_id: val,
                              client_name: found?.name || '',
                            })
                          }}
                        >
                          <SelectTrigger className="bg-muted/40 border-border h-10 text-foreground w-full">
                            <SelectValue placeholder="Select client">
                              {clients.find((c) => c.id === formData.client_id)?.name || 'Select client'}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent className="bg-popover border-border text-popover-foreground z-[200]">
                            {clients.length === 0 ? (
                              <div className="px-3 py-2 text-xs text-muted-foreground">No clients found</div>
                            ) : (
                              clients.map((c) => (
                                <SelectItem key={c.id} value={c.id}>
                                  {c.name}
                                </SelectItem>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                      )}
                      <Input
                        id="desc"
                        placeholder={
                          formData.type === 'income'
                            ? 'Project details (e.g. Website Redesign)'
                            : 'e.g. Server Costs'
                        }
                        className="bg-muted/40 border-border h-10 text-foreground focus-visible:ring-ring/20"
                        value={formData.description}
                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      />
                    </div>
                  </div>

                  {formData.type === 'income' ? (
                    <ServiceCategorySelector
                      value={formData.category}
                      onChange={(val) => setFormData({ ...formData, category: val })}
                      showLabels
                      className="gap-4"
                    />
                  ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="category" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Category
                      </Label>
                      <Input
                        id="category"
                        placeholder="General"
                        className="bg-muted/40 border-border h-10 text-foreground focus-visible:ring-ring/20"
                        value={formData.category}
                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Date</Label>
                      <DatePicker
                        value={formData.date}
                        onChange={(d) => d && setFormData({ ...formData, date: d })}
                        className="bg-muted/40 border-border h-10 text-foreground"
                        contentClassName="z-[220]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="method" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Payment Via
                      </Label>
                      <Select
                        value={formData.paymentMethod}
                        onValueChange={(val) =>
                          val && setFormData({ ...formData, paymentMethod: val as PaymentMethod })
                        }
                      >
                        <SelectTrigger className="bg-muted/40 border-border h-10 text-foreground w-full focus:ring-ring/20">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-popover border-border text-popover-foreground z-[200]">
                          <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                          <SelectItem value="Credit Card">Credit Card</SelectItem>
                          <SelectItem value="UPI">UPI</SelectItem>
                          <SelectItem value="Cash">Cash</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="status" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Status
                      </Label>
                      <Select
                        value={formData.status}
                        onValueChange={(val) => val && setFormData({ ...formData, status: val })}
                      >
                        <SelectTrigger
                          className={cn(
                            'bg-muted/40 border-border h-10 w-full focus:ring-ring/20',
                            formData.status === 'PENDING' || formData.status === 'UNPAID'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          )}
                        >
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
                        <SelectContent className="bg-popover border-border text-popover-foreground z-[200]">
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

                  <div className="flex items-center justify-center gap-3 pt-4 border-t border-border">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsAddTransactionOpen(false)}
                      className="h-10 px-6 rounded-lg border-border bg-muted/40 text-foreground hover:bg-muted font-medium"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={isSubmitting}
                      className="h-10 px-7 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-sm"
                    >
                      {isSubmitting ? 'Saving...' : 'Save Entry'}
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </header>

        {/* Top 3 KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="border border-border shadow-sm dark:shadow-2xl bg-card rounded-3xl p-6 relative overflow-hidden group hover:bg-card">
            <div className="absolute top-0 right-0 p-6 opacity-10">
              <TrendingUp size={80} className="text-foreground" />
            </div>
            <div className="flex flex-col relative z-10">
              <h3 className="text-[14px] font-medium text-muted-foreground uppercase tracking-wider mb-2">
                Total Revenue
              </h3>
              <div className="text-[42px] font-bold tracking-tight mb-2 text-foreground">
                <Counter value={financials.revenue} prefix="₹" />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-6 px-2 rounded-full bg-primary/10 border border-border flex items-center justify-center">
                  <span className="text-[11px] font-bold text-foreground">Inferred from Income</span>
                </div>
              </div>
            </div>
          </Card>

          <Card className="border border-border shadow-sm dark:shadow-2xl bg-card rounded-3xl p-6 relative overflow-hidden group hover:bg-card">
            <div className="absolute top-0 right-0 p-6 opacity-10">
              <Activity size={80} className="text-muted-foreground" />
            </div>
            <div className="flex flex-col relative z-10">
              <h3 className="text-[14px] font-medium text-muted-foreground uppercase tracking-wider mb-2">
                Total Expenses
              </h3>
              <div className="text-[42px] font-bold text-foreground tracking-tight mb-2">
                <Counter value={financials.expenses} prefix="₹" />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-6 px-2 rounded-full bg-muted border border-border flex items-center justify-center">
                  <span className="text-[11px] font-bold text-muted-foreground font-mono">Real-time</span>
                </div>
              </div>
            </div>
          </Card>

          <Card className="border border-border shadow-sm dark:shadow-2xl bg-card rounded-3xl p-6 relative overflow-hidden group hover:bg-card">
            <div className="absolute top-0 right-0 p-6 opacity-10">
              <Wallet size={80} className="text-foreground" />
            </div>
            <div className="flex flex-col relative z-10">
              <h3 className="text-[14px] font-medium text-muted-foreground uppercase tracking-wider mb-2">
                Net Profit
              </h3>
              <div
                className={cn(
                  'text-[42px] font-bold tracking-tight mb-2',
                  financials.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                )}
              >
                <Counter value={financials.netProfit} prefix="₹" />
              </div>
              <div className="flex items-center gap-2">
                <div
                  className={cn(
                    'h-6 px-2 rounded-full border flex items-center justify-center',
                    financials.netProfit >= 0
                      ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                      : 'bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400'
                  )}
                >
                  <span className="text-[11px] font-bold">{financials.margin.toFixed(1)}% Margin</span>
                </div>
              </div>
            </div>
          </Card>
        </div>

        {/* Main Content Grid (Charts Left, Schedule + Recent Transactions Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 h-auto min-h-[500px]">
          <div className="lg:col-span-3 space-y-6 flex flex-col">
            <Card className="border border-border shadow-sm dark:shadow-2xl bg-card rounded-3xl flex-1 flex flex-col relative overflow-hidden min-h-[350px] group hover:bg-card">
              <div className="p-6 flex justify-between items-center border-b border-border z-10">
                <h3 className="text-[18px] font-semibold text-foreground">Cashflow Forecast</h3>
                <div className="flex bg-muted rounded-lg p-1 border border-border">
                  {['30', '60', '90'].map((range) => (
                    <button
                      type="button"
                      key={range}
                      onClick={() => setForecastRange(range)}
                      className={cn(
                        'px-3 py-1 text-[10px] font-bold rounded-md transition-all duration-200',
                        forecastRange === range
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {range}D
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex-1 w-full min-h-0">
                <RevenueAreaChart range={forecastRange} />
              </div>
            </Card>

            <Card className="border border-border shadow-sm dark:shadow-2xl bg-card rounded-3xl flex-1 flex flex-col min-h-[300px] group hover:bg-card overflow-hidden">
              <div className="p-6 flex justify-between items-center border-b border-border z-10">
                <h3 className="text-[18px] font-semibold text-foreground">Performance Trend</h3>
              </div>
              <div className="flex-1 w-full min-h-0 bg-card">
                <IncomeExpenseBarChart initialData={performanceTrend} />
              </div>
            </Card>
          </div>

          <div className="lg:col-span-2 h-full flex flex-col gap-6">
            <div className="flex-1 min-h-[300px]">
              <FinancialSchedule
                receivables={receivables}
                payables={payables}
                onUpdated={refreshDashboard}
              />
            </div>

            <div className="flex-1 min-h-[300px] flex flex-col bg-card border border-border rounded-3xl overflow-hidden shadow-sm dark:shadow-2xl">
              <div className="flex-1 overflow-y-auto">
                <UpcomingSection transactions={recentTransactions} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
