'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import {
  Calendar,
  Download,
  PieChart as PieIcon,
  TrendingUp,
  Activity,
  Wallet,
  Layers,
  FileSpreadsheet,
  FileText,
  Clock,
  ChevronDown,
  Loader2,
  ArrowRight,
  Scale,
  FolderKanban,
  Briefcase,
  ArrowUpDown,
  Search,
} from 'lucide-react'
import { AccountingReportMetrics } from '@/types/accounting'
import { PageHeader } from '@/components/PageHeader'
import { AccountingNavTabs } from './AccountingNavTabs'
import { PerformanceTrendChart, TrendDataPoint } from './PerformanceTrendChart'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn, formatCurrency } from '@/lib/utils'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'
import { getAccountingReportsData } from '@/lib/actions/accounting'

interface ReportsViewProps {
  metrics: AccountingReportMetrics
}

function formatCompactCurrency(val: number): string {
  const abs = Math.abs(val)
  const sign = val < 0 ? '-' : ''
  if (abs >= 10000000) {
    return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`
  }
  if (abs >= 100000) {
    return `${sign}₹${(abs / 100000).toFixed(2)}L`
  }
  if (abs >= 1000) {
    return `${sign}₹${(abs / 1000).toFixed(1)}k`
  }
  return `${sign}₹${abs}`
}

export function ReportsView({ metrics: initialMetrics }: ReportsViewProps) {
  const [selectedPeriod, setSelectedPeriod] = useState('Current Financial Year')
  const [currentMetrics, setCurrentMetrics] = useState<AccountingReportMetrics>(initialMetrics)
  const [loading, setLoading] = useState(false)

  // Interactive hover states for charts
  const [hoveredExpenseIdx, setHoveredExpenseIdx] = useState<number | null>(null)
  const [hoveredCostAllocIdx, setHoveredCostAllocIdx] = useState<number | null>(null)
  const [hoveredServiceIdx, setHoveredServiceIdx] = useState<number | null>(null)
  const [hoveredClientIdx, setHoveredClientIdx] = useState<number | null>(null)
  const [hoveredProjectIdx, setHoveredProjectIdx] = useState<number | null>(null)
  const [hoveredProfitIdx, setHoveredProfitIdx] = useState<number | null>(null)
  const [hoveredCollectionIdx, setHoveredCollectionIdx] = useState<number | null>(null)
  const [hoveredProfitabilityIdx, setHoveredProfitabilityIdx] = useState<number | null>(null)

  // Leaderboard filters
  const [leaderboardSearch, setLeaderboardSearch] = useState('')
  const [leaderboardSortKey, setLeaderboardSortKey] = useState<'grossMargin' | 'revenue' | 'directCosts' | 'marginPct' | 'budgetUtilizationPct'>('grossMargin')
  const [leaderboardSortAsc, setLeaderboardSortAsc] = useState(false)

  const periods = [
    'Current Financial Year',
    'Last 12 Months',
    'Last 6 Months',
  ]

  // Switch report period dynamically
  const handlePeriodChange = async (p: string) => {
    if (p === selectedPeriod && !loading) return
    setSelectedPeriod(p)
    setLoading(true)
    try {
      const res = await getAccountingReportsData(p)
      if (res.success && res.data) {
        setCurrentMetrics(res.data)
        toast.success(`Report period switched to ${p}`)
      } else {
        toast.error(res.error || 'Failed to update report data')
      }
    } catch {
      toast.error('An error occurred while switching report period')
    } finally {
      setLoading(false)
    }
  }

  // Calculate totals
  const totalExpenses = useMemo(() => {
    if (currentMetrics.totalExpenses !== undefined) return currentMetrics.totalExpenses
    return (currentMetrics.expenseBreakdown || []).reduce((sum, item) => sum + (item.amount || 0), 0)
  }, [currentMetrics])

  const totalRevenue = useMemo(() => {
    if (currentMetrics.totalRevenue !== undefined) return currentMetrics.totalRevenue
    return (currentMetrics.revenueByService || []).reduce((sum, item) => sum + (item.amount || 0), 0)
  }, [currentMetrics])

  // Donut chart segments helper
  const CIRCUMFERENCE = 2 * Math.PI * 38 // 238.761

  const computeDonutSegments = (
    items: Array<{ name: string; amount: number; percentage: number; color: string }>
  ) => {
    if (!items || items.length === 0) return []
    let cumulative = 0
    return items.map((item) => {
      const pct = Math.max(0, item.percentage || 0)
      const dash = (pct / 100) * CIRCUMFERENCE
      const offset = -cumulative
      cumulative += dash
      return {
        ...item,
        dashArray: `${dash.toFixed(2)} ${(CIRCUMFERENCE - dash).toFixed(2)}`,
        dashOffset: offset.toFixed(2),
      }
    })
  }

  const expenseSegments = useMemo(
    () => computeDonutSegments(currentMetrics.expenseBreakdown || []),
    [currentMetrics.expenseBreakdown]
  )

  const serviceSegments = useMemo(
    () => computeDonutSegments(currentMetrics.revenueByService || []),
    [currentMetrics.revenueByService]
  )

  const clientSegments = useMemo(
    () => computeDonutSegments(currentMetrics.revenueByClient || []),
    [currentMetrics.revenueByClient]
  )

  const projectSegments = useMemo(
    () => computeDonutSegments(currentMetrics.revenueByProject || []),
    [currentMetrics.revenueByProject]
  )

  const costAllocationSegments = useMemo(
    () => computeDonutSegments(currentMetrics.costAllocationBreakdown || []),
    [currentMetrics.costAllocationBreakdown]
  )

  const filteredLeaderboard = useMemo(() => {
    let list = currentMetrics.projectLeaderboard || []
    if (leaderboardSearch.trim()) {
      const q = leaderboardSearch.toLowerCase().trim()
      list = list.filter(
        (p) =>
          p.projectName.toLowerCase().includes(q) ||
          (p.clientName && p.clientName.toLowerCase().includes(q))
      )
    }
    return [...list].sort((a, b) => {
      const valA = a[leaderboardSortKey] ?? 0
      const valB = b[leaderboardSortKey] ?? 0
      return leaderboardSortAsc ? (valA > valB ? 1 : -1) : (valB > valA ? 1 : -1)
    })
  }, [currentMetrics.projectLeaderboard, leaderboardSearch, leaderboardSortKey, leaderboardSortAsc])

  const handleExportLeaderboardCSV = () => {
    const list = filteredLeaderboard
    if (list.length === 0) {
      toast.info('No project financial data available to export.')
      return
    }
    const headers = ['Project Name', 'Client', 'Revenue (INR)', 'Direct Costs (INR)', 'Gross Margin (INR)', 'Margin %', 'Allocated Budget', 'Budget Utilization %']
    const rows = list.map((p) => [
      `"${p.projectName.replace(/"/g, '""')}"`,
      `"${(p.clientName || '').replace(/"/g, '""')}"`,
      p.revenue,
      p.directCosts,
      p.grossMargin,
      `${p.marginPct}%`,
      p.allocatedBudget,
      `${p.budgetUtilizationPct}%`,
    ])
    const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `project-profitability-leaderboard-${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    toast.success('Downloaded Project Profitability Leaderboard CSV')
  }

  // ==========================================
  // 1. Net Profit Trend Calculations (Dynamic SVG)
  // ==========================================
  const profitTrendData = currentMetrics.netProfitTrend || []
  const { profitYLabels, profitPoints, profitAreaPath, profitLinePath } = useMemo(() => {
    if (profitTrendData.length === 0) {
      return {
        profitYLabels: ['₹100k', '₹50k', '₹0k', '-₹50k'],
        profitPoints: [],
        profitAreaPath: '',
        profitLinePath: '',
      }
    }

    const profits = profitTrendData.map((d) => d.netProfit)
    let max = Math.max(...profits, 10000)
    let min = Math.min(...profits, 0)
    if (max === min) {
      max += 10000
      min -= 10000
    }
    const range = max - min

    // 5 evenly distributed Y-axis labels
    const profitYLabels = [
      formatCompactCurrency(max),
      formatCompactCurrency(min + range * 0.75),
      formatCompactCurrency(min + range * 0.5),
      formatCompactCurrency(min + range * 0.25),
      formatCompactCurrency(min),
    ]

    const width = 540
    const height = 180
    const paddingX = 25
    const stepX = (width - paddingX * 2) / Math.max(1, profitTrendData.length - 1)

    const points = profitTrendData.map((d, idx) => {
      const x = Math.round(paddingX + idx * stepX)
      // Line 0 is at y=10 (max), Line 4 is at y=170 (min) -> distance is 160
      const y = Math.round(170 - ((d.netProfit - min) / range) * 160)
      return { x, y, month: d.month, netProfit: d.netProfit }
    })

    const linePath = points.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`, '')
    const baselineY = Math.round(170 - ((0 - min) / range) * 160)
    const areaPath = points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${Math.min(height, Math.max(0, baselineY))} L ${points[0].x} ${Math.min(height, Math.max(0, baselineY))} Z`
      : ''

    return { profitYLabels, profitPoints: points, profitAreaPath: areaPath, profitLinePath: linePath }
  }, [profitTrendData])

  const peakProfitMonth = useMemo(() => {
    if (!profitTrendData || profitTrendData.length === 0) return null
    return [...profitTrendData].sort((a, b) => b.netProfit - a.netProfit)[0]
  }, [profitTrendData])

  // ==========================================
  // 2. Cashflow Health (Reusing PerformanceTrendChart)
  // ==========================================
  const cashflowHealthData = currentMetrics.cashflowHealth || []
  const { cashflowTrendData, cashflowYAxisLabels } = useMemo(() => {
    if (cashflowHealthData.length === 0) {
      return { cashflowTrendData: [], cashflowYAxisLabels: ['₹280k', '₹210k', '₹140k', '₹70k', '₹0k'] }
    }

    const maxVal = Math.max(1, ...cashflowHealthData.map((p) => Math.max(p.inflow, p.burn)))
    const trendData: TrendDataPoint[] = cashflowHealthData.map((p) => ({
      month: p.month,
      incomeAmount: p.inflow,
      expenseAmount: p.burn,
      incomeHeight: `${Math.min(96, Math.max(6, Math.round((p.inflow / maxVal) * 100)))}%`,
      expenseHeight: `${Math.min(96, Math.max(6, Math.round((p.burn / maxVal) * 100)))}%`,
    }))

    const yLabels = [
      formatCompactCurrency(maxVal),
      formatCompactCurrency(maxVal * 0.75),
      formatCompactCurrency(maxVal * 0.5),
      formatCompactCurrency(maxVal * 0.25),
      '₹0',
    ]

    return { cashflowTrendData: trendData, cashflowYAxisLabels: yLabels }
  }, [cashflowHealthData])

  // ==========================================
  // 3. Collection Status Calculations (Dynamic Stacked Bars)
  // ==========================================
  const collectionData = currentMetrics.collectionStatus || []
  const { collectionYLabels, collectionBars } = useMemo(() => {
    if (collectionData.length === 0) {
      return { collectionYLabels: ['₹280k', '₹210k', '₹140k', '₹70k', '₹0k'], collectionBars: [] }
    }

    const totals = collectionData.map((c) => (c.received || 0) + (c.pending || 0) + (c.overdue || 0))
    const maxVal = Math.max(1, ...totals)
    const yLabels = [
      formatCompactCurrency(maxVal),
      formatCompactCurrency(maxVal * 0.75),
      formatCompactCurrency(maxVal * 0.5),
      formatCompactCurrency(maxVal * 0.25),
      '₹0',
    ]

    const bars = collectionData.map((c) => {
      const total = (c.received || 0) + (c.pending || 0) + (c.overdue || 0)
      const recPct = total > 0 ? ((c.received || 0) / maxVal) * 100 : 0
      const pendPct = total > 0 ? ((c.pending || 0) / maxVal) * 100 : 0
      const overPct = total > 0 ? ((c.overdue || 0) / maxVal) * 100 : 0
      return {
        month: c.month,
        received: c.received || 0,
        pending: c.pending || 0,
        overdue: c.overdue || 0,
        total,
        receivedHeight: `${Math.min(100, Math.max(recPct > 0 ? 4 : 0, Math.round(recPct)))}%`,
        pendingHeight: `${Math.min(100, Math.max(pendPct > 0 ? 4 : 0, Math.round(pendPct)))}%`,
        overdueHeight: `${Math.min(100, Math.max(overPct > 0 ? 4 : 0, Math.round(overPct)))}%`,
      }
    })

    return { collectionYLabels: yLabels, collectionBars: bars }
  }, [collectionData])

  // ==========================================
  // 4. Profitability & Efficiency Trend Calculations
  // ==========================================
  const profitabilityData = currentMetrics.profitabilityTrend || []
  const { profitRevYLabels, marginPoints, marginLinePath } = useMemo(() => {
    if (profitabilityData.length === 0) {
      return {
        profitRevYLabels: ['₹280k', '₹210k', '₹140k', '₹70k', '₹0k'],
        marginPoints: [],
        marginLinePath: '',
      }
    }

    const maxRev = Math.max(1, ...profitabilityData.map((p) => Math.max(p.revenue, Math.abs(p.netProfit))))
    const profitRevYLabels = [
      formatCompactCurrency(maxRev),
      formatCompactCurrency(maxRev * 0.75),
      formatCompactCurrency(maxRev * 0.5),
      formatCompactCurrency(maxRev * 0.25),
      '₹0',
    ]

    const width = 450
    const height = 180
    const paddingX = 28
    const stepX = (width - paddingX * 2) / Math.max(1, profitabilityData.length - 1)

    // Margin % between -40% and 40% (centered at 0%)
    const marginPoints = profitabilityData.map((p, idx) => {
      const x = Math.round(paddingX + idx * stepX)
      // Clamped margin between -40 and 40
      const clampedMargin = Math.max(-40, Math.min(40, p.marginPct || 0))
      // Map 40% -> y:15, 0% -> y:90, -40% -> y:165
      const y = Math.round(90 - (clampedMargin / 40) * 75)
      return {
        x,
        y,
        month: p.month,
        revenue: p.revenue,
        netProfit: p.netProfit,
        marginPct: p.marginPct,
      }
    })

    const marginLinePath = marginPoints.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`, '')

    return { profitRevYLabels, marginPoints, marginLinePath }
  }, [profitabilityData])

  // ==========================================
  // 5. Download Statement Handler (Dynamic CSV & PDF)
  // ==========================================
  const handleDownload = (statement: { title: string; format: 'PDF' | 'CSV'; period: string }) => {
    if (statement.format === 'CSV') {
      const raw = currentMetrics.rawTransactions || []
      const headers = ['Date', 'Transaction', 'Category', 'Amount', 'Type', 'Status']
      const rows = raw.map((r) => [
        `"${r.date}"`,
        `"${(r.description || '').replace(/"/g, '""')}"`,
        `"${(r.category || '').replace(/"/g, '""')}"`,
        r.amount,
        `"${r.type}"`,
        `"${r.status}"`,
      ])

      const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n')
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `${statement.title.toLowerCase().replace(/[^a-z0-9]/g, '-')}.csv`)
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      toast.success(`Downloaded ${statement.title}`)
    } else {
      // Dynamic PDF Printable Summary
      const printWindow = window.open('', '_blank')
      if (printWindow) {
        const company = currentMetrics.companyName || 'Triple S Production'
        const expRows = (currentMetrics.expenseBreakdown || [])
          .map(
            (e) => `<tr><td>${e.name}</td><td>Operating Expense</td><td class="amount">${formatCurrency(e.amount)}</td></tr>`
          )
          .join('')

        const netProfitVal = currentMetrics.netProfit !== undefined ? currentMetrics.netProfit : totalRevenue - totalExpenses
        const netMargin = totalRevenue > 0 ? ((netProfitVal / totalRevenue) * 100).toFixed(1) : '0.0'

        printWindow.document.write(`
          <!DOCTYPE html>
          <html>
            <head>
              <title>${statement.title}</title>
              <style>
                body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 40px; color: #111; }
                h1 { margin-bottom: 4px; font-size: 22px; }
                .meta { color: #666; font-size: 13px; margin-bottom: 24px; }
                table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 14px; }
                th, td { border-bottom: 1px solid #ddd; padding: 10px 8px; text-align: left; }
                th { background: #f5f5f5; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; }
                .amount { text-align: right; font-family: monospace; font-weight: 600; }
                .total { font-weight: bold; background: #fafafa; }
              </style>
            </head>
            <body>
              <h1>${company} — ${statement.title}</h1>
              <div class="meta">Period: ${statement.period} | Generated: ${new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })}</div>
              <table>
                <thead>
                  <tr>
                    <th>Item Description</th>
                    <th>Account Class</th>
                    <th class="amount">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td>Total Revenue / Service Fees</td><td>Operating Income</td><td class="amount">${formatCurrency(totalRevenue)}</td></tr>
                  ${expRows}
                  <tr class="total"><td>Total Operating Expenses</td><td>Expenditure</td><td class="amount">${formatCurrency(totalExpenses)}</td></tr>
                  <tr class="total"><td>Net Operating Profit (EBITDA)</td><td>Net Margin: ${netMargin}%</td><td class="amount">${formatCurrency(netProfitVal)}</td></tr>
                </tbody>
              </table>
              <script>
                window.onload = function() { window.print(); }
              </script>
            </body>
          </html>
        `)
        printWindow.document.close()
      }
      toast.success(`Preparing ${statement.title} for print / export`)
    }
  }

  return (
    <div className="space-y-7">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Financial performance reports and statements"
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3.5 h-9 text-xs font-semibold shadow-xs hover:bg-muted transition-colors cursor-pointer outline-none">
              {loading ? (
                <Loader2 className="w-4 h-4 text-primary animate-spin" />
              ) : (
                <Calendar className="w-4 h-4 text-muted-foreground" />
              )}
              <span>{selectedPeriod}</span>
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground ml-1" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52 p-1">
              {periods.map((p) => (
                <DropdownMenuItem
                  key={p}
                  disabled={loading}
                  onClick={() => handlePeriodChange(p)}
                  className={cn(
                    'cursor-pointer text-xs rounded-md font-medium px-3 py-2',
                    selectedPeriod === p && 'bg-muted text-foreground font-semibold'
                  )}
                >
                  {p}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      <AccountingNavTabs />

      {/* ======================================================== */}
      {/* SECTION 1: Expense Breakdown, Cost Allocation & Net Profit */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Card 1: Dynamic Expense Breakdown (4 cols) */}
        <Card className="lg:col-span-4 border-border shadow-xs bg-card flex flex-col">
          <CardContent className="p-5 flex flex-col flex-1 justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground tracking-tight">
                  Expense by Category
                </h3>
              </div>
              <span className="text-[11px] text-muted-foreground font-medium font-mono">
                {formatCurrency(totalExpenses)}
              </span>
            </div>

            {/* Circular Donut Diagram */}
            <div className="flex flex-col items-center justify-center pt-2">
              <div className="relative w-40 h-40">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    className="stroke-muted/40"
                    strokeWidth="14"
                    fill="none"
                  />
                  {expenseSegments.map((item, idx) => (
                    <circle
                      key={item.name}
                      cx="50"
                      cy="50"
                      r="38"
                      stroke={item.color}
                      strokeWidth={hoveredExpenseIdx === idx ? 16 : 14}
                      strokeDasharray={item.dashArray}
                      strokeDashoffset={item.dashOffset}
                      fill="none"
                      className="transition-all duration-300 cursor-pointer"
                      onMouseEnter={() => setHoveredExpenseIdx(idx)}
                      onMouseLeave={() => setHoveredExpenseIdx(null)}
                    />
                  ))}
                </svg>

                {/* Center Circle cutout */}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  {hoveredExpenseIdx !== null && expenseSegments[hoveredExpenseIdx] ? (
                    <>
                      <span className="text-[10px] text-muted-foreground font-medium truncate max-w-[100px]">
                        {expenseSegments[hoveredExpenseIdx].name}
                      </span>
                      <span className="text-xs font-bold font-mono text-foreground">
                        {formatCompactCurrency(expenseSegments[hoveredExpenseIdx].amount)}
                      </span>
                      <span className="text-[10px] text-primary font-semibold">
                        {expenseSegments[hoveredExpenseIdx].percentage}%
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] text-muted-foreground font-medium">Categories</span>
                      <span className="text-sm font-bold font-mono text-foreground">
                        {formatCompactCurrency(totalExpenses)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Dynamic Structured Legend */}
              <div className="w-full mt-4 pt-3 border-t border-border/60">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {expenseSegments.map((item, idx) => (
                    <div
                      key={item.name}
                      onMouseEnter={() => setHoveredExpenseIdx(idx)}
                      onMouseLeave={() => setHoveredExpenseIdx(null)}
                      className={cn(
                        'flex items-center justify-between text-xs py-1 px-2 rounded-md transition-colors cursor-pointer',
                        hoveredExpenseIdx === idx ? 'bg-muted' : 'hover:bg-muted/40'
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0 pr-1">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0 shadow-2xs"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="text-xs text-foreground/90 font-medium truncate" title={item.name}>
                          {item.name}
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground font-mono font-semibold shrink-0">
                        {item.percentage}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Card 1b: Cost Allocation Breakdown (3 cols) */}
        <Card className="lg:col-span-3 border-border shadow-xs bg-card flex flex-col">
          <CardContent className="p-5 flex flex-col flex-1 justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground tracking-tight">
                  Cost Allocation
                </h3>
              </div>
              <Badge variant="outline" className="text-[10px] uppercase font-mono px-1.5 py-0">
                Scope
              </Badge>
            </div>

            {/* Circular Donut Diagram */}
            <div className="flex flex-col items-center justify-center pt-2">
              <div className="relative w-40 h-40">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    className="stroke-muted/40"
                    strokeWidth="14"
                    fill="none"
                  />
                  {costAllocationSegments.map((item, idx) => (
                    <circle
                      key={item.name}
                      cx="50"
                      cy="50"
                      r="38"
                      stroke={item.color}
                      strokeWidth={hoveredCostAllocIdx === idx ? 16 : 14}
                      strokeDasharray={item.dashArray}
                      strokeDashoffset={item.dashOffset}
                      fill="none"
                      className="transition-all duration-300 cursor-pointer"
                      onMouseEnter={() => setHoveredCostAllocIdx(idx)}
                      onMouseLeave={() => setHoveredCostAllocIdx(null)}
                    />
                  ))}
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  {hoveredCostAllocIdx !== null && costAllocationSegments[hoveredCostAllocIdx] ? (
                    <>
                      <span className="text-[10px] text-muted-foreground font-medium truncate max-w-[100px]">
                        {costAllocationSegments[hoveredCostAllocIdx].name}
                      </span>
                      <span className="text-xs font-bold font-mono text-foreground">
                        {formatCompactCurrency(costAllocationSegments[hoveredCostAllocIdx].amount)}
                      </span>
                      <span className="text-[10px] text-primary font-semibold">
                        {costAllocationSegments[hoveredCostAllocIdx].percentage}%
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] text-muted-foreground font-medium">Scopes</span>
                      <span className="text-sm font-bold font-mono text-foreground">
                        {formatCompactCurrency(totalExpenses)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Scope Legend */}
              <div className="w-full mt-4 pt-3 border-t border-border/60">
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {costAllocationSegments.map((item, idx) => (
                    <div
                      key={item.name}
                      onMouseEnter={() => setHoveredCostAllocIdx(idx)}
                      onMouseLeave={() => setHoveredCostAllocIdx(null)}
                      className={cn(
                        'flex items-center justify-between text-xs py-1 px-2 rounded-md transition-colors cursor-pointer',
                        hoveredCostAllocIdx === idx ? 'bg-muted' : 'hover:bg-muted/40'
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0 pr-1">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0 shadow-2xs"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="text-xs text-foreground/90 font-medium truncate" title={item.name}>
                          {item.name}
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground font-mono font-semibold shrink-0">
                        {item.percentage}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Dynamic Net Profit Trend (5 cols) */}
        <Card className="lg:col-span-5 border-border shadow-xs bg-card flex flex-col">
          <CardContent className="p-5 flex flex-col flex-1 justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground tracking-tight">
                  Net Profit Trend
                </h3>
              </div>
              <span className="text-[11px] text-muted-foreground font-medium font-mono">
                {selectedPeriod}
              </span>
            </div>

            {/* Dynamic Line Chart: Separate plot area from X-axis to guarantee perfect alignment */}
            <div className="w-full flex-1 flex flex-col justify-between pt-1">
              {/* Plot area with Y-axis */}
              <div className="h-52 w-full flex relative">
                {/* Dynamic Y-axis labels strictly matching the 5 SVG grid lines */}
                <div className="w-14 shrink-0 flex flex-col justify-between text-[11px] font-mono text-muted-foreground text-right pr-2 select-none py-1">
                  {profitYLabels.map((lbl, i) => (
                    <span key={i} className="leading-none">{lbl}</span>
                  ))}
                </div>

                {/* Chart Grid & Curve */}
                <div className="flex-1 relative h-full">
                  <svg
                    className="w-full h-full overflow-visible"
                    viewBox="0 0 540 180"
                    preserveAspectRatio="none"
                  >
                    <defs>
                      <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#f97316" stopOpacity="0.35" />
                        <stop offset="100%" stopColor="#f97316" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>

                    {/* Horizontal Gridlines */}
                    <line x1="0" y1="10" x2="540" y2="10" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="50" x2="540" y2="50" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="90" x2="540" y2="90" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="130" x2="540" y2="130" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="170" x2="540" y2="170" stroke="currentColor" className="text-border/70" />

                    {/* Profit Area */}
                    {profitAreaPath && <path d={profitAreaPath} fill="url(#profitGrad)" />}

                    {/* Profit Curve Line */}
                    {profitLinePath && (
                      <path
                        d={profitLinePath}
                        fill="none"
                        stroke="#f97316"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}

                    {/* Data Points / Markers */}
                    {profitPoints.map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={pt.y}
                        r={hoveredProfitIdx === idx ? 6 : 4}
                        fill="#0f172a"
                        stroke="#f97316"
                        strokeWidth={hoveredProfitIdx === idx ? 3 : 2}
                        className="cursor-pointer transition-all"
                        onMouseEnter={() => setHoveredProfitIdx(idx)}
                        onMouseLeave={() => setHoveredProfitIdx(null)}
                      />
                    ))}
                  </svg>

                  {/* Hover Tooltip Overlay */}
                  {hoveredProfitIdx !== null && profitPoints[hoveredProfitIdx] && (
                    <div
                      className="absolute -top-7 transform -translate-x-1/2 bg-popover border border-border text-popover-foreground rounded-md shadow-md px-2 py-1 text-[10px] whitespace-nowrap pointer-events-none z-20 font-mono"
                      style={{ left: `${(profitPoints[hoveredProfitIdx].x / 540) * 100}%` }}
                    >
                      <span className="font-bold text-foreground mr-1.5">{profitPoints[hoveredProfitIdx].month}:</span>
                      <span className="font-semibold text-primary">{formatCurrency(profitPoints[hoveredProfitIdx].netProfit)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* X-axis months labels - indented by w-14 so it sits strictly under the SVG plot */}
              <div className="flex justify-between text-[11px] font-medium text-muted-foreground pt-2 pl-14 pr-2">
                {profitTrendData.map((m) => (
                  <span key={m.month}>{m.month}</span>
                ))}
              </div>
            </div>

            {/* Summary KPI row at bottom of Card 2 to balance card heights and give rich insight */}
            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-border/60">
              <div className="rounded-lg bg-muted/40 p-2.5">
                <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider block">
                  Net Operating Profit
                </span>
                <span className="text-sm font-bold font-mono text-foreground mt-0.5 block truncate">
                  {formatCurrency(totalRevenue - totalExpenses)}
                </span>
              </div>
              <div className="rounded-lg bg-muted/40 p-2.5">
                <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider block">
                  Peak Month
                </span>
                <span className="text-sm font-bold font-mono text-orange-500 mt-0.5 block truncate">
                  {peakProfitMonth ? `${peakProfitMonth.month} (${formatCompactCurrency(peakProfitMonth.netProfit)})` : 'N/A'}
                </span>
              </div>
              <div className="rounded-lg bg-muted/40 p-2.5">
                <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider block">
                  Net Margin
                </span>
                <span className={cn('text-sm font-bold font-mono mt-0.5 block', (totalRevenue > 0 ? (totalRevenue - totalExpenses) / totalRevenue : 0) >= 0 ? 'text-emerald-500' : 'text-red-500')}>
                  {totalRevenue > 0 ? (((totalRevenue - totalExpenses) / totalRevenue) * 100).toFixed(1) : '0.0'}%
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ======================================================== */}
      {/* SECTION 2: BUSINESS INTELLIGENCE (KPIs + Cashflow Health)*/}
      {/* ======================================================== */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground border-border px-2.5 py-0.5 rounded-md"
          >
            BUSINESS INTELLIGENCE
          </Badge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Column: 2 KPI Cards (4 cols) */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            {/* EST. RUNWAY */}
            <Card className="border-border shadow-xs bg-card flex-1">
              <CardContent className="p-5 flex flex-col justify-between h-full">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    EST. RUNWAY
                  </span>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-4xl font-extrabold text-foreground tracking-tight font-mono">
                      {currentMetrics.estRunwayMonths}
                    </span>
                    <span className="text-sm font-semibold text-muted-foreground">Months</span>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  Estimated runway until liquid cash depletion at current burn rate.
                </p>
              </CardContent>
            </Card>

            {/* AVG. MONTHLY BURN */}
            <Card className="border-border shadow-xs bg-card flex-1">
              <CardContent className="p-5 flex flex-col justify-between h-full">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    AVG. MONTHLY BURN
                  </span>
                  <div className="mt-3">
                    <span className="text-3xl font-extrabold text-amber-500 tracking-tight font-mono">
                      {formatCurrency(currentMetrics.avgMonthlyBurn)}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  Average expenses incurred per month in this financial period.
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Right Column: CASHFLOW HEALTH (INFLOW VS BURN) (8 cols) */}
          {/* REUSING PerformanceTrendChart COMMON COMPONENT */}
          <Card className="lg:col-span-8 border-border shadow-xs bg-card flex flex-col">
            <CardContent className="p-5 flex flex-col flex-1 justify-between space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  <h3 className="text-sm font-bold text-foreground tracking-tight uppercase">
                    CASHFLOW HEALTH (INFLOW VS BURN)
                  </h3>
                </div>
                <span className="text-[11px] text-muted-foreground font-medium font-mono">
                  Monthly Comparison
                </span>
              </div>

              {/* Reused PerformanceTrendChart */}
              <PerformanceTrendChart
                data={cashflowTrendData}
                primaryLabel="Inflow"
                secondaryLabel="Burn"
                showCard={false}
                height="h-60"
                yAxisLabels={cashflowYAxisLabels}
                primaryColorClassName="bg-orange-500"
                secondaryColorClassName="bg-slate-600"
                primarySwatchClassName="bg-orange-500"
                secondarySwatchClassName="bg-slate-600"
              />
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ======================================================== */}
      {/* SECTION 3: Collection Status & Profitability Trend       */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Card 1: COLLECTION STATUS (OUTSTANDING VS RECEIVED) (6 cols) */}
        <Card className="lg:col-span-6 border-border shadow-xs bg-card flex flex-col">
          <CardContent className="p-5 flex flex-col flex-1 justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground tracking-tight uppercase">
                  COLLECTION STATUS (OUTSTANDING VS RECEIVED)
                </h3>
              </div>
            </div>

            {/* Dynamic Stacked Bar Chart */}
            <div className="w-full flex-1 flex flex-col justify-between pt-1">
              <div className="h-52 w-full flex relative">
                <div className="w-14 shrink-0 flex flex-col justify-between text-[11px] font-mono text-muted-foreground text-right pr-2 select-none py-1">
                  {collectionYLabels.map((lbl, idx) => (
                    <span key={idx} className="leading-none">{lbl}</span>
                  ))}
                </div>

                <div className="flex-1 relative h-full">
                  <svg
                    className="w-full h-full overflow-visible"
                    viewBox="0 0 450 180"
                    preserveAspectRatio="none"
                  >
                    <line x1="0" y1="10" x2="450" y2="10" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="52" x2="450" y2="52" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="95" x2="450" y2="95" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="137" x2="450" y2="137" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="180" x2="450" y2="180" stroke="currentColor" className="text-border/80" />

                    {/* Stacked Bars */}
                    {collectionBars.map((b, idx) => {
                      const step = 450 / Math.max(1, collectionBars.length)
                      const x = Math.round(idx * step + step / 2 - 11)
                      const isHovered = hoveredCollectionIdx === idx
                      return (
                        <g
                          key={idx}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredCollectionIdx(idx)}
                          onMouseLeave={() => setHoveredCollectionIdx(null)}
                        >
                          {/* Received segment */}
                          <rect
                            x={x}
                            y={180 - (parseFloat(b.receivedHeight) * 1.7)}
                            width="22"
                            height={parseFloat(b.receivedHeight) * 1.7}
                            rx="2"
                            fill="#f97316"
                            className={cn('transition-opacity', isHovered && 'opacity-90')}
                          />
                          {/* Pending segment */}
                          {parseFloat(b.pendingHeight) > 0 && (
                            <rect
                              x={x}
                              y={180 - ((parseFloat(b.receivedHeight) + parseFloat(b.pendingHeight)) * 1.7)}
                              width="22"
                              height={parseFloat(b.pendingHeight) * 1.7}
                              rx="1"
                              fill="#f59e0b"
                              className={cn('transition-opacity', isHovered && 'opacity-90')}
                            />
                          )}
                          {/* Overdue segment */}
                          {parseFloat(b.overdueHeight) > 0 && (
                            <rect
                              x={x}
                              y={180 - ((parseFloat(b.receivedHeight) + parseFloat(b.pendingHeight) + parseFloat(b.overdueHeight)) * 1.7)}
                              width="22"
                              height={parseFloat(b.overdueHeight) * 1.7}
                              rx="1"
                              fill="#475569"
                              className={cn('transition-opacity', isHovered && 'opacity-90')}
                            />
                          )}
                        </g>
                      )
                    })}
                  </svg>

                  {/* Tooltip on hover */}
                  {hoveredCollectionIdx !== null && collectionBars[hoveredCollectionIdx] && (
                    <div
                      className="absolute -top-12 transform -translate-x-1/2 bg-popover border border-border text-popover-foreground rounded-md shadow-md p-2 text-[10px] whitespace-nowrap pointer-events-none z-20 font-mono"
                      style={{
                        left: `${((hoveredCollectionIdx + 0.5) / collectionBars.length) * 100}%`,
                      }}
                    >
                      <p className="font-bold text-foreground mb-0.5">{collectionBars[hoveredCollectionIdx].month}</p>
                      <p className="text-orange-500 font-semibold">Received: {formatCurrency(collectionBars[hoveredCollectionIdx].received)}</p>
                      <p className="text-amber-500">Pending: {formatCurrency(collectionBars[hoveredCollectionIdx].pending)}</p>
                      <p className="text-slate-400">Overdue: {formatCurrency(collectionBars[hoveredCollectionIdx].overdue)}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* X-axis - indented by w-14 to align under the chart */}
              <div className="flex justify-around text-[11px] font-medium text-muted-foreground pt-2 pl-14">
                {collectionBars.map((m, idx) => (
                  <span key={idx}>{m.month}</span>
                ))}
              </div>
            </div>

            {/* Legend at bottom */}
            <div className="flex items-center justify-center gap-6 pt-3 text-[11px] text-muted-foreground border-t border-border/60">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-600" />
                <span>Overdue</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                <span>Pending</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-orange-500" />
                <span>Received</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: PROFITABILITY & EFFICIENCY TREND (6 cols) */}
        <Card className="lg:col-span-6 border-border shadow-xs bg-card flex flex-col">
          <CardContent className="p-5 flex flex-col flex-1 justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground tracking-tight uppercase">
                  PROFITABILITY & EFFICIENCY TREND
                </h3>
              </div>
            </div>

            {/* Dual Axis Chart */}
            <div className="w-full flex-1 flex flex-col justify-between pt-1">
              <div className="h-52 w-full flex relative">
                {/* Left Y-axis (₹) */}
                <div className="w-14 shrink-0 flex flex-col justify-between text-[11px] font-mono text-muted-foreground text-right pr-2 select-none py-1">
                  {profitRevYLabels.map((lbl, idx) => (
                    <span key={idx} className="leading-none">{lbl}</span>
                  ))}
                </div>

                {/* Chart SVG */}
                <div className="flex-1 relative h-full">
                  <svg
                    className="w-full h-full overflow-visible"
                    viewBox="0 0 450 180"
                    preserveAspectRatio="none"
                  >
                    <line x1="0" y1="10" x2="450" y2="10" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="52" x2="450" y2="52" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="95" x2="450" y2="95" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />
                    <line x1="0" y1="137" x2="450" y2="137" stroke="currentColor" className="text-border/80" />
                    <line x1="0" y1="180" x2="450" y2="180" stroke="currentColor" className="text-border/50" strokeDasharray="3 3" />

                    {/* Dynamic Revenue & Net Profit Bars */}
                    {profitabilityData.map((p, idx) => {
                      const step = 450 / Math.max(1, profitabilityData.length)
                      const baseX = idx * step + step / 2 - 12
                      const maxRev = Math.max(1, ...profitabilityData.map((d) => Math.max(d.revenue, Math.abs(d.netProfit))))
                      const revH = Math.min(130, Math.max(8, (p.revenue / maxRev) * 130))
                      const profitH = Math.min(130, Math.max(4, (Math.abs(p.netProfit) / maxRev) * 130))
                      const isPositive = p.netProfit >= 0

                      return (
                        <g
                          key={idx}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredProfitabilityIdx(idx)}
                          onMouseLeave={() => setHoveredProfitabilityIdx(null)}
                        >
                          {/* Revenue Bar (Slate) */}
                          <rect
                            x={baseX}
                            y={137 - revH}
                            width="11"
                            height={revH}
                            rx="2"
                            fill="#334155"
                          />
                          {/* Net Profit Bar (Emerald if positive, Red if negative) */}
                          <rect
                            x={baseX + 13}
                            y={isPositive ? 137 - profitH : 137}
                            width="11"
                            height={profitH}
                            rx="2"
                            fill={isPositive ? '#10b981' : '#ef4444'}
                          />
                        </g>
                      )
                    })}

                    {/* Margin % Curve Line */}
                    {marginLinePath && (
                      <path
                        d={marginLinePath}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}

                    {/* Margin Markers */}
                    {marginPoints.map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={pt.y}
                        r={hoveredProfitabilityIdx === idx ? 6 : 4}
                        fill="#0f172a"
                        stroke="#ffffff"
                        strokeWidth={hoveredProfitabilityIdx === idx ? 3 : 2}
                        className="cursor-pointer transition-all"
                        onMouseEnter={() => setHoveredProfitabilityIdx(idx)}
                        onMouseLeave={() => setHoveredProfitabilityIdx(null)}
                      />
                    ))}
                  </svg>

                  {/* Tooltip on hover */}
                  {hoveredProfitabilityIdx !== null && marginPoints[hoveredProfitabilityIdx] && (
                    <div
                      className="absolute -top-14 transform -translate-x-1/2 bg-popover border border-border text-popover-foreground rounded-md shadow-md p-2 text-[10px] whitespace-nowrap pointer-events-none z-20 font-mono"
                      style={{
                        left: `${((hoveredProfitabilityIdx + 0.5) / marginPoints.length) * 100}%`,
                      }}
                    >
                      <p className="font-bold text-foreground mb-0.5">{marginPoints[hoveredProfitabilityIdx].month}</p>
                      <p className="text-slate-300">Revenue: {formatCurrency(marginPoints[hoveredProfitabilityIdx].revenue)}</p>
                      <p className={marginPoints[hoveredProfitabilityIdx].netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                        Net Profit: {formatCurrency(marginPoints[hoveredProfitabilityIdx].netProfit)}
                      </p>
                      <p className="text-white font-semibold">Margin: {marginPoints[hoveredProfitabilityIdx].marginPct}%</p>
                    </div>
                  )}
                </div>

                {/* Right Y-axis (%) */}
                <div className="w-10 shrink-0 flex flex-col justify-between text-[11px] font-mono text-muted-foreground text-left pl-2 select-none py-1">
                  <span className="leading-none">40%</span>
                  <span className="leading-none">20%</span>
                  <span className="leading-none">0%</span>
                  <span className="leading-none">-20%</span>
                  <span className="leading-none">-40%</span>
                </div>
              </div>

              {/* X-axis */}
              <div className="flex justify-around text-[11px] font-medium text-muted-foreground pt-2 pl-14 pr-10">
                {profitabilityData.map((p, idx) => (
                  <span key={idx}>{p.month}</span>
                ))}
              </div>
            </div>

            {/* Legend at bottom */}
            <div className="flex items-center justify-center gap-6 pt-3 text-[11px] text-muted-foreground border-t border-border/60">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-white border border-slate-400" />
                <span>Margin</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                <span>NetProfit</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-600" />
                <span>Revenue</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ======================================================== */}
      {/* SECTION 4: Revenue by Service, Client & Project          */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* REVENUE BY SERVICE (4 cols) */}
        <Card className="lg:col-span-4 border-border shadow-xs bg-card flex flex-col">
          <CardContent className="p-5 flex flex-col flex-1 justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PieIcon className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground tracking-tight uppercase">
                  BY SERVICE
                </h3>
              </div>
              <span className="text-[11px] text-muted-foreground font-medium font-mono">
                {formatCurrency(totalRevenue)}
              </span>
            </div>

            <div className="flex flex-col items-center justify-center pt-2">
              <div className="relative w-40 h-40">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="38" className="stroke-muted/40" strokeWidth="14" fill="none" />
                  {serviceSegments.map((item, idx) => (
                    <circle
                      key={item.name}
                      cx="50"
                      cy="50"
                      r="38"
                      stroke={item.color}
                      strokeWidth={hoveredServiceIdx === idx ? 16 : 14}
                      strokeDasharray={item.dashArray}
                      strokeDashoffset={item.dashOffset}
                      fill="none"
                      className="transition-all duration-300 cursor-pointer"
                      onMouseEnter={() => setHoveredServiceIdx(idx)}
                      onMouseLeave={() => setHoveredServiceIdx(null)}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  {hoveredServiceIdx !== null && serviceSegments[hoveredServiceIdx] ? (
                    <>
                      <span className="text-[10px] text-muted-foreground font-medium truncate max-w-[100px]">
                        {serviceSegments[hoveredServiceIdx].name}
                      </span>
                      <span className="text-xs font-bold font-mono text-foreground">
                        {formatCompactCurrency(serviceSegments[hoveredServiceIdx].amount)}
                      </span>
                      <span className="text-[10px] text-primary font-semibold">
                        {serviceSegments[hoveredServiceIdx].percentage}%
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] text-muted-foreground font-medium">Services</span>
                      <span className="text-sm font-bold font-mono text-foreground">
                        {formatCompactCurrency(totalRevenue)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Dynamic Structured Legend */}
              <div className="w-full mt-4 pt-3 border-t border-border/60">
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {serviceSegments.map((item, idx) => (
                    <div
                      key={item.name}
                      onMouseEnter={() => setHoveredServiceIdx(idx)}
                      onMouseLeave={() => setHoveredServiceIdx(null)}
                      className={cn(
                        'flex items-center justify-between text-xs py-1 px-2 rounded-md transition-colors cursor-pointer',
                        hoveredServiceIdx === idx ? 'bg-muted' : 'hover:bg-muted/40'
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0 pr-1">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0 shadow-2xs"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="text-xs text-foreground/90 font-medium truncate" title={item.name}>
                          {item.name}
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground font-mono font-semibold shrink-0">
                        {item.percentage}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* REVENUE BY CLIENT (4 cols) */}
        <Card className="lg:col-span-4 border-border shadow-xs bg-card flex flex-col">
          <CardContent className="p-5 flex flex-col flex-1 justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground tracking-tight uppercase">
                  BY CLIENT
                </h3>
              </div>
              <span className="text-[11px] text-muted-foreground font-medium font-mono">
                {formatCurrency(totalRevenue)}
              </span>
            </div>

            <div className="flex flex-col items-center justify-center pt-2">
              <div className="relative w-40 h-40">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="38" className="stroke-muted/40" strokeWidth="14" fill="none" />
                  {clientSegments.map((item, idx) => (
                    <circle
                      key={item.name}
                      cx="50"
                      cy="50"
                      r="38"
                      stroke={item.color}
                      strokeWidth={hoveredClientIdx === idx ? 16 : 14}
                      strokeDasharray={item.dashArray}
                      strokeDashoffset={item.dashOffset}
                      fill="none"
                      className="transition-all duration-300 cursor-pointer"
                      onMouseEnter={() => setHoveredClientIdx(idx)}
                      onMouseLeave={() => setHoveredClientIdx(null)}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  {hoveredClientIdx !== null && clientSegments[hoveredClientIdx] ? (
                    <>
                      <span className="text-[10px] text-muted-foreground font-medium truncate max-w-[100px]">
                        {clientSegments[hoveredClientIdx].name}
                      </span>
                      <span className="text-xs font-bold font-mono text-foreground">
                        {formatCompactCurrency(clientSegments[hoveredClientIdx].amount)}
                      </span>
                      <span className="text-[10px] text-primary font-semibold">
                        {clientSegments[hoveredClientIdx].percentage}%
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] text-muted-foreground font-medium">Clients</span>
                      <span className="text-sm font-bold font-mono text-foreground">
                        {formatCompactCurrency(totalRevenue)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Dynamic Structured Legend */}
              <div className="w-full mt-4 pt-3 border-t border-border/60">
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {clientSegments.map((item, idx) => (
                    <div
                      key={item.name}
                      onMouseEnter={() => setHoveredClientIdx(idx)}
                      onMouseLeave={() => setHoveredClientIdx(null)}
                      className={cn(
                        'flex items-center justify-between text-xs py-1 px-2 rounded-md transition-colors cursor-pointer',
                        hoveredClientIdx === idx ? 'bg-muted' : 'hover:bg-muted/40'
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0 pr-1">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0 shadow-2xs"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="text-xs text-foreground/90 font-medium truncate" title={item.name}>
                          {item.name}
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground font-mono font-semibold shrink-0">
                        {item.percentage}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* REVENUE BY PROJECT (4 cols) */}
        <Card className="lg:col-span-4 border-border shadow-xs bg-card flex flex-col">
          <CardContent className="p-5 flex flex-col flex-1 justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground tracking-tight uppercase">
                  BY PROJECT
                </h3>
              </div>
              <span className="text-[11px] text-muted-foreground font-medium font-mono">
                {formatCurrency(totalRevenue)}
              </span>
            </div>

            <div className="flex flex-col items-center justify-center pt-2">
              <div className="relative w-40 h-40">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="38" className="stroke-muted/40" strokeWidth="14" fill="none" />
                  {projectSegments.map((item, idx) => (
                    <circle
                      key={item.name}
                      cx="50"
                      cy="50"
                      r="38"
                      stroke={item.color}
                      strokeWidth={hoveredProjectIdx === idx ? 16 : 14}
                      strokeDasharray={item.dashArray}
                      strokeDashoffset={item.dashOffset}
                      fill="none"
                      className="transition-all duration-300 cursor-pointer"
                      onMouseEnter={() => setHoveredProjectIdx(idx)}
                      onMouseLeave={() => setHoveredProjectIdx(null)}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  {hoveredProjectIdx !== null && projectSegments[hoveredProjectIdx] ? (
                    <>
                      <span className="text-[10px] text-muted-foreground font-medium truncate max-w-[100px]">
                        {projectSegments[hoveredProjectIdx].name}
                      </span>
                      <span className="text-xs font-bold font-mono text-foreground">
                        {formatCompactCurrency(projectSegments[hoveredProjectIdx].amount)}
                      </span>
                      <span className="text-[10px] text-primary font-semibold">
                        {projectSegments[hoveredProjectIdx].percentage}%
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] text-muted-foreground font-medium">Projects</span>
                      <span className="text-sm font-bold font-mono text-foreground">
                        {formatCompactCurrency(totalRevenue)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Dynamic Structured Legend */}
              <div className="w-full mt-4 pt-3 border-t border-border/60">
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {projectSegments.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-2">No project attribution</p>
                  ) : (
                    projectSegments.map((item, idx) => (
                      <div
                        key={item.name}
                        onMouseEnter={() => setHoveredProjectIdx(idx)}
                        onMouseLeave={() => setHoveredProjectIdx(null)}
                        className={cn(
                          'flex items-center justify-between text-xs py-1 px-2 rounded-md transition-colors cursor-pointer',
                          hoveredProjectIdx === idx ? 'bg-muted' : 'hover:bg-muted/40'
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0 pr-1">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0 shadow-2xs"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="text-xs text-foreground/90 font-medium truncate" title={item.name}>
                            {item.name}
                          </span>
                        </div>
                        <span className="text-xs text-muted-foreground font-mono font-semibold shrink-0">
                          {item.percentage}%
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ======================================================== */}
      {/* SECTION 4b: Project Profitability Leaderboard            */}
      {/* ======================================================== */}
      <Card className="border-border shadow-xs overflow-hidden bg-card rounded-xl">
        <CardContent className="p-0">
          <div className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-primary" />
                <h3 className="text-base font-bold text-foreground">
                  Project Profitability Leaderboard
                </h3>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Per-project revenue, direct expenses, gross margin, margin %, and budget utilization.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative w-48 sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  value={leaderboardSearch}
                  onChange={(e) => setLeaderboardSearch(e.target.value)}
                  placeholder="Filter by project or client..."
                  className="h-8 text-xs pl-8 bg-background border-border"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportLeaderboardCSV}
                className="h-8 text-xs border-border"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Export CSV
              </Button>
            </div>
          </div>

          <Table>
            <TableHeader>
              <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Project Name
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Client
                </TableHead>
                <TableHead
                  onClick={() => {
                    if (leaderboardSortKey === 'revenue') setLeaderboardSortAsc(!leaderboardSortAsc)
                    else { setLeaderboardSortKey('revenue'); setLeaderboardSortAsc(false) }
                  }}
                  className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right cursor-pointer select-none"
                >
                  <div className="flex items-center justify-end gap-1">
                    Revenue
                    <ArrowUpDown className="w-3 h-3 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => {
                    if (leaderboardSortKey === 'directCosts') setLeaderboardSortAsc(!leaderboardSortAsc)
                    else { setLeaderboardSortKey('directCosts'); setLeaderboardSortAsc(false) }
                  }}
                  className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right cursor-pointer select-none"
                >
                  <div className="flex items-center justify-end gap-1">
                    Direct Costs
                    <ArrowUpDown className="w-3 h-3 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => {
                    if (leaderboardSortKey === 'grossMargin') setLeaderboardSortAsc(!leaderboardSortAsc)
                    else { setLeaderboardSortKey('grossMargin'); setLeaderboardSortAsc(false) }
                  }}
                  className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right cursor-pointer select-none"
                >
                  <div className="flex items-center justify-end gap-1">
                    Gross Margin
                    <ArrowUpDown className="w-3 h-3 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => {
                    if (leaderboardSortKey === 'marginPct') setLeaderboardSortAsc(!leaderboardSortAsc)
                    else { setLeaderboardSortKey('marginPct'); setLeaderboardSortAsc(false) }
                  }}
                  className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right cursor-pointer select-none"
                >
                  <div className="flex items-center justify-end gap-1">
                    Margin %
                    <ArrowUpDown className="w-3 h-3 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => {
                    if (leaderboardSortKey === 'budgetUtilizationPct') setLeaderboardSortAsc(!leaderboardSortAsc)
                    else { setLeaderboardSortKey('budgetUtilizationPct'); setLeaderboardSortAsc(false) }
                  }}
                  className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right cursor-pointer select-none"
                >
                  <div className="flex items-center justify-end gap-1">
                    Budget Utilization
                    <ArrowUpDown className="w-3 h-3 text-muted-foreground" />
                  </div>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredLeaderboard.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-xs text-muted-foreground">
                    No project financial performance records found.
                  </TableCell>
                </TableRow>
              ) : (
                filteredLeaderboard.map((p) => {
                  const isMarginPositive = p.grossMargin >= 0
                  const isOverBudget = p.allocatedBudget > 0 && p.budgetUtilizationPct >= 100
                  const isNearBudget = p.allocatedBudget > 0 && p.budgetUtilizationPct >= 80 && p.budgetUtilizationPct < 100

                  return (
                    <TableRow key={p.projectId} className="hover:bg-muted/40 transition-colors">
                      <TableCell className="py-3 px-4 font-semibold text-sm text-foreground">
                        <Link href={`/projects/${p.projectId}`} className="hover:underline text-primary flex items-center gap-1.5">
                          <FolderKanban className="w-3.5 h-3.5" />
                          {p.projectName}
                        </Link>
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs text-muted-foreground">
                        {p.clientName || '—'}
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs font-mono font-semibold text-right text-foreground">
                        {formatCurrency(p.revenue)}
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs font-mono text-right text-foreground">
                        {formatCurrency(p.directCosts)}
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs font-mono font-semibold text-right">
                        <span className={isMarginPositive ? 'text-emerald-500' : 'text-red-500'}>
                          {formatCurrency(p.grossMargin)}
                        </span>
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs font-mono text-right">
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] font-mono px-2 py-0.5',
                            isMarginPositive ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30' : 'bg-red-500/10 text-red-500 border-red-500/30'
                          )}
                        >
                          {p.marginPct}%
                        </Badge>
                      </TableCell>
                      <TableCell className="py-3 px-4 text-right">
                        {p.allocatedBudget > 0 ? (
                          <div className="flex flex-col items-end gap-1">
                            <span className="text-xs font-mono text-foreground font-semibold">
                              {p.budgetUtilizationPct}%
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[9px] px-1.5 py-0 font-medium',
                                isOverBudget
                                  ? 'bg-red-500/15 text-red-400 border-red-500/30'
                                  : isNearBudget
                                  ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                              )}
                            >
                              {isOverBudget ? 'Over Budget' : isNearBudget ? 'Near Limit' : 'Within Budget'}
                            </Badge>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground font-mono">No Budget</span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* ======================================================== */}
      {/* SECTION 5: Available Statements                          */}
      {/* ======================================================== */}
      <Card className="border-border shadow-xs overflow-hidden bg-card rounded-xl">
        <CardContent className="p-0">
          <div className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-foreground">Available Statements & Full Financial Reports</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Download generated P&L statements and financial balance sheet summaries or view live audit statements.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/accounting/trial-balance">
                <Button variant="outline" size="sm" className="h-8 text-xs">
                  <Scale className="w-3.5 h-3.5 mr-1.5" />
                  Trial Balance
                </Button>
              </Link>
              <Link href="/accounting/financial-statements">
                <Button size="sm" className="h-8 text-xs bg-primary text-primary-foreground hover:bg-primary/90">
                  <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                  Financial Statements
                  <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              </Link>
            </div>
          </div>

          <Table>
            <TableHeader>
              <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Report Name
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Period
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Generated
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right w-24">
                  Action
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(currentMetrics.availableStatements || [])
                .filter(
                  (statement) =>
                    !statement.title.toLowerCase().includes('audit log') &&
                    !statement.title.toLowerCase().includes('gst return')
                )
                .map((statement) => (
                  <TableRow
                    key={statement.id}
                    className="hover:bg-muted/40 transition-colors group"
                  >
                    <TableCell className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        {statement.format === 'PDF' ? (
                          <div className="w-8 h-8 rounded-lg bg-red-500/10 text-red-400 flex items-center justify-center shrink-0 border border-red-500/20">
                            <FileText className="w-4 h-4" />
                          </div>
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/20">
                            <FileSpreadsheet className="w-4 h-4" />
                          </div>
                        )}
                        <span className="font-semibold text-foreground text-sm">
                          {statement.title}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell className="py-3 px-4 text-xs text-muted-foreground">
                      {statement.period}
                    </TableCell>

                    <TableCell className="py-3 px-4 text-xs text-muted-foreground">
                      {statement.generatedAt}
                    </TableCell>

                    <TableCell className="py-3 px-4 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        onClick={() => handleDownload(statement)}
                        title="Download Statement"
                        className="rounded-md h-8 w-8 border-border text-foreground hover:bg-muted"
                      >
                        <Download className="w-3.5 h-3.5" />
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
