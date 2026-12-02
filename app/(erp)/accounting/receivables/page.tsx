import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getReceivables } from '@/lib/actions/accounting'
import { LedgerlyReceivablesView } from '@/components/accounting/ledgerly/LedgerlyReceivablesView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Receivables | TripleS ERP',
  description: 'Track overdue payments, manage grace periods, and resolve holds',
}

export default async function AccountingReceivablesPage() {
  await requireRole('/accounting')

  const res = await getReceivables()
  const initialReceivables = res.data || []

  return <LedgerlyReceivablesView initialReceivables={initialReceivables} />
}
