import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getAccountingReportsData } from '@/lib/actions/accounting'
import { ReportsView } from '@/components/accounting/ReportsView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Reports & Analytics | TripleS ERP',
  description: 'Financial statements, P&L breakdown, and deep-dive insights.',
}

export default async function ReportsPage() {
  await requireRole('/accounting')

  const res = await getAccountingReportsData('Current Financial Year')
  const metrics = res.data!

  return <ReportsView metrics={metrics} />
}

