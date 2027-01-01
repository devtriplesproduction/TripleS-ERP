'use server'

import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/server'
import { requireAccountingAdmin } from '@/lib/permissions/accounting'
import type {
  AccountingInvestment,
  InvestmentsPayload,
  InvestmentTransaction,
  InvestmentWithStats,
} from '@/types/accounting-treasury'

const investmentSchema = z.object({
  name: z.string().trim().min(1, 'Investment name is required').max(150),
  investment_type: z
    .enum(['FD', 'MUTUAL_FUND', 'EQUITY', 'GOLD', 'BONDS', 'REAL_ESTATE', 'EQUIPMENT_ASSET', 'OTHER'])
    .default('FD'),
  platform_or_institution: z.string().trim().min(1, 'Platform / Institution is required').max(150),
  folio_or_account_no: z.string().trim().max(100).nullable().optional(),
  invested_amount: z.coerce.number().min(0, 'Invested amount cannot be negative'),
  current_value: z.coerce.number().min(0, 'Current value cannot be negative'),
  expected_return_rate: z.coerce.number().min(0).max(500).default(0),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid start date is required'),
  maturity_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  status: z.enum(['ACTIVE', 'MATURED', 'REDEEMED']).default('ACTIVE'),
  notes: z.string().trim().max(500).nullable().optional(),
})

const investmentTxSchema = z.object({
  investment_id: z.string().uuid('Valid investment ID is required'),
  tx_type: z.enum(['BUY', 'ADD_CAPITAL', 'DIVIDEND_INTEREST', 'VALUATION_UPDATE', 'REDEEM']),
  tx_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date is required'),
  amount: z.coerce.number().min(0, 'Amount cannot be negative'),
  notes: z.string().trim().max(500).nullable().optional(),
})

const INVESTMENT_COLUMNS =
  'id, name, investment_type, platform_or_institution, folio_or_account_no, invested_amount, current_value, expected_return_rate, start_date, maturity_date, status, notes, created_by, created_at, updated_at'

const INVESTMENT_TX_COLUMNS =
  'id, investment_id, tx_type, tx_date, amount, notes, created_by, created_at, updated_at'

function normalizeInvestment(row: Record<string, unknown>): AccountingInvestment {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    investment_type: (row.investment_type as AccountingInvestment['investment_type']) || 'FD',
    platform_or_institution: String(row.platform_or_institution || ''),
    folio_or_account_no: row.folio_or_account_no ? String(row.folio_or_account_no) : null,
    invested_amount: Number(row.invested_amount || 0),
    current_value: Number(row.current_value || 0),
    expected_return_rate: Number(row.expected_return_rate || 0),
    start_date: String(row.start_date || ''),
    maturity_date: row.maturity_date ? String(row.maturity_date) : null,
    status: (row.status as AccountingInvestment['status']) || 'ACTIVE',
    notes: row.notes ? String(row.notes) : null,
    created_by: String(row.created_by || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  }
}

function normalizeInvestmentTx(row: Record<string, unknown>): InvestmentTransaction {
  return {
    id: String(row.id),
    investment_id: String(row.investment_id),
    tx_type: (row.tx_type as InvestmentTransaction['tx_type']) || 'BUY',
    tx_date: String(row.tx_date || ''),
    amount: Number(row.amount || 0),
    notes: row.notes ? String(row.notes) : null,
    created_by: String(row.created_by || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  }
}

export async function getInvestmentsDataAction(): Promise<{
  success: boolean
  data?: InvestmentsPayload
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  try {
    const admin = await createAdminClient()
    const [invRes, txRes] = await Promise.all([
      admin.from('accounting_investments').select(INVESTMENT_COLUMNS).order('created_at', { ascending: false }),
      admin
        .from('accounting_investment_transactions')
        .select(INVESTMENT_TX_COLUMNS)
        .order('tx_date', { ascending: false })
        .order('created_at', { ascending: false }),
    ])

    if (invRes.error) return { success: false, error: invRes.error.message }
    if (txRes.error) return { success: false, error: txRes.error.message }

    const rawInvs = (invRes.data || []).map((r) => normalizeInvestment(r as Record<string, unknown>))
    const transactions = (txRes.data || []).map((r) =>
      normalizeInvestmentTx(r as Record<string, unknown>)
    )

    const investments: InvestmentWithStats[] = rawInvs.map((inv) => {
      const invTxs = transactions.filter((t) => t.investment_id === inv.id)
      const dividendEarned = invTxs
        .filter((t) => t.tx_type === 'DIVIDEND_INTEREST')
        .reduce((s, t) => s + t.amount, 0)
      const gainLoss = Math.round((inv.current_value - inv.invested_amount) * 100) / 100
      const gainLossPercent =
        inv.invested_amount > 0
          ? Math.round((gainLoss / inv.invested_amount) * 1000) / 10
          : 0

      return {
        ...inv,
        gain_loss: gainLoss,
        gain_loss_percent: gainLossPercent,
        dividend_interest_earned: Math.round(dividendEarned * 100) / 100,
        tx_count: invTxs.length,
      }
    })

    const totalInvestedCapital = investments.reduce((s, i) => s + i.invested_amount, 0)
    const currentPortfolioValue = investments.reduce((s, i) => s + i.current_value, 0)
    const totalGainLoss = Math.round((currentPortfolioValue - totalInvestedCapital) * 100) / 100
    const totalGainLossPercent =
      totalInvestedCapital > 0
        ? Math.round((totalGainLoss / totalInvestedCapital) * 1000) / 10
        : 0
    const totalDividendsInterest = investments.reduce(
      (s, i) => s + i.dividend_interest_earned,
      0
    )

    return {
      success: true,
      data: {
        investments,
        transactions,
        kpis: {
          totalInvestedCapital: Math.round(totalInvestedCapital * 100) / 100,
          currentPortfolioValue: Math.round(currentPortfolioValue * 100) / 100,
          totalGainLoss,
          totalGainLossPercent,
          totalDividendsInterest: Math.round(totalDividendsInterest * 100) / 100,
        },
      },
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load investments data',
    }
  }
}

export async function upsertInvestmentAction(
  input: z.infer<typeof investmentSchema> & { id?: string }
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  const parsed = investmentSchema.safeParse({
    ...input,
    folio_or_account_no: input.folio_or_account_no || null,
    maturity_date: input.maturity_date || null,
    notes: input.notes || null,
  })
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid investment data' }
  }

  try {
    const admin = await createAdminClient()
    if (input.id) {
      const { error } = await admin
        .from('accounting_investments')
        .update({ ...parsed.data, updated_at: new Date().toISOString() })
        .eq('id', input.id)
      if (error) return { success: false, error: error.message }
    } else {
      const { data: created, error } = await admin
        .from('accounting_investments')
        .insert({ ...parsed.data, created_by: auth.user.id })
        .select('id')
        .single()
      if (error) return { success: false, error: error.message }

      if (created && parsed.data.invested_amount > 0) {
        await admin.from('accounting_investment_transactions').insert({
          investment_id: created.id,
          tx_type: 'BUY',
          tx_date: parsed.data.start_date,
          amount: parsed.data.invested_amount,
          notes: 'Initial investment',
          created_by: auth.user.id,
        })
      }
    }

    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save investment',
    }
  }
}

export async function deleteInvestmentAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, error: 'Invalid investment ID' }
  }

  try {
    const admin = await createAdminClient()
    const { error } = await admin.from('accounting_investments').delete().eq('id', id)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete investment',
    }
  }
}

export async function recordInvestmentActivityAction(
  input: z.infer<typeof investmentTxSchema>
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) return { success: false, error: auth.response.error || 'Forbidden' }

  const parsed = investmentTxSchema.safeParse({
    ...input,
    notes: input.notes || null,
  })
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid activity data' }
  }

  try {
    const admin = await createAdminClient()
    const { data: inv, error: invErr } = await admin
      .from('accounting_investments')
      .select('id, invested_amount, current_value, status')
      .eq('id', parsed.data.investment_id)
      .single()

    if (invErr || !inv) {
      return { success: false, error: invErr?.message || 'Investment not found' }
    }

    const { error: txErr } = await admin.from('accounting_investment_transactions').insert({
      ...parsed.data,
      created_by: auth.user.id,
    })
    if (txErr) return { success: false, error: txErr.message }

    let nextInvested = Number(inv.invested_amount || 0)
    let nextValue = Number(inv.current_value || 0)
    let nextStatus = inv.status

    if (parsed.data.tx_type === 'ADD_CAPITAL' || parsed.data.tx_type === 'BUY') {
      nextInvested += parsed.data.amount
      nextValue += parsed.data.amount
    } else if (parsed.data.tx_type === 'VALUATION_UPDATE') {
      nextValue = parsed.data.amount
    } else if (parsed.data.tx_type === 'REDEEM') {
      nextValue = Math.max(0, nextValue - parsed.data.amount)
      if (nextValue <= 0.01) {
        nextStatus = 'REDEEMED'
      }
    }

    const { error: updErr } = await admin
      .from('accounting_investments')
      .update({
        invested_amount: Math.round(nextInvested * 100) / 100,
        current_value: Math.round(nextValue * 100) / 100,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', parsed.data.investment_id)

    if (updErr) return { success: false, error: updErr.message }

    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to log investment activity',
    }
  }
}
