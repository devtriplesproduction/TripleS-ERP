import { ALL_PROJECT_SERVICES } from '@/lib/constants/project-services'

export const SALES_REQUIREMENTS = Array.from(
  new Set([
    ...ALL_PROJECT_SERVICES,
    'Website Development',
    'Custom Software',
    'Video Production',
    'Branding and Design',
    'Social Media',
    'Full Service (One Roof)',
    'Other',
  ])
) as readonly string[]

export type SalesRequirement = string

export const SALES_SOURCES = [
  'LinkedIn',
  'Email',
  'Phone',
  'WhatsApp',
  'Google Meet',
  'In-person Meeting',
  'X',
  'Facebook',
  'Website Form',
  'Referral',
  'Other',
] as const

export type SalesSource = (typeof SALES_SOURCES)[number]

export const SALES_STATUSES = [
  'New',
  'Contacted',
  'Verified',
  'Meeting Done',
  'Quote Sent',
  'Negotiation',
  'Won',
  'Lost',
] as const

export type SalesStatus = (typeof SALES_STATUSES)[number]

export const OPEN_SALES_STATUSES: readonly SalesStatus[] = [
  'New',
  'Contacted',
  'Verified',
  'Meeting Done',
  'Quote Sent',
  'Negotiation',
]

export const SALES_CURRENCIES = ['INR', 'USD', 'EUR'] as const
export type SalesCurrency = (typeof SALES_CURRENCIES)[number]

export const SALES_LOST_REASONS = [
  'Price too high',
  'Chose another agency',
  'No budget',
  'No reply',
  'Not a good fit',
  'Other',
] as const

export type SalesLostReason = (typeof SALES_LOST_REASONS)[number]

export const SALES_ACTIVITY_TYPES = [
  'LEAD_CREATED',
  'NOTE',
  'CALL',
  'WHATSAPP',
  'LINKEDIN',
  'EMAIL_SENT',
  'EMAIL_RECEIVED',
  'MEETING_BOOKED',
  'MEETING_NOTES',
  'QUOTE_SENT',
  'QUOTE_REVISED',
  'STATUS_CHANGE',
  'WON_CHECKLIST',
  'DUPLICATE_OVERRIDE',
] as const

export type SalesActivityType = (typeof SALES_ACTIVITY_TYPES)[number]

export interface SalesLead {
  id: string
  lead_code: string
  name: string
  business_name: string | null
  contact_no: string | null
  contact_no_normalized: string | null
  email: string | null
  whatsapp_no: string | null
  whatsapp_same_as_contact: boolean
  location: string
  requirements: SalesRequirement[]
  extra_details: string | null
  linkedin_url: string | null
  source: SalesSource
  status: SalesStatus
  owner_id: string | null
  owner_name: string | null
  next_follow_up_date: string | null
  last_contact_date: string | null
  last_activity_at: string
  latest_quote_amount: number | null
  latest_quote_currency: SalesCurrency | null
  final_deal_value: number | null
  final_deal_currency: SalesCurrency | null
  won_contract_sent: boolean
  won_payment_details_sent: boolean
  won_first_invoice_sent: boolean
  converted_client_id: string | null
  converted_client_display?: string | null
  lost_reason: SalesLostReason | null
  lost_reason_note: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface SalesLeadQuote {
  id: string
  lead_id: string
  version_number: number
  amount: number
  currency: SalesCurrency
  quote_link: string | null
  file_path: string | null
  file_name: string | null
  notes: string | null
  created_by: string | null
  created_by_name: string | null
  created_at: string
}

export interface SalesLeadActivity {
  id: string
  lead_id: string
  activity_type: SalesActivityType
  title: string
  description: string | null
  metadata: Record<string, unknown>
  actor_id: string | null
  actor_name: string | null
  created_at: string
}

export interface SalesDuplicateMatch {
  id: string
  lead_code: string
  name: string
  business_name: string | null
  status: SalesStatus
  owner_name: string | null
  contact_no: string | null
  email: string | null
  matched_on: 'email' | 'phone' | 'both'
}

export interface SalesOwnerOption {
  id: string
  name: string
  email: string
  role: string
}

export interface SalesGmailMessage {
  id: string
  threadId: string
  subject: string
  from: string
  to: string
  date: string
  snippet: string
  bodyPreview: string
  direction: 'inbound' | 'outbound'
}

export interface SalesAutoClientInfo {
  id: string
  client_id_display: string
  name: string
  linkedExisting?: boolean
}

export interface SalesCurrencySummary {
  currency: SalesCurrency
  wonCount: number
  wonValue: number
  lostCount: number
  lostValue: number
  pipelineCount: number
  pipelineValue: number
}

export interface SalesReportData {
  totalLeads: number
  openLeads: number
  wonCount: number
  lostCount: number
  winRate: number
  leadsBySource: Array<{
    source: SalesSource
    count: number
    wonCount: number
    conversionRate: number
  }>
  leadsByStatus: Array<{
    status: SalesStatus
    count: number
  }>
  dealsByCurrency: Record<SalesCurrency, SalesCurrencySummary>
  lostReasons: Array<{
    reason: SalesLostReason
    count: number
    sharePercent: number
  }>
  followUpHealth: {
    dueTodayCount: number
    overdueCount: number
    staleCount: number
  }
}
