import { requireRole } from '@/lib/auth'
import { canAccessSales } from '@/config/rbac'
import { forbidden } from 'next/navigation'
import { getSalesLeadsAction, getSalesOwnersAction } from '@/lib/actions/sales'
import { SalesWorkspace } from '@/components/sales/SalesWorkspace'

export const metadata = {
  title: 'Sales CRM | TripleS ERP',
  description: 'Manage sales leads, follow-ups, quotes, and deal pipeline.',
}

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; filter?: string }>
}) {
  const user = await requireRole('/sales')
  if (!canAccessSales(user)) {
    forbidden()
  }

  const resolvedParams = await searchParams
  const initialView = resolvedParams?.view === 'board' ? 'board' : 'list'
  const rawFilter = resolvedParams?.filter
  const initialQuickFilter =
    rawFilter === 'overdue' || rawFilter === 'due_today' || rawFilter === 'stale'
      ? rawFilter
      : 'all'

  const [leadsRes, ownersRes] = await Promise.all([
    getSalesLeadsAction(),
    getSalesOwnersAction(),
  ])

  return (
    <SalesWorkspace
      initialLeads={leadsRes.data || []}
      owners={ownersRes.data || []}
      initialView={initialView}
      initialQuickFilter={initialQuickFilter}
    />
  )
}
