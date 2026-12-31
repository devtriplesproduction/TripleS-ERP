'use client'

import { useState, useEffect } from 'react'
import { Download, PieChart, TrendingUp, Calendar, BarChart3 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ExpensePieChart } from './ExpensePieChart'
import { NetProfitLineChart } from './NetProfitLineChart'
import { CashflowRunway } from './CashflowRunway'
import { OutstandingTracker } from './OutstandingTracker'
import { ProfitMarginTrend } from './ProfitMarginTrend'
import { SourceBreakdown } from './SourceBreakdown'
import { generateMonthlyStatementPDF } from '@/lib/utils/accounting-pdf-generator'
import {
  getLedgerlyReportsDataAction,
  type LedgerlyReportPayload,
} from '@/lib/actions/ledgerly-accounting'

interface LedgerlyReportsViewProps {
  initialData: LedgerlyReportPayload
}

const RANGE_LABELS: Record<'12m' | '6m' | '3m' | 'ytd', string> = {
  '12m': 'Last 12 Months',
  '6m': 'Last 6 Months',
  '3m': 'Last 90 Days',
  ytd: 'This Fiscal Year',
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export function LedgerlyReportsView({ initialData }: LedgerlyReportsViewProps) {
  const now = new Date()
  const [data, setData] = useState<LedgerlyReportPayload>(initialData)
  const [dateRange, setDateRange] = useState<'12m' | '6m' | '3m' | 'ytd'>('12m')
  const [loading, setLoading] = useState(false)
  const [statementYear, setStatementYear] = useState<string>(String(now.getFullYear()))
  const [statementMonth, setStatementMonth] = useState<string>(String(now.getMonth() + 1).padStart(2, '0'))

  const yearOptions = Array.from({ length: 5 }, (_, i) => String(now.getFullYear() - i))

  const handleDownloadStatementPDF = (type: 'pnl' | 'income' | 'expense') => {
    const prefix = `${statementYear}-${statementMonth}`
    const monthLabel = MONTH_NAMES[Math.max(0, Number(statementMonth) - 1)] || 'Month'

    const incomeRows = data.rawIncome
      .filter((i) => String(i.date || '').startsWith(prefix))
      .map((i) => ({
        date: i.date,
        label: i.client_name || i.category || 'Income',
        category: i.category || 'Income',
        status: i.status || 'Received',
        amount: Number(i.amount || 0),
      }))

    const expenseRows = data.rawExpenses
      .filter((e) => String(e.date || '').startsWith(prefix))
      .map((e) => ({
        date: e.date,
        label: e.category || 'Expense',
        category: e.category || 'Expense',
        status: e.status || 'Paid',
        amount: Number(e.amount || 0),
      }))

    const doc = generateMonthlyStatementPDF({
      type,
      year: Number(statementYear),
      monthLabel,
      incomeRows,
      expenseRows,
    })

    const fileSlug =
      type === 'pnl' ? 'PL-Statement' : type === 'income' ? 'Income-Report' : 'Expense-Report'
    doc.save(`${fileSlug}-${monthLabel}-${statementYear}.pdf`)
    toast.success(`Downloaded ${fileSlug.replace('-', ' ')} (${monthLabel} ${statementYear})`)
  }

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      const res = await getLedgerlyReportsDataAction(dateRange)
      if (active && res.success && res.data) {
        setData(res.data)
      }
      if (active) setLoading(false)
    }
    load()
    return () => {
      active = false
    }
  }, [dateRange])

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Financial statements, P&L breakdown, and deep-dive insights."
        icon={BarChart3}
        actions={
          <Select
            value={dateRange}
            onValueChange={(val) => val && setDateRange(val as '12m' | '6m' | '3m' | 'ytd')}
          >
            <SelectTrigger className="w-full sm:w-[175px] h-9 text-xs font-medium">
              <Calendar className="mr-2 h-3.5 w-3.5 text-primary" />
              <SelectValue>{RANGE_LABELS[dateRange]}</SelectValue>
            </SelectTrigger>
            <SelectContent className="z-[200]">
              <SelectItem value="12m" className="text-xs">
                Last 12 Months
              </SelectItem>
              <SelectItem value="6m" className="text-xs">
                Last 6 Months
              </SelectItem>
              <SelectItem value="3m" className="text-xs">
                Last 90 Days
              </SelectItem>
              <SelectItem value="ytd" className="text-xs">
                This Fiscal Year
              </SelectItem>
            </SelectContent>
          </Select>
        }
      />

      {/* Core KPI Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        <Card className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          <CardHeader className="px-4 py-3 sm:px-5 sm:py-4 border-b border-border">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <PieChart size={16} className="text-primary" /> Expense Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="min-h-[280px] sm:h-[300px] w-full p-3.5 sm:p-5">
            {loading ? (
              <div className="flex items-center justify-center h-full text-muted-foreground text-xs">
                Loading data...
              </div>
            ) : (
              <ExpensePieChart data={data.expenseData} />
            )}
          </CardContent>
        </Card>

        <Card className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          <CardHeader className="px-4 py-3 sm:px-5 sm:py-4 border-b border-border">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <TrendingUp size={16} className="text-primary" /> Net Profit Trend
            </CardTitle>
          </CardHeader>
          <CardContent className="min-h-[280px] sm:h-[300px] w-full p-3.5 sm:p-5">
            {loading ? (
              <div className="flex items-center justify-center h-full text-muted-foreground text-xs">
                Loading data...
              </div>
            ) : (
              <NetProfitLineChart data={data.profitData} />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Advanced Analytics Section */}
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <div className="h-px bg-border flex-1" />
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Business Intelligence
          </span>
          <div className="h-px bg-border flex-1" />
        </div>

        {loading ? (
          <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">
            Loading analytics...
          </div>
        ) : (
          <>
            <CashflowRunway
              income={data.rawIncome}
              expenses={data.rawExpenses}
              totalLiquidity={data.totalLiquidity}
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <OutstandingTracker income={data.rawIncome} />
              <ProfitMarginTrend income={data.rawIncome} expenses={data.rawExpenses} />
            </div>

            <SourceBreakdown data={data.rawIncome} />
          </>
        )}
      </div>

      {/* Download Financial Statements */}
      <Card className="bg-card border border-border rounded-xl shadow-xs py-0 gap-0">
        <CardHeader className="px-4 py-4 sm:px-6 sm:py-5 border-b border-border">
          <CardTitle className="text-base font-semibold text-foreground">
            Download Financial Statements
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Generate and download monthly financial reports
          </p>
        </CardHeader>
        <CardContent className="p-4 sm:p-6 space-y-4 sm:space-y-5">
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Select Year</span>
              <Select value={statementYear} onValueChange={(v) => v && setStatementYear(v)}>
                <SelectTrigger className="w-full h-10">
                  <SelectValue placeholder="Select year" />
                </SelectTrigger>
                <SelectContent className="z-[200]">
                  {yearOptions.map((y) => (
                    <SelectItem key={y} value={y}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Select Month</span>
              <Select value={statementMonth} onValueChange={(v) => v && setStatementMonth(v)}>
                <SelectTrigger className="w-full h-10">
                  <SelectValue placeholder="Select month">
                    {MONTH_NAMES[Math.max(0, Number(statementMonth) - 1)]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="z-[200]">
                  {MONTH_NAMES.map((name, idx) => (
                    <SelectItem key={name} value={String(idx + 1).padStart(2, '0')}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            {[
              {
                key: 'pnl' as const,
                title: 'P&L Statement',
                description: 'Income vs Expenses breakdown with net profit',
                icon: TrendingUp,
                iconWrap: 'bg-orange-500/15 text-orange-700 dark:text-orange-400',
                badge: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-400',
                btn: 'bg-orange-500 hover:bg-orange-600 text-white',
              },
              {
                key: 'income' as const,
                title: 'Income Report',
                description: 'Detailed income transactions and receivables',
                icon: TrendingUp,
                iconWrap: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
                badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
                btn: 'bg-emerald-500 hover:bg-emerald-600 text-white',
              },
              {
                key: 'expense' as const,
                title: 'Expense Report',
                description: 'Complete expense audit with categories',
                icon: PieChart,
                iconWrap: 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
                badge: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400',
                btn: 'bg-rose-500 hover:bg-rose-600 text-white',
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.key}
                  className="flex flex-col justify-between rounded-xl border border-border bg-muted/20 p-4 sm:p-5 gap-3 sm:gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className={cn('h-9 w-9 rounded-full flex items-center justify-center', item.iconWrap)}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                          item.badge
                        )}
                      >
                        PDF
                      </span>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                      <p className="text-xs text-muted-foreground mt-1">{item.description}</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    className={cn('w-full font-semibold', item.btn)}
                    onClick={() => handleDownloadStatementPDF(item.key)}
                  >
                    <Download className="h-4 w-4" />
                    Download
                  </Button>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
