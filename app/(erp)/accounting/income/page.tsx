import { Metadata } from 'next'
import { format, startOfMonth, endOfMonth } from 'date-fns'
import { requireRole } from '@/lib/auth'
import { getIncomeRecords } from '@/lib/actions/accounting'
import { getClients } from '@/lib/actions/clients'
import { LedgerlyIncomeView } from '@/components/accounting/ledgerly/LedgerlyIncomeView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Income | TripleS ERP',
  description: 'Manage revenue streams and income entries',
}

export default async function AccountingIncomePage() {
  await requireRole('/accounting')

  const now = new Date()
  const startDate = format(startOfMonth(now), 'yyyy-MM-dd')
  const endDate = format(endOfMonth(now), 'yyyy-MM-dd')

  const [incomeRes, clientsRes] = await Promise.all([
    getIncomeRecords({ startDate, endDate }),
    getClients().catch(() => ({ success: false, data: [] })),
  ])

  const initialIncome = incomeRes.data || []
  const clients = (clientsRes.data || []).map((c: any) => ({
    id: c.id,
    name: c.name,
  }))

  return <LedgerlyIncomeView initialIncome={initialIncome} clients={clients} />
}
