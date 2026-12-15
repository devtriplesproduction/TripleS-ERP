import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { checkRateLimitDistributed } from '@/lib/utils/rate-limiter'
import { withApiTiming } from '@/lib/utils/api-timing'
import {
  getTodayISTDateString,
  normalizePhoneDigits,
  webhookLeadSchema,
} from '@/lib/validations/sales'
import { findDuplicateSalesLeads } from '@/lib/actions/sales'

function verifyWebhookSecret(request: Request): { ok: boolean; misconfigured?: boolean } {
  const expected = process.env.SALES_WEBHOOK_SECRET?.trim()
  if (!expected) {
    return { ok: false, misconfigured: true }
  }

  const authHeader = request.headers.get('authorization') || ''
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : ''
  const customHeader = request.headers.get('x-sales-webhook-secret')?.trim() || ''
  const provided = bearerToken || customHeader

  if (!provided) return { ok: false }

  const expectedBuf = Buffer.from(expected, 'utf8')
  const providedBuf = Buffer.from(provided, 'utf8')
  if (expectedBuf.length !== providedBuf.length) {
    return { ok: false }
  }

  return { ok: crypto.timingSafeEqual(expectedBuf, providedBuf) }
}

export const POST = withApiTiming('/api/sales/leads/webhook', async (request: Request) => {
  const forwardedFor = request.headers.get('x-forwarded-for') || ''
  const ip = forwardedFor.split(',')[0]?.trim() || 'unknown'

  const rateLimit = await checkRateLimitDistributed(`sales-webhook:${ip}`, 30, 60_000)
  if (!rateLimit.success) {
    return NextResponse.json(
      { success: false, error: 'Too many requests. Please try again later.' },
      { status: 429 }
    )
  }

  const secretCheck = verifyWebhookSecret(request)
  if (secretCheck.misconfigured) {
    return NextResponse.json(
      { success: false, error: 'Sales webhook secret is not configured on the server.' },
      { status: 503 }
    )
  }
  if (!secretCheck.ok) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized webhook request.' },
      { status: 401 }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON payload.' },
      { status: 400 }
    )
  }

  const parsed = webhookLeadSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || 'Validation failed.',
        issues: parsed.error.issues,
      },
      { status: 400 }
    )
  }

  const input = parsed.data

  try {
    const admin = await createAdminClient()
    const duplicates = await findDuplicateSalesLeads(admin, {
      contactNo: input.contactNo,
      email: input.email,
    })

    const todayIST = getTodayISTDateString()
    const nowIso = new Date().toISOString()

    const { data: created, error } = await admin
      .from('sales_leads')
      .insert({
        name: input.name,
        business_name: input.businessName,
        contact_no: input.contactNo,
        contact_no_normalized: normalizePhoneDigits(input.contactNo),
        email: input.email,
        whatsapp_same_as_contact: Boolean(input.contactNo),
        whatsapp_no: input.contactNo,
        location: input.location,
        requirements: input.requirements,
        extra_details: input.extraDetails,
        source: input.source || 'Website Form',
        status: 'New',
        next_follow_up_date: todayIST,
        last_activity_at: nowIso,
      })
      .select('id, lead_code')
      .single()

    if (error || !created) {
      return NextResponse.json(
        { success: false, error: error?.message || 'Failed to save lead.' },
        { status: 500 }
      )
    }

    await admin.from('sales_lead_activities').insert({
      lead_id: created.id,
      activity_type: 'LEAD_CREATED',
      title: `Lead auto-captured from ${input.source || 'Website Form'} (${created.lead_code})`,
      description:
        duplicates.length > 0
          ? `Duplicate alert: matches ${duplicates.map((d) => `${d.lead_code} (${d.name})`).join(', ')}`
          : null,
      metadata: {
        webhook: true,
        is_duplicate: duplicates.length > 0,
        matched_lead_ids: duplicates.map((d) => d.id),
      },
      actor_name: 'Website Webhook',
    })

    return NextResponse.json(
      {
        success: true,
        leadId: created.id,
        leadCode: created.lead_code,
        isDuplicate: duplicates.length > 0,
      },
      { status: 201 }
    )
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Internal server error'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
})
