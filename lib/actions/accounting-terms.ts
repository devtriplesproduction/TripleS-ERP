'use server'

import { revalidatePath } from 'next/cache'
import crypto from 'crypto'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/server'
import { requireAccountingAdmin } from '@/lib/permissions/accounting'
import {
  readAccountingStoreRaw,
  writeAccountingStoreRaw,
} from '@/lib/utils/accounting-store'
import type {
  AccountingTermsTemplate,
  AccountingTermsTemplateType,
} from '@/types/accounting'

const upsertSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, 'Template name is required').max(120),
  type: z.string().trim().min(1, 'Template type is required').max(60).default('PAYMENT'),
  content: z.string().trim().min(1, 'Terms & Conditions content is required').max(4000),
  is_default: z.boolean().optional().default(false),
  is_active: z.boolean().optional().default(true),
})

const DEFAULT_STARTER_TEMPLATES: Omit<AccountingTermsTemplate, 'id' | 'created_at' | 'updated_at'>[] = [
  {
    name: 'Payment Terms (15 Days)',
    type: 'PAYMENT',
    content:
      '1. Payment is due within 15 days of invoice date.\n2. Please mention the invoice number in the bank transfer reference / remarks.',
    is_default: true,
    is_active: true,
  },
  {
    name: 'Late Fee & Dispute Clause',
    type: 'GENERAL',
    content:
      'Delayed payments beyond 30 days are subject to 1.5% interest per month. Any billing discrepancy must be reported within 7 days of invoice receipt.',
    is_default: false,
    is_active: true,
  },
  {
    name: 'Milestone Payment Terms',
    type: 'MILESTONE',
    content:
      'Deliverables and project milestones will proceed upon receipt of the scheduled milestone payment. Source files are released upon full settlement.',
    is_default: false,
    is_active: true,
  },
  {
    name: 'Retainer Billing Terms',
    type: 'RETAINER',
    content:
      'Monthly retainer fee is billed in advance on the 1st of each billing cycle. Unused hours or deliverables do not roll over unless agreed in writing.',
    is_default: false,
    is_active: true,
  },
]

let termsTableMissing = false

function buildStarterTemplates(): AccountingTermsTemplate[] {
  const now = new Date().toISOString()
  return DEFAULT_STARTER_TEMPLATES.map((tpl, idx) => ({
    ...tpl,
    id: `starter-terms-${idx + 1}`,
    created_at: now,
    updated_at: now,
  }))
}

function readStoreTemplates(): {
  store: Record<string, any>
  templates: AccountingTermsTemplate[]
} {
  const store = readAccountingStoreRaw<Record<string, any>>() || {}
  const existing = Array.isArray(store.termsTemplates)
    ? (store.termsTemplates as AccountingTermsTemplate[])
    : null

  if (!existing || existing.length === 0) {
    const seeded = buildStarterTemplates()
    store.termsTemplates = seeded
    writeAccountingStoreRaw(store)
    return { store, templates: seeded }
  }

  return { store, templates: existing }
}

function revalidateTermsPaths() {
  termsTemplatesCache = null
  try {
    revalidatePath('/accounting/settings')
    revalidatePath('/accounting/invoices')
  } catch {
    // ignore outside Next request context (e.g. vitest)
  }
}

const TERMS_CACHE_TTL_MS = 60 * 1000
let termsTemplatesCache: { data: AccountingTermsTemplate[]; timestamp: number } | null = null

export async function getTermsTemplatesAction(options?: {
  activeOnly?: boolean
}): Promise<{
  success: boolean
  data?: AccountingTermsTemplate[]
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  if (termsTemplatesCache && Date.now() - termsTemplatesCache.timestamp < TERMS_CACHE_TTL_MS) {
    const cached = options?.activeOnly
      ? termsTemplatesCache.data.filter((t) => t.is_active !== false)
      : termsTemplatesCache.data
    return { success: true, data: cached }
  }

  if (!termsTableMissing) {
    try {
      const admin = await createAdminClient()
      const { data, error } = await admin
        .from('accounting_terms_templates')
        .select('id, name, type, content, is_default, is_active, created_at, updated_at')
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true })

      if (!error && data) {
        const all = data as AccountingTermsTemplate[]
        termsTemplatesCache = { data: all, timestamp: Date.now() }
        const filtered = options?.activeOnly ? all.filter((t) => t.is_active !== false) : all
        return { success: true, data: filtered }
      }
      if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
        termsTableMissing = true
      }
    } catch {
      // Fallback to local accounting store
    }
  }

  try {
    const { templates } = readStoreTemplates()
    const filtered = options?.activeOnly
      ? templates.filter((t) => t.is_active !== false)
      : templates
    const sorted = [...filtered].sort(
      (a, b) => Number(b.is_default) - Number(a.is_default)
    )
    return { success: true, data: sorted }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load terms templates' }
  }
}

export async function upsertTermsTemplateAction(input: {
  id?: string
  name: string
  type: AccountingTermsTemplateType
  content: string
  is_default?: boolean
  is_active?: boolean
}): Promise<{
  success: boolean
  data?: AccountingTermsTemplate
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  const parsed = upsertSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid template data',
    }
  }

  const { id, name, type, content, is_default, is_active } = parsed.data
  const now = new Date().toISOString()

  if (!termsTableMissing) {
    try {
      const admin = await createAdminClient()

      if (id) {
        const { data, error } = await admin
          .from('accounting_terms_templates')
          .update({
            name,
            type,
            content,
            is_default,
            is_active,
            updated_at: now,
          })
          .eq('id', id)
          .select()
          .single()

        if (!error && data) {
          revalidateTermsPaths()
          return { success: true, data: data as AccountingTermsTemplate }
        }
        if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
          termsTableMissing = true
        }
      } else {
        const { data, error } = await admin
          .from('accounting_terms_templates')
          .insert([
            {
              name,
              type,
              content,
              is_default,
              is_active,
              created_at: now,
              updated_at: now,
            },
          ])
          .select()
          .single()

        if (!error && data) {
          revalidateTermsPaths()
          return { success: true, data: data as AccountingTermsTemplate }
        }
        if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
          termsTableMissing = true
        }
      }
    } catch {
      // Fallback to local accounting store
    }
  }

  try {
    const { store, templates } = readStoreTemplates()
    let saved: AccountingTermsTemplate

    if (id) {
      const idx = templates.findIndex((t) => t.id === id)
      if (idx === -1) {
        return { success: false, error: 'Template not found' }
      }
      saved = {
        ...templates[idx],
        name,
        type,
        content,
        is_default,
        is_active,
        updated_at: now,
      }
      templates[idx] = saved
    } else {
      saved = {
        id: crypto.randomUUID(),
        name,
        type,
        content,
        is_default,
        is_active,
        created_at: now,
        updated_at: now,
      }
      templates.push(saved)
    }

    store.termsTemplates = templates
    writeAccountingStoreRaw(store)
    revalidateTermsPaths()
    return { success: true, data: saved }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save terms template' }
  }
}

export async function deleteTermsTemplateAction(id: string): Promise<{
  success: boolean
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  if (!id) {
    return { success: false, error: 'Template ID is required' }
  }

  if (!termsTableMissing) {
    try {
      const admin = await createAdminClient()
      const { error } = await admin
        .from('accounting_terms_templates')
        .delete()
        .eq('id', id)

      if (!error) {
        revalidateTermsPaths()
        return { success: true }
      }
      if (error.code === 'PGRST205' || error.code === '42P01') {
        termsTableMissing = true
      }
    } catch {
      // Fallback to local accounting store
    }
  }

  try {
    const { store, templates } = readStoreTemplates()
    store.termsTemplates = templates.filter((t) => t.id !== id)
    writeAccountingStoreRaw(store)
    revalidateTermsPaths()
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete terms template' }
  }
}
