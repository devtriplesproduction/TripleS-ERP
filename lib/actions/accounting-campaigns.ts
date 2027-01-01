'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/server'
import { requireAccountingAdmin } from '@/lib/permissions/accounting'
import { getClients } from '@/lib/actions/clients'
import {
  CAMPAIGN_CATEGORY_LABELS,
  type AccountingCampaign,
  type AccountingCampaignExpense,
  type CampaignCategoryBreakdown,
  type CampaignDetailPayload,
  type CampaignExpenseCategory,
  type CampaignsListPayload,
  type CampaignWithStats,
} from '@/types/accounting-campaigns'

const CAMPAIGN_CATEGORIES: CampaignExpenseCategory[] = [
  'TRAVEL',
  'ACCOMMODATION',
  'FOOD',
  'OTHER',
]

const campaignSchema = z
  .object({
    name: z.string().trim().min(1, 'Campaign name is required').max(150),
    client_id: z.string().uuid().nullable().optional(),
    client_name: z.string().trim().max(150).nullable().optional(),
    total_budget: z.coerce.number().min(0, 'Total budget cannot be negative'),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid start date is required'),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid end date is required'),
    status: z.enum(['ACTIVE', 'PAUSED', 'COMPLETED']).default('ACTIVE'),
    travel_budget: z.coerce.number().min(0).default(0),
    accommodation_budget: z.coerce.number().min(0).default(0),
    food_budget: z.coerce.number().min(0).default(0),
    other_budget: z.coerce.number().min(0).default(0),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: 'End date must be on or after start date',
    path: ['end_date'],
  })

const campaignExpenseSchema = z.object({
  campaign_id: z.string().uuid('Valid campaign ID is required'),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid expense date is required'),
  category: z.enum(['TRAVEL', 'ACCOMMODATION', 'FOOD', 'OTHER']),
  description: z.string().trim().min(1, 'Description is required').max(300),
  amount: z.coerce.number().gt(0, 'Amount must be greater than 0'),
  payment_method: z.enum(['ONLINE', 'CASH', 'UPI', 'CARD', 'BANK_TRANSFER']).default('ONLINE'),
})

const CAMPAIGN_COLUMNS =
  'id, name, client_id, client_name, total_budget, start_date, end_date, status, travel_budget, accommodation_budget, food_budget, other_budget, created_by, created_at, updated_at'

const CAMPAIGN_EXPENSE_COLUMNS =
  'id, campaign_id, expense_date, category, description, amount, payment_method, created_by, created_at, updated_at'

function normalizeCampaignRow(row: Record<string, unknown>): AccountingCampaign {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    client_id: row.client_id ? String(row.client_id) : null,
    client_name: row.client_name ? String(row.client_name) : null,
    total_budget: Number(row.total_budget || 0),
    start_date: String(row.start_date || ''),
    end_date: String(row.end_date || ''),
    status: (row.status as AccountingCampaign['status']) || 'ACTIVE',
    travel_budget: Number(row.travel_budget || 0),
    accommodation_budget: Number(row.accommodation_budget || 0),
    food_budget: Number(row.food_budget || 0),
    other_budget: Number(row.other_budget || 0),
    created_by: String(row.created_by || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  }
}

function normalizeExpenseRow(row: Record<string, unknown>): AccountingCampaignExpense {
  return {
    id: String(row.id),
    campaign_id: String(row.campaign_id),
    expense_date: String(row.expense_date || ''),
    category: (row.category as CampaignExpenseCategory) || 'OTHER',
    description: String(row.description || ''),
    amount: Number(row.amount || 0),
    payment_method: (row.payment_method as AccountingCampaignExpense['payment_method']) || 'ONLINE',
    created_by: String(row.created_by || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  }
}

function computeCampaignWithStats(
  campaign: AccountingCampaign,
  expenses: AccountingCampaignExpense[]
): CampaignWithStats {
  const spentByCategory: Record<CampaignExpenseCategory, number> = {
    TRAVEL: 0,
    ACCOMMODATION: 0,
    FOOD: 0,
    OTHER: 0,
  }

  let totalSpent = 0
  for (const exp of expenses) {
    const amt = Number(exp.amount || 0)
    totalSpent += amt
    if (exp.category in spentByCategory) {
      spentByCategory[exp.category] += amt
    } else {
      spentByCategory.OTHER += amt
    }
  }

  const allocatedByCategory: Record<CampaignExpenseCategory, number> = {
    TRAVEL: Number(campaign.travel_budget || 0),
    ACCOMMODATION: Number(campaign.accommodation_budget || 0),
    FOOD: Number(campaign.food_budget || 0),
    OTHER: Number(campaign.other_budget || 0),
  }

  const breakdown = {} as Record<CampaignExpenseCategory, CampaignCategoryBreakdown>
  for (const cat of CAMPAIGN_CATEGORIES) {
    const allocated = allocatedByCategory[cat]
    const catSpent = Math.round(spentByCategory[cat] * 100) / 100
    const remaining = Math.round((allocated - catSpent) * 100) / 100
    const percentOfTotalSpent = totalSpent > 0 ? Math.round((catSpent / totalSpent) * 1000) / 10 : 0
    const utilizationPercent =
      allocated > 0 ? Math.round((catSpent / allocated) * 1000) / 10 : 0

    breakdown[cat] = {
      category: cat,
      label: CAMPAIGN_CATEGORY_LABELS[cat],
      allocated,
      spent: catSpent,
      remaining,
      percentOfTotalSpent,
      utilizationPercent,
    }
  }

  const totalBudget = Number(campaign.total_budget || 0)
  const roundedSpent = Math.round(totalSpent * 100) / 100
  const remaining = Math.round((totalBudget - roundedSpent) * 100) / 100
  const spentPercent = totalBudget > 0 ? Math.round((roundedSpent / totalBudget) * 1000) / 10 : 0

  return {
    ...campaign,
    spent: roundedSpent,
    remaining,
    spentPercent,
    expenseCount: expenses.length,
    breakdown,
  }
}

export async function getCampaignsListAction(): Promise<{
  success: boolean
  data?: CampaignsListPayload
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  try {
    const admin = await createAdminClient()
    const [campaignsRes, expensesRes, clientsRes] = await Promise.all([
      admin
        .from('accounting_campaigns')
        .select(CAMPAIGN_COLUMNS)
        .order('created_at', { ascending: false }),
      admin
        .from('accounting_campaign_expenses')
        .select(CAMPAIGN_EXPENSE_COLUMNS),
      getClients().catch(() => ({ success: false, data: [] })),
    ])

    if (campaignsRes.error) {
      return { success: false, error: campaignsRes.error.message }
    }
    if (expensesRes.error) {
      return { success: false, error: expensesRes.error.message }
    }

    const expensesByCampaign = new Map<string, AccountingCampaignExpense[]>()
    for (const rawExp of expensesRes.data || []) {
      const exp = normalizeExpenseRow(rawExp as Record<string, unknown>)
      const list = expensesByCampaign.get(exp.campaign_id) || []
      list.push(exp)
      expensesByCampaign.set(exp.campaign_id, list)
    }

    const campaigns = (campaignsRes.data || []).map((raw) => {
      const c = normalizeCampaignRow(raw as Record<string, unknown>)
      return computeCampaignWithStats(c, expensesByCampaign.get(c.id) || [])
    })

    const clients = (clientsRes.data || []).map((c) => ({
      id: c.id,
      name: c.name,
    }))

    return { success: true, data: { campaigns, clients } }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch campaigns'
    return { success: false, error: msg }
  }
}

export async function getCampaignDetailAction(campaignId: string): Promise<{
  success: boolean
  data?: CampaignDetailPayload
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  if (!z.string().uuid().safeParse(campaignId).success) {
    return { success: false, error: 'Invalid campaign ID' }
  }

  try {
    const admin = await createAdminClient()
    const [campaignRes, expensesRes, clientsRes] = await Promise.all([
      admin.from('accounting_campaigns').select(CAMPAIGN_COLUMNS).eq('id', campaignId).maybeSingle(),
      admin
        .from('accounting_campaign_expenses')
        .select(CAMPAIGN_EXPENSE_COLUMNS)
        .eq('campaign_id', campaignId)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false }),
      getClients().catch(() => ({ success: false, data: [] })),
    ])

    if (campaignRes.error) {
      return { success: false, error: campaignRes.error.message }
    }
    if (!campaignRes.data) {
      return { success: false, error: 'Campaign not found' }
    }
    if (expensesRes.error) {
      return { success: false, error: expensesRes.error.message }
    }

    const rawCampaign = normalizeCampaignRow(campaignRes.data as Record<string, unknown>)
    const expenses = (expensesRes.data || []).map((raw) =>
      normalizeExpenseRow(raw as Record<string, unknown>)
    )
    const campaign = computeCampaignWithStats(rawCampaign, expenses)
    const clients = (clientsRes.data || []).map((c) => ({
      id: c.id,
      name: c.name,
    }))

    return { success: true, data: { campaign, expenses, clients } }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch campaign details'
    return { success: false, error: msg }
  }
}

export async function createCampaignAction(input: {
  name: string
  client_id?: string | null
  client_name?: string | null
  total_budget: number
  start_date: string
  end_date: string
  status?: 'ACTIVE' | 'PAUSED' | 'COMPLETED'
  travel_budget?: number
  accommodation_budget?: number
  food_budget?: number
  other_budget?: number
}): Promise<{ success: boolean; data?: AccountingCampaign; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  const parsed = campaignSchema.safeParse({
    ...input,
    client_id: input.client_id || null,
    client_name: input.client_name || null,
  })
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid campaign data' }
  }

  try {
    const admin = await createAdminClient()
    const payload = {
      ...parsed.data,
      created_by: auth.user.id,
    }
    const { data, error } = await admin
      .from('accounting_campaigns')
      .insert(payload)
      .select(CAMPAIGN_COLUMNS)
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/accounting/campaigns')
    return { success: true, data: normalizeCampaignRow(data as Record<string, unknown>) }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create campaign'
    return { success: false, error: msg }
  }
}

export async function updateCampaignAction(
  id: string,
  input: {
    name: string
    client_id?: string | null
    client_name?: string | null
    total_budget: number
    start_date: string
    end_date: string
    status: 'ACTIVE' | 'PAUSED' | 'COMPLETED'
    travel_budget?: number
    accommodation_budget?: number
    food_budget?: number
    other_budget?: number
  }
): Promise<{ success: boolean; data?: AccountingCampaign; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, error: 'Invalid campaign ID' }
  }

  const parsed = campaignSchema.safeParse({
    ...input,
    client_id: input.client_id || null,
    client_name: input.client_name || null,
  })
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid campaign data' }
  }

  try {
    const admin = await createAdminClient()
    const { data, error } = await admin
      .from('accounting_campaigns')
      .update({
        ...parsed.data,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select(CAMPAIGN_COLUMNS)
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/accounting/campaigns')
    revalidatePath(`/accounting/campaigns/${id}`)
    return { success: true, data: normalizeCampaignRow(data as Record<string, unknown>) }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update campaign'
    return { success: false, error: msg }
  }
}

export async function deleteCampaignAction(id: string): Promise<{
  success: boolean
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, error: 'Invalid campaign ID' }
  }

  try {
    const admin = await createAdminClient()
    const { error } = await admin.from('accounting_campaigns').delete().eq('id', id)
    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/accounting/campaigns')
    revalidatePath('/accounting/expenses')
    revalidatePath('/accounting/dashboard')
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete campaign'
    return { success: false, error: msg }
  }
}

export async function createCampaignExpenseAction(input: {
  campaign_id: string
  expense_date: string
  category: CampaignExpenseCategory
  description: string
  amount: number
  payment_method: AccountingCampaignExpense['payment_method']
}): Promise<{ success: boolean; data?: AccountingCampaignExpense; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  const parsed = campaignExpenseSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid expense data' }
  }

  try {
    const admin = await createAdminClient()
    const { data, error } = await admin
      .from('accounting_campaign_expenses')
      .insert({
        ...parsed.data,
        created_by: auth.user.id,
      })
      .select(CAMPAIGN_EXPENSE_COLUMNS)
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/accounting/campaigns')
    revalidatePath(`/accounting/campaigns/${parsed.data.campaign_id}`)
    revalidatePath('/accounting/expenses')
    revalidatePath('/accounting/dashboard')
    return { success: true, data: normalizeExpenseRow(data as Record<string, unknown>) }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to record campaign expense'
    return { success: false, error: msg }
  }
}

export async function updateCampaignExpenseAction(
  id: string,
  input: {
    campaign_id: string
    expense_date: string
    category: CampaignExpenseCategory
    description: string
    amount: number
    payment_method: AccountingCampaignExpense['payment_method']
  }
): Promise<{ success: boolean; data?: AccountingCampaignExpense; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, error: 'Invalid expense ID' }
  }

  const parsed = campaignExpenseSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid expense data' }
  }

  try {
    const admin = await createAdminClient()
    const { data, error } = await admin
      .from('accounting_campaign_expenses')
      .update({
        expense_date: parsed.data.expense_date,
        category: parsed.data.category,
        description: parsed.data.description,
        amount: parsed.data.amount,
        payment_method: parsed.data.payment_method,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select(CAMPAIGN_EXPENSE_COLUMNS)
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/accounting/campaigns')
    revalidatePath(`/accounting/campaigns/${parsed.data.campaign_id}`)
    revalidatePath('/accounting/expenses')
    revalidatePath('/accounting/dashboard')
    return { success: true, data: normalizeExpenseRow(data as Record<string, unknown>) }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update campaign expense'
    return { success: false, error: msg }
  }
}

export async function deleteCampaignExpenseAction(
  id: string,
  campaignId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, error: 'Invalid expense ID' }
  }

  try {
    const admin = await createAdminClient()
    const { error } = await admin.from('accounting_campaign_expenses').delete().eq('id', id)
    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/accounting/campaigns')
    if (campaignId) {
      revalidatePath(`/accounting/campaigns/${campaignId}`)
    }
    revalidatePath('/accounting/expenses')
    revalidatePath('/accounting/dashboard')
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete campaign expense'
    return { success: false, error: msg }
  }
}
