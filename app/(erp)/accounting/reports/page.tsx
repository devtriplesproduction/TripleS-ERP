import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getLedgerlyReportsDataAction } from '@/lib/actions/ledgerly-accounting'
import { LedgerlyReportsView } from '@/components/accounting/ledgerly/LedgerlyReportsView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Reports & Analytics | TripleS ERP',
  description: 'Financial statements, P&L breakdown, and deep-dive insights',
}

export default async function AccountingReportsPage() {
  await requireRole('/accounting')

  const res = await getLedgerlyReportsDataAction('12m')
  const initialData = res.data || {
    expenseData: [],
    profitData: [],
    rawIncome: [],
    rawExpenses: [],
    totalLiquidity: 0,
  }

  return <LedgerlyReportsView initialData={initialData} />
}
