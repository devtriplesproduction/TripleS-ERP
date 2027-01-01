'use server'

import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/server'
import { requireAccountingAdmin } from '@/lib/permissions/accounting'
import type {
  PettyCashEntry,
  PettyCashFund,
  PettyCashFundWithStats,
  PettyCashPayload,
} from '@/types/accounting-treasury'

const fundSchema = z.object({
  name: z.string().trim().min(1, 'Cash box name is required').max(120),
  custodian_id: z.string().uuid().nullable().optional(),
  custodian_name: z.string().trim().max(120).nullable().optional(),
  opening_balance: z.coerce.number().min(0, 'Opening balance cannot be negative').default(0),
  imprest_limit: z.coerce.number().min(0, 'Imprest limit cannot be negative').default(0),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
})

const entrySchema = z.object({
  fund_id: z.string().uuid('Select a valid cash box'),
  entry_type: z.enum(['TOPUP', 'EXPENSE', 'ADJUSTMENT']),
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date is required'),
  category: z.string().trim().min(1, 'Category is required').max(100),
  description: z.string().trim().min(1, 'Description is required').max(300),
  recipient_name: z.string().trim().max(120).nullable().optional(),
  voucher_number: z.string().trim().max(60).nullable().optional(),
  payment_method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER']).default('CASH'),
  amount: z.coerce.number().gt(0, 'Amount must be greater than 0'),
  notes: z.string().trim().max(500).nullable().optional(),
  allow_overdraft: z.boolean().optional(),
})

const PETTY_CASH_FUND_COLUMNS =
  'id, name, custodian_id, custodian_name, opening_balance, imprest_limit, status, created_by, created_at, updated_at'

const PETTY_CASH_ENTRY_COLUMNS =
  'id, fund_id, entry_type, entry_date, category, description, recipient_name, voucher_number, payment_method, amount, notes, created_by, created_at, updated_at'

function normalizeFund(row: Record<string, unknown>): PettyCashFund {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    custodian_id: row.custodian_id ? String(row.custodian_id) : null,
    custodian_name: row.custodian_name ? String(row.custodian_name) : null,
    opening_balance: Number(row.opening_balance || 0),
    imprest_limit: Number(row.imprest_limit || 0),
    status: (row.status as PettyCashFund['status']) || 'ACTIVE',
    created_by: String(row.created_by || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  }
}

function normalizeEntry(
  row: Record<string, unknown>,
  fundMap: Map<string, string>
): PettyCashEntry {
  const fundId = String(row.fund_id)
  return {
    id: String(row.id),
    fund_id: fundId,
    fund_name: fundMap.get(fundId) || undefined,
    entry_type: (row.entry_type as PettyCashEntry['entry_type']) || 'EXPENSE',
    entry_date: String(row.entry_date || ''),
    category: String(row.category || ''),
    description: String(row.description || ''),
    recipient_name: row.recipient_name ? String(row.recipient_name) : null,
    voucher_number: row.voucher_number ? String(row.voucher_number) : null,
    payment_method: (row.payment_method as PettyCashEntry['payment_method']) || 'CASH',
    amount: Number(row.amount || 0),
    notes: row.notes ? String(row.notes) : null,
    created_by: String(row.created_by || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  }
}

export async function getPettyCashDataAction(): Promise<{
  success: boolean
  data?: PettyCashPayload
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  try {
    const admin = await createAdminClient()
    const [fundsRes, entriesRes, profilesRes] = await Promise.all([
      admin
        .from('accounting_petty_cash_funds')
        .select(PETTY_CASH_FUND_COLUMNS)
        .order('created_at', { ascending: true }),
      admin
        .from('accounting_petty_cash_entries')
        .select(PETTY_CASH_ENTRY_COLUMNS)
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false }),
      admin
        .from('profiles')
        .select('id, first_name, last_name, employee_id')
        .order('first_name', { ascending: true }),
    ])

    if (fundsRes.error) return { success: false, error: fundsRes.error.message }
    if (entriesRes.error) return { success: false, error: entriesRes.error.message }

    const rawFunds = (fundsRes.data || []).map((r) => normalizeFund(r as Record<string, unknown>))
    const fundNameMap = new Map(rawFunds.map((f) => [f.id, f.name]))
    const entries = (entriesRes.data || []).map((r) =>
      normalizeEntry(r as Record<string, unknown>, fundNameMap)
    )

    const funds: PettyCashFundWithStats[] = rawFunds.map((fund) => {
      const fundEntries = entries.filter((e) => e.fund_id === fund.id)
      let topups = 0
      let expenses = 0
      let adjustments = 0
      for (const e of fundEntries) {
        if (e.entry_type === 'TOPUP') topups += e.amount
        else if (e.entry_type === 'EXPENSE') expenses += e.amount
        else adjustments += e.amount
      }
      const current_balance = Math.round((fund.opening_balance + topups + adjustments - expenses) * 100) / 100
      return {
        ...fund,
        current_balance,
        total_topups: Math.round(topups * 100) / 100,
        total_expenses: Math.round(expenses * 100) / 100,
        entry_count: fundEntries.length,
      }
    })

    const currentMonthPrefix = new Date().toISOString().slice(0, 7)
    let monthlyTopUps = 0
    let monthlyExpenses = 0
    for (const e of entries) {
      if (e.entry_date.startsWith(currentMonthPrefix)) {
        if (e.entry_type === 'TOPUP') monthlyTopUps += e.amount
        else if (e.entry_type === 'EXPENSE') monthlyExpenses += e.amount
      }
    }

    const totalCashBalance = funds.reduce((s, f) => s + f.current_balance, 0)
    const activeFundsCount = funds.filter((f) => f.status === 'ACTIVE').length

    const custodians = (profilesRes.data || []).map((p: Record<string, unknown>) => {
      const fullName = [p.first_name, p.last_name].filter(Boolean).join(' ').trim()
      return {
        id: String(p.id),
        name: fullName || String(p.employee_id || 'Staff'),
      }
    })

    return {
      success: true,
      data: {
        funds,
        entries,
        custodians,
        kpis: {
          totalCashBalance: Math.round(totalCashBalance * 100) / 100,
          monthlyTopUps: Math.round(monthlyTopUps * 100) / 100,
          monthlyExpenses: Math.round(monthlyExpenses * 100) / 100,
          activeFundsCount,
        },
      },
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load petty cash data',
    }
  }
}

export async function upsertPettyCashFundAction(
  input: z.infer<typeof fundSchema> & { id?: string }
): Promise<{ success: boolean; data?: PettyCashFund; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  const parsed = fundSchema.safeParse({
    ...input,
    custodian_id: input.custodian_id || null,
    custodian_name: input.custodian_name || null,
  })
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid fund data' }
  }

  try {
    const admin = await createAdminClient()
    if (input.id) {
      const { data, error } = await admin
        .from('accounting_petty_cash_funds')
        .update({ ...parsed.data, updated_at: new Date().toISOString() })
        .eq('id', input.id)
        .select(PETTY_CASH_FUND_COLUMNS)
        .single()
      if (error) return { success: false, error: error.message }
      return { success: true, data: normalizeFund(data as Record<string, unknown>) }
    } else {
      const { data, error } = await admin
        .from('accounting_petty_cash_funds')
        .insert({ ...parsed.data, created_by: auth.user.id })
        .select(PETTY_CASH_FUND_COLUMNS)
        .single()
      if (error) return { success: false, error: error.message }
      return { success: true, data: normalizeFund(data as Record<string, unknown>) }
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save petty cash fund',
    }
  }
}

export async function deletePettyCashFundAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, error: 'Invalid fund ID' }
  }

  try {
    const admin = await createAdminClient()
    const { error } = await admin.from('accounting_petty_cash_funds').delete().eq('id', id)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete cash box',
    }
  }
}

export async function upsertPettyCashEntryAction(
  input: z.infer<typeof entrySchema> & { id?: string }
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  const parsed = entrySchema.safeParse({
    ...input,
    recipient_name: input.recipient_name || null,
    voucher_number: input.voucher_number || null,
    notes: input.notes || null,
  })
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid entry data' }
  }

  try {
    const admin = await createAdminClient()

    if (parsed.data.entry_type === 'EXPENSE' && !parsed.data.allow_overdraft) {
      const [fundRes, entriesRes] = await Promise.all([
        admin
          .from('accounting_petty_cash_funds')
          .select('opening_balance')
          .eq('id', parsed.data.fund_id)
          .single(),
        admin
          .from('accounting_petty_cash_entries')
          .select('id, entry_type, amount')
          .eq('fund_id', parsed.data.fund_id),
      ])

      if (!fundRes.error && fundRes.data) {
        let balance = Number(fundRes.data.opening_balance || 0)
        for (const e of entriesRes.data || []) {
          if (input.id && e.id === input.id) continue
          if (e.entry_type === 'TOPUP' || e.entry_type === 'ADJUSTMENT') balance += Number(e.amount || 0)
          else if (e.entry_type === 'EXPENSE') balance -= Number(e.amount || 0)
        }
        if (parsed.data.amount > balance) {
          return {
            success: false,
            error: `Insufficient balance (Available: ₹${balance.toLocaleString('en-IN')}). Top up cash first or enable override.`,
          }
        }
      }
    }

    const { allow_overdraft: _ignored, ...dbPayload } = parsed.data
    if (input.id) {
      const { error } = await admin
        .from('accounting_petty_cash_entries')
        .update({ ...dbPayload, updated_at: new Date().toISOString() })
        .eq('id', input.id)
      if (error) return { success: false, error: error.message }
    } else {
      const { error } = await admin
        .from('accounting_petty_cash_entries')
        .insert({ ...dbPayload, created_by: auth.user.id })
      if (error) return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save petty cash entry',
    }
  }
}

export async function deletePettyCashEntryAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, error: 'Invalid entry ID' }
  }

  try {
    const admin = await createAdminClient()
    const { error } = await admin.from('accounting_petty_cash_entries').delete().eq('id', id)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete entry',
    }
  }
}
