import { Metadata } from 'next'
import { format, startOfMonth, endOfMonth } from 'date-fns'
import { requireRole } from '@/lib/auth'
import { getExpenseRecords } from '@/lib/actions/accounting'
import { LedgerlyExpensesView } from '@/components/accounting/ledgerly/LedgerlyExpensesView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Expense Ledger | TripleS ERP',
  description: 'Track operational costs and expenses',
}

export default async function AccountingExpensesPage() {
  await requireRole('/accounting')

  const now = new Date()
  const startDate = format(startOfMonth(now), 'yyyy-MM-dd')
  const endDate = format(endOfMonth(now), 'yyyy-MM-dd')

  const expensesRes = await getExpenseRecords({ startDate, endDate })
  const initialExpenses = expensesRes.data || []

  return <LedgerlyExpensesView initialExpenses={initialExpenses} />
}
