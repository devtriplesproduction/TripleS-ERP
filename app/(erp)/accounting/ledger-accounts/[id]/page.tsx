import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { getLedgerAccountTransactionsAction } from '@/lib/actions/accounting'
import { LedgerAccountDetailView } from '@/components/accounting/LedgerAccountDetailView'

export const metadata: Metadata = {
  title: 'Ledger Account Details | TripleS ERP',
  description: 'Chronological running statement and transactions for ledger account',
}

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function LedgerAccountDetailPage({ params }: PageProps) {
  await requireRole('/accounting')

  const { id } = await params
  const res = await getLedgerAccountTransactionsAction(id)

  if (!res.success || !res.data) {
    notFound()
  }

  return <LedgerAccountDetailView initialData={res.data} />
}
