'use server'

import { revalidatePath } from 'next/cache'
import { getCurrentUser } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { isPayrollFinalized, getFinalizedPayroll } from '@/lib/services/payroll-records.service'
import {
  MANDATORY_PAYSLIP_SENDER_EMAIL,
  getPayslipDispatchesForMonth,
  type PayslipDispatchRecord,
} from '@/lib/services/payslip-dispatch.service'
import {
  dispatchPayslipsForPayrollRun,
  getPayslipEmailConfigStatus,
  type DispatchPayslipsSummary,
} from '@/lib/services/payslip-email.service'
import { generatePayslipPdfBase64 } from '@/lib/services/payslip-pdf.service'

function safeRevalidate(p: string) {
  try {
    revalidatePath(p)
  } catch {
    // Ignore outside request context
  }
}

function isAuthorizedFinanceUser(role?: string | null): boolean {
  return role === 'Admin' || role === 'HR'
}

export interface PayslipDispatchOverviewResponse {
  success: boolean
  status?: number
  error?: string
  year?: number
  month?: number
  isFinalized?: boolean
  config?: {
    configured: boolean
    senderEmail: string
    senderFormatted: string
    resendKeyPresent: boolean
    warning?: string
  }
  summary?: {
    totalEmployees: number
    slipsGenerated: number
    emailsSent: number
    emailsFailed: number
    emailsSkipped: number
    emailsPending: number
    notificationsSent: number
    notificationsFailed: number
  }
  dispatches?: PayslipDispatchRecord[]
}

export async function getPayslipDispatchOverviewAction(
  year: number,
  month: number
): Promise<PayslipDispatchOverviewResponse> {
  try {
    const user = await getCurrentUser()
    if (!user || !isAuthorizedFinanceUser(user.role)) {
      return {
        success: false,
        status: 403,
        error: 'Forbidden: Payslip dispatch communications are restricted to Admin and HR roles.',
      }
    }

    const safeYear = Number(year)
    const safeMonth = Number(month)
    const finalized = await isPayrollFinalized(safeYear, safeMonth)
    const config = getPayslipEmailConfigStatus()
    const dispatches = await getPayslipDispatchesForMonth(safeYear, safeMonth)

    let totalEmployees = dispatches.length
    if (finalized && dispatches.length === 0) {
      const finalizedItems = await getFinalizedPayroll(safeYear, safeMonth)
      totalEmployees = finalizedItems ? finalizedItems.filter((i) => i.hasPayrollData || i.netPayable > 0).length : 0
    }

    const emailsSent = dispatches.filter((d) => d.email_status === 'SENT').length
    const emailsFailed = dispatches.filter((d) => d.email_status === 'FAILED').length
    const emailsSkipped = dispatches.filter((d) => d.email_status === 'SKIPPED').length
    const emailsPending = Math.max(
      dispatches.filter((d) => d.email_status === 'PENDING').length,
      Math.max(0, totalEmployees - dispatches.length)
    )
    const notificationsSent = dispatches.filter((d) => d.notification_status === 'SENT').length
    const notificationsFailed = dispatches.filter((d) => d.notification_status === 'FAILED').length

    return {
      success: true,
      year: safeYear,
      month: safeMonth,
      isFinalized: finalized,
      config,
      summary: {
        totalEmployees,
        slipsGenerated: finalized ? Math.max(totalEmployees, dispatches.length) : 0,
        emailsSent,
        emailsFailed,
        emailsSkipped,
        emailsPending,
        notificationsSent,
        notificationsFailed,
      },
      dispatches,
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load payslip dispatch overview.',
    }
  }
}

export async function resendFailedPayslipsAction(
  year: number,
  month: number
): Promise<{
  success: boolean
  status?: number
  error?: string
  summary?: DispatchPayslipsSummary
}> {
  try {
    const user = await getCurrentUser()
    if (!user || !isAuthorizedFinanceUser(user.role)) {
      return {
        success: false,
        status: 403,
        error: 'Forbidden: Only Admin and HR can dispatch or resend salary slips.',
      }
    }

    const safeYear = Number(year)
    const safeMonth = Number(month)
    const finalized = await isPayrollFinalized(safeYear, safeMonth)
    if (!finalized) {
      return {
        success: false,
        status: 400,
        error: 'Cannot dispatch payslips for an unfinalized/draft payroll month.',
      }
    }

    const finalizedItems = await getFinalizedPayroll(safeYear, safeMonth)
    if (!finalizedItems || finalizedItems.length === 0) {
      return {
        success: false,
        error: 'No finalized payroll items found for this month.',
      }
    }

    const existingDispatches = await getPayslipDispatchesForMonth(safeYear, safeMonth)
    const sentIds = new Set(
      existingDispatches
        .filter((d) => d.email_status === 'SENT')
        .map((d) => d.employee_id)
    )
    const pendingOrFailedIds = finalizedItems
      .filter((item) => !sentIds.has(item.employeeId))
      .map((item) => item.employeeId)

    if (pendingOrFailedIds.length === 0) {
      return {
        success: true,
        summary: {
          total: 0,
          emailsSent: 0,
          emailsFailed: 0,
          emailsSkipped: 0,
          notificationsSent: 0,
          notificationsFailed: 0,
          senderEmail: MANDATORY_PAYSLIP_SENDER_EMAIL,
          configured: getPayslipEmailConfigStatus().configured,
          results: [],
        },
      }
    }

    const summary = await dispatchPayslipsForPayrollRun({
      year: safeYear,
      month: safeMonth,
      payrollResults: finalizedItems,
      triggeredBy: user.id,
      forceRetry: true,
      onlyEmployeeIds: pendingOrFailedIds,
    })

    safeRevalidate('/accounting/dashboard')
    safeRevalidate('/payroll')

    return {
      success: true,
      summary,
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to resend failed payslips.',
    }
  }
}

export async function resendSinglePayslipAction(
  year: number,
  month: number,
  employeeId: string
): Promise<{
  success: boolean
  status?: number
  error?: string
  summary?: DispatchPayslipsSummary
}> {
  try {
    const user = await getCurrentUser()
    if (!user || !isAuthorizedFinanceUser(user.role)) {
      return {
        success: false,
        status: 403,
        error: 'Forbidden: Only Admin and HR can resend salary slips.',
      }
    }

    if (!employeeId) {
      return { success: false, status: 400, error: 'Employee ID is required.' }
    }

    const safeYear = Number(year)
    const safeMonth = Number(month)
    const finalized = await isPayrollFinalized(safeYear, safeMonth)
    if (!finalized) {
      return {
        success: false,
        status: 400,
        error: 'Cannot resend payslip for an unfinalized/draft payroll month.',
      }
    }

    const finalizedItems = await getFinalizedPayroll(safeYear, safeMonth, [employeeId])
    if (!finalizedItems || finalizedItems.length === 0) {
      return {
        success: false,
        error: 'Finalized payroll item not found for this employee.',
      }
    }

    const summary = await dispatchPayslipsForPayrollRun({
      year: safeYear,
      month: safeMonth,
      payrollResults: finalizedItems,
      triggeredBy: user.id,
      forceRetry: true,
      onlyEmployeeIds: [employeeId],
    })

    safeRevalidate('/accounting/dashboard')
    safeRevalidate('/payroll')

    return {
      success: true,
      summary,
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to resend salary slip.',
    }
  }
}

export async function previewPayslipPdfAction(
  year: number,
  month: number,
  employeeId: string
): Promise<{
  success: boolean
  status?: number
  error?: string
  filename?: string
  base64?: string
}> {
  try {
    const user = await getCurrentUser()
    if (!user || !isAuthorizedFinanceUser(user.role)) {
      return {
        success: false,
        status: 403,
        error: 'Forbidden: Only Admin and HR can preview employee salary slips.',
      }
    }

    const safeYear = Number(year)
    const safeMonth = Number(month)
    const finalized = await isPayrollFinalized(safeYear, safeMonth)
    if (!finalized) {
      return {
        success: false,
        status: 400,
        error: 'Payslip PDF preview is only available for finalized months.',
      }
    }

    const finalizedItems = await getFinalizedPayroll(safeYear, safeMonth, [employeeId])
    if (!finalizedItems || finalizedItems.length === 0) {
      return {
        success: false,
        error: 'Finalized payroll item not found for this employee.',
      }
    }

    const item = finalizedItems[0]
    let empMeta: {
      employee_id_number?: string | null
      department?: string | null
      designation?: string | null
      employment_type?: string | null
      name?: string | null
    } = {}

    try {
      const supabase = await createAdminClient()
      const { data } = await supabase
        .from('employee_onboarding')
        .select('employee_id_number, first_name, last_name, department, designation, employment_type')
        .eq('id', employeeId)
        .maybeSingle()
      if (data) {
        empMeta = {
          employee_id_number: data.employee_id_number,
          name: `${data.first_name || ''} ${data.last_name || ''}`.trim() || null,
          department: data.department,
          designation: data.designation,
          employment_type: data.employment_type,
        }
      }
    } catch {
      // Proceed with payroll snapshot fields
    }

    const pdf = await generatePayslipPdfBase64({
      payroll: item,
      employee: {
        id: item.employeeId,
        employee_id_number: item.employeeIdNumber || empMeta.employee_id_number || item.employeeId,
        name: item.name || empMeta.name || 'Employee',
        department: item.department || empMeta.department,
        designation: empMeta.designation,
        employment_type: item.employmentType || empMeta.employment_type,
        monthlyBasic: item.salary,
      },
      year: safeYear,
      month: safeMonth,
      isFinalized: true,
    })

    return {
      success: true,
      filename: pdf.filename,
      base64: pdf.base64,
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to generate payslip preview PDF.',
    }
  }
}
