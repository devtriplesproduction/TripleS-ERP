import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getRetainerContracts } from '@/lib/actions/accounting'
import { getClients } from '@/lib/actions/clients'
import { LedgerlyRecurringIncomeView } from '@/components/accounting/ledgerly/LedgerlyRecurringIncomeView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Recurring Income | TripleS ERP',
  description: 'Manage long-term client retainer engagements and billing versions',
}

export default async function AccountingRecurringIncomePage() {
  await requireRole('/accounting')

  const [contractsRes, clientsRes] = await Promise.all([
    getRetainerContracts(),
    getClients().catch(() => ({ success: false, data: [] })),
  ])

  const initialContracts = contractsRes.data || []
  const clients = (clientsRes.data || []).map((c: any) => ({
    id: c.id,
    name: c.name,
  }))

  return <LedgerlyRecurringIncomeView initialContracts={initialContracts} clients={clients} />
}
