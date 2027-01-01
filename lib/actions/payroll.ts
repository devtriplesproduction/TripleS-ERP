'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { calculateMonthlyPayroll } from '@/lib/services/payroll.service'
import { PayrollDivisorPolicy } from '@/lib/services/payroll-config.service'
import { getCurrentUser } from '@/lib/auth'
import { calculateMonthlyBasicSalary, calculateIncrementPercentage, resolveCurrentSalary } from '@/lib/utils/salary'
import { checkRateLimit } from '@/lib/utils/rate-limiter'
import { measureAsync } from '@/lib/utils/perf-monitor'
import type { PayrollDeduction, PayrollDeductionActionResponse } from '@/types/payroll'

function safeRevalidatePath(pathUrl: string) {
  try {
    revalidatePath(pathUrl)
  } catch {
    // In test runner or non-request contexts, ignore static generation store invariant
  }
}

export async function addSalaryIncrementAction(
  employeeId: string,
  previousSalary: number | null | undefined,
  newSalary: number,
  incrementPercentage: number | null | undefined,
  effectiveDate: string | null | undefined,
  newPackage: number
) {
  try {
    const user = await getCurrentUser()
    if (!user || (user.role !== 'HR' && user.role !== 'Admin')) {
      return { success: false, error: 'Unauthorized: Financial data access is restricted to HR and Admin.' }
    }

    const rl = checkRateLimit(`salary-inc:${user.id}`, 10, 60 * 1000)
    if (!rl.success) {
      return { success: false, error: `Too many salary modifications. Please wait ${rl.retryAfterSeconds || 10}s.` }
    }

    const supabase = await createClient()

    // 1. Fetch employee to check employment type (e.g. Intern)
    const empQuery = supabase
      .from('employee_onboarding')
      .select('id, employment_type, stipend, salary, basic_salary')
      .eq('id', employeeId)
    const { data: emp } = typeof empQuery.maybeSingle === 'function' 
      ? await empQuery.maybeSingle() 
      : await empQuery.single()

    const isIntern = emp?.employment_type?.toLowerCase() === 'intern'

    // 2. Safe calculation for increment_percentage and previous_salary
    const safePrevSalary = Number(previousSalary ?? 0)
    const safeNewSalary = Number(newSalary)
    const computedPercentage = incrementPercentage !== null && incrementPercentage !== undefined
      ? Number(incrementPercentage)
      : calculateIncrementPercentage(safePrevSalary, safeNewSalary)

    const safePercentage = Number.isFinite(computedPercentage) ? computedPercentage : 0

    const { error: insertError } = await supabase
      .from('salary_history')
      .insert({
        employee_id: employeeId,
        previous_salary: safePrevSalary,
        new_salary: safeNewSalary,
        increment_percentage: safePercentage,
        effective_date: effectiveDate || new Date().toISOString().split('T')[0]
      })

    if (insertError) throw insertError

    // 3. Prepare update payload: for interns, keep stipend in sync as well
    const updatePayload: Record<string, any> = {
      salary: newPackage,
      basic_salary: safeNewSalary,
    }
    if (isIntern) {
      updatePayload.stipend = safeNewSalary
    }

    const { error: updateError } = await supabase
      .from('employee_onboarding')
      .update(updatePayload)
      .eq('id', employeeId)

    if (updateError) throw updateError

    revalidatePath('/employees')
    revalidatePath(`/employees/${employeeId}`)
    revalidatePath('/hr/onboarding')
    revalidatePath('/payroll')
    return {
      success: true,
      newSalary: safeNewSalary,
      incrementPercentage: safePercentage
    }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function getSalaryHistoryAction(employeeId: string) {
  try {
    const user = await getCurrentUser()
    if (!user || (user.role !== 'HR' && user.role !== 'Admin')) {
      return { success: false, error: 'Unauthorized: Financial data access is restricted to HR and Admin.' }
    }

    const rl = checkRateLimit(`salary-history-read:${user.id}`, 60, 60 * 1000)
    if (!rl.success) {
      return { success: false, error: `Too many requests. Please wait ${rl.retryAfterSeconds || 10}s.` }
    }

    const supabase = await createClient()
    const empQuery = supabase
      .from('employee_onboarding')
      .select('id, first_name, last_name, employee_id_number, department, designation, salary, stipend, employment_type, joining_date')
      .eq('id', employeeId)

    const [historyRes, empRes] = await Promise.all([
      supabase
        .from('salary_history')
        .select('id, employee_id, previous_salary, new_salary, increment_percentage, effective_date, reason, changed_by, created_at')
        .eq('employee_id', employeeId)
        .order('effective_date', { ascending: false })
        .order('created_at', { ascending: false }),
      typeof empQuery.maybeSingle === 'function'
        ? empQuery.maybeSingle()
        : empQuery.single(),
    ])

    if (historyRes.error) throw historyRes.error

    const history = historyRes.data || []
    const emp = empRes?.data || null
    const currentSalary = resolveCurrentSalary(emp, history)

    return {
      success: true,
      data: history,
      currentSalary,
      employee: emp
    }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function getPayrollConfigAction() {
  try {
    const { getAuthoritativeDivisorPolicy } = await import('@/lib/services/payroll-config.service');
    const policy = await getAuthoritativeDivisorPolicy();
    return { success: true, policy };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updatePayrollConfigAction(policy: PayrollDivisorPolicy) {
  try {
    const user = await getCurrentUser();
    if (!user || (user.role !== 'HR' && user.role !== 'Admin')) {
      return { success: false, error: 'Unauthorized: Only HR and Admin can update company payroll configuration.' };
    }

    const { setAuthoritativeDivisorPolicy } = await import('@/lib/services/payroll-config.service');
    const res = await setAuthoritativeDivisorPolicy(policy, user.id);
    if (!res.success) {
      return { success: false, error: res.error || 'Failed to update divisor policy' };
    }

    safeRevalidatePath('/payroll');

    return { success: true, policy: res.config.divisorPolicy };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getMonthlyPayrollAction(
  year: number,
  month: number,
  employeeIds?: string[],
  divisorMode?: PayrollDivisorPolicy
) {
  return measureAsync('getMonthlyPayrollAction', async () => {
    try {
      const user = await getCurrentUser()
      if (!user || (user.role !== 'HR' && user.role !== 'Admin')) {
        return { success: false, error: 'Unauthorized: Financial data access is restricted to HR and Admin.' }
      }

      const { getFinalizedPayroll, isPayrollFinalized } = await import('@/lib/services/payroll-records.service')
      const { getCompOffSettlementsForEmployees } = await import('@/lib/actions/compoff')
      const finalized = await isPayrollFinalized(year, month)

      const attachOffboardedCompOffSettlement = async (rows: any[]) => {
        const offboardedIds = rows.filter((r) => r.isOffboarded).map((r) => r.employeeId)
        if (offboardedIds.length === 0) return rows
        const map = await getCompOffSettlementsForEmployees(offboardedIds)
        return rows.map((r) =>
          r.isOffboarded ? { ...r, compOffSettlement: map.get(r.employeeId) ?? null } : r
        )
      }

      if (finalized) {
        const finalizedData = await getFinalizedPayroll(year, month, employeeIds)
        if (finalizedData && finalizedData.length > 0) {
          const enriched = await attachOffboardedCompOffSettlement(finalizedData)
          return {
            success: true,
            data: enriched,
            isFinalized: true
          }
        }
      }

      const results = await calculateMonthlyPayroll(
        year,
        month,
        employeeIds,
        divisorMode ? { divisorMode } : undefined
      )
      const enrichedResults = await attachOffboardedCompOffSettlement(results)
      return { success: true, data: enrichedResults, isFinalized: false }
    } catch (error: any) {
      return { success: false, error: error.message }
    }
  })
}

export async function finalizeMonthlyPayrollAction(
  year: number,
  month: number,
  divisorMode?: PayrollDivisorPolicy
) {
  try {
    const user = await getCurrentUser()
    if (!user || (user.role !== 'HR' && user.role !== 'Admin')) {
      return { success: false, error: 'Unauthorized: Finalizing payroll is restricted to HR and Admin.' }
    }

    const rl = checkRateLimit(`payroll-finalize:${user.id}`, 5, 60 * 1000)
    if (!rl.success) {
      return { success: false, error: `Too many finalization requests. Please wait ${rl.retryAfterSeconds || 10}s.` }
    }

    const { isPayrollFinalized, finalizePayrollRun } = await import('@/lib/services/payroll-records.service')
    const alreadyFinalized = await isPayrollFinalized(year, month)
    if (alreadyFinalized) {
      return { success: false, error: `Payroll for ${year}-${String(month).padStart(2, '0')} has already been finalized and locked.` }
    }

    // Compute fresh draft results to freeze with the selected or authoritative divisor policy
    const results = await calculateMonthlyPayroll(
      year,
      month,
      undefined,
      divisorMode ? { divisorMode } : undefined
    )
    const hasUnresolvedErrors = results.some(r => r.hasMissingSalary || r.calculationError);
    if (hasUnresolvedErrors) {
      const errorCount = results.filter(r => r.hasMissingSalary || r.calculationError).length;
      return {
        success: false,
        error: `Cannot finalize payroll: ${errorCount} employee(s) have missing salary structure or unresolved calculation errors. Please configure compensation before finalizing.`
      }
    }

    const finalizeRes = await finalizePayrollRun(year, month, results, user.id)

    if (!finalizeRes.success) {
      return { success: false, error: finalizeRes.error || 'Failed to finalize payroll.' }
    }

    // Non-blocking automated payslip PDF generation, email dispatch (strictly from hr@triplesproduction.com),
    // and real-time PAYSLIP_READY notifications. Failures MUST NOT roll back or fail finalization.
    let emailsSent = 0
    let emailsFailed = 0
    let emailsSkipped = 0
    let notificationsSent = 0
    let dispatchWarning: string | undefined

    try {
      const { dispatchPayslipsForPayrollRun } = await import('@/lib/services/payslip-email.service')
      const dispatchSummary = await dispatchPayslipsForPayrollRun({
        payrollRunId: finalizeRes.run?.id || null,
        year,
        month,
        payrollResults: results,
        triggeredBy: user.id,
      })
      emailsSent = dispatchSummary.emailsSent
      emailsFailed = dispatchSummary.emailsFailed
      emailsSkipped = dispatchSummary.emailsSkipped
      notificationsSent = dispatchSummary.notificationsSent
      if (dispatchSummary.configError) {
        dispatchWarning = dispatchSummary.configError
      }
    } catch (dispatchErr: any) {
      dispatchWarning = dispatchErr?.message || 'Payslip dispatch encountered an error.'
      console.warn('[PayrollAction] Non-blocking payslip dispatch warning:', dispatchWarning)
    }

    safeRevalidatePath('/payroll')
    safeRevalidatePath('/accounting/dashboard')

    return {
      success: true,
      message: `Payroll for ${year}-${String(month).padStart(2, '0')} successfully finalized and locked.`,
      run: finalizeRes.run,
      emailsSent,
      emailsFailed,
      emailsSkipped,
      notificationsSent,
      ...(dispatchWarning ? { dispatchWarning } : {}),
    }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function adjustMonthlyPayrollAction(
  year: number,
  month: number,
  employeeId: string,
  adjustmentAmount: number,
  reason: string
) {
  try {
    const user = await getCurrentUser()
    if (!user || (user.role !== 'HR' && user.role !== 'Admin')) {
      return { success: false, error: 'Unauthorized: Adjusting finalized payroll is restricted to HR and Admin.' }
    }

    const { adjustPayrollItem } = await import('@/lib/services/payroll-records.service')
    const adjustRes = await adjustPayrollItem(year, month, employeeId, adjustmentAmount, reason, user.id)

    if (!adjustRes.success) {
      return { success: false, error: adjustRes.error || 'Failed to apply adjustment.' }
    }

    safeRevalidatePath('/payroll')

    return { success: true, message: 'Audited adjustment applied successfully.' }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function addPayrollDeductionAction(input: {
  employee_id: string
  payroll_year: number
  payroll_month: number
  deduction_type: string
  amount: number
  reason: string
  notes?: string
}): Promise<PayrollDeductionActionResponse<PayrollDeduction>> {
  try {
    const user = await getCurrentUser()
    if (!user || (user.role !== 'HR' && user.role !== 'Admin')) {
      return { success: false, error: 'Unauthorized: Deductions can only be managed by HR or Admin.' }
    }

    const rl = checkRateLimit(`payroll-deduction:${user.id}`, 20, 60 * 1000)
    if (!rl.success) {
      return { success: false, error: `Too many deduction requests. Please wait ${rl.retryAfterSeconds || 10}s.` }
    }

    const { createPayrollDeduction } = await import('@/lib/services/payroll-deductions.service')
    const result = await createPayrollDeduction(input, user.id)

    if (result.success) {
      safeRevalidatePath('/payroll')
    }

    return result
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function cancelPayrollDeductionAction(deductionId: string): Promise<PayrollDeductionActionResponse<PayrollDeduction>> {
  try {
    const user = await getCurrentUser()
    if (!user || (user.role !== 'HR' && user.role !== 'Admin')) {
      return { success: false, error: 'Unauthorized: Deductions can only be managed by HR or Admin.' }
    }

    const rl = checkRateLimit(`payroll-deduction:${user.id}`, 20, 60 * 1000)
    if (!rl.success) {
      return { success: false, error: `Too many deduction requests. Please wait ${rl.retryAfterSeconds || 10}s.` }
    }

    const { cancelPayrollDeduction } = await import('@/lib/services/payroll-deductions.service')
    const result = await cancelPayrollDeduction(deductionId)

    if (result.success) {
      safeRevalidatePath('/payroll')
    }

    return result
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function getPayrollDeductionsAction(year: number, month: number, employeeId?: string): Promise<PayrollDeductionActionResponse<PayrollDeduction[]>> {
  try {
    const user = await getCurrentUser()
    if (!user || (user.role !== 'HR' && user.role !== 'Admin')) {
      return { success: false, error: 'Unauthorized: Financial data access is restricted to HR and Admin.' }
    }

    const { getDeductionsForMonth, getDeductionsForEmployee } = await import('@/lib/services/payroll-deductions.service')
    if (employeeId) {
      const data = await getDeductionsForEmployee(employeeId, year, month)
      return { success: true, data }
    }

    const data = await getDeductionsForMonth(year, month)
    return { success: true, data }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

/**
 * Secure Server Action for logged-in employees to view strictly their OWN monthly payroll.
 * The employee identity is verified directly from the authenticated session cookies.
 * Does NOT accept arbitrary employee ID from client, preventing any privilege escalation or horizontal data leakage.
 */
export async function getMyMonthlyPayrollAction(year: number, month: number) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized: Authentication required' }
    }

    const supabase = await createClient()

    // Resolve caller's own employee_onboarding record
    let empRecord: any = null

    if (user.employee_id) {
      const { data } = await supabase
        .from('employee_onboarding')
        .select('id, employee_id_number, first_name, last_name, department, designation, salary, basic_salary, stipend, joining_date, employment_status, employment_type')
        .eq('employee_id_number', user.employee_id)
        .maybeSingle()
      empRecord = data
    }

    if (!empRecord) {
      const { data } = await supabase
        .from('employee_onboarding')
        .select('id, employee_id_number, first_name, last_name, department, designation, salary, basic_salary, stipend, joining_date, employment_status, employment_type')
        .or(`auth_user_id.eq.${user.id},email.eq.${user.email}`)
        .maybeSingle()
      empRecord = data
    }

    if (!empRecord) {
      return { success: false, error: 'No employee record linked to your account.' }
    }

    if (empRecord.employment_status === 'Inactive' || empRecord.employment_status === 'Terminated') {
      return { success: false, error: 'Account inactive or access disabled.' }
    }

    const { getFinalizedPayroll, isPayrollFinalized } = await import('@/lib/services/payroll-records.service')
    const finalized = await isPayrollFinalized(year, month)
    let payroll: any = null
    let isFinalized = false

    if (finalized) {
      const finalizedRecords = await getFinalizedPayroll(year, month, [empRecord.id])
      if (finalizedRecords && finalizedRecords.length > 0) {
        payroll = finalizedRecords[0]
        isFinalized = true
      }
    }

    if (!payroll) {
      // Securely calculate payroll ONLY for this single employee
      const results = await calculateMonthlyPayroll(year, month, [empRecord.id])
      payroll = results && results.length > 0 ? results[0] : null
    }

    const isIntern = empRecord.employment_type?.toLowerCase() === 'intern'
    const resolvedMonthlyBasic = isIntern
      ? Number(empRecord.stipend ?? empRecord.basic_salary ?? 0)
      : Number(empRecord.basic_salary || calculateMonthlyBasicSalary(empRecord.salary || 0))

    return {
      success: true,
      data: payroll,
      isFinalized,
      employee: {
        id: empRecord.id,
        employee_id_number: empRecord.employee_id_number,
        name: `${empRecord.first_name || ''} ${empRecord.last_name || ''}`.trim() || user.employee_name,
        department: empRecord.department || user.department,
        designation: empRecord.designation || user.designation,
        joining_date: empRecord.joining_date,
        employment_type: empRecord.employment_type || 'Full Time',
        employment_status: empRecord.employment_status || 'Active',
        annualPackage: empRecord.salary || 0,
        monthlyBasic: resolvedMonthlyBasic,
        stipend: empRecord.stipend ?? null,
      }
    }
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to fetch payroll.' }
  }
}

/**
 * Secure Server Action for Admin / HR to inspect a specific employee's monthly payroll & slip metadata.
 */
export async function getEmployeeMonthlyPayrollAction(employeeId: string, year: number, month: number) {
  try {
    const user = await getCurrentUser()
    if (!user || (user.role !== 'Admin' && user.role !== 'HR')) {
      return { success: false, error: 'Unauthorized: Financial data access is restricted to HR and Admin.' }
    }

    if (!employeeId || typeof employeeId !== 'string') {
      return { success: false, error: 'Employee ID is required.' }
    }

    const supabase = await createClient()
    const selectFields =
      'id, employee_id_number, first_name, last_name, department, designation, salary, basic_salary, stipend, joining_date, employment_status, employment_type'

    let empRecord: any = null

    const byIdQuery = supabase
      .from('employee_onboarding')
      .select(selectFields)
      .eq('id', employeeId)
    const { data: byIdData } = typeof byIdQuery.maybeSingle === 'function'
      ? await byIdQuery.maybeSingle()
      : await byIdQuery.single()
    empRecord = byIdData

    if (!empRecord) {
      const byNumQuery = supabase
        .from('employee_onboarding')
        .select(selectFields)
        .eq('employee_id_number', employeeId)
      const { data: byNumData } = typeof byNumQuery.maybeSingle === 'function'
        ? await byNumQuery.maybeSingle()
        : await byNumQuery.single()
      empRecord = byNumData
    }

    if (!empRecord) {
      return { success: false, error: 'Employee onboarding record not found.' }
    }

    const { getFinalizedPayroll, isPayrollFinalized } = await import('@/lib/services/payroll-records.service')
    const finalized = await isPayrollFinalized(year, month)
    let payroll: any = null
    let isFinalized = false

    if (finalized) {
      const finalizedRecords = await getFinalizedPayroll(year, month, [empRecord.id])
      if (finalizedRecords && finalizedRecords.length > 0) {
        payroll = finalizedRecords[0]
        isFinalized = true
      }
    }

    if (!payroll) {
      const results = await calculateMonthlyPayroll(year, month, [empRecord.id])
      payroll = results && results.length > 0 ? results[0] : null
    }

    const isIntern = empRecord.employment_type?.toLowerCase() === 'intern'
    const resolvedMonthlyBasic = isIntern
      ? Number(empRecord.stipend ?? empRecord.basic_salary ?? 0)
      : Number(empRecord.basic_salary || calculateMonthlyBasicSalary(empRecord.salary || 0))

    return {
      success: true,
      data: payroll,
      isFinalized,
      employee: {
        id: empRecord.id,
        employee_id_number: empRecord.employee_id_number,
        name: `${empRecord.first_name || ''} ${empRecord.last_name || ''}`.trim() || 'Employee',
        department: empRecord.department || null,
        designation: empRecord.designation || null,
        joining_date: empRecord.joining_date || null,
        employment_type: empRecord.employment_type || 'Full Time',
        employment_status: empRecord.employment_status || 'Active',
        annualPackage: empRecord.salary || 0,
        monthlyBasic: resolvedMonthlyBasic,
        stipend: empRecord.stipend ?? null,
      }
    }
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to fetch employee payroll.' }
  }
}

/**
 * Secure Server Action for logged-in employees to view strictly their OWN salary increment history.
 * Read-only access to own historical revisions.
 */
export async function getMySalaryHistoryAction() {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized: Authentication required' }
    }

    const supabase = await createClient()

    let empRecord: any = null

    if (user.employee_id) {
      const { data } = await supabase
        .from('employee_onboarding')
        .select('id, employee_id_number, salary, basic_salary, joining_date')
        .eq('employee_id_number', user.employee_id)
        .maybeSingle()
      empRecord = data
    }

    if (!empRecord) {
      const { data } = await supabase
        .from('employee_onboarding')
        .select('id, employee_id_number, salary, basic_salary, joining_date')
        .or(`auth_user_id.eq.${user.id},email.eq.${user.email}`)
        .maybeSingle()
      empRecord = data
    }

    if (!empRecord) {
      return { success: false, error: 'No employee record linked to your account.' }
    }

    const { data: history, error } = await supabase
      .from('salary_history')
      .select('id, previous_salary, new_salary, increment_percentage, effective_date, created_at')
      .eq('employee_id', empRecord.id)
      .order('effective_date', { ascending: false })
      .order('created_at', { ascending: false })

    if (error) throw error

    return {
      success: true,
      data: history || [],
      currentPackage: empRecord.salary || 0,
      joiningDate: empRecord.joining_date || null
    }
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to fetch salary history.' }
  }
}

export interface MonthlySalaryChartPoint {
  month: number
  monthLabel: string
  baseSalary: number
  grossPay: number
  totalDeductions: number
  netPayable: number
  isFinalized: boolean
  hasData: boolean
}

export interface EmployeeSalaryChartResult {
  success: boolean
  year?: number
  months?: MonthlySalaryChartPoint[]
  averageNetSalary?: number
  averageBaseSalary?: number
  totalNetPaid?: number
  monthsWithData?: number
  error?: string
}

const CHART_MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Secure Server Action for Admin / HR to fetch 12-month salary chart data and averages for an employee.
 */
export async function getEmployeeSalaryChartAction(
  employeeId: string,
  year?: number
): Promise<EmployeeSalaryChartResult> {
  try {
    const user = await getCurrentUser()
    if (!user || (user.role !== 'Admin' && user.role !== 'HR')) {
      return { success: false, error: 'Unauthorized: Financial data access is restricted to HR and Admin.' }
    }

    if (!employeeId || typeof employeeId !== 'string') {
      return { success: false, error: 'Employee ID is required.' }
    }

    const rl = checkRateLimit(`salary-chart-read:${user.id}`, 60, 60 * 1000)
    if (!rl.success) {
      return { success: false, error: `Too many requests. Please wait ${rl.retryAfterSeconds || 10}s.` }
    }

    const now = new Date()
    const currentYear = now.getFullYear()
    const currentMonth = now.getMonth() + 1
    const targetYear = year && Number.isFinite(year) ? year : currentYear

    const { getFinalizedPayroll, isPayrollFinalized } = await import('@/lib/services/payroll-records.service')

    const monthNumbers = Array.from({ length: 12 }, (_, idx) => idx + 1)
    const months = await Promise.all(
      monthNumbers.map(async (m): Promise<MonthlySalaryChartPoint> => {
        const monthLabel = CHART_MONTH_LABELS[m - 1]
        const isFutureMonth = targetYear > currentYear || (targetYear === currentYear && m > currentMonth)

        if (isFutureMonth) {
          return {
            month: m,
            monthLabel,
            baseSalary: 0,
            grossPay: 0,
            totalDeductions: 0,
            netPayable: 0,
            isFinalized: false,
            hasData: false,
          }
        }

        const finalized = await isPayrollFinalized(targetYear, m)
        let record: any = null
        let isFinalizedMonth = false

        if (finalized) {
          const finalizedRecords = await getFinalizedPayroll(targetYear, m, [employeeId])
          if (finalizedRecords && finalizedRecords.length > 0) {
            record = finalizedRecords[0]
            isFinalizedMonth = true
          }
        }

        if (!record) {
          const calculated = await calculateMonthlyPayroll(targetYear, m, [employeeId])
          record = calculated && calculated.length > 0 ? calculated[0] : null
        }

        if (!record || (!record.hasPayrollData && Number(record.netPayable || 0) <= 0)) {
          return {
            month: m,
            monthLabel,
            baseSalary: 0,
            grossPay: 0,
            totalDeductions: 0,
            netPayable: 0,
            isFinalized: isFinalizedMonth,
            hasData: false,
          }
        }

        return {
          month: m,
          monthLabel,
          baseSalary: Number((record.salary || 0).toFixed(2)),
          grossPay: Number((record.grossPay || 0).toFixed(2)),
          totalDeductions: Number((record.totalDeductions || 0).toFixed(2)),
          netPayable: Number((record.netPayable || 0).toFixed(2)),
          isFinalized: isFinalizedMonth,
          hasData: true,
        }
      })
    )

    const activeMonths = months.filter((m) => m.hasData)
    const totalNetPaid = activeMonths.reduce((sum, m) => sum + m.netPayable, 0)
    const totalBase = activeMonths.reduce((sum, m) => sum + m.baseSalary, 0)
    const count = activeMonths.length

    return {
      success: true,
      year: targetYear,
      months,
      averageNetSalary: count > 0 ? Number((totalNetPaid / count).toFixed(2)) : 0,
      averageBaseSalary: count > 0 ? Number((totalBase / count).toFixed(2)) : 0,
      totalNetPaid: Number(totalNetPaid.toFixed(2)),
      monthsWithData: count,
    }
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to load salary chart data.' }
  }
}

