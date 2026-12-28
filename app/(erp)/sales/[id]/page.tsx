import { requireRole } from '@/lib/auth'
import { canAccessSales } from '@/config/rbac'
import { forbidden, notFound } from 'next/navigation'
import { getSalesLeadDetailAction, getSalesOwnersAction } from '@/lib/actions/sales'
import { SalesLeadDetailView } from '@/components/sales/SalesLeadDetailView'

export const metadata = {
  title: 'Lead Details | Sales CRM | TripleS ERP',
}

export default async function SalesLeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const user = await requireRole('/sales')
  if (!canAccessSales(user)) {
    forbidden()
  }

  const { id } = await params
  const [detailRes, ownersRes] = await Promise.all([
    getSalesLeadDetailAction(id),
    getSalesOwnersAction(),
  ])

  if (!detailRes.success || !detailRes.data) {
    notFound()
  }

  return (
    <SalesLeadDetailView
      initialLead={detailRes.data.lead}
      initialQuotes={detailRes.data.quotes}
      initialActivities={detailRes.data.activities}
      owners={ownersRes.data || []}
      googleStatus={detailRes.data.googleStatus}
      smtpFromEmail={detailRes.data.smtpFromEmail}
    />
  )
}
