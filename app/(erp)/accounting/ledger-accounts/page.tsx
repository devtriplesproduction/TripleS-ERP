import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getLedgerAccounts } from '@/lib/actions/accounting'
import { LedgerAccountList } from '@/components/accounting/LedgerAccountList'

export const metadata: Metadata = {
  title: 'Chart of Accounts | TripleS ERP',
  description: 'Manage master ledger accounts, double-entry classification and live balances',
}

export default async function LedgerAccountsPage() {
  await requireRole('/accounting')

  const accountsRes = await getLedgerAccounts()
  const initialAccounts = accountsRes.data || []

  return <LedgerAccountList initialAccounts={initialAccounts} />
}
