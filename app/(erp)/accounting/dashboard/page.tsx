import { Metadata } from 'next'
import { forbidden } from 'next/navigation'
import { requireAuth, requireRole } from '@/lib/auth'
import { isDashboardViewBlocked } from '@/config/dashboard'
import { getAccountingDashboardData } from '@/lib/actions/accounting'
import { getInvoices, getQuotations } from '@/lib/actions/accounting-documents'
import { getClients } from '@/lib/actions/clients'
import { AccountingDashboardView } from '@/components/accounting/AccountingDashboardView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Accounting Dashboard | TripleS ERP',
  description: 'Financial intelligence, cash flows, and treasury overview',
}

export default async function AccountingDashboardPage() {
  const authUser = await requireAuth()
  if (isDashboardViewBlocked(authUser, 'ACCOUNTING')) {
    forbidden()
  }
  await requireRole('/accounting')

  const [dashboardRes, clientsRes, invoicesRes, quotationsRes] = await Promise.all([
    getAccountingDashboardData(),
    getClients(),
    getInvoices(),
    getQuotations(),
  ])

  const dashboardData = dashboardRes.data || {
    totalIncome: 0,
    totalExpenses: 0,
    netBalance: 0,
    bankAccountBalance: 0,
    activeBankAccountsCount: 0,
    pendingIncomeCount: 0,
    pendingExpensesCount: 0,
    recentTransactions: [],
    monthlyBreakdown: [],
    topExpenseCategories: [],
    topIncomeCategories: [],
    bankAccounts: [],
  }

  const existingClients = (clientsRes.data || []).map((c) => ({
    id: c.id,
    name: c.name,
  }))

  return (
    <AccountingDashboardView
      data={dashboardData}
      existingClients={existingClients}
      initialInvoices={invoicesRes.data || []}
      initialQuotations={quotationsRes.data || []}
    />
  )
}
