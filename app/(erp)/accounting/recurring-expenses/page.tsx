import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getRecurringExpenses } from '@/lib/actions/accounting'
import { LedgerlyRecurringExpensesView } from '@/components/accounting/ledgerly/LedgerlyRecurringExpensesView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Recurring Expenses | TripleS ERP',
  description: 'Manage fixed monthly obligations and recurring expense rules',
}

export default async function AccountingRecurringExpensesPage() {
  await requireRole('/accounting')

  const res = await getRecurringExpenses()
  const initialRules = res.data || []

  return <LedgerlyRecurringExpensesView initialRules={initialRules} />
}
