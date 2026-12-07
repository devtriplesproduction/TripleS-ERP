'use client'

import React, { useMemo, useState } from 'react'
import {
  X,
  Clock,
  Activity,
  Calendar,
  Download,
  CheckCircle2,
  TrendingUp,
  Laptop,
  Briefcase,
  User,
  ArrowUp,
  ArrowDown
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import type { MonthlyEmployeeSummary } from '@/lib/actions/time-tracking'
import type * as XLSXTypes from 'xlsx'
import { toast } from 'sonner'

interface EmployeeMonthlyReportModalProps {
  employee: MonthlyEmployeeSummary | null
  selectedMonth: string
  onClose: () => void
}

export function EmployeeMonthlyReportModal({
  employee,
  selectedMonth,
  onClose
}: EmployeeMonthlyReportModalProps) {
  // Format month label: "2026-11" -> "November 2026"
  const formattedMonth = useMemo(() => {
    try {
      const [year, month] = selectedMonth.split('-').map(Number)
      const d = new Date(year, month - 1, 1)
      return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    } catch {
      return selectedMonth
    }
  }, [selectedMonth])

  const [dateSortOrder, setDateSortOrder] = useState<'asc' | 'desc'>('desc')

  const formatMinsToHm = (mins: number): string => {
    const safe = Math.max(0, Math.round(mins || 0))
    const h = Math.floor(safe / 60)
    const m = safe % 60
    return `${h}h ${String(m).padStart(2, '0')}m`
  }

  // Real per-day breakdown from the same data source that feeds the monthly summary
  const dailyBreakdown = useMemo(() => {
    return employee?.dailyLogs || []
  }, [employee])

  const sortedDailyBreakdown = useMemo(() => {
    return [...dailyBreakdown].sort((a, b) =>
      dateSortOrder === 'asc' ? a.sortTime - b.sortTime : b.sortTime - a.sortTime
    )
  }, [dailyBreakdown, dateSortOrder])

  // Compute KPIs directly as exact sums of the real daily rows
  const kpiSummary = useMemo(() => {
    const daysWorked = dailyBreakdown.length
    const totalWorkedMinutes = dailyBreakdown.reduce((acc, d) => acc + (d.workedMinutes || 0), 0)
    const totalActiveMinutes = dailyBreakdown.reduce((acc, d) => acc + (d.activeMinutes || 0), 0)
    const efficiencyPct = totalWorkedMinutes > 0
      ? Math.min(100, Math.round((totalActiveMinutes / totalWorkedMinutes) * 100))
      : 0
    const avgActiveMins = daysWorked > 0 ? Math.round(totalActiveMinutes / daysWorked) : 0

    return {
      daysWorked,
      totalWorkedMinutes,
      totalActiveMinutes,
      totalWorkedHours: formatMinsToHm(totalWorkedMinutes),
      totalActiveHours: formatMinsToHm(totalActiveMinutes),
      avgActivePerDayHours: formatMinsToHm(avgActiveMins),
      efficiency: efficiencyPct,
    }
  }, [dailyBreakdown])

  const efficiency = kpiSummary.efficiency

  // Format "08h 39m" or "67h 10m" as "08:39" / "67:10" without recalculating
  const formatHmToColon = (hmStr: string): string => {
    const match = (hmStr || '').match(/(\d+)\s*h\s*(\d+)\s*m/i)
    if (!match) return hmStr || '00:00'
    return `${match[1].padStart(2, '0')}:${match[2].padStart(2, '0')}`
  }

  // Convert "67h 18m" to decimal hours (67.30) without recalculating from raw sessions
  const hmToDecimalHours = (hmStr: string): number => {
    const match = (hmStr || '').match(/(\d+)\s*h\s*(\d+)\s*m/i)
    if (!match) return 0
    const hrs = Number(match[1])
    const mins = Number(match[2])
    return Number((hrs + mins / 60).toFixed(2))
  }

  // Client-side Excel (.xlsx) export using the exact popup data
  const handleExportTimesheet = async () => {
    if (!employee) return
    try {
      const XLSX = await import('xlsx')
      const wb = XLSX.utils.book_new()

      const dailyHeaders = ['Date', 'Day', 'Clock In', 'Clock Out', 'Worked', 'Active', 'Efficiency %', 'Status']
      const buildDailyRows = (): Array<Array<string | number | Date | XLSXTypes.CellObject>> =>
        sortedDailyBreakdown.map((d) => [
          { t: 'd', v: new Date(d.sortTime), z: 'dd mmm yyyy' },
          d.dayName,
          d.clockIn,
          d.clockOut,
          formatHmToColon(d.workedHours),
          formatHmToColon(d.activeHours),
          { t: 'n', v: d.efficiency / 100, z: '0%' },
          d.status,
        ])
      const buildTotalsRow = (): Array<string | number | XLSXTypes.CellObject> => [
        'Total',
        `${kpiSummary.daysWorked} days`,
        '',
        '',
        formatHmToColon(kpiSummary.totalWorkedHours),
        formatHmToColon(kpiSummary.totalActiveHours),
        { t: 'n', v: kpiSummary.efficiency / 100, z: '0%' },
        '',
      ]

      const dailyRowCount = sortedDailyBreakdown.length
      const headerFillStyle = { font: { bold: true }, fill: { fgColor: { rgb: 'F4F4F5' } } }

      // Sheet 1: Summary (KPIs + full Daily Log Breakdown below)
      const kpiRows: Array<Array<string | number | Date | XLSXTypes.CellObject>> = [
        ['Employee Name', employee.name || ''],
        ['Employee ID', employee.employee_id || '-'],
        ['Designation', employee.designation || '-'],
        ['Department', employee.department || '-'],
        ['Month & Year', formattedMonth],
        [],
        ['KPI', 'Value', 'Decimal'],
        ['Days Worked', `${kpiSummary.daysWorked} days`, { t: 'n', v: kpiSummary.daysWorked, z: '0' }],
        ['Total Worked', kpiSummary.totalWorkedHours, { t: 'n', v: hmToDecimalHours(kpiSummary.totalWorkedHours), z: '0.00' }],
        ['Total Active', kpiSummary.totalActiveHours, { t: 'n', v: hmToDecimalHours(kpiSummary.totalActiveHours), z: '0.00' }],
        ['Active Efficiency %', `${kpiSummary.efficiency}%`, { t: 'n', v: kpiSummary.efficiency / 100, z: '0%' }],
        ['Avg Active / Day', kpiSummary.avgActivePerDayHours, { t: 'n', v: hmToDecimalHours(kpiSummary.avgActivePerDayHours), z: '0.00' }],
      ]

      const summaryBreakdownStartRow = kpiRows.length + 1 // after 1 blank row
      const summaryTableHeaderRow = summaryBreakdownStartRow + 2
      const summaryDailyRows = buildDailyRows()
      const summaryTotalsRow = buildTotalsRow()

      const summaryRows: Array<Array<string | number | Date | XLSXTypes.CellObject>> = [
        ...kpiRows,
        [],
        [`Daily Log Breakdown (${formattedMonth})`],
        [`Showing ${dailyRowCount} verified working sessions`],
        dailyHeaders,
        ...summaryDailyRows,
        summaryTotalsRow,
      ]

      const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows)
      summarySheet['!cols'] = [
        { wch: 24 },
        { wch: 22 },
        { wch: 14 },
        { wch: 12 },
        { wch: 11 },
        { wch: 11 },
        { wch: 14 },
        { wch: 12 },
      ]

      // Style KPI section
      for (let r = 0; r < kpiRows.length; r++) {
        const aAddr = XLSX.utils.encode_cell({ r, c: 0 })
        const bAddr = XLSX.utils.encode_cell({ r, c: 1 })
        const cAddr = XLSX.utils.encode_cell({ r, c: 2 })

        if (r === 6) {
          if (summarySheet[aAddr]) summarySheet[aAddr].s = { ...headerFillStyle, alignment: { horizontal: 'left' } }
          if (summarySheet[bAddr]) summarySheet[bAddr].s = { ...headerFillStyle, alignment: { horizontal: 'left' } }
          if (summarySheet[cAddr]) summarySheet[cAddr].s = { ...headerFillStyle, alignment: { horizontal: 'right' } }
        } else {
          if (summarySheet[aAddr] && kpiRows[r].length > 0) {
            summarySheet[aAddr].s = { font: { bold: true }, alignment: { horizontal: 'left' } }
          }
          if (summarySheet[bAddr] && kpiRows[r].length > 1) {
            summarySheet[bAddr].s = { alignment: { horizontal: 'left' } }
          }
        }
      }

      // Style Summary Daily Log Breakdown title, header, and totals row
      const titleAddr = XLSX.utils.encode_cell({ r: summaryBreakdownStartRow, c: 0 })
      if (summarySheet[titleAddr]) summarySheet[titleAddr].s = { font: { bold: true } }
      const summaryTotalRowIdx = summaryTableHeaderRow + summaryDailyRows.length + 1
      for (let col = 0; col < dailyHeaders.length; col++) {
        const hAddr = XLSX.utils.encode_cell({ r: summaryTableHeaderRow, c: col })
        if (summarySheet[hAddr]) summarySheet[hAddr].s = headerFillStyle
        const tAddr = XLSX.utils.encode_cell({ r: summaryTotalRowIdx, c: col })
        if (summarySheet[tAddr]) summarySheet[tAddr].s = { font: { bold: true } }
      }

      XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary')

      // Sheet 2: Daily Log (same table, all rows in current sort order)
      const dailySheetRows = buildDailyRows()
      const dailySheet = XLSX.utils.aoa_to_sheet([dailyHeaders, ...dailySheetRows, buildTotalsRow()])
      dailySheet['!cols'] = [
        { wch: 15 },
        { wch: 8 },
        { wch: 12 },
        { wch: 12 },
        { wch: 11 },
        { wch: 11 },
        { wch: 14 },
        { wch: 12 },
      ]
      dailySheet['!views'] = [{ state: 'frozen', ySplit: 1 }]

      // Bold header row (with light fill) and totals row
      const totalRowIdx = dailySheetRows.length + 1
      for (let col = 0; col < dailyHeaders.length; col++) {
        const headerAddr = XLSX.utils.encode_cell({ r: 0, c: col })
        if (dailySheet[headerAddr]) {
          dailySheet[headerAddr].s = headerFillStyle
        }
        const totalAddr = XLSX.utils.encode_cell({ r: totalRowIdx, c: col })
        if (dailySheet[totalAddr]) {
          dailySheet[totalAddr].s = { font: { bold: true } }
        }
      }

      XLSX.utils.book_append_sheet(wb, dailySheet, 'Daily Log')

      const nameSlug = (employee.name || 'employee')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
      const empIdPart = employee.employee_id
        ? employee.employee_id.trim().replace(/[^a-zA-Z0-9-]+/g, '-')
        : ''
      const monthPart = formattedMonth.trim().replace(/\s+/g, '-')
      const fileName = `${[nameSlug, empIdPart, monthPart].filter(Boolean).join('-')}.xlsx`

      XLSX.writeFile(wb, fileName, { cellDates: true })
      console.log('[MonthlyReportExport] Daily rows written:', dailyRowCount)
      if (dailyRowCount === 0) {
        toast.warning(`Exported ${fileName} with 0 daily log rows`, { position: 'bottom-right' })
      } else {
        toast.success(`Exported ${fileName} (${dailyRowCount} daily rows)`, { position: 'bottom-right' })
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to export monthly report', { position: 'bottom-right' })
    }
  }

  if (!employee) return null

  const initial = (employee.name || 'U').trim().charAt(0).toUpperCase()

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-4xl max-h-[90vh] overflow-hidden rounded-2xl border border-border bg-card shadow-2xl flex flex-col animate-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-border bg-muted/20 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-full bg-primary/10 border border-primary/20 text-primary font-bold flex items-center justify-center text-sm shrink-0 shadow-2xs">
              {initial}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-bold text-foreground truncate">
                  {employee.name}
                </h3>
                {employee.employee_id && (
                  <Badge variant="outline" className="text-[11px] font-mono px-2 py-0 border-border">
                    {employee.employee_id}
                  </Badge>
                )}
                <Badge variant="secondary" className="text-[11px] font-medium">
                  {formattedMonth}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 truncate">
                {employee.designation} • {employee.department}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportTimesheet}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-all shadow-2xs font-sans cursor-pointer"
              title="Export Monthly Report (.xlsx)"
            >
              <Download size={13} />
              <span className="hidden sm:inline">Export Report</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              title="Close modal"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {/* Monthly KPI Metrics Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* Days Worked */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-border bg-card shadow-2xs">
              <span className="text-xs font-medium text-muted-foreground block font-sans">Days Worked</span>
              <div className="flex items-baseline gap-1.5 mt-1.5">
                <span className="text-xl sm:text-2xl font-bold text-foreground font-sans">
                  {kpiSummary.daysWorked}
                </span>
                <span className="text-xs text-muted-foreground font-sans">days</span>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 block font-sans">Active month presence</span>
            </div>

            {/* Total Worked Hours */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-border bg-card shadow-2xs">
              <span className="text-xs font-medium text-muted-foreground flex items-center gap-1 font-sans">
                <Clock size={11} className="text-muted-foreground shrink-0" />
                <span>Total Worked</span>
              </span>
              <span className="text-xl sm:text-2xl font-bold text-foreground mt-1.5 block font-sans">
                {kpiSummary.totalWorkedHours}
              </span>
              <span className="text-[11px] text-muted-foreground mt-1 block font-sans">Accumulated shift time</span>
            </div>

            {/* Total Active Hours */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-border bg-card shadow-2xs">
              <span className="text-xs font-medium text-muted-foreground block font-sans">Total Active</span>
              <span className="text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1.5 block font-sans">
                {kpiSummary.totalActiveHours}
              </span>
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1 block font-sans">
                {kpiSummary.efficiency}% Active Efficiency
              </span>
            </div>

            {/* Avg Active / Day */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-border bg-card shadow-2xs">
              <span className="text-xs font-medium text-muted-foreground block font-sans">Avg Active / Day</span>
              <span className="text-xl sm:text-2xl font-bold text-foreground mt-1.5 block font-sans">
                {kpiSummary.avgActivePerDayHours}
              </span>
              <span className="text-[11px] text-muted-foreground mt-1 block font-sans">Per active working day</span>
            </div>
          </div>

          {/* Daily Breakdown Timesheet Table */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs sm:text-sm font-bold text-foreground flex items-center gap-2 font-sans">
                <Calendar size={14} className="text-primary" />
                <span>Daily Log Breakdown ({formattedMonth})</span>
              </h4>
              <span className="text-[11px] text-muted-foreground font-sans">
                Showing {dailyBreakdown.length} verified working sessions
              </span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-border">
              <Table className="text-xs font-sans">
                <TableHeader className="bg-muted/40 font-semibold border-b border-border">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => setDateSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                        className="inline-flex items-center gap-1 font-semibold hover:text-foreground transition-colors cursor-pointer select-none"
                        title={dateSortOrder === 'desc' ? 'Sorted newest first (click for oldest first)' : 'Sorted oldest first (click for newest first)'}
                      >
                        <span>Date</span>
                        {dateSortOrder === 'desc' ? (
                          <ArrowDown className="w-3.5 h-3.5 text-foreground" />
                        ) : (
                          <ArrowUp className="w-3.5 h-3.5 text-foreground" />
                        )}
                      </button>
                    </TableHead>
                    <TableHead className="py-2.5 px-3">Clock In</TableHead>
                    <TableHead className="py-2.5 px-3">Clock Out</TableHead>
                    <TableHead className="py-2.5 px-3">Worked</TableHead>
                    <TableHead className="py-2.5 px-3">Active</TableHead>
                    <TableHead className="py-2.5 px-3">Efficiency</TableHead>
                    <TableHead className="py-2.5 px-3 text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border/60">
                  {sortedDailyBreakdown.length > 0 ? (
                    sortedDailyBreakdown.map((row) => (
                      <TableRow key={row.sortTime} className="hover:bg-muted/30 transition-colors">
                        <TableCell className="py-2.5 px-3 font-medium whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-foreground">{row.date}</span>
                            <span className="text-[10px] text-muted-foreground font-sans">({row.dayName})</span>
                          </div>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 font-sans text-muted-foreground whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Clock size={11} className="text-muted-foreground/70 shrink-0" />
                            <span>{row.clockIn}</span>
                          </span>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 font-sans text-muted-foreground whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Clock size={11} className="text-muted-foreground/70 shrink-0" />
                            <span>{row.clockOut}</span>
                          </span>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 font-sans font-medium text-foreground whitespace-nowrap">
                          {row.workedHours}
                        </TableCell>
                        <TableCell className="py-2.5 px-3 font-sans font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {row.activeHours}
                        </TableCell>
                        <TableCell className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <div className="w-14 h-1.5 rounded-full bg-muted overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 rounded-full"
                                style={{ width: `${row.efficiency}%` }}
                              />
                            </div>
                            <span className="font-sans text-[11px] text-foreground font-medium">
                              {row.efficiency}%
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 text-right whitespace-nowrap">
                          <Badge variant="outline" className="text-[10px] px-2 py-0 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 font-medium rounded-lg font-sans">
                            {row.status}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={7} className="py-6 text-center text-xs text-muted-foreground">
                        -
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 sm:p-4 border-t border-border bg-muted/20 flex items-center justify-between text-xs text-muted-foreground shrink-0 font-sans">
          <span>Official TripleS ERP Telemetry Timesheet</span>
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-all shadow-2xs font-sans cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

