import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Mock auth & supabase before importing modules under test
const mockGetCurrentUser = vi.fn()
const mockSendBulkNotifications = vi.fn()
const mockFinalizePayrollRun = vi.fn()
const mockIsPayrollFinalized = vi.fn()
const mockGetFinalizedPayroll = vi.fn()
const mockCalculateMonthlyPayroll = vi.fn()

vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}))

vi.mock('@/lib/services/bulk-notification.service', () => ({
  sendBulkNotifications: (...args: any[]) => mockSendBulkNotifications(...args),
}))

vi.mock('@/lib/services/payroll.service', () => ({
  calculateMonthlyPayroll: (...args: any[]) => mockCalculateMonthlyPayroll(...args),
}))

vi.mock('@/lib/services/payroll-records.service', () => ({
  isPayrollFinalized: (...args: any[]) => mockIsPayrollFinalized(...args),
  finalizePayrollRun: (...args: any[]) => mockFinalizePayrollRun(...args),
  getFinalizedPayroll: (...args: any[]) => mockGetFinalizedPayroll(...args),
  adjustPayrollItem: vi.fn(),
}))

const mockEmployeeRows = [
  {
    id: 'emp-1',
    employee_id_number: 'TSP-001',
    first_name: 'Aarav',
    last_name: 'Deshmukh',
    personal_email: 'aarav.personal@gmail.com',
    email: 'aarav@triplesproduction.com',
    auth_user_id: 'user-1',
    department: 'Production',
    designation: 'Video Editor',
    employment_type: 'Full Time',
    basic_salary: 35000,
    salary: 420000,
    stipend: null,
  },
  {
    id: 'emp-2',
    employee_id_number: 'TSP-002',
    first_name: 'Meera',
    last_name: 'Kulkarni',
    personal_email: null,
    email: null,
    auth_user_id: 'user-2',
    department: 'Design',
    designation: 'Graphic Designer',
    employment_type: 'Full Time',
    basic_salary: 30000,
    salary: 360000,
    stipend: null,
  },
]

vi.mock('@/lib/supabase/server', () => {
  const makeQuery = (table: string) => {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      in: (col?: string) => {
        if (table === 'employee_onboarding') {
          return Promise.resolve({ data: mockEmployeeRows, error: null })
        }
        if (table === 'profiles' && col === 'employee_id') {
          return Promise.resolve({
            data: [
              { id: 'user-1', employee_id: 'TSP-001', personal_email: 'aarav.personal@gmail.com', email: 'aarav@triplesproduction.com' },
              { id: 'user-2', employee_id: 'TSP-002', personal_email: null, email: null },
            ],
            error: null,
          })
        }
        return Promise.resolve({ data: [], error: null })
      },
      order: () => chain,
      upsert: () => chain,
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
    }
    return chain
  }
  return {
    createAdminClient: async () => ({
      from: (table: string) => makeQuery(table),
    }),
    createClient: async () => ({
      from: (table: string) => makeQuery(table),
    }),
  }
})

import {
  generatePayslipPdfBytes,
  generatePayslipPdfBuffer,
  getPayslipFilename,
} from '@/lib/services/payslip-pdf.service'
import {
  MANDATORY_PAYSLIP_SENDER,
  validatePayslipSender,
  sendPayslipEmail,
  dispatchPayslipsForPayrollRun,
} from '@/lib/services/payslip-email.service'
import {
  MANDATORY_PAYSLIP_SENDER_EMAIL,
  resetPayslipDispatchesForTesting,
  getPayslipDispatchesForMonth,
} from '@/lib/services/payslip-dispatch.service'
import { finalizeMonthlyPayrollAction } from '@/lib/actions/payroll'
import {
  getPayslipDispatchOverviewAction,
  resendFailedPayslipsAction,
  resendSinglePayslipAction,
  previewPayslipPdfAction,
} from '@/lib/actions/payslip-communications'
import type { PayrollResult } from '@/types/payroll'

const samplePayrollResult: PayrollResult = {
  employeeId: 'emp-1',
  employeeIdNumber: 'TSP-001',
  name: 'Aarav Deshmukh',
  department: 'Production',
  salary: 35000,
  standardHours: 208,
  actualWorkedHours: 200,
  creditedLeaveHours: 8,
  unpaidLeaveHours: 0,
  paidHolidayHours: 0,
  wfhHours: 0,
  extraHours: 0,
  shortHours: 0,
  daysFullDay: 25,
  daysHalfDay: 0,
  daysUnpaidLeaveEod: 0,
  daysAbsent: 0,
  payableWorkedHours: 200,
  payableHours: 208,
  compOffMinutesEarned: 0,
  overtimePay: 0,
  unpaidLeaveDeduction: 0,
  shortHoursDeduction: 0,
  manualDeductions: 1000,
  deductionsCount: 1,
  deductionsList: [
    {
      id: 'ded-1',
      employee_id: 'emp-1',
      payroll_year: 2026,
      payroll_month: 11,
      deduction_type: 'Salary Advance',
      amount: 1000,
      reason: 'Festival advance',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ],
  totalPaidHours: 208,
  grossPay: 35000,
  totalDeductions: 1000,
  netPayable: 34000,
  hasPayrollData: true,
  isLocked: true,
  employmentType: 'Full Time',
  dailyStandardHours: 8,
}

const samplePayrollNoEmail: PayrollResult = {
  ...samplePayrollResult,
  employeeId: 'emp-2',
  employeeIdNumber: 'TSP-002',
  name: 'Meera Kulkarni',
  department: 'Design',
  salary: 30000,
  grossPay: 30000,
  manualDeductions: 0,
  totalDeductions: 0,
  deductionsList: [],
  deductionsCount: 0,
  netPayable: 30000,
}

describe('Automated Salary Slip Notification & Email Distribution', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    resetPayslipDispatchesForTesting()
    process.env = { ...originalEnv }
    delete process.env.RESEND_FROM_EMAIL
    mockSendBulkNotifications.mockResolvedValue({
      totalRecipients: 1,
      sentCount: 1,
      failedCount: 0,
      errors: [],
    })
  })

  afterEach(() => {
    process.env = originalEnv
    vi.unstubAllGlobals()
  })

  it('1. Strictly enforces sender email hr@triplesproduction.com and rejects unauthorized overrides', async () => {
    expect(MANDATORY_PAYSLIP_SENDER_EMAIL).toBe('hr@triplesproduction.com')
    expect(MANDATORY_PAYSLIP_SENDER).toBe('TripleS Production HR <hr@triplesproduction.com>')

    expect(validatePayslipSender().valid).toBe(true)
    expect(validatePayslipSender('hr@triplesproduction.com').valid).toBe(true)
    expect(validatePayslipSender('HR Team <hr@triplesproduction.com>').valid).toBe(true)

    const blockedOnboarding = validatePayslipSender('onboarding@resend.dev')
    expect(blockedOnboarding.valid).toBe(false)
    expect(blockedOnboarding.error).toContain('hr@triplesproduction.com')

    const blockedOther = validatePayslipSender('personal@gmail.com')
    expect(blockedOther.valid).toBe(false)

    process.env.RESEND_API_KEY = 're_test_key'
    process.env.RESEND_FROM_EMAIL = 'onboarding@resend.dev'

    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'msg_123' }),
    })
    vi.stubGlobal('fetch', fetchSpy)

    // Explicit override rejected without calling fetch
    const badRes = await sendPayslipEmail({
      toEmail: 'aarav@triplesproduction.com',
      employeeName: 'Aarav Deshmukh',
      employeeIdNumber: 'TSP-001',
      month: 11,
      year: 2026,
      netPayable: 34000,
      attachmentFilename: 'test.pdf',
      attachmentBase64: 'dGVzdA==',
      senderOverride: 'onboarding@resend.dev',
    })
    expect(badRes.success).toBe(false)
    expect(badRes.error).toContain('Configuration error')
    expect(fetchSpy).not.toHaveBeenCalled()

    // Valid send MUST ignore RESEND_FROM_EMAIL and send strictly from hr@triplesproduction.com
    const okRes = await sendPayslipEmail({
      toEmail: 'aarav@triplesproduction.com',
      employeeName: 'Aarav Deshmukh',
      employeeIdNumber: 'TSP-001',
      month: 11,
      year: 2026,
      netPayable: 34000,
      attachmentFilename: 'test.pdf',
      attachmentBase64: 'dGVzdA==',
    })
    expect(okRes.success).toBe(true)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const sentPayload = JSON.parse(fetchSpy.mock.calls[0][1].body)
    expect(sentPayload.from).toBe('TripleS Production HR <hr@triplesproduction.com>')
    expect(sentPayload.from).not.toContain('onboarding@resend.dev')
    expect(sentPayload.attachments).toHaveLength(1)
    expect(sentPayload.attachments[0].filename).toBe('test.pdf')
  })

  it('2. Generates valid non-empty PDF bytes starting with %PDF-', async () => {
    const filename = getPayslipFilename('TSP-001', 11, 2026)
    expect(filename).toBe('TripleS_Payslip_TSP-001_November_2026.pdf')

    const bytes = await generatePayslipPdfBytes({
      payroll: samplePayrollResult,
      employee: {
        id: 'emp-1',
        employee_id_number: 'TSP-001',
        name: 'Aarav Deshmukh',
        department: 'Production',
        designation: 'Video Editor',
        employment_type: 'Full Time',
        monthlyBasic: 35000,
      },
      year: 2026,
      month: 11,
      isFinalized: true,
    })

    expect(bytes.length).toBeGreaterThan(1000)
    const header = Buffer.from(bytes.slice(0, 5)).toString('ascii')
    expect(header).toBe('%PDF-')

    const buffer = await generatePayslipPdfBuffer({
      payroll: samplePayrollResult,
      employee: {
        id: 'emp-1',
        employee_id_number: 'TSP-001',
        name: 'Aarav Deshmukh',
      },
      year: 2026,
      month: 11,
      isFinalized: true,
    })
    expect(Buffer.isBuffer(buffer)).toBe(true)
    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')
  })

  it('3. Dispatches PDF emails + PAYSLIP_READY notifications on finalizeMonthlyPayrollAction and tolerates missing RESEND_API_KEY', async () => {
    mockGetCurrentUser.mockResolvedValue({ id: 'admin-1', role: 'Admin', email: 'admin@triplesproduction.com' })
    mockIsPayrollFinalized.mockResolvedValue(false)
    mockCalculateMonthlyPayroll.mockResolvedValue([samplePayrollResult, samplePayrollNoEmail])
    mockFinalizePayrollRun.mockResolvedValue({
      success: true,
      run: { id: 'run-nov-2026', year: 2026, month: 11, status: 'FINALIZED' },
    })
    mockSendBulkNotifications.mockResolvedValue({
      totalRecipients: 2,
      sentCount: 2,
      failedCount: 0,
      errors: [],
    })

    // Case A: RESEND_API_KEY present -> sends email with PDF attachment + notification
    process.env.RESEND_API_KEY = 're_live_mock'
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'resend_email_001' }),
    })
    vi.stubGlobal('fetch', fetchSpy)

    const finalizeRes = await finalizeMonthlyPayrollAction(2026, 11)
    expect(finalizeRes.success).toBe(true)
    expect((finalizeRes as any).emailsSent).toBe(1)
    expect((finalizeRes as any).emailsSkipped).toBe(1)
    expect((finalizeRes as any).emailsFailed).toBe(0)
    expect((finalizeRes as any).notificationsSent).toBe(2)

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
    expect(body.from).toBe('TripleS Production HR <hr@triplesproduction.com>')
    expect(body.to).toEqual(['aarav.personal@gmail.com'])
    expect(body.subject).toContain('November 2026')
    expect(body.attachments[0].filename).toBe('TripleS_Payslip_TSP-001_November_2026.pdf')
    expect(mockSendBulkNotifications).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'PAYSLIP_READY',
        userIds: expect.arrayContaining(['user-1', 'user-2']),
      })
    )

    // Case B: RESEND_API_KEY missing -> payroll finalization STILL SUCCEEDS
    resetPayslipDispatchesForTesting()
    delete process.env.RESEND_API_KEY
    const finalizeResNoKey = await finalizeMonthlyPayrollAction(2026, 12)
    expect(finalizeResNoKey.success).toBe(true)
    expect((finalizeResNoKey as any).emailsFailed).toBe(1)
    expect((finalizeResNoKey as any).dispatchWarning).toContain('RESEND_API_KEY')
  })

  it('4. Enforces idempotency unless forceRetry is true, and enforces Admin/HR RBAC (403 for employees)', async () => {
    process.env.RESEND_API_KEY = 're_test_idem'
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'resend_idem_1' }),
    })
    vi.stubGlobal('fetch', fetchSpy)

    // First dispatch sends 1 email
    const first = await dispatchPayslipsForPayrollRun({
      year: 2026,
      month: 10,
      payrollResults: [samplePayrollResult],
      triggeredBy: 'admin-1',
    })
    expect(first.emailsSent).toBe(1)
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // Second dispatch without forceRetry skips duplicate
    const second = await dispatchPayslipsForPayrollRun({
      year: 2026,
      month: 10,
      payrollResults: [samplePayrollResult],
      triggeredBy: 'admin-1',
    })
    expect(second.emailsSent).toBe(0)
    expect(second.emailsSkipped).toBe(1)
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // Explicit retry with forceRetry sends again and increments retried_count
    const retried = await dispatchPayslipsForPayrollRun({
      year: 2026,
      month: 10,
      payrollResults: [samplePayrollResult],
      triggeredBy: 'admin-1',
      forceRetry: true,
    })
    expect(retried.emailsSent).toBe(1)
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    const saved = await getPayslipDispatchesForMonth(2026, 10)
    expect(saved).toHaveLength(1)
    expect(saved[0].retried_count).toBe(1)
    expect(saved[0].sender_email).toBe('hr@triplesproduction.com')

    // RBAC checks: regular employee MUST get 403
    mockGetCurrentUser.mockResolvedValue({ id: 'emp-user-99', role: 'Employee', email: 'user@triplesproduction.com' })

    const overviewRes = await getPayslipDispatchOverviewAction(2026, 10)
    expect(overviewRes.success).toBe(false)
    expect(overviewRes.status).toBe(403)

    const bulkRetryRes = await resendFailedPayslipsAction(2026, 10)
    expect(bulkRetryRes.success).toBe(false)
    expect(bulkRetryRes.status).toBe(403)

    const singleRetryRes = await resendSinglePayslipAction(2026, 10, 'emp-1')
    expect(singleRetryRes.success).toBe(false)
    expect(singleRetryRes.status).toBe(403)

    const previewRes = await previewPayslipPdfAction(2026, 10, 'emp-1')
    expect(previewRes.success).toBe(false)
    expect(previewRes.status).toBe(403)
  })
})
