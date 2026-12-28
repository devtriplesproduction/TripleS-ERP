import { Metadata } from 'next'
import { format, startOfMonth, endOfMonth } from 'date-fns'
import { requireRole } from '@/lib/auth'
import { getExpenseRecords, getBankAccounts } from '@/lib/actions/accounting'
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

  const [expensesRes, banksRes] = await Promise.all([
    getExpenseRecords({ startDate, endDate }),
    getBankAccounts().catch(() => ({ success: false, data: [] })),
  ])
  const initialExpenses = expensesRes.data || []
  const bankAccounts = (banksRes.data || [])
    .filter((b: any) => b.status === 'Active')
    .map((b: any) => ({
      id: b.id,
      bank_name: b.bank_name,
      account_name: b.account_name,
    }))

  return <LedgerlyExpensesView initialExpenses={initialExpenses} bankAccounts={bankAccounts} />
}
