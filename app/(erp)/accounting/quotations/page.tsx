import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getQuotations } from '@/lib/actions/accounting-documents'
import { getCompanySettings } from '@/lib/actions/accounting'
import { getClients } from '@/lib/actions/clients'
import { QuotationsView } from '@/components/accounting/QuotationsView'
import type { AccountingCompanySettings } from '@/types/accounting'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Quotations & Estimates | TripleS ERP',
  description: 'Manage proposals, client estimates, version revisions, and invoice conversions',
}

const DEFAULT_COMPANY_SETTINGS: AccountingCompanySettings = {
  id: 'default-settings',
  company_name: 'Triple S Production',
  currency: 'INR',
  currency_symbol: '₹',
  financial_year_start: '04-01',
  financial_year_end: '03-31',
  state: '07-Delhi',
  updated_at: new Date().toISOString(),
}

export default async function QuotationsPage() {
  await requireRole('/accounting')

  const [quotationsRes, companySettingsRes, clientsRes] = await Promise.all([
    getQuotations(),
    getCompanySettings(),
    getClients(),
  ])

  const initialQuotations = quotationsRes.data || []
  const companySettings = companySettingsRes.data || DEFAULT_COMPANY_SETTINGS
  const existingClients = (clientsRes.data || []).map((c) => ({
    id: c.id,
    name: c.name,
    email: c.email || undefined,
    location: c.location || undefined,
    phone: c.contact_number || c.whatsapp_number || undefined,
  }))

  return (
    <QuotationsView
      initialQuotations={initialQuotations}
      companySettings={companySettings}
      existingClients={existingClients}
    />
  )
}
