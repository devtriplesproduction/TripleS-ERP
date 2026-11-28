import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getJournalEntries, getLedgerAccounts } from '@/lib/actions/accounting'
import { JournalEntryList } from '@/components/accounting/JournalEntryList'

export const metadata: Metadata = {
  title: 'Journal Entries | TripleS ERP',
  description: 'Manage double-entry journal vouchers, adjustments, and ledger postings',
}

export default async function JournalEntriesPage() {
  await requireRole('/accounting')

  const [entriesRes, accountsRes] = await Promise.all([
    getJournalEntries(),
    getLedgerAccounts(),
  ])

  const initialEntries = entriesRes.data || []
  const ledgerAccounts = accountsRes.data || []

  return (
    <JournalEntryList
      initialEntries={initialEntries}
      ledgerAccounts={ledgerAccounts}
    />
  )
}
