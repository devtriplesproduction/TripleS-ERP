'use client'

import { useState } from 'react'
import Link from 'next/link'
import * as XLSX from 'xlsx'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  BarChart3,
  Download,
  ArrowLeft,
  CalendarClock,
  Trophy,
  AlertCircle,
  Loader2,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  SALES_CURRENCIES,
  type SalesLead,
  type SalesLeadQuote,
  type SalesOwnerOption,
  type SalesReportData,
} from '@/types/sales'
import { formatCurrencyAmount, getTodayISTDateString } from '@/lib/validations/sales'
import { getSalesReportDataAction } from '@/lib/actions/sales'
import { SalesStatusBadge } from './sales-badges'

dayjs.extend(utc)
dayjs.extend(timezone)

interface SalesReportsViewProps {
  initialReport: SalesReportData
  initialLeads: SalesLead[]
  initialQuotes: SalesLeadQuote[]
  owners: SalesOwnerOption[]
}

type DatePreset = 'all' | 'this_week' | 'this_month' | 'last_30_days' | 'custom'

export function SalesReportsView({
  initialReport,
  initialLeads,
  initialQuotes,
  owners,
}: SalesReportsViewProps) {
  const [report, setReport] = useState<SalesReportData>(initialReport)
  const [leads, setLeads] = useState<SalesLead[]>(initialLeads)
  const [quotes, setQuotes] = useState<SalesLeadQuote[]>(initialQuotes)
  const [preset, setPreset] = useState<DatePreset>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [ownerId, setOwnerId] = useState('all')
  const [loading, setLoading] = useState(false)

  const applyFilter = async (
    nextPreset: DatePreset,
    nextFrom: string,
    nextTo: string,
    nextOwner: string
  ) => {
    setLoading(true)
    try {
      const res = await getSalesReportDataAction({
        fromDate: nextPreset === 'all' ? null : nextFrom || null,
        toDate: nextPreset === 'all' ? null : nextTo || null,
        ownerId: nextOwner,
      })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to load report')
        return
      }
      setReport(res.data.report)
      setLeads(res.data.leads)
      setQuotes(res.data.quotes)
    } finally {
      setLoading(false)
    }
  }

  const handlePresetChange = (nextPreset: DatePreset) => {
    setPreset(nextPreset)
    const today = getTodayISTDateString()
    let f = ''
    let t = today

    if (nextPreset === 'this_week') {
      f = dayjs(today).startOf('week').format('YYYY-MM-DD')
    } else if (nextPreset === 'this_month') {
      f = dayjs(today).startOf('month').format('YYYY-MM-DD')
    } else if (nextPreset === 'last_30_days') {
      f = dayjs(today).subtract(30, 'day').format('YYYY-MM-DD')
    } else if (nextPreset === 'all') {
      f = ''
      t = ''
    } else {
      return
    }

    setFromDate(f)
    setToDate(t)
    applyFilter(nextPreset, f, t, ownerId)
  }

  const handleDownloadExcel = () => {
    const wb = XLSX.utils.book_new()

    // 1. Summary Sheet
    const summaryRows = [
      { Metric: 'Total Leads', Value: report.totalLeads },
      { Metric: 'Open Leads', Value: report.openLeads },
      { Metric: 'Won Deals', Value: report.wonCount },
      { Metric: 'Lost Deals', Value: report.lostCount },
      { Metric: 'Win Rate (%)', Value: `${report.winRate}%` },
      { Metric: 'Follow-ups Due Today', Value: report.followUpHealth.dueTodayCount },
      { Metric: 'Overdue Follow-ups', Value: report.followUpHealth.overdueCount },
      { Metric: '7-Day Inactive Leads', Value: report.followUpHealth.staleCount },
      ...SALES_CURRENCIES.map((c) => ({
        Metric: `${c} Won Value (${report.dealsByCurrency[c].wonCount} deals)`,
        Value: report.dealsByCurrency[c].wonValue,
      })),
      ...SALES_CURRENCIES.map((c) => ({
        Metric: `${c} Lost Value (${report.dealsByCurrency[c].lostCount} deals)`,
        Value: report.dealsByCurrency[c].lostValue,
      })),
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary')

    // 2. Leads Sheet
    const leadRows = leads.map((l) => ({
      'Lead Code': l.lead_code,
      Name: l.name,
      Business: l.business_name || '',
      Phone: l.contact_no || '',
      Email: l.email || '',
      Location: l.location,
      Requirements: l.requirements.join(', '),
      Source: l.source,
      Status: l.status,
      Owner: l.owner_name || '',
      'Next Follow-Up': l.next_follow_up_date || '',
      'Latest Quote': l.latest_quote_amount ?? '',
      'Quote Currency': l.latest_quote_currency || '',
      'Final Deal Value': l.final_deal_value ?? '',
      'Deal Currency': l.final_deal_currency || '',
      'Lost Reason': l.lost_reason || '',
      'Created At': l.created_at,
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(leadRows), 'Leads')

    // 3. Quotes Sheet
    const quoteRows = quotes.map((q) => ({
      'Lead ID': q.lead_id,
      Version: `v${q.version_number}`,
      Amount: q.amount,
      Currency: q.currency,
      Link: q.quote_link || '',
      Notes: q.notes || '',
      'Created By': q.created_by_name || '',
      'Created At': q.created_at,
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(quoteRows), 'Quotes')

    // 4. Lost Reasons Sheet
    const lostRows = report.lostReasons.map((lr) => ({
      'Lost Reason': lr.reason,
      Count: lr.count,
      'Share (%)': `${lr.sharePercent}%`,
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lostRows), 'Lost Reasons')

    XLSX.writeFile(wb, `TripleS-Sales-Report-${getTodayISTDateString()}.xlsx`)
    toast.success('Excel report downloaded')
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-24 sm:pb-10">
      <div className="flex items-center gap-2">
        <Link
          href="/sales"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Sales CRM
        </Link>
      </div>

      <PageHeader
        title="Sales Reports"
        icon={BarChart3}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={ownerId}
              onValueChange={(val) => {
                const nextOwner = val || 'all'
                setOwnerId(nextOwner)
                applyFilter(preset, fromDate, toDate, nextOwner)
              }}
            >
              <SelectTrigger className="h-9 text-xs w-40 rounded-lg" aria-label="Filter by Salesperson">
                <SelectValue>
                  {ownerId === 'all'
                    ? 'All Owners'
                    : owners.find((o) => o.id === ownerId)?.name || 'Owner'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Owners</SelectItem>
                {owners.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" size="sm" className="h-9" onClick={handleDownloadExcel}>
              <Download className="h-4 w-4 mr-1.5" />
              Download Excel (.xlsx)
            </Button>
          </div>
        }
      />

      {/* Filter Bar */}
      <Card className="glass-card py-0">
        <CardContent className="p-3 sm:p-3.5">
          <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-0.5 p-1 rounded-lg bg-muted/40 border border-border/60 shrink-0">
              {(
                [
                  { key: 'all', label: 'All Time' },
                  { key: 'this_week', label: 'This Week' },
                  { key: 'this_month', label: 'This Month' },
                  { key: 'last_30_days', label: 'Last 30 Days' },
                  { key: 'custom', label: 'Custom' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handlePresetChange(item.key)}
                  className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-all whitespace-nowrap ${
                    preset === item.key
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 ml-auto">
              {preset === 'custom' ? (
                <>
                  <DatePicker
                    value={fromDate}
                    onChange={(d) => setFromDate(d)}
                    displayFormat="DD MMM YYYY"
                    placeholder="From"
                    className="h-8 text-xs w-36"
                  />
                  <span className="text-xs text-muted-foreground">–</span>
                  <DatePicker
                    value={toDate}
                    onChange={(d) => setToDate(d)}
                    displayFormat="DD MMM YYYY"
                    placeholder="To"
                    className="h-8 text-xs w-36"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 px-3.5 text-xs"
                    onClick={() => applyFilter('custom', fromDate, toDate, ownerId)}
                    disabled={loading}
                  >
                    Apply
                  </Button>
                </>
              ) : (
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  {preset === 'all'
                    ? `All Time · ${report.totalLeads} leads`
                    : `${fromDate ? dayjs(fromDate).format('DD MMM YYYY') : ''} – ${toDate ? dayjs(toDate).format('DD MMM YYYY') : ''} · ${report.totalLeads} leads`}
                </span>
              )}
              {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground shrink-0" />}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Block 4 (Win Rate) & Block 6 (Follow-ups Health) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="glass-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Trophy className="h-4 w-4 text-emerald-500" />
              Win Rate %
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-baseline justify-between">
            <div>
              <div className="text-2xl font-semibold tracking-tight">{report.winRate}%</div>
              <p className="text-xs text-muted-foreground mt-1">
                Won / (Won + Lost) = {report.wonCount} / {report.wonCount + report.lostCount}
              </p>
            </div>
            <div className="text-right text-xs text-muted-foreground space-y-0.5">
              <div>Total Leads: {report.totalLeads}</div>
              <div>Open Leads: {report.openLeads}</div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-primary" />
              Follow-ups Health
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-3 text-center">
            <Link
              href="/sales?filter=due_today"
              className="rounded-lg border border-border/60 p-2.5 hover:bg-muted/40 transition-colors"
            >
              <div className="text-xl font-semibold">{report.followUpHealth.dueTodayCount}</div>
              <div className="text-[11px] text-muted-foreground">Due Today</div>
            </Link>
            <Link
              href="/sales?filter=overdue"
              className="rounded-lg border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 p-2.5 hover:opacity-90 transition-opacity"
            >
              <div className="text-xl font-semibold flex items-center justify-center gap-1">
                <AlertCircle className="h-4 w-4" />
                {report.followUpHealth.overdueCount}
              </div>
              <div className="text-[11px]">Overdue</div>
            </Link>
            <Link
              href="/sales?filter=stale"
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 p-2.5 hover:opacity-90 transition-opacity"
            >
              <div className="text-xl font-semibold">{report.followUpHealth.staleCount}</div>
              <div className="text-[11px]">Inactive 7d+</div>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Block 3: Deals Won & Lost — Separate Currency Totals (NEVER mixed) */}
      <Card className="glass-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            Deals Won &amp; Lost — Separate Currency Totals
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {SALES_CURRENCIES.map((curr) => {
            const c = report.dealsByCurrency[curr]
            return (
              <div
                key={curr}
                className="rounded-xl border border-border/60 bg-background/50 p-4 space-y-2"
              >
                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  {curr} Totals
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    Won ({c.wonCount})
                  </span>
                  <span className="font-semibold">{formatCurrencyAmount(c.wonValue, curr)}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-rose-600 dark:text-rose-400 font-medium">
                    Lost ({c.lostCount})
                  </span>
                  <span className="font-semibold">{formatCurrencyAmount(c.lostValue, curr)}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/40">
                  <span>Open Pipeline ({c.pipelineCount})</span>
                  <span>{formatCurrencyAmount(c.pipelineValue, curr)}</span>
                </div>
              </div>
            )
          })}
        </CardContent>
      </Card>

      {/* Block 1 (Leads by Source) & Block 2 (Leads by Status) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="glass-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Leads by Source</CardTitle>
          </CardHeader>
          <CardContent>
            {report.leadsBySource.length === 0 ? (
              <p className="text-sm text-muted-foreground">No leads in this period.</p>
            ) : (
              <div className="space-y-2.5">
                {report.leadsBySource.map((item) => (
                  <div key={item.source} className="space-y-1 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{item.source}</span>
                      <span className="text-xs text-muted-foreground">
                        <strong>{item.count}</strong> leads • {item.wonCount} won ({item.conversionRate}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full"
                        style={{
                          width: `${
                            report.totalLeads > 0
                              ? Math.max(4, Math.round((item.count / report.totalLeads) * 100))
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Leads by Status</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2.5">
              {report.leadsByStatus.map((item) => (
                <div key={item.status} className="flex items-center justify-between text-sm">
                  <SalesStatusBadge status={item.status} />
                  <span className="font-semibold">{item.count}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Block 5: Lost Reasons Ranking */}
      <Card className="glass-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Lost Reasons Ranking</CardTitle>
        </CardHeader>
        <CardContent>
          {report.lostReasons.length === 0 ? (
            <p className="text-sm text-muted-foreground">No lost deals recorded in this period.</p>
          ) : (
            <div className="space-y-2.5">
              {report.lostReasons.map((lr, idx) => (
                <div key={lr.reason} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-muted-foreground w-5">
                      #{idx + 1}
                    </span>
                    <span className="font-medium">{lr.reason}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    <strong>{lr.count}</strong> ({lr.sharePercent}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
