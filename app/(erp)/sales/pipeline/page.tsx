import { requireRole } from '@/lib/auth'
import { canAccessSales } from '@/config/rbac'
import { forbidden } from 'next/navigation'
import { getSalesLeadsAction, getSalesOwnersAction } from '@/lib/actions/sales'
import { SalesWorkspace } from '@/components/sales/SalesWorkspace'

export const metadata = {
  title: 'Leads & Pipeline | Sales CRM | TripleS ERP',
  description: 'Visual Kanban pipeline board for sales leads.',
}

export default async function SalesPipelinePage() {
  const user = await requireRole('/sales/pipeline')
  if (!canAccessSales(user)) {
    forbidden()
  }

  const [leadsRes, ownersRes] = await Promise.all([
    getSalesLeadsAction(),
    getSalesOwnersAction(),
  ])

  return (
    <SalesWorkspace
      initialLeads={leadsRes.data || []}
      owners={ownersRes.data || []}
      initialView="board"
      showOverview={false}
      pageTitle="Leads & Pipeline"
    />
  )
}
