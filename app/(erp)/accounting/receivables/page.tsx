import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getReceivables, getIncomeRecords } from '@/lib/actions/accounting'
import { LedgerlyReceivablesView } from '@/components/accounting/ledgerly/LedgerlyReceivablesView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Receivables & Dues | TripleS ERP',
  description: 'Track overdue payments, manage grace periods, and resolve holds',
}

export default async function AccountingReceivablesPage() {
  await requireRole('/accounting')

  const [res, incRes] = await Promise.all([getReceivables(), getIncomeRecords()])
  const initialReceivables = res.data || []
  const initialPendingIncome = (incRes.data || []).filter(
    (item) => item.status === 'Pending' || item.cheque_status === 'Pending'
  )

  return (
    <LedgerlyReceivablesView
      initialReceivables={initialReceivables}
      initialPendingIncome={initialPendingIncome}
    />
  )
}
