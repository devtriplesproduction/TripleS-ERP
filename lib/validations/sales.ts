import { z } from 'zod'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import {
  OPEN_SALES_STATUSES,
  SALES_CURRENCIES,
  SALES_LOST_REASONS,
  SALES_REQUIREMENTS,
  SALES_SOURCES,
  SALES_STATUSES,
  type SalesCurrency,
  type SalesLead,
  type SalesLostReason,
  type SalesReportData,
  type SalesSource,
  type SalesStatus,
} from '@/types/sales'

dayjs.extend(utc)
dayjs.extend(timezone)

export const SALES_TIMEZONE = 'Asia/Kolkata'

export function normalizePhoneDigits(phone?: string | null): string | null {
  if (!phone) return null
  const digits = phone.replace(/\D/g, '')
  return digits.length > 0 ? digits : null
}

/**
 * Returns the canonical phone matching key (last 10 digits when >= 10 digits,
 * or full digits when 6-9 digits) so "+91 98765 43210" and "9876543210" match.
 */
export function getPhoneMatchKey(phone?: string | null): string | null {
  const digits = normalizePhoneDigits(phone)
  if (!digits || digits.length < 6) return null
  return digits.length >= 10 ? digits.slice(-10) : digits
}

export function normalizeEmail(email?: string | null): string | null {
  if (!email) return null
  const trimmed = email.trim().toLowerCase()
  return trimmed.length > 0 ? trimmed : null
}

export function isOpenSalesStatus(status: SalesStatus): boolean {
  return OPEN_SALES_STATUSES.includes(status)
}

export function getTodayISTDateString(now: Date = new Date()): string {
  return dayjs(now).tz(SALES_TIMEZONE).format('YYYY-MM-DD')
}

export function isLeadStale(
  lead: Pick<SalesLead, 'status' | 'last_activity_at'>,
  now: Date = new Date()
): boolean {
  if (!isOpenSalesStatus(lead.status)) return false
  if (!lead.last_activity_at) return false
  const nowIst = dayjs(now).tz(SALES_TIMEZONE).startOf('day')
  const lastIst = dayjs(lead.last_activity_at).tz(SALES_TIMEZONE).startOf('day')
  return nowIst.diff(lastIst, 'day') >= 7
}

export function isFollowUpOverdue(
  lead: Pick<SalesLead, 'status' | 'next_follow_up_date'>,
  todayIST: string = getTodayISTDateString()
): boolean {
  if (!isOpenSalesStatus(lead.status) || !lead.next_follow_up_date) return false
  return lead.next_follow_up_date < todayIST
}

export function isFollowUpDueToday(
  lead: Pick<SalesLead, 'status' | 'next_follow_up_date'>,
  todayIST: string = getTodayISTDateString()
): boolean {
  if (!isOpenSalesStatus(lead.status) || !lead.next_follow_up_date) return false
  return lead.next_follow_up_date === todayIST
}

export function buildWhatsAppUrl(phone?: string | null): string | null {
  const digits = normalizePhoneDigits(phone)
  if (!digits || digits.length < 7) return null
  // If 10-digit Indian mobile without country code, prefix 91; otherwise use as-is
  const waDigits = digits.length === 10 ? `91${digits}` : digits
  return `https://wa.me/${waDigits}`
}

export function formatCurrencyAmount(amount: number, currency: SalesCurrency): string {
  const symbolMap: Record<SalesCurrency, string> = {
    INR: '₹',
    USD: '$',
    EUR: '€',
  }
  const locale = currency === 'INR' ? 'en-IN' : 'en-US'
  return `${symbolMap[currency]}${Number(amount || 0).toLocaleString(locale, {
    maximumFractionDigits: 2,
  })}`
}

const optionalTrimmedString = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))

const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')

export const salesLeadBaseSchema = z.object({
  name: z.string().trim().min(1, 'Lead name is required').max(150),
  business_name: optionalTrimmedString,
  contact_no: optionalTrimmedString,
  email: z
    .string()
    .trim()
    .email('Invalid email address')
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val && val.length > 0 ? val.toLowerCase() : null)),
  whatsapp_same_as_contact: z.boolean().default(false),
  whatsapp_no: optionalTrimmedString,
  location: z.string().trim().min(1, 'Location (City & Country) is required').max(150),
  requirements: z
    .array(z.enum(SALES_REQUIREMENTS))
    .min(1, 'Select at least one service requirement'),
  extra_details: optionalTrimmedString,
  linkedin_url: optionalTrimmedString,
  source: z.enum(SALES_SOURCES).default('Other'),
  status: z.enum(SALES_STATUSES).default('New'),
  owner_id: optionalTrimmedString,
  owner_name: optionalTrimmedString,
  next_follow_up_date: dateStringSchema.optional().nullable().or(z.literal('')).transform((v) => (v ? v : null)),
  latest_quote_amount: z.coerce.number().nonnegative().optional().nullable(),
  latest_quote_currency: z.enum(SALES_CURRENCIES).optional().nullable(),
  final_deal_value: z.coerce.number().nonnegative().optional().nullable(),
  final_deal_currency: z.enum(SALES_CURRENCIES).optional().nullable(),
  lost_reason: z.enum(SALES_LOST_REASONS).optional().nullable(),
  lost_reason_note: optionalTrimmedString,
  confirm_duplicate: z.boolean().optional().default(false),
})

export const createSalesLeadSchema = salesLeadBaseSchema.superRefine((data, ctx) => {
  if (!data.contact_no && !data.email) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'At least one of Contact No or Email is required',
      path: ['contact_no'],
    })
  }

  if (isOpenSalesStatus(data.status) && !data.next_follow_up_date) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Next follow-up date is mandatory for open leads',
      path: ['next_follow_up_date'],
    })
  }

  if (data.status === 'Lost') {
    if (!data.lost_reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Lost reason is required when marking a lead as Lost',
        path: ['lost_reason'],
      })
    } else if (data.lost_reason === 'Other' && !data.lost_reason_note) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please provide details when Lost reason is Other',
        path: ['lost_reason_note'],
      })
    }
  }
})

export const updateSalesLeadStatusSchema = z
  .object({
    leadId: z.string().uuid(),
    status: z.enum(SALES_STATUSES),
    next_follow_up_date: dateStringSchema.optional().nullable().or(z.literal('')).transform((v) => (v ? v : null)),
    final_deal_value: z.coerce.number().nonnegative().optional().nullable(),
    final_deal_currency: z.enum(SALES_CURRENCIES).optional().nullable(),
    lost_reason: z.enum(SALES_LOST_REASONS).optional().nullable(),
    lost_reason_note: optionalTrimmedString,
  })
  .superRefine((data, ctx) => {
    if (isOpenSalesStatus(data.status) && !data.next_follow_up_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Next follow-up date is mandatory for open leads',
        path: ['next_follow_up_date'],
      })
    }
    if (data.status === 'Lost') {
      if (!data.lost_reason) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Lost reason is required when marking a lead as Lost',
          path: ['lost_reason'],
        })
      } else if (data.lost_reason === 'Other' && !data.lost_reason_note) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Please provide a note when Lost reason is Other',
          path: ['lost_reason_note'],
        })
      }
    }
  })

export const addQuoteSchema = z.object({
  leadId: z.string().uuid(),
  amount: z.coerce.number().positive('Quote amount must be greater than 0'),
  currency: z.enum(SALES_CURRENCIES),
  quote_link: optionalTrimmedString,
  file_path: optionalTrimmedString,
  file_name: optionalTrimmedString,
  notes: optionalTrimmedString,
  next_follow_up_date: dateStringSchema.optional().nullable().or(z.literal('')).transform((v) => (v ? v : null)),
})

export const logActivitySchema = z.object({
  leadId: z.string().uuid(),
  activity_type: z.enum([
    'NOTE',
    'CALL',
    'WHATSAPP',
    'LINKEDIN',
    'EMAIL_SENT',
    'EMAIL_RECEIVED',
    'MEETING_NOTES',
  ]),
  title: z.string().trim().min(1).max(160),
  description: optionalTrimmedString,
  next_follow_up_date: dateStringSchema.optional().nullable().or(z.literal('')).transform((v) => (v ? v : null)),
  mark_contacted: z.boolean().optional().default(true),
})

export const webhookLeadSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(150),
    businessName: optionalTrimmedString,
    contactNo: optionalTrimmedString,
    email: z
      .string()
      .trim()
      .email('Invalid email')
      .optional()
      .nullable()
      .or(z.literal(''))
      .transform((val) => (val && val.length > 0 ? val.toLowerCase() : null)),
    location: z.string().trim().min(1, 'Location is required').max(150),
    requirements: z
      .array(z.enum(SALES_REQUIREMENTS))
      .min(1)
      .optional()
      .default(['Other']),
    extraDetails: optionalTrimmedString,
    source: z.enum(SALES_SOURCES).optional().default('Website Form'),
  })
  .superRefine((data, ctx) => {
    if (!data.contactNo && !data.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one of contactNo or email is required',
        path: ['contactNo'],
      })
    }
  })

/**
 * Pure aggregation helper for Sales Report metrics.
 * Strictly separates INR, USD, and EUR totals and computes Win Rate = Won / (Won + Lost).
 */
export function computeSalesReport(
  leads: SalesLead[],
  now: Date = new Date()
): SalesReportData {
  const todayIST = getTodayISTDateString(now)

  const dealsByCurrency: SalesReportData['dealsByCurrency'] = {
    INR: { currency: 'INR', wonCount: 0, wonValue: 0, lostCount: 0, lostValue: 0, pipelineCount: 0, pipelineValue: 0 },
    USD: { currency: 'USD', wonCount: 0, wonValue: 0, lostCount: 0, lostValue: 0, pipelineCount: 0, pipelineValue: 0 },
    EUR: { currency: 'EUR', wonCount: 0, wonValue: 0, lostCount: 0, lostValue: 0, pipelineCount: 0, pipelineValue: 0 },
  }

  const sourceMap = new Map<SalesSource, { count: number; wonCount: number }>()
  for (const src of SALES_SOURCES) {
    sourceMap.set(src, { count: 0, wonCount: 0 })
  }

  const statusMap = new Map<SalesStatus, number>()
  for (const st of SALES_STATUSES) {
    statusMap.set(st, 0)
  }

  const lostReasonMap = new Map<SalesLostReason, number>()
  for (const lr of SALES_LOST_REASONS) {
    lostReasonMap.set(lr, 0)
  }

  let openLeads = 0
  let wonCount = 0
  let lostCount = 0
  let dueTodayCount = 0
  let overdueCount = 0
  let staleCount = 0

  for (const lead of leads) {
    // Status count
    statusMap.set(lead.status, (statusMap.get(lead.status) || 0) + 1)

    // Source count
    const srcEntry = sourceMap.get(lead.source) || { count: 0, wonCount: 0 }
    srcEntry.count += 1
    if (lead.status === 'Won') {
      srcEntry.wonCount += 1
    }
    sourceMap.set(lead.source, srcEntry)

    if (lead.status === 'Won') {
      wonCount += 1
      const curr = lead.final_deal_currency || lead.latest_quote_currency
      const val = Number(lead.final_deal_value ?? lead.latest_quote_amount ?? 0)
      if (curr && dealsByCurrency[curr]) {
        dealsByCurrency[curr].wonCount += 1
        dealsByCurrency[curr].wonValue += Number.isFinite(val) ? val : 0
      }
    } else if (lead.status === 'Lost') {
      lostCount += 1
      const curr = lead.latest_quote_currency
      const val = Number(lead.latest_quote_amount ?? 0)
      if (curr && dealsByCurrency[curr]) {
        dealsByCurrency[curr].lostCount += 1
        dealsByCurrency[curr].lostValue += Number.isFinite(val) ? val : 0
      }
      if (lead.lost_reason) {
        lostReasonMap.set(lead.lost_reason, (lostReasonMap.get(lead.lost_reason) || 0) + 1)
      }
    } else {
      openLeads += 1
      if (lead.latest_quote_currency && dealsByCurrency[lead.latest_quote_currency]) {
        const val = Number(lead.latest_quote_amount ?? 0)
        dealsByCurrency[lead.latest_quote_currency].pipelineCount += 1
        dealsByCurrency[lead.latest_quote_currency].pipelineValue += Number.isFinite(val) ? val : 0
      }
      if (isFollowUpDueToday(lead, todayIST)) dueTodayCount += 1
      if (isFollowUpOverdue(lead, todayIST)) overdueCount += 1
      if (isLeadStale(lead, now)) staleCount += 1
    }
  }

  const closedTotal = wonCount + lostCount
  const winRate = closedTotal > 0 ? Math.round((wonCount / closedTotal) * 1000) / 10 : 0

  const leadsBySource = Array.from(sourceMap.entries())
    .map(([source, stats]) => ({
      source,
      count: stats.count,
      wonCount: stats.wonCount,
      conversionRate: stats.count > 0 ? Math.round((stats.wonCount / stats.count) * 1000) / 10 : 0,
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count)

  const leadsByStatus = SALES_STATUSES.map((status) => ({
    status,
    count: statusMap.get(status) || 0,
  }))

  const lostReasons = Array.from(lostReasonMap.entries())
    .map(([reason, count]) => ({
      reason,
      count,
      sharePercent: lostCount > 0 ? Math.round((count / lostCount) * 1000) / 10 : 0,
    }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count)

  return {
    totalLeads: leads.length,
    openLeads,
    wonCount,
    lostCount,
    winRate,
    leadsBySource,
    leadsByStatus,
    dealsByCurrency,
    lostReasons,
    followUpHealth: {
      dueTodayCount,
      overdueCount,
      staleCount,
    },
  }
}
