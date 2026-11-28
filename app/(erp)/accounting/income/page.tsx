import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getIncomeRecords, getRetainerContracts, getBankAccounts } from '@/lib/actions/accounting'
import { getClients } from '@/lib/actions/clients'
import { IncomeList } from '@/components/accounting/IncomeList'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Income & Retainers | TripleS ERP',
  description: 'Manage incoming client payments, customer billings, and recurring retainers',
}

export default async function IncomePage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>
}) {
  await requireRole('/accounting')

  const resolvedParams = searchParams ? await searchParams : {}
  const activeTabParam = resolvedParams?.tab === 'recurring' ? 'recurring' : 'direct'

  const [incomeRes, retainersRes, banksRes, clientsRes] = await Promise.all([
    getIncomeRecords(),
    getRetainerContracts(),
    getBankAccounts(),
    getClients(),
  ])

  const initialIncome = incomeRes.data || []
  const initialRetainers = retainersRes.data || []
  const bankAccounts = banksRes.data || []
  const existingClients = (clientsRes.data || []).map((c) => ({
    id: c.id,
    name: c.name,
  }))

  return (
    <IncomeList
      initialIncome={initialIncome}
      initialRetainers={initialRetainers}
      bankAccounts={bankAccounts}
      existingClients={existingClients}
      defaultTab={activeTabParam}
    />
  )
}
