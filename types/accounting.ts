export type BankAccountType = 'Savings' | 'Current' | 'Cash' | 'Credit Card' | 'Overdraft' | 'Other'
export type BankAccountStatus = 'Active' | 'Inactive'

export interface BankAccount {
  id: string
  account_name: string
  bank_name: string
  account_number: string
  account_type: BankAccountType
  ifsc_code?: string | null
  branch?: string | null
  opening_balance: number
  current_balance: number
  status: BankAccountStatus
  created_by?: string | null
  created_at: string
  updated_at: string
}

export interface CreateBankAccountInput {
  account_name: string
  bank_name: string
  account_number: string
  account_type: BankAccountType
  ifsc_code?: string | null
  branch?: string | null
  opening_balance: number
  status?: BankAccountStatus
}

export interface UpdateBankAccountInput extends Partial<CreateBankAccountInput> {
  id: string
}

export type IncomeStatus = 'Received' | 'Pending' | 'Partially Received' | 'Cancelled'
export type ExpenseStatus = 'Paid' | 'Pending' | 'Partially Paid' | 'Cancelled'

export type PaymentMethod =
  | 'Cash'
  | 'UPI'
  | 'Credit Card'
  | 'Debit Card'
  | 'Bank Transfer'
  | 'Cheque'

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'UPI',
  'Credit Card',
  'Debit Card',
  'Bank Transfer',
  'Cheque',
]

export type ChequeStatus = 'Pending' | 'Cleared' | 'Bounced'
export const CHEQUE_STATUSES: ChequeStatus[] = ['Pending', 'Cleared', 'Bounced']


export type TaxType =
  | 'No Tax'
  | 'GST 5%'
  | 'GST 12%'
  | 'GST 18%'
  | 'GST 28%'
  | 'Custom Tax'

export const TAX_TYPES: TaxType[] = [
  'No Tax',
  'GST 5%',
  'GST 12%',
  'GST 18%',
  'GST 28%',
  'Custom Tax',
]

export const TAX_RATES: Record<TaxType, number> = {
  'No Tax': 0,
  'GST 5%': 5,
  'GST 12%': 12,
  'GST 18%': 18,
  'GST 28%': 28,
  'Custom Tax': 0,
}

export const INCOME_CATEGORIES = [
  'Digital Marketing Services',
  'Social Media Marketing',
  'SEO Services',
  'Google Ads / PPC',
  'Meta Ads Management',
  'Content Marketing',
  'Website Development',
  'Graphic Design',
  'Video / Creative Services',
  'Consulting',
  'Retainer Services',
  'Other Income',
] as const

export type IncomeCategory = typeof INCOME_CATEGORIES[number] | string

export const EXPENSE_CATEGORIES = [
  'Office Rent',
  'Employee Salaries',
  'Software & Subscriptions',
  'Advertising & Marketing',
  'Google Ads',
  'Meta Ads',
  'Hosting & Domain',
  'Internet & Telephone',
  'Travel & Transportation',
  'Office Supplies',
  'Professional Services',
  'Equipment',
  'Utilities',
  'Other Expenses',
] as const

export type ExpenseCategory = typeof EXPENSE_CATEGORIES[number] | string

// ==========================================
// Project-Wise & In-House Scopes & Taxonomies
// ==========================================
export type ExpenseScope = 'IN_HOUSE_OVERHEAD' | 'PROJECT_DIRECT' | 'CLIENT_BILLABLE'
export const EXPENSE_SCOPES: ExpenseScope[] = ['IN_HOUSE_OVERHEAD', 'PROJECT_DIRECT', 'CLIENT_BILLABLE']

export type IncomeScope = 'PROJECT_SERVICE' | 'RETAINER' | 'IN_HOUSE_OTHER'
export const INCOME_SCOPES: IncomeScope[] = ['PROJECT_SERVICE', 'RETAINER', 'IN_HOUSE_OTHER']

export type IncomeNature = 'OPERATING' | 'NON_OPERATING'
export const INCOME_NATURES: IncomeNature[] = ['OPERATING', 'NON_OPERATING']

export const IN_HOUSE_INCOME_CATEGORIES = [
  'Interest Income',
  'Tax Refund',
  'Asset Disposal',
  'Scrap Sale',
  'Rebate / Discount',
  'Investment Returns',
  'Miscellaneous In-House Income',
] as const

export type InHouseIncomeCategory = typeof IN_HOUSE_INCOME_CATEGORIES[number] | string

// ==========================================
// Vendors & Cost Centers
// ==========================================
export interface Vendor {
  id: string
  name: string
  gstin?: string | null
  pan?: string | null
  contact_email?: string | null
  contact_phone?: string | null
  payment_terms?: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface CreateVendorInput {
  name: string
  gstin?: string | null
  pan?: string | null
  contact_email?: string | null
  contact_phone?: string | null
  payment_terms?: string | null
  is_active?: boolean
}

export interface UpdateVendorInput extends Partial<CreateVendorInput> {
  id: string
}

export interface CostCenter {
  id: string
  code: string
  name: string
  department?: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface CreateCostCenterInput {
  code: string
  name: string
  department?: string | null
  is_active?: boolean
}

export interface UpdateCostCenterInput extends Partial<CreateCostCenterInput> {
  id: string
}

export interface ProjectFinancialSummary {
  project_id: string
  allocated_budget: number
  budget_currency: string
  total_expenses: number
  paid_expenses: number
  pending_expenses: number
  total_invoiced: number
  total_received: number
  outstanding_receivable: number
  net_profit: number
  margin_pct: number
  budget_utilization_pct: number
  budget_remaining: number
}

export interface ProjectExpenseByCategory {
  category: string
  actual_spent: number
  expense_count: number
}

export interface IncomeRecord {
  id: string
  income_number: string
  income_date: string
  client_id?: string | null
  customer_name?: string | null
  campaign_project?: string | null
  project_id?: string | null
  project_name?: string | null
  income_scope?: IncomeScope
  income_nature?: IncomeNature
  needs_project_review?: boolean
  invoice_number?: string | null
  invoice_id?: string | null
  description?: string | null
  category: string
  amount: number // Subtotal
  tax_type: TaxType
  tax_rate: number
  tax_amount: number
  total_amount: number
  payment_method: PaymentMethod
  payment_reference?: string | null
  payment_date?: string | null
  // Dynamic Payment Fields
  upi_id?: string | null
  card_holder_name?: string | null
  card_last4?: string | null
  bank_name?: string | null
  account_name?: string | null
  cheque_number?: string | null
  cheque_date?: string | null
  cheque_status?: ChequeStatus | null
  bank_account_id?: string | null
  bank_account_name?: string | null
  notes?: string | null
  attachment_url?: string | null
  status: IncomeStatus
  received_amount: number
  pending_amount: number
  created_by?: string | null
  created_at: string
  updated_at: string
}

export interface CreateIncomeInput {
  income_number?: string
  income_date: string
  client_id?: string | null
  customer_name?: string | null
  campaign_project?: string | null
  project_id?: string | null
  project_name?: string | null
  income_scope?: IncomeScope
  income_nature?: IncomeNature
  needs_project_review?: boolean
  invoice_number?: string | null
  invoice_id?: string | null
  description?: string | null
  category: string
  amount: number // Subtotal
  tax_type?: TaxType
  tax_rate?: number
  tax_amount?: number
  total_amount?: number
  payment_method: PaymentMethod
  payment_reference?: string | null
  payment_date?: string | null
  // Dynamic Payment Fields
  upi_id?: string | null
  card_holder_name?: string | null
  card_last4?: string | null
  bank_name?: string | null
  account_name?: string | null
  cheque_number?: string | null
  cheque_date?: string | null
  cheque_status?: ChequeStatus | null
  bank_account_id?: string | null
  notes?: string | null
  attachment_url?: string | null
  status?: IncomeStatus
  received_amount?: number
  pending_amount?: number
}

export interface UpdateIncomeInput extends Partial<CreateIncomeInput> {
  id: string
}

export interface ExpenseRecord {
  id: string
  expense_number: string
  expense_date: string
  due_date?: string | null
  category: string
  vendor_payee: string
  vendor_id?: string | null
  vendor_name?: string | null
  cost_center_id?: string | null
  cost_center_name?: string | null
  project_id?: string | null
  project_name?: string | null
  expense_scope?: ExpenseScope
  needs_project_review?: boolean
  campaign_project?: string | null
  invoice_number?: string | null
  description?: string | null
  amount: number // Subtotal
  tax_type: TaxType
  tax_rate: number
  tax_amount: number
  total_amount: number
  payment_method: PaymentMethod
  payment_reference?: string | null
  payment_date?: string | null
  // Dynamic Payment Fields
  upi_id?: string | null
  card_holder_name?: string | null
  card_last4?: string | null
  bank_name?: string | null
  account_name?: string | null
  cheque_number?: string | null
  cheque_date?: string | null
  cheque_status?: ChequeStatus | null
  bank_account_id?: string | null
  bank_account_name?: string | null
  notes?: string | null
  attachment_url?: string | null
  status: ExpenseStatus
  paid_amount: number
  pending_amount: number
  created_by?: string | null
  created_at: string
  updated_at: string
}

export interface CreateExpenseInput {
  expense_number?: string
  expense_date: string
  due_date?: string | null
  category?: string
  vendor_payee: string
  vendor_id?: string | null
  vendor_name?: string | null
  cost_center_id?: string | null
  cost_center_name?: string | null
  project_id?: string | null
  project_name?: string | null
  expense_scope?: ExpenseScope
  needs_project_review?: boolean
  campaign_project?: string | null
  invoice_number?: string | null
  description?: string | null
  amount: number // Subtotal
  tax_type?: TaxType
  tax_rate?: number
  tax_amount?: number
  total_amount?: number
  payment_method: PaymentMethod
  payment_reference?: string | null
  payment_date?: string | null
  // Dynamic Payment Fields
  upi_id?: string | null
  card_holder_name?: string | null
  card_last4?: string | null
  bank_name?: string | null
  account_name?: string | null
  cheque_number?: string | null
  cheque_date?: string | null
  cheque_status?: ChequeStatus | null
  bank_account_id?: string | null
  notes?: string | null
  attachment_url?: string | null
  status?: ExpenseStatus
  paid_amount?: number
  pending_amount?: number
}

export interface UpdateExpenseInput extends Partial<CreateExpenseInput> {
  id: string
}

export type LedgerTransactionType = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'ADJUSTMENT'

export interface LedgerTransaction {
  id: string
  transaction_date: string
  reference_number: string
  transaction_type: LedgerTransactionType
  source_id?: string | null
  description: string
  account_id?: string | null
  account_name: string
  debit: number
  credit: number
  balance: number
  status?: string | null
  amount?: number
  project_id?: string | null
  cost_center_id?: string | null
  created_by?: string | null
  created_at: string
}

export interface CreateLedgerEntryInput {
  transaction_date: string
  reference_number: string
  transaction_type: LedgerTransactionType
  source_id?: string | null
  description: string
  account_id?: string | null
  account_name: string
  debit: number
  credit: number
  project_id?: string | null
  cost_center_id?: string | null
}

export interface AccountingCompanySettings {
  id: string
  company_name: string
  business_type?: string | null
  gstin?: string | null
  tax_gst_number?: string | null
  pan_number?: string | null
  address_line?: string | null
  city?: string | null
  state?: string | null
  zip_code?: string | null
  company_address?: string | null
  telephone?: string | null
  mobile_number?: string | null
  contact_phone?: string | null
  email?: string | null
  contact_email?: string | null
  website?: string | null
  currency: string
  currency_symbol: string
  financial_year_start: string
  financial_year_end: string
  closed_through_date?: string | null
  default_bank_account_id?: string | null
  default_payment_method?: PaymentMethod | null
  updated_at: string
}

export interface UpdateCompanySettingsInput {
  company_name: string
  business_type?: string | null
  gstin?: string | null
  tax_gst_number?: string | null
  pan_number?: string | null
  address_line?: string | null
  city?: string | null
  state?: string | null
  zip_code?: string | null
  company_address?: string | null
  telephone?: string | null
  mobile_number?: string | null
  contact_phone?: string | null
  email?: string | null
  contact_email?: string | null
  website?: string | null
  currency?: string
  currency_symbol?: string
  financial_year_start?: string
  financial_year_end?: string
  closed_through_date?: string | null
  default_bank_account_id?: string | null
  default_payment_method?: PaymentMethod | null
}

export interface AccountingDashboardData {
  totalIncome: number
  totalExpenses: number
  netBalance: number
  bankAccountBalance: number
  activeBankAccountsCount: number
  pendingIncomeCount: number
  pendingExpensesCount: number
  recentTransactions: LedgerTransaction[]
  monthlyBreakdown: {
    month: string
    income: number
    expenses: number
    net: number
  }[]
  topExpenseCategories: {
    category: string
    amount: number
    percentage: number
  }[]
  topIncomeCategories: {
    category: string
    amount: number
    percentage: number
  }[]
  bankAccounts: BankAccount[]
  receivables?: ReceivableRecord[]
  retainers?: RetainerContract[]
  pendingIncomes?: IncomeRecord[]
  pendingExpenses?: ExpenseRecord[]
  recurringExpenses?: RecurringExpenseRule[]
}

export interface AccountingActionResponse<T> {
  success: boolean
  data?: T
  error?: string
  status?: number
}

// ==========================================
// Ledger Accounts Types
// ==========================================

export type AccountType = 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense'
export const ACCOUNT_TYPES: AccountType[] = ['Asset', 'Liability', 'Equity', 'Income', 'Expense']

export type OpeningBalanceType = 'Debit' | 'Credit'
export const OPENING_BALANCE_TYPES: OpeningBalanceType[] = ['Debit', 'Credit']

export type LedgerAccountStatus = 'Active' | 'Inactive'
export const LEDGER_ACCOUNT_STATUSES: LedgerAccountStatus[] = ['Active', 'Inactive']

export interface LedgerAccount {
  id: string
  account_code: string
  account_name: string
  account_type: AccountType
  parent_account_id?: string | null
  parent_account_name?: string | null
  description?: string | null
  opening_balance: number
  opening_balance_type: OpeningBalanceType
  current_balance: number
  status: LedgerAccountStatus
  created_by?: string | null
  created_at: string
  updated_at: string
}

export interface CreateLedgerAccountInput {
  account_code: string
  account_name: string
  account_type: AccountType
  parent_account_id?: string | null
  description?: string | null
  opening_balance: number
  opening_balance_type: OpeningBalanceType
  status?: LedgerAccountStatus
}

export interface UpdateLedgerAccountInput extends Partial<CreateLedgerAccountInput> {
  id: string
}

// ==========================================
// Journal Entries Types
// ==========================================

export type JournalEntryStatus = 'Draft' | 'Posted'
export const JOURNAL_ENTRY_STATUSES: JournalEntryStatus[] = ['Draft', 'Posted']

export interface JournalLine {
  id: string
  journal_entry_id?: string
  account_id: string
  account_code?: string
  account_name: string
  description?: string | null
  debit: number
  credit: number
  reference_notes?: string | null
  project_id?: string | null
  cost_center_id?: string | null
}

export interface JournalEntry {
  id: string
  entry_number: string
  entry_date: string
  reference_number?: string | null
  description: string
  campaign_project?: string | null
  project_id?: string | null
  attachment_url?: string | null
  status: JournalEntryStatus
  total_debit: number
  total_credit: number
  lines: JournalLine[]
  reversal_of_entry_id?: string | null
  reversed_by_entry_id?: string | null
  created_by?: string | null
  created_at: string
  updated_at: string
}

export interface CreateJournalEntryInput {
  entry_number?: string
  entry_date: string
  reference_number?: string | null
  description: string
  campaign_project?: string | null
  project_id?: string | null
  attachment_url?: string | null
  status?: JournalEntryStatus
  reversal_of_entry_id?: string | null
  reversed_by_entry_id?: string | null
  lines: {
    account_id: string
    account_name?: string
    account_code?: string
    description?: string | null
    debit: number
    credit: number
    reference_notes?: string | null
    project_id?: string | null
    cost_center_id?: string | null
  }[]
}

export interface UpdateJournalEntryInput extends Partial<CreateJournalEntryInput> {
  id: string
}

export interface LedgerAccountTransactionHistoryItem {
  id: string
  transaction_date: string
  journal_entry_number?: string | null
  reference_number: string
  campaign_project?: string | null
  project_id?: string | null
  scope?: string | null
  transaction_type: string
  description: string
  debit: number
  credit: number
  running_balance: number
}

export interface LedgerAccountDetailsResponse {
  account: LedgerAccount
  opening_balance: number
  closing_balance: number
  total_debit: number
  total_credit: number
  transactions: LedgerAccountTransactionHistoryItem[]
}

// ==========================================
// Trial Balance & Formal Financial Statements
// ==========================================

export interface TrialBalanceItem {
  account_id: string
  account_code: string
  account_name: string
  account_type: AccountType
  debit: number
  credit: number
}

export interface TrialBalanceResponse {
  items: TrialBalanceItem[]
  total_debit: number
  total_credit: number
  is_balanced: boolean
  as_of_date: string
}

export interface BalanceSheetItem {
  account_id: string
  account_code: string
  account_name: string
  balance: number
}

export interface BalanceSheetCategory {
  category: string
  total: number
  items: BalanceSheetItem[]
}

export interface BalanceSheetResponse {
  as_of_date: string
  assets: BalanceSheetCategory[]
  liabilities: BalanceSheetCategory[]
  equity: BalanceSheetCategory[]
  total_assets: number
  total_liabilities: number
  total_equity: number
  total_liabilities_and_equity: number
  net_retained_earnings: number
  is_balanced: boolean
}

export interface ProfitAndLossCategory {
  category: string
  total: number
  items: {
    account_id: string
    account_code: string
    account_name: string
    amount: number
  }[]
}

export interface ProfitAndLossStatementResponse {
  start_date: string
  end_date: string
  revenue: ProfitAndLossCategory[]
  expenses: ProfitAndLossCategory[]
  total_revenue: number
  total_expenses: number
  net_profit_or_loss: number
  operating_revenue_total?: number
  non_operating_revenue_total?: number
  operating_profit?: number
  project_filter?: string | null
}

export interface CashFlowActivityGroup {
  title: string
  items: {
    description: string
    amount: number
  }[]
  net_amount: number
}

export interface CashFlowStatementResponse {
  start_date: string
  end_date: string
  operating_activities: CashFlowActivityGroup
  investing_activities: CashFlowActivityGroup
  financing_activities: CashFlowActivityGroup
  net_cash_flow: number
  opening_cash_balance: number
  closing_cash_balance: number
}

// ==========================================
// Retainer Contracts (Recurring Income)
// ==========================================
export type MilestoneType = 'percent' | 'fixed' | 'remainder'

export interface MilestoneConfig {
  id?: string
  name: string
  type: MilestoneType
  value?: number // percentage or fixed amount
  day_offset: number // days after cycle month start (e.g. 1 for 1st of month, 15 for mid-month)
}

export type RetainerMilestoneStatus = 'EXPECTED' | 'PENDING' | 'PAID'

export interface RetainerMilestone {
  id: string
  billing_record_id?: string
  milestone_label: string
  amount: number
  date: string
  expected_date?: string
  status: RetainerMilestoneStatus
  paid_date?: string | null
  notes?: string
}

export interface RetainerPriceVersion {
  id: string
  monthly_price: number
  effective_date: string
  is_current: boolean
  payment_structure?: MilestoneConfig[]
  notes?: string
}

export interface RetainerBillingRecord {
  id: string
  month_label: string
  month_code: string
  period_start: string
  period_end: string
  amount: number
  status: 'Paid' | 'Pending' | 'Upcoming'
  paid_date?: string
  notes?: string
  milestones?: RetainerMilestone[]
}

export interface RetainerContract {
  id: string
  contract_name: string
  client_id?: string | null
  client_name: string
  service: string
  monthly_price: number
  start_date: string
  status: 'Active' | 'Paused' | 'Cancelled'
  created_at: string
  updated_at: string
  payment_structure?: MilestoneConfig[]
  price_versions?: RetainerPriceVersion[]
  billing_history?: RetainerBillingRecord[]
}

export interface CreateRetainerContractInput {
  contract_name: string
  client_id?: string | null
  client_name: string
  service: string
  monthly_price: number
  start_date: string
  status?: 'Active' | 'Paused' | 'Cancelled'
  payment_structure?: MilestoneConfig[]
}

export interface UpdateRetainerContractInput extends Partial<CreateRetainerContractInput> {
  id: string
}

// ==========================================
// Recurring Expenses
// ==========================================
export interface RecurringExpenseVersion {
  id: string
  monthly_amount: number
  effective_date: string
  is_current?: boolean
}

export interface RecurringExpenseBillingRecord {
  id: string
  month_code: string
  month_label: string
  period_start: string
  period_end: string
  due_date: string
  amount: number
  status: 'Paid' | 'Pending' | 'Overdue'
  paid_date?: string | null
  payment_method?: string
  expense_id?: string | null
}

export interface RecurringExpenseRule {
  id: string
  internal_name: string
  vendor_name?: string | null
  vendor_id?: string | null
  monthly_amount: number
  category: string
  first_payment_date: string
  due_day_of_month: number
  payment_mode?: 'manual' | 'autopay'
  status: 'Active' | 'Paused' | 'Cancelled'
  expense_scope?: ExpenseScope
  project_id?: string | null
  cost_center_id?: string | null
  price_versions?: RecurringExpenseVersion[]
  billing_history?: RecurringExpenseBillingRecord[]
  created_at: string
  updated_at: string
}

export interface CreateRecurringExpenseInput {
  internal_name: string
  vendor_name?: string | null
  vendor_id?: string | null
  monthly_amount: number
  category: string
  first_payment_date: string
  due_day_of_month: number
  payment_mode?: 'manual' | 'autopay'
  status?: 'Active' | 'Paused' | 'Cancelled'
  expense_scope?: ExpenseScope
  project_id?: string | null
  cost_center_id?: string | null
}

export interface UpdateRecurringExpenseInput extends Partial<CreateRecurringExpenseInput> {
  id: string
}

// ==========================================
// Receivables
// ==========================================
export type ReceivableStatus = 'Overdue' | 'On Hold' | 'Received'

export interface ReceivableRecord {
  id: string
  client_id?: string | null
  client_name: string
  project_plan: string
  expected_date: string
  overdue_days: number
  amount: number
  status: ReceivableStatus
  in_grace_period?: boolean
  grace_period_days_left?: number
  notes?: string | null
  project_id?: string | null
  milestone_id?: string | null
  created_at: string
  updated_at: string
}

export interface CreateReceivableInput {
  client_id?: string | null
  client_name: string
  project_plan: string
  expected_date: string
  amount: number
  status?: ReceivableStatus
  notes?: string | null
  project_id?: string | null
  milestone_id?: string | null
}

// ==========================================
// Reports & Analytics
// ==========================================
export interface ExpenseCategoryShare {
  name: string
  amount: number
  percentage: number
  color: string
}

export interface NetProfitDataPoint {
  month: string
  netProfit: number
}

export interface CashflowHealthPoint {
  month: string
  inflow: number
  burn: number
  net: number
}

export interface CollectionStatusPoint {
  month: string
  overdue: number
  pending: number
  received: number
}

export interface ProfitabilityEfficiencyPoint {
  month: string
  revenue: number
  netProfit: number
  marginPct: number
}

export interface RevenueShareItem {
  name: string
  amount: number
  percentage: number
  color: string
}

export interface CostAllocationBreakdownItem {
  scope: ExpenseScope
  name: string
  amount: number
  percentage: number
  color: string
}

export interface ProjectProfitabilityLeaderboardItem {
  projectId: string
  projectName: string
  clientName?: string
  revenue: number
  directCosts: number
  grossMargin: number
  marginPct: number
  allocatedBudget: number
  budgetUtilizationPct: number
}

export interface AvailableStatementItem {
  id: string
  title: string
  period: string
  generatedAt: string
  format: 'PDF' | 'CSV'
  downloadUrl?: string
}

export interface AccountingReportMetrics {
  estRunwayMonths: number
  avgMonthlyBurn: number
  expenseBreakdown: ExpenseCategoryShare[]
  netProfitTrend: NetProfitDataPoint[]
  cashflowHealth: CashflowHealthPoint[]
  collectionStatus: CollectionStatusPoint[]
  profitabilityTrend: ProfitabilityEfficiencyPoint[]
  revenueByService: RevenueShareItem[]
  revenueByClient: RevenueShareItem[]
  revenueByProject?: RevenueShareItem[]
  costAllocationBreakdown?: CostAllocationBreakdownItem[]
  projectLeaderboard?: ProjectProfitabilityLeaderboardItem[]
  availableStatements: AvailableStatementItem[]
  totalRevenue?: number
  totalExpenses?: number
  netProfit?: number
  companyName?: string
  rawTransactions?: Array<{
    date: string
    description: string
    category: string
    amount: number
    type: 'Income' | 'Expense'
    status: string
  }>
}

// ==========================================
// Vendor Accounts Payable (AP) Aging Types
// ==========================================

export interface VendorAPAgingItem {
  vendorId?: string | null
  vendorName: string
  current: number
  days1To30: number
  days31To60: number
  days61To90: number
  daysOver90: number
  totalOutstanding: number
  unpaidCount: number
}

export interface VendorAPAgingResponse {
  asOfDate: string
  items: VendorAPAgingItem[]
  totalOutstanding: number
  totalCurrent: number
  total1To30: number
  total31To60: number
  total61To90: number
  totalOver90: number
}

// ==========================================
// Bank Reconciliation Types
// ==========================================

export type BankStatementStatus = 'Uploaded' | 'Partially Reconciled' | 'Reconciled' | 'Archived'

export interface BankStatementLine {
  id: string
  statement_id: string
  bank_account_id: string
  line_number: number
  transaction_date: string
  value_date?: string | null
  description: string
  reference_number?: string | null
  withdrawal_amount: number
  deposit_amount: number
  running_balance?: number | null
  is_reconciled: boolean
  matched_amount: number
  reconciled_at?: string | null
  reconciled_by?: string | null
  adjustment_journal_entry_id?: string | null
  created_at: string
}

export interface BankStatement {
  id: string
  bank_account_id: string
  statement_name: string
  file_name?: string | null
  file_hash?: string | null
  statement_start_date: string
  statement_end_date: string
  opening_balance: number
  closing_balance: number
  total_deposits: number
  total_withdrawals: number
  line_count: number
  status: BankStatementStatus
  uploaded_by?: string | null
  created_at: string
  updated_at: string
  lines?: BankStatementLine[]
}

export type ReconciliationStatus = 'In_Progress' | 'Completed' | 'Approved' | 'Locked'
export type ReconciliationMatchType =
  | 'EXACT_AUTO'
  | 'SUGGESTED_RULE'
  | 'MANUAL_MATCH'
  | 'PARTIAL_MATCH'
  | 'ADJUSTMENT_ENTRY'

export interface ReconciliationMatch {
  id: string
  reconciliation_id: string
  statement_line_id: string
  ledger_transaction_id?: string | null
  journal_entry_id?: string | null
  journal_line_id?: string | null
  match_type: ReconciliationMatchType
  matched_amount: number
  confidence_score: number
  notes?: string | null
  created_by?: string | null
  created_at: string
  statement_line?: BankStatementLine
  ledger_transaction?: LedgerTransaction
}

export interface BankReconciliationSession {
  id: string
  reconciliation_number: string
  bank_account_id: string
  statement_id?: string | null
  reconciliation_date: string
  statement_closing_balance: number
  gl_book_balance: number
  cleared_deposits: number
  cleared_withdrawals: number
  deposits_in_transit: number
  outstanding_cheques: number
  unrecorded_bank_credits: number
  unrecorded_bank_debits: number
  adjusted_bank_balance: number
  adjusted_book_balance: number
  unreconciled_difference: number
  status: ReconciliationStatus
  notes?: string | null
  prepared_by?: string | null
  approved_by?: string | null
  approved_at?: string | null
  locked_at?: string | null
  reopened_by?: string | null
  reopened_at?: string | null
  reopening_reason?: string | null
  created_at: string
  updated_at: string
  matches?: ReconciliationMatch[]
}

export interface BankReconciliationAuditLog {
  id: string
  reconciliation_id: string
  action: string
  performed_by?: string | null
  performed_by_name?: string | null
  details?: Record<string, any> | null
  created_at: string
}

export type BankAdjustmentType =
  | 'Bank Charges'
  | 'Interest Received'
  | 'TDS Deduction'
  | 'Direct Customer Deposit'
  | 'ECS/NACH Payment'
  | 'Other Adjustment'

export interface CreateBankAdjustmentInput {
  reconciliation_id: string
  statement_line_id: string
  adjustment_type: BankAdjustmentType
  amount: number
  contra_account_id: string
  contra_account_name: string
  description: string
  entry_date: string
  reference_number?: string | null
  project_id?: string | null
  expense_scope?: ExpenseScope
  income_scope?: IncomeScope
}

export interface BRSSummary {
  statementClosingBalance: number
  glBookBalance: number
  clearedDeposits: number
  clearedWithdrawals: number
  depositsInTransit: number
  outstandingCheques: number
  unrecordedCredits: number
  unrecordedDebits: number
  adjustedBankBalance: number
  adjustedBookBalance: number
  reconciliationDifference: number
  isReconciled: boolean
  unclearedDepositItems: Array<{
    id: string
    date: string
    reference: string
    amount: number
    description: string
  }>
  outstandingChequeItems: Array<{
    id: string
    date: string
    reference: string
    amount: number
    description: string
  }>
}

export interface HistoricalDiscrepancyInvestigationReport {
  bankAccountId: string
  bankAccountName: string
  bankRecordBalance: number
  glAccountCode: string
  glAccountName: string
  glCurrentBalance: number
  totalVariance: number
  missingLedgerPostings: Array<{
    id: string
    type: string
    date: string
    amount: number
    ref: string
    description: string
  }>
  duplicatePostings: Array<{
    key: string
    count: number
    totalAmount: number
    sampleDesc: string
  }>
  directBalanceMutationsCount: number
  recommendations: string[]
}

export interface BankColumnMapping {
  presetName: 'HDFC' | 'Axis' | 'ICICI' | 'SBI' | 'Generic'
  dateCol: string
  valueDateCol?: string
  descCol: string
  refCol?: string
  debitCol: string
  creditCol: string
  balanceCol?: string
}

// ==========================================
// Quotations, Invoices, Receipts & Vouchers
// ==========================================

export type AccountingDocumentType =
  | 'QUOTATION'
  | 'INVOICE'
  | 'PROFORMA'
  | 'RECEIPT'
  | 'ADVANCE_RECEIPT'
  | 'PAYMENT_VOUCHER'
  | 'CREDIT_NOTE'

export interface AccountingDocumentSeries {
  id: string
  document_type: AccountingDocumentType
  prefix: string
  financial_year: string
  current_number: number
  padding_digits: number
  created_at: string
  updated_at: string
}

export type QuotationStatus = 'DRAFT' | 'SENT' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'CONVERTED'
export const QUOTATION_STATUSES: QuotationStatus[] = ['DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'EXPIRED', 'CONVERTED']

export type SupplyType = 'INTRA_STATE' | 'INTER_STATE'
export const SUPPLY_TYPES: SupplyType[] = ['INTRA_STATE', 'INTER_STATE']

export interface QuotationItem {
  id: string
  quotation_id: string
  item_order: number
  description: string
  hsn_sac?: string | null
  quantity: number
  unit: string
  rate: number
  discount_rate: number
  discount_amount: number
  taxable_amount: number
  gst_rate: number
  cgst_rate: number
  cgst_amount: number
  sgst_rate: number
  sgst_amount: number
  igst_rate: number
  igst_amount: number
  line_total: number
  created_at?: string
}

export interface Quotation {
  id: string
  quotation_number: string
  version: number
  parent_quotation_id?: string | null
  client_id?: string | null
  client_name: string
  project_id?: string | null
  project_name?: string | null
  issue_date: string
  expiry_date: string
  place_of_supply: string
  supply_type: SupplyType
  subtotal: number
  discount_total: number
  taxable_value: number
  cgst_amount: number
  sgst_amount: number
  igst_amount: number
  grand_total: number
  terms_and_conditions?: string | null
  notes?: string | null
  status: QuotationStatus
  converted_invoice_id?: string | null
  pdf_url?: string | null
  created_by?: string | null
  created_at: string
  updated_at: string
  items?: QuotationItem[]
}

export interface CreateQuotationItemInput {
  description: string
  hsn_sac?: string | null
  quantity: number
  unit?: string
  rate: number
  discount_rate?: number
  discount_amount?: number
  taxable_amount?: number
  gst_rate: number
  cgst_rate?: number
  cgst_amount?: number
  sgst_rate?: number
  sgst_amount?: number
  igst_rate?: number
  igst_amount?: number
  line_total?: number
}

export interface CreateQuotationInput {
  client_id?: string | null
  client_name: string
  project_id?: string | null
  issue_date?: string
  expiry_date: string
  place_of_supply: string
  supply_type?: SupplyType
  terms_and_conditions?: string | null
  notes?: string | null
  status?: QuotationStatus
  items: CreateQuotationItemInput[]
}

export interface UpdateQuotationInput extends Partial<CreateQuotationInput> {
  id: string
}

export type InvoiceType = 'TAX_INVOICE' | 'PROFORMA' | 'BILL_OF_SUPPLY'
export const INVOICE_TYPES: InvoiceType[] = ['TAX_INVOICE', 'PROFORMA', 'BILL_OF_SUPPLY']

export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'CANCELLED' | 'CREDIT_NOTED'
export const INVOICE_STATUSES: InvoiceStatus[] = [
  'DRAFT',
  'ISSUED',
  'PARTIALLY_PAID',
  'PAID',
  'OVERDUE',
  'CANCELLED',
  'CREDIT_NOTED',
]

export interface InvoiceItem {
  id: string
  invoice_id: string
  item_order: number
  description: string
  hsn_sac?: string | null
  quantity: number
  unit: string
  rate: number
  discount_rate: number
  discount_amount: number
  taxable_amount: number
  gst_rate: number
  cgst_rate: number
  cgst_amount: number
  sgst_rate: number
  sgst_amount: number
  igst_rate: number
  igst_amount: number
  line_total: number
  created_at?: string
}

export interface Invoice {
  id: string
  invoice_number: string
  invoice_type: InvoiceType
  client_id?: string | null
  client_name: string
  project_id?: string | null
  project_name?: string | null
  milestone_id?: string | null
  milestoneId?: string | null
  retainer_id?: string | null
  quotation_id?: string | null
  invoice_date: string
  due_date: string
  supply_type: SupplyType
  place_of_supply: string
  is_reverse_charge: boolean
  billing_address?: string | null
  shipping_address?: string | null
  client_gstin?: string | null
  client_pan?: string | null
  company_name: string
  company_gstin?: string | null
  company_pan?: string | null
  company_address?: string | null
  company_bank_details?: {
    bank_name?: string
    account_name?: string
    account_number?: string
    ifsc_code?: string
    branch?: string
    upi_id?: string
  } | null
  subtotal: number
  discount_total: number
  taxable_value: number
  cgst_amount: number
  sgst_amount: number
  igst_amount: number
  total_tax: number
  round_off: number
  grand_total: number
  amount_paid: number
  amount_due: number
  tds_deducted: number
  status: InvoiceStatus
  journal_entry_id?: string | null
  pdf_url?: string | null
  terms_and_conditions?: string | null
  notes?: string | null
  created_by?: string | null
  created_at: string
  updated_at: string
  items?: InvoiceItem[]
  allocations?: ReceiptAllocation[]
}

export interface CreateInvoiceItemInput {
  description: string
  hsn_sac?: string | null
  quantity: number
  unit?: string
  rate: number
  discount_rate?: number
  discount_amount?: number
  taxable_amount?: number
  gst_rate: number
  cgst_rate?: number
  cgst_amount?: number
  sgst_rate?: number
  sgst_amount?: number
  igst_rate?: number
  igst_amount?: number
  line_total?: number
}

export interface CreateInvoiceInput {
  invoice_type?: InvoiceType
  client_id?: string | null
  client_name: string
  project_id?: string | null
  project_name?: string | null
  milestone_id?: string | null
  milestoneId?: string | null
  retainer_id?: string | null
  quotation_id?: string | null
  invoice_date?: string
  due_date: string
  supply_type?: SupplyType
  place_of_supply: string
  is_reverse_charge?: boolean
  billing_address?: string | null
  shipping_address?: string | null
  client_gstin?: string | null
  client_pan?: string | null
  company_bank_details?: {
    bank_name?: string
    account_name?: string
    account_number?: string
    ifsc_code?: string
    branch?: string
    upi_id?: string
  } | null
  terms_and_conditions?: string | null
  notes?: string | null
  items: CreateInvoiceItemInput[]
}

export interface UpdateInvoiceInput extends Partial<CreateInvoiceInput> {
  id: string
}

export type ReceiptType = 'MONEY_RECEIPT' | 'ADVANCE_RECEIPT_VOUCHER'

export interface ReceiptAllocation {
  id: string
  receipt_id: string
  invoice_id: string
  invoice_number?: string
  allocated_amount: number
  tds_allocated: number
  created_at?: string
}

export interface PaymentReceipt {
  id: string
  receipt_number: string
  receipt_type: ReceiptType
  receipt_date: string
  client_id?: string | null
  client_name: string
  amount_received: number
  tds_amount: number
  bank_charges: number
  total_credit_amount: number
  advance_amount: number
  gst_rate: number
  cgst_amount: number
  sgst_amount: number
  igst_amount: number
  payment_method: PaymentMethod
  payment_reference?: string | null
  bank_account_id?: string | null
  bank_account_name?: string | null
  notes?: string | null
  attachment_url?: string | null
  income_id?: string | null
  journal_entry_id?: string | null
  pdf_url?: string | null
  created_by?: string | null
  created_at: string
  updated_at: string
  allocations?: ReceiptAllocation[]
}

export interface RecordReceiptInput {
  receipt_type?: ReceiptType
  receipt_date?: string
  client_id?: string | null
  client_name: string
  amount_received: number
  tds_amount?: number
  bank_charges?: number
  payment_method: PaymentMethod
  payment_reference?: string | null
  bank_account_id?: string | null
  bank_account_name?: string | null
  notes?: string | null
  attachment_url?: string | null
  gst_rate?: number
  allocations?: Array<{
    invoice_id: string
    allocated_amount: number
    tds_allocated?: number
  }>
  auto_allocate_oldest?: boolean
}

export interface PaymentVoucher {
  id: string
  voucher_number: string
  voucher_date: string
  expense_id?: string | null
  vendor_id?: string | null
  payee_name: string
  amount: number
  payment_method: PaymentMethod
  bank_account_id?: string | null
  reference_number?: string | null
  notes?: string | null
  pdf_url?: string | null
  journal_entry_id?: string | null
  created_by?: string | null
  created_at: string
}

export interface CreatePaymentVoucherInput {
  voucher_date?: string
  expense_id?: string | null
  vendor_id?: string | null
  payee_name: string
  amount: number
  payment_method: PaymentMethod
  bank_account_id?: string | null
  reference_number?: string | null
  notes?: string | null
}

export interface CreditNote {
  id: string
  credit_note_number: string
  invoice_id: string
  invoice_number?: string
  credit_note_date: string
  reason: string
  taxable_value: number
  cgst_amount: number
  sgst_amount: number
  igst_amount: number
  total_amount: number
  status: 'DRAFT' | 'ISSUED'
  journal_entry_id?: string | null
  pdf_url?: string | null
  created_by?: string | null
  created_at: string
}

export interface CreateCreditNoteInput {
  invoice_id: string
  credit_note_date?: string
  reason: string
  taxable_value: number
  cgst_amount?: number
  sgst_amount?: number
  igst_amount?: number
  total_amount?: number
  status?: 'DRAFT' | 'ISSUED'
}

// ==========================================
// Terms & Conditions Templates
// ==========================================
export type AccountingTermsTemplateType =
  | 'PAYMENT'
  | 'DELIVERY'
  | 'TAX'
  | 'RETAINER'
  | 'MILESTONE'
  | 'GENERAL'
  | 'CUSTOM'
  | (string & {})

export interface AccountingTermsTemplate {
  id: string
  name: string
  type: AccountingTermsTemplateType
  content: string
  is_default: boolean
  is_active: boolean
  created_at: string
  updated_at: string
}



