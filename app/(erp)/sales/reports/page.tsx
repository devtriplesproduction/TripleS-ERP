import { requireRole } from '@/lib/auth'
import { canAccessSales } from '@/config/rbac'
import { forbidden } from 'next/navigation'
import { getSalesOwnersAction, getSalesReportDataAction } from '@/lib/actions/sales'
import { SalesReportsView } from '@/components/sales/SalesReportsView'

export const metadata = {
  title: 'Sales Reports | TripleS ERP',
  description: 'Sales conversion, currency-separated revenue, and follow-up health reports.',
}

export default async function SalesReportsPage() {
  const user = await requireRole('/sales/reports')
  if (!canAccessSales(user)) {
    forbidden()
  }

  const [reportRes, ownersRes] = await Promise.all([
    getSalesReportDataAction(),
    getSalesOwnersAction(),
  ])

  const fallbackReport = {
    totalLeads: 0,
    openLeads: 0,
    wonCount: 0,
    lostCount: 0,
    winRate: 0,
    leadsBySource: [],
    leadsByStatus: [],
    dealsByCurrency: {
      INR: { currency: 'INR' as const, wonCount: 0, wonValue: 0, lostCount: 0, lostValue: 0, pipelineCount: 0, pipelineValue: 0 },
      USD: { currency: 'USD' as const, wonCount: 0, wonValue: 0, lostCount: 0, lostValue: 0, pipelineCount: 0, pipelineValue: 0 },
      EUR: { currency: 'EUR' as const, wonCount: 0, wonValue: 0, lostCount: 0, lostValue: 0, pipelineCount: 0, pipelineValue: 0 },
    },
    lostReasons: [],
    followUpHealth: { dueTodayCount: 0, overdueCount: 0, staleCount: 0 },
  }

  return (
    <SalesReportsView
      initialReport={reportRes.data?.report || fallbackReport}
      initialLeads={reportRes.data?.leads || []}
      initialQuotes={reportRes.data?.quotes || []}
      owners={ownersRes.data || []}
    />
  )
}
