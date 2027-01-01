import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { AuthUser } from '@/lib/auth'
import { canAccessSales, hasRouteAccess } from '@/config/rbac'
import {
  computeSalesReport,
  createSalesLeadSchema,
  getPhoneMatchKey,
  isFollowUpOverdue,
  isLeadStale,
  normalizeEmail,
  updateSalesLeadStatusSchema,
} from '@/lib/validations/sales'
import type { SalesLead } from '@/types/sales'

let mockCurrentUser: AuthUser | null = null
const mockInsertedActivities: Array<Record<string, unknown>> = []
const mockInsertedQuotes: Array<Record<string, unknown>> = []
const mockLeadRows: Array<Record<string, unknown>> = []
const mockClientRows: Array<Record<string, unknown>> = []

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => mockCurrentUser),
}))

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(async () => ({
    from: (table: string) => {
      if (table === 'sales_leads') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              single: async () => {
                const found = mockLeadRows.find((r) => r.id === val) || {
                  id: val,
                  lead_code: 'LD-0001',
                  name: 'Test Lead',
                  status: 'New',
                  next_follow_up_date: '2026-12-15',
                  latest_quote_amount: null,
                  latest_quote_currency: null,
                  final_deal_value: null,
                  final_deal_currency: null,
                }
                return { data: found, error: null }
              },
            }),
            or: () => ({
              limit: async () => ({ data: [], error: null }),
            }),
            order: async () => ({ data: mockLeadRows, error: null }),
          }),
          insert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                const row = {
                  id: '11111111-1111-4111-8111-111111111111',
                  lead_code: 'LD-0001',
                  ...payload,
                }
                mockLeadRows.push(row)
                return { data: row, error: null }
              },
            }),
          }),
          update: (payload: Record<string, unknown>) => ({
            eq: (_col: string, val: string) => {
              const existingIdx = mockLeadRows.findIndex((r) => r.id === val)
              const merged =
                existingIdx >= 0
                  ? { ...mockLeadRows[existingIdx], ...payload }
                  : {
                      id: val,
                      lead_code: 'LD-0001',
                      name: 'Test Lead',
                      ...payload,
                    }
              if (existingIdx >= 0) {
                mockLeadRows[existingIdx] = merged
              }
              return {
                then: (resolve: (res: { data: unknown; error: null }) => void) =>
                  resolve({ data: merged, error: null }),
                select: () => ({
                  single: async () => ({
                    data: merged,
                    error: null,
                  }),
                }),
              }
            },
          }),
          delete: () => ({
            eq: async () => ({ error: null }),
          }),
        }
      }

      if (table === 'clients') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: async () => ({
                data: mockClientRows.find((c) => c.id === val) || null,
                error: null,
              }),
            }),
            ilike: (col: string, val: string) => ({
              limit: async () => ({
                data: mockClientRows.filter(
                  (c) => String(c[col] || '').toLowerCase() === val.toLowerCase()
                ),
                error: null,
              }),
            }),
            not: () => ({
              limit: async () => ({
                data: mockClientRows.filter((c) => Boolean(c.contact_number)),
                error: null,
              }),
            }),
            in: (_col: string, vals: string[]) =>
              Promise.resolve({
                data: mockClientRows.filter((c) => vals.includes(String(c.id))),
                error: null,
              }),
            order: () => ({
              limit: async () => ({
                data: [...mockClientRows].reverse(),
                error: null,
              }),
            }),
          }),
          insert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                const row = {
                  id: `cli-uuid-${mockClientRows.length + 1}`,
                  ...payload,
                }
                mockClientRows.push(row)
                return { data: row, error: null }
              },
            }),
          }),
        }
      }

      if (table === 'sales_lead_quotes') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({
                  data:
                    mockInsertedQuotes.length > 0
                      ? [{ version_number: mockInsertedQuotes.length }]
                      : [],
                  error: null,
                }),
              }),
            }),
          }),
          insert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                const row = { id: `q-${mockInsertedQuotes.length + 1}`, ...payload }
                mockInsertedQuotes.push(row)
                return { data: row, error: null }
              },
            }),
          }),
        }
      }

      if (table === 'sales_lead_activities') {
        return {
          insert: async (payload: Record<string, unknown>) => {
            mockInsertedActivities.push(payload)
            return { error: null }
          },
        }
      }

      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
      }
    },
  })),
}))

import {
  addSalesLeadQuoteAction,
  createSalesLeadAction,
  deleteSalesLeadAction,
  getSalesLeadsAction,
  getSalesReportDataAction,
  updateSalesLeadStatusAction,
} from '@/lib/actions/sales'
import { POST as webhookPost } from '@/app/api/sales/leads/webhook/route'

const adminUser: AuthUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'admin@triples.com',
  role: 'Admin',
  employee_id: 'EMP-001',
  employee_name: 'Founder Admin',
}

const employeeUser: AuthUser = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'emp@triples.com',
  role: 'Employee',
  employee_id: 'EMP-002',
  employee_name: 'Regular Employee',
  is_hod: true,
}

const managerUser: AuthUser = {
  id: '00000000-0000-4000-8000-000000000003',
  email: 'mgr@triples.com',
  role: 'Manager',
  employee_id: 'EMP-003',
  employee_name: 'Dept Manager',
  is_hod: true,
}

const hrUser: AuthUser = {
  id: '00000000-0000-4000-8000-000000000004',
  email: 'hr@triples.com',
  role: 'HR',
  employee_id: 'EMP-004',
  employee_name: 'HR Lead',
}

describe('Sales CRM — Strict Admin-Only RBAC', () => {
  beforeEach(() => {
    mockCurrentUser = null
    mockInsertedActivities.length = 0
    mockInsertedQuotes.length = 0
    mockLeadRows.length = 0
  })

  it('allows Admin / Super Admin and Business Developer in canAccessSales & hasRouteAccess', () => {
    expect(canAccessSales({ role: 'Admin' })).toBe(true)
    expect(canAccessSales({ role: 'Super Admin' })).toBe(true)
    expect(canAccessSales({ role: 'Employee', designation: 'Business Developer' })).toBe(true)
    expect(canAccessSales({ role: 'Manager' })).toBe(false)
    expect(canAccessSales({ role: 'HR' })).toBe(false)
    expect(canAccessSales({ role: 'Employee' })).toBe(false)

    expect(hasRouteAccess('Admin', '/sales')).toBe(true)
    expect(hasRouteAccess('Admin', '/sales/reports')).toBe(true)
    expect(hasRouteAccess('Admin', '/sales/123')).toBe(true)
    expect(hasRouteAccess('Employee', '/sales', false, 'Management', null, 'Business Developer')).toBe(true)
    expect(hasRouteAccess('Employee', '/sales/reports', false, 'Management', null, 'Business Developer')).toBe(true)

    expect(hasRouteAccess('Manager', '/sales', true)).toBe(false)
    expect(hasRouteAccess('HR', '/sales', true)).toBe(false)
    expect(hasRouteAccess('Employee', '/sales', true)).toBe(false)
    expect(hasRouteAccess('Employee', '/sales/reports', true)).toBe(false)
  })

  it('rejects non-Admin users across all Sales Server Actions', async () => {
    for (const nonAdmin of [employeeUser, managerUser, hrUser]) {
      mockCurrentUser = nonAdmin
      const listRes = await getSalesLeadsAction()
      expect(listRes.success).toBe(false)
      expect(listRes.error).toMatch(/unauthorized/i)

      const createRes = await createSalesLeadAction({
        name: 'Test',
        contact_no: '+91 9999999999',
        location: 'Mumbai',
        requirements: ['SEO'],
        next_follow_up_date: '2026-12-20',
      })
      expect(createRes.success).toBe(false)
      expect(createRes.error).toMatch(/unauthorized/i)

      const statusRes = await updateSalesLeadStatusAction({
        leadId: '11111111-1111-4111-8111-111111111111',
        status: 'Contacted',
        next_follow_up_date: '2026-12-20',
      })
      expect(statusRes.success).toBe(false)
      expect(statusRes.error).toMatch(/unauthorized/i)

      const quoteRes = await addSalesLeadQuoteAction({
        leadId: '11111111-1111-4000-8000-111111111111',
        amount: 50000,
        currency: 'INR',
      })
      expect(quoteRes.success).toBe(false)
      expect(quoteRes.error).toMatch(/unauthorized/i)

      const reportRes = await getSalesReportDataAction()
      expect(reportRes.success).toBe(false)
      expect(reportRes.error).toMatch(/unauthorized/i)

      const deleteRes = await deleteSalesLeadAction('11111111-1111-4111-8111-111111111111')
      expect(deleteRes.success).toBe(false)
      expect(deleteRes.error).toMatch(/unauthorized/i)
    }
  })

  it('allows Admin to delete a lead', async () => {
    mockCurrentUser = adminUser
    const res = await deleteSalesLeadAction('11111111-1111-4111-8111-111111111111')
    expect(res.success).toBe(true)
  })
})

describe('Sales CRM — Validation, Duplicate Normalization & Staleness', () => {
  it('normalizes phone digits and email for duplicate matching', () => {
    expect(getPhoneMatchKey('+91 98765-43210')).toBe('9876543210')
    expect(getPhoneMatchKey('09876543210')).toBe('9876543210')
    expect(normalizeEmail('  Founder@Acme.COM ')).toBe('founder@acme.com')
  })

  it('allows creating a lead without contact_no, whatsapp_no, email, or linkedin_url', () => {
    const res = createSalesLeadSchema.safeParse({
      name: 'No Contact Lead',
      location: 'Delhi, India',
      requirements: ['SEO'],
      status: 'New',
      next_follow_up_date: '2026-12-20',
    })
    expect(res.success).toBe(true)
  })

  it('requires next_follow_up_date for all open statuses', () => {
    const res = createSalesLeadSchema.safeParse({
      name: 'Open Lead',
      email: 'open@example.com',
      location: 'Mumbai, India',
      requirements: ['Website Development'],
      status: 'Contacted',
      next_follow_up_date: null,
    })
    expect(res.success).toBe(false)
  })

  it('requires lost_reason (and note for Other) when moving to Lost', () => {
    const missingReason = updateSalesLeadStatusSchema.safeParse({
      leadId: '11111111-1111-4111-8111-111111111111',
      status: 'Lost',
    })
    expect(missingReason.success).toBe(false)

    const otherWithoutNote = updateSalesLeadStatusSchema.safeParse({
      leadId: '11111111-1111-4111-8111-111111111111',
      status: 'Lost',
      lost_reason: 'Other',
      lost_reason_note: '',
    })
    expect(otherWithoutNote.success).toBe(false)

    const validLost = updateSalesLeadStatusSchema.safeParse({
      leadId: '11111111-1111-4111-8111-111111111111',
      status: 'Lost',
      lost_reason: 'Price too high',
    })
    expect(validLost.success).toBe(true)
  })

  it('computes 7-day staleness and overdue follow-up accurately in IST', () => {
    const now = new Date('2026-12-15T10:00:00+05:30')
    expect(
      isLeadStale(
        { status: 'Negotiation', last_activity_at: '2026-12-08T09:00:00+05:30' },
        now
      )
    ).toBe(true)
    expect(
      isLeadStale(
        { status: 'Negotiation', last_activity_at: '2026-12-10T09:00:00+05:30' },
        now
      )
    ).toBe(false)
    expect(
      isLeadStale(
        { status: 'Won', last_activity_at: '2026-11-01T09:00:00+05:30' },
        now
      )
    ).toBe(false)

    expect(
      isFollowUpOverdue({ status: 'New', next_follow_up_date: '2026-12-14' }, '2026-12-15')
    ).toBe(true)
    expect(
      isFollowUpOverdue({ status: 'New', next_follow_up_date: '2026-12-15' }, '2026-12-15')
    ).toBe(false)
  })
})

describe('Sales CRM — Quote Versioning & Status Activity Timeline', () => {
  beforeEach(() => {
    mockCurrentUser = adminUser
    mockInsertedActivities.length = 0
    mockInsertedQuotes.length = 0
  })

  it('preserves previous quotes and increments version_number on revised quotes', async () => {
    const leadId = '11111111-1111-4111-8111-111111111111'
    const q1 = await addSalesLeadQuoteAction({
      leadId,
      amount: 100000,
      currency: 'INR',
      notes: 'Initial proposal',
    })
    expect(q1.success).toBe(true)
    expect(q1.data?.version_number).toBe(1)

    const q2 = await addSalesLeadQuoteAction({
      leadId,
      amount: 85000,
      currency: 'INR',
      notes: 'Revised discount',
    })
    expect(q2.success).toBe(true)
    expect(q2.data?.version_number).toBe(2)
    expect(mockInsertedQuotes).toHaveLength(2)
    expect(mockInsertedActivities.some((a) => a.activity_type === 'QUOTE_SENT')).toBe(true)
    expect(mockInsertedActivities.some((a) => a.activity_type === 'QUOTE_REVISED')).toBe(true)
  })

  it('appends STATUS_CHANGE activity on status transitions', async () => {
    const res = await updateSalesLeadStatusAction({
      leadId: '11111111-1111-4111-8111-111111111111',
      status: 'Verified',
      next_follow_up_date: '2026-12-18',
    })
    expect(res.success).toBe(true)
    const statusAct = mockInsertedActivities.find((a) => a.activity_type === 'STATUS_CHANGE')
    expect(statusAct).toBeDefined()
    expect(statusAct?.title).toContain('New → Verified')
  })
})

describe('Sales CRM — Currency Separation & Win Rate Reporting', () => {
  it('separates INR, USD, and EUR totals and computes Win Rate = Won / (Won + Lost)', () => {
    const baseLead: Omit<SalesLead, 'id' | 'lead_code' | 'status'> = {
      name: 'Client',
      business_name: null,
      contact_no: '+91 9999999999',
      contact_no_normalized: '919999999999',
      email: 'c@example.com',
      whatsapp_no: null,
      whatsapp_same_as_contact: false,
      location: 'India',
      requirements: ['Website Development'],
      extra_details: null,
      linkedin_url: null,
      source: 'LinkedIn',
      owner_id: null,
      owner_name: 'Admin',
      next_follow_up_date: '2026-12-15',
      last_contact_date: null,
      last_activity_at: '2026-12-15T09:00:00+05:30',
      latest_quote_amount: null,
      latest_quote_currency: null,
      final_deal_value: null,
      final_deal_currency: null,
      won_contract_sent: false,
      won_payment_details_sent: false,
      won_first_invoice_sent: false,
      converted_client_id: null,
      lost_reason: null,
      lost_reason_note: null,
      created_by: null,
      created_at: '2026-12-10T09:00:00+05:30',
      updated_at: '2026-12-10T09:00:00+05:30',
    }

    const sampleLeads: SalesLead[] = [
      {
        ...baseLead,
        id: '1',
        lead_code: 'LD-0001',
        status: 'Won',
        final_deal_value: 150000,
        final_deal_currency: 'INR',
      },
      {
        ...baseLead,
        id: '2',
        lead_code: 'LD-0002',
        status: 'Won',
        final_deal_value: 2500,
        final_deal_currency: 'USD',
      },
      {
        ...baseLead,
        id: '3',
        lead_code: 'LD-0003',
        status: 'Won',
        final_deal_value: 1200,
        final_deal_currency: 'EUR',
      },
      {
        ...baseLead,
        id: '4',
        lead_code: 'LD-0004',
        status: 'Lost',
        latest_quote_amount: 90000,
        latest_quote_currency: 'INR',
        lost_reason: 'Price too high',
      },
    ]

    const report = computeSalesReport(sampleLeads, new Date('2026-12-15T12:00:00+05:30'))
    expect(report.wonCount).toBe(3)
    expect(report.lostCount).toBe(1)
    expect(report.winRate).toBe(75)
    expect(report.dealsByCurrency.INR.wonValue).toBe(150000)
    expect(report.dealsByCurrency.INR.lostValue).toBe(90000)
    expect(report.dealsByCurrency.USD.wonValue).toBe(2500)
    expect(report.dealsByCurrency.EUR.wonValue).toBe(1200)
    expect(report.lostReasons[0]).toEqual({
      reason: 'Price too high',
      count: 1,
      sharePercent: 100,
    })
  })
})

describe('Sales CRM — Website Webhook Security', () => {
  beforeEach(() => {
    process.env.SALES_WEBHOOK_SECRET = 'super-secret-webhook-key'
  })

  it('rejects requests with missing or invalid secret', async () => {
    const req = new Request('http://localhost/api/sales/leads/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Hacker',
        email: 'bad@example.com',
        location: 'Mumbai',
      }),
    })
    const res = await webhookPost(req)
    expect(res.status).toBe(401)
  })

  it('creates Website Form lead on valid secret and payload', async () => {
    const req = new Request('http://localhost/api/sales/leads/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer super-secret-webhook-key',
      },
      body: JSON.stringify({
        name: 'Aarav Mehta',
        businessName: 'Mehta Studio',
        contactNo: '+91 9876543210',
        email: 'aarav@mehtastudio.in',
        location: 'Mumbai, India',
        requirements: ['Website Development', 'SEO'],
      }),
    })
    const res = await webhookPost(req)
    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.leadCode).toBe('LD-0001')
  })
})

describe('Sales CRM — Auto-Create Client on Deal Won', () => {
  beforeEach(() => {
    mockCurrentUser = adminUser
    mockInsertedActivities.length = 0
    mockLeadRows.length = 0
    mockClientRows.length = 0
  })

  it('auto-creates a CLI-xxx client when a lead is marked Won and prevents duplicates on re-save', async () => {
    mockLeadRows.push({
      id: '22222222-2222-4222-8222-222222222222',
      lead_code: 'LD-0010',
      name: 'Rohan Kulkarni',
      business_name: 'Kulkarni Foods',
      contact_no: '+91 9876543210',
      email: 'rohan@kulkarnifoods.in',
      whatsapp_no: '+91 9876543210',
      location: 'Pune, India',
      status: 'Negotiation',
      converted_client_id: null,
      latest_quote_amount: 150000,
      latest_quote_currency: 'INR',
      final_deal_value: null,
      final_deal_currency: null,
    })

    const wonRes = await updateSalesLeadStatusAction({
      leadId: '22222222-2222-4222-8222-222222222222',
      status: 'Won',
      final_deal_value: 150000,
      final_deal_currency: 'INR',
    })

    expect(wonRes.success).toBe(true)
    expect(wonRes.clientCreated?.client_id_display).toBe('CLI-001')
    expect(wonRes.data?.converted_client_id).toBe('cli-uuid-1')
    expect(mockClientRows).toHaveLength(1)
    expect(
      mockInsertedActivities.some((a) =>
        String(a.title).includes('Client auto-created on Deal Won (CLI-001)')
      )
    ).toBe(true)

    // Re-saving Won lead must be idempotent (no duplicate client created)
    const repeatRes = await updateSalesLeadStatusAction({
      leadId: '22222222-2222-4222-8222-222222222222',
      status: 'Won',
      final_deal_value: 160000,
      final_deal_currency: 'INR',
    })
    expect(repeatRes.success).toBe(true)
    expect(repeatRes.clientCreated?.linkedExisting).toBe(true)
    expect(mockClientRows).toHaveLength(1)
  })

  it('links to an existing client by email instead of creating a duplicate', async () => {
    mockClientRows.push({
      id: 'cli-existing-1',
      client_id_display: 'CLI-009',
      name: 'Existing Studio',
      email: 'existing@studio.in',
      contact_number: '+91 9111111111',
    })
    mockLeadRows.push({
      id: '33333333-3333-4333-8333-333333333333',
      lead_code: 'LD-0011',
      name: 'Founder',
      business_name: 'Different Name',
      contact_no: '+91 9222222222',
      email: 'EXISTING@studio.in',
      location: 'Delhi, India',
      status: 'Quote Sent',
      converted_client_id: null,
    })

    const res = await updateSalesLeadStatusAction({
      leadId: '33333333-3333-4333-8333-333333333333',
      status: 'Won',
      final_deal_value: 95000,
      final_deal_currency: 'INR',
    })

    expect(res.success).toBe(true)
    expect(res.clientCreated?.id).toBe('cli-existing-1')
    expect(res.clientCreated?.client_id_display).toBe('CLI-009')
    expect(res.clientCreated?.linkedExisting).toBe(true)
    expect(mockClientRows).toHaveLength(1)
  })

  it('auto-creates client when a new lead is created directly with Won status', async () => {
    const res = await createSalesLeadAction({
      name: 'Direct Won Lead',
      business_name: 'Direct Won Co',
      contact_no: '+91 9811122233',
      email: 'direct@wonco.in',
      location: 'Bengaluru, India',
      requirements: ['SEO'],
      status: 'Won',
      final_deal_value: 120000,
      final_deal_currency: 'INR',
    })

    expect(res.success).toBe(true)
    expect(res.clientCreated?.client_id_display).toBe('CLI-001')
    expect(res.data?.converted_client_id).toBe('cli-uuid-1')
    expect(mockClientRows).toHaveLength(1)
  })
})
