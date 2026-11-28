import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getTrialBalanceAction } from '@/lib/actions/accounting'
import { TrialBalanceView } from '@/components/accounting/TrialBalanceView'

export const metadata: Metadata = {
  title: 'Trial Balance | TripleS ERP',
  description: 'Double-entry trial balance verifying debit and credit equality across all ledger accounts',
}

export default async function TrialBalancePage() {
  await requireRole('/accounting')

  const res = await getTrialBalanceAction()
  const initialData = res.data || {
    items: [],
    total_debit: 0,
    total_credit: 0,
    is_balanced: true,
    as_of_date: new Date().toISOString().slice(0, 10),
  }

  return <TrialBalanceView initialData={initialData} />
}
