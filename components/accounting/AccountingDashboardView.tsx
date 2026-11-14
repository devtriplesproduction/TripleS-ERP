'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { cn, formatCurrency } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import {
  Calendar,
  Plus,
  TrendingUp,
  Activity,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  X,
  ChevronsUpDown,
  ChevronDown,
  Check,
} from 'lucide-react'
import { AccountingDashboardData } from '@/types/accounting'
import { AccountingNavTabs } from './AccountingNavTabs'
import { PerformanceTrendChart } from './PerformanceTrendChart'
import { createIncomeAction, createExpenseAction } from '@/lib/actions/accounting'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { toast } from 'sonner'

interface AccountingDashboardViewProps {
  data: AccountingDashboardData
  existingClients: { id: string; name: string }[]
}

const SERVICE_CATEGORIES = [
  'Software Development',
  'Digital Marketing',
  'Hosting & Website Maintaince',
  'SEO Services',
  'Social Media Marketing',
  'Google Ads / PPC',
  'Meta Ads Management',
  'Content Marketing',
  'Graphic Design',
  'Video / Creative Services',
  'Consulting',
  'Retainer Services',
  'Other Income',
] as const

const EXPENSE_CATEGORIES = [
  'Variable Cost',
  'Fixed Cost',
  'Office Rent',
  'Employee Salaries',
  'Software & Subscriptions',
  'Advertising & Marketing',
  'Hosting & Domain',
  'Internet & Telephone',
  'Professional Services',
  'Utilities',
  'Other Expenses',
] as const

const PAYMENT_METHODS = [
  'Bank Transfer',
  'Cash',
  'UPI',
  'Credit Card',
  'Debit Card',
  'Cheque',
] as const

export function AccountingDashboardView({
  data,
  existingClients = [],
}: AccountingDashboardViewProps) {
  // Add Transaction Modal State
  const [isNewEntryOpen, setIsNewEntryOpen] = useState(false)

  // Forecast filter
  const [forecastDays, setForecastDays] = useState<'30D' | '60D' | '90D'>('30D')

  // Expecting vs Upcoming Bills Tab
  const [activeBillTab, setActiveBillTab] = useState<'expecting' | 'upcoming'>('expecting')

  // Form State for "New Entry"
  const [nature, setNature] = useState<'Income Entry' | 'Expense Entry'>('Income Entry')
  const [amount, setAmount] = useState('')
  const [clientOrMerchant, setClientOrMerchant] = useState('')
  const [projectDetails, setProjectDetails] = useState('')
  const [category, setCategory] = useState('')
  const [entryDate, setEntryDate] = useState('2026-11-10')
  const [paymentVia, setPaymentVia] = useState('Bank Transfer')
  const [entryStatus, setEntryStatus] = useState('Received (Full)')

  // Form Dropdown UI states
  const [isNatureOpen, setIsNatureOpen] = useState(false)
  const [isClientOpen, setIsClientOpen] = useState(false)
  const [isCategoryOpen, setIsCategoryOpen] = useState(false)
  const [isPaymentViaOpen, setIsPaymentViaOpen] = useState(false)
  const [isStatusOpen, setIsStatusOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  // Display calculations
  const totalRevenue = data.totalIncome > 0 ? data.totalIncome : 1818829
  const totalExpenses = data.totalExpenses > 0 ? data.totalExpenses : 1280959
  const netProfit = totalRevenue - totalExpenses
  const marginPct = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(1) : '29.6'

  // Dynamic Cashflow Forecast Models for 30D, 60D, and 90D horizons
  const currentForecast = useMemo(() => {
    switch (forecastDays) {
      case '60D':
        return {
          horizonLabel: 'Next 60 Days',
          projectedInflow: totalRevenue > 0 ? Math.round(totalRevenue * 0.48) : 890000,
          projectedOutflow: totalExpenses > 0 ? Math.round(totalExpenses * 0.42) : 540000,
          netProjection:
            (totalRevenue > 0 ? Math.round(totalRevenue * 0.48) : 890000) -
            (totalExpenses > 0 ? Math.round(totalExpenses * 0.42) : 540000),
          peakDate: 'Dec 22',
          areaPath:
            'M 0 165 C 60 160, 110 95, 160 90 C 210 85, 250 145, 300 135 C 360 120, 390 30, 420 35 C 460 45, 480 120, 500 165 Z',
          linePath:
            'M 0 165 C 60 160, 110 95, 160 90 C 210 85, 250 145, 300 135 C 360 120, 390 30, 420 35 C 460 45, 480 120, 500 165',
          peakX: 420,
          peakY: 35,
          timeline: ['Today', 'Nov 25', 'Dec 10', 'Dec 25', 'Jan 09 (60D)'],
        }
      case '90D':
        return {
          horizonLabel: 'Next 90 Days',
          projectedInflow: totalRevenue > 0 ? Math.round(totalRevenue * 0.76) : 1385000,
          projectedOutflow: totalExpenses > 0 ? Math.round(totalExpenses * 0.64) : 820000,
          netProjection:
            (totalRevenue > 0 ? Math.round(totalRevenue * 0.76) : 1385000) -
            (totalExpenses > 0 ? Math.round(totalExpenses * 0.64) : 820000),
          peakDate: 'Jan 28',
          areaPath:
            'M 0 165 C 50 155, 90 110, 140 105 C 190 100, 230 135, 275 115 C 330 90, 380 50, 440 25 C 465 15, 485 80, 500 165 Z',
          linePath:
            'M 0 165 C 50 155, 90 110, 140 105 C 190 100, 230 135, 275 115 C 330 90, 380 50, 440 25 C 465 15, 485 80, 500 165',
          peakX: 440,
          peakY: 25,
          timeline: ['Today', 'Dec 05', 'Dec 31', 'Jan 25', 'Feb 08 (90D)'],
        }
      case '30D':
      default:
        return {
          horizonLabel: 'Next 30 Days',
          projectedInflow: totalRevenue > 0 ? Math.round(totalRevenue * 0.23) : 425000,
          projectedOutflow: totalExpenses > 0 ? Math.round(totalExpenses * 0.21) : 268000,
          netProjection:
            (totalRevenue > 0 ? Math.round(totalRevenue * 0.23) : 425000) -
            (totalExpenses > 0 ? Math.round(totalExpenses * 0.21) : 268000),
          peakDate: 'Nov 28',
          areaPath:
            'M 0 165 C 100 165, 180 165, 260 150 C 330 135, 360 40, 395 50 C 430 60, 460 140, 500 165 Z',
          linePath:
            'M 0 165 C 100 165, 180 165, 260 150 C 330 135, 360 40, 395 50 C 430 60, 460 140, 500 165',
          peakX: 395,
          peakY: 50,
          timeline: ['Today', 'Nov 18', 'Nov 28', 'Dec 05', 'Dec 10 (30D)'],
        }
    }
  }, [forecastDays, totalRevenue, totalExpenses])

  // Sample items for Expecting & Upcoming Bills matching screenshot
  const expectingItems = [
    {
      id: 'exp-1',
      title: 'Unknown',
      plan: 'RX Hiring Hosting Plan - Full Payment',
      dueDate: 'Due 10/31/2025',
      overdue: true,
      amount: '+₹533',
    },
    {
      id: 'exp-2',
      title: 'Unknown',
      plan: 'RX Hiring Hosting Plan - Full Payment',
      dueDate: 'Due 11/30/2025',
      overdue: true,
      amount: '+₹533',
    },
    {
      id: 'exp-3',
      title: 'Unknown',
      plan: 'Jaipur Charges',
      dueDate: 'Due 12/15/2025',
      overdue: false,
      amount: '+₹4,000',
    },
    {
      id: 'exp-4',
      title: 'Indictrans',
      plan: 'SEO Monthly Milestone Retainer',
      dueDate: 'Due 11/15/2026',
      overdue: false,
      amount: '+₹15,650',
    },
  ]

  const upcomingBills = [
    {
      id: 'bill-1',
      title: 'AWS Cloud Services',
      plan: 'Server Infrastructure & Storage',
      dueDate: 'Due 11/18/2026',
      overdue: false,
      amount: '-₹18,450',
    },
    {
      id: 'bill-2',
      title: 'Office Space HQ',
      plan: 'Monthly Coworking Rent & Utilities',
      dueDate: 'Due 11/20/2026',
      overdue: false,
      amount: '-₹45,000',
    },
    {
      id: 'bill-3',
      title: 'Google Workspace',
      plan: 'Corporate Email & Cloud Storage',
      dueDate: 'Due 11/25/2026',
      overdue: false,
      amount: '-₹6,200',
    },
  ]

  // Recent Transactions matching screenshot
  const recentTransactionsList = [
    {
      id: 'tx-1',
      name: 'Software Milestone 6',
      dateInfo: 'Nov 06 · Income',
      amount: '+₹25,000',
      type: 'income',
    },
    {
      id: 'tx-2',
      name: 'Suansh Salary',
      dateInfo: 'Nov 05 · Expense',
      amount: '-₹19,800',
      type: 'expense',
    },
    {
      id: 'tx-3',
      name: 'SEO 25 Oct to 25 Nov',
      dateInfo: 'Nov 04 · Income',
      amount: '+₹15,650',
      type: 'income',
    },
    {
      id: 'tx-4',
      name: 'Software Milestone 3',
      dateInfo: 'Nov 04 · Income',
      amount: '+₹40,000',
      type: 'income',
    },
    {
      id: 'tx-5',
      name: 'Justdial Marketing',
      dateInfo: 'Nov 03 · Expense',
      amount: '-₹8,500',
      type: 'expense',
    },
  ]

  // Handle Form Submit
  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault()

    const parsedAmount = parseFloat(amount)
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error('Please enter a valid amount greater than 0.')
      return
    }

    if (!clientOrMerchant.trim()) {
      toast.error(nature === 'Income Entry' ? 'Please enter or select a client.' : 'Please enter a merchant / payee.')
      return
    }

    setLoading(true)

    try {
      if (nature === 'Income Entry') {
        const res = await createIncomeAction({
          customer_name: clientOrMerchant.trim(),
          amount: parsedAmount,
          income_date: entryDate,
          campaign_project: projectDetails.trim() || undefined,
          description: projectDetails.trim() || undefined,
          category: category || 'Software Development',
          payment_method: (paymentVia as any) || 'Bank Transfer',
          status: entryStatus.includes('Received') ? 'Received' : 'Pending',
          tax_type: 'No Tax',
          received_amount: parsedAmount,
        })

        if (res.success) {
          toast.success('Income entry recorded successfully!')
          setIsNewEntryOpen(false)
          window.location.reload()
        } else {
          toast.error(res.error || 'Failed to record income entry.')
        }
      } else {
        const res = await createExpenseAction({
          vendor_payee: clientOrMerchant.trim(),
          amount: parsedAmount,
          expense_date: entryDate,
          campaign_project: projectDetails.trim() || undefined,
          description: projectDetails.trim() || undefined,
          category: category || 'Variable Cost',
          payment_method: (paymentVia as any) || 'Bank Transfer',
          status: entryStatus.includes('Paid') ? 'Paid' : 'Pending',
          tax_type: 'No Tax',
          paid_amount: parsedAmount,
        })

        if (res.success) {
          toast.success('Expense entry recorded successfully!')
          setIsNewEntryOpen(false)
          window.location.reload()
        } else {
          toast.error(res.error || 'Failed to record expense entry.')
        }
      }
    } catch (err: any) {
      toast.error(err.message || 'An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Page Header reusing common PageHeader and project font sizes/styles */}
      <PageHeader
        title="Accounting Dashboard"
        subtitle="Manage revenue streams, operational expenses, and cashflow overview."
        actions={
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => setIsNewEntryOpen(true)}
            className="rounded-md h-9 px-4 text-xs font-semibold"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            <span>Add Transaction</span>
          </Button>
        }
      />

      {/* Top Nav Tabs */}
      <AccountingNavTabs />

      {/* Top 3 KPI Cards - Matching project dashboard stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full">
        {/* TOTAL REVENUE */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all">
          <CardContent className="p-5 flex items-start justify-between">
            <div className="space-y-2 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Total Revenue
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-mono">
                {formatCurrency(totalRevenue)}
              </h3>
              <p className="text-xs text-muted-foreground">
                Inferred from Income
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-primary/10 text-primary shrink-0 border border-primary/20">
              <TrendingUp className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        {/* TOTAL EXPENSES */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all">
          <CardContent className="p-5 flex items-start justify-between">
            <div className="space-y-2 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Total Expenses
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-mono">
                {formatCurrency(totalExpenses)}
              </h3>
              <p className="text-xs text-muted-foreground">
                Real-time tracking
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-muted text-muted-foreground shrink-0 border border-border">
              <Activity className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        {/* NET PROFIT */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all">
          <CardContent className="p-5 flex items-start justify-between">
            <div className="space-y-2 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Net Profit
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-mono">
                {formatCurrency(netProfit)}
              </h3>
              <p className="text-xs text-muted-foreground">
                {marginPct}% Margin
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-500 shrink-0 border border-emerald-500/20">
              <Wallet className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Middle Row: Cashflow Forecast & Expecting/Upcoming Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Cashflow Forecast (7 Cols) */}
        <Card className="lg:col-span-7 border-border shadow-xs bg-card rounded-xl">
          <CardContent className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-500 shrink-0">
                  <TrendingUp className="w-4 h-4 text-orange-500" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Cashflow Forecast</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Projected liquidity for {currentForecast.horizonLabel}
                  </p>
                </div>
              </div>

              {/* 30D / 60D / 90D Square Toggle Tabs */}
              <div className="flex items-center bg-muted/60 p-1 rounded-lg border border-border self-start sm:self-auto gap-1">
                {(['30D', '60D', '90D'] as const).map((d) => {
                  const isActive = forecastDays === d
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setForecastDays(d)}
                      className={cn(
                        "h-7 px-3 text-xs font-semibold rounded-md transition-none cursor-pointer flex items-center justify-center",
                        isActive
                          ? "bg-orange-500 text-white shadow-xs font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {d}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Projected Summary KPIs for the chosen horizon */}
            <div className="grid grid-cols-3 gap-3 pt-1 w-full">
              <div className="bg-muted/30 border border-border/60 rounded-lg p-3">
                <span className="text-xs font-medium text-muted-foreground block">Projected Inflow</span>
                <span className="text-sm font-bold font-mono text-emerald-500 mt-0.5 block">
                  +{formatCurrency(currentForecast.projectedInflow)}
                </span>
              </div>
              <div className="bg-muted/30 border border-border/60 rounded-lg p-3">
                <span className="text-xs font-medium text-muted-foreground block">Projected Outflow</span>
                <span className="text-sm font-bold font-mono text-foreground mt-0.5 block">
                  -{formatCurrency(currentForecast.projectedOutflow)}
                </span>
              </div>
              <div className="bg-muted/30 border border-border/60 rounded-lg p-3">
                <span className="text-xs font-medium text-muted-foreground block">Net Forecast</span>
                <span className={cn(
                  "text-sm font-bold font-mono mt-0.5 block",
                  currentForecast.netProjection >= 0 ? "text-orange-500" : "text-destructive"
                )}>
                  {currentForecast.netProjection >= 0 ? '+' : ''}
                  {formatCurrency(currentForecast.netProjection)}
                </span>
              </div>
            </div>

            {/* Area Curve Chart SVG */}
            <div className="h-56 w-full flex flex-col justify-end relative pt-2">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 500 180" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="forecastGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f97316" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#f97316" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {/* Dashed Horizontal Grid Lines */}
                <line x1="0" y1="30" x2="500" y2="30" stroke="currentColor" className="text-border" strokeDasharray="3 3" />
                <line x1="0" y1="75" x2="500" y2="75" stroke="currentColor" className="text-border" strokeDasharray="3 3" />
                <line x1="0" y1="120" x2="500" y2="120" stroke="currentColor" className="text-border" strokeDasharray="3 3" />
                <line x1="0" y1="165" x2="500" y2="165" stroke="currentColor" className="text-border" />

                {/* Forecast Smooth Curve Area (Reactive to 30D / 60D / 90D) */}
                <path
                  d={currentForecast.areaPath}
                  fill="url(#forecastGrad)"
                  className="transition-all duration-300"
                />
                {/* Forecast Smooth Curve Line (Reactive to 30D / 60D / 90D) */}
                <path
                  d={currentForecast.linePath}
                  fill="none"
                  stroke="#f97316"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  className="transition-all duration-300"
                />

                {/* Peak Point Marker */}
                <circle
                  cx={currentForecast.peakX}
                  cy={currentForecast.peakY}
                  r="5"
                  stroke="#f97316"
                  strokeWidth="2.5"
                  className="fill-card transition-all duration-300"
                />
              </svg>

              {/* Dynamic Timeline Axis based on selected horizon */}
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground pt-3 px-1 border-t border-border/40">
                {currentForecast.timeline.map((dateStr, idx) => (
                  <span key={idx}>{dateStr}</span>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Expecting / Upcoming Bills (5 Cols) */}
        <Card className="lg:col-span-5 border-border shadow-xs bg-card rounded-xl">
          <CardContent className="p-5 space-y-4">
            {/* Tabs Header */}
            <div className="flex items-center gap-4 border-b border-border pb-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveBillTab('expecting')}
                className={`flex items-center gap-1.5 pb-2 border-b-2 transition-all cursor-pointer ${
                  activeBillTab === 'expecting'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>Expecting ({expectingItems.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveBillTab('upcoming')}
                className={`flex items-center gap-1.5 pb-2 border-b-2 transition-all cursor-pointer ${
                  activeBillTab === 'upcoming'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Upcoming Bills ({upcomingBills.length})</span>
              </button>
            </div>

            {/* Tab content list */}
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {(activeBillTab === 'expecting' ? expectingItems : upcomingBills).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-2.5 rounded-lg hover:bg-muted/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-7 h-7 rounded-md border border-border/80 flex items-center justify-center shrink-0 bg-muted/30">
                      <div className="w-2 h-2 rounded-xs bg-muted-foreground/60" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{item.title}</p>
                      <p className="text-xs text-muted-foreground truncate">{item.plan}</p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 ml-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <span className="text-xs text-muted-foreground">{item.dueDate}</span>
                      {item.overdue && (
                        <Badge variant="destructive" className="px-2 py-0.5 text-xs font-semibold uppercase tracking-wider rounded-md">
                          OVERDUE
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm font-bold font-mono text-foreground mt-0.5">{item.amount}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row: Performance Trend & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Performance Trend (7 Cols) */}
        <PerformanceTrendChart cardClassName="lg:col-span-7" />

        {/* Recent Transactions (5 Cols) */}
        <Card className="lg:col-span-5 border-border shadow-xs bg-card rounded-xl">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-base font-bold text-foreground">Recent Transactions</h3>
              <Link href="/accounting/income" className="text-xs text-muted-foreground hover:text-foreground">
                View All
              </Link>
            </div>

            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {recentTransactionsList.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between p-2.5 rounded-lg hover:bg-muted/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      {tx.type === 'income' ? (
                        <ArrowDownLeft className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{tx.name}</p>
                      <p className="text-xs text-muted-foreground">{tx.dateInfo}</p>
                    </div>
                  </div>

                  <span className="text-sm font-bold font-mono text-foreground shrink-0 ml-2">
                    {tx.amount}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* New Entry Modal matching Screenshot 3 */}
      {isNewEntryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div
            className="w-full max-w-[480px] bg-card border border-border text-card-foreground rounded-md shadow-2xl p-6 sm:p-7 relative animate-in fade-in zoom-in-95 duration-150"
            onClick={() => {
              setIsNatureOpen(false)
              setIsClientOpen(false)
              setIsCategoryOpen(false)
              setIsPaymentViaOpen(false)
              setIsStatusOpen(false)
            }}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                  <Wallet className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-foreground">New Entry</h2>
                  <p className="text-xs text-muted-foreground">Record income or an expense</p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setIsNewEntryOpen(false)}
                className="rounded-md text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <form onSubmit={handleSaveEntry} className="space-y-4">
              {/* Row 1: NATURE & AMOUNT */}
              <div className="grid grid-cols-2 gap-3.5">
                <div className="relative">
                  <Label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                    NATURE
                  </Label>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setIsNatureOpen(!isNatureOpen)
                    }}
                    className="w-full bg-input-bg border border-input rounded-md px-3 py-2 text-left text-sm flex items-center justify-between cursor-pointer"
                  >
                    <span className="text-foreground font-medium text-xs sm:text-sm">{nature}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>

                  {isNatureOpen && (
                    <div
                      className="absolute left-0 right-0 top-full mt-1 z-50 bg-popover border border-border rounded-md shadow-xl py-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {(['Income Entry', 'Expense Entry'] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            setNature(n)
                            setIsNatureOpen(false)
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-foreground hover:bg-muted cursor-pointer"
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <Label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                    AMOUNT (₹)
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="h-9 font-mono text-sm rounded-md"
                    required
                  />
                </div>
              </div>

              {/* Row 2: CLIENT & DESCRIPTION */}
              <div className="space-y-2">
                <Label className="block text-xs font-semibold uppercase tracking-wider">
                  {nature === 'Income Entry' ? 'CLIENT & DESCRIPTION' : 'MERCHANT & DESCRIPTION'}
                </Label>
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setIsClientOpen(!isClientOpen)
                    }}
                    className="w-full bg-input-bg border border-input rounded-md px-3 py-2 text-left text-sm flex items-center justify-between cursor-pointer"
                  >
                    <span className={clientOrMerchant ? 'text-foreground font-medium' : 'text-muted-foreground'}>
                      {clientOrMerchant || (nature === 'Income Entry' ? 'Select client...' : 'E.g. AWS, Office Rent')}
                    </span>
                    <ChevronsUpDown className="w-4 h-4 text-muted-foreground" />
                  </button>

                  {isClientOpen && (
                    <div
                      className="absolute left-0 right-0 top-full mt-1 z-50 bg-popover border border-border rounded-md shadow-xl py-1 max-h-48 overflow-y-auto"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="p-2 border-b border-border">
                        <Input
                          type="text"
                          placeholder={nature === 'Income Entry' ? 'Type custom client...' : 'Type custom merchant...'}
                          value={clientOrMerchant}
                          onChange={(e) => setClientOrMerchant(e.target.value)}
                          className="h-8 text-xs rounded-md"
                          autoFocus
                        />
                      </div>
                      {(nature === 'Income Entry'
                        ? ['Malee House', 'Constrotrait', 'Indictrans', 'Mukta Global Associates', ...existingClients.map((c) => c.name)]
                        : ['AWS Cloud', 'Office Space Hub', 'Google Workspace', 'Meta Ads', 'Upwork Contractors']
                      ).map((name) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => {
                            setClientOrMerchant(name)
                            setIsClientOpen(false)
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-foreground hover:bg-muted cursor-pointer"
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <Input
                  type="text"
                  placeholder="Project details (e.g. Website Redesign)"
                  value={projectDetails}
                  onChange={(e) => setProjectDetails(e.target.value)}
                  className="h-9 text-xs sm:text-sm rounded-md"
                />
              </div>

              {/* Row 3: CATEGORY & DATE */}
              <div className="grid grid-cols-2 gap-3.5">
                <div className="relative">
                  <Label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                    CATEGORY
                  </Label>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setIsCategoryOpen(!isCategoryOpen)
                    }}
                    className="w-full bg-input-bg border border-input rounded-md px-3 py-2 text-left text-sm flex items-center justify-between cursor-pointer"
                  >
                    <span className={category ? 'text-foreground font-medium text-xs sm:text-sm' : 'text-muted-foreground text-xs'}>
                      {category || 'Select category...'}
                    </span>
                    <ChevronsUpDown className="w-4 h-4 text-muted-foreground" />
                  </button>

                  {isCategoryOpen && (
                    <div
                      className="absolute left-0 right-0 top-full mt-1 z-50 bg-popover border border-border rounded-md shadow-xl py-1 max-h-48 overflow-y-auto"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {(nature === 'Income Entry' ? SERVICE_CATEGORIES : EXPENSE_CATEGORIES).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setCategory(cat)
                            setIsCategoryOpen(false)
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-foreground hover:bg-muted cursor-pointer"
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <Label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                    DATE
                  </Label>
                  <div className="relative flex items-center bg-input-bg border border-input rounded-md px-3 py-2">
                    <Calendar className="w-3.5 h-3.5 text-muted-foreground mr-2 shrink-0" />
                    <span className="text-xs text-foreground truncate select-none">{entryDate}</span>
                    <input
                      type="date"
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    />
                  </div>
                </div>
              </div>

              {/* Row 4: PAYMENT VIA & STATUS */}
              <div className="grid grid-cols-2 gap-3.5">
                <div className="relative">
                  <Label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                    PAYMENT VIA
                  </Label>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setIsPaymentViaOpen(!isPaymentViaOpen)
                    }}
                    className="w-full bg-input-bg border border-input rounded-md px-3 py-2 text-left text-sm flex items-center justify-between cursor-pointer"
                  >
                    <span className="text-foreground text-xs sm:text-sm">{paymentVia}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>

                  {isPaymentViaOpen && (
                    <div
                      className="absolute left-0 right-0 top-full mt-1 z-50 bg-popover border border-border rounded-md shadow-xl py-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <button
                          key={pm}
                          type="button"
                          onClick={() => {
                            setPaymentVia(pm)
                            setIsPaymentViaOpen(false)
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-foreground hover:bg-muted cursor-pointer"
                        >
                          {pm}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="relative">
                  <Label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                    STATUS
                  </Label>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setIsStatusOpen(!isStatusOpen)
                    }}
                    className="w-full bg-input-bg border border-input rounded-md px-3 py-2 text-left text-sm flex items-center justify-between cursor-pointer"
                  >
                    <span className="text-emerald-500 font-semibold text-xs sm:text-sm">{entryStatus}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>

                  {isStatusOpen && (
                    <div
                      className="absolute left-0 right-0 top-full mt-1 z-50 bg-popover border border-border rounded-md shadow-xl py-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {['Received (Full)', 'Paid (Full)', 'Pending'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            setEntryStatus(st)
                            setIsStatusOpen(false)
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-foreground hover:bg-muted cursor-pointer"
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer Actions - CENTERED SQUARE BUTTONS, NO COLOR HOVER SHIFT */}
              <div className="flex items-center justify-center gap-3 pt-4 border-t border-border mt-6">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsNewEntryOpen(false)}
                  disabled={loading}
                  className="rounded-md px-5 py-2 text-xs font-semibold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="default"
                  disabled={loading}
                  isLoading={loading}
                  className="rounded-md px-6 py-2 text-xs font-semibold shadow-xs"
                >
                  Save Entry
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
