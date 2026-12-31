'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  Mail,
  Send,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Bell,
  Search,
  Lock,
  Loader2,
  ShieldCheck,
  SkipForward,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { MonthYearPicker } from '@/components/common/MonthYearPicker'
import {
  getPayslipDispatchOverviewAction,
  resendFailedPayslipsAction,
  resendSinglePayslipAction,
  previewPayslipPdfAction,
  type PayslipDispatchOverviewResponse,
} from '@/lib/actions/payslip-communications'
import type { PayslipDispatchRecord } from '@/lib/services/payslip-dispatch.service'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function formatINR(val: number): string {
  return '₹' + Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

export interface PayrollCommunicationsPanelProps {
  month?: number
  year?: number
  onMonthYearChange?: (month: number, year: number) => void
  hideHeaderMonthPicker?: boolean
  refreshTrigger?: number
  onOverviewLoaded?: (overview: PayslipDispatchOverviewResponse | null) => void
}

export function PayrollCommunicationsPanel({
  month: controlledMonth,
  year: controlledYear,
  onMonthYearChange,
  hideHeaderMonthPicker = false,
  refreshTrigger = 0,
  onOverviewLoaded,
}: PayrollCommunicationsPanelProps = {}) {
  const now = new Date()
  const [internalYear, setInternalYear] = useState<number>(now.getFullYear())
  const [internalMonth, setInternalMonth] = useState<number>(now.getMonth() + 1)
  const year = controlledYear ?? internalYear
  const month = controlledMonth ?? internalMonth
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SENT' | 'FAILED' | 'SKIPPED' | 'PENDING'>('ALL')

  const [loading, setLoading] = useState(true)
  const [isBulkRetrying, setIsBulkRetrying] = useState(false)
  const [retryingId, setRetryingId] = useState<string | null>(null)
  const [previewingId, setPreviewingId] = useState<string | null>(null)
  const [overview, setOverview] = useState<PayslipDispatchOverviewResponse | null>(null)

  const loadOverview = useCallback(async (targetYear: number, targetMonth: number) => {
    setLoading(true)
    try {
      const res = await getPayslipDispatchOverviewAction(targetYear, targetMonth)
      setOverview(res)
      onOverviewLoaded?.(res)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to load payslip dispatch status')
    } finally {
      setLoading(false)
    }
  }, [onOverviewLoaded])

  useEffect(() => {
    loadOverview(year, month)
  }, [year, month, refreshTrigger, loadOverview])

  // Hide panel cleanly if caller is not Admin / HR (RBAC 403)
  if (overview && overview.status === 403) {
    return null
  }

  const dispatches: PayslipDispatchRecord[] = overview?.dispatches || []
  const filteredDispatches = dispatches.filter((row) => {
    const matchesStatus = statusFilter === 'ALL' || row.email_status === statusFilter
    const q = searchQuery.trim().toLowerCase()
    const matchesSearch =
      !q ||
      (row.employee_name || '').toLowerCase().includes(q) ||
      (row.employee_id || '').toLowerCase().includes(q) ||
      (row.recipient_email || '').toLowerCase().includes(q)
    return matchesStatus && matchesSearch
  })

  const handleBulkRetry = async () => {
    setIsBulkRetrying(true)
    try {
      const res = await resendFailedPayslipsAction(year, month)
      if (!res.success) {
        toast.error(res.error || 'Failed to resend pending/failed payslips')
        return
      }
      const s = res.summary
      if (!s || s.total === 0) {
        toast.info('All finalized employees have already received their salary slips.')
      } else {
        toast.success(`Dispatch finished: ${s.emailsSent} sent, ${s.emailsFailed} failed, ${s.emailsSkipped} skipped.`)
      }
      await loadOverview(year, month)
    } finally {
      setIsBulkRetrying(false)
    }
  }

  const handleSingleRetry = async (employeeId: string, employeeName?: string | null) => {
    setRetryingId(employeeId)
    try {
      const res = await resendSinglePayslipAction(year, month, employeeId)
      if (!res.success) {
        toast.error(res.error || 'Failed to resend salary slip')
        return
      }
      const outcome = res.summary?.results?.[0]
      if (outcome?.emailStatus === 'SENT') {
        toast.success(`Salary slip resent to ${employeeName || employeeId} from hr@triplesproduction.com`)
      } else {
        toast.error(outcome?.error || `Could not send slip to ${employeeName || employeeId}`)
      }
      await loadOverview(year, month)
    } finally {
      setRetryingId(null)
    }
  }

  const handlePreviewPdf = async (employeeId: string) => {
    setPreviewingId(employeeId)
    try {
      const res = await previewPayslipPdfAction(year, month, employeeId)
      if (!res.success || !res.base64) {
        toast.error(res.error || 'Failed to generate payslip preview')
        return
      }
      const byteChars = atob(res.base64)
      const byteNumbers = new Array(byteChars.length)
      for (let i = 0; i < byteChars.length; i++) {
        byteNumbers[i] = byteChars.charCodeAt(i)
      }
      const blob = new Blob([new Uint8Array(byteNumbers)], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank', 'noopener,noreferrer')
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } finally {
      setPreviewingId(null)
    }
  }

  const renderEmailBadge = (status: PayslipDispatchRecord['email_status']) => {
    switch (status) {
      case 'SENT':
        return (
          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1">
            <CheckCircle2 className="h-3 w-3" />
            Sent
          </Badge>
        )
      case 'FAILED':
        return (
          <Badge variant="outline" className="bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30 gap-1">
            <XCircle className="h-3 w-3" />
            Failed
          </Badge>
        )
      case 'SKIPPED':
        return (
          <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 gap-1">
            <SkipForward className="h-3 w-3" />
            Skipped
          </Badge>
        )
      default:
        return (
          <Badge variant="outline" className="bg-muted text-muted-foreground gap-1">
            <Clock className="h-3 w-3" />
            Pending
          </Badge>
        )
    }
  }

  const renderNotifBadge = (status: PayslipDispatchRecord['notification_status']) => {
    switch (status) {
      case 'SENT':
        return (
          <Badge variant="outline" className="bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30 gap-1">
            <Bell className="h-3 w-3" />
            Delivered
          </Badge>
        )
      case 'FAILED':
        return (
          <Badge variant="outline" className="bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30 gap-1">
            <AlertTriangle className="h-3 w-3" />
            Failed
          </Badge>
        )
      default:
        return (
          <Badge variant="outline" className="bg-muted text-muted-foreground gap-1">
            <Clock className="h-3 w-3" />
            Pending
          </Badge>
        )
    }
  }

  const summary = overview?.summary
  const config = overview?.config
  const isFinalized = Boolean(overview?.isFinalized)
  const failedOrPendingCount = (summary?.emailsFailed || 0) + (summary?.emailsPending || 0)

  return (
    <Card className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          <CardTitle className="text-base font-semibold flex items-center gap-2 whitespace-nowrap leading-none">
            <Mail className="h-4 w-4 text-primary shrink-0" />
            <span>Payroll &amp; Salary Slip Communications</span>
          </CardTitle>
          <Badge variant="outline" className="h-6 text-[11px] font-medium inline-flex items-center gap-1 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 bg-emerald-500/5 whitespace-nowrap">
            <ShieldCheck className="h-3 w-3 shrink-0" />
            Sender: hr@triplesproduction.com
          </Badge>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
          {!hideHeaderMonthPicker && (
            <MonthYearPicker
              value={{ month, year }}
              onChange={({ month: m, year: y }) => {
                if (onMonthYearChange) {
                  onMonthYearChange(m, y)
                } else {
                  setInternalMonth(m)
                  setInternalYear(y)
                }
              }}
            />
          )}

          <Button
            type="button"
            size="sm"
            onClick={handleBulkRetry}
            disabled={!isFinalized || isBulkRetrying || loading}
            className="h-9 px-3.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            {isBulkRetrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Send / Resend All Failed
          </Button>
        </div>
      </div>

      <CardContent className="p-5 space-y-5">
        {/* Resend / Sender Configuration Banner */}
        {config && !config.resendKeyPresent && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Email Dispatch Configuration Required</div>
              <p className="mt-0.5 opacity-90">
                <code className="font-mono font-semibold">RESEND_API_KEY</code> is missing. Emails are strictly restricted to{' '}
                <code className="font-mono font-semibold">hr@triplesproduction.com</code> and will not fall back to any other sender.
                Ensure <code className="font-mono">triplesproduction.com</code> is verified in Resend before retrying dispatch.
              </p>
            </div>
          </div>
        )}

        {/* Monthly Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" />
              Month Status
            </div>
            <div className="text-sm font-bold mt-1.5">
              {isFinalized ? (
                <span className="text-emerald-600 dark:text-emerald-400">Finalized</span>
              ) : (
                <span className="text-muted-foreground">Draft / Unfinalized</span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5" />
              Digital Slips
            </div>
            <div className="text-lg font-bold mt-1">{summary?.slipsGenerated ?? 0}</div>
          </div>

          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              Emails Sent
            </div>
            <div className="text-lg font-bold mt-1 text-emerald-600 dark:text-emerald-400">
              {summary?.emailsSent ?? 0}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
              Failed / Pending
            </div>
            <div className="text-lg font-bold mt-1 text-rose-600 dark:text-rose-400">
              {failedOrPendingCount}
            </div>
          </div>

          <div className="col-span-2 lg:col-span-1 flex items-center justify-between lg:block rounded-lg border border-border bg-muted/20 p-3">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
              <Bell className="h-3.5 w-3.5 text-blue-500" />
              Notifications
            </div>
            <div className="text-lg font-bold mt-0 lg:mt-1 text-blue-600 dark:text-blue-400">
              {summary?.notificationsSent ?? 0}
            </div>
          </div>
        </div>

        {/* Search & Status Filter */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search employee..."
              className="pl-8 h-9 text-xs"
            />
          </div>

          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
          >
            <SelectTrigger className="w-full sm:w-[150px] h-9 text-xs">
              <SelectValue>{statusFilter === 'ALL' ? 'All Statuses' : statusFilter}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              <SelectItem value="SENT">Sent</SelectItem>
              <SelectItem value="FAILED">Failed</SelectItem>
              <SelectItem value="SKIPPED">Skipped</SelectItem>
              <SelectItem value="PENDING">Pending</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Mobile Dispatch Cards (< 768px) */}
        <div className="md:hidden space-y-2.5">
          {loading ? (
            <div className="rounded-lg border border-border bg-muted/10 px-4 py-8 text-center text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin inline mr-2" />
              Loading dispatch records...
            </div>
          ) : !isFinalized ? (
            <div className="rounded-lg border border-border bg-muted/10 px-4 py-6 text-center text-xs leading-relaxed text-muted-foreground">
              Payroll for {MONTHS[month - 1]} {year} is not finalized yet. Salary slips are only generated and dispatched after finalization.
            </div>
          ) : filteredDispatches.length === 0 ? (
            <div className="rounded-lg border border-border bg-muted/10 px-4 py-6 text-center text-xs text-muted-foreground">
              No dispatch records match your current filter.
            </div>
          ) : (
            filteredDispatches.map((row) => (
              <div
                key={row.id}
                className="rounded-xl border border-border bg-muted/15 p-3 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-foreground truncate">
                      {row.employee_name || 'Employee'}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                      {row.recipient_email || (
                        <span className="italic text-amber-600 dark:text-amber-400">
                          No email registered
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-xs font-bold font-mono text-foreground shrink-0">
                    {formatINR(row.net_salary)}
                  </div>
                </div>

                {row.error_message && (
                  <div className="text-[10px] text-rose-600 dark:text-rose-400 break-words">
                    {row.error_message}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {renderEmailBadge(row.email_status)}
                    {renderNotifBadge(row.notification_status)}
                  </div>
                  <span className="text-[10px] text-muted-foreground">
                    {formatTimestamp(row.sent_at || row.updated_at)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/60">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => handlePreviewPdf(row.employee_id)}
                    disabled={previewingId === row.employee_id}
                    className="h-8 gap-1 justify-center cursor-pointer"
                  >
                    {previewingId === row.employee_id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <FileText className="h-3 w-3" />
                    )}
                    Preview PDF
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => handleSingleRetry(row.employee_id, row.employee_name)}
                    disabled={retryingId === row.employee_id}
                    className="h-8 gap-1 justify-center cursor-pointer"
                  >
                    {retryingId === row.employee_id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Send className="h-3 w-3" />
                    )}
                    {row.email_status === 'PENDING' ? 'Send Slip' : 'Resend Slip'}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Per-Employee Dispatch Table (Desktop >= 768px) */}
        <div className="hidden md:block rounded-lg border border-border overflow-x-auto">
          <table className="w-full text-xs">
 <thead className="bg-muted/40 border-b border-border text-muted-foreground">
              <tr>
 <th className="text-left font-semibold px-3 py-2.5">Employee</th>
 <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">Net Pay</th>
 <th className="text-left font-semibold px-3 py-2.5 whitespace-nowrap">Email Status</th>
 <th className="text-left font-semibold px-3 py-2.5 whitespace-nowrap">Notification</th>
 <th className="text-left font-semibold px-3 py-2.5 whitespace-nowrap">Timestamp</th>
 <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border [&>tr>td]:align-middle">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin inline mr-2" />
                    Loading dispatch records...
                  </td>
                </tr>
              ) : !isFinalized ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    Payroll for {MONTHS[month - 1]} {year} is not finalized yet. Salary slips are only generated and dispatched after finalization.
                  </td>
                </tr>
              ) : filteredDispatches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No dispatch records match your current filter.
                  </td>
                </tr>
              ) : (
                filteredDispatches.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-3 py-2.5 min-w-0">
                      <div className="font-semibold text-foreground truncate max-w-[200px]">{row.employee_name || 'Employee'}</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5 truncate max-w-[200px]">
                        {row.recipient_email || <span className="italic text-amber-600 dark:text-amber-400">No email registered</span>}
                      </div>
                      {row.error_message && (
                        <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 max-w-[200px] truncate" title={row.error_message}>
                          {row.error_message}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold font-mono whitespace-nowrap">
                      {formatINR(row.net_salary)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{renderEmailBadge(row.email_status)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{renderNotifBadge(row.notification_status)}</td>
                    <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                      {formatTimestamp(row.sent_at || row.updated_at)}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => handlePreviewPdf(row.employee_id)}
                          disabled={previewingId === row.employee_id}
                          className="gap-1 min-w-[98px] justify-center cursor-pointer"
                        >
                          {previewingId === row.employee_id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <FileText className="h-3 w-3" />
                          )}
                          Preview PDF
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          onClick={() => handleSingleRetry(row.employee_id, row.employee_name)}
                          disabled={retryingId === row.employee_id}
                          className="gap-1 min-w-[100px] justify-center cursor-pointer"
                        >
                          {retryingId === row.employee_id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Send className="h-3 w-3" />
                          )}
                          {row.email_status === 'PENDING' ? 'Send Slip' : 'Resend Slip'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  )
}
