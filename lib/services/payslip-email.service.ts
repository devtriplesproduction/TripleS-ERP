import { createAdminClient } from '@/lib/supabase/server'
import { createConcurrencyLimiter, withRetry } from '@/lib/services/job-queue.service'
import { sendBulkNotifications } from '@/lib/services/bulk-notification.service'
import { generatePayslipPdfBase64 } from '@/lib/services/payslip-pdf.service'
import {
  MANDATORY_PAYSLIP_SENDER_EMAIL,
  getPayslipDispatchByEmployee,
  upsertPayslipDispatch,
  type PayslipEmailStatus,
  type PayslipNotificationStatus,
} from '@/lib/services/payslip-dispatch.service'
import type { PayrollResult } from '@/types/payroll'

export const MANDATORY_PAYSLIP_SENDER = `TripleS Production HR <${MANDATORY_PAYSLIP_SENDER_EMAIL}>`

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function extractEmailAddress(value: string): string {
  const trimmed = value.trim()
  const bracketMatch = trimmed.match(/<([^>]+)>/)
  return (bracketMatch ? bracketMatch[1] : trimmed).trim().toLowerCase()
}

/**
 * Strict sender guard: salary slip emails MUST ONLY come from hr@triplesproduction.com.
 * Never falls back to onboarding@resend.dev, RESEND_FROM_EMAIL, or any other address.
 */
export function validatePayslipSender(senderOverride?: string): {
  valid: boolean
  email: string
  formatted: string
  error?: string
} {
  if (senderOverride !== undefined && senderOverride !== null && senderOverride.trim() !== '') {
    const extracted = extractEmailAddress(senderOverride)
    if (extracted !== MANDATORY_PAYSLIP_SENDER_EMAIL) {
      return {
        valid: false,
        email: MANDATORY_PAYSLIP_SENDER_EMAIL,
        formatted: MANDATORY_PAYSLIP_SENDER,
        error: `Configuration error: Salary slip sender MUST strictly be ${MANDATORY_PAYSLIP_SENDER_EMAIL}. Rejected unauthorized override "${senderOverride}".`,
      }
    }
  }

  return {
    valid: true,
    email: MANDATORY_PAYSLIP_SENDER_EMAIL,
    formatted: MANDATORY_PAYSLIP_SENDER,
  }
}

export function getPayslipEmailConfigStatus(): {
  configured: boolean
  senderEmail: string
  senderFormatted: string
  resendKeyPresent: boolean
  warning?: string
} {
  const resendKeyPresent = Boolean(process.env.RESEND_API_KEY?.trim())
  return {
    configured: resendKeyPresent,
    senderEmail: MANDATORY_PAYSLIP_SENDER_EMAIL,
    senderFormatted: MANDATORY_PAYSLIP_SENDER,
    resendKeyPresent,
    warning: resendKeyPresent
      ? undefined
      : `RESEND_API_KEY is not configured. Salary slip emails from ${MANDATORY_PAYSLIP_SENDER_EMAIL} cannot be sent until RESEND_API_KEY is added and triplesproduction.com is verified in Resend.`,
  }
}

function getAppBaseUrl(): string {
  const explicit =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.APP_URL?.trim()
  if (explicit) return explicit.replace(/\/+$/, '')
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL.replace(/\/+$/, '')}`
  return 'http://localhost:3000'
}

function formatINR(val: number): string {
  return '₹' + Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export interface SendPayslipEmailOptions {
  toEmail: string
  employeeName: string
  employeeIdNumber: string
  month: number
  year: number
  netPayable: number
  attachmentFilename: string
  attachmentBase64: string
  senderOverride?: string
}

export interface SendPayslipEmailResult {
  success: boolean
  resendId?: string
  senderUsed: string
  error?: string
}

export async function sendPayslipEmail(
  opts: SendPayslipEmailOptions
): Promise<SendPayslipEmailResult> {
  // 1. Strict sender check — rejects any non-hr@triplesproduction.com override
  const senderCheck = validatePayslipSender(opts.senderOverride)
  if (!senderCheck.valid) {
    return {
      success: false,
      senderUsed: MANDATORY_PAYSLIP_SENDER_EMAIL,
      error: senderCheck.error,
    }
  }

  // 2. Check Resend API key
  const resendApiKey = process.env.RESEND_API_KEY?.trim()
  if (!resendApiKey) {
    return {
      success: false,
      senderUsed: MANDATORY_PAYSLIP_SENDER_EMAIL,
      error: `RESEND_API_KEY is missing. Cannot dispatch salary slip from ${MANDATORY_PAYSLIP_SENDER_EMAIL}.`,
    }
  }

  const monthName = MONTHS[(Math.max(1, Math.min(12, opts.month)) - 1)] || String(opts.month)
  const subject = `Your Salary Slip for ${monthName} ${opts.year} — TripleS Production`
  const payrollUrl = `${getAppBaseUrl()}/payroll`
  const formattedNet = formatINR(opts.netPayable)

  const textBody = [
    `Dear ${opts.employeeName},`,
    '',
    `Your official digital salary slip for ${monthName} ${opts.year} has been finalized and is attached to this email as a PDF.`,
    '',
    `Summary:`,
    `- Pay Period: ${monthName} ${opts.year}`,
    `- Employee ID: ${opts.employeeIdNumber}`,
    `- Net Payable Salary: ${formattedNet}`,
    '',
    `You can also view and download your salary slip anytime in TripleS-ERP:`,
    payrollUrl,
    '',
    `For any discrepancies or payroll questions, please reply to ${MANDATORY_PAYSLIP_SENDER_EMAIL}.`,
    '',
    'Warm regards,',
    'TripleS Production HR',
    MANDATORY_PAYSLIP_SENDER_EMAIL,
  ].join('\n')

  const htmlBody = `
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
    <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e4e4e7;">
            <tr>
              <td style="background:#09090b;padding:24px 28px;text-align:left;">
                <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#a1a1aa;font-weight:600;">TripleS Production</div>
                <div style="font-size:20px;font-weight:700;color:#ffffff;margin-top:4px;">Salary Slip — ${escapeHtml(monthName)} ${opts.year}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#27272a;">
                  Dear <strong>${escapeHtml(opts.employeeName)}</strong>,
                </p>
                <p style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#3f3f46;">
                  Your salary slip for <strong>${escapeHtml(monthName)} ${opts.year}</strong> has been finalized and attached to this email as a secure digital PDF.
                </p>
                <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:22px;">
                  <tr>
                    <td style="padding:12px 16px;font-size:13px;color:#64748b;border-bottom:1px solid #e2e8f0;">Pay Period</td>
                    <td style="padding:12px 16px;font-size:13px;font-weight:600;color:#0f172a;text-align:right;border-bottom:1px solid #e2e8f0;">${escapeHtml(monthName)} ${opts.year}</td>
                  </tr>
                  <tr>
                    <td style="padding:12px 16px;font-size:13px;color:#64748b;border-bottom:1px solid #e2e8f0;">Employee ID</td>
                    <td style="padding:12px 16px;font-size:13px;font-weight:600;color:#0f172a;text-align:right;border-bottom:1px solid #e2e8f0;">${escapeHtml(opts.employeeIdNumber)}</td>
                  </tr>
                  <tr>
                    <td style="padding:14px 16px;font-size:13px;font-weight:600;color:#0f172a;">Net Payable Salary</td>
                    <td style="padding:14px 16px;font-size:16px;font-weight:700;color:#059669;text-align:right;">${escapeHtml(formattedNet)}</td>
                  </tr>
                </table>
                <div style="text-align:center;margin:24px 0;">
                  <a href="${escapeHtml(payrollUrl)}" style="display:inline-block;background:#09090b;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:12px 24px;border-radius:8px;">
                    View &amp; Download in ERP
                  </a>
                </div>
                <p style="margin:20px 0 0 0;font-size:12px;line-height:1.5;color:#71717a;">
                  This is a system-generated email from <strong>${escapeHtml(MANDATORY_PAYSLIP_SENDER_EMAIL)}</strong>. If you notice any discrepancy in your salary slip, please contact the HR Department.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background:#fafafa;border-top:1px solid #e4e4e7;padding:14px 28px;font-size:11px;color:#71717a;text-align:center;">
                TripleS Production HR &middot; ${escapeHtml(MANDATORY_PAYSLIP_SENDER_EMAIL)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim()

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: MANDATORY_PAYSLIP_SENDER,
        to: [opts.toEmail.trim()],
        reply_to: MANDATORY_PAYSLIP_SENDER_EMAIL,
        subject,
        html: htmlBody,
        text: textBody,
        attachments: [
          {
            filename: opts.attachmentFilename,
            content: opts.attachmentBase64,
          },
        ],
      }),
    })

    if (!response.ok) {
      const errBody = await response.text().catch(() => '')
      throw new Error(`Resend API error (${response.status}): ${errBody || response.statusText}`)
    }

    const data = await response.json().catch(() => ({}))
    return {
      success: true,
      resendId: typeof data?.id === 'string' ? data.id : undefined,
      senderUsed: MANDATORY_PAYSLIP_SENDER_EMAIL,
    }
  } catch (err: unknown) {
    return {
      success: false,
      senderUsed: MANDATORY_PAYSLIP_SENDER_EMAIL,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

export interface EmployeeContactInfo {
  id: string
  employee_id_number: string | null
  name: string | null
  email: string | null
  auth_user_id: string | null
  department: string | null
  designation: string | null
  employment_type: string | null
  monthlyBasic: number
}

export async function resolveEmployeeContacts(
  employeeIds: string[]
): Promise<Map<string, EmployeeContactInfo>> {
  const map = new Map<string, EmployeeContactInfo>()
  if (employeeIds.length === 0) return map

  try {
    const supabase = await createAdminClient()

    // 1. Query profiles directly (Contact & Emergency Contact stores personal_email here,
    //    and payroll_items.employee_id may reference profiles.id directly)
    let profileByIdRows: any[] = []
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, employee_id, first_name, last_name, personal_email, email, department, designation, employment_type')
        .in('id', employeeIds)
      if (!error && Array.isArray(data)) {
        profileByIdRows = data
      } else if (error) {
        console.warn('[PayslipEmailService] profiles lookup warning:', error.message)
      }
    } catch {
      // ignore
    }

    for (const p of profileByIdRows) {
      const fullName = `${p.first_name || ''} ${p.last_name || ''}`.trim() || null
      const preferredEmail = p.personal_email
        ? String(p.personal_email).trim()
        : p.email
          ? String(p.email).trim()
          : null
      map.set(p.id, {
        id: p.id,
        employee_id_number: p.employee_id || null,
        name: fullName,
        email: preferredEmail,
        auth_user_id: p.id,
        department: p.department || null,
        designation: p.designation || null,
        employment_type: p.employment_type || null,
        monthlyBasic: 0,
      })
    }

    // 2. Query employee_onboarding (without assuming auth_user_id exists on older schemas)
    let onboardingRows: any[] = []
    try {
      const { data, error } = await supabase
        .from('employee_onboarding')
        .select(
          'id, employee_id_number, first_name, last_name, personal_email, email, department, designation, employment_type, salary'
        )
        .in('id', employeeIds)
      if (!error && Array.isArray(data)) {
        onboardingRows = data
      } else if (error) {
        console.warn('[PayslipEmailService] employee_onboarding lookup warning:', error.message)
      }
    } catch {
      // ignore
    }

    const empNumbersToLookup: string[] = []
    const emailsToLookup: string[] = []
    const workEmailByEmpId = new Map<string, string>()
    const personalEmailByEmpId = new Map<string, string>()

    for (const row of onboardingRows) {
      const fullName = `${row.first_name || ''} ${row.last_name || ''}`.trim() || null
      const existing = map.get(row.id)
      const onboardingPersonal = row.personal_email ? String(row.personal_email).trim() : null
      const onboardingWork = row.email ? String(row.email).trim() : null
      if (onboardingWork) workEmailByEmpId.set(row.id, onboardingWork.toLowerCase())
      if (onboardingPersonal) personalEmailByEmpId.set(row.id, onboardingPersonal.toLowerCase())

      // Priority: existing profiles.personal_email > onboarding.personal_email > existing profiles.email > onboarding.email
      const existingProfile = profileByIdRows.find((p) => p.id === row.id)
      const profilePersonal = existingProfile?.personal_email
        ? String(existingProfile.personal_email).trim()
        : null
      const profileWork = existingProfile?.email ? String(existingProfile.email).trim() : null

      const preferredEmail =
        profilePersonal || onboardingPersonal || profileWork || onboardingWork || null

      map.set(row.id, {
        id: row.id,
        employee_id_number: existing?.employee_id_number || row.employee_id_number || null,
        name: existing?.name || fullName,
        email: preferredEmail,
        auth_user_id: existing?.auth_user_id || null,
        department: existing?.department || row.department || null,
        designation: existing?.designation || row.designation || null,
        employment_type: existing?.employment_type || row.employment_type || null,
        monthlyBasic: existing?.monthlyBasic || Number(row.salary || 0) || 0,
      })

      if (!existing?.auth_user_id && row.employee_id_number) {
        empNumbersToLookup.push(row.employee_id_number)
      }
      if (!existing?.auth_user_id && onboardingWork) {
        emailsToLookup.push(onboardingWork)
      }
      if (!existing?.auth_user_id && onboardingPersonal) {
        emailsToLookup.push(onboardingPersonal)
      }
    }

    // 3. Backfill auth_user_id and personal_email from profiles by employee_id, work email, or personal email
    if (empNumbersToLookup.length > 0 || emailsToLookup.length > 0) {
      const uniqueEmails = Array.from(new Set(emailsToLookup))
      const extraProfiles: any[] = []
      if (empNumbersToLookup.length > 0) {
        const { data } = await supabase
          .from('profiles')
          .select('id, employee_id, personal_email, email')
          .in('employee_id', empNumbersToLookup)
        if (Array.isArray(data)) extraProfiles.push(...data)
      }
      if (uniqueEmails.length > 0) {
        const [{ data: byEmail }, { data: byPersonal }] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, employee_id, personal_email, email')
            .in('email', uniqueEmails),
          supabase
            .from('profiles')
            .select('id, employee_id, personal_email, email')
            .in('personal_email', uniqueEmails),
        ])
        if (Array.isArray(byEmail)) extraProfiles.push(...byEmail)
        if (Array.isArray(byPersonal)) extraProfiles.push(...byPersonal)
      }

      for (const info of map.values()) {
        const workEmail = workEmailByEmpId.get(info.id)
        const personalEmail = personalEmailByEmpId.get(info.id) || info.email?.toLowerCase()
        const match = extraProfiles.find((p) => {
          const pEmail = p.email ? String(p.email).trim().toLowerCase() : null
          const pPersonal = p.personal_email ? String(p.personal_email).trim().toLowerCase() : null
          return (
            (info.employee_id_number && p.employee_id === info.employee_id_number) ||
            (workEmail && pEmail && pEmail === workEmail) ||
            (personalEmail && pPersonal && pPersonal === personalEmail) ||
            (personalEmail && pEmail && pEmail === personalEmail) ||
            (workEmail && pPersonal && pPersonal === workEmail)
          )
        })
        if (match) {
          if (match.personal_email) {
            info.email = String(match.personal_email).trim()
          } else if (!info.email && match.email) {
            info.email = String(match.email).trim()
          }
          if (!info.auth_user_id && match.id) {
            info.auth_user_id = match.id
          }
        }
      }
    }
  } catch (err) {
    console.warn('[PayslipEmailService] Failed to resolve employee contacts:', err)
  }

  return map
}

export interface DispatchPayslipsOptions {
  payrollRunId?: string | null
  year: number
  month: number
  payrollResults: PayrollResult[]
  triggeredBy?: string | null
  forceRetry?: boolean
  onlyEmployeeIds?: string[]
  senderOverride?: string
}

export interface EmployeeDispatchOutcome {
  employeeId: string
  employeeName: string
  recipientEmail: string | null
  emailStatus: PayslipEmailStatus
  notificationStatus: PayslipNotificationStatus
  skippedDuplicate?: boolean
  error?: string
}

export interface DispatchPayslipsSummary {
  total: number
  emailsSent: number
  emailsFailed: number
  emailsSkipped: number
  notificationsSent: number
  notificationsFailed: number
  senderEmail: string
  configured: boolean
  configError?: string
  results: EmployeeDispatchOutcome[]
}

/**
 * Generates digital payslip PDFs, sends emails strictly from hr@triplesproduction.com,
 * persists dispatch status per employee, and sends real-time PAYSLIP_READY notifications.
 * Safe, idempotent, bounded concurrency, and NEVER throws to break payroll finalization.
 */
export async function dispatchPayslipsForPayrollRun(
  opts: DispatchPayslipsOptions
): Promise<DispatchPayslipsSummary> {
  const {
    payrollRunId = null,
    year,
    month,
    payrollResults,
    triggeredBy = null,
    forceRetry = false,
    onlyEmployeeIds,
    senderOverride,
  } = opts

  const monthName = MONTHS[(Math.max(1, Math.min(12, month)) - 1)] || String(month)
  const senderCheck = validatePayslipSender(senderOverride)
  const configStatus = getPayslipEmailConfigStatus()

  if (!senderCheck.valid) {
    return {
      total: 0,
      emailsSent: 0,
      emailsFailed: 0,
      emailsSkipped: 0,
      notificationsSent: 0,
      notificationsFailed: 0,
      senderEmail: MANDATORY_PAYSLIP_SENDER_EMAIL,
      configured: false,
      configError: senderCheck.error,
      results: [],
    }
  }

  const eligible = payrollResults.filter((r) => {
    if (!r.hasPayrollData && Number(r.netPayable || 0) <= 0) return false
    if (onlyEmployeeIds && onlyEmployeeIds.length > 0) {
      return onlyEmployeeIds.includes(r.employeeId)
    }
    return true
  })

  if (eligible.length === 0) {
    return {
      total: 0,
      emailsSent: 0,
      emailsFailed: 0,
      emailsSkipped: 0,
      notificationsSent: 0,
      notificationsFailed: 0,
      senderEmail: MANDATORY_PAYSLIP_SENDER_EMAIL,
      configured: configStatus.configured,
      configError: configStatus.warning,
      results: [],
    }
  }

  const contacts = await resolveEmployeeContacts(eligible.map((r) => r.employeeId))
  const limiter = createConcurrencyLimiter(4)

  let emailsSent = 0
  let emailsFailed = 0
  let emailsSkipped = 0
  let notificationsSent = 0
  let notificationsFailed = 0
  const outcomes: EmployeeDispatchOutcome[] = []
  const userIdsToNotify: string[] = []
  const employeeIdByUserId = new Map<string, string>()

  await Promise.all(
    eligible.map((item) =>
      limiter(async () => {
        const contact = contacts.get(item.employeeId)
        const empName = item.name || contact?.name || 'Employee'
        const empIdNumber = item.employeeIdNumber || contact?.employee_id_number || item.employeeId
        const recipientEmail = contact?.email?.trim() || null
        const userId = contact?.auth_user_id || null

        // Idempotency: skip if already SENT and not an explicit retry
        const existing = await getPayslipDispatchByEmployee(year, month, item.employeeId)
        if (existing && existing.email_status === 'SENT' && !forceRetry) {
          emailsSkipped++
          outcomes.push({
            employeeId: item.employeeId,
            employeeName: empName,
            recipientEmail: existing.recipient_email || recipientEmail,
            emailStatus: 'SENT',
            notificationStatus: existing.notification_status,
            skippedDuplicate: true,
          })
          return
        }

        // Queue notification for this employee's auth user_id
        if (userId) {
          userIdsToNotify.push(userId)
          employeeIdByUserId.set(userId, item.employeeId)
        }

        // Skip email cleanly if employee has no registered email
        if (!recipientEmail) {
          emailsSkipped++
          await upsertPayslipDispatch({
            payroll_run_id: payrollRunId,
            year,
            month,
            employee_id: item.employeeId,
            user_id: userId,
            employee_name: empName,
            recipient_email: null,
            net_salary: item.netPayable,
            email_status: 'SKIPPED',
            notification_status: userId ? 'PENDING' : 'FAILED',
            error_message: 'No registered email address found for employee.',
            incrementRetry: Boolean(forceRetry && existing),
            triggered_by: triggeredBy,
          })
          outcomes.push({
            employeeId: item.employeeId,
            employeeName: empName,
            recipientEmail: null,
            emailStatus: 'SKIPPED',
            notificationStatus: userId ? 'PENDING' : 'FAILED',
            error: 'No registered email address found for employee.',
          })
          return
        }

        try {
          // 1. Generate PDF attachment
          const pdf = await generatePayslipPdfBase64({
            payroll: item,
            employee: {
              id: item.employeeId,
              employee_id_number: empIdNumber,
              name: empName,
              department: item.department || contact?.department,
              designation: contact?.designation,
              employment_type: item.employmentType || contact?.employment_type,
              monthlyBasic: item.salary,
            },
            year,
            month,
            isFinalized: true,
          })

          // 2. Dispatch email with bounded retry if Resend is configured
          const emailRes = await withRetry(
            async () => {
              const res = await sendPayslipEmail({
                toEmail: recipientEmail,
                employeeName: empName,
                employeeIdNumber: empIdNumber,
                month,
                year,
                netPayable: item.netPayable,
                attachmentFilename: pdf.filename,
                attachmentBase64: pdf.base64,
                senderOverride,
              })
              // Do not retry configuration errors (missing key / unauthorized sender)
              if (
                !res.success &&
                res.error &&
                (res.error.includes('RESEND_API_KEY is missing') ||
                  res.error.includes('Configuration error:'))
              ) {
                return res
              }
              if (!res.success) {
                throw new Error(res.error || 'Failed to send payslip email')
              }
              return res
            },
            { maxRetries: 2, initialDelayMs: 150, maxDelayMs: 800 }
          ).catch((err: unknown) => ({
            success: false,
            senderUsed: MANDATORY_PAYSLIP_SENDER_EMAIL,
            error: err instanceof Error ? err.message : String(err),
          }))

          if (emailRes.success) {
            emailsSent++
            await upsertPayslipDispatch({
              payroll_run_id: payrollRunId,
              year,
              month,
              employee_id: item.employeeId,
              user_id: userId,
              employee_name: empName,
              recipient_email: recipientEmail,
              net_salary: item.netPayable,
              email_status: 'SENT',
              notification_status: userId ? 'PENDING' : 'FAILED',
              error_message: null,
              sent_at: new Date().toISOString(),
              incrementRetry: Boolean(forceRetry && existing),
              triggered_by: triggeredBy,
            })
            outcomes.push({
              employeeId: item.employeeId,
              employeeName: empName,
              recipientEmail,
              emailStatus: 'SENT',
              notificationStatus: userId ? 'PENDING' : 'FAILED',
            })
          } else {
            emailsFailed++
            await upsertPayslipDispatch({
              payroll_run_id: payrollRunId,
              year,
              month,
              employee_id: item.employeeId,
              user_id: userId,
              employee_name: empName,
              recipient_email: recipientEmail,
              net_salary: item.netPayable,
              email_status: 'FAILED',
              notification_status: userId ? 'PENDING' : 'FAILED',
              error_message: emailRes.error || 'Email delivery failed.',
              incrementRetry: Boolean(forceRetry && existing),
              triggered_by: triggeredBy,
            })
            outcomes.push({
              employeeId: item.employeeId,
              employeeName: empName,
              recipientEmail,
              emailStatus: 'FAILED',
              notificationStatus: userId ? 'PENDING' : 'FAILED',
              error: emailRes.error,
            })
          }
        } catch (err: unknown) {
          emailsFailed++
          const errorMsg = err instanceof Error ? err.message : String(err)
          await upsertPayslipDispatch({
            payroll_run_id: payrollRunId,
            year,
            month,
            employee_id: item.employeeId,
            user_id: userId,
            employee_name: empName,
            recipient_email: recipientEmail,
            net_salary: item.netPayable,
            email_status: 'FAILED',
            notification_status: userId ? 'PENDING' : 'FAILED',
            error_message: errorMsg,
            incrementRetry: Boolean(forceRetry && existing),
            triggered_by: triggeredBy,
          })
          outcomes.push({
            employeeId: item.employeeId,
            employeeName: empName,
            recipientEmail,
            emailStatus: 'FAILED',
            notificationStatus: userId ? 'PENDING' : 'FAILED',
            error: errorMsg,
          })
        }
      })
    )
  )

  // 3. Dispatch real-time PAYSLIP_READY notifications in safe batches
  const uniqueNotifyUserIds = Array.from(new Set(userIdsToNotify))
  if (uniqueNotifyUserIds.length > 0) {
    try {
      const notifRes = await sendBulkNotifications({
        userIds: uniqueNotifyUserIds,
        type: 'PAYSLIP_READY',
        message: `Your salary slip for ${monthName} ${year} is ready to view and download.`,
        idempotencyKey: forceRetry
          ? undefined
          : `payslip-ready:${year}-${String(month).padStart(2, '0')}:${uniqueNotifyUserIds.sort().join(',')}`,
      })
      notificationsSent = notifRes.sentCount
      notificationsFailed = notifRes.failedCount

      const notifStatus: PayslipNotificationStatus =
        notifRes.failedCount === 0 ? 'SENT' : 'FAILED'

      for (const uid of uniqueNotifyUserIds) {
        const empId = employeeIdByUserId.get(uid)
        if (!empId) continue
        const existing = await getPayslipDispatchByEmployee(year, month, empId)
        if (existing) {
          await upsertPayslipDispatch({
            ...existing,
            notification_status: notifStatus,
            incrementRetry: false,
          })
        }
        const outcome = outcomes.find((o) => o.employeeId === empId)
        if (outcome) outcome.notificationStatus = notifStatus
      }
    } catch (err) {
      notificationsFailed = uniqueNotifyUserIds.length
      console.warn('[PayslipEmailService] Bulk notification dispatch error:', err)
    }
  }

  return {
    total: eligible.length,
    emailsSent,
    emailsFailed,
    emailsSkipped,
    notificationsSent,
    notificationsFailed,
    senderEmail: MANDATORY_PAYSLIP_SENDER_EMAIL,
    configured: configStatus.configured,
    configError: configStatus.warning,
    results: outcomes,
  }
}
