'use client'

import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Clock,
  Wallet,
  LayoutList,
  MinusCircle,
  Plus,
  Trash2,
  Loader2,
  Tag,
  Lock,
  CalendarCheck,
  TrendingUp,
  SlidersHorizontal,
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
  Calendar,
  X,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  BarChart3,
  Check,
} from 'lucide-react'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts'
import { PayrollResult } from '@/lib/services/payroll.service'
import { formatDate, formatDateReadable } from '@/lib/utils/date'
import { formatCanonicalDuration } from '@/lib/utils/time'
import {
  cancelPayrollDeductionAction,
  adjustMonthlyPayrollAction,
  getEmployeeSalaryChartAction,
  type EmployeeSalaryChartResult,
} from '@/lib/actions/payroll'
import {
  getCompOffSettlementSummaryAction,
  settleCompOffEncashmentAction,
} from '@/lib/actions/compoff'
import type { CompOffSettlementSummary } from '@/lib/utils/salary'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

export type PayrollDetailTab = 'summary' | 'reconciliation' | 'daily' | 'deductions' | 'salary_chart'

interface PayrollDetailModalProps {
  isOpen: boolean
  onClose: () => void
  payroll: PayrollResult | null
  year?: number
  isFinalizedCycle?: boolean
  initialTab?: PayrollDetailTab
  onAddDeductionClick?: (employeeId: string) => void
  onDeductionsUpdated?: () => void
}

type DailyBreakdownFilter = 'all' | 'issues' | 'compoff' | 'leaves_holidays'

const DAILY_STATUS_META: Record<
  string,
  { label: string; className: string }
> = {
  FULL_DAY: {
    label: 'Full Day',
    className: 'border-border text-muted-foreground bg-muted/40',
  },
  HALF_DAY: {
    label: 'Half Day',
    className: 'border-amber-500/40 text-amber-500 bg-amber-500/10',
  },
  HOLIDAY: {
    label: 'Paid Holiday',
    className: 'border-emerald-500/30 text-emerald-500 bg-emerald-500/10',
  },
  SUNDAY: {
    label: 'Sunday',
    className: 'border-border text-muted-foreground bg-muted/30',
  },
  LEAVE: {
    label: 'Leave',
    className: 'border-sky-500/30 text-sky-500 bg-sky-500/10',
  },
  UNPAID: {
    label: 'Unpaid',
    className: 'border-rose-500/40 text-rose-500 bg-rose-500/10',
  },
  ABSENT: {
    label: 'Absent',
    className: 'border-rose-500/40 text-rose-500 bg-rose-500/10',
  },
  OFF: {
    label: 'Off',
    className: 'border-border text-muted-foreground bg-muted/30',
  },
}

function formatCompOffDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return '—'
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  if (hours === 0) return `+${mins}m`
  if (mins === 0) return `+${hours}h`
  return `+${hours}h ${mins}m`
}

export function PayrollDetailModal({
  isOpen,
  onClose,
  payroll,
  year,
  isFinalizedCycle = false,
  initialTab = 'summary',
  onAddDeductionClick,
  onDeductionsUpdated,
}: PayrollDetailModalProps) {
  const { toast } = useToast()
  const [activeTab, setActiveTab] = useState<PayrollDetailTab>(initialTab)
  const [dailyFilter, setDailyFilter] = useState<DailyBreakdownFilter>('all')
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({})
  const [chartYear, setChartYear] = useState<number>(year ?? new Date().getFullYear())
  const [chartData, setChartData] = useState<EmployeeSalaryChartResult | null>(null)
  const [chartLoading, setChartLoading] = useState(false)
  const [chartError, setChartError] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [cancelTarget, setCancelTarget] = useState<{ id: string; type: string; amt: number } | null>(null)
  const [compOffSettlement, setCompOffSettlement] = useState<CompOffSettlementSummary | null>(
    payroll?.compOffSettlement ?? null
  )
  const [compOffLoading, setCompOffLoading] = useState(false)
  const [isSettlingCompOff, setIsSettlingCompOff] = useState(false)
  const [showSettleConfirm, setShowSettleConfirm] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab)
      setDailyFilter('all')
      setExpandedDates({})
      setChartYear(year ?? new Date().getFullYear())
      setChartData(null)
      setChartError(null)
      setCompOffSettlement(payroll?.compOffSettlement ?? null)
      setShowSettleConfirm(false)
    }
  }, [isOpen, initialTab, payroll?.employeeId, payroll?.compOffSettlement, year])

  useEffect(() => {
    if (!isOpen || !payroll?.isOffboarded || !payroll?.employeeId) return
    if (payroll.compOffSettlement) {
      setCompOffSettlement(payroll.compOffSettlement)
      return
    }
    let cancelled = false
    setCompOffLoading(true)
    getCompOffSettlementSummaryAction(payroll.employeeId)
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setCompOffSettlement(res.data)
        }
      })
      .finally(() => {
        if (!cancelled) setCompOffLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, payroll?.isOffboarded, payroll?.employeeId, payroll?.compOffSettlement])

  const handleConfirmSettleCompOff = async () => {
    if (!payroll?.employeeId) return
    setIsSettlingCompOff(true)
    try {
      const res = await settleCompOffEncashmentAction(payroll.employeeId)
      if (!res.success) {
        toast({
          title: 'Settlement Failed',
          description: res.error || 'Could not mark comp-off hours as paid.',
          variant: 'destructive',
        })
        return
      }
      if (res.data) {
        setCompOffSettlement(res.data)
      }
      toast({
        title: 'Comp-Off Settlement Paid',
        description: `Comp-off encashment for ${payroll.name} has been recorded in the ledger.`,
      })
      setShowSettleConfirm(false)
      onDeductionsUpdated?.()
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err?.message || 'Failed to settle comp-off encashment.',
        variant: 'destructive',
      })
    } finally {
      setIsSettlingCompOff(false)
    }
  }

  useEffect(() => {
    if (!isOpen || activeTab !== 'salary_chart' || !payroll?.employeeId) return
    let cancelled = false
    setChartLoading(true)
    setChartError(null)

    getEmployeeSalaryChartAction(payroll.employeeId, chartYear)
      .then((res) => {
        if (cancelled) return
        if (res.success) {
          setChartData(res)
        } else {
          setChartError(res.error || 'Failed to load salary chart.')
        }
      })
      .catch((err: any) => {
        if (cancelled) return
        setChartError(err?.message || 'Failed to load salary chart.')
      })
      .finally(() => {
        if (!cancelled) setChartLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [isOpen, activeTab, payroll?.employeeId, chartYear])
  const [isAdjustOpen, setIsAdjustOpen] = useState(false)
  const [adjustAmount, setAdjustAmount] = useState<string>('')
  const [adjustReason, setAdjustReason] = useState<string>('')
  const [adjusting, setAdjusting] = useState(false)

  if (!payroll) return null

  const isLocked = isFinalizedCycle || Boolean(payroll.isLocked)
  const isPartTime =
    (payroll.employmentType || '').toLowerCase() === 'part time' ||
    payroll.dailyStandardHours === 6
  const dayBasisHours = payroll.dailyStandardHours ?? (isPartTime ? 6 : 8)

  const handleCancelDeduction = async (deductionId: string, type: string, amt: number) => {
    if (isLocked) {
      toast({
        title: 'Cycle Locked',
        description: 'Cannot cancel deduction on a finalized payroll cycle. Use an audited adjustment instead.',
        variant: 'destructive'
      })
      return
    }

    setCancelTarget({ id: deductionId, type, amt })
  }

  const confirmCancelDeduction = async () => {
    if (!cancelTarget) return
    const { id: deductionId, type } = cancelTarget
    setCancelTarget(null)
    setCancellingId(deductionId)
    try {
      const res = await cancelPayrollDeductionAction(deductionId)
      if (res.success) {
        toast({
          title: 'Deduction Cancelled',
          description: `Successfully removed ${type} deduction.`,
        })
        if (onDeductionsUpdated) {
          onDeductionsUpdated()
        }
      } else {
        toast({
          title: 'Error',
          description: res.error || 'Failed to cancel deduction.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err.message || 'An error occurred.',
        variant: 'destructive',
      })
    } finally {
      setCancellingId(null)
    }
  }

  const handleApplyAdjustment = async () => {
    const numAmt = Number(adjustAmount)
    if (!Number.isFinite(numAmt) || numAmt === 0) {
      toast({ title: 'Validation Error', description: 'Enter a valid non-zero adjustment amount (positive or negative).', variant: 'destructive' })
      return
    }
    if (!adjustReason || adjustReason.trim().length < 3) {
      toast({ title: 'Validation Error', description: 'Adjustment reason must be at least 3 characters.', variant: 'destructive' })
      return
    }

    setAdjusting(true)
    try {
      const currentYear = new Date().getFullYear()
      const currentMonth = new Date().getMonth() + 1
      const res = await adjustMonthlyPayrollAction(
        currentYear,
        currentMonth,
        payroll.employeeId,
        numAmt,
        adjustReason.trim()
      )

      if (res.success) {
        toast({ title: 'Adjustment Applied', description: `Adjusted net payable by ₹${numAmt.toFixed(2)}` })
        setIsAdjustOpen(false)
        setAdjustAmount('')
        setAdjustReason('')
        if (onDeductionsUpdated) onDeductionsUpdated()
      } else {
        toast({ title: 'Adjustment Failed', description: res.error || 'Failed to apply adjustment', variant: 'destructive' })
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' })
    } finally {
      setAdjusting(false)
    }
  }

  const StatItem = ({ label, value, valueClass = "font-semibold" }: { label: string, value: React.ReactNode, valueClass?: string }) => (
    <div className="flex justify-between items-center py-2 border-b border-border/50 last:border-0 gap-2">
      <span className="text-xs sm:text-sm text-muted-foreground">{label}</span>
      <span className={`text-xs sm:text-sm ${valueClass}`}>{value}</span>
    </div>
  )

  const activeDeductions = (payroll.deductionsList || []).filter(d => d.status === 'ACTIVE')
  const proration = payroll.prorationDetail

  const sections: Array<{
    id: PayrollDetailTab
    label: string
    icon: React.ComponentType<{ className?: string }>
    count?: number
  }> = [
    { id: 'summary', label: 'Summary', icon: Wallet },
    { id: 'reconciliation', label: 'Reconciliation', icon: ShieldCheck },
    { id: 'daily', label: 'Daily Breakdown', icon: CalendarCheck },
    { id: 'deductions', label: 'Deductions', icon: MinusCircle, count: activeDeductions.length },
    { id: 'salary_chart', label: 'Salary Chart', icon: BarChart3 },
  ]
  const currentSection = sections.find((s) => s.id === activeTab) || sections[0]
  const CurrentSectionIcon = currentSection.icon

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent showCloseButton={false} className="w-[calc(100vw-1.5rem)] sm:max-w-4xl h-[calc(100dvh-2rem)] sm:h-[600px] max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden p-0 gap-0 bg-card border-border">
        <div
          data-slot="dialog-header"
          className="shrink-0 bg-card border-b border-border/50 px-4 pt-4 pb-3 sm:px-6 sm:pt-5 sm:pb-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Title row (includes mobile close X on top-right) */}
            <div className="flex items-start justify-between gap-2 min-w-0 flex-1">
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-lg sm:text-xl flex items-center gap-2 min-w-0">
                  <LayoutList className="h-5 w-5 shrink-0 text-foreground" />
                  <span className="truncate">Payroll Detail: {payroll.name}</span>
                  {isLocked && (
                    <Badge variant="outline" className="text-xs rounded-md border-border text-foreground gap-1 font-semibold shrink-0">
                      <Lock className="h-3 w-3 text-muted-foreground" />
                      Locked Snapshot
                    </Badge>
                  )}
                  {payroll.isOffboarded && (
                    <Badge variant="outline" className="text-xs rounded-md text-rose-500 border-rose-500/40 bg-rose-500/10 font-semibold shrink-0">
                      Offboarded
                    </Badge>
                  )}
                </DialogTitle>
                <div className="text-xs sm:text-sm text-muted-foreground truncate mt-0.5">
                  {payroll.department} | ID: {payroll.employeeId.slice(0, 8).toUpperCase()}
                </div>
              </div>

              <DialogClose
                render={
                  <Button
                    variant="ghost"
                    className="sm:hidden flex items-center justify-center h-8 w-8 rounded-md bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border/40 shrink-0 transition-all cursor-pointer"
                    size="icon"
                    aria-label="Close dialog"
                  />
                }
              >
                <X className="h-4 w-4" />
                <span className="sr-only">Close</span>
              </DialogClose>
            </div>

            {/* Section Dropdown + Add Deduction / Audited Adjustment + Desktop Close X */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <DropdownMenu>
                <DropdownMenuTrigger className="w-full sm:w-auto h-10 px-3 rounded-lg border border-border/80 bg-background hover:bg-muted/40 text-xs font-medium text-foreground flex items-center justify-between gap-2 cursor-pointer outline-none transition-colors shadow-2xs">
                  <span className="flex items-center gap-2 truncate">
                    <CurrentSectionIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="truncate">{currentSection.label}</span>
                    {currentSection.count !== undefined && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-muted text-muted-foreground font-semibold">
                        {currentSection.count}
                      </span>
                    )}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52 text-xs z-[120]">
                  {sections.map((sec) => {
                    const Icon = sec.icon
                    const isActive = activeTab === sec.id
                    return (
                      <DropdownMenuItem
                        key={sec.id}
                        onClick={() => setActiveTab(sec.id)}
                        className={cn(
                          'cursor-pointer justify-between',
                          isActive && 'bg-muted font-semibold text-foreground'
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                          <span>{sec.label}</span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          {sec.count !== undefined && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-secondary text-foreground font-semibold">
                              {sec.count}
                            </span>
                          )}
                          {isActive && <Check className="h-3.5 w-3.5 text-foreground" />}
                        </span>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>

              <div className="flex items-center gap-2">
                {!isLocked && onAddDeductionClick && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onClose()
                      onAddDeductionClick(payroll.employeeId)
                    }}
                    className="h-10 sm:h-9 flex-1 sm:flex-initial gap-1.5 text-xs rounded-lg cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Deduction
                  </Button>
                )}
                {isLocked && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsAdjustOpen(true)}
                    className="h-10 sm:h-9 flex-1 sm:flex-initial gap-1.5 text-xs rounded-lg cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Audited Adjustment
                  </Button>
                )}
                <DialogClose
                  render={
                    <Button
                      variant="ghost"
                      className="hidden sm:flex items-center justify-center h-9 w-9 rounded-md bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border/40 shrink-0 transition-all cursor-pointer"
                      size="icon"
                      aria-label="Close dialog"
                    />
                  }
                >
                  <X className="h-4 w-4" />
                  <span className="sr-only">Close</span>
                </DialogClose>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 pt-4 sm:px-6 sm:pb-6 space-y-4">
        {/* TAB 1: SUMMARY */}
        {activeTab === 'summary' && (
          <>
        {/* Proration Detail Card (if employee joined/left mid-month or had a hike) */}
        {proration && proration.isProrated && (
          <div className="bg-muted/40 border border-border rounded-lg p-3.5 text-xs text-foreground space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <CalendarCheck className="h-4 w-4 text-muted-foreground" />
              <span>Prorated Payroll Period</span>
              <Badge variant="outline" className="text-[10px] rounded-sm text-muted-foreground border-border">
                {proration.eligibleWorkingDays} / {proration.scheduledWorkingDays} Working Days
              </Badge>
            </div>
            <p className="text-muted-foreground">
              {proration.reason || `Active employment period: ${formatDate(proration.effectiveStartDate)} to ${formatDate(proration.effectiveEndDate)}. Absence deductions are only calculated within this window.`}
            </p>

            {proration.hikeSplits && proration.hikeSplits.length > 0 && (
              <div className="mt-2 space-y-1">
                <span className="font-semibold text-foreground flex items-center gap-1">
                  <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
                  Salary Revision Split Breakdown:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {proration.hikeSplits.map((split, i) => (
                    <div key={i} className="p-2 bg-background/80 rounded border border-border text-[11px] space-y-0.5">
                      <div className="flex justify-between font-medium">
                        <span>{formatDate(split.startDate)} → {formatDate(split.endDate)}</span>
                        <span className="font-bold text-foreground">₹{split.subtotal.toFixed(2)}</span>
                      </div>
                      <div className="text-muted-foreground flex justify-between">
                        <span>Rate: ₹{split.rate.toLocaleString('en-IN')}/mo</span>
                        <span>{split.workingDays} working days</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mt-2">
          {/* Salary Breakdown */}
          <Card className="bg-card/50 border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-xs sm:text-sm flex items-center gap-2 text-foreground">
                <Wallet className="h-4 w-4" />
                Financial Breakdown
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <StatItem label="Applicable Base Pay" value={`₹${payroll.salary.toFixed(2)}`} />
              <StatItem label="Cash Overtime" value="₹0.00 (All OT → Comp-Off)" valueClass="font-medium text-muted-foreground" />
              <StatItem
                label="Attendance Deduction (-)"
                value={`₹${(payroll.attendanceDeduction ?? payroll.unpaidLeaveDeduction).toFixed(2)}`}
                valueClass="font-semibold text-foreground"
              />
              <StatItem
                label="Employee Deductions (-)"
                value={`₹${(payroll.manualDeductions || 0).toFixed(2)}`}
                valueClass={`font-semibold ${(payroll.manualDeductions || 0) > 0 ? 'text-foreground' : 'text-muted-foreground'}`}
              />
              <StatItem label="Total Deductions (-)" value={`₹${payroll.totalDeductions.toFixed(2)}`} valueClass="font-bold text-foreground" />

              <div className="mt-4 pt-4 border-t border-border flex justify-between items-center">
                <span className="font-bold text-sm sm:text-base text-foreground">Net Payable</span>
                <span className="text-base sm:text-lg font-bold text-foreground">₹{payroll.netPayable.toFixed(2)}</span>
              </div>
            </CardContent>
          </Card>

          {/* Time & Attendance */}
          <Card className="bg-card/50 border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-xs sm:text-sm flex items-center gap-2 text-foreground">
                <Clock className="h-4 w-4" />
                Time & Attendance
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <StatItem label={`Standard Expected Hrs (${dayBasisHours}h/day)`} value={`${payroll.standardHours.toFixed(1)}h`} />
              <StatItem label="Actual Worked Hrs" value={`${payroll.actualWorkedHours.toFixed(1)}h`} />
              <StatItem label="Paid Leave Credited Hrs" value={`${payroll.creditedLeaveHours.toFixed(1)}h`} />
              <StatItem label="Unpaid Leave Hrs" value={`${payroll.unpaidLeaveHours.toFixed(1)}h`} valueClass="text-muted-foreground" />
              <StatItem label="Paid Holidays Hrs" value={`${payroll.paidHolidayHours.toFixed(1)}h`} />
              <StatItem label="WFH Hours" value={`${payroll.wfhHours.toFixed(1)}h`} />

              <div className="mt-4 pt-4 border-t border-border space-y-1">
                {payroll.daysFullDay !== undefined && (
                  <StatItem
                    label={isPartTime ? "Full Working Days (4h–6h+)" : "Full Working Days (8h+)"}
                    value={payroll.daysFullDay.toString()}
                    valueClass="text-foreground font-semibold"
                  />
                )}
                <StatItem
                  label={isPartTime ? "Half Days (N/A for Part Time)" : "Half Days (4h-7h59m)"}
                  value={isPartTime ? "N/A" : payroll.daysHalfDay.toString()}
                />
                <StatItem label="Unpaid Days (<4h)" value={payroll.daysUnpaidLeaveEod.toString()} valueClass="text-muted-foreground" />
                {payroll.daysAbsent !== undefined && payroll.daysAbsent > 0 && (
                  <StatItem label="Absent Days (Unexcused)" value={payroll.daysAbsent.toString()} valueClass="text-foreground font-semibold" />
                )}
                <StatItem
                  label="Comp Off Earned (Informational)"
                  value={`${(payroll.compOffMinutesEarned / 60).toFixed(1)} hrs (${payroll.compOffMinutesEarned} mins)`}
                  valueClass="text-foreground font-semibold"
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Comp-Off Encashment (Final Settlement) Card for Offboarded Employees */}
        {payroll.isOffboarded && (
          <Card className="bg-card/50 border-amber-500/30">
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-xs sm:text-sm flex items-center gap-2 text-foreground">
                <Clock className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                Comp-Off Encashment (Final Settlement)
              </CardTitle>
              <div className="flex items-center gap-2">
                {compOffLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                ) : compOffSettlement?.isAlreadySettled ? (
                  <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                    Settled
                  </Badge>
                ) : (compOffSettlement?.remainingCompHours ?? 0) > 0 ? (
                  <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400">
                    Pending Encashment
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-border text-muted-foreground">
                    No Comp Balance
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {compOffSettlement ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-2.5 rounded-lg border border-border bg-background/50">
                      <div className="text-[10px] text-muted-foreground">Remaining Comp Hours</div>
                      <div className="font-bold font-mono text-foreground mt-0.5 text-sm">
                        {compOffSettlement.remainingCompHours}h
                      </div>
                    </div>
                    <div
                      className="p-2.5 rounded-lg border border-border bg-background/50"
                      title={`₹${compOffSettlement.currentMonthlySalary.toLocaleString('en-IN')} ÷ ${compOffSettlement.standardMonthlyHours}h`}
                    >
                      <div className="text-[10px] text-muted-foreground">Current Hourly Salary</div>
                      <div className="font-bold font-mono text-foreground mt-0.5 text-sm">
                        ₹{compOffSettlement.currentHourlySalary.toFixed(2)}/hr
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg border border-border bg-background/50">
                      <div className="text-[10px] text-muted-foreground">Comp Hours Payout</div>
                      <div className="font-bold font-mono text-amber-700 dark:text-amber-400 mt-0.5 text-sm">
                        ₹{compOffSettlement.compHoursSalary.toFixed(2)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg border border-border bg-background/50">
                      <div className="text-[10px] text-muted-foreground">Total Full &amp; Final Payable</div>
                      <div className="font-bold font-mono text-foreground mt-0.5 text-sm">
                        ₹{(Number(payroll.netPayable || 0) + compOffSettlement.compHoursSalary).toFixed(2)}
                      </div>
                    </div>
                  </div>

                  {!compOffSettlement.isAlreadySettled && compOffSettlement.remainingCompHours > 0 && (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-[11px] text-muted-foreground">
                        Marking paid debits {compOffSettlement.remainingCompHours}h from the comp-off ledger as final settlement.
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setShowSettleConfirm(true)}
                        disabled={isSettlingCompOff}
                        className="h-8 text-xs gap-1.5 border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 hover:text-amber-300 cursor-pointer shrink-0"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Comp Hours Paid
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-xs text-muted-foreground py-2">
                  {compOffLoading ? 'Loading comp-off settlement details...' : 'No comp-off settlement data available.'}
                </div>
              )}
            </CardContent>
          </Card>
        )}
          </>
        )}

        {/* TAB 2: RECONCILIATION */}
        {activeTab === 'reconciliation' && (
          payroll.reconciliation ? (
          <Card className="bg-card/50 border-border">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-xs sm:text-sm flex items-center gap-2 text-foreground">
                <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                Automated Reconciliation Audit
              </CardTitle>
              <Badge
                variant="outline"
                className="text-xs rounded-md gap-1 font-semibold border-border text-foreground bg-muted/40"
              >
                {payroll.reconciliation.status === 'RECONCILED' ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" />
                    100% Reconciled
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3 w-3" />
                    Discrepancy Detected
                  </>
                )}
              </Badge>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-border bg-background/50 space-y-1">
                <span className="font-semibold text-foreground flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                  Scheduled Working Days Baseline
                </span>
                <div className="flex justify-between text-muted-foreground">
                  <span>Payable Days:</span>
                  <span className="font-medium text-foreground">{payroll.reconciliation.payableDays} days</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Deducted Days:</span>
                  <span className="font-medium text-foreground">{payroll.reconciliation.deductedDays} days</span>
                </div>
                <div className="pt-1 border-t border-border/50 flex justify-between font-semibold">
                  <span>Total Accounted:</span>
                  <span className="text-foreground">{payroll.reconciliation.payableDays + payroll.reconciliation.deductedDays} / {payroll.reconciliation.scheduledWorkingDays} scheduled days</span>
                </div>
                <div className="pt-1 text-[10px] text-muted-foreground flex justify-between">
                  <span>Divisor Policy:</span>
                  <span className="font-mono text-foreground">
                    {payroll.reconciliation.divisorMode === 'fixed_26' ? 'Fixed (26 Days)' : `Mon–Sat (${payroll.reconciliation.scheduledWorkingDays} Days)`}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-border bg-background/50 space-y-1">
                <span className="font-semibold text-foreground flex items-center gap-1.5">
                  <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
                  Financial Baseline Reconciliation
                </span>
                <div className="flex justify-between text-muted-foreground">
                  <span>Net Payable:</span>
                  <span className="font-medium text-foreground">₹{payroll.reconciliation.netPayable.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Total Deductions:</span>
                  <span className="font-medium text-foreground">₹{payroll.reconciliation.totalDeductions.toFixed(2)}</span>
                </div>
                <div className="pt-1 border-t border-border/50 flex justify-between font-semibold">
                  <span>Reconciled Sum:</span>
                  <span className="text-foreground">₹{(payroll.reconciliation.netPayable + payroll.reconciliation.totalDeductions).toFixed(2)} / ₹{payroll.reconciliation.baseSalary.toFixed(2)}</span>
                </div>
                <div className="pt-1 text-[10px] text-muted-foreground flex justify-between">
                  <span>Daily Rate:</span>
                  <span className="font-mono text-foreground">
                    ₹{(payroll.reconciliation.dailyRate || (payroll.salary / (payroll.reconciliation.scheduledWorkingDays || 26))).toFixed(2)}/day
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
          ) : (
            <div className="text-center py-10 text-xs sm:text-sm text-muted-foreground border border-dashed border-border rounded-lg">
              No reconciliation audit data available for this record.
            </div>
          )
        )}

        {/* TAB 3: DAILY BREAKDOWN */}
        {activeTab === 'daily' && (
          payroll.dailyBreakdown && payroll.dailyBreakdown.length > 0 ? (() => {
            const allDays = payroll.dailyBreakdown
            const isIssueDay = (d: (typeof allDays)[number]) =>
              d.deductionDays > 0 ||
              d.deductionAmount > 0 ||
              d.status === 'UNPAID' ||
              d.status === 'ABSENT' ||
              (d.status === 'HALF_DAY' && d.deductionDays > 0)
            const isCompOffDay = (d: (typeof allDays)[number]) => d.compOffMinutesEarned > 0
            const isLeaveOrHolidayDay = (d: (typeof allDays)[number]) =>
              d.status === 'LEAVE' ||
              d.status === 'HOLIDAY' ||
              (d.activity || '').includes('Leave') ||
              (d.activity || '').includes('Compensatory Off')

            const filterOptions: Array<{
              id: DailyBreakdownFilter
              label: string
              count: number
            }> = [
              { id: 'all', label: 'All', count: allDays.length },
              { id: 'issues', label: 'Deductions / Issues', count: allDays.filter(isIssueDay).length },
              { id: 'compoff', label: 'Comp-Off Earned', count: allDays.filter(isCompOffDay).length },
              { id: 'leaves_holidays', label: 'Leaves & Holidays', count: allDays.filter(isLeaveOrHolidayDay).length },
            ]

            const filteredDays = allDays.filter((d) => {
              if (dailyFilter === 'issues') return isIssueDay(d)
              if (dailyFilter === 'compoff') return isCompOffDay(d)
              if (dailyFilter === 'leaves_holidays') return isLeaveOrHolidayDay(d)
              return true
            })

            const toggleRow = (dateKey: string) => {
              setExpandedDates((prev) => ({ ...prev, [dateKey]: !prev[dateKey] }))
            }

            return (
              <Card className="bg-card/50 border-border py-3 gap-2.5">
                <CardHeader className="px-4 py-0 space-y-2.5">
                  <div className="flex flex-row items-center justify-between gap-2 flex-wrap">
                    <CardTitle className="text-xs sm:text-sm flex items-center gap-2 text-foreground">
                      <CalendarCheck className="h-4 w-4 text-muted-foreground" />
                      Date-wise Calculation Breakdown ({allDays.length} Days)
                    </CardTitle>
                    <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground rounded-sm">
                      {allDays.filter(d => d.payableFraction > 0).length} Payable Days · {allDays.filter(d => d.deductionDays > 0).length} Deducted Days
                    </Badge>
                  </div>

                  {/* Quick Filter Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {filterOptions.map((opt) => {
                      const isActive = dailyFilter === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDailyFilter(opt.id)}
                          className={cn(
                            'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer',
                            isActive
                              ? 'bg-foreground text-background border-foreground'
                              : 'bg-background/60 text-muted-foreground border-border hover:text-foreground hover:bg-muted/50'
                          )}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={cn(
                              'text-[10px] px-1.5 py-0 rounded-full font-semibold',
                              isActive
                                ? 'bg-background/20 text-background'
                                : 'bg-muted text-muted-foreground'
                            )}
                          >
                            {opt.count}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </CardHeader>

                <CardContent className="px-0 sm:px-4 py-0">
                  <div className="overflow-x-auto max-h-[360px] overflow-y-auto pt-0 border-t sm:border border-border rounded-none sm:rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-background sticky top-0 z-20 border-b border-border text-muted-foreground font-semibold text-[11px]">
                        <tr>
                          <th className="sticky top-0 z-20 bg-background py-2 px-2.5 text-left whitespace-nowrap">Date</th>
                          <th className="sticky top-0 z-20 bg-background py-2 px-2 text-left whitespace-nowrap">Day</th>
                          <th className="sticky top-0 z-20 bg-background py-2 px-2.5 text-left">Activity</th>
                          <th className="sticky top-0 z-20 bg-background py-2 px-2.5 text-right whitespace-nowrap">Hours</th>
                          <th className="sticky top-0 z-20 bg-background py-2 px-2.5 text-right whitespace-nowrap">Comp-Off</th>
                          <th className="sticky top-0 z-20 bg-background py-2 px-2.5 text-right whitespace-nowrap">Pay (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {filteredDays.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-xs text-muted-foreground">
                              No days match this filter.
                            </td>
                          </tr>
                        ) : (
                          filteredDays.map((d) => {
                            const isExpanded = Boolean(expandedDates[d.date])
                            const isRoutineOff =
                              (d.status === 'OFF' || d.status === 'SUNDAY') &&
                              d.compOffMinutesEarned <= 0
                            const statusMeta = DAILY_STATUS_META[d.status] ?? {
                              label: d.status,
                              className: 'border-border text-muted-foreground bg-muted/40',
                            }
                            const shortDate = formatDateReadable(d.date).split(' ').slice(0, 2).join(' ')

                            return (
                              <React.Fragment key={d.date}>
                                <tr
                                  onClick={() => toggleRow(d.date)}
                                  className={cn(
                                    'hover:bg-muted/30 transition-colors cursor-pointer select-none',
                                    isRoutineOff && 'opacity-60',
                                    isExpanded && 'bg-muted/20'
                                  )}
                                >
                                  {/* 1. Date */}
                                  <td className="py-2 px-2.5 font-mono text-[11px] font-medium text-foreground whitespace-nowrap align-top">
                                    {shortDate || formatDate(d.date)}
                                  </td>

                                  {/* 2. Day */}
                                  <td className="py-2 px-2 text-[11px] text-muted-foreground whitespace-nowrap align-top">
                                    {d.dayOfWeek}
                                  </td>

                                  {/* 2. Activity + Status Badge */}
                                  <td className="py-2 px-2.5 align-top min-w-[200px]">
                                    <div className="flex items-start gap-1.5">
                                      {isExpanded ? (
                                        <ChevronDown className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground" />
                                      ) : (
                                        <ChevronRight className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground" />
                                      )}
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-medium text-foreground leading-snug">
                                          {d.activity}
                                        </span>
                                        <Badge
                                          variant="outline"
                                          className={cn(
                                            'text-[10px] rounded-sm px-1.5 py-0 font-medium leading-4 shrink-0',
                                            statusMeta.className
                                          )}
                                        >
                                          {statusMeta.label}
                                        </Badge>
                                      </div>
                                    </div>
                                  </td>

                                  {/* 4. Hours */}
                                  <td className="py-2 px-2.5 text-right font-mono whitespace-nowrap align-top">
                                    {d.officeHoursLogged > 0 ? (
                                      <span className="text-foreground">
                                        {formatCanonicalDuration(d.officeHoursLogged)}
                                      </span>
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </td>

                                  {/* 5. Comp-Off */}
                                  <td className="py-2 px-2.5 text-right font-mono whitespace-nowrap align-top">
                                    {d.compOffMinutesEarned > 0 ? (
                                      <span className="text-foreground font-semibold">
                                        {formatCompOffDuration(d.compOffMinutesEarned)}
                                      </span>
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </td>

                                  {/* 6. Pay (₹) */}
                                  <td className="py-2 px-2.5 text-right font-mono whitespace-nowrap align-top">
                                    {d.salaryCredit <= 0 && d.deductionAmount <= 0 ? (
                                      <span className="text-muted-foreground">—</span>
                                    ) : (
                                      <div className="flex flex-col items-end">
                                        {d.salaryCredit > 0 && (
                                          <span className="font-medium text-foreground">
                                            +₹{d.salaryCredit.toFixed(2)}
                                          </span>
                                        )}
                                        {d.deductionAmount > 0 && (
                                          <span className="font-medium text-rose-500">
                                            -₹{d.deductionAmount.toFixed(2)}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr className={cn('bg-muted/20', isRoutineOff && 'opacity-70')}>
                                    <td colSpan={6} className="px-3 pb-2.5 pt-0.5">
                                      <div className="ml-5 pl-2.5 border-l-2 border-border text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
                                        <span className="font-mono text-foreground/80">
                                          Pay Frac: {d.payableFraction}
                                        </span>
                                        {d.deductionDays > 0 && (
                                          <span className="font-mono text-rose-500">
                                            Deducted: {d.deductionDays}d
                                          </span>
                                        )}
                                        {d.notes ? (
                                          <span className="text-muted-foreground">{d.notes}</span>
                                        ) : (
                                          <span className="italic text-muted-foreground/70">No additional notes</span>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            )
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )
          })() : (
            <div className="text-center py-10 text-xs sm:text-sm text-muted-foreground border border-dashed border-border rounded-lg">
              No daily calculation breakdown available for this record.
            </div>
          )
        )}

        {/* TAB 4: DEDUCTIONS */}
        {activeTab === 'deductions' && (
        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <CardTitle className="text-xs sm:text-sm flex items-center gap-2 text-foreground">
              <MinusCircle className="h-4 w-4 text-muted-foreground" />
              Employee-Specific Deductions ({activeDeductions.length})
            </CardTitle>
            {activeDeductions.length > 0 && (
              <span className="text-xs font-semibold text-foreground">
                Total: -₹{(payroll.manualDeductions || 0).toFixed(2)}
              </span>
            )}
          </CardHeader>
          <CardContent>
            {activeDeductions.length === 0 ? (
              <div className="text-center py-6 text-xs sm:text-sm text-muted-foreground border border-dashed border-border rounded-lg">
                No custom deductions recorded for this employee this month.
              </div>
            ) : (
              <div className="space-y-2">
                {activeDeductions.map(d => (
                  <div
                    key={d.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg border border-border bg-background/50 gap-2 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground flex items-center gap-1">
                          <Tag className="h-3 w-3 text-muted-foreground" />
                          {d.deduction_type}
                        </span>
                        <span className="font-bold text-foreground text-sm">
                          -₹{Number(d.amount).toFixed(2)}
                        </span>
                      </div>
                      <p className="text-muted-foreground">
                        <span className="font-medium text-foreground/80">Reason:</span> {d.reason}
                      </p>
                      {d.notes && (
                        <p className="text-muted-foreground/80 italic text-[11px]">
                          Note: {d.notes}
                        </p>
                      )}
                    </div>
                    {!isLocked && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleCancelDeduction(d.id, d.deduction_type, Number(d.amount))}
                        disabled={cancellingId === d.id}
                        className="self-end sm:self-center h-8 text-muted-foreground hover:text-foreground hover:bg-muted px-2 text-xs gap-1 rounded-md"
                      >
                        {cancellingId === d.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Cancel
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        )}

        {/* TAB 5: SALARY CHART */}
        {activeTab === 'salary_chart' && (
          <Card className="bg-card/50 border-border py-3 gap-3">
            <CardHeader className="px-4 py-0 flex flex-row items-center justify-between gap-2 flex-wrap">
              <CardTitle className="text-xs sm:text-sm flex items-center gap-2 text-foreground">
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
                Monthly Salary Chart ({chartYear})
              </CardTitle>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="h-7 w-7 cursor-pointer"
                  onClick={() => setChartYear((y) => y - 1)}
                  disabled={chartLoading}
                  aria-label="Previous year"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="px-2 text-xs font-mono font-semibold text-foreground min-w-[46px] text-center">
                  {chartYear}
                </span>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="h-7 w-7 cursor-pointer"
                  onClick={() => setChartYear((y) => y + 1)}
                  disabled={chartLoading || chartYear >= new Date().getFullYear()}
                  aria-label="Next year"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </CardHeader>

            <CardContent className="px-4 py-0 space-y-3">
              {chartLoading ? (
                <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading 12-month salary data...
                </div>
              ) : chartError ? (
                <div className="text-center py-10 text-xs text-rose-500 border border-dashed border-border rounded-lg">
                  {chartError}
                </div>
              ) : (
                <>
                  {/* Average & Summary Metrics */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-lg border border-border bg-background/60">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">
                        Average Net Salary
                      </div>
                      <div className="text-sm sm:text-base font-bold font-mono text-foreground mt-0.5">
                        ₹{(chartData?.averageNetSalary || 0).toLocaleString('en-IN', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        Across {chartData?.monthsWithData || 0} active {(chartData?.monthsWithData || 0) === 1 ? 'month' : 'months'}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg border border-border bg-background/60">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">
                        Average Base Salary
                      </div>
                      <div className="text-sm sm:text-base font-bold font-mono text-foreground mt-0.5">
                        ₹{(chartData?.averageBaseSalary || 0).toLocaleString('en-IN', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        Monthly scheduled baseline
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg border border-border bg-background/60">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">
                        Total Paid ({chartYear})
                      </div>
                      <div className="text-sm sm:text-base font-bold font-mono text-foreground mt-0.5">
                        ₹{(chartData?.totalNetPaid || 0).toLocaleString('en-IN', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        Net payable year-to-date
                      </div>
                    </div>
                  </div>

                  {/* Line Chart (All 12 Months + Average Reference Line) */}
                  <div className="w-full h-[260px] rounded-lg border border-border bg-background/40 p-2 pt-3">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={chartData?.months || []}
                        margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.5} vertical={false} />
                        <XAxis
                          dataKey="monthLabel"
                          tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={48}
                          tickFormatter={(v) =>
                            v >= 1000 ? `₹${(v / 1000).toFixed(0)}k` : `₹${v}`
                          }
                        />
                        <Tooltip
                          cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: '3 3', strokeOpacity: 0.5 }}
                          content={({ active, payload }) => {
                            if (!active || !payload || !payload.length) return null
                            const point = payload[0].payload
                            return (
                              <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md space-y-1">
                                <div className="font-semibold text-foreground flex items-center justify-between gap-3">
                                  <span>{point.monthLabel} {chartYear}</span>
                                  <span className="text-[10px] font-normal text-muted-foreground">
                                    {!point.hasData ? 'No Data' : point.isFinalized ? 'Finalized' : 'Estimated'}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-4 font-mono text-[11px]">
                                  <span className="text-muted-foreground">Base:</span>
                                  <span className="text-foreground">₹{Number(point.baseSalary).toFixed(2)}</span>
                                </div>
                                <div className="flex justify-between gap-4 font-mono text-[11px]">
                                  <span className="text-muted-foreground">Deductions:</span>
                                  <span className="text-rose-500">-₹{Number(point.totalDeductions).toFixed(2)}</span>
                                </div>
                                <div className="flex justify-between gap-4 font-mono text-[11px] pt-1 border-t border-border/60 font-semibold">
                                  <span className="text-muted-foreground">Net Payable:</span>
                                  <span className="text-foreground">₹{Number(point.netPayable).toFixed(2)}</span>
                                </div>
                              </div>
                            )
                          }}
                        />
                        {(chartData?.averageNetSalary || 0) > 0 && (
                          <ReferenceLine
                            y={chartData?.averageNetSalary}
                            stroke="#f59e0b"
                            strokeDasharray="4 4"
                            strokeWidth={1.5}
                            label={{
                              value: `Avg ₹${Math.round(chartData?.averageNetSalary || 0).toLocaleString('en-IN')}`,
                              position: 'insideTopRight',
                              fill: '#f59e0b',
                              fontSize: 10,
                            }}
                          />
                        )}
                        <Line
                          type="monotone"
                          dataKey="netPayable"
                          stroke="var(--foreground)"
                          strokeWidth={2}
                          dot={{ r: 3.5, fill: 'var(--background)', stroke: 'var(--foreground)', strokeWidth: 2 }}
                          activeDot={{ r: 5, fill: 'var(--foreground)', stroke: 'var(--background)', strokeWidth: 2 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* Audited Adjustment Sub-Modal */}
        {isAdjustOpen && (
          <div className="mt-4 p-4 border border-border rounded-lg bg-muted/40 space-y-3">
            <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4" />
              Audited Payroll Adjustment (Finalized Snapshot)
            </h4>
            <p className="text-xs text-muted-foreground">
              Direct edits to finalized snapshots are prohibited. Adjustments create an auditable transaction trace on this record.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Adjustment Amount (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="+500 or -500"
                  value={adjustAmount}
                  onChange={e => setAdjustAmount(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Audit Reason</Label>
                <Input
                  type="text"
                  placeholder="e.g. Retroactive bonus or missing reimbursement"
                  value={adjustReason}
                  onChange={e => setAdjustReason(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button size="sm" variant="ghost" onClick={() => setIsAdjustOpen(false)} disabled={adjusting}>
                Cancel
              </Button>
              <Button size="sm" className="bg-foreground text-background hover:bg-foreground/90 font-medium shadow-xs rounded-md" onClick={handleApplyAdjustment} disabled={adjusting}>
                {adjusting ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                Save Audited Adjustment
              </Button>
            </div>
          </div>
        )}
        </div>
      </DialogContent>
      <ConfirmModal
        open={!!cancelTarget}
        title="Cancel Payroll Deduction"
        description={`Are you sure you want to cancel the ${cancelTarget?.type} deduction of ₹${cancelTarget?.amt.toFixed(2)}?`}
        confirmText="Cancel Deduction"
        cancelText="Keep"
        variant="destructive"
        onConfirm={confirmCancelDeduction}
        onOpenChange={(open) => !open && setCancelTarget(null)}
      />
      <ConfirmModal
        open={showSettleConfirm}
        title="Mark Comp-Off Hours Paid"
        description={
          compOffSettlement
            ? `Confirm final settlement payout of ₹${compOffSettlement.compHoursSalary.toFixed(2)} (${compOffSettlement.remainingCompHours}h @ ₹${compOffSettlement.currentHourlySalary.toFixed(2)}/hr) for ${payroll.name}? This will debit the comp-off ledger to 0h.`
            : 'Confirm comp-off final settlement payout?'
        }
        confirmText={isSettlingCompOff ? 'Settling...' : 'Mark Paid'}
        cancelText="Cancel"
        onConfirm={handleConfirmSettleCompOff}
        onOpenChange={(open) => !isSettlingCompOff && setShowSettleConfirm(open)}
      />
    </Dialog>
  )
}
