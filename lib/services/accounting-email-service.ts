/**
 * Accounting Email Notification Service
 * Dispatches notification emails for Quotations, Invoices, and Payment Receipts.
 * 
 * Design Principles:
 * 1. Resilient & Non-blocking: Email failures NEVER roll back accounting transactions.
 * 2. Audit Trail: Logs send history to persistent store (and console).
 * 3. Extensible: Works out-of-the-box with logged simulation, and easily bridges
 *    to SMTP, Resend, or SendGrid if configured via environment variables.
 */

import { getTodayIST } from '@/lib/utils/date'
import {
  ACCOUNTING_STORE_PATH,
  readAccountingStoreRaw,
  writeAccountingStoreRaw,
} from '@/lib/utils/accounting-store'

export interface EmailDispatchLog {
  id: string
  timestamp: string
  document_type: 'QUOTATION' | 'INVOICE' | 'RECEIPT' | 'PAYMENT_VOUCHER' | 'CREDIT_NOTE'
  document_id: string
  document_number: string
  recipient_email: string
  recipient_name: string
  subject: string
  body_text: string
  status: 'SENT' | 'SIMULATED' | 'FAILED'
  error?: string
}

export interface SendDocumentEmailOptions {
  documentType: 'QUOTATION' | 'INVOICE' | 'RECEIPT' | 'PAYMENT_VOUCHER' | 'CREDIT_NOTE'
  documentId: string
  documentNumber: string
  recipientEmail: string
  recipientName: string
  amount: number
  dueDateOrValidUntil?: string
  pdfUrl?: string
  customMessage?: string
  companyName?: string
}

export interface EmailDispatchResult {
  success: boolean
  status: 'SENT' | 'SIMULATED' | 'FAILED'
  logId?: string
  error?: string
}

function appendToEmailLog(log: EmailDispatchLog): void {
  try {
    const store = readAccountingStoreRaw<Record<string, any>>(ACCOUNTING_STORE_PATH)
    if (!store) return
    if (!Array.isArray(store.email_logs)) {
      store.email_logs = []
    }
    store.email_logs.unshift(log)
    writeAccountingStoreRaw(store, ACCOUNTING_STORE_PATH)
  } catch (err) {
    console.warn('[AccountingEmailService] Failed to write log to store:', err)
  }
}

/**
 * Format Indian currency for email display
 */
function formatINR(val: number): string {
  return '₹ ' + val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * Dispatch an accounting notification email safely
 */
export async function sendAccountingEmail(
  opts: SendDocumentEmailOptions
): Promise<EmailDispatchResult> {
  const logId = 'EML-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6)
  const timestamp = new Date().toISOString()
  const company = opts.companyName || 'Triple S Production'

  let subject = ''
  let body = ''

  switch (opts.documentType) {
    case 'QUOTATION':
      subject = `Quotation ${opts.documentNumber} from ${company}`
      body = `Dear ${opts.recipientName},

We have prepared quotation ${opts.documentNumber} for your review.
Amount: ${formatINR(opts.amount)}
${opts.dueDateOrValidUntil ? `Valid until: ${opts.dueDateOrValidUntil}` : ''}

${opts.customMessage ? opts.customMessage + '\n\n' : ''}
Please review the attached details and let us know if you approve or require any revisions.

Warm regards,
${company}`
      break

    case 'INVOICE':
      subject = `Invoice ${opts.documentNumber} from ${company}`
      body = `Dear ${opts.recipientName},

Please find tax invoice ${opts.documentNumber} for services rendered.
Invoice Amount: ${formatINR(opts.amount)}
${opts.dueDateOrValidUntil ? `Due Date: ${opts.dueDateOrValidUntil}` : ''}

${opts.customMessage ? opts.customMessage + '\n\n' : ''}
Kindly arrange the payment on or before the due date as per our agreed payment terms.
Bank details are indicated on the invoice.

Warm regards,
${company}`
      break

    case 'RECEIPT':
      subject = `Payment Receipt ${opts.documentNumber} from ${company}`
      body = `Dear ${opts.recipientName},

Thank you for your payment. We have successfully recorded your payment receipt ${opts.documentNumber}.
Amount Received: ${formatINR(opts.amount)}
Payment Date: ${getTodayIST()}

${opts.customMessage ? opts.customMessage + '\n\n' : ''}
Thank you for your business!

Warm regards,
${company}`
      break

    case 'CREDIT_NOTE':
      subject = `Credit Note ${opts.documentNumber} from ${company}`
      body = `Dear ${opts.recipientName},

A credit note ${opts.documentNumber} has been issued against your account for ${formatINR(opts.amount)}.

Warm regards,
${company}`
      break

    case 'PAYMENT_VOUCHER':
      subject = `Disbursement Voucher ${opts.documentNumber} from ${company}`
      body = `Payment voucher ${opts.documentNumber} has been processed for ${opts.recipientName} for ${formatINR(opts.amount)}.

Regards,
${company}`
      break
  }

  try {
    const resendApiKey = process.env.RESEND_API_KEY?.trim()
    if (!resendApiKey) {
      const errorMsg =
        'Email service is not configured (RESEND_API_KEY missing). Add RESEND_API_KEY to your environment variables or use "Open in Email App".'
      appendToEmailLog({
        id: logId,
        timestamp,
        document_type: opts.documentType,
        document_id: opts.documentId,
        document_number: opts.documentNumber,
        recipient_email: opts.recipientEmail,
        recipient_name: opts.recipientName,
        subject,
        body_text: body,
        status: 'FAILED',
        error: errorMsg,
      })
      return {
        success: false,
        status: 'FAILED',
        logId,
        error: errorMsg,
      }
    }

    const fromAddress =
      process.env.RESEND_FROM_EMAIL?.trim() || `${company} <onboarding@resend.dev>`

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [opts.recipientEmail],
        subject,
        text: body,
      }),
    })

    if (!response.ok) {
      const errBody = await response.text().catch(() => '')
      throw new Error(`Resend API error (${response.status}): ${errBody || response.statusText}`)
    }

    const logEntry: EmailDispatchLog = {
      id: logId,
      timestamp,
      document_type: opts.documentType,
      document_id: opts.documentId,
      document_number: opts.documentNumber,
      recipient_email: opts.recipientEmail,
      recipient_name: opts.recipientName,
      subject,
      body_text: body,
      status: 'SENT',
    }

    appendToEmailLog(logEntry)

    return {
      success: true,
      status: 'SENT',
      logId,
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    console.error('[AccountingEmailService] Error dispatching email:', errorMsg)

    // Log the failure to audit trail
    const failedEntry: EmailDispatchLog = {
      id: logId,
      timestamp,
      document_type: opts.documentType,
      document_id: opts.documentId,
      document_number: opts.documentNumber,
      recipient_email: opts.recipientEmail,
      recipient_name: opts.recipientName,
      subject,
      body_text: body,
      status: 'FAILED',
      error: errorMsg,
    }
    appendToEmailLog(failedEntry)

    // IMPORTANT: Return failure info cleanly without throwing so accounting transactions don't fail!
    return {
      success: false,
      status: 'FAILED',
      error: errorMsg,
    }
  }
}

/**
 * Retrieve recent email logs for an accounting document
 */
export async function getDocumentEmailLogs(documentId: string): Promise<EmailDispatchLog[]> {
  try {
    const store = readAccountingStoreRaw<Record<string, any>>(ACCOUNTING_STORE_PATH)
    if (!store) return []
    const logs: EmailDispatchLog[] = Array.isArray(store.email_logs) ? store.email_logs : []
    return logs.filter((l) => l.document_id === documentId)
  } catch (err) {
    console.error('[AccountingEmailService] Error fetching logs:', err)
    return []
  }
}

