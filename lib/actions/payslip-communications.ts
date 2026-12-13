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
  resolveEmployeeContacts,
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
    const dispatchMap = new Map<string, PayslipDispatchRecord>()
    for (const d of dispatches) {
      dispatchMap.set(d.employee_id, d)
    }

    let mergedDispatches: PayslipDispatchRecord[] = [...dispatches]
    let totalEmployees = dispatches.length

    if (finalized) {
      const finalizedItems = await getFinalizedPayroll(safeYear, safeMonth)
      const eligibleItems = (finalizedItems || []).filter(
        (i) => i.hasPayrollData || Number(i.netPayable || 0) > 0
      )

      const missingItems = eligibleItems.filter((item) => !dispatchMap.has(item.employeeId))
      if (missingItems.length > 0) {
        const contacts = await resolveEmployeeContacts(missingItems.map((m) => m.employeeId))

        const nowIso = new Date().toISOString()
        const pendingRows: PayslipDispatchRecord[] = missingItems.map((item) => {
          const contact = contacts.get(item.employeeId)
          return {
            id: `pending-${safeYear}-${safeMonth}-${item.employeeId}`,
            payroll_run_id: null,
            year: safeYear,
            month: safeMonth,
            employee_id: item.employeeId,
            user_id: contact?.auth_user_id || null,
            employee_name: item.name || contact?.name || 'Employee',
            recipient_email: contact?.email || null,
            sender_email: MANDATORY_PAYSLIP_SENDER_EMAIL,
            net_salary: Number(item.netPayable || 0),
            email_status: 'PENDING',
            notification_status: 'PENDING',
            error_message: null,
            sent_at: null,
            retried_count: 0,
            triggered_by: null,
            created_at: nowIso,
            updated_at: nowIso,
          }
        })

        mergedDispatches = [...dispatches, ...pendingRows].sort((a, b) =>
          (a.employee_name || '').localeCompare(b.employee_name || '')
        )
      }

      totalEmployees = Math.max(eligibleItems.length, mergedDispatches.length)
    }

    const emailsSent = mergedDispatches.filter((d) => d.email_status === 'SENT').length
    const emailsFailed = mergedDispatches.filter((d) => d.email_status === 'FAILED').length
    const emailsSkipped = mergedDispatches.filter((d) => d.email_status === 'SKIPPED').length
    const emailsPending = mergedDispatches.filter((d) => d.email_status === 'PENDING').length
    const notificationsSent = mergedDispatches.filter((d) => d.notification_status === 'SENT').length
    const notificationsFailed = mergedDispatches.filter((d) => d.notification_status === 'FAILED').length

    return {
      success: true,
      year: safeYear,
      month: safeMonth,
      isFinalized: finalized,
      config,
      summary: {
        totalEmployees,
        slipsGenerated: finalized ? totalEmployees : 0,
        emailsSent,
        emailsFailed,
        emailsSkipped,
        emailsPending,
        notificationsSent,
        notificationsFailed,
      },
      dispatches: mergedDispatches,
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
