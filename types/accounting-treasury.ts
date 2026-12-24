export type TreasuryTabKey = 'petty-cash' | 'loans' | 'investments'

// ============================================================================
// PART A — PETTY CASH
// ============================================================================

export type PettyCashFundStatus = 'ACTIVE' | 'INACTIVE'
export type PettyCashEntryType = 'TOPUP' | 'EXPENSE' | 'ADJUSTMENT'
export type PettyCashPaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER'

export const PETTY_CASH_ENTRY_TYPE_LABELS: Record<PettyCashEntryType, string> = {
  TOPUP: 'Top-Up',
  EXPENSE: 'Expense',
  ADJUSTMENT: 'Adjustment',
}

export const PETTY_CASH_PAYMENT_LABELS: Record<PettyCashPaymentMethod, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank Transfer',
}

export interface PettyCashFund {
  id: string
  name: string
  custodian_id: string | null
  custodian_name: string | null
  opening_balance: number
  imprest_limit: number
  status: PettyCashFundStatus
  created_by: string
  created_at: string
  updated_at: string
}

export interface PettyCashFundWithStats extends PettyCashFund {
  current_balance: number
  total_topups: number
  total_expenses: number
  entry_count: number
}

export interface PettyCashEntry {
  id: string
  fund_id: string
  fund_name?: string
  entry_type: PettyCashEntryType
  entry_date: string
  category: string
  description: string
  recipient_name: string | null
  voucher_number: string | null
  payment_method: PettyCashPaymentMethod
  amount: number
  notes: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface PettyCashPayload {
  funds: PettyCashFundWithStats[]
  entries: PettyCashEntry[]
  custodians: Array<{ id: string; name: string }>
  kpis: {
    totalCashBalance: number
    monthlyTopUps: number
    monthlyExpenses: number
    activeFundsCount: number
  }
}

// ============================================================================
// PART B — LOAN MANAGEMENT
// ============================================================================

export type LoanDirection = 'BORROWED' | 'LENT'
export type LoanType =
  | 'TERM_LOAN'
  | 'VEHICLE'
  | 'EQUIPMENT'
  | 'WORKING_CAPITAL'
  | 'PERSONAL'
  | 'OTHER'
export type LoanInterestType = 'REDUCING' | 'FLAT'
export type LoanStatus = 'ACTIVE' | 'CLOSED' | 'DEFAULTED'

export const LOAN_TYPE_LABELS: Record<LoanType, string> = {
  TERM_LOAN: 'Term Loan',
  VEHICLE: 'Vehicle Loan',
  EQUIPMENT: 'Equipment Loan',
  WORKING_CAPITAL: 'Working Capital',
  PERSONAL: 'Personal / Director',
  OTHER: 'Other',
}

export const LOAN_DIRECTION_LABELS: Record<LoanDirection, string> = {
  BORROWED: 'Loan Taken (Liability)',
  LENT: 'Loan Given (Receivable)',
}

export interface AccountingLoan {
  id: string
  loan_name: string
  lender_or_party: string
  loan_direction: LoanDirection
  loan_type: LoanType
  principal_amount: number
  interest_rate_annual: number
  interest_type: LoanInterestType
  tenure_months: number
  emi_amount: number
  start_date: string
  next_due_date: string | null
  payment_account: string | null
  status: LoanStatus
  notes: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface LoanRepayment {
  id: string
  loan_id: string
  installment_number: number
  payment_date: string
  amount_paid: number
  principal_component: number
  interest_component: number
  payment_method: string
  reference_number: string | null
  notes: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface LoanWithStats extends AccountingLoan {
  principal_repaid: number
  interest_paid: number
  total_paid: number
  outstanding_principal: number
  progress_percent: number
  repayments_count: number
}

export interface LoansPayload {
  loans: LoanWithStats[]
  repayments: LoanRepayment[]
  kpis: {
    totalOutstandingPrincipal: number
    monthlyEmiCommitment: number
    totalPrincipalRepaid: number
    totalInterestPaid: number
  }
}

// ============================================================================
// PART C — INVESTMENTS
// ============================================================================

export type InvestmentType =
  | 'FD'
  | 'MUTUAL_FUND'
  | 'EQUITY'
  | 'GOLD'
  | 'BONDS'
  | 'REAL_ESTATE'
  | 'EQUIPMENT_ASSET'
  | 'OTHER'
export type InvestmentStatus = 'ACTIVE' | 'MATURED' | 'REDEEMED'
export type InvestmentTxType =
  | 'BUY'
  | 'ADD_CAPITAL'
  | 'DIVIDEND_INTEREST'
  | 'VALUATION_UPDATE'
  | 'REDEEM'

export const INVESTMENT_TYPE_LABELS: Record<InvestmentType, string> = {
  FD: 'Fixed Deposit (FD)',
  MUTUAL_FUND: 'Mutual Fund',
  EQUITY: 'Equity / Stocks',
  GOLD: 'Gold',
  BONDS: 'Bonds',
  REAL_ESTATE: 'Real Estate',
  EQUIPMENT_ASSET: 'Equipment Asset',
  OTHER: 'Other',
}

export const INVESTMENT_TX_TYPE_LABELS: Record<InvestmentTxType, string> = {
  BUY: 'Initial Buy',
  ADD_CAPITAL: 'Add Capital / SIP',
  DIVIDEND_INTEREST: 'Dividend / Interest',
  VALUATION_UPDATE: 'Valuation Update',
  REDEEM: 'Redeem / Withdraw',
}

export interface AccountingInvestment {
  id: string
  name: string
  investment_type: InvestmentType
  platform_or_institution: string
  folio_or_account_no: string | null
  invested_amount: number
  current_value: number
  expected_return_rate: number
  start_date: string
  maturity_date: string | null
  status: InvestmentStatus
  notes: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface InvestmentTransaction {
  id: string
  investment_id: string
  tx_type: InvestmentTxType
  tx_date: string
  amount: number
  notes: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface InvestmentWithStats extends AccountingInvestment {
  gain_loss: number
  gain_loss_percent: number
  dividend_interest_earned: number
  tx_count: number
}

export interface InvestmentsPayload {
  investments: InvestmentWithStats[]
  transactions: InvestmentTransaction[]
  kpis: {
    totalInvestedCapital: number
    currentPortfolioValue: number
    totalGainLoss: number
    totalGainLossPercent: number
    totalDividendsInterest: number
  }
}
