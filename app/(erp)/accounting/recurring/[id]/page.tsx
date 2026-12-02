import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { getRetainerContractById } from '@/lib/actions/accounting'
import { LedgerlyRecurringDetailView } from '@/components/accounting/ledgerly/LedgerlyRecurringDetailView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Retainer Contract Details | TripleS ERP',
  description: 'Manage retainer contract price versions and billing history',
}

export default async function AccountingRecurringDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireRole('/accounting')
  const { id } = await params

  const res = await getRetainerContractById(id)
  if (!res.success || !res.data) {
    notFound()
  }

  return <LedgerlyRecurringDetailView initialContract={res.data} />
}
