import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import {
  getBalanceSheetAction,
  getProfitAndLossAction,
  getCashFlowStatementAction,
  getCompanySettings,
} from '@/lib/actions/accounting'
import { FinancialStatementsView } from '@/components/accounting/FinancialStatementsView'

export const metadata: Metadata = {
  title: 'Financial Statements | TripleS ERP',
  description: 'Balance Sheet, Profit & Loss Statement, and Cash Flow Statement',
}

export default async function FinancialStatementsPage() {
  await requireRole('/accounting')

  const [bsRes, plRes, cfRes, settingsRes] = await Promise.all([
    getBalanceSheetAction(),
    getProfitAndLossAction(),
    getCashFlowStatementAction(),
    getCompanySettings(),
  ])

  const initialBalanceSheet = bsRes.data || {
    as_of_date: new Date().toISOString().slice(0, 10),
    assets: [],
    liabilities: [],
    equity: [],
    total_assets: 0,
    total_liabilities: 0,
    total_equity: 0,
    total_liabilities_and_equity: 0,
    net_retained_earnings: 0,
    is_balanced: true,
  }

  const initialProfitAndLoss = plRes.data || {
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    revenue: [],
    expenses: [],
    total_revenue: 0,
    total_expenses: 0,
    net_profit_or_loss: 0,
  }

  const initialCashFlow = cfRes.data || {
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    operating_activities: { title: 'Operating Activities', items: [], net_amount: 0 },
    investing_activities: { title: 'Investing Activities', items: [], net_amount: 0 },
    financing_activities: { title: 'Financing Activities', items: [], net_amount: 0 },
    net_cash_flow: 0,
    opening_cash_balance: 0,
    closing_cash_balance: 0,
  }

  const closedThroughDate = settingsRes.data?.closed_through_date || null

  return (
    <FinancialStatementsView
      initialBalanceSheet={initialBalanceSheet}
      initialProfitAndLoss={initialProfitAndLoss}
      initialCashFlow={initialCashFlow}
      closedThroughDate={closedThroughDate}
    />
  )
}
