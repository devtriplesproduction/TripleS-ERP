import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getPettyCashDataAction } from '@/lib/actions/accounting-petty-cash'
import { getLoansDataAction } from '@/lib/actions/accounting-loans'
import { getInvestmentsDataAction } from '@/lib/actions/accounting-investments'
import { TreasuryHubClient } from '@/components/accounting/treasury/TreasuryHubClient'
import type {
  InvestmentsPayload,
  LoansPayload,
  PettyCashPayload,
  TreasuryTabKey,
} from '@/types/accounting-treasury'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Treasury & Capital | TripleS ERP',
  description: 'Manage petty cash, loan EMIs, and company investments',
}

const EMPTY_PETTY_CASH: PettyCashPayload = {
  funds: [],
  entries: [],
  custodians: [],
  kpis: {
    totalCashBalance: 0,
    monthlyTopUps: 0,
    monthlyExpenses: 0,
    activeFundsCount: 0,
  },
}

const EMPTY_LOANS: LoansPayload = {
  loans: [],
  repayments: [],
  kpis: {
    totalOutstandingPrincipal: 0,
    monthlyEmiCommitment: 0,
    totalPrincipalRepaid: 0,
    totalInterestPaid: 0,
  },
}

const EMPTY_INVESTMENTS: InvestmentsPayload = {
  investments: [],
  transactions: [],
  kpis: {
    totalInvestedCapital: 0,
    currentPortfolioValue: 0,
    totalGainLoss: 0,
    totalGainLossPercent: 0,
    totalDividendsInterest: 0,
  },
}

export default async function AccountingTreasuryPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  await requireRole('/accounting')
  const params = await searchParams
  const rawTab = params.tab
  const initialTab: TreasuryTabKey =
    rawTab === 'loans' || rawTab === 'investments' ? rawTab : 'petty-cash'

  const [pettyCashRes, loansRes, investmentsRes] = await Promise.all([
    getPettyCashDataAction(),
    getLoansDataAction(),
    getInvestmentsDataAction(),
  ])

  return (
    <TreasuryHubClient
      initialTab={initialTab}
      initialPettyCash={pettyCashRes.data || EMPTY_PETTY_CASH}
      initialLoans={loansRes.data || EMPTY_LOANS}
      initialInvestments={investmentsRes.data || EMPTY_INVESTMENTS}
    />
  )
}
