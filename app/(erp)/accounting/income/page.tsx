import { Metadata } from 'next'
import { format, startOfMonth, endOfMonth } from 'date-fns'
import { requireRole } from '@/lib/auth'
import { getIncomeRecords, getCompanySettings, getBankAccounts } from '@/lib/actions/accounting'
import { getPaymentReceipts } from '@/lib/actions/accounting-documents'
import { getLedgerlyServicesAction } from '@/lib/actions/ledgerly-accounting'
import { getClients } from '@/lib/actions/clients'
import { LedgerlyIncomeView } from '@/components/accounting/ledgerly/LedgerlyIncomeView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Income & Revenue | TripleS ERP',
  description: 'Manage revenue streams and income entries',
}

export default async function AccountingIncomePage() {
  await requireRole('/accounting')

  const now = new Date()
  const startDate = format(startOfMonth(now), 'yyyy-MM-dd')
  const endDate = format(endOfMonth(now), 'yyyy-MM-dd')

  const [incomeRes, clientsRes, receiptsRes, companySettingsRes, banksRes, servicesRes] = await Promise.all([
    getIncomeRecords({ startDate, endDate }),
    getClients().catch(() => ({ success: false, data: [] })),
    getPaymentReceipts().catch(() => ({ success: false, data: [] })),
    getCompanySettings().catch(() => ({ success: false, data: null })),
    getBankAccounts().catch(() => ({ success: false, data: [] })),
    getLedgerlyServicesAction().catch(() => ({ success: false, data: undefined })),
  ])

  const initialIncome = incomeRes.data || []
  const clients = (clientsRes.data || []).map((c: any) => ({
    id: c.id,
    name: c.name,
  }))
  const initialReceipts = receiptsRes.data || []
  const companySettings = companySettingsRes.data || undefined
  const bankAccounts = (banksRes.data || [])
    .filter((b: any) => b.status === 'Active')
    .map((b: any) => ({
      id: b.id,
      bank_name: b.bank_name,
      account_name: b.account_name,
    }))
  const services = servicesRes.data?.services || []

  return (
    <LedgerlyIncomeView
      initialIncome={initialIncome}
      clients={clients}
      initialReceipts={initialReceipts}
      companySettings={companySettings}
      bankAccounts={bankAccounts}
      services={services}
    />
  )
}
