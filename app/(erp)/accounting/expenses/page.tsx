import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getExpenseRecords, getRecurringExpenses, getBankAccounts } from '@/lib/actions/accounting'
import { ExpenseList } from '@/components/accounting/ExpenseList'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Expenses & Subscriptions | TripleS ERP',
  description: 'Manage business expenditures, vendor disbursements, and recurring overheads',
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>
}) {
  await requireRole('/accounting')

  const resolvedParams = searchParams ? await searchParams : {}
  const activeTabParam = resolvedParams?.tab === 'recurring' ? 'recurring' : 'direct'

  const [expensesRes, recurringRes, banksRes] = await Promise.all([
    getExpenseRecords(),
    getRecurringExpenses(),
    getBankAccounts(),
  ])

  const initialExpenses = expensesRes.data || []
  const initialRules = recurringRes.data || []
  const bankAccounts = banksRes.data || []

  return (
    <ExpenseList
      initialExpenses={initialExpenses}
      initialRules={initialRules}
      bankAccounts={bankAccounts}
      defaultTab={activeTabParam}
    />
  )
}
