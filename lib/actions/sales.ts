'use server'

import { revalidatePath } from 'next/cache'
import { getCurrentUser, type AuthUser } from '@/lib/auth'
import { canAccessSales } from '@/config/rbac'
import { createAdminClient } from '@/lib/supabase/server'
import { createClientAction } from '@/lib/actions/clients'
import { canManageClients } from '@/lib/permissions/project-management'
import { validateClientPhoneNumber } from '@/lib/validations/client'
import {
  createGoogleCalendarEvent,
  getGoogleGmailStatus,
} from '@/lib/services/google-calendar.service'
import {
  fetchLeadGmailMessages,
  sendLeadGmailMessage,
  type FetchLeadGmailResult,
} from '@/lib/services/sales-gmail.service'
import {
  getSalesSmtpConfig,
  sendSalesSmtpEmail,
} from '@/lib/services/sales-email.service'
import {
  addQuoteSchema,
  computeSalesReport,
  createSalesLeadSchema,
  getPhoneMatchKey,
  getTodayISTDateString,
  isOpenSalesStatus,
  logActivitySchema,
  normalizeEmail,
  normalizePhoneDigits,
  updateSalesLeadStatusSchema,
} from '@/lib/validations/sales'
import type {
  SalesAutoClientInfo,
  SalesCurrency,
  SalesDuplicateMatch,
  SalesLead,
  SalesLeadActivity,
  SalesLeadQuote,
  SalesLostReason,
  SalesOwnerOption,
  SalesReportData,
  SalesRequirement,
  SalesSource,
  SalesStatus,
} from '@/types/sales'

const SALES_LEAD_COLUMNS =
  'id, lead_code, name, business_name, contact_no, contact_no_normalized, email, whatsapp_no, whatsapp_same_as_contact, location, requirements, extra_details, linkedin_url, source, status, owner_id, owner_name, next_follow_up_date, last_contact_date, last_activity_at, latest_quote_amount, latest_quote_currency, final_deal_value, final_deal_currency, won_contract_sent, won_payment_details_sent, won_first_invoice_sent, converted_client_id, lost_reason, lost_reason_note, created_by, created_at, updated_at'

const SALES_QUOTE_COLUMNS =
  'id, lead_id, version_number, amount, currency, quote_link, file_path, file_name, notes, created_by, created_by_name, created_at'

const SALES_ACTIVITY_COLUMNS =
  'id, lead_id, activity_type, title, description, metadata, actor_id, actor_name, created_at'

async function requireSalesAdmin(): Promise<{ user: AuthUser | null; error?: string }> {
  const user = await getCurrentUser()
  if (!user) {
    return { user: null, error: 'Authentication required' }
  }
  if (!canAccessSales(user)) {
    return { user: null, error: 'Unauthorized: Sales CRM is restricted to Admin users.' }
  }
  return { user }
}

function getActorDisplayName(user: AuthUser): string {
  return user.employee_name || user.email || 'Admin'
}

function formatSupabaseError(err: { code?: string; message?: string } | null, fallback: string): string {
  if (!err) return fallback
  if (err.code === 'PGRST205' || err.message?.includes('does not exist')) {
    return 'Sales CRM tables are not yet migrated in Supabase. Run the SQL migration first.'
  }
  return err.message || fallback
}

async function appendSalesActivity(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  params: {
    leadId: string
    activityType: SalesLeadActivity['activity_type']
    title: string
    description?: string | null
    metadata?: Record<string, unknown>
    actorId?: string | null
    actorName?: string | null
  }
) {
  await admin.from('sales_lead_activities').insert({
    lead_id: params.leadId,
    activity_type: params.activityType,
    title: params.title,
    description: params.description || null,
    metadata: params.metadata || {},
    actor_id: params.actorId || null,
    actor_name: params.actorName || null,
  })
}

export async function findDuplicateSalesLeads(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  params: {
    contactNo?: string | null
    email?: string | null
    excludeLeadId?: string | null
  }
): Promise<SalesDuplicateMatch[]> {
  const emailNorm = normalizeEmail(params.email)
  const phoneKey = getPhoneMatchKey(params.contactNo)

  if (!emailNorm && !phoneKey) return []

  const orClauses: string[] = []
  if (emailNorm) {
    orClauses.push(`email.ilike.${emailNorm}`)
  }
  if (phoneKey) {
    orClauses.push(`contact_no_normalized.ilike.%${phoneKey}`)
  }

  let query = admin
    .from('sales_leads')
    .select('id, lead_code, name, business_name, status, owner_name, contact_no, contact_no_normalized, email')
    .or(orClauses.join(','))
    .limit(10)

  if (params.excludeLeadId) {
    query = query.neq('id', params.excludeLeadId)
  }

  const { data, error } = await query
  if (error || !data) return []

  const matches: SalesDuplicateMatch[] = []
  for (const row of data) {
    const emailMatched = Boolean(emailNorm && row.email && row.email.toLowerCase() === emailNorm)
    const rowPhoneKey = getPhoneMatchKey(row.contact_no_normalized || row.contact_no)
    const phoneMatched = Boolean(phoneKey && rowPhoneKey && rowPhoneKey === phoneKey)

    if (!emailMatched && !phoneMatched) continue

    matches.push({
      id: row.id,
      lead_code: row.lead_code,
      name: row.name,
      business_name: row.business_name,
      status: row.status as SalesStatus,
      owner_name: row.owner_name,
      contact_no: row.contact_no,
      email: row.email,
      matched_on: emailMatched && phoneMatched ? 'both' : emailMatched ? 'email' : 'phone',
    })
  }

  return matches
}

export async function getSalesOwnersAction(): Promise<{
  success: boolean
  data: SalesOwnerOption[]
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, data: [], error: authError }

  try {
    const admin = await createAdminClient()
    const { data, error } = await admin
      .from('profiles')
      .select('id, first_name, last_name, role')
      .in('role', ['Admin', 'Super Admin', 'SuperAdmin'])
      .order('first_name', { ascending: true })

    if (error) {
      return { success: false, data: [], error: error.message }
    }

    const owners: SalesOwnerOption[] = (data || [])
      .map((row) => {
        const fullName = `${row.first_name || ''} ${row.last_name || ''}`.trim()
        return {
          id: row.id,
          name: fullName || row.role || 'Admin',
          email: '',
          role: row.role || 'Admin',
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))

    return { success: true, data: owners }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load owners'
    return { success: false, data: [], error: msg }
  }
}

export async function getSalesLeadsAction(): Promise<{
  success: boolean
  data: SalesLead[]
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, data: [], error: authError }

  try {
    const admin = await createAdminClient()
    const { data, error } = await admin
      .from('sales_leads')
      .select(SALES_LEAD_COLUMNS)
      .order('last_activity_at', { ascending: false })

    if (error) {
      return { success: false, data: [], error: formatSupabaseError(error, 'Failed to fetch leads') }
    }

    const rows = (data || []) as SalesLead[]
    const clientIds = Array.from(
      new Set(rows.map((r) => r.converted_client_id).filter(Boolean) as string[])
    )
    if (clientIds.length > 0) {
      try {
        const { data: clientRows } = await admin
          .from('clients')
          .select('id, client_id_display')
          .in('id', clientIds)
        if (clientRows) {
          const clientMap = new Map(
            clientRows.map((c: { id: string; client_id_display: string }) => [
              c.id,
              c.client_id_display,
            ])
          )
          for (const row of rows) {
            if (row.converted_client_id) {
              row.converted_client_display = clientMap.get(row.converted_client_id) || null
            }
          }
        }
      } catch {
        // Non-fatal if client display lookup fails
      }
    }

    return { success: true, data: rows }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch leads'
    return { success: false, data: [], error: msg }
  }
}

export async function getSalesLeadDetailAction(leadId: string): Promise<{
  success: boolean
  data?: {
    lead: SalesLead
    quotes: SalesLeadQuote[]
    activities: SalesLeadActivity[]
    googleStatus: {
      configured: boolean
      connected: boolean
      hasGmail: boolean
      googleEmail: string | null
    }
    smtpFromEmail: string | null
  }
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  try {
    const admin = await createAdminClient()
    const [leadRes, quotesRes, activitiesRes, googleStatus] = await Promise.all([
      admin.from('sales_leads').select(SALES_LEAD_COLUMNS).eq('id', leadId).single(),
      admin
        .from('sales_lead_quotes')
        .select(SALES_QUOTE_COLUMNS)
        .eq('lead_id', leadId)
        .order('version_number', { ascending: false }),
      admin
        .from('sales_lead_activities')
        .select(SALES_ACTIVITY_COLUMNS)
        .eq('lead_id', leadId)
        .order('created_at', { ascending: false }),
      getGoogleGmailStatus(user.id),
    ])

    if (leadRes.error || !leadRes.data) {
      return {
        success: false,
        error: formatSupabaseError(leadRes.error, 'Lead not found'),
      }
    }

    const lead = leadRes.data as SalesLead
    if (lead.converted_client_id) {
      try {
        const { data: clientRow } = await admin
          .from('clients')
          .select('client_id_display')
          .eq('id', lead.converted_client_id)
          .maybeSingle()
        if (clientRow?.client_id_display) {
          lead.converted_client_display = clientRow.client_id_display
        }
      } catch {
        // Non-fatal
      }
    }

    return {
      success: true,
      data: {
        lead,
        quotes: (quotesRes.data || []) as SalesLeadQuote[],
        activities: (activitiesRes.data || []) as SalesLeadActivity[],
        googleStatus,
        smtpFromEmail: getSalesSmtpConfig()?.user || null,
      },
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load lead details'
    return { success: false, error: msg }
  }
}

export async function checkSalesLeadDuplicatesAction(params: {
  contactNo?: string | null
  email?: string | null
  excludeLeadId?: string | null
}): Promise<{
  success: boolean
  duplicates: SalesDuplicateMatch[]
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, duplicates: [], error: authError }

  try {
    const admin = await createAdminClient()
    const duplicates = await findDuplicateSalesLeads(admin, params)
    return { success: true, duplicates }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to check duplicates'
    return { success: false, duplicates: [], error: msg }
  }
}

function revalidateWonClientPaths(leadId: string) {
  revalidatePath('/clients')
  revalidatePath('/projects')
  revalidatePath('/sales')
  revalidatePath('/sales/pipeline')
  revalidatePath('/sales/reports')
  revalidatePath(`/sales/${leadId}`)
  revalidatePath('/accounting/income')
  revalidatePath('/accounting/invoices')
  revalidatePath('/accounting/quotations')
  revalidatePath('/accounting/receivables')
}

async function ensureClientCreatedForWonLead(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  lead: SalesLead,
  actor: AuthUser
): Promise<{ client?: SalesAutoClientInfo; warning?: string }> {
  try {
    const clientsTable = admin.from('clients')
    if (!clientsTable || typeof clientsTable.select !== 'function') {
      return {}
    }

    // 1. Idempotency Guard: verify existing converted_client_id still exists
    if (lead.converted_client_id) {
      const { data: existingLinked } = await clientsTable
        .select('id, client_id_display, name')
        .eq('id', lead.converted_client_id)
        .maybeSingle()

      if (existingLinked) {
        return {
          client: {
            id: existingLinked.id,
            client_id_display: existingLinked.client_id_display,
            name: existingLinked.name,
            linkedExisting: true,
          },
        }
      }
    }

    const clientName = (lead.business_name?.trim() || lead.name || '').trim()
    const normalizedLeadEmail = normalizeEmail(lead.email)
    const phoneKey = getPhoneMatchKey(lead.contact_no)

    // 2. Duplicate Check in public.clients (email -> exact name -> phone)
    let matchedClient: { id: string; client_id_display: string; name: string } | null = null

    if (normalizedLeadEmail) {
      const { data: byEmail } = await clientsTable
        .select('id, client_id_display, name')
        .ilike('email', normalizedLeadEmail)
        .limit(1)
      if (byEmail && byEmail.length > 0) {
        matchedClient = byEmail[0]
      }
    }

    if (!matchedClient && clientName) {
      const { data: byName } = await clientsTable
        .select('id, client_id_display, name')
        .ilike('name', clientName)
        .limit(1)
      if (byName && byName.length > 0) {
        matchedClient = byName[0]
      }
    }

    if (!matchedClient && phoneKey) {
      const { data: phoneCandidates } = await clientsTable
        .select('id, client_id_display, name, contact_number')
        .not('contact_number', 'is', null)
        .limit(300)
      const hit = (phoneCandidates || []).find(
        (c: { contact_number?: string | null }) =>
          getPhoneMatchKey(c.contact_number) === phoneKey
      )
      if (hit) {
        matchedClient = {
          id: hit.id,
          client_id_display: hit.client_id_display,
          name: hit.name,
        }
      }
    }

    const actorName = getActorDisplayName(actor)
    const nowIso = new Date().toISOString()

    if (matchedClient) {
      await admin
        .from('sales_leads')
        .update({
          converted_client_id: matchedClient.id,
          last_activity_at: nowIso,
        })
        .eq('id', lead.id)

      await appendSalesActivity(admin, {
        leadId: lead.id,
        activityType: 'NOTE',
        title: `Linked to existing ERP Client (${matchedClient.client_id_display})`,
        description: `Matched existing client "${matchedClient.name}" in /clients.`,
        metadata: {
          client_id: matchedClient.id,
          client_id_display: matchedClient.client_id_display,
          auto_linked: true,
        },
        actorId: actor.id,
        actorName,
      })

      revalidateWonClientPaths(lead.id)
      return {
        client: {
          id: matchedClient.id,
          client_id_display: matchedClient.client_id_display,
          name: matchedClient.name,
          linkedExisting: true,
        },
      }
    }

    // 3. Create new client cleanly with sanitized optional fields
    const safeLocation = lead.location?.trim() || 'Not specified'
    const rawContact = lead.contact_no?.trim() || null
    const contactVal = rawContact
      ? validateClientPhoneNumber(rawContact, 'Contact number')
      : null
    const safeContact = contactVal?.valid ? contactVal.normalized || rawContact : null

    const rawWhatsapp = (lead.whatsapp_no || lead.contact_no)?.trim() || null
    const whatsappVal = rawWhatsapp
      ? validateClientPhoneNumber(rawWhatsapp, 'WhatsApp number')
      : null
    const safeWhatsapp = whatsappVal?.valid ? whatsappVal.normalized || rawWhatsapp : null

    const rawEmail = lead.email?.trim() || null
    const safeEmail =
      rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : null

    let createdClient: { id: string; client_id_display: string; name: string } | null = null
    let createError: string | undefined

    if (canManageClients(actor)) {
      const clientRes = await createClientAction({
        name: clientName || 'Unnamed Client',
        location: safeLocation,
        contact_number: safeContact,
        whatsapp_number: safeWhatsapp,
        email: safeEmail,
        status: 'Active',
      })
      if (clientRes.success && clientRes.data) {
        createdClient = {
          id: clientRes.data.id,
          client_id_display: clientRes.data.client_id_display,
          name: clientRes.data.name,
        }
      } else {
        createError = clientRes.error
      }
    } else {
      const { data: recentClients } = await clientsTable
        .select('client_id_display')
        .order('created_at', { ascending: false })
        .limit(100)
      let maxNum = 0
      for (const row of recentClients || []) {
        const match = row.client_id_display?.match(/^CLI-(\d+)$/i)
        if (match) {
          const num = parseInt(match[1], 10)
          if (num > maxNum) maxNum = num
        }
      }
      const clientIdDisplay = `CLI-${String(maxNum + 1).padStart(3, '0')}`
      const { data: inserted, error: insertErr } = await clientsTable
        .insert({
          client_id_display: clientIdDisplay,
          name: clientName || 'Unnamed Client',
          location: safeLocation,
          contact_number: safeContact,
          whatsapp_number: safeWhatsapp,
          email: safeEmail,
          status: 'Active',
          created_by: actor.id,
        })
        .select('id, client_id_display, name')
        .single()

      if (!insertErr && inserted) {
        createdClient = inserted
      } else {
        createError = insertErr?.message
      }
    }

    if (!createdClient) {
      return {
        warning: createError || 'Lead marked Won, but auto-creating ERP client failed.',
      }
    }

    await admin
      .from('sales_leads')
      .update({
        converted_client_id: createdClient.id,
        last_activity_at: nowIso,
      })
      .eq('id', lead.id)

    await appendSalesActivity(admin, {
      leadId: lead.id,
      activityType: 'NOTE',
      title: `Client auto-created on Deal Won (${createdClient.client_id_display})`,
      description: `Client "${createdClient.name}" created in /clients.`,
      metadata: {
        client_id: createdClient.id,
        client_id_display: createdClient.client_id_display,
        auto_created: true,
      },
      actorId: actor.id,
      actorName,
    })

    revalidateWonClientPaths(lead.id)
    return {
      client: {
        id: createdClient.id,
        client_id_display: createdClient.client_id_display,
        name: createdClient.name,
        linkedExisting: false,
      },
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Auto-client creation failed'
    return { warning: msg }
  }
}

export async function createSalesLeadAction(
  rawInput: Record<string, unknown>
): Promise<{
  success: boolean
  data?: SalesLead
  duplicates?: SalesDuplicateMatch[]
  clientCreated?: SalesAutoClientInfo
  warning?: string
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  const parsed = createSalesLeadSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid lead data',
    }
  }

  const input = parsed.data

  try {
    const admin = await createAdminClient()
    const duplicates = await findDuplicateSalesLeads(admin, {
      contactNo: input.contact_no,
      email: input.email,
    })

    if (duplicates.length > 0 && !input.confirm_duplicate) {
      return {
        success: false,
        duplicates,
        error: `Possible duplicate lead found (${duplicates[0].lead_code}: ${duplicates[0].name}). Confirm save anyway or open the existing lead.`,
      }
    }

    const contactNoNormalized = normalizePhoneDigits(input.contact_no)
    const resolvedWhatsapp = input.whatsapp_same_as_contact
      ? input.contact_no
      : input.whatsapp_no
    const actorName = getActorDisplayName(user)
    const nowIso = new Date().toISOString()

    const { data: created, error } = await admin
      .from('sales_leads')
      .insert({
        name: input.name,
        business_name: input.business_name,
        contact_no: input.contact_no,
        contact_no_normalized: contactNoNormalized,
        email: input.email,
        whatsapp_same_as_contact: input.whatsapp_same_as_contact,
        whatsapp_no: resolvedWhatsapp,
        location: input.location,
        requirements: input.requirements,
        extra_details: input.extra_details,
        linkedin_url: input.linkedin_url,
        source: input.source,
        status: input.status,
        owner_id: input.owner_id || user.id,
        owner_name: input.owner_name || actorName,
        next_follow_up_date: input.next_follow_up_date,
        latest_quote_amount: input.latest_quote_amount ?? null,
        latest_quote_currency: input.latest_quote_currency ?? null,
        final_deal_value: input.status === 'Won' ? input.final_deal_value ?? null : null,
        final_deal_currency: input.status === 'Won' ? input.final_deal_currency ?? null : null,
        lost_reason: input.status === 'Lost' ? input.lost_reason ?? null : null,
        lost_reason_note: input.status === 'Lost' ? input.lost_reason_note ?? null : null,
        last_activity_at: nowIso,
        created_by: user.id,
      })
      .select(SALES_LEAD_COLUMNS)
      .single()

    if (error || !created) {
      return { success: false, error: formatSupabaseError(error, 'Failed to create lead') }
    }

    await appendSalesActivity(admin, {
      leadId: created.id,
      activityType: 'LEAD_CREATED',
      title: `Lead created (${created.lead_code})`,
      description: `Source: ${created.source} • Status: ${created.status}`,
      metadata: {
        source: created.source,
        status: created.status,
      },
      actorId: user.id,
      actorName,
    })

    if (duplicates.length > 0 && input.confirm_duplicate) {
      await appendSalesActivity(admin, {
        leadId: created.id,
        activityType: 'DUPLICATE_OVERRIDE',
        title: 'Duplicate warning overridden on creation',
        description: `Matched existing lead(s): ${duplicates.map((d) => `${d.lead_code} (${d.name})`).join(', ')}`,
        metadata: {
          matched_lead_ids: duplicates.map((d) => d.id),
        },
        actorId: user.id,
        actorName,
      })
    }

    const leadResult = created as SalesLead
    let clientCreated: SalesAutoClientInfo | undefined
    let warning: string | undefined

    if (leadResult.status === 'Won') {
      const autoRes = await ensureClientCreatedForWonLead(admin, leadResult, user)
      if (autoRes.client) {
        leadResult.converted_client_id = autoRes.client.id
        leadResult.converted_client_display = autoRes.client.client_id_display
        clientCreated = autoRes.client
      } else if (autoRes.warning) {
        warning = autoRes.warning
      }
    }

    revalidatePath('/sales')
    revalidatePath('/sales/pipeline')
    revalidatePath('/sales/reports')
    return { success: true, data: leadResult, clientCreated, warning }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create lead'
    return { success: false, error: msg }
  }
}

export async function updateSalesLeadAction(
  leadId: string,
  rawInput: Record<string, unknown>
): Promise<{
  success: boolean
  data?: SalesLead
  clientCreated?: SalesAutoClientInfo
  warning?: string
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  const parsed = createSalesLeadSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid lead data',
    }
  }

  const input = parsed.data

  try {
    const admin = await createAdminClient()
    const { data: existing, error: fetchErr } = await admin
      .from('sales_leads')
      .select(SALES_LEAD_COLUMNS)
      .eq('id', leadId)
      .single()

    if (fetchErr || !existing) {
      return { success: false, error: 'Lead not found' }
    }

    const contactNoNormalized = normalizePhoneDigits(input.contact_no)
    const resolvedWhatsapp = input.whatsapp_same_as_contact
      ? input.contact_no
      : input.whatsapp_no
    const actorName = getActorDisplayName(user)
    const nowIso = new Date().toISOString()

    const { data: updated, error } = await admin
      .from('sales_leads')
      .update({
        name: input.name,
        business_name: input.business_name,
        contact_no: input.contact_no,
        contact_no_normalized: contactNoNormalized,
        email: input.email,
        whatsapp_same_as_contact: input.whatsapp_same_as_contact,
        whatsapp_no: resolvedWhatsapp,
        location: input.location,
        requirements: input.requirements,
        extra_details: input.extra_details,
        linkedin_url: input.linkedin_url,
        source: input.source,
        status: input.status,
        owner_id: input.owner_id || existing.owner_id,
        owner_name: input.owner_name || existing.owner_name,
        next_follow_up_date: input.next_follow_up_date,
        final_deal_value: input.status === 'Won' ? input.final_deal_value ?? existing.final_deal_value : existing.final_deal_value,
        final_deal_currency: input.status === 'Won' ? input.final_deal_currency ?? existing.final_deal_currency : existing.final_deal_currency,
        lost_reason: input.status === 'Lost' ? input.lost_reason ?? null : null,
        lost_reason_note: input.status === 'Lost' ? input.lost_reason_note ?? null : null,
        last_activity_at: nowIso,
      })
      .eq('id', leadId)
      .select(SALES_LEAD_COLUMNS)
      .single()

    if (error || !updated) {
      return { success: false, error: formatSupabaseError(error, 'Failed to update lead') }
    }

    if (existing.status !== updated.status) {
      await appendSalesActivity(admin, {
        leadId,
        activityType: 'STATUS_CHANGE',
        title: `Status changed: ${existing.status} → ${updated.status}`,
        description:
          updated.status === 'Lost' && updated.lost_reason
            ? `Lost reason: ${updated.lost_reason}${updated.lost_reason_note ? ` — ${updated.lost_reason_note}` : ''}`
            : null,
        metadata: {
          from_status: existing.status,
          to_status: updated.status,
        },
        actorId: user.id,
        actorName,
      })
    } else {
      await appendSalesActivity(admin, {
        leadId,
        activityType: 'NOTE',
        title: 'Lead profile updated',
        actorId: user.id,
        actorName,
      })
    }

    const leadResult = updated as SalesLead
    let clientCreated: SalesAutoClientInfo | undefined
    let warning: string | undefined

    if (leadResult.status === 'Won') {
      const autoRes = await ensureClientCreatedForWonLead(admin, leadResult, user)
      if (autoRes.client) {
        leadResult.converted_client_id = autoRes.client.id
        leadResult.converted_client_display = autoRes.client.client_id_display
        clientCreated = autoRes.client
      } else if (autoRes.warning) {
        warning = autoRes.warning
      }
    }

    revalidatePath('/sales')
    revalidatePath('/sales/pipeline')
    revalidatePath(`/sales/${leadId}`)
    revalidatePath('/sales/reports')
    return { success: true, data: leadResult, clientCreated, warning }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update lead'
    return { success: false, error: msg }
  }
}

export async function deleteSalesLeadAction(
  leadId: string
): Promise<{ success: boolean; error?: string }> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  if (!leadId) {
    return { success: false, error: 'Lead ID is required' }
  }

  try {
    const admin = await createAdminClient()
    const { error } = await admin.from('sales_leads').delete().eq('id', leadId)

    if (error) {
      return { success: false, error: formatSupabaseError(error, 'Failed to delete lead') }
    }

    revalidatePath('/sales')
    revalidatePath('/sales/pipeline')
    revalidatePath('/sales/reports')
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete lead'
    return { success: false, error: msg }
  }
}

export async function updateSalesLeadStatusAction(
  rawInput: Record<string, unknown>
): Promise<{
  success: boolean
  data?: SalesLead
  clientCreated?: SalesAutoClientInfo
  warning?: string
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  const parsed = updateSalesLeadStatusSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid status update',
    }
  }

  const input = parsed.data

  try {
    const admin = await createAdminClient()
    const { data: existing, error: fetchErr } = await admin
      .from('sales_leads')
      .select(SALES_LEAD_COLUMNS)
      .eq('id', input.leadId)
      .single()

    if (fetchErr || !existing) {
      return { success: false, error: 'Lead not found' }
    }

    const nowIso = new Date().toISOString()
    const actorName = getActorDisplayName(user)

    const updatePayload: Record<string, unknown> = {
      status: input.status,
      last_activity_at: nowIso,
    }

    if (isOpenSalesStatus(input.status)) {
      updatePayload.next_follow_up_date = input.next_follow_up_date
      updatePayload.lost_reason = null
      updatePayload.lost_reason_note = null
    } else if (input.status === 'Won') {
      updatePayload.next_follow_up_date = input.next_follow_up_date || null
      updatePayload.final_deal_value =
        input.final_deal_value ?? existing.final_deal_value ?? existing.latest_quote_amount ?? null
      updatePayload.final_deal_currency =
        input.final_deal_currency ?? existing.final_deal_currency ?? existing.latest_quote_currency ?? 'INR'
      updatePayload.lost_reason = null
      updatePayload.lost_reason_note = null
    } else if (input.status === 'Lost') {
      updatePayload.next_follow_up_date = null
      updatePayload.lost_reason = input.lost_reason
      updatePayload.lost_reason_note = input.lost_reason_note || null
    }

    const { data: updated, error } = await admin
      .from('sales_leads')
      .update(updatePayload)
      .eq('id', input.leadId)
      .select(SALES_LEAD_COLUMNS)
      .single()

    if (error || !updated) {
      return { success: false, error: formatSupabaseError(error, 'Failed to update status') }
    }

    let description: string | null = null
    if (input.status === 'Lost') {
      description = `Reason: ${input.lost_reason}${input.lost_reason_note ? ` — ${input.lost_reason_note}` : ''}`
    } else if (input.status === 'Won' && updated.final_deal_value != null) {
      description = `Final deal value: ${updated.final_deal_currency || 'INR'} ${updated.final_deal_value}`
    } else if (input.next_follow_up_date) {
      description = `Next follow-up: ${input.next_follow_up_date}`
    }

    await appendSalesActivity(admin, {
      leadId: input.leadId,
      activityType: 'STATUS_CHANGE',
      title: `Status changed: ${existing.status} → ${input.status}`,
      description,
      metadata: {
        from_status: existing.status,
        to_status: input.status,
      },
      actorId: user.id,
      actorName,
    })

    const leadResult = updated as SalesLead
    let clientCreated: SalesAutoClientInfo | undefined
    let warning: string | undefined

    if (leadResult.status === 'Won') {
      const autoRes = await ensureClientCreatedForWonLead(admin, leadResult, user)
      if (autoRes.client) {
        leadResult.converted_client_id = autoRes.client.id
        leadResult.converted_client_display = autoRes.client.client_id_display
        clientCreated = autoRes.client
      } else if (autoRes.warning) {
        warning = autoRes.warning
      }
    }

    revalidatePath('/sales')
    revalidatePath('/sales/pipeline')
    revalidatePath(`/sales/${input.leadId}`)
    revalidatePath('/sales/reports')
    return { success: true, data: leadResult, clientCreated, warning }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update lead status'
    return { success: false, error: msg }
  }
}

export async function addSalesLeadQuoteAction(
  rawInput: Record<string, unknown>
): Promise<{
  success: boolean
  data?: SalesLeadQuote
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  const parsed = addQuoteSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid quote input',
    }
  }

  const input = parsed.data

  try {
    const admin = await createAdminClient()
    const { data: lead, error: leadErr } = await admin
      .from('sales_leads')
      .select(SALES_LEAD_COLUMNS)
      .eq('id', input.leadId)
      .single()

    if (leadErr || !lead) {
      return { success: false, error: 'Lead not found' }
    }

    const { data: latestQuotes } = await admin
      .from('sales_lead_quotes')
      .select('version_number')
      .eq('lead_id', input.leadId)
      .order('version_number', { ascending: false })
      .limit(1)

    const nextVersion =
      latestQuotes && latestQuotes.length > 0 ? Number(latestQuotes[0].version_number) + 1 : 1
    const actorName = getActorDisplayName(user)
    const nowIso = new Date().toISOString()

    const { data: createdQuote, error: quoteErr } = await admin
      .from('sales_lead_quotes')
      .insert({
        lead_id: input.leadId,
        version_number: nextVersion,
        amount: input.amount,
        currency: input.currency,
        quote_link: input.quote_link,
        file_path: input.file_path,
        file_name: input.file_name,
        notes: input.notes,
        created_by: user.id,
        created_by_name: actorName,
      })
      .select(SALES_QUOTE_COLUMNS)
      .single()

    if (quoteErr || !createdQuote) {
      return { success: false, error: formatSupabaseError(quoteErr, 'Failed to save quote') }
    }

    const preQuoteStatuses: SalesStatus[] = ['New', 'Contacted', 'Verified', 'Meeting Done']
    const nextStatus: SalesStatus = preQuoteStatuses.includes(lead.status as SalesStatus)
      ? 'Quote Sent'
      : (lead.status as SalesStatus)

    await admin
      .from('sales_leads')
      .update({
        latest_quote_amount: input.amount,
        latest_quote_currency: input.currency,
        status: nextStatus,
        next_follow_up_date: input.next_follow_up_date || lead.next_follow_up_date,
        last_contact_date: nowIso,
        last_activity_at: nowIso,
      })
      .eq('id', input.leadId)

    const activityType = nextVersion === 1 ? 'QUOTE_SENT' : 'QUOTE_REVISED'
    await appendSalesActivity(admin, {
      leadId: input.leadId,
      activityType,
      title: `${nextVersion === 1 ? 'Quote Sent' : 'Revised Quote Sent'} (v${nextVersion}): ${input.currency} ${input.amount}`,
      description: input.notes || input.quote_link || input.file_name || null,
      metadata: {
        quote_id: createdQuote.id,
        version_number: nextVersion,
        amount: input.amount,
        currency: input.currency,
      },
      actorId: user.id,
      actorName,
    })

    if (nextStatus !== lead.status) {
      await appendSalesActivity(admin, {
        leadId: input.leadId,
        activityType: 'STATUS_CHANGE',
        title: `Status changed: ${lead.status} → ${nextStatus}`,
        metadata: {
          from_status: lead.status,
          to_status: nextStatus,
        },
        actorId: user.id,
        actorName,
      })
    }

    revalidatePath('/sales')
    revalidatePath(`/sales/${input.leadId}`)
    revalidatePath('/sales/reports')
    return { success: true, data: createdQuote as SalesLeadQuote }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to add quote'
    return { success: false, error: msg }
  }
}

export async function updateWonChecklistAction(params: {
  leadId: string
  field: 'won_contract_sent' | 'won_payment_details_sent' | 'won_first_invoice_sent'
  value: boolean
}): Promise<{ success: boolean; error?: string }> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  const allowedFields = [
    'won_contract_sent',
    'won_payment_details_sent',
    'won_first_invoice_sent',
  ] as const
  if (!allowedFields.includes(params.field)) {
    return { success: false, error: 'Invalid checklist field' }
  }

  try {
    const admin = await createAdminClient()
    const nowIso = new Date().toISOString()

    const { error } = await admin
      .from('sales_leads')
      .update({
        [params.field]: params.value,
        last_activity_at: nowIso,
      })
      .eq('id', params.leadId)

    if (error) {
      return { success: false, error: formatSupabaseError(error, 'Failed to update checklist') }
    }

    const labels: Record<typeof params.field, string> = {
      won_contract_sent: 'Contract Sent',
      won_payment_details_sent: 'Payment Details Sent',
      won_first_invoice_sent: 'First Invoice Sent',
    }

    await appendSalesActivity(admin, {
      leadId: params.leadId,
      activityType: 'WON_CHECKLIST',
      title: `${labels[params.field]} marked ${params.value ? 'complete' : 'incomplete'}`,
      metadata: { field: params.field, value: params.value },
      actorId: user.id,
      actorName: getActorDisplayName(user),
    })

    revalidatePath(`/sales/${params.leadId}`)
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update checklist'
    return { success: false, error: msg }
  }
}

export async function convertWonLeadToClientAction(leadId: string): Promise<{
  success: boolean
  clientId?: string
  clientCreated?: SalesAutoClientInfo
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  try {
    const admin = await createAdminClient()
    const { data: lead, error: leadErr } = await admin
      .from('sales_leads')
      .select(SALES_LEAD_COLUMNS)
      .eq('id', leadId)
      .single()

    if (leadErr || !lead) {
      return { success: false, error: 'Lead not found' }
    }

    const res = await ensureClientCreatedForWonLead(admin, lead as SalesLead, user)
    if (!res.client) {
      return { success: false, error: res.warning || 'Failed to create ERP client' }
    }

    return {
      success: true,
      clientId: res.client.id,
      clientCreated: res.client,
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to convert lead to client'
    return { success: false, error: msg }
  }
}

export async function logSalesLeadActivityAction(
  rawInput: Record<string, unknown>
): Promise<{ success: boolean; error?: string }> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  const parsed = logActivitySchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid activity input',
    }
  }

  const input = parsed.data

  try {
    const admin = await createAdminClient()
    const nowIso = new Date().toISOString()

    await appendSalesActivity(admin, {
      leadId: input.leadId,
      activityType: input.activity_type,
      title: input.title,
      description: input.description,
      actorId: user.id,
      actorName: getActorDisplayName(user),
    })

    const updatePayload: Record<string, unknown> = {
      last_activity_at: nowIso,
    }
    if (input.mark_contacted) {
      updatePayload.last_contact_date = nowIso
    }
    if (input.next_follow_up_date) {
      updatePayload.next_follow_up_date = input.next_follow_up_date
    }

    await admin.from('sales_leads').update(updatePayload).eq('id', input.leadId)

    revalidatePath('/sales')
    revalidatePath(`/sales/${input.leadId}`)
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to log activity'
    return { success: false, error: msg }
  }
}

export async function scheduleSalesLeadMeetingAction(params: {
  leadId: string
  title: string
  date: string // YYYY-MM-DD
  startTime: string // HH:mm
  endTime: string // HH:mm
  mode: 'Google Meet' | 'Zoom' | 'In-Person'
  manualLink?: string | null
  location?: string | null
  notes?: string | null
}): Promise<{
  success: boolean
  meetLink?: string | null
  warning?: string
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  if (!params.title?.trim() || !params.date || !params.startTime || !params.endTime) {
    return { success: false, error: 'Title, date, start time, and end time are required.' }
  }

  try {
    const admin = await createAdminClient()
    const { data: lead, error: leadErr } = await admin
      .from('sales_leads')
      .select(SALES_LEAD_COLUMNS)
      .eq('id', params.leadId)
      .single()

    if (leadErr || !lead) {
      return { success: false, error: 'Lead not found' }
    }

    const startIso = `${params.date}T${params.startTime}:00+05:30`
    const endIso = `${params.date}T${params.endTime}:00+05:30`
    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      return { success: false, error: 'End time must be after start time.' }
    }

    let meetLink: string | null = params.manualLink?.trim() || null
    let googleEventId: string | null = null
    let googleHtmlLink: string | null = null
    let warning: string | undefined

    if (params.mode === 'Google Meet') {
      try {
        const res = await createGoogleCalendarEvent(user.id, {
          title: params.title.trim(),
          description: params.notes || `Sales meeting with ${lead.name} (${lead.lead_code})`,
          meeting_mode: 'ONLINE',
          start_time: new Date(startIso).toISOString(),
          end_time: new Date(endIso).toISOString(),
          timezone: 'Asia/Kolkata',
          auto_create_meet: true,
          attendee_emails: lead.email ? [lead.email] : [],
        })
        meetLink = res.meetLink || meetLink
        googleEventId = res.event.id || null
        googleHtmlLink = res.event.htmlLink || null
      } catch (err: unknown) {
        warning =
          err instanceof Error
            ? `Meeting logged, but Google Calendar sync failed: ${err.message}`
            : 'Meeting logged, but Google Calendar sync failed.'
      }
    }

    const actorName = getActorDisplayName(user)
    // Best-effort mirror into erp_meetings
    try {
      await admin.from('erp_meetings').insert({
        title: params.title.trim(),
        description: params.notes || `Sales CRM Lead: ${lead.lead_code} (${lead.name})`,
        meeting_mode: params.mode === 'In-Person' ? 'OFFLINE' : 'ONLINE',
        status: 'SCHEDULED',
        start_time: new Date(startIso).toISOString(),
        end_time: new Date(endIso).toISOString(),
        timezone: 'Asia/Kolkata',
        meet_link: meetLink,
        location: params.mode === 'In-Person' ? params.location?.trim() || lead.location : null,
        organizer_id: user.id,
        organizer_name: actorName,
        organizer_email: user.email,
        external_attendee_emails: lead.email ? [lead.email] : [],
        visibility: 'PARTICIPANTS_ONLY',
        google_event_id: googleEventId,
        google_html_link: googleHtmlLink,
        synced_with_google: Boolean(googleEventId),
      })
    } catch {
      // Non-fatal if erp_meetings insert fails
    }

    const nowIso = new Date().toISOString()
    await admin
      .from('sales_leads')
      .update({
        last_activity_at: nowIso,
      })
      .eq('id', params.leadId)

    await appendSalesActivity(admin, {
      leadId: params.leadId,
      activityType: 'MEETING_BOOKED',
      title: `Meeting booked (${params.mode}): ${params.title.trim()}`,
      description: `${params.date} ${params.startTime}–${params.endTime} IST${meetLink ? ` • Link: ${meetLink}` : ''}${params.location ? ` • Location: ${params.location}` : ''}`,
      metadata: {
        mode: params.mode,
        date: params.date,
        start_time: params.startTime,
        end_time: params.endTime,
        meet_link: meetLink,
        google_event_id: googleEventId,
      },
      actorId: user.id,
      actorName,
    })

    revalidatePath('/sales')
    revalidatePath(`/sales/${params.leadId}`)
    revalidatePath('/meetings')
    return { success: true, meetLink, warning }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to schedule meeting'
    return { success: false, error: msg }
  }
}

export async function syncLeadGmailAction(leadId: string): Promise<{
  success: boolean
  gmail?: FetchLeadGmailResult
  newlyLoggedCount?: number
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  try {
    const admin = await createAdminClient()
    const { data: lead, error: leadErr } = await admin
      .from('sales_leads')
      .select('id, email')
      .eq('id', leadId)
      .single()

    if (leadErr || !lead) {
      return { success: false, error: 'Lead not found' }
    }
    if (!lead.email) {
      return { success: false, error: 'Lead does not have an email address.' }
    }

    const gmail = await fetchLeadGmailMessages(user.id, lead.email, 15)
    let newlyLoggedCount = 0

    if (gmail.connected && gmail.hasGmail && gmail.messages.length > 0) {
      const { data: existingActivities } = await admin
        .from('sales_lead_activities')
        .select('metadata')
        .eq('lead_id', leadId)
        .in('activity_type', ['EMAIL_SENT', 'EMAIL_RECEIVED'])

      const existingIds = new Set<string>()
      for (const act of existingActivities || []) {
        const msgId = (act.metadata as Record<string, unknown> | null)?.gmail_message_id
        if (typeof msgId === 'string') existingIds.add(msgId)
      }

      const actorName = getActorDisplayName(user)
      for (const msg of gmail.messages) {
        if (existingIds.has(msg.id)) continue
        await admin.from('sales_lead_activities').insert({
          lead_id: leadId,
          activity_type: msg.direction === 'inbound' ? 'EMAIL_RECEIVED' : 'EMAIL_SENT',
          title: `${msg.direction === 'inbound' ? 'Email received' : 'Email sent'}: ${msg.subject}`,
          description: msg.snippet,
          metadata: {
            gmail_message_id: msg.id,
            thread_id: msg.threadId,
            from: msg.from,
            to: msg.to,
          },
          actor_id: user.id,
          actor_name: actorName,
          created_at: msg.date,
        })
        newlyLoggedCount += 1
      }
    }

    if (newlyLoggedCount > 0) {
      revalidatePath(`/sales/${leadId}`)
    }

    return { success: true, gmail, newlyLoggedCount }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to sync Gmail'
    return { success: false, error: msg }
  }
}

export async function sendLeadEmailAction(params: {
  leadId: string
  subject: string
  body: string
}): Promise<{ success: boolean; fromEmail?: string; error?: string }> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  if (!params.subject?.trim() || !params.body?.trim()) {
    return { success: false, error: 'Subject and message body are required.' }
  }

  try {
    const admin = await createAdminClient()
    const { data: lead, error: leadErr } = await admin
      .from('sales_leads')
      .select('id, email, name')
      .eq('id', params.leadId)
      .single()

    if (leadErr || !lead) {
      return { success: false, error: 'Lead not found' }
    }
    if (!lead.email) {
      return { success: false, error: 'Lead does not have an email address.' }
    }

    const smtpCfg = getSalesSmtpConfig()
    let metadata: Record<string, unknown> = { to: lead.email }
    let fromEmail: string | undefined

    if (smtpCfg) {
      const sent = await sendSalesSmtpEmail({
        to: lead.email,
        subject: params.subject.trim(),
        body: params.body.trim(),
      })
      fromEmail = sent.fromEmail
      metadata = {
        smtp_message_id: sent.messageId,
        from: sent.fromEmail,
        to: lead.email,
      }
    } else {
      const sent = await sendLeadGmailMessage(user.id, {
        to: lead.email,
        subject: params.subject.trim(),
        body: params.body.trim(),
      })
      metadata = {
        gmail_message_id: sent.messageId,
        thread_id: sent.threadId,
        to: lead.email,
      }
    }

    const nowIso = new Date().toISOString()
    await admin
      .from('sales_leads')
      .update({
        last_contact_date: nowIso,
        last_activity_at: nowIso,
      })
      .eq('id', params.leadId)

    await appendSalesActivity(admin, {
      leadId: params.leadId,
      activityType: 'EMAIL_SENT',
      title: `Email sent: ${params.subject.trim()}`,
      description: params.body.trim().slice(0, 400),
      metadata,
      actorId: user.id,
      actorName: getActorDisplayName(user),
    })

    revalidatePath('/sales')
    revalidatePath(`/sales/${params.leadId}`)
    return { success: true, fromEmail }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to send email'
    return { success: false, error: msg }
  }
}

export interface BulkImportLeadRow {
  name: string
  business_name?: string | null
  contact_no?: string | null
  email?: string | null
  whatsapp_no?: string | null
  location: string
  requirements: SalesRequirement[]
  extra_details?: string | null
  linkedin_url?: string | null
  source?: SalesSource
  status?: SalesStatus
  next_follow_up_date?: string | null
  skip_if_duplicate?: boolean
}

export async function bulkImportSalesLeadsAction(
  rows: BulkImportLeadRow[]
): Promise<{
  success: boolean
  importedCount: number
  skippedDuplicates: number
  errors: string[]
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) {
    return { success: false, importedCount: 0, skippedDuplicates: 0, errors: [], error: authError }
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return { success: false, importedCount: 0, skippedDuplicates: 0, errors: ['No rows provided'] }
  }

  const admin = await createAdminClient()
  const actorName = getActorDisplayName(user)
  const todayIST = getTodayISTDateString()

  let importedCount = 0
  let skippedDuplicates = 0
  const errors: string[] = []

  const toInsert: Record<string, unknown>[] = []

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const status: SalesStatus = row.status || 'New'
    const parsed = createSalesLeadSchema.safeParse({
      name: row.name,
      business_name: row.business_name || null,
      contact_no: row.contact_no || null,
      email: row.email || null,
      whatsapp_same_as_contact: !row.whatsapp_no && Boolean(row.contact_no),
      whatsapp_no: row.whatsapp_no || row.contact_no || null,
      location: row.location || 'Unknown',
      requirements: row.requirements && row.requirements.length > 0 ? row.requirements : ['Other'],
      extra_details: row.extra_details || null,
      linkedin_url: row.linkedin_url || null,
      source: row.source || 'Other',
      status,
      next_follow_up_date: isOpenSalesStatus(status)
        ? row.next_follow_up_date || todayIST
        : null,
      lost_reason: status === 'Lost' ? ('Other' as SalesLostReason) : null,
      lost_reason_note: status === 'Lost' ? 'Imported as Lost' : null,
      confirm_duplicate: !row.skip_if_duplicate,
    })

    if (!parsed.success) {
      errors.push(`Row ${i + 1} (${row.name || 'Unnamed'}): ${parsed.error.issues[0]?.message}`)
      continue
    }

    const dupes = await findDuplicateSalesLeads(admin, {
      contactNo: parsed.data.contact_no,
      email: parsed.data.email,
    })

    if (dupes.length > 0 && row.skip_if_duplicate !== false) {
      skippedDuplicates += 1
      continue
    }

    toInsert.push({
      name: parsed.data.name,
      business_name: parsed.data.business_name,
      contact_no: parsed.data.contact_no,
      contact_no_normalized: normalizePhoneDigits(parsed.data.contact_no),
      email: parsed.data.email,
      whatsapp_same_as_contact: parsed.data.whatsapp_same_as_contact,
      whatsapp_no: parsed.data.whatsapp_no,
      location: parsed.data.location,
      requirements: parsed.data.requirements,
      extra_details: parsed.data.extra_details,
      linkedin_url: parsed.data.linkedin_url,
      source: parsed.data.source,
      status: parsed.data.status,
      owner_id: user.id,
      owner_name: actorName,
      next_follow_up_date: parsed.data.next_follow_up_date,
      lost_reason: parsed.data.lost_reason,
      lost_reason_note: parsed.data.lost_reason_note,
      last_activity_at: new Date().toISOString(),
      created_by: user.id,
    })
  }

  if (toInsert.length > 0) {
    const { data: inserted, error: insertErr } = await admin
      .from('sales_leads')
      .insert(toInsert)
      .select('id, lead_code, source, status')

    if (insertErr) {
      return {
        success: false,
        importedCount: 0,
        skippedDuplicates,
        errors: [...errors, formatSupabaseError(insertErr, 'Bulk insert failed')],
      }
    }

    if (inserted && inserted.length > 0) {
      importedCount = inserted.length
      await admin.from('sales_lead_activities').insert(
        inserted.map((lead) => ({
          lead_id: lead.id,
          activity_type: 'LEAD_CREATED',
          title: `Lead imported from Google Sheet (${lead.lead_code})`,
          description: `Source: ${lead.source} • Status: ${lead.status}`,
          metadata: { imported: true },
          actor_id: user.id,
          actor_name: actorName,
        }))
      )
    }
  }

  revalidatePath('/sales')
  revalidatePath('/sales/reports')
  return { success: true, importedCount, skippedDuplicates, errors }
}

export async function getSalesReportDataAction(params?: {
  fromDate?: string | null
  toDate?: string | null
  ownerId?: string | null
}): Promise<{
  success: boolean
  data?: {
    report: SalesReportData
    leads: SalesLead[]
    quotes: SalesLeadQuote[]
  }
  error?: string
}> {
  const { user, error: authError } = await requireSalesAdmin()
  if (!user) return { success: false, error: authError }

  try {
    const admin = await createAdminClient()
    let leadsQuery = admin
      .from('sales_leads')
      .select(SALES_LEAD_COLUMNS)
      .order('created_at', { ascending: false })

    if (params?.ownerId && params.ownerId !== 'all') {
      leadsQuery = leadsQuery.eq('owner_id', params.ownerId)
    }
    if (params?.fromDate) {
      leadsQuery = leadsQuery.gte('created_at', `${params.fromDate}T00:00:00+05:30`)
    }
    if (params?.toDate) {
      leadsQuery = leadsQuery.lte('created_at', `${params.toDate}T23:59:59+05:30`)
    }

    const leadsRes = await leadsQuery
    if (leadsRes.error) {
      return { success: false, error: formatSupabaseError(leadsRes.error, 'Failed to load sales report') }
    }

    const leads = (leadsRes.data || []) as SalesLead[]
    let quotes: SalesLeadQuote[] = []
    if (leads.length > 0) {
      const leadIdList = leads.map((l) => l.id)
      const quotesRes = await admin
        .from('sales_lead_quotes')
        .select(SALES_QUOTE_COLUMNS)
        .in('lead_id', leadIdList)
        .order('created_at', { ascending: false })
      quotes = (quotesRes.data || []) as SalesLeadQuote[]
    }
    const report = computeSalesReport(leads)

    return {
      success: true,
      data: {
        report,
        leads,
        quotes,
      },
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load sales report'
    return { success: false, error: msg }
  }
}
