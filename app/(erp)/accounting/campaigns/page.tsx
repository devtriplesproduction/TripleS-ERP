import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getCampaignsListAction } from '@/lib/actions/accounting-campaigns'
import { CampaignsOverviewClient } from '@/components/accounting/campaigns/CampaignsOverviewClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Campaign Expenses | TripleS ERP',
  description: 'Manage marketing and launch campaigns, budgets, and spending parameters',
}

export default async function AccountingCampaignsPage() {
  await requireRole('/accounting')

  const res = await getCampaignsListAction()
  const initialCampaigns = res.data?.campaigns || []
  const clients = res.data?.clients || []

  return <CampaignsOverviewClient initialCampaigns={initialCampaigns} clients={clients} />
}
