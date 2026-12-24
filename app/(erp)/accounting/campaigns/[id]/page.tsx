import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { getCampaignDetailAction } from '@/lib/actions/accounting-campaigns'
import { CampaignDetailClient } from '@/components/accounting/campaigns/CampaignDetailClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Campaign Details | TripleS ERP',
  description: 'Track campaign budget utilization and expense history',
}

export default async function AccountingCampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireRole('/accounting')
  const { id } = await params

  const res = await getCampaignDetailAction(id)
  if (!res.success || !res.data) {
    notFound()
  }

  return <CampaignDetailClient initialData={res.data} />
}
