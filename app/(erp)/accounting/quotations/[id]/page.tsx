import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { getQuotationById, getQuotations } from '@/lib/actions/accounting-documents'
import { getCompanySettings } from '@/lib/actions/accounting'
import { getClients } from '@/lib/actions/clients'
import { QuotationDetailView } from '@/components/accounting/QuotationDetailView'
import type { AccountingCompanySettings } from '@/types/accounting'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Commercial Quotation | TripleS ERP',
  description: 'View commercial quotation details, revision history, and PDF proposal',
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

interface QuotationDetailPageProps {
  params: Promise<{ id: string }>
}

export default async function QuotationDetailPage({ params }: QuotationDetailPageProps) {
  await requireRole('/accounting')
  const { id } = await params

  const [quotationRes, allQuotationsRes, companySettingsRes, clientsRes] = await Promise.all([
    getQuotationById(id),
    getQuotations(),
    getCompanySettings(),
    getClients(),
  ])

  const quotation = quotationRes.data
  if (!quotation) {
    notFound()
  }

  const baseNumber = quotation.quotation_number.replace(/-v\d+$/, '')
  const allVersions = (allQuotationsRes.data || [])
    .filter((q) => q.quotation_number.replace(/-v\d+$/, '') === baseNumber)
    .sort((a, b) => (b.version || 1) - (a.version || 1))

  const companySettings = companySettingsRes.data || DEFAULT_COMPANY_SETTINGS
  const existingClients = (clientsRes.data || []).map((c) => ({
    id: c.id,
    name: c.name,
    email: c.email || undefined,
    location: c.location || undefined,
  }))

  return (
    <QuotationDetailView
      initialQuotation={quotation}
      allVersions={allVersions.length > 0 ? allVersions : [quotation]}
      companySettings={companySettings}
      existingClients={existingClients}
    />
  )
}

