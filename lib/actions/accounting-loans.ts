'use server'

import { addMonths, format, parseISO } from 'date-fns'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/server'
import { requireAccountingAdmin } from '@/lib/permissions/accounting'
import type {
  AccountingLoan,
  LoanRepayment,
  LoansPayload,
  LoanWithStats,
} from '@/types/accounting-treasury'

const loanSchema = z.object({
  loan_name: z.string().trim().min(1, 'Loan name is required').max(150),
  lender_or_party: z.string().trim().min(1, 'Lender / Party is required').max(150),
  loan_direction: z.enum(['BORROWED', 'LENT']).default('BORROWED'),
  loan_type: z
    .enum(['TERM_LOAN', 'VEHICLE', 'EQUIPMENT', 'WORKING_CAPITAL', 'PERSONAL', 'OTHER'])
    .default('TERM_LOAN'),
  principal_amount: z.coerce.number().gt(0, 'Principal must be greater than 0'),
  interest_rate_annual: z.coerce.number().min(0, 'Interest rate cannot be negative').max(100),
  interest_type: z.enum(['REDUCING', 'FLAT']).default('REDUCING'),
  tenure_months: z.coerce.number().int().min(1, 'Tenure must be at least 1 month').max(600),
  emi_amount: z.coerce.number().min(0),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid start date is required'),
  next_due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  payment_account: z.string().trim().max(120).nullable().optional(),
  status: z.enum(['ACTIVE', 'CLOSED', 'DEFAULTED']).default('ACTIVE'),
  notes: z.string().trim().max(500).nullable().optional(),
})

const repaymentSchema = z.object({
  loan_id: z.string().uuid('Valid loan ID is required'),
  payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid payment date is required'),
  amount_paid: z.coerce.number().gt(0, 'Amount paid must be greater than 0'),
  principal_component: z.coerce.number().min(0),
  interest_component: z.coerce.number().min(0),
  payment_method: z.string().trim().min(1).default('BANK_TRANSFER'),
  reference_number: z.string().trim().max(100).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
})

const LOAN_COLUMNS =
  'id, loan_name, lender_or_party, loan_direction, loan_type, principal_amount, interest_rate_annual, interest_type, tenure_months, emi_amount, start_date, next_due_date, payment_account, status, notes, created_by, created_at, updated_at'

const LOAN_REPAYMENT_COLUMNS =
  'id, loan_id, installment_number, payment_date, amount_paid, principal_component, interest_component, payment_method, reference_number, notes, created_by, created_at'

function normalizeLoan(row: Record<string, unknown>): AccountingLoan {
  return {
    id: String(row.id),
    loan_name: String(row.loan_name || ''),
    lender_or_party: String(row.lender_or_party || ''),
    loan_direction: (row.loan_direction as AccountingLoan['loan_direction']) || 'BORROWED',
    loan_type: (row.loan_type as AccountingLoan['loan_type']) || 'TERM_LOAN',
    principal_amount: Number(row.principal_amount || 0),
    interest_rate_annual: Number(row.interest_rate_annual || 0),
    interest_type: (row.interest_type as AccountingLoan['interest_type']) || 'REDUCING',
    tenure_months: Number(row.tenure_months || 1),
    emi_amount: Number(row.emi_amount || 0),
    start_date: String(row.start_date || ''),
    next_due_date: row.next_due_date ? String(row.next_due_date) : null,
    payment_account: row.payment_account ? String(row.payment_account) : null,
    status: (row.status as AccountingLoan['status']) || 'ACTIVE',
    notes: row.notes ? String(row.notes) : null,
    created_by: String(row.created_by || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  }
}

function normalizeRepayment(row: Record<string, unknown>): LoanRepayment {
  return {
    id: String(row.id),
    loan_id: String(row.loan_id),
    installment_number: Number(row.installment_number || 1),
    payment_date: String(row.payment_date || ''),
    amount_paid: Number(row.amount_paid || 0),
    principal_component: Number(row.principal_component || 0),
    interest_component: Number(row.interest_component || 0),
    payment_method: String(row.payment_method || 'BANK_TRANSFER'),
    reference_number: row.reference_number ? String(row.reference_number) : null,
    notes: row.notes ? String(row.notes) : null,
    created_by: String(row.created_by || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  }
}

export async function getLoansDataAction(): Promise<{
  success: boolean
  data?: LoansPayload
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  try {
    const admin = await createAdminClient()
    const [loansRes, repaymentsRes] = await Promise.all([
      admin.from('accounting_loans').select(LOAN_COLUMNS).order('created_at', { ascending: false }),
      admin
        .from('accounting_loan_repayments')
        .select(LOAN_REPAYMENT_COLUMNS)
        .order('installment_number', { ascending: false }),
    ])

    if (loansRes.error) return { success: false, error: loansRes.error.message }
    if (repaymentsRes.error) return { success: false, error: repaymentsRes.error.message }

    const rawLoans = (loansRes.data || []).map((r) => normalizeLoan(r as Record<string, unknown>))
    const repayments = (repaymentsRes.data || []).map((r) =>
      normalizeRepayment(r as Record<string, unknown>)
    )

    const loans: LoanWithStats[] = rawLoans.map((loan) => {
      const loanReps = repayments.filter((r) => r.loan_id === loan.id)
      const principalRepaid = loanReps.reduce((s, r) => s + r.principal_component, 0)
      const interestPaid = loanReps.reduce((s, r) => s + r.interest_component, 0)
      const totalPaid = loanReps.reduce((s, r) => s + r.amount_paid, 0)
      const outstanding = Math.max(
        0,
        Math.round((loan.principal_amount - principalRepaid) * 100) / 100
      )
      const progress =
        loan.principal_amount > 0
          ? Math.min(100, Math.round((principalRepaid / loan.principal_amount) * 1000) / 10)
          : 0

      return {
        ...loan,
        principal_repaid: Math.round(principalRepaid * 100) / 100,
        interest_paid: Math.round(interestPaid * 100) / 100,
        total_paid: Math.round(totalPaid * 100) / 100,
        outstanding_principal: outstanding,
        progress_percent: progress,
        repayments_count: loanReps.length,
      }
    })

    const totalOutstandingPrincipal = loans
      .filter((l) => l.status === 'ACTIVE')
      .reduce((s, l) => s + l.outstanding_principal, 0)
    const monthlyEmiCommitment = loans
      .filter((l) => l.status === 'ACTIVE' && l.loan_direction === 'BORROWED')
      .reduce((s, l) => s + l.emi_amount, 0)
    const totalPrincipalRepaid = loans.reduce((s, l) => s + l.principal_repaid, 0)
    const totalInterestPaid = loans.reduce((s, l) => s + l.interest_paid, 0)

    return {
      success: true,
      data: {
        loans,
        repayments,
        kpis: {
          totalOutstandingPrincipal: Math.round(totalOutstandingPrincipal * 100) / 100,
          monthlyEmiCommitment: Math.round(monthlyEmiCommitment * 100) / 100,
          totalPrincipalRepaid: Math.round(totalPrincipalRepaid * 100) / 100,
          totalInterestPaid: Math.round(totalInterestPaid * 100) / 100,
        },
      },
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load loans data',
    }
  }
}

export async function upsertLoanAction(
  input: z.infer<typeof loanSchema> & { id?: string }
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  const parsed = loanSchema.safeParse({
    ...input,
    next_due_date: input.next_due_date || null,
    payment_account: input.payment_account || null,
    notes: input.notes || null,
  })
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid loan data' }
  }

  try {
    const admin = await createAdminClient()
    let nextDue = parsed.data.next_due_date
    if (!nextDue && !input.id) {
      try {
        nextDue = format(addMonths(parseISO(parsed.data.start_date), 1), 'yyyy-MM-dd')
      } catch {
        nextDue = parsed.data.start_date
      }
    }

    if (input.id) {
      const { error } = await admin
        .from('accounting_loans')
        .update({
          ...parsed.data,
          next_due_date: nextDue,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.id)
      if (error) return { success: false, error: error.message }
    } else {
      const { error } = await admin.from('accounting_loans').insert({
        ...parsed.data,
        next_due_date: nextDue,
        created_by: auth.user.id,
      })
      if (error) return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save loan',
    }
  }
}

export async function deleteLoanAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, error: 'Invalid loan ID' }
  }

  try {
    const admin = await createAdminClient()
    const { error } = await admin.from('accounting_loans').delete().eq('id', id)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete loan',
    }
  }
}

export async function recordLoanRepaymentAction(
  input: z.infer<typeof repaymentSchema>
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  const parsed = repaymentSchema.safeParse({
    ...input,
    reference_number: input.reference_number || null,
    notes: input.notes || null,
  })
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid repayment data' }
  }

  try {
    const admin = await createAdminClient()
    const [loanRes, repsRes] = await Promise.all([
      admin.from('accounting_loans').select('id, principal_amount, next_due_date, status').eq('id', parsed.data.loan_id).single(),
      admin
        .from('accounting_loan_repayments')
        .select('installment_number, principal_component')
        .eq('loan_id', parsed.data.loan_id),
    ])

    if (loanRes.error || !loanRes.data) {
      return { success: false, error: loanRes.error?.message || 'Loan not found' }
    }

    const existingReps = repsRes.data || []
    const nextInstallment =
      existingReps.reduce((max, r) => Math.max(max, Number(r.installment_number || 0)), 0) + 1

    const { error: insErr } = await admin.from('accounting_loan_repayments').insert({
      ...parsed.data,
      installment_number: nextInstallment,
      created_by: auth.user.id,
    })
    if (insErr) return { success: false, error: insErr.message }

    const totalPrincipalPaid =
      existingReps.reduce((s, r) => s + Number(r.principal_component || 0), 0) +
      parsed.data.principal_component
    const remaining = Number(loanRes.data.principal_amount || 0) - totalPrincipalPaid

    let nextDue = loanRes.data.next_due_date
    if (nextDue) {
      try {
        nextDue = format(addMonths(parseISO(String(nextDue)), 1), 'yyyy-MM-dd')
      } catch {
        // keep current
      }
    }

    const nextStatus = remaining <= 0.01 ? 'CLOSED' : loanRes.data.status
    await admin
      .from('accounting_loans')
      .update({
        status: nextStatus,
        next_due_date: nextStatus === 'CLOSED' ? null : nextDue,
        updated_at: new Date().toISOString(),
      })
      .eq('id', parsed.data.loan_id)

    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record loan repayment',
    }
  }
}

export async function deleteLoanRepaymentAction(
  repaymentId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  if (!z.string().uuid().safeParse(repaymentId).success) {
    return { success: false, error: 'Invalid repayment ID' }
  }

  try {
    const admin = await createAdminClient()
    const { data: rep } = await admin
      .from('accounting_loan_repayments')
      .select('loan_id')
      .eq('id', repaymentId)
      .maybeSingle()

    const { error } = await admin
      .from('accounting_loan_repayments')
      .delete()
      .eq('id', repaymentId)
    if (error) return { success: false, error: error.message }

    if (rep?.loan_id) {
      await admin
        .from('accounting_loans')
        .update({ status: 'ACTIVE', updated_at: new Date().toISOString() })
        .eq('id', rep.loan_id)
    }

    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete repayment',
    }
  }
}
