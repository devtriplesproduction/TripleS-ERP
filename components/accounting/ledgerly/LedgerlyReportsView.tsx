'use client'

import { useState, useEffect } from 'react'
import { Download, PieChart, TrendingUp, Calendar, BarChart3 } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ExpensePieChart } from './ExpensePieChart'
import { NetProfitLineChart } from './NetProfitLineChart'
import { CashflowRunway } from './CashflowRunway'
import { OutstandingTracker } from './OutstandingTracker'
import { ProfitMarginTrend } from './ProfitMarginTrend'
import { SourceBreakdown } from './SourceBreakdown'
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

export function LedgerlyReportsView({ initialData }: LedgerlyReportsViewProps) {
  const [data, setData] = useState<LedgerlyReportPayload>(initialData)
  const [dateRange, setDateRange] = useState<'12m' | '6m' | '3m' | 'ytd'>('12m')
  const [loading, setLoading] = useState(false)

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

  const handleDownloadCSV = (reportName: string) => {
    const rows: string[][] = [['Type', 'Date', 'Category / Client', 'Status', 'Amount (INR)']]
    data.rawIncome.forEach((i) => {
      rows.push(['Income', i.date, `${i.client_name} (${i.category})`, i.status, i.amount.toString()])
    })
    data.rawExpenses.forEach((e) => {
      rows.push(['Expense', e.date, e.category, e.status, e.amount.toString()])
    })

    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${reportName.toLowerCase().replace(/\s+/g, '-')}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Downloaded ${reportName}`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Financial statements, P&L breakdown, and deep-dive insights."
        icon={BarChart3}
        actions={
          <Select
            value={dateRange}
            onValueChange={(val) => val && setDateRange(val as '12m' | '6m' | '3m' | 'ytd')}
          >
            <SelectTrigger className="w-[175px] h-9 text-xs font-medium">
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
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          <CardHeader className="px-5 py-4 border-b border-border">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <PieChart size={16} className="text-primary" /> Expense Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="h-[300px] w-full p-5">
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
          <CardHeader className="px-5 py-4 border-b border-border">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <TrendingUp size={16} className="text-primary" /> Net Profit Trend
            </CardTitle>
          </CardHeader>
          <CardContent className="h-[300px] w-full p-5">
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

      {/* Statements Table */}
      <Card className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <CardHeader className="px-5 py-4 border-b border-border">
          <CardTitle className="text-base font-semibold text-foreground">Available Statements</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-border">
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground pl-6">
                  Report Name
                </TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Period
                </TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Format
                </TableHead>
                <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground pr-6">
                  Action
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                { name: `P&L Statement (${RANGE_LABELS[dateRange]})`, period: RANGE_LABELS[dateRange] },
                { name: `Cashflow & Burn Summary (${RANGE_LABELS[dateRange]})`, period: RANGE_LABELS[dateRange] },
                { name: `Revenue & Expense Ledger (${RANGE_LABELS[dateRange]})`, period: RANGE_LABELS[dateRange] },
              ].map((rep) => (
                <TableRow key={rep.name} className="border-border hover:bg-muted/30">
                  <TableCell className="font-semibold text-foreground flex items-center gap-3 pl-6">
                    <div className="h-8 w-8 rounded-md bg-primary/10 flex items-center justify-center text-primary font-bold text-xs">
                      CSV
                    </div>
                    {rep.name}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">{rep.period}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">CSV Export</TableCell>
                  <TableCell className="text-right pr-6">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => handleDownloadCSV(rep.name)}
                    >
                      <Download size={16} />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
