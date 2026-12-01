import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getLedgerlyDashboardPayloadAction } from '@/lib/actions/ledgerly-accounting'
import { LedgerlyDashboardView } from '@/components/accounting/ledgerly/LedgerlyDashboardView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Accounting Dashboard | TripleS ERP',
  description: 'Cashflow forecast, revenue, expenses, net profit, and financial schedule',
}

export default async function AccountingDashboardPage() {
  const user = await requireRole('/accounting')
  const res = await getLedgerlyDashboardPayloadAction()

  const initialData = res.data || {
    financials: { revenue: 0, expenses: 0, netProfit: 0, margin: 0 },
    performanceTrend: [],
    receivables: [],
    payables: [],
    recentTransactions: [],
    clients: [],
  }

  return <LedgerlyDashboardView initialData={initialData} userName={user?.employee_name || 'Founder'} />
}
