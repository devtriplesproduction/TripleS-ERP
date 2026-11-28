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
  Check,
} from 'lucide-react'
import { PayrollResult } from '@/lib/services/payroll.service'
import { formatDate, formatDateReadable } from '@/lib/utils/date'
import { cancelPayrollDeductionAction, adjustMonthlyPayrollAction } from '@/lib/actions/payroll'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

export type PayrollDetailTab = 'summary' | 'reconciliation' | 'daily' | 'deductions'

interface PayrollDetailModalProps {
  isOpen: boolean
  onClose: () => void
  payroll: PayrollResult | null
  isFinalizedCycle?: boolean
  initialTab?: PayrollDetailTab
  onAddDeductionClick?: (employeeId: string) => void
  onDeductionsUpdated?: () => void
}

export function PayrollDetailModal({
  isOpen,
  onClose,
  payroll,
  isFinalizedCycle = false,
  initialTab = 'summary',
  onAddDeductionClick,
  onDeductionsUpdated,
}: PayrollDetailModalProps) {
  const { toast } = useToast()
  const [activeTab, setActiveTab] = useState<PayrollDetailTab>(initialTab)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [cancelTarget, setCancelTarget] = useState<{ id: string; type: string; amt: number } | null>(null)

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab)
    }
  }, [isOpen, initialTab])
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
          payroll.dailyBreakdown && payroll.dailyBreakdown.length > 0 ? (
          <Card className="bg-card/50 border-border py-3 gap-2">
            <CardHeader className="px-4 py-0 pb-1 flex flex-row items-center justify-between gap-2 flex-wrap">
              <CardTitle className="text-xs sm:text-sm flex items-center gap-2 text-foreground">
                <CalendarCheck className="h-4 w-4 text-muted-foreground" />
                Date-wise Calculation Breakdown ({payroll.dailyBreakdown.length} Days)
              </CardTitle>
              <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground rounded-sm">
                {payroll.dailyBreakdown.filter(d => d.payableFraction > 0).length} Payable Days · {payroll.dailyBreakdown.filter(d => d.deductionDays > 0).length} Deducted Days
              </Badge>
            </CardHeader>
            <CardContent className="px-0 sm:px-4 py-0">
              <div className="overflow-x-auto max-h-[380px] overflow-y-auto pt-0 border-t sm:border border-border rounded-none sm:rounded-lg">
                <table className="w-full text-[11px]">
                  <thead className="bg-background sticky top-0 z-20 border-b border-border text-muted-foreground font-semibold">
                    <tr>
                      <th className="sticky top-0 z-20 bg-background py-2 px-2 text-left whitespace-nowrap">Date</th>
                      <th className="sticky top-0 z-20 bg-background py-2 px-1.5 text-left whitespace-nowrap">Day</th>
                      <th className="sticky top-0 z-20 bg-background py-2 px-2 text-left">Activity / Classification</th>
                      <th className="sticky top-0 z-20 bg-background py-2 px-1.5 text-right whitespace-nowrap">Logged</th>
                      <th className="sticky top-0 z-20 bg-background py-2 px-1.5 text-right whitespace-nowrap">Payable</th>
                      <th className="sticky top-0 z-20 bg-background py-2 px-1.5 text-right whitespace-nowrap">Pay Frac</th>
                      <th className="sticky top-0 z-20 bg-background py-2 px-1.5 text-right whitespace-nowrap">Credit (₹)</th>
                      <th className="sticky top-0 z-20 bg-background py-2 px-1.5 text-right whitespace-nowrap">Deduct (₹)</th>
                      <th className="sticky top-0 z-20 bg-background py-2 px-1.5 text-right whitespace-nowrap">Comp-Off</th>
                      <th className="sticky top-0 z-20 bg-background py-2 px-2 text-center whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {payroll.dailyBreakdown.map(d => (
                      <tr key={d.date} className="hover:bg-muted/30 transition-colors">
                        <td className="py-1.5 px-2 font-mono text-[11px] whitespace-nowrap">{formatDate(d.date)}</td>
                        <td className="py-1.5 px-1.5 text-muted-foreground whitespace-nowrap">{d.dayOfWeek}</td>
                        <td className="py-1.5 px-2 max-w-[155px] truncate" title={d.activity + (d.notes ? ` - ${d.notes}` : '')}>
                          <span className="font-medium text-foreground block truncate">{d.activity}</span>
                          {d.notes && <span className="text-[10px] text-muted-foreground block truncate">{d.notes}</span>}
                        </td>
                        <td className="py-1.5 px-1.5 text-right font-mono whitespace-nowrap">{d.officeHoursLogged > 0 ? `${Number(d.officeHoursLogged).toFixed(2)}h` : '-'}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono whitespace-nowrap">{d.payableWorkedHours > 0 ? `${Number(d.payableWorkedHours).toFixed(2)}h` : '-'}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono font-medium whitespace-nowrap">
                          {d.payableFraction > 0 ? (
                            <span className="text-foreground">{d.payableFraction}</span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </td>
                        <td className="py-1.5 px-1.5 text-right font-mono font-medium text-foreground whitespace-nowrap">
                          {d.salaryCredit > 0 ? `₹${d.salaryCredit.toFixed(2)}` : '-'}
                        </td>
                        <td className="py-1.5 px-1.5 text-right font-mono font-medium text-muted-foreground whitespace-nowrap">
                          {d.deductionAmount > 0 ? `-₹${d.deductionAmount.toFixed(2)}` : '-'}
                        </td>
                        <td className="py-1.5 px-1.5 text-right font-mono whitespace-nowrap">
                          {d.compOffMinutesEarned > 0 ? (
                            <span className="text-foreground font-semibold">{d.compOffMinutesEarned}m ({(d.compOffMinutesEarned / 60).toFixed(1)}h)</span>
                          ) : '-'}
                        </td>
                        <td className="py-1.5 px-2 text-center whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className="text-[10px] rounded-sm px-1.5 py-0 font-medium border-border text-muted-foreground bg-muted/40"
                          >
                            {d.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
          ) : (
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
    </Dialog>
  )
}
