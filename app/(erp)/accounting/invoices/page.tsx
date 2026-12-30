import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getInvoices, getPaymentReceipts } from '@/lib/actions/accounting-documents'
import { getCompanySettings, getBankAccounts } from '@/lib/actions/accounting'
import { getTermsTemplatesAction } from '@/lib/actions/accounting-terms'
import { getClients } from '@/lib/actions/clients'
import { InvoicesView } from '@/components/accounting/InvoicesView'
import type { AccountingCompanySettings } from '@/types/accounting'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Invoices & Billing | TripleS ERP',
  description: 'Issue GST Tax Invoices, manage receivables, record payments, and track customer aging',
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

export default async function InvoicesPage() {
  await requireRole('/accounting')

  const [invoicesRes, receiptsRes, companySettingsRes, banksRes, clientsRes, termsRes] = await Promise.all([
    getInvoices(),
    getPaymentReceipts(),
    getCompanySettings(),
    getBankAccounts(),
    getClients(),
    getTermsTemplatesAction({ activeOnly: true }).catch(() => ({ success: false, data: [] })),
  ])

  const initialInvoices = invoicesRes.data || []
  const initialReceipts = receiptsRes.data || []
  const companySettings = companySettingsRes.data || DEFAULT_COMPANY_SETTINGS
  const bankAccounts = (banksRes.data || []).filter((b) => b.status === 'Active')
  const existingClients = (clientsRes.data || []).map((c) => ({
    id: c.id,
    name: c.name,
    email: c.email || undefined,
    location: c.location || undefined,
    phone: c.contact_number || c.whatsapp_number || undefined,
  }))

  return (
    <InvoicesView
      initialInvoices={initialInvoices}
      initialReceipts={initialReceipts}
      companySettings={companySettings}
      bankAccounts={bankAccounts}
      existingClients={existingClients}
      termsTemplates={termsRes.data || []}
    />
  )
}
