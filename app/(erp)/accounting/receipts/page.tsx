import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import {
  getPaymentReceipts,
  getInvoices,
} from '@/lib/actions/accounting-documents'
import { getCompanySettings, getBankAccounts } from '@/lib/actions/accounting'
import { getClients } from '@/lib/actions/clients'
import { ReceiptsView } from '@/components/accounting/ReceiptsView'
import type { AccountingCompanySettings } from '@/types/accounting'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Payment Receipts | TripleS ERP',
  description: 'Manage money receipts, customer collections, invoice allocations, and advance vouchers',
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

export default async function ReceiptsPage() {
  await requireRole('/accounting')

  const [receiptsRes, companySettingsRes, invoicesRes, banksRes, clientsRes] = await Promise.all([
    getPaymentReceipts(),
    getCompanySettings(),
    getInvoices(),
    getBankAccounts(),
    getClients(),
  ])

  const initialReceipts = receiptsRes.data || []
  const companySettings = companySettingsRes.data || DEFAULT_COMPANY_SETTINGS
  const invoices = invoicesRes.data || []
  const bankAccounts = banksRes.data || []
  const existingClients = (clientsRes.data || []).map((c) => ({
    id: c.id,
    name: c.name,
    email: c.email || undefined,
    location: c.location || undefined,
    phone: c.contact_number || c.whatsapp_number || undefined,
  }))

  return (
    <ReceiptsView
      initialReceipts={initialReceipts}
      companySettings={companySettings}
      invoices={invoices}
      bankAccounts={bankAccounts}
      existingClients={existingClients}
    />
  )
}
