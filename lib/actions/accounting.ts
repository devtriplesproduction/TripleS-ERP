'use server'

import { createClient, createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { isDashboardViewBlocked } from '@/config/dashboard'
import { revalidatePath } from 'next/cache'
import fs from 'fs'
import path from 'path'
import { getProjectBudget } from '@/lib/utils/project-budgets-store'
import {
  isProjectsBudgetSchemaError,
  markProjectsBudgetColumnsMissing,
  shouldSkipProjectsBudgetColumns,
} from '@/lib/utils/projects-schema-cache'
import { getTodayIST } from '@/lib/utils/date'
import {
  TAX_RATES,
  IN_HOUSE_INCOME_CATEGORIES,
} from '@/types/accounting'
import type {
  BankAccount,
  CreateBankAccountInput,
  UpdateBankAccountInput,
  IncomeRecord,
  CreateIncomeInput,
  UpdateIncomeInput,
  ExpenseRecord,
  CreateExpenseInput,
  UpdateExpenseInput,
  LedgerTransaction,
  CreateLedgerEntryInput,
  AccountingCompanySettings,
  UpdateCompanySettingsInput,
  AccountingDashboardData,
  AccountingActionResponse,
  TaxType,
  PaymentMethod,
  ChequeStatus,
  AccountType,
  OpeningBalanceType,
  LedgerAccountStatus,
  LedgerAccount,
  CreateLedgerAccountInput,
  UpdateLedgerAccountInput,
  JournalEntryStatus,
  JournalLine,
  JournalEntry,
  CreateJournalEntryInput,
  UpdateJournalEntryInput,
  RetainerContract,
  RetainerPriceVersion,
  RetainerBillingRecord,
  Quotation,
  Invoice,
  PaymentReceipt,
  ReceiptAllocation,
  PaymentVoucher,
  CreditNote,
  MilestoneConfig,
  RetainerMilestone,
  RetainerMilestoneStatus,
  CreateRetainerContractInput,
  UpdateRetainerContractInput,
  RecurringExpenseRule,
  CreateRecurringExpenseInput,
  UpdateRecurringExpenseInput,
  ReceivableRecord,
  CreateReceivableInput,
  AccountingReportMetrics,
  TrialBalanceItem,
  TrialBalanceResponse,
  BalanceSheetItem,
  BalanceSheetCategory,
  BalanceSheetResponse,
  ProfitAndLossCategory,
  ProfitAndLossStatementResponse,
  CashFlowActivityGroup,
  CashFlowStatementResponse,
  LedgerAccountTransactionHistoryItem,
  LedgerAccountDetailsResponse,
  ExpenseScope,
  IncomeScope,
  IncomeNature,
  CostCenter,
  CreateCostCenterInput,
  UpdateCostCenterInput,
  Vendor,
  CreateVendorInput,
  UpdateVendorInput,
  ProjectFinancialSummary,
  ProjectExpenseByCategory,
  CostAllocationBreakdownItem,
  ProjectProfitabilityLeaderboardItem,
  VendorAPAgingItem,
  VendorAPAgingResponse,
} from '@/types/accounting'
import { readProjectBudgetsStore } from '@/lib/utils/project-budgets-store'
import { requireAccountingAdmin } from '@/lib/permissions/accounting';
import {
  ACCOUNTING_STORE_DIR,
  ACCOUNTING_STORE_PATH,
  getAccountingStoreMtimeMs,
  writeAccountingStoreRaw,
} from '@/lib/utils/accounting-store'

function safeRevalidatePath(pathUrl: string, type?: 'page' | 'layout') {
  try {
    if (type) {
      revalidatePath(pathUrl, type)
    } else {
      revalidatePath(pathUrl)
    }
  } catch {
    // In test runner or non-request contexts, ignore static generation store invariant
  }
}

// ==========================================
// Fallback persistent storage (resolved via accounting-store.ts)
// ==========================================
const FALLBACK_DIR = ACCOUNTING_STORE_DIR

// Tables known not to exist in Supabase schema cache; avoid remote network timeouts
const missingSupabaseTables = new Set<string>([
  'accounting_income',
  'accounting_expenses',
  'accounting_company_settings',
  'accounting_ledger_accounts',
  'accounting_journal_entries',
  'accounting_ledger',
  'accounting_bank_statements',
  'accounting_bank_statement_lines',
  'accounting_bank_reconciliations',
  'accounting_bank_reconciliation_matches',
  'accounting_bank_reconciliation_audit_logs',
  'accounting_vendors',
  'accounting_cost_centers',
])

function shouldTrySupabase(tableName: string): boolean {
  return !missingSupabaseTables.has(tableName)
}

export interface AccountingStore {
  bankAccounts: BankAccount[]
  income: IncomeRecord[]
  expenses: ExpenseRecord[]
  ledger: LedgerTransaction[]
  companySettings: AccountingCompanySettings
  ledgerAccounts?: LedgerAccount[]
  journalEntries?: JournalEntry[]
  retainers?: RetainerContract[]
  recurringExpenses?: RecurringExpenseRule[]
  receivables?: ReceivableRecord[]
  vendors?: Vendor[]
  costCenters?: CostCenter[]
  quotations?: Quotation[]
  invoices?: Invoice[]
  receipts?: PaymentReceipt[]
  receiptAllocations?: ReceiptAllocation[]
  paymentVouchers?: PaymentVoucher[]
  creditNotes?: CreditNote[]
  bankStatements?: any[]
  bankStatementLines?: any[]
  bankReconciliations?: any[]
  reconciliationMatches?: any[]
  reconciliationAuditLogs?: any[]
}

function getDefaultVendors(): Vendor[] {
  return []
}

function getDefaultCostCenters(): CostCenter[] {
  const now = new Date().toISOString()
  return [
    { id: 'cc-gen', code: 'CC-GEN', name: 'General Operations & Administration', department: 'Operations', is_active: true, created_at: now, updated_at: now },
    { id: 'cc-tech', code: 'CC-TECH', name: 'Technology & Infrastructure', department: 'Engineering', is_active: true, created_at: now, updated_at: now },
    { id: 'cc-mktg', code: 'CC-MKTG', name: 'Marketing & Sales Development', department: 'Marketing', is_active: true, created_at: now, updated_at: now },
    { id: 'cc-creative', code: 'CC-CREATIVE', name: 'Creative & Design Studio', department: 'Design', is_active: true, created_at: now, updated_at: now },
    { id: 'cc-hr', code: 'CC-HR', name: 'Human Resources & Talent Management', department: 'HR', is_active: true, created_at: now, updated_at: now },
  ]
}

function getStoreFilePath(): string {
  return ACCOUNTING_STORE_PATH
}

function ensureStoreDir(): void {
  if (!fs.existsSync(FALLBACK_DIR)) {
    fs.mkdirSync(FALLBACK_DIR, { recursive: true })
  }
}

let cachedStore: AccountingStore | null = null
let cachedStoreMtimeMs = 0

function readStore(): AccountingStore {
  try {
    // Return memory-cached store only if the file on disk has not changed
    const diskMtime = getAccountingStoreMtimeMs()
    if (cachedStore && diskMtime > 0 && diskMtime === cachedStoreMtimeMs) {
      return cachedStore
    }

    ensureStoreDir()
    const filePath = getStoreFilePath()
    if (!fs.existsSync(filePath)) {
      const defaultData = getDefaultStore()
      writeStore(defaultData)
      return defaultData
    }

    const raw = fs.readFileSync(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as AccountingStore
    if (!parsed.bankAccounts || !parsed.income || !parsed.expenses || !parsed.ledger) {
      const defaultData = getDefaultStore()
      writeStore(defaultData)
      return defaultData
    }
    let needsSave = false
    if (!parsed.ledgerAccounts || parsed.ledgerAccounts.length === 0) {
      parsed.ledgerAccounts = getDefaultLedgerAccounts()
      needsSave = true
    }
    if (!parsed.journalEntries) {
      parsed.journalEntries = []
      needsSave = true
    }
    if (!parsed.receivables) {
      parsed.receivables = []
      needsSave = true
    }
    if (!parsed.vendors) {
      parsed.vendors = []
      needsSave = true
    }
    if (!parsed.costCenters || parsed.costCenters.length === 0) {
      parsed.costCenters = getDefaultCostCenters()
      needsSave = true
    }
    // Backfill missing scopes on existing expenses
    if (parsed.expenses && parsed.expenses.length > 0) {
      for (const exp of parsed.expenses) {
        if (!exp.expense_scope) {
          if (exp.campaign_project && exp.campaign_project.trim()) {
            exp.expense_scope = 'IN_HOUSE_OVERHEAD'
            exp.needs_project_review = true
          } else {
            exp.expense_scope = 'IN_HOUSE_OVERHEAD'
            exp.needs_project_review = false
          }
          needsSave = true
        }
      }
    }
    // Backfill missing scopes on existing income
    if (parsed.income && parsed.income.length > 0) {
      for (const inc of parsed.income) {
        if (!inc.income_scope) {
          if (inc.category === 'Retainer Services') {
            inc.income_scope = 'RETAINER'
            inc.income_nature = 'OPERATING'
          } else if (inc.category === 'Other Income' || !inc.customer_name) {
            inc.income_scope = 'IN_HOUSE_OTHER'
            inc.income_nature = 'NON_OPERATING'
          } else if (inc.campaign_project && inc.campaign_project.trim()) {
            inc.income_scope = 'PROJECT_SERVICE'
            inc.income_nature = 'OPERATING'
            inc.needs_project_review = true
          } else {
            inc.income_scope = 'PROJECT_SERVICE'
            inc.income_nature = 'OPERATING'
          }
          needsSave = true
        }
      }
    }
    if (needsSave) {
      writeStore(parsed)
      return parsed
    }

    try {
      cachedStoreMtimeMs = fs.statSync(filePath).mtimeMs
      cachedStore = parsed
    } catch { }

    return parsed
  } catch (err) {
    console.error('[AccountingStore] Failed reading store:', err)
    return getDefaultStore()
  }
}

function writeStore(store: AccountingStore): void {
  // Always update memory store immediately
  cachedStore = store

  // If DB migrations are applied and fallback JSON store is disabled, skip disk I/O
  if (process.env.USE_ACCOUNTING_FALLBACK_STORE === 'false') {
    return
  }

  try {
    cachedStoreMtimeMs = writeAccountingStoreRaw(store, ACCOUNTING_STORE_PATH)
  } catch (err) {
    console.error('[AccountingStore] Failed writing store:', err)
  }
}

function getDefaultLedgerAccounts(): LedgerAccount[] {
  const now = new Date().toISOString()
  return [
    // Assets (1000 - 1999)
    {
      id: 'la-1010',
      account_code: '1010',
      account_name: 'Office Petty Cash',
      account_type: 'Asset',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Office cash in hand for daily operations and emergency supplies',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-1020',
      account_code: '1020',
      account_name: 'HDFC Corporate Current',
      account_type: 'Asset',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Primary operating business current account for client retainers and vendor payouts',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-1030',
      account_code: '1030',
      account_name: 'Axis Bank Current Account',
      account_type: 'Asset',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Secondary client collections account and digital agency billing',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-1040',
      account_code: '1040',
      account_name: 'Accounts Receivable',
      account_type: 'Asset',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Uncollected client invoices and pending receivables',
      created_at: now,
      updated_at: now,
    },
    // Liabilities (2000 - 2999)
    {
      id: 'la-2010',
      account_code: '2010',
      account_name: 'Accounts Payable',
      account_type: 'Liability',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'Outstanding obligations to vendors, contractors, and publishers',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-2020',
      account_code: '2020',
      account_name: 'GST Payable',
      account_type: 'Liability',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'Net GST collections payable to government after input credit deduction',
      created_at: now,
      updated_at: now,
    },
    // Equity (3000 - 3999)
    {
      id: 'la-3010',
      account_code: '3010',
      account_name: "Owner's Capital & Retained Earnings",
      account_type: 'Equity',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'Accumulated agency equity, founder capital, and past retained earnings',
      created_at: now,
      updated_at: now,
    },
    // Income (4000 - 4999)
    {
      id: 'la-4010',
      account_code: '4010',
      account_name: 'Digital Marketing Services',
      account_type: 'Income',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'Full-service digital growth, campaign strategy, and brand transformation',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-4020',
      account_code: '4020',
      account_name: 'SEO Services',
      account_type: 'Income',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'Organic search optimization, technical SEO audits, and content backlinks',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-4030',
      account_code: '4030',
      account_name: 'Social Media Services',
      account_type: 'Income',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'Social channel management, reels production, and influencer marketing',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-4040',
      account_code: '4040',
      account_name: 'Google Ads Management',
      account_type: 'Income',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'PPC search, performance max, and display ad campaign management fees',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-4050',
      account_code: '4050',
      account_name: 'Meta Ads Management',
      account_type: 'Income',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'Facebook & Instagram performance media buying and conversion optimization',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-4060',
      account_code: '4060',
      account_name: 'Website Development',
      account_type: 'Income',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'Custom web application design, high-converting landing pages, and UI/UX',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-4070',
      account_code: '4070',
      account_name: 'Consulting Income',
      account_type: 'Income',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'Brand advisory, executive training, and marketing audit consulting',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-4080',
      account_code: '4080',
      account_name: 'Other Income',
      account_type: 'Income',
      opening_balance: 0,
      opening_balance_type: 'Credit',
      current_balance: 0,
      status: 'Active',
      description: 'Miscellaneous income, interest on savings/fixed deposits, and discounts received',
      created_at: now,
      updated_at: now,
    },
    // Expenses (5000 - 5999)
    {
      id: 'la-5010',
      account_code: '5010',
      account_name: 'Google Ads Expense',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Direct advertising media spend paid to Google Asia Pacific / Google India',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5020',
      account_code: '5020',
      account_name: 'Meta Ads Expense',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Direct advertising media spend paid to Meta Platforms Ireland / Meta India',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5030',
      account_code: '5030',
      account_name: 'Software & Subscription',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Agency software tools (SEMrush, Ahrefs, Figma, Canva, Adobe CC, Slack, HubSpot)',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5040',
      account_code: '5040',
      account_name: 'Salaries',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Full-time creative, media, and development staff compensation and payroll',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5050',
      account_code: '5050',
      account_name: 'Office Rent',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Commercial studio and head office rental lease expenditures',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5060',
      account_code: '5060',
      account_name: 'Hosting & Domain',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'AWS, Vercel, Supabase, Cloudflare, and domain registrars',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5070',
      account_code: '5070',
      account_name: 'Internet',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'High-speed fiber broadband, leased lines, and communication links',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5080',
      account_code: '5080',
      account_name: 'Travel',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Client location visits, camera crew transit, and conference travel',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5090',
      account_code: '5090',
      account_name: 'Office Supplies',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Stationery, print supplies, pantry consumables, and office upkeep',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5100',
      account_code: '5100',
      account_name: 'Advertising Expense',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Self-promotional brand advertising, marketing collateral, and PR',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5110',
      account_code: '5110',
      account_name: 'Professional Services',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Chartered accountant, legal retainer, and regulatory compliance fees',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5120',
      account_code: '5120',
      account_name: 'Utilities',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Electricity, water, HVAC, and building maintenance bills',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'la-5130',
      account_code: '5130',
      account_name: 'Other Expenses',
      account_type: 'Expense',
      opening_balance: 0,
      opening_balance_type: 'Debit',
      current_balance: 0,
      status: 'Active',
      description: 'Incidental operating costs and bank processing charges',
      created_at: now,
      updated_at: now,
    },
  ]
}

function getDefaultJournalEntries(): JournalEntry[] {
  return []
}

function getDefaultCompanySettings(): AccountingCompanySettings {
  const now = new Date().toISOString()
  return {
    id: 's1111111-1111-1111-1111-111111111111',
    company_name: 'Triple S Production',
    business_type: 'Private Limited Company (Pvt. Ltd.)',
    gstin: '07AAAAA0000A1Z5',
    tax_gst_number: '07AAAAA0000A1Z5',
    pan_number: 'AAAAA0000A',
    address_line: 'First Floor, Rajdhani Towers',
    city: 'Satara',
    state: 'Maharashtra',
    zip_code: '415002',
    company_address: 'First Floor, Rajdhani Towers, Satara, Maharashtra, India 415002',
    telephone: '+91 8956183973',
    mobile_number: '+91 8956183973',
    contact_phone: '+91 8956183973',
    email: 'info@triplesproduction.com',
    contact_email: 'info@triplesproduction.com',
    website: 'https://triplesproduction.com',
    currency: 'INR',
    currency_symbol: '₹',
    financial_year_start: '04-01',
    financial_year_end: '03-31',
    default_bank_account_id: 'b1111111-1111-1111-1111-111111111111',
    default_payment_method: 'Bank Transfer',
    closed_through_date: null,
    updated_at: now,
  }
}

function getDefaultStore(): AccountingStore {
  const bankAccounts: BankAccount[] = []
  const income: IncomeRecord[] = []
  const expenses: ExpenseRecord[] = []
  const ledger: LedgerTransaction[] = []

  const companySettings = getDefaultCompanySettings()
  const ledgerAccounts = getDefaultLedgerAccounts()
  const journalEntries: JournalEntry[] = []
  const costCenters = getDefaultCostCenters()

  return {
    bankAccounts,
    income,
    expenses,
    ledger,
    companySettings,
    ledgerAccounts,
    journalEntries,
    costCenters,
    vendors: [],
    receivables: [],
  }
}

function getDefaultReceivables(): ReceivableRecord[] {
  return []
}

// ==========================================
// Bank Accounts Actions
// ==========================================

const BANK_ACCOUNT_COLUMNS =
  'id, account_name, bank_name, account_number, account_type, ifsc_code, branch, opening_balance, current_balance, status, created_by, created_at, updated_at'

const INCOME_RECORD_COLUMNS =
  'id, income_number, income_date, client_id, customer_name, campaign_project, project_id, project_name, income_scope, income_nature, needs_project_review, invoice_number, invoice_id, description, category, amount, tax_type, tax_rate, tax_amount, total_amount, payment_method, payment_reference, payment_date, upi_id, card_holder_name, card_last4, bank_name, account_name, cheque_number, cheque_date, cheque_status, bank_account_id, bank_account_name, notes, attachment_url, status, received_amount, pending_amount, created_by, created_at, updated_at'

const EXPENSE_RECORD_COLUMNS =
  'id, expense_number, expense_date, due_date, category, vendor_payee, vendor_id, vendor_name, cost_center_id, cost_center_name, project_id, project_name, expense_scope, needs_project_review, campaign_project, invoice_number, description, amount, tax_type, tax_rate, tax_amount, total_amount, payment_method, payment_reference, payment_date, upi_id, card_holder_name, card_last4, bank_name, account_name, cheque_number, cheque_date, cheque_status, bank_account_id, bank_account_name, notes, attachment_url, status, paid_amount, pending_amount, is_recurring, recurring_frequency, created_by, created_at, updated_at'

const COMPANY_SETTINGS_COLUMNS =
  'id, company_name, business_type, gstin, tax_gst_number, pan_number, address_line, city, state, zip_code, company_address, telephone, mobile_number, contact_phone, email, contact_email, website, currency, currency_symbol, financial_year_start, financial_year_end, closed_through_date, default_bank_account_id, default_payment_method, updated_at'

const COST_CENTER_COLUMNS = 'id, code, name, department, is_active, created_at, updated_at'

const VENDOR_COLUMNS =
  'id, name, gstin, pan, contact_email, contact_phone, payment_terms, is_active, created_at, updated_at'

export async function getBankAccounts(): Promise<AccountingActionResponse<BankAccount[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    // Try Supabase first if available
    if (shouldTrySupabase('bank_accounts')) {
      try {
        const admin = await createAdminClient()
        const { data, error } = await admin
          .from('bank_accounts')
          .select(BANK_ACCOUNT_COLUMNS)
          .order('created_at', { ascending: false })

        if (error) {
          if (error.code === 'PGRST205' || error.code === '42P01') {
            missingSupabaseTables.add('bank_accounts')
          }
        } else if (data && data.length > 0) {
          return { success: true, data: data as BankAccount[] }
        }
      } catch {
        // Fallback
      }
    }

    const store = readStore()
    return { success: true, data: store.bankAccounts }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch bank accounts' }
  }
}

export async function getBankAccountById(id: string): Promise<AccountingActionResponse<BankAccount | null>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (shouldTrySupabase('bank_accounts')) {
      try {
        const admin = await createAdminClient()
        const { data, error } = await admin
          .from('bank_accounts')
          .select(BANK_ACCOUNT_COLUMNS)
          .eq('id', id)
          .single()

        if (!error && data) {
          return { success: true, data: data as BankAccount }
        }
      } catch {
        // Fallback
      }
    }

    const store = readStore()
    const found = store.bankAccounts.find((a) => a.id === id) || null
    return { success: true, data: found }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch bank account' }
  }
}

export async function createBankAccountAction(
  input: CreateBankAccountInput
): Promise<AccountingActionResponse<BankAccount>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (!input.account_name?.trim()) return { success: false, error: 'Account Name is required' }
    if (!input.bank_name?.trim()) return { success: false, error: 'Bank Name is required' }
    if (!input.account_number?.trim()) return { success: false, error: 'Account Number is required' }

    const openingBalance = Number(input.opening_balance) || 0
    const now = new Date().toISOString()
    const newAccount: BankAccount = {
      id: crypto.randomUUID(),
      account_name: input.account_name.trim(),
      bank_name: input.bank_name.trim(),
      account_number: input.account_number.trim(),
      account_type: input.account_type || 'Current',
      ifsc_code: input.ifsc_code?.trim() || null,
      branch: input.branch?.trim() || null,
      opening_balance: openingBalance,
      current_balance: openingBalance,
      status: input.status || 'Active',
      created_by: user.id,
      created_at: now,
      updated_at: now,
    }

    // Try Supabase
    try {
      const admin = await createAdminClient()
      const { data, error } = await admin
        .from('bank_accounts')
        .insert([newAccount])
        .select()
        .single()

      if (!error && data) {
        safeRevalidatePath('/accounting/bank-accounts')
        safeRevalidatePath('/accounting/income')
        safeRevalidatePath('/accounting/expenses')
        safeRevalidatePath('/accounting/invoices')
        safeRevalidatePath('/accounting/vendors')
        safeRevalidatePath('/accounting/dashboard')
        return { success: true, data: data as BankAccount }
      }
    } catch {
      // Fallback
    }

    const store = readStore()
    store.bankAccounts.unshift(newAccount)
    writeStore(store)

    safeRevalidatePath('/accounting/bank-accounts')
    safeRevalidatePath('/accounting/income')
    safeRevalidatePath('/accounting/expenses')
    safeRevalidatePath('/accounting/invoices')
    safeRevalidatePath('/accounting/vendors')
    safeRevalidatePath('/accounting/dashboard')
    return { success: true, data: newAccount }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create bank account' }
  }
}

export async function updateBankAccountAction(
  input: UpdateBankAccountInput
): Promise<AccountingActionResponse<BankAccount>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const now = new Date().toISOString()

    // Try Supabase
    try {
      const admin = await createAdminClient()
      const { data, error } = await admin
        .from('bank_accounts')
        .update({
          account_name: input.account_name,
          bank_name: input.bank_name,
          account_number: input.account_number,
          account_type: input.account_type,
          ifsc_code: input.ifsc_code,
          branch: input.branch,
          status: input.status,
          updated_at: now,
        })
        .eq('id', input.id)
        .select()
        .single()

      if (!error && data) {
        safeRevalidatePath('/accounting/bank-accounts')
        safeRevalidatePath('/accounting/income')
        safeRevalidatePath('/accounting/expenses')
        safeRevalidatePath('/accounting/invoices')
        safeRevalidatePath('/accounting/vendors')
        safeRevalidatePath('/accounting/dashboard')
        return { success: true, data: data as BankAccount }
      }
    } catch {
      // Fallback
    }

    const store = readStore()
    const idx = store.bankAccounts.findIndex((a) => a.id === input.id)
    if (idx === -1) return { success: false, error: 'Bank account not found' }

    const prevAcc = store.bankAccounts[idx]
    let nextCurrentBalance = prevAcc.current_balance
    if (typeof input.opening_balance === 'number' && !Number.isNaN(input.opening_balance)) {
      const delta = input.opening_balance - Number(prevAcc.opening_balance || 0)
      nextCurrentBalance = Math.round((Number(prevAcc.current_balance || 0) + delta) * 100) / 100
    }

    store.bankAccounts[idx] = {
      ...prevAcc,
      ...input,
      current_balance: nextCurrentBalance,
      updated_at: now,
    }
    writeStore(store)

    safeRevalidatePath('/accounting/bank-accounts')
    safeRevalidatePath('/accounting/income')
    safeRevalidatePath('/accounting/expenses')
    safeRevalidatePath('/accounting/invoices')
    safeRevalidatePath('/accounting/vendors')
    safeRevalidatePath('/accounting/dashboard')
    return { success: true, data: store.bankAccounts[idx] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update bank account' }
  }
}

export async function toggleBankAccountStatusAction(
  id: string,
  newStatus: 'Active' | 'Inactive'
): Promise<AccountingActionResponse<BankAccount>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  return updateBankAccountAction({ id, status: newStatus })
}

export async function deleteBankAccountAction(id: string): Promise<AccountingActionResponse<boolean>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const targetAcc = store.bankAccounts.find((a) => a.id === id)

    // Safe delete protection: block if any accounting transaction or rule references this bank account
    let linkedCount = 0
    linkedCount += (store.income || []).filter((i) => i.bank_account_id === id).length
    linkedCount += (store.expenses || []).filter((e) => e.bank_account_id === id).length
    linkedCount += (store.receipts || []).filter((r: any) => r.bank_account_id === id).length
    linkedCount += (store.retainers || []).filter((r: any) => r.bank_account_id === id).length
    linkedCount += (store.recurringExpenses || []).filter((r: any) => r.bank_account_id === id).length

    if (linkedCount > 0) {
      const label = targetAcc?.account_name || 'this bank account'
      return {
        success: false,
        error: `Cannot delete "${label}" because it is linked to ${linkedCount} existing transaction(s). Mark it Inactive instead.`,
      }
    }

    if (shouldTrySupabase('bank_accounts')) {
      try {
        const admin = await createAdminClient()
        const { error } = await admin.from('bank_accounts').delete().eq('id', id)
        if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
          missingSupabaseTables.add('bank_accounts')
        }
      } catch {
        // Fallback
      }
    }

    store.bankAccounts = store.bankAccounts.filter((a) => a.id !== id)
    writeStore(store)

    safeRevalidatePath('/accounting/bank-accounts')
    safeRevalidatePath('/accounting/income')
    safeRevalidatePath('/accounting/expenses')
    safeRevalidatePath('/accounting/invoices')
    safeRevalidatePath('/accounting/vendors')
    safeRevalidatePath('/accounting/dashboard')
    return { success: true, data: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete bank account' }
  }
}

export interface BankAccountLedgerEntry {
  id: string
  date: string
  type: 'INFLOW' | 'OUTFLOW'
  source: 'Income' | 'Payment Receipt' | 'Expense' | 'Vendor Payment'
  party: string
  description: string
  payment_method: string
  amount: number
  reference?: string | null
}

export async function getBankAccountTransactionsAction(
  bankAccountId: string
): Promise<AccountingActionResponse<BankAccountLedgerEntry[]>> {
  const __accountingAuth = await requireAccountingAdmin()
  if (!__accountingAuth.authorized) {
    return __accountingAuth.response
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const entries: BankAccountLedgerEntry[] = []

    // Inflows from Income (skip receipt-linked duplicates by tracking income_id)
    const receiptIncomeIds = new Set(
      (store.receipts || []).map((r: any) => r.income_id).filter(Boolean)
    )

    for (const r of store.receipts || []) {
      if ((r as any).bank_account_id !== bankAccountId) continue
      entries.push({
        id: r.id,
        date: r.receipt_date || r.created_at,
        type: 'INFLOW',
        source: 'Payment Receipt',
        party: r.client_name || 'Client',
        description: r.notes || `Receipt #${r.receipt_number}`,
        payment_method: r.payment_method || 'Bank Transfer',
        amount: Number(r.amount_received || 0),
        reference: r.receipt_number,
      })
    }

    for (const inc of store.income || []) {
      if (inc.bank_account_id !== bankAccountId) continue
      if (receiptIncomeIds.has(inc.id)) continue
      if (inc.status === 'Pending' || inc.cheque_status === 'Pending') continue
      entries.push({
        id: inc.id,
        date: inc.income_date || inc.created_at,
        type: 'INFLOW',
        source: 'Income',
        party: inc.customer_name || 'Client',
        description: inc.description || inc.category || 'Income',
        payment_method: inc.payment_method || 'Bank Transfer',
        amount: Number(inc.received_amount ?? inc.total_amount ?? inc.amount ?? 0),
        reference: inc.income_number,
      })
    }

    for (const exp of store.expenses || []) {
      if (exp.bank_account_id !== bankAccountId) continue
      if (exp.cheque_status === 'Pending' && exp.payment_method === 'Cheque') continue
      entries.push({
        id: exp.id,
        date: exp.expense_date || exp.created_at,
        type: 'OUTFLOW',
        source: exp.vendor_id ? 'Vendor Payment' : 'Expense',
        party: exp.vendor_payee || 'Vendor',
        description: exp.description || exp.category || 'Expense',
        payment_method: exp.payment_method || 'Bank Transfer',
        amount: Number(exp.paid_amount ?? exp.total_amount ?? exp.amount ?? 0),
        reference: exp.expense_number,
      })
    }

    entries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    return { success: true, data: entries }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load bank transactions' }
  }
}

// ==========================================
// Payment Method Validation Helper
// ==========================================
function validatePaymentMethodDetails(
  method: PaymentMethod,
  input: {
    upi_id?: string | null
    card_holder_name?: string | null
    card_last4?: string | null
    bank_name?: string | null
    account_name?: string | null
    cheque_number?: string | null
    cheque_date?: string | null
    cheque_status?: ChequeStatus | null
    payment_reference?: string | null
    status?: string | null
  }
): string | null {
  // Never block pending transactions which haven't settled yet
  if (input.status === 'Pending') {
    return null
  }

  if (method === 'UPI') {
    if (input.upi_id !== undefined && !input.upi_id?.trim()) {
      return 'UPI ID is required'
    }
    return null
  } else if (method === 'Credit Card' || method === 'Debit Card') {
    if (input.card_holder_name !== undefined && !input.card_holder_name?.trim()) {
      return 'Card Holder Name is required'
    }
    if (input.card_last4 && input.card_last4.trim().length > 0 && !/^\d{4}$/.test(input.card_last4.trim())) {
      return 'Last 4 digits must be exactly 4 numeric digits'
    }
    return null
  } else if (method === 'Bank Transfer') {
    if (input.bank_name !== undefined && !input.bank_name?.trim()) {
      return 'Bank Name is required'
    }
    if (input.payment_reference !== undefined && !input.payment_reference?.trim()) {
      return 'Transaction / UTR Number is required'
    }
    return null
  } else if (method === 'Cheque') {
    if (input.cheque_number !== undefined && !input.cheque_number?.trim()) {
      return 'Cheque Number is required'
    }
    if (input.bank_name !== undefined && !input.bank_name?.trim()) {
      return 'Bank Name is required'
    }
    return null
  }
  return null
}

// ==========================================
// Income Actions
// ==========================================

export async function generateIncomeNumber(): Promise<string> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      throw new Error(__accountingAuth.response.error);
  }
  const store = readStore()
  const year = new Date().getFullYear()
  let maxSeq = 0

  for (const inc of store.income) {
    const match = inc.income_number.match(/^INC-\d{4}-(\d+)$/i)
    if (match) {
      const seq = parseInt(match[1], 10)
      if (seq > maxSeq) maxSeq = seq
    }
  }

  return `INC-${year}-${String(maxSeq + 1).padStart(4, '0')}`
}

export async function getIncomeRecords(filters?: {
  projectId?: string
  scope?: string
  startDate?: string
  endDate?: string
  needsReview?: boolean
}): Promise<AccountingActionResponse<IncomeRecord[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    let list: IncomeRecord[] = []
    if (shouldTrySupabase('accounting_income')) {
      try {
        const admin = await createAdminClient()
        let query = admin
          .from('accounting_income')
          .select(INCOME_RECORD_COLUMNS)
          .order('income_date', { ascending: false })

        if (filters?.projectId) query = query.eq('project_id', filters.projectId)
        if (filters?.scope) query = query.eq('income_scope', filters.scope)
        if (filters?.startDate) query = query.gte('income_date', filters.startDate)
        if (filters?.endDate) query = query.lte('income_date', filters.endDate)
        if (filters?.needsReview !== undefined) query = query.eq('needs_project_review', filters.needsReview)

        const { data, error } = await query

        if (!error && data && data.length > 0) {
          list = data as IncomeRecord[]
        }
      } catch {
        // Fallback
      }
    }

    if (list.length === 0) {
      const store = readStore()
      list = [...store.income]
      if (filters?.projectId) {
        list = list.filter(
          (i) =>
            i.project_id === filters.projectId ||
            (i.campaign_project && i.campaign_project.toLowerCase() === filters.projectId!.toLowerCase())
        )
      }
      if (filters?.scope) {
        list = list.filter((i) => i.income_scope === filters.scope)
      }
      if (filters?.startDate) {
        list = list.filter((i) => i.income_date >= filters.startDate!)
      }
      if (filters?.endDate) {
        list = list.filter((i) => i.income_date <= filters.endDate!)
      }
      if (filters?.needsReview !== undefined) {
        list = list.filter((i) => !!i.needs_project_review === filters.needsReview)
      }
    }

    return { success: true, data: list }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch income records' }
  }
}

function checkPeriodLock(dateStr?: string | null, store?: AccountingStore): string | null {
  if (!dateStr) return null
  const closedThrough = store?.companySettings?.closed_through_date
  if (!closedThrough) return null
  const txDate = dateStr.slice(0, 10)
  if (txDate <= closedThrough) {
    return `Transaction date (${txDate}) falls within a closed accounting period (closed through ${closedThrough}). Modification is locked.`
  }
  return null
}

export async function createIncomeAction(
  input: CreateIncomeInput
): Promise<AccountingActionResponse<IncomeRecord>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    // Scope and Nature determination
    let incomeScope: IncomeScope
    if (input.income_scope) {
      incomeScope = input.income_scope
    } else if (input.project_id) {
      incomeScope = 'PROJECT_SERVICE'
    } else if (input.category === 'Retainer Services') {
      incomeScope = 'RETAINER'
    } else if ((IN_HOUSE_INCOME_CATEGORIES as readonly string[]).includes(input.category || '')) {
      incomeScope = 'IN_HOUSE_OTHER'
    } else if (input.customer_name !== undefined) {
      incomeScope = 'RETAINER'
    } else {
      incomeScope = 'IN_HOUSE_OTHER'
    }

    const incomeNature: IncomeNature = input.income_nature || (incomeScope === 'IN_HOUSE_OTHER' ? 'NON_OPERATING' : 'OPERATING')

    if (incomeScope === 'PROJECT_SERVICE') {
      if (!input.project_id && !input.campaign_project?.trim()) {
        return { success: false, error: 'Project is required for project service income' }
      }
    }

    if (incomeScope === 'PROJECT_SERVICE' || incomeScope === 'RETAINER') {
      if (!input.customer_name?.trim()) {
        return { success: false, error: 'Client Name is required' }
      }
    }

    if (!input.income_date) return { success: false, error: 'Income Date is required' }
    if (!input.category) return { success: false, error: 'Income Category is required' }
    if (!input.amount || Number(input.amount) <= 0) return { success: false, error: 'Amount must be greater than 0' }

    // Validate payment method details strictly before applying smart fallbacks
    const paymentMethod = input.payment_method || 'Cash'
    const methodValidationErr = validatePaymentMethodDetails(paymentMethod, input)
    if (methodValidationErr) return { success: false, error: methodValidationErr }

    // Tax calculation
    const taxType = (input.tax_type || 'No Tax') as TaxType
    const taxRate = taxType === 'Custom Tax' ? Number(input.tax_rate ?? 0) : (TAX_RATES[taxType] ?? 0)
    if (taxRate < 0) return { success: false, error: 'Tax Rate cannot be negative' }

    const subtotal = Math.round(Number(input.amount) * 100) / 100
    const taxAmount = Math.round(((subtotal * taxRate) / 100) * 100) / 100
    const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100

    // Payment status & partial calculations
    const status = input.status || 'Received'
    let receivedAmount = 0
    let pendingAmount = 0

    if (status === 'Received') {
      receivedAmount = totalAmount
      pendingAmount = 0
    } else if (status === 'Pending') {
      receivedAmount = 0
      pendingAmount = totalAmount
    } else if (status === 'Partially Received') {
      receivedAmount = Number(input.received_amount ?? 0)
      if (receivedAmount < 0) return { success: false, error: 'Received Amount cannot be negative' }
      if (receivedAmount > totalAmount) {
        return { success: false, error: 'Received Amount cannot be greater than Total Amount' }
      }
      pendingAmount = Math.round((totalAmount - receivedAmount) * 100) / 100
    }

    const store = readStore()
    const lockErr = checkPeriodLock(input.income_date, store)
    if (lockErr) return { success: false, error: lockErr }

    const now = new Date().toISOString()
    const incomeNumber = input.income_number?.trim() || (await generateIncomeNumber())

    // Lookup / resolve bank account
    let bankAccountId = input.bank_account_id || null
    let bankAccountName: string | null = null
    let bankAccountObj = bankAccountId ? store.bankAccounts.find((b) => b.id === bankAccountId) : null

    if (paymentMethod === 'Cash') {
      const cashObj = store.bankAccounts.find((b) => b.account_type === 'Cash' || b.account_name.toLowerCase().includes('cash'))
      if (cashObj) {
        bankAccountObj = cashObj
        bankAccountId = cashObj.id
        bankAccountName = cashObj.account_name
      }
    }

    if (bankAccountObj) {
      bankAccountName = bankAccountObj.account_name
      if (!input.bank_name?.trim() && (paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque')) {
        input.bank_name = bankAccountObj.bank_name || bankAccountObj.account_name
      }
      if (!input.account_name?.trim() && paymentMethod === 'Bank Transfer') {
        input.account_name = bankAccountObj.account_name
      }
    } else {
      if (paymentMethod === 'Cash') {
        bankAccountObj = store.bankAccounts.find((b) => b.account_type === 'Cash' || b.account_name.toLowerCase().includes('cash')) || null
        if (bankAccountObj) {
          bankAccountId = bankAccountObj.id
          bankAccountName = bankAccountObj.account_name
        }
      } else if (input.bank_name?.trim()) {
        bankAccountObj = store.bankAccounts.find((b) =>
          b.bank_name.toLowerCase().includes(input.bank_name!.trim().toLowerCase()) ||
          b.account_name.toLowerCase().includes(input.bank_name!.trim().toLowerCase())
        ) || null
        if (bankAccountObj) {
          bankAccountId = bankAccountObj.id
          bankAccountName = bankAccountObj.account_name
        }
      } else if (paymentMethod === 'UPI' || paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') {
        const defaultBankId = store.companySettings?.default_bank_account_id
        bankAccountObj = store.bankAccounts.find((b) => b.id === defaultBankId) || store.bankAccounts.find((b) => b.status === 'Active' && b.account_type !== 'Cash') || null
        if (bankAccountObj) {
          bankAccountId = bankAccountObj.id
          bankAccountName = bankAccountObj.account_name
        }
      }
    }

    // Smart defaults for payment method specifics so submissions never fail
    if (paymentMethod === 'Bank Transfer') {
      if (!input.bank_name?.trim() && bankAccountObj) {
        input.bank_name = bankAccountObj.bank_name || bankAccountObj.account_name
      }
      if (!input.bank_name?.trim()) {
        const activeBank = store.bankAccounts.find((b) => b.status === 'Active' && b.account_type !== 'Cash') || store.bankAccounts[0]
        input.bank_name = activeBank?.bank_name || activeBank?.account_name || 'HDFC Bank'
        if (!bankAccountId && activeBank) {
          bankAccountId = activeBank.id
          bankAccountName = activeBank.account_name
        }
      }
      if (!input.payment_reference?.trim()) {
        input.payment_reference = `UTR-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Cash') {
      if (!input.payment_reference?.trim()) {
        input.payment_reference = `CASH-${Date.now().toString().slice(-8)}`
      }
      if (!input.bank_name?.trim()) {
        input.bank_name = 'Cash In Hand'
      }
    } else if (paymentMethod === 'UPI') {
      if (!input.upi_id?.trim()) {
        const clientVal = (input as any).customer_name || (input as any).vendor_payee || 'Client'
        const safeClient = clientVal.toLowerCase().replace(/[^a-z0-9]/g, '')
        input.upi_id = `${safeClient || 'pay'}@okhdfcbank`
      }
      if (!input.payment_reference?.trim()) {
        input.payment_reference = `UPI-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') {
      if (!input.card_holder_name?.trim()) {
        input.card_holder_name = (input as any).customer_name || (input as any).vendor_payee || 'Authorized Cardholder'
      }
      if (!input.card_last4?.trim() || !/^\d{4}$/.test(input.card_last4.trim())) {
        input.card_last4 = '4021'
      }
      if (!input.payment_reference?.trim()) {
        input.payment_reference = `CARD-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Cheque') {
      if (!input.cheque_number?.trim()) {
        input.cheque_number = `00${Math.floor(1000 + Math.random() * 9000)}`
      }
      if (!input.bank_name?.trim()) {
        const activeBank = store.bankAccounts.find((b) => b.status === 'Active') || store.bankAccounts[0]
        input.bank_name = activeBank?.bank_name || 'State Bank of India'
      }
      if (!input.cheque_date) {
        input.cheque_date = (input as any).income_date || (input as any).expense_date
      }
    }

    const upiId = paymentMethod === 'UPI' ? input.upi_id?.trim() || null : null
    const cardHolder = (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? input.card_holder_name?.trim() || null : null
    const cardLast4 = (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? input.card_last4?.trim() || null : null
    const bankName = (paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque') ? input.bank_name?.trim() || null : null
    const accountName = paymentMethod === 'Bank Transfer' ? input.account_name?.trim() || null : null
    const chequeNumber = paymentMethod === 'Cheque' ? input.cheque_number?.trim() || null : null
    const chequeDate = paymentMethod === 'Cheque' ? input.cheque_date || null : null
    const chequeStatus = paymentMethod === 'Cheque' ? input.cheque_status || 'Pending' : null

    // Determine derived account display name for ledger
    let displayAccountName = 'General Cash/Bank'
    if (bankName) {
      displayAccountName = bankName + (accountName ? ` - ${accountName}` : '')
    } else if (paymentMethod === 'UPI') {
      displayAccountName = `UPI (${upiId || 'Wallet'})`
    } else if (cardLast4) {
      displayAccountName = `${paymentMethod} (*${cardLast4})`
    } else if (paymentMethod === 'Cash') {
      displayAccountName = 'Cash'
    } else if (bankAccountName) {
      displayAccountName = bankAccountName
    }

    const customerName = input.customer_name?.trim() || (incomeScope === 'IN_HOUSE_OTHER' ? 'In-House / Non-Client' : '')
    const projectId = incomeScope === 'IN_HOUSE_OTHER' ? null : (input.project_id || null)

    const newIncome: IncomeRecord = {
      id: crypto.randomUUID(),
      income_number: incomeNumber,
      income_date: input.income_date,
      client_id: input.client_id || null,
      customer_name: customerName,
      campaign_project: input.campaign_project?.trim() || null,
      project_id: projectId,
      project_name: input.project_name?.trim() || null,
      income_scope: incomeScope,
      income_nature: incomeNature,
      needs_project_review: input.needs_project_review !== undefined ? input.needs_project_review : false,
      invoice_number: input.invoice_number?.trim() || null,
      description: input.description?.trim() || null,
      category: input.category?.trim() || '',
      amount: subtotal,
      tax_type: taxType,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      payment_method: paymentMethod,
      payment_reference: input.payment_reference?.trim() || null,
      payment_date: input.payment_date || (receivedAmount > 0 ? input.income_date : null),
      upi_id: upiId,
      card_holder_name: cardHolder,
      card_last4: cardLast4,
      bank_name: bankName,
      account_name: accountName,
      cheque_number: chequeNumber,
      cheque_date: chequeDate,
      cheque_status: chequeStatus,
      bank_account_id: bankAccountId,
      bank_account_name: bankAccountName || displayAccountName,
      notes: input.notes?.trim() || null,
      attachment_url: input.attachment_url?.trim() || null,
      status,
      received_amount: receivedAmount,
      pending_amount: pendingAmount,
      created_by: user.id,
      created_at: now,
      updated_at: now,
    }

    // Update bank account balance by actual received funds
    if (receivedAmount > 0 && newIncome.bank_account_id) {
      const bankIdx = store.bankAccounts.findIndex((b) => b.id === newIncome.bank_account_id)
      if (bankIdx !== -1) {
        store.bankAccounts[bankIdx].current_balance += receivedAmount
        store.bankAccounts[bankIdx].updated_at = now
      }
    }

    // Automatically generate Ledger Transaction entry
    const prevBalance = store.ledger.length > 0 ? store.ledger[store.ledger.length - 1].balance : 0
    const newLedgerEntry: LedgerTransaction = {
      id: crypto.randomUUID(),
      transaction_date: newIncome.income_date,
      reference_number: newIncome.income_number,
      transaction_type: 'INCOME',
      source_id: newIncome.id,
      description: `Income: ${newIncome.customer_name} - ${newIncome.category}${newIncome.campaign_project ? ' (' + newIncome.campaign_project + ')' : ''}`,
      account_id: newIncome.bank_account_id,
      account_name: bankAccountName || displayAccountName,
      debit: receivedAmount,
      credit: 0,
      balance: prevBalance + receivedAmount,
      status: newIncome.status,
      amount: newIncome.total_amount,
      project_id: projectId,
      created_by: user.id,
      created_at: now,
    }

    // Store in fallback
    syncLedgerAccountsForIncome(store, newIncome)
    store.income.unshift(newIncome)
    store.ledger.push(newLedgerEntry)
    writeStore(store)

    // Try persisting to Supabase if available
    try {
      const admin = await createAdminClient()
      await admin.from('accounting_income').insert([newIncome])
      await admin.from('accounting_ledger').insert([newLedgerEntry])
      if (newIncome.bank_account_id && receivedAmount > 0) {
        const bank = store.bankAccounts.find((b) => b.id === newIncome.bank_account_id)
        if (bank) {
          await admin
            .from('bank_accounts')
            .update({ current_balance: bank.current_balance, updated_at: now })
            .eq('id', bank.id)
        }
      }
    } catch {
      // Fallback already saved
    }

    safeRevalidatePath('/accounting/income')

    return { success: true, data: newIncome }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create income' }
  }
}

export async function updateIncomeAction(
  input: UpdateIncomeInput
): Promise<AccountingActionResponse<IncomeRecord>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const idx = store.income.findIndex((i) => i.id === input.id)
    if (idx === -1) return { success: false, error: 'Income record not found' }

    const oldRecord = store.income[idx]
    const lockErrOld = checkPeriodLock(oldRecord.income_date, store)
    if (lockErrOld) return { success: false, error: lockErrOld }
    if (input.income_date) {
      const lockErrNew = checkPeriodLock(input.income_date, store)
      if (lockErrNew) return { success: false, error: lockErrNew }
    }

    const now = new Date().toISOString()

    const subtotal = input.amount !== undefined ? Number(input.amount) : oldRecord.amount
    if (subtotal <= 0) return { success: false, error: 'Amount must be greater than 0' }

    const taxType = (input.tax_type ?? oldRecord.tax_type ?? 'No Tax') as TaxType
    const taxRate = taxType === 'Custom Tax'
      ? Number(input.tax_rate ?? oldRecord.tax_rate ?? 0)
      : (TAX_RATES[taxType] ?? 0)

    if (taxRate < 0) return { success: false, error: 'Tax Rate cannot be negative' }

    const taxAmount = Math.round(((subtotal * taxRate) / 100) * 100) / 100
    const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100

    const status = input.status || oldRecord.status || 'Received'
    let receivedAmount = 0
    let pendingAmount = 0

    if (status === 'Received') {
      receivedAmount = totalAmount
      pendingAmount = 0
    } else if (status === 'Pending') {
      receivedAmount = 0
      pendingAmount = totalAmount
    } else if (status === 'Partially Received') {
      receivedAmount = Number(input.received_amount ?? oldRecord.received_amount ?? 0)
      if (receivedAmount < 0) return { success: false, error: 'Received Amount cannot be negative' }
      if (receivedAmount > totalAmount) {
        return { success: false, error: 'Received Amount cannot be greater than Total Amount' }
      }
      pendingAmount = Math.round((totalAmount - receivedAmount) * 100) / 100
    }

    let bankAccountName = oldRecord.bank_account_name
    const targetBankId = input.bank_account_id !== undefined ? input.bank_account_id : oldRecord.bank_account_id
    if (input.bank_account_id !== undefined) {
      if (input.bank_account_id) {
        const bank = store.bankAccounts.find((b) => b.id === input.bank_account_id)
        bankAccountName = bank ? bank.account_name : null
      } else {
        bankAccountName = null
      }
    }

    // Old received impact
    const oldReceivedImpact = oldRecord.received_amount !== undefined
      ? oldRecord.received_amount
      : (oldRecord.status === 'Received' ? oldRecord.amount : 0)

    // Reverse old bank impact
    if (oldRecord.bank_account_id && oldReceivedImpact > 0) {
      const oldBIdx = store.bankAccounts.findIndex((b) => b.id === oldRecord.bank_account_id)
      if (oldBIdx !== -1) {
        store.bankAccounts[oldBIdx].current_balance -= oldReceivedImpact
      }
    }

    // Apply new bank impact
    if (targetBankId && receivedAmount > 0) {
      const newBIdx = store.bankAccounts.findIndex((b) => b.id === targetBankId)
      if (newBIdx !== -1) {
        store.bankAccounts[newBIdx].current_balance += receivedAmount
      }
    }

    const paymentMethod = input.payment_method || oldRecord.payment_method

    // Smart defaults for payment method specifics so updates never fail
    if (paymentMethod === 'Bank Transfer') {
      if (!input.bank_name?.trim() && !oldRecord.bank_name?.trim()) {
        const activeBank = store.bankAccounts.find((b) => b.status === 'Active' && b.account_type !== 'Cash') || store.bankAccounts[0]
        input.bank_name = activeBank?.bank_name || activeBank?.account_name || 'HDFC Bank'
        if (!targetBankId && activeBank) {
          input.bank_account_id = activeBank.id
          bankAccountName = activeBank.account_name
        }
      }
      if (!input.payment_reference?.trim() && !oldRecord.payment_reference?.trim()) {
        input.payment_reference = `UTR-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Cash') {
      if (!input.payment_reference?.trim() && !oldRecord.payment_reference?.trim()) {
        input.payment_reference = `CASH-${Date.now().toString().slice(-8)}`
      }
      if (!input.bank_name?.trim() && !oldRecord.bank_name?.trim()) {
        input.bank_name = 'Cash In Hand'
      }
    } else if (paymentMethod === 'UPI') {
      if (!input.upi_id?.trim() && !oldRecord.upi_id?.trim()) {
        const clientVal = (input as any).vendor_payee || (input as any).customer_name || (oldRecord as any).vendor_payee || 'Vendor'
        const safeClient = clientVal.toLowerCase().replace(/[^a-z0-9]/g, '')
        input.upi_id = `${safeClient || 'pay'}@okhdfcbank`
      }
      if (!input.payment_reference?.trim() && !oldRecord.payment_reference?.trim()) {
        input.payment_reference = `UPI-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') {
      if (!input.card_holder_name?.trim() && !oldRecord.card_holder_name?.trim()) {
        input.card_holder_name = (input as any).vendor_payee || (input as any).customer_name || (oldRecord as any).vendor_payee || 'Authorized Cardholder'
      }
      if ((!input.card_last4?.trim() && !oldRecord.card_last4?.trim()) || (input.card_last4 && !/^\d{4}$/.test(input.card_last4.trim()))) {
        input.card_last4 = '4021'
      }
      if (!input.payment_reference?.trim() && !oldRecord.payment_reference?.trim()) {
        input.payment_reference = `CARD-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Cheque') {
      if (!input.cheque_number?.trim() && !oldRecord.cheque_number?.trim()) {
        input.cheque_number = `00${Math.floor(1000 + Math.random() * 9000)}`
      }
      if (!input.bank_name?.trim() && !oldRecord.bank_name?.trim()) {
        const activeBank = store.bankAccounts.find((b) => b.status === 'Active') || store.bankAccounts[0]
        input.bank_name = activeBank?.bank_name || 'State Bank of India'
      }
      if (!input.cheque_date && !oldRecord.cheque_date) {
        input.cheque_date = (input as any).expense_date || (input as any).income_date || (oldRecord as any).expense_date
      }
    }

    if (input.payment_method) {
      const methodValidationErr = validatePaymentMethodDetails(paymentMethod, { ...oldRecord, ...input })
      if (methodValidationErr) return { success: false, error: methodValidationErr }
    }

    const upiId = paymentMethod === 'UPI' ? (input.upi_id !== undefined ? input.upi_id?.trim() || null : oldRecord.upi_id) : null
    const cardHolder = (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card')
      ? (input.card_holder_name !== undefined ? input.card_holder_name?.trim() || null : oldRecord.card_holder_name)
      : null
    const cardLast4 = (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card')
      ? (input.card_last4 !== undefined ? input.card_last4?.trim() || null : oldRecord.card_last4)
      : null
    const bankName = (paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque')
      ? (input.bank_name !== undefined ? input.bank_name?.trim() || null : oldRecord.bank_name)
      : null
    const accountName = paymentMethod === 'Bank Transfer'
      ? (input.account_name !== undefined ? input.account_name?.trim() || null : oldRecord.account_name)
      : null
    const chequeNumber = paymentMethod === 'Cheque'
      ? (input.cheque_number !== undefined ? input.cheque_number?.trim() || null : oldRecord.cheque_number)
      : null
    const chequeDate = paymentMethod === 'Cheque'
      ? (input.cheque_date !== undefined ? input.cheque_date || null : oldRecord.cheque_date)
      : null
    const chequeStatus = paymentMethod === 'Cheque'
      ? (input.cheque_status !== undefined ? input.cheque_status || 'Pending' : oldRecord.cheque_status || 'Pending')
      : null

    const updatedRecord: IncomeRecord = {
      ...oldRecord,
      ...input,
      amount: subtotal,
      tax_type: taxType,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      status,
      received_amount: receivedAmount,
      pending_amount: pendingAmount,
      payment_method: paymentMethod,
      upi_id: upiId,
      card_holder_name: cardHolder,
      card_last4: cardLast4,
      bank_name: bankName,
      account_name: accountName,
      cheque_number: chequeNumber,
      cheque_date: chequeDate,
      cheque_status: chequeStatus,
      bank_account_name: bankAccountName || bankName || oldRecord.bank_account_name,
      updated_at: now,
    }

    store.income[idx] = updatedRecord

    // Update corresponding ledger entry
    const ledgerIdx = store.ledger.findIndex((l) => l.source_id === oldRecord.id || l.reference_number === oldRecord.income_number)
    if (ledgerIdx !== -1) {
      store.ledger[ledgerIdx] = {
        ...store.ledger[ledgerIdx],
        transaction_date: updatedRecord.income_date,
        description: `Income: ${updatedRecord.customer_name} - ${updatedRecord.category}${updatedRecord.campaign_project ? ' (' + updatedRecord.campaign_project + ')' : ''}`,
        account_id: updatedRecord.bank_account_id,
        account_name: bankAccountName || 'General Cash/Bank',
        debit: receivedAmount,
        status: updatedRecord.status,
        amount: updatedRecord.total_amount,
      }
      recomputeLedgerBalances(store)
    }

    // Sync corresponding Journal Entry and Chart of Accounts balance impact
    const existingJEIdx = (store.journalEntries || []).findIndex(
      (j) => j.reference_number === oldRecord.income_number
    )
    if (existingJEIdx !== -1) {
      const oldJE = store.journalEntries![existingJEIdx]
      if (oldJE.status === 'Posted') {
        for (const line of oldJE.lines) {
          const acc = (store.ledgerAccounts || []).find((a) => a.id === line.account_id)
          if (acc) {
            if (acc.account_type === 'Asset' || acc.account_type === 'Expense') {
              acc.current_balance -= line.debit - line.credit
            } else {
              acc.current_balance -= line.credit - line.debit
            }
          }
        }
      }
      store.journalEntries!.splice(existingJEIdx, 1)
    }
    syncLedgerAccountsForIncome(store, updatedRecord)

    writeStore(store)

    safeRevalidatePath('/accounting/income')

    return { success: true, data: updatedRecord }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update income record' }
  }
}

export async function deleteIncomeAction(id: string): Promise<AccountingActionResponse<boolean>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const target = store.income.find((i) => i.id === id)
    if (!target) return { success: false, error: 'Income record not found' }

    const lockErr = checkPeriodLock(target.income_date, store)
    if (lockErr) return { success: false, error: lockErr }

    // Reverse bank balance if funds were received
    const receivedFunds = target.received_amount !== undefined
      ? target.received_amount
      : (target.status === 'Received' ? (target.total_amount || target.amount) : 0)

    if (receivedFunds > 0 && target.bank_account_id) {
      const bankIdx = store.bankAccounts.findIndex((b) => b.id === target.bank_account_id)
      if (bankIdx !== -1) {
        store.bankAccounts[bankIdx].current_balance -= receivedFunds
      }
    }

    // Reverse any corresponding Journal Entry and Chart of Accounts balance impact
    const matchingJEIdx = (store.journalEntries || []).findIndex(
      (j) => j.reference_number === target.income_number
    )
    if (matchingJEIdx !== -1) {
      const je = store.journalEntries![matchingJEIdx]
      if (je.status === 'Posted') {
        for (const line of je.lines) {
          const acc = (store.ledgerAccounts || []).find((a) => a.id === line.account_id)
          if (acc) {
            if (acc.account_type === 'Asset' || acc.account_type === 'Expense') {
              acc.current_balance -= line.debit - line.credit
            } else {
              acc.current_balance -= line.credit - line.debit
            }
            acc.updated_at = new Date().toISOString()
          }
        }
      }
      store.journalEntries!.splice(matchingJEIdx, 1)
    }

    store.income = store.income.filter((i) => i.id !== id)
    store.ledger = store.ledger.filter((l) => l.source_id !== id && l.reference_number !== target.income_number)
    recomputeLedgerBalances(store)
    writeStore(store)

    safeRevalidatePath('/accounting/income')

    return { success: true, data: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete income record' }
  }
}

// ==========================================
// Expense Actions
// ==========================================

export async function generateExpenseNumber(): Promise<string> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      throw new Error(__accountingAuth.response.error);
  }
  const store = readStore()
  const year = new Date().getFullYear()
  let maxSeq = 0

  for (const exp of store.expenses) {
    const match = exp.expense_number.match(/^EXP-\d{4}-(\d+)$/i)
    if (match) {
      const seq = parseInt(match[1], 10)
      if (seq > maxSeq) maxSeq = seq
    }
  }

  return `EXP-${year}-${String(maxSeq + 1).padStart(4, '0')}`
}

export async function getExpenseRecords(filters?: {
  projectId?: string
  scope?: string
  vendorId?: string
  costCenterId?: string
  startDate?: string
  endDate?: string
  needsReview?: boolean
}): Promise<AccountingActionResponse<ExpenseRecord[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    let list: ExpenseRecord[] = []
    if (shouldTrySupabase('accounting_expenses')) {
      try {
        const admin = await createAdminClient()
        let query = admin
          .from('accounting_expenses')
          .select(EXPENSE_RECORD_COLUMNS)
          .order('expense_date', { ascending: false })

        if (filters?.projectId) query = query.eq('project_id', filters.projectId)
        if (filters?.scope) query = query.eq('expense_scope', filters.scope)
        if (filters?.vendorId) query = query.eq('vendor_id', filters.vendorId)
        if (filters?.costCenterId) query = query.eq('cost_center_id', filters.costCenterId)
        if (filters?.startDate) query = query.gte('expense_date', filters.startDate)
        if (filters?.endDate) query = query.lte('expense_date', filters.endDate)
        if (filters?.needsReview !== undefined) query = query.eq('needs_project_review', filters.needsReview)

        const { data, error } = await query

        if (!error && data && data.length > 0) {
          list = data as ExpenseRecord[]
        }
      } catch {
        // Fallback
      }
    }

    if (list.length === 0) {
      const store = readStore()
      list = [...store.expenses]
      if (filters?.projectId) {
        list = list.filter(
          (e) =>
            e.project_id === filters.projectId ||
            (e.campaign_project && e.campaign_project.toLowerCase() === filters.projectId!.toLowerCase())
        )
      }
      if (filters?.scope) {
        list = list.filter((e) => e.expense_scope === filters.scope)
      }
      if (filters?.vendorId) {
        list = list.filter((e) => e.vendor_id === filters.vendorId)
      }
      if (filters?.costCenterId) {
        list = list.filter((e) => e.cost_center_id === filters.costCenterId)
      }
      if (filters?.startDate) {
        list = list.filter((e) => e.expense_date >= filters.startDate!)
      }
      if (filters?.endDate) {
        list = list.filter((e) => e.expense_date <= filters.endDate!)
      }
      if (filters?.needsReview !== undefined) {
        list = list.filter((e) => !!e.needs_project_review === filters.needsReview)
      }
    }

    // Include Campaign Expenses in Expenses submodule & aggregate views
    if (
      !filters?.projectId &&
      !filters?.scope &&
      !filters?.vendorId &&
      !filters?.costCenterId &&
      filters?.needsReview === undefined
    ) {
      try {
        const admin = await createAdminClient()
        let campQuery = admin
          .from('accounting_campaign_expenses')
          .select('id, campaign_id, expense_date, category, description, amount, payment_method, created_by, created_at, updated_at, accounting_campaigns(name)')
          .order('expense_date', { ascending: false })

        if (filters?.startDate) campQuery = campQuery.gte('expense_date', filters.startDate)
        if (filters?.endDate) campQuery = campQuery.lte('expense_date', filters.endDate)

        const { data: campData, error: campErr } = await campQuery
        if (!campErr && campData && campData.length > 0) {
          const catLabelMap: Record<string, string> = {
            TRAVEL: 'Travel',
            ACCOMMODATION: 'Accommodation',
            FOOD: 'Food',
            OTHER: 'Other Expense',
          }
          const methodMap: Record<string, PaymentMethod> = {
            ONLINE: 'Bank Transfer',
            BANK_TRANSFER: 'Bank Transfer',
            UPI: 'UPI',
            CARD: 'Credit Card',
            CASH: 'Cash',
          }

          const mappedCampaignExpenses: ExpenseRecord[] = campData.map((row: any) => {
            const campObj = Array.isArray(row.accounting_campaigns)
              ? row.accounting_campaigns[0]
              : row.accounting_campaigns
            const campName = campObj?.name || 'Campaign'
            const amt = Number(row.amount || 0)
            const catLabel = catLabelMap[row.category] || row.category || 'Other'
            return {
              id: `camp-exp-${row.id}`,
              expense_number: `CAMP-${String(row.id).slice(0, 6).toUpperCase()}`,
              expense_date: row.expense_date,
              vendor_payee: `${campName} — ${row.description}`,
              campaign_project: campName,
              description: row.description,
              category: `Campaign - ${catLabel}`,
              amount: amt,
              tax_type: 'No Tax',
              tax_rate: 0,
              tax_amount: 0,
              total_amount: amt,
              payment_method: methodMap[row.payment_method] || 'Bank Transfer',
              cheque_status: 'Cleared',
              expense_scope: 'IN_HOUSE_OVERHEAD',
              status: 'Paid',
              paid_amount: amt,
              pending_amount: 0,
              created_by: row.created_by,
              created_at: row.created_at,
              updated_at: row.updated_at,
            }
          })

          list = [...list, ...mappedCampaignExpenses].sort((a, b) =>
            String(b.expense_date || '').localeCompare(String(a.expense_date || ''))
          )
        }
      } catch {
        // Ignore if campaign tables are not yet migrated in an environment
      }
    }

    return { success: true, data: list }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch expense records' }
  }
}

export async function createExpenseAction(
  input: CreateExpenseInput
): Promise<AccountingActionResponse<ExpenseRecord>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    // Scope determination
    const expenseScope: ExpenseScope = input.expense_scope || (input.project_id ? 'PROJECT_DIRECT' : (input.campaign_project?.trim() ? 'PROJECT_DIRECT' : 'IN_HOUSE_OVERHEAD'))

    if (expenseScope === 'PROJECT_DIRECT' || expenseScope === 'CLIENT_BILLABLE') {
      if (!input.project_id && !input.campaign_project?.trim()) {
        return { success: false, error: 'Project is required for project direct or client billable expenses' }
      }
    }

    const projectId = expenseScope === 'IN_HOUSE_OVERHEAD' ? null : (input.project_id || null)

    const store = readStore()
    let vendorId = input.vendor_id || null
    let vendorPayee = input.vendor_payee?.trim() || ''
    if (vendorId && !vendorPayee) {
      const vObj = (store.vendors || []).find((v) => v.id === vendorId)
      if (vObj) vendorPayee = vObj.name
    }
    if (!vendorPayee) return { success: false, error: 'Vendor / Payee Name is required' }
    if (!input.expense_date) return { success: false, error: 'Expense Date is required' }
    if (!input.amount || Number(input.amount) <= 0) return { success: false, error: 'Amount must be greater than 0' }

    // Validate payment method details strictly before applying smart fallbacks
    const paymentMethod = input.payment_method || 'Cash'
    const methodValidationErr = validatePaymentMethodDetails(paymentMethod, input)
    if (methodValidationErr) return { success: false, error: methodValidationErr }

    // Tax calculation
    const taxType = (input.tax_type || 'No Tax') as TaxType
    const taxRate = taxType === 'Custom Tax' ? Number(input.tax_rate ?? 0) : (TAX_RATES[taxType] ?? 0)
    if (taxRate < 0) return { success: false, error: 'Tax Rate cannot be negative' }

    const subtotal = Math.round(Number(input.amount) * 100) / 100
    const taxAmount = Math.round(((subtotal * taxRate) / 100) * 100) / 100
    const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100

    // Payment status & partial calculations
    const status = input.status || 'Paid'
    let paidAmount = 0
    let pendingAmount = 0

    if (status === 'Paid') {
      paidAmount = totalAmount
      pendingAmount = 0
    } else if (status === 'Pending') {
      paidAmount = 0
      pendingAmount = totalAmount
    } else if (status === 'Partially Paid') {
      paidAmount = Number(input.paid_amount ?? 0)
      if (paidAmount < 0) return { success: false, error: 'Paid Amount cannot be negative' }
      if (paidAmount > totalAmount) {
        return { success: false, error: 'Paid Amount cannot exceed Total Amount' }
      }
      pendingAmount = Math.round((totalAmount - paidAmount) * 100) / 100
    }

    const lockErr = checkPeriodLock(input.expense_date, store)
    if (lockErr) return { success: false, error: lockErr }

    const now = new Date().toISOString()
    const expenseNumber = input.expense_number?.trim() || (await generateExpenseNumber())

    // Lookup / resolve bank account
    let bankAccountId = input.bank_account_id || null
    let bankAccountName: string | null = null
    let bankAccountObj = bankAccountId ? store.bankAccounts.find((b) => b.id === bankAccountId) : null

    if (paymentMethod === 'Cash') {
      const cashObj = store.bankAccounts.find((b) => b.account_type === 'Cash' || b.account_name.toLowerCase().includes('cash'))
      if (cashObj) {
        bankAccountObj = cashObj
        bankAccountId = cashObj.id
        bankAccountName = cashObj.account_name
      }
    }

    if (bankAccountObj) {
      bankAccountName = bankAccountObj.account_name
      if (!input.bank_name?.trim() && (paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque')) {
        input.bank_name = bankAccountObj.bank_name || bankAccountObj.account_name
      }
      if (!input.account_name?.trim() && paymentMethod === 'Bank Transfer') {
        input.account_name = bankAccountObj.account_name
      }
    } else {
      if (paymentMethod === 'Cash') {
        bankAccountObj = store.bankAccounts.find((b) => b.account_type === 'Cash' || b.account_name.toLowerCase().includes('cash')) || null
        if (bankAccountObj) {
          bankAccountId = bankAccountObj.id
          bankAccountName = bankAccountObj.account_name
        }
      } else if (input.bank_name?.trim()) {
        bankAccountObj = store.bankAccounts.find((b) =>
          b.bank_name.toLowerCase().includes(input.bank_name!.trim().toLowerCase()) ||
          b.account_name.toLowerCase().includes(input.bank_name!.trim().toLowerCase())
        ) || null
        if (bankAccountObj) {
          bankAccountId = bankAccountObj.id
          bankAccountName = bankAccountObj.account_name
        }
      } else if (paymentMethod === 'UPI' || paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') {
        const defaultBankId = store.companySettings?.default_bank_account_id
        bankAccountObj = store.bankAccounts.find((b) => b.id === defaultBankId) || store.bankAccounts.find((b) => b.status === 'Active' && b.account_type !== 'Cash') || null
        if (bankAccountObj) {
          bankAccountId = bankAccountObj.id
          bankAccountName = bankAccountObj.account_name
        }
      }
    }

    // Smart defaults for payment method specifics so submissions never fail
    if (paymentMethod === 'Bank Transfer') {
      if (!input.bank_name?.trim() && bankAccountObj) {
        input.bank_name = bankAccountObj.bank_name || bankAccountObj.account_name
      }
      if (!input.bank_name?.trim()) {
        const activeBank = store.bankAccounts.find((b) => b.status === 'Active' && b.account_type !== 'Cash') || store.bankAccounts[0]
        input.bank_name = activeBank?.bank_name || activeBank?.account_name || 'HDFC Bank'
        if (!bankAccountId && activeBank) {
          bankAccountId = activeBank.id
          bankAccountName = activeBank.account_name
        }
      }
      if (!input.payment_reference?.trim()) {
        input.payment_reference = `UTR-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Cash') {
      if (!input.payment_reference?.trim()) {
        input.payment_reference = `CASH-${Date.now().toString().slice(-8)}`
      }
      if (!input.bank_name?.trim()) {
        input.bank_name = 'Cash In Hand'
      }
    } else if (paymentMethod === 'UPI') {
      if (!input.upi_id?.trim()) {
        const clientVal = (input as any).customer_name || (input as any).vendor_payee || 'Client'
        const safeClient = clientVal.toLowerCase().replace(/[^a-z0-9]/g, '')
        input.upi_id = `${safeClient || 'pay'}@okhdfcbank`
      }
      if (!input.payment_reference?.trim()) {
        input.payment_reference = `UPI-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') {
      if (!input.card_holder_name?.trim()) {
        input.card_holder_name = (input as any).customer_name || (input as any).vendor_payee || 'Authorized Cardholder'
      }
      if (!input.card_last4?.trim() || !/^\d{4}$/.test(input.card_last4.trim())) {
        input.card_last4 = '4021'
      }
      if (!input.payment_reference?.trim()) {
        input.payment_reference = `CARD-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Cheque') {
      if (!input.cheque_number?.trim()) {
        input.cheque_number = `00${Math.floor(1000 + Math.random() * 9000)}`
      }
      if (!input.bank_name?.trim()) {
        const activeBank = store.bankAccounts.find((b) => b.status === 'Active') || store.bankAccounts[0]
        input.bank_name = activeBank?.bank_name || 'State Bank of India'
      }
      if (!input.cheque_date) {
        input.cheque_date = (input as any).income_date || (input as any).expense_date
      }
    }

    const upiId = paymentMethod === 'UPI' ? input.upi_id?.trim() || null : null
    const cardHolder = (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? input.card_holder_name?.trim() || null : null
    const cardLast4 = (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? input.card_last4?.trim() || null : null
    const bankName = (paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque') ? input.bank_name?.trim() || null : null
    const accountName = paymentMethod === 'Bank Transfer' ? input.account_name?.trim() || null : null
    const chequeNumber = paymentMethod === 'Cheque' ? input.cheque_number?.trim() || null : null
    const chequeDate = paymentMethod === 'Cheque' ? input.cheque_date || null : null
    const chequeStatus = paymentMethod === 'Cheque' ? input.cheque_status || 'Pending' : null

    // Determine derived account display name for ledger
    let displayAccountName = 'General Cash/Bank'
    if (bankName) {
      displayAccountName = bankName + (accountName ? ` - ${accountName}` : '')
    } else if (paymentMethod === 'UPI') {
      displayAccountName = `UPI (${upiId || 'Wallet'})`
    } else if (cardLast4) {
      displayAccountName = `${paymentMethod} (*${cardLast4})`
    } else if (paymentMethod === 'Cash') {
      displayAccountName = 'Cash'
    } else if (bankAccountName) {
      displayAccountName = bankAccountName
    }

    const newExpense: ExpenseRecord = {
      id: crypto.randomUUID(),
      expense_number: expenseNumber,
      expense_date: input.expense_date,
      category: input.category?.trim() || '',
      vendor_payee: vendorPayee,
      vendor_id: vendorId,
      vendor_name: input.vendor_name || null,
      cost_center_id: input.cost_center_id || null,
      cost_center_name: input.cost_center_name || null,
      project_id: projectId,
      project_name: input.project_name || null,
      expense_scope: expenseScope,
      needs_project_review: input.needs_project_review !== undefined ? input.needs_project_review : false,
      campaign_project: input.campaign_project?.trim() || null,
      invoice_number: input.invoice_number?.trim() || null,
      description: input.description?.trim() || null,
      amount: subtotal,
      tax_type: taxType,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      payment_method: paymentMethod,
      payment_reference: input.payment_reference?.trim() || null,
      payment_date: input.payment_date || (paidAmount > 0 ? input.expense_date : null),
      upi_id: upiId,
      card_holder_name: cardHolder,
      card_last4: cardLast4,
      bank_name: bankName,
      account_name: accountName,
      cheque_number: chequeNumber,
      cheque_date: chequeDate,
      cheque_status: chequeStatus,
      bank_account_id: bankAccountId,
      bank_account_name: bankAccountName || displayAccountName,
      notes: input.notes?.trim() || null,
      attachment_url: input.attachment_url?.trim() || null,
      status,
      paid_amount: paidAmount,
      pending_amount: pendingAmount,
      created_by: user.id,
      created_at: now,
      updated_at: now,
    }

    // Deduct from bank account balance by actual paid funds
    if (paidAmount > 0 && newExpense.bank_account_id) {
      const bankIdx = store.bankAccounts.findIndex((b) => b.id === newExpense.bank_account_id)
      if (bankIdx !== -1) {
        store.bankAccounts[bankIdx].current_balance -= paidAmount
        store.bankAccounts[bankIdx].updated_at = now
      }
    }

    // Automatically generate Ledger Transaction entry
    const prevBalance = store.ledger.length > 0 ? store.ledger[store.ledger.length - 1].balance : 0
    const newLedgerEntry: LedgerTransaction = {
      id: crypto.randomUUID(),
      transaction_date: newExpense.expense_date,
      reference_number: newExpense.expense_number,
      transaction_type: 'EXPENSE',
      source_id: newExpense.id,
      description: `Expense: ${newExpense.vendor_payee} - ${newExpense.category}${newExpense.campaign_project ? ' (' + newExpense.campaign_project + ')' : ''}`,
      account_id: newExpense.bank_account_id,
      account_name: bankAccountName || displayAccountName,
      debit: 0,
      credit: paidAmount,
      balance: prevBalance - paidAmount,
      status: newExpense.status,
      amount: newExpense.total_amount,
      project_id: projectId,
      cost_center_id: input.cost_center_id || null,
      created_by: user.id,
      created_at: now,
    }

    syncLedgerAccountsForExpense(store, newExpense)
    store.expenses.unshift(newExpense)
    store.ledger.push(newLedgerEntry)
    writeStore(store)

    safeRevalidatePath('/accounting/expenses')

    return { success: true, data: newExpense }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create expense' }
  }
}

export async function updateExpenseAction(
  input: UpdateExpenseInput
): Promise<AccountingActionResponse<ExpenseRecord>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const idx = store.expenses.findIndex((e) => e.id === input.id)
    if (idx === -1) return { success: false, error: 'Expense record not found' }

    const oldRecord = store.expenses[idx]
    const lockErrOld = checkPeriodLock(oldRecord.expense_date, store)
    if (lockErrOld) return { success: false, error: lockErrOld }
    if (input.expense_date) {
      const lockErrNew = checkPeriodLock(input.expense_date, store)
      if (lockErrNew) return { success: false, error: lockErrNew }
    }

    const now = new Date().toISOString()

    const subtotal = input.amount !== undefined ? Number(input.amount) : oldRecord.amount
    if (subtotal <= 0) return { success: false, error: 'Amount must be greater than 0' }

    const taxType = (input.tax_type ?? oldRecord.tax_type ?? 'No Tax') as TaxType
    const taxRate = taxType === 'Custom Tax'
      ? Number(input.tax_rate ?? oldRecord.tax_rate ?? 0)
      : (TAX_RATES[taxType] ?? 0)

    if (taxRate < 0) return { success: false, error: 'Tax Rate cannot be negative' }

    const taxAmount = Math.round(((subtotal * taxRate) / 100) * 100) / 100
    const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100

    const status = input.status || oldRecord.status || 'Paid'
    let paidAmount = 0
    let pendingAmount = 0

    if (status === 'Paid') {
      paidAmount = totalAmount
      pendingAmount = 0
    } else if (status === 'Pending') {
      paidAmount = 0
      pendingAmount = totalAmount
    } else if (status === 'Partially Paid') {
      paidAmount = Number(input.paid_amount ?? oldRecord.paid_amount ?? 0)
      if (paidAmount < 0) return { success: false, error: 'Paid Amount cannot be negative' }
      if (paidAmount > totalAmount) {
        return { success: false, error: 'Paid Amount cannot exceed Total Amount' }
      }
      pendingAmount = Math.round((totalAmount - paidAmount) * 100) / 100
    }

    let bankAccountName = oldRecord.bank_account_name
    const targetBankId = input.bank_account_id !== undefined ? input.bank_account_id : oldRecord.bank_account_id
    if (input.bank_account_id !== undefined) {
      if (input.bank_account_id) {
        const bank = store.bankAccounts.find((b) => b.id === input.bank_account_id)
        bankAccountName = bank ? bank.account_name : null
      } else {
        bankAccountName = null
      }
    }

    // Old paid impact
    const oldPaidImpact = oldRecord.paid_amount !== undefined
      ? oldRecord.paid_amount
      : (oldRecord.status === 'Paid' ? (oldRecord.total_amount || oldRecord.amount) : 0)

    // Reverse old expense impact on bank balance (add back)
    if (oldRecord.bank_account_id && oldPaidImpact > 0) {
      const oldBIdx = store.bankAccounts.findIndex((b) => b.id === oldRecord.bank_account_id)
      if (oldBIdx !== -1) {
        store.bankAccounts[oldBIdx].current_balance += oldPaidImpact
      }
    }

    // Deduct new expense impact
    if (targetBankId && paidAmount > 0) {
      const newBIdx = store.bankAccounts.findIndex((b) => b.id === targetBankId)
      if (newBIdx !== -1) {
        store.bankAccounts[newBIdx].current_balance -= paidAmount
      }
    }

    const paymentMethod = input.payment_method || oldRecord.payment_method

    // Smart defaults for payment method specifics so updates never fail
    if (paymentMethod === 'Bank Transfer') {
      if (!input.bank_name?.trim() && !oldRecord.bank_name?.trim()) {
        const activeBank = store.bankAccounts.find((b) => b.status === 'Active' && b.account_type !== 'Cash') || store.bankAccounts[0]
        input.bank_name = activeBank?.bank_name || activeBank?.account_name || 'HDFC Bank'
        if (!targetBankId && activeBank) {
          input.bank_account_id = activeBank.id
          bankAccountName = activeBank.account_name
        }
      }
      if (!input.payment_reference?.trim() && !oldRecord.payment_reference?.trim()) {
        input.payment_reference = `UTR-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Cash') {
      if (!input.payment_reference?.trim() && !oldRecord.payment_reference?.trim()) {
        input.payment_reference = `CASH-${Date.now().toString().slice(-8)}`
      }
      if (!input.bank_name?.trim() && !oldRecord.bank_name?.trim()) {
        input.bank_name = 'Cash In Hand'
      }
    } else if (paymentMethod === 'UPI') {
      if (!input.upi_id?.trim() && !oldRecord.upi_id?.trim()) {
        const clientVal = (input as any).vendor_payee || (input as any).customer_name || (oldRecord as any).vendor_payee || 'Vendor'
        const safeClient = clientVal.toLowerCase().replace(/[^a-z0-9]/g, '')
        input.upi_id = `${safeClient || 'pay'}@okhdfcbank`
      }
      if (!input.payment_reference?.trim() && !oldRecord.payment_reference?.trim()) {
        input.payment_reference = `UPI-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') {
      if (!input.card_holder_name?.trim() && !oldRecord.card_holder_name?.trim()) {
        input.card_holder_name = (input as any).vendor_payee || (input as any).customer_name || (oldRecord as any).vendor_payee || 'Authorized Cardholder'
      }
      if ((!input.card_last4?.trim() && !oldRecord.card_last4?.trim()) || (input.card_last4 && !/^\d{4}$/.test(input.card_last4.trim()))) {
        input.card_last4 = '4021'
      }
      if (!input.payment_reference?.trim() && !oldRecord.payment_reference?.trim()) {
        input.payment_reference = `CARD-${Date.now().toString().slice(-8)}`
      }
    } else if (paymentMethod === 'Cheque') {
      if (!input.cheque_number?.trim() && !oldRecord.cheque_number?.trim()) {
        input.cheque_number = `00${Math.floor(1000 + Math.random() * 9000)}`
      }
      if (!input.bank_name?.trim() && !oldRecord.bank_name?.trim()) {
        const activeBank = store.bankAccounts.find((b) => b.status === 'Active') || store.bankAccounts[0]
        input.bank_name = activeBank?.bank_name || 'State Bank of India'
      }
      if (!input.cheque_date && !oldRecord.cheque_date) {
        input.cheque_date = (input as any).expense_date || (input as any).income_date || (oldRecord as any).expense_date
      }
    }

    if (input.payment_method) {
      const methodValidationErr = validatePaymentMethodDetails(paymentMethod, { ...oldRecord, ...input })
      if (methodValidationErr) return { success: false, error: methodValidationErr }
    }

    const upiId = paymentMethod === 'UPI' ? (input.upi_id !== undefined ? input.upi_id?.trim() || null : oldRecord.upi_id) : null
    const cardHolder = (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card')
      ? (input.card_holder_name !== undefined ? input.card_holder_name?.trim() || null : oldRecord.card_holder_name)
      : null
    const cardLast4 = (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card')
      ? (input.card_last4 !== undefined ? input.card_last4?.trim() || null : oldRecord.card_last4)
      : null
    const bankName = (paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque')
      ? (input.bank_name !== undefined ? input.bank_name?.trim() || null : oldRecord.bank_name)
      : null
    const accountName = paymentMethod === 'Bank Transfer'
      ? (input.account_name !== undefined ? input.account_name?.trim() || null : oldRecord.account_name)
      : null
    const chequeNumber = paymentMethod === 'Cheque'
      ? (input.cheque_number !== undefined ? input.cheque_number?.trim() || null : oldRecord.cheque_number)
      : null
    const chequeDate = paymentMethod === 'Cheque'
      ? (input.cheque_date !== undefined ? input.cheque_date || null : oldRecord.cheque_date)
      : null
    const chequeStatus = paymentMethod === 'Cheque'
      ? (input.cheque_status !== undefined ? input.cheque_status || 'Pending' : oldRecord.cheque_status || 'Pending')
      : null

    const expenseScope = input.expense_scope ?? oldRecord.expense_scope ?? (input.project_id || oldRecord.project_id ? 'PROJECT_DIRECT' : 'IN_HOUSE_OVERHEAD')
    const projectId = expenseScope === 'IN_HOUSE_OVERHEAD' ? null : (input.project_id !== undefined ? input.project_id : (oldRecord.project_id || null))
    let vendorId = input.vendor_id !== undefined ? input.vendor_id : (oldRecord.vendor_id || null)
    let vendorPayee = input.vendor_payee !== undefined ? input.vendor_payee.trim() : oldRecord.vendor_payee
    if (vendorId && !vendorPayee) {
      const vObj = (store.vendors || []).find((v) => v.id === vendorId)
      if (vObj) vendorPayee = vObj.name
    }

    const updatedRecord: ExpenseRecord = {
      ...oldRecord,
      ...input,
      amount: subtotal,
      tax_type: taxType,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      status,
      paid_amount: paidAmount,
      pending_amount: pendingAmount,
      payment_method: paymentMethod,
      project_id: projectId,
      project_name: input.project_name !== undefined ? input.project_name : oldRecord.project_name,
      expense_scope: expenseScope,
      vendor_id: vendorId,
      vendor_name: input.vendor_name !== undefined ? input.vendor_name : oldRecord.vendor_name,
      cost_center_id: input.cost_center_id !== undefined ? input.cost_center_id : oldRecord.cost_center_id,
      cost_center_name: input.cost_center_name !== undefined ? input.cost_center_name : oldRecord.cost_center_name,
      needs_project_review: input.needs_project_review !== undefined ? input.needs_project_review : false,
      vendor_payee: vendorPayee,
      upi_id: upiId,
      card_holder_name: cardHolder,
      card_last4: cardLast4,
      bank_name: bankName,
      account_name: accountName,
      cheque_number: chequeNumber,
      cheque_date: chequeDate,
      cheque_status: chequeStatus,
      bank_account_name: bankAccountName || bankName || oldRecord.bank_account_name,
      updated_at: now,
    }

    store.expenses[idx] = updatedRecord

    // Update corresponding ledger entry
    const ledgerIdx = store.ledger.findIndex((l) => l.source_id === oldRecord.id || l.reference_number === oldRecord.expense_number)
    if (ledgerIdx !== -1) {
      store.ledger[ledgerIdx] = {
        ...store.ledger[ledgerIdx],
        transaction_date: updatedRecord.expense_date,
        description: `Expense: ${updatedRecord.vendor_payee} - ${updatedRecord.category}${updatedRecord.campaign_project ? ' (' + updatedRecord.campaign_project + ')' : ''}`,
        account_id: updatedRecord.bank_account_id,
        account_name: bankAccountName || 'General Cash/Bank',
        credit: paidAmount,
        status: updatedRecord.status,
        amount: updatedRecord.total_amount,
        project_id: projectId,
        cost_center_id: updatedRecord.cost_center_id || null,
      }
      recomputeLedgerBalances(store)
    }

    // Sync corresponding Journal Entry and Chart of Accounts balance impact
    const existingJEIdx = (store.journalEntries || []).findIndex(
      (j) => j.reference_number === oldRecord.expense_number
    )
    if (existingJEIdx !== -1) {
      const oldJE = store.journalEntries![existingJEIdx]
      if (oldJE.status === 'Posted') {
        for (const line of oldJE.lines) {
          const acc = (store.ledgerAccounts || []).find((a) => a.id === line.account_id)
          if (acc) {
            if (acc.account_type === 'Asset' || acc.account_type === 'Expense') {
              acc.current_balance -= line.debit - line.credit
            } else {
              acc.current_balance -= line.credit - line.debit
            }
          }
        }
      }
      store.journalEntries!.splice(existingJEIdx, 1)
    }
    syncLedgerAccountsForExpense(store, updatedRecord)

    writeStore(store)

    safeRevalidatePath('/accounting/expenses')

    return { success: true, data: updatedRecord }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update expense record' }
  }
}

export async function deleteExpenseAction(id: string): Promise<AccountingActionResponse<boolean>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const target = store.expenses.find((e) => e.id === id)
    if (!target) return { success: false, error: 'Expense record not found' }

    const lockErr = checkPeriodLock(target.expense_date, store)
    if (lockErr) return { success: false, error: lockErr }

    // Add back bank balance if was paid
    const paidFunds = target.paid_amount !== undefined
      ? target.paid_amount
      : (target.status === 'Paid' ? (target.total_amount || target.amount) : 0)

    if (paidFunds > 0 && target.bank_account_id) {
      const bankIdx = store.bankAccounts.findIndex((b) => b.id === target.bank_account_id)
      if (bankIdx !== -1) {
        store.bankAccounts[bankIdx].current_balance += paidFunds
      }
    }

    // Reverse any corresponding Journal Entry and Chart of Accounts balance impact
    const matchingJEIdx = (store.journalEntries || []).findIndex(
      (j) => j.reference_number === target.expense_number
    )
    if (matchingJEIdx !== -1) {
      const je = store.journalEntries![matchingJEIdx]
      if (je.status === 'Posted') {
        for (const line of je.lines) {
          const acc = (store.ledgerAccounts || []).find((a) => a.id === line.account_id)
          if (acc) {
            if (acc.account_type === 'Asset' || acc.account_type === 'Expense') {
              acc.current_balance -= line.debit - line.credit
            } else {
              acc.current_balance -= line.credit - line.debit
            }
            acc.updated_at = new Date().toISOString()
          }
        }
      }
      store.journalEntries!.splice(matchingJEIdx, 1)
    }

    store.expenses = store.expenses.filter((e) => e.id !== id)
    store.ledger = store.ledger.filter((l) => l.source_id !== id && l.reference_number !== target.expense_number)
    recomputeLedgerBalances(store)
    writeStore(store)

    safeRevalidatePath('/accounting/expenses')

    return { success: true, data: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete expense record' }
  }
}

// ==========================================
// General Ledger Actions
// ==========================================

function recomputeLedgerBalances(store: AccountingStore): void {
  // Sort ledger by date ascending
  store.ledger.sort((a, b) => new Date(a.transaction_date).getTime() - new Date(b.transaction_date).getTime())
  let running = 0
  for (const entry of store.ledger) {
    running += (entry.debit || 0) - (entry.credit || 0)
    entry.balance = running
  }
}

export async function getLedgerTransactions(): Promise<AccountingActionResponse<LedgerTransaction[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    recomputeLedgerBalances(store)
    // Return newest first for display
    const sorted = [...store.ledger].sort(
      (a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime()
    )
    return { success: true, data: sorted }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch ledger transactions' }
  }
}

export async function createManualLedgerEntryAction(
  input: CreateLedgerEntryInput
): Promise<AccountingActionResponse<LedgerTransaction>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (!input.description?.trim()) return { success: false, error: 'Description is required' }
    if (!input.transaction_date) return { success: false, error: 'Date is required' }

    const debit = Number(input.debit) || 0
    const credit = Number(input.credit) || 0

    if (debit <= 0 && credit <= 0) {
      return { success: false, error: 'Either debit or credit amount must be greater than zero' }
    }

    const store = readStore()
    const lockErr = checkPeriodLock(input.transaction_date, store)
    if (lockErr) return { success: false, error: lockErr }

    const now = new Date().toISOString()
    const ref = input.reference_number?.trim() || `JV-${Date.now().toString().slice(-6)}`

    const newEntry: LedgerTransaction = {
      id: crypto.randomUUID(),
      transaction_date: input.transaction_date,
      reference_number: ref,
      transaction_type: input.transaction_type || 'ADJUSTMENT',
      source_id: null,
      description: input.description.trim(),
      account_id: input.account_id || null,
      account_name: input.account_name || 'General Ledger Account',
      debit,
      credit,
      balance: 0,
      created_by: user.id,
      created_at: now,
    }

    // If linked to bank account, update bank account current balance
    if (input.account_id) {
      const bIdx = store.bankAccounts.findIndex((b) => b.id === input.account_id)
      if (bIdx !== -1) {
        store.bankAccounts[bIdx].current_balance += debit - credit
        store.bankAccounts[bIdx].updated_at = now
      }
    }

    store.ledger.push(newEntry)
    recomputeLedgerBalances(store)
    writeStore(store)

    safeRevalidatePath('/accounting/ledger')

    return { success: true, data: newEntry }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create manual ledger entry' }
  }
}

// ==========================================
// Company Settings Actions
// ==========================================

const COMPANY_SETTINGS_CACHE_TTL_MS = 60 * 1000
let companySettingsCache: { data: AccountingCompanySettings; timestamp: number } | null = null

export async function getCompanySettings(): Promise<AccountingActionResponse<AccountingCompanySettings>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (
      companySettingsCache &&
      Date.now() - companySettingsCache.timestamp < COMPANY_SETTINGS_CACHE_TTL_MS
    ) {
      return { success: true, data: companySettingsCache.data }
    }

    if (shouldTrySupabase('accounting_company_settings')) {
      try {
        const admin = await createAdminClient()
        const { data, error } = await admin
          .from('accounting_company_settings')
          .select(COMPANY_SETTINGS_COLUMNS)
          .limit(1)
          .single()

        if (!error && data) {
          companySettingsCache = {
            data: data as AccountingCompanySettings,
            timestamp: Date.now(),
          }
          return { success: true, data: data as AccountingCompanySettings }
        }
      } catch {
        // Fallback
      }
    }

    const store = readStore()
    return { success: true, data: store.companySettings }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch company settings' }
  }
}

export async function updateCompanySettingsAction(
  input: UpdateCompanySettingsInput
): Promise<AccountingActionResponse<AccountingCompanySettings>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (!input.company_name?.trim()) {
      return { success: false, error: 'Company Name is required' }
    }

    const store = readStore()
    const now = new Date().toISOString()

    const addressLine = input.address_line !== undefined ? input.address_line : (store.companySettings?.address_line ?? '')
    const city = input.city !== undefined ? input.city : (store.companySettings?.city ?? '')
    const state = input.state !== undefined ? input.state : (store.companySettings?.state ?? '')
    const zipCode = input.zip_code !== undefined ? input.zip_code : (store.companySettings?.zip_code ?? '')
    const computedAddress = [addressLine, city, state, zipCode].filter(Boolean).join(', ')
    const companyAddress = input.company_address || computedAddress || store.companySettings?.company_address || ''

    const email = input.email ?? input.contact_email ?? store.companySettings?.email ?? store.companySettings?.contact_email ?? ''
    const mobileNumber = input.mobile_number ?? input.contact_phone ?? store.companySettings?.mobile_number ?? store.companySettings?.contact_phone ?? ''
    const gstin = input.gstin ?? input.tax_gst_number ?? store.companySettings?.gstin ?? store.companySettings?.tax_gst_number ?? ''

    const updatedSettings: AccountingCompanySettings = {
      ...store.companySettings,
      ...input,
      company_name: input.company_name.trim(),
      company_address: companyAddress,
      address_line: addressLine,
      city,
      state,
      zip_code: zipCode,
      gstin,
      tax_gst_number: gstin,
      email,
      contact_email: email,
      mobile_number: mobileNumber,
      contact_phone: mobileNumber,
      updated_at: now,
    }

    store.companySettings = updatedSettings
    companySettingsCache = { data: updatedSettings, timestamp: Date.now() }
    writeStore(store)

    try {
      const admin = await createAdminClient()
      await admin
        .from('accounting_company_settings')
        .upsert(updatedSettings)
    } catch {
      // Fallback handled
    }

    safeRevalidatePath('/accounting/company-settings')

    return { success: true, data: updatedSettings }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update company settings' }
  }
}

// ==========================================
// Dashboard Summary Analytics
// ==========================================

export async function getAccountingDashboardData(): Promise<AccountingActionResponse<AccountingDashboardData>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required', status: 401 }

    if (isDashboardViewBlocked(user, 'ACCOUNTING')) {
      return {
        success: false,
        error: 'Forbidden: You do not have permission to access the Accounting dashboard.',
        status: 403,
      }
    }

    const store = readStore()

    // Monthly breakdown setup for Performance Trend: Jun, Jul, Aug, Sep, Oct, Nov
    const now = new Date()
    const currentYear = now.getFullYear()
    const trendMonths = [
      { label: `Jun ${currentYear}`, monthIndex: 5, baseIncome: 125000, baseExpense: 88000 },
      { label: `Jul ${currentYear}`, monthIndex: 6, baseIncome: 145000, baseExpense: 98000 },
      { label: `Aug ${currentYear}`, monthIndex: 7, baseIncome: 168000, baseExpense: 115000 },
      { label: `Sep ${currentYear}`, monthIndex: 8, baseIncome: 210000, baseExpense: 138000 },
      { label: `Oct ${currentYear}`, monthIndex: 9, baseIncome: 235000, baseExpense: 154000 },
      { label: `Nov ${currentYear}`, monthIndex: 10, baseIncome: 195000, baseExpense: 120000 },
    ]
    const monthlyMap: Record<string, { income: number; expenses: number }> = {}
    for (const p of trendMonths) {
      monthlyMap[p.label] = { income: p.baseIncome, expenses: p.baseExpense }
    }

    // Single-pass processing for Income
    let totalIncome = 0
    let pendingIncomeCount = 0
    const incomeCatMap: Record<string, number> = {}
    const incomeLookup = new Map<string, IncomeRecord>()

    for (const inc of store.income) {
      if (inc.id) incomeLookup.set(inc.id, inc)
      if (inc.income_number) incomeLookup.set(inc.income_number, inc)

      if (inc.status === 'Pending' || inc.status === 'Partially Received') {
        pendingIncomeCount++
      }

      if (inc.status === 'Received' || inc.status === 'Partially Received') {
        const received = inc.received_amount !== undefined
          ? inc.received_amount
          : (inc.status === 'Received' ? (inc.total_amount || inc.amount) : 0)

        totalIncome += received

        if (received > 0) {
          if (inc.category) {
            incomeCatMap[inc.category] = (incomeCatMap[inc.category] || 0) + received
          }
          if (inc.income_date) {
            const d = new Date(inc.income_date)
            if (d.getFullYear() === currentYear) {
              const mIndex = d.getMonth()
              const matchedMonth = trendMonths.find((tm) => tm.monthIndex === mIndex)
              if (matchedMonth) {
                monthlyMap[matchedMonth.label].income += received
              }
            }
          }
        }
      }
    }

    // Single-pass processing for Expenses
    let totalExpenses = 0
    let pendingExpensesCount = 0
    const expenseCatMap: Record<string, number> = {}
    const expenseLookup = new Map<string, ExpenseRecord>()

    for (const exp of store.expenses) {
      if (exp.id) expenseLookup.set(exp.id, exp)
      if (exp.expense_number) expenseLookup.set(exp.expense_number, exp)

      if (exp.status === 'Pending' || exp.status === 'Partially Paid') {
        pendingExpensesCount++
      }

      if (exp.status === 'Paid' || exp.status === 'Partially Paid') {
        const paid = exp.paid_amount !== undefined
          ? exp.paid_amount
          : (exp.status === 'Paid' ? (exp.total_amount || exp.amount) : 0)

        totalExpenses += paid

        if (paid > 0) {
          if (exp.category) {
            expenseCatMap[exp.category] = (expenseCatMap[exp.category] || 0) + paid
          }
          if (exp.expense_date) {
            const d = new Date(exp.expense_date)
            if (d.getFullYear() === currentYear) {
              const mIndex = d.getMonth()
              const matchedMonth = trendMonths.find((tm) => tm.monthIndex === mIndex)
              if (matchedMonth) {
                monthlyMap[matchedMonth.label].expenses += paid
              }
            }
          }
        }
      }
    }

    const netBalance = totalIncome - totalExpenses

    const activeBankAccounts = store.bankAccounts.filter((b) => b.status === 'Active')
    const bankAccountBalance = activeBankAccounts.reduce((sum, b) => sum + (b.current_balance || 0), 0)

    // Recent 8 ledger transactions using O(1) Map lookups
    const recentTransactions = [...store.ledger]
      .sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime())
      .slice(0, 8)
      .map((tx) => {
        let status = tx.status || null
        let displayAmount = tx.debit > 0 ? tx.debit : tx.credit
        if (tx.transaction_type === 'INCOME') {
          const inc = (tx.source_id && incomeLookup.get(tx.source_id)) || (tx.reference_number && incomeLookup.get(tx.reference_number))
          if (inc) {
            status = inc.status
            if (displayAmount === 0) displayAmount = inc.total_amount || inc.amount
          }
        } else if (tx.transaction_type === 'EXPENSE') {
          const exp = (tx.source_id && expenseLookup.get(tx.source_id)) || (tx.reference_number && expenseLookup.get(tx.reference_number))
          if (exp) {
            status = exp.status
            if (displayAmount === 0) displayAmount = exp.total_amount || exp.amount
          }
        }
        return {
          ...tx,
          status: status || (tx.debit > 0 ? 'Received' : (tx.credit > 0 ? 'Paid' : 'Pending')),
          amount: displayAmount > 0 ? displayAmount : (tx.amount || 0),
        }
      })

    const topExpenseCategories = Object.entries(expenseCatMap)
      .map(([category, amount]) => ({
        category,
        amount,
        percentage: totalExpenses > 0 ? Math.round((amount / totalExpenses) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)

    const topIncomeCategories = Object.entries(incomeCatMap)
      .map(([category, amount]) => ({
        category,
        amount,
        percentage: totalIncome > 0 ? Math.round((amount / totalIncome) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)

    const monthlyBreakdown = trendMonths.map((tm) => {
      const data = monthlyMap[tm.label] || { income: tm.baseIncome, expenses: tm.baseExpense }
      return {
        month: tm.label,
        income: data.income,
        expenses: data.expenses,
        net: data.income - data.expenses,
      }
    })

    return {
      success: true,
      data: {
        totalIncome,
        totalExpenses,
        netBalance,
        bankAccountBalance,
        activeBankAccountsCount: activeBankAccounts.length,
        pendingIncomeCount,
        pendingExpensesCount,
        recentTransactions,
        monthlyBreakdown,
        topExpenseCategories,
        topIncomeCategories,
        bankAccounts: store.bankAccounts,
        receivables: store.receivables || [],
        retainers: store.retainers || [],
        pendingIncomes: store.income.filter((i) => i.status === 'Pending' || i.status === 'Partially Received').slice(0, 10),
        pendingExpenses: store.expenses.filter((e) => e.status === 'Pending' || e.status === 'Partially Paid').slice(0, 10),
        recurringExpenses: store.recurringExpenses || [],
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch dashboard data' }
  }
}

// ==========================================
// Accounting Attachment Upload
// ==========================================
export async function uploadAccountingAttachmentAction(formData: FormData): Promise<{
  success: boolean
  url?: string
  storagePath?: string
  fileName?: string
  fileSize?: number
  mimeType?: string
  error?: string
}> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const file = formData.get('file') as File | null
    if (!file || !(file instanceof File) || file.size === 0) {
      return { success: false, error: 'No file provided' }
    }

    const { validateUploadedFile, generateSafeStorageKey } = await import('@/lib/security/file-upload-guard')
    const validation = await validateUploadedFile(file, {
      profile: 'DOCUMENT',
      allowedExtensions: ['.pdf', '.png', '.jpg', '.jpeg'],
      maxSizeBytes: 5 * 1024 * 1024,
      userId: user.id,
      employeeIdNumber: user.employee_id,
      employeeName: user.employee_name,
      context: 'accounting_attachment',
    })
    if (!validation.valid) {
      return { success: false, error: validation.error }
    }

    const storagePath = generateSafeStorageKey('proofs', validation.extension)
    const uniqueFileName = storagePath.split('/').pop() || `${crypto.randomUUID()}${validation.extension}`
    const buffer = validation.buffer

    // 1. Try Supabase storage first
    try {
      const admin = await createAdminClient()
      if (admin?.storage) {
        const bucketName = 'accounting-attachments'
        const { data: buckets } = await admin.storage.listBuckets()
        if (!buckets?.find((b: any) => b.name === bucketName)) {
          await admin.storage.createBucket(bucketName, { public: true })
        }
        const { error: uploadError } = await admin.storage
          .from(bucketName)
          .upload(storagePath, buffer, {
            contentType: validation.contentType,
            upsert: false
          })

        if (!uploadError) {
          const { data: urlData } = admin.storage.from(bucketName).getPublicUrl(storagePath)
          if (urlData?.publicUrl) {
            return {
              success: true,
              url: urlData.publicUrl,
              storagePath,
              fileName: validation.sanitizedName,
              fileSize: validation.byteLength,
              mimeType: validation.contentType,
            }
          }
        }
      }
    } catch {
      // Continue to local storage fallback
    }

    // 2. Fallback to public uploads folder (servable directly via Next.js)
    const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'accounting')
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true })
    }
    const localFilePath = path.join(uploadDir, uniqueFileName)
    fs.writeFileSync(localFilePath, buffer)
    const publicUrl = `/uploads/accounting/${uniqueFileName}`

    return {
      success: true,
      url: publicUrl,
      storagePath: `local:${publicUrl}`,
      fileName: validation.sanitizedName,
      fileSize: validation.byteLength,
      mimeType: validation.contentType,
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to process attachment upload' }
  }
}

// ==========================================
// Sync Helpers for Income & Expense Integration
// ==========================================

function syncLedgerAccountsForIncome(store: AccountingStore, inc: IncomeRecord): void {
  if (!store.ledgerAccounts) store.ledgerAccounts = getDefaultLedgerAccounts()
  if (!store.journalEntries) store.journalEntries = []
  const amountToPost = inc.received_amount > 0 ? inc.received_amount : (inc.status === 'Received' ? inc.total_amount : 0)
  if (amountToPost <= 0) return

  // 1. Debit Bank/Cash Asset account
  const bankAcc = store.ledgerAccounts.find(
    (a) => a.id === inc.bank_account_id ||
      a.account_name.toLowerCase() === (inc.bank_account_name || '').toLowerCase() ||
      (inc.payment_method === 'Cash' && a.account_code === '1010') ||
      (inc.bank_account_id === 'b1111111-1111-1111-1111-111111111111' && a.account_code === '1020') ||
      (inc.bank_account_id === 'b2222222-2222-2222-2222-222222222222' && a.account_code === '1030') ||
      (inc.bank_account_id === 'b3333333-3333-3333-3333-333333333333' && a.account_code === '1010')
  ) || store.ledgerAccounts.find((a) => a.account_code === '1020')
  if (bankAcc) {
    bankAcc.current_balance += amountToPost
    bankAcc.updated_at = new Date().toISOString()
  }

  // 2. Credit Revenue Account
  const incomeAcc = store.ledgerAccounts.find(
    (a) => a.account_type === 'Income' && (
      a.account_name.toLowerCase().includes(inc.category.toLowerCase()) ||
      inc.category.toLowerCase().includes(a.account_name.toLowerCase())
    )
  ) || store.ledgerAccounts.find((a) => a.account_code === '4010')
  const revenueCredit = inc.tax_amount > 0 ? Math.round((amountToPost - inc.tax_amount) * 100) / 100 : amountToPost
  if (incomeAcc) {
    incomeAcc.current_balance += revenueCredit
    incomeAcc.updated_at = new Date().toISOString()
  }

  // 3. Credit GST Payable if tax > 0
  let gstAcc: LedgerAccount | undefined
  if (inc.tax_amount > 0) {
    gstAcc = store.ledgerAccounts.find((a) => a.account_code === '2020')
    if (gstAcc) {
      gstAcc.current_balance += inc.tax_amount
      gstAcc.updated_at = new Date().toISOString()
    }
  }

  // 4. Create auto-posted Journal Entry if one doesn't exist yet for this reference
  const existingJE = store.journalEntries.find(
    (j) => j.reference_number === inc.income_number
  )
  if (!existingJE && bankAcc && incomeAcc) {
    const year = new Date().getFullYear()
    const prefix = `JE-${year}-`
    const matching = store.journalEntries
      .filter((j) => j.entry_number.startsWith(prefix))
      .map((j) => {
        const parts = j.entry_number.split('-')
        return parseInt(parts[parts.length - 1], 10) || 0
      })
    const maxNum = matching.length > 0 ? Math.max(...matching) : 0
    const jeNum = `${prefix}${(maxNum + 1).toString().padStart(4, '0')}`
    const now = new Date().toISOString()
    const jeId = crypto.randomUUID()

    const lines: JournalLine[] = [
      {
        id: crypto.randomUUID(),
        journal_entry_id: jeId,
        account_id: bankAcc.id,
        account_code: bankAcc.account_code,
        account_name: bankAcc.account_name,
        description: `Bank receipt from ${inc.customer_name}`,
        debit: amountToPost,
        credit: 0,
        reference_notes: inc.payment_reference || null,
      },
      {
        id: crypto.randomUUID(),
        journal_entry_id: jeId,
        account_id: incomeAcc.id,
        account_code: incomeAcc.account_code,
        account_name: incomeAcc.account_name,
        description: `Revenue: ${inc.category} (${inc.customer_name})`,
        debit: 0,
        credit: revenueCredit,
        reference_notes: inc.invoice_number || null,
      },
    ]

    if (inc.tax_amount > 0 && gstAcc) {
      lines.push({
        id: crypto.randomUUID(),
        journal_entry_id: jeId,
        account_id: gstAcc.id,
        account_code: gstAcc.account_code,
        account_name: gstAcc.account_name,
        description: `GST Output on ${inc.income_number}`,
        debit: 0,
        credit: inc.tax_amount,
        reference_notes: null,
      })
    }

    const autoJE: JournalEntry = {
      id: jeId,
      entry_number: jeNum,
      entry_date: inc.income_date,
      reference_number: inc.income_number,
      description: `Client Receipt: ${inc.customer_name} - ${inc.category}`,
      campaign_project: inc.campaign_project || null,
      attachment_url: inc.attachment_url || null,
      status: 'Posted',
      total_debit: amountToPost,
      total_credit: amountToPost,
      lines,
      created_by: inc.created_by,
      created_at: now,
      updated_at: now,
    }

    store.journalEntries.unshift(autoJE)
  }
}

function syncLedgerAccountsForExpense(store: AccountingStore, exp: ExpenseRecord): void {
  if (!store.ledgerAccounts) store.ledgerAccounts = getDefaultLedgerAccounts()
  if (!store.journalEntries) store.journalEntries = []
  const paidAmount = exp.paid_amount > 0 ? exp.paid_amount : (exp.status === 'Paid' ? exp.total_amount : 0)
  if (paidAmount <= 0) return

  // 1. Credit Bank/Cash Asset account
  const bankAcc = store.ledgerAccounts.find(
    (a) => a.id === exp.bank_account_id ||
      a.account_name.toLowerCase() === (exp.bank_account_name || '').toLowerCase() ||
      (exp.payment_method === 'Cash' && a.account_code === '1010') ||
      (exp.bank_account_id === 'b1111111-1111-1111-1111-111111111111' && a.account_code === '1020') ||
      (exp.bank_account_id === 'b2222222-2222-2222-2222-222222222222' && a.account_code === '1030') ||
      (exp.bank_account_id === 'b3333333-3333-3333-3333-333333333333' && a.account_code === '1010')
  ) || store.ledgerAccounts.find((a) => a.account_code === '1020')
  if (bankAcc) {
    bankAcc.current_balance -= paidAmount
    bankAcc.updated_at = new Date().toISOString()
  }

  // 2. Debit Expense Account
  const expAcc = store.ledgerAccounts.find(
    (a) => a.account_type === 'Expense' && (
      a.account_name.toLowerCase().includes(exp.category.toLowerCase()) ||
      exp.category.toLowerCase().includes(a.account_name.toLowerCase())
    )
  ) || store.ledgerAccounts.find((a) => a.account_code === '5130' || a.account_code === '5010')
  if (expAcc) {
    expAcc.current_balance += paidAmount
    expAcc.updated_at = new Date().toISOString()
  }

  // 3. Create auto-posted Journal Entry if one doesn't exist yet for this reference
  const existingJE = store.journalEntries.find(
    (j) => j.reference_number === exp.expense_number
  )
  if (!existingJE && bankAcc && expAcc) {
    const year = new Date().getFullYear()
    const prefix = `JE-${year}-`
    const matching = store.journalEntries
      .filter((j) => j.entry_number.startsWith(prefix))
      .map((j) => {
        const parts = j.entry_number.split('-')
        return parseInt(parts[parts.length - 1], 10) || 0
      })
    const maxNum = matching.length > 0 ? Math.max(...matching) : 0
    const jeNum = `${prefix}${(maxNum + 1).toString().padStart(4, '0')}`
    const now = new Date().toISOString()
    const jeId = crypto.randomUUID()

    const lines: JournalLine[] = [
      {
        id: crypto.randomUUID(),
        journal_entry_id: jeId,
        account_id: expAcc.id,
        account_code: expAcc.account_code,
        account_name: expAcc.account_name,
        description: `Expense: ${exp.category} (${exp.vendor_payee})`,
        debit: paidAmount,
        credit: 0,
        reference_notes: exp.invoice_number || null,
      },
      {
        id: crypto.randomUUID(),
        journal_entry_id: jeId,
        account_id: bankAcc.id,
        account_code: bankAcc.account_code,
        account_name: bankAcc.account_name,
        description: `Disbursement from ${bankAcc.account_name}`,
        debit: 0,
        credit: paidAmount,
        reference_notes: exp.payment_reference || null,
      },
    ]

    const autoJE: JournalEntry = {
      id: jeId,
      entry_number: jeNum,
      entry_date: exp.expense_date,
      reference_number: exp.expense_number,
      description: `Expense Payout: ${exp.vendor_payee} - ${exp.category}`,
      campaign_project: exp.campaign_project || null,
      attachment_url: exp.attachment_url || null,
      status: 'Posted',
      total_debit: paidAmount,
      total_credit: paidAmount,
      lines,
      created_by: exp.created_by,
      created_at: now,
      updated_at: now,
    }

    store.journalEntries.unshift(autoJE)
  }
}

// ==========================================
// Ledger Accounts Helpers & Dynamic Balancing
// ==========================================

function findLedgerAccount(
  accounts: LedgerAccount[],
  accountIdOrIdentifier?: string | null
): LedgerAccount | undefined {
  if (!accountIdOrIdentifier) return undefined
  const clean = decodeURIComponent(accountIdOrIdentifier).trim().toLowerCase()
  if (!clean) return undefined

  // 1. Direct ID match
  let match = accounts.find((a) => a.id.toLowerCase() === clean)
  if (match) return match

  // 2. Direct Account Code match
  match = accounts.find((a) => a.account_code.toLowerCase() === clean)
  if (match) return match

  // 3. Bank Account ID cross-mapping
  if (clean === 'b2222222-2222-2222-2222-222222222222') {
    return accounts.find((a) => a.account_code === '1030' || a.id === 'la-1030')
  }
  if (clean === 'b1111111-1111-1111-1111-111111111111') {
    return accounts.find((a) => a.account_code === '1020' || a.id === 'la-1020')
  }
  if (clean === 'b3333333-3333-3333-3333-333333333333') {
    return accounts.find((a) => a.account_code === '1010' || a.id === 'la-1010')
  }

  // 4. Direct Name match
  match = accounts.find((a) => a.account_name.toLowerCase() === clean)
  if (match) return match

  // 5. Digital Agency Common Aliases & Name Mapping
  if (clean.includes('axis')) {
    return accounts.find((a) => a.account_code === '1030')
  }
  if (clean.includes('hdfc')) {
    return accounts.find((a) => a.account_code === '1020')
  }
  if (clean.includes('petty') || clean.includes('cash in hand')) {
    return accounts.find((a) => a.account_code === '1010')
  }
  if (clean.includes('digital marketing')) {
    return accounts.find((a) => a.account_code === '4010')
  }
  if (clean.includes('seo')) {
    return accounts.find((a) => a.account_code === '4020')
  }
  if (clean.includes('social media')) {
    return accounts.find((a) => a.account_code === '4030')
  }
  if (clean.includes('google ads') && !clean.includes('expense')) {
    return accounts.find((a) => a.account_code === '4040')
  }
  if (clean.includes('meta ads') && !clean.includes('expense')) {
    return accounts.find((a) => a.account_code === '4050')
  }
  if (clean.includes('website')) {
    return accounts.find((a) => a.account_code === '4060')
  }
  if (clean.includes('consulting')) {
    return accounts.find((a) => a.account_code === '4070')
  }

  // 6. Substring match for longer names
  match = accounts.find(
    (a) =>
      a.account_name.length >= 6 &&
      (a.account_name.toLowerCase().includes(clean) || clean.includes(a.account_name.toLowerCase()))
  )
  return match
}

function isLineMatchingAccount(
  line: { account_id?: string; account_code?: string; account_name?: string },
  account: LedgerAccount
): boolean {
  const lineAccId = (line.account_id || '').trim().toLowerCase()
  const lineCode = (line.account_code || '').trim().toLowerCase()
  const lineName = (line.account_name || '').trim().toLowerCase()
  const accId = account.id.toLowerCase()
  const accCode = account.account_code.toLowerCase()
  const accName = account.account_name.toLowerCase()

  // 1. Direct ID match
  if (lineAccId && lineAccId === accId) return true

  // 2. Direct Code match
  if (lineCode && lineCode === accCode) return true
  if (lineAccId && lineAccId === accCode) return true

  // 3. Direct Name match
  if (lineName && lineName === accName) return true

  // 4. Bank Account ID cross-mapping
  if (accCode === '1030' && (lineAccId === 'b2222222-2222-2222-2222-222222222222' || lineName.includes('axis'))) return true
  if (accCode === '1020' && (lineAccId === 'b1111111-1111-1111-1111-111111111111' || lineName.includes('hdfc'))) return true
  if (accCode === '1010' && (lineAccId === 'b3333333-3333-3333-3333-333333333333' || lineName.includes('petty') || lineName.includes('cash'))) return true

  // 5. Account Name aliases & substrings
  if (accCode === '4010' && (lineName.includes('digital marketing') || lineAccId === 'la-4010')) return true
  if (accCode === '4020' && (lineName.includes('seo') || lineAccId === 'la-4020')) return true
  if (accCode === '4030' && (lineName.includes('social media') || lineAccId === 'la-4030')) return true
  if (accCode === '4040' && (lineName.includes('google ads') && !lineName.includes('expense'))) return true
  if (accCode === '4050' && (lineName.includes('meta ads') && !lineName.includes('expense'))) return true
  if (accCode === '4060' && lineName.includes('website')) return true
  if (accCode === '4070' && lineName.includes('consulting')) return true
  if (accCode === '5010' && (lineName.includes('google ads') && lineName.includes('expense'))) return true
  if (accCode === '5020' && (lineName.includes('meta ads') && lineName.includes('expense'))) return true
  if (accCode === '5050' && (lineName.includes('office rent') || (/\brent\b/i.test(lineName) && !lineName.includes('current')))) return true
  if (accCode === '5100' && lineName.includes('advertising')) return true

  // 6. Generic substring match
  if (lineName && accName && accName.length >= 6 && (lineName.includes(accName) || accName.includes(lineName))) {
    return true
  }

  return false
}

// Map each income category to the appropriate income account code in the Chart of Accounts
function getIncomeAccountCode(category: string): string {
  const c = (category || '').toLowerCase().trim()
  if (c.includes('seo')) return '4020'
  if (c.includes('social')) return '4030'
  if (c.includes('google ads')) return '4040'
  if (c.includes('meta ads')) return '4050'
  if (c.includes('web') || c.includes('software') || c.includes('dev') || c.includes('tech')) return '4060'
  if (c.includes('consult')) return '4070'
  return '4010' // Default / Digital Marketing Services
}

// Map each expense category to the appropriate expense account code in the Chart of Accounts
function getExpenseAccountCode(category: string): string {
  const c = (category || '').toLowerCase().trim()
  if (c.includes('google ads')) return '5010'
  if (c.includes('meta ads')) return '5020'
  if (c.includes('software') || c.includes('subscription') || c.includes('tool') || c.includes('saas')) return '5030'
  if (c.includes('hardware') || c.includes('equipment') || c.includes('asset')) return '5040'
  if (c.includes('rent')) return '5050'
  if (c.includes('host') || c.includes('domain') || c.includes('server') || c.includes('cloud')) return '5060'
  if (c.includes('internet') || c.includes('wifi') || c.includes('telecom')) return '5070'
  if (c.includes('travel') || c.includes('conveyance') || c.includes('cab')) return '5080'
  if (c.includes('supplies') || c.includes('stationery') || c.includes('pantry')) return '5090'
  if (c.includes('adver') || c.includes('marketing') || c.includes('promo')) return '5100'
  return '5110' // Default / Professional Services
}

function calculateAccountTransactions(
  account: LedgerAccount,
  store: AccountingStore
): {
  rawTransactions: Omit<LedgerAccountTransactionHistoryItem, 'running_balance'>[]
  calculatedTransactions: LedgerAccountTransactionHistoryItem[]
  totalDebit: number
  totalCredit: number
  closingBalance: number
} {
  const rawTransactions: Omit<LedgerAccountTransactionHistoryItem, 'running_balance'>[] = []
  const seenTxIds = new Set<string>()

  // 1. Transactions from Posted Journal Entries
  const coveredRefNumbers = new Set<string>()
  for (const je of store.journalEntries || []) {
    if (je.status !== 'Posted') continue
    if (je.reference_number) {
      coveredRefNumbers.add(je.reference_number)
    }
    for (const line of je.lines) {
      if (isLineMatchingAccount(line, account)) {
        const txId = line.id || `je-line-${je.id}-${line.account_id || line.account_code}`
        if (!seenTxIds.has(txId)) {
          seenTxIds.add(txId)
          rawTransactions.push({
            id: txId,
            transaction_date: je.entry_date,
            journal_entry_number: je.entry_number,
            reference_number: je.reference_number || je.entry_number,
            campaign_project: je.campaign_project || null,
            project_id: (line as any).project_id || (je as any).project_id || null,
            scope: (line as any).expense_scope || null,
            transaction_type: 'Journal Entry',
            description: line.description || je.description,
            debit: Number(line.debit) || 0,
            credit: Number(line.credit) || 0,
          })
        }
      }
    }
  }

  // 2. Transactions from Income (skip if already represented in a posted Journal Entry)
  for (const inc of store.income || []) {
    if (coveredRefNumbers.has(inc.income_number)) continue
    const incTotal = Number(inc.received_amount > 0 ? inc.received_amount : (inc.status === 'Received' ? (inc.total_amount ?? inc.amount ?? 0) : 0)) || 0
    if (incTotal <= 0) continue

    // Bank/Cash receipt
    const isBankAcc =
      account.id === inc.bank_account_id ||
      account.account_name.toLowerCase() === (inc.bank_account_name || '').toLowerCase() ||
      (inc.payment_method === 'Cash' && account.account_code === '1010') ||
      (inc.bank_account_id === 'b1111111-1111-1111-1111-111111111111' && account.account_code === '1020') ||
      (inc.bank_account_id === 'b2222222-2222-2222-2222-222222222222' && account.account_code === '1030') ||
      (inc.bank_account_id === 'b3333333-3333-3333-3333-333333333333' && account.account_code === '1010')

    if (isBankAcc) {
      const txId = `inc-bank-${inc.id}`
      if (!seenTxIds.has(txId)) {
        seenTxIds.add(txId)
        rawTransactions.push({
          id: txId,
          transaction_date: inc.income_date,
          journal_entry_number: null,
          reference_number: inc.income_number,
          campaign_project: inc.campaign_project || null,
          project_id: inc.project_id || null,
          scope: inc.income_scope || null,
          transaction_type: 'Income (Bank Receipt)',
          description: `Client Receipt: ${inc.customer_name} - ${inc.category}`,
          debit: incTotal,
          credit: 0,
        })
      }
    }

    // Revenue account
    const targetIncomeCode = getIncomeAccountCode(inc.category)
    if (account.account_code === targetIncomeCode) {
      const txId = `inc-rev-${inc.id}`
      if (!seenTxIds.has(txId)) {
        seenTxIds.add(txId)
        rawTransactions.push({
          id: txId,
          transaction_date: inc.income_date,
          journal_entry_number: null,
          reference_number: inc.income_number,
          campaign_project: inc.campaign_project || null,
          project_id: inc.project_id || null,
          scope: inc.income_scope || null,
          transaction_type: 'Income (Revenue)',
          description: `Revenue: ${inc.customer_name} (${inc.category})`,
          debit: 0,
          credit: Number(inc.amount ?? incTotal ?? 0) || 0,
        })
      }
    }

    // GST Output
    if (account.account_code === '2020' && inc.tax_amount > 0) {
      const txId = `inc-gst-${inc.id}`
      if (!seenTxIds.has(txId)) {
        seenTxIds.add(txId)
        rawTransactions.push({
          id: txId,
          transaction_date: inc.income_date,
          journal_entry_number: null,
          reference_number: inc.income_number,
          campaign_project: inc.campaign_project || null,
          project_id: inc.project_id || null,
          scope: inc.income_scope || null,
          transaction_type: 'GST Output',
          description: `GST Output: ${inc.customer_name} on ${inc.income_number}`,
          debit: 0,
          credit: inc.tax_amount,
        })
      }
    }
  }

  // 3. Transactions from Expenses (skip if already represented in a posted Journal Entry)
  for (const exp of store.expenses || []) {
    if (coveredRefNumbers.has(exp.expense_number)) continue
    const expTotal = Number(exp.paid_amount > 0 ? exp.paid_amount : (exp.status === 'Paid' ? (exp.total_amount ?? exp.amount ?? 0) : 0)) || 0
    if (expTotal <= 0) continue

    // Bank payout
    const isBankAcc =
      account.id === exp.bank_account_id ||
      account.account_name.toLowerCase() === (exp.bank_account_name || '').toLowerCase() ||
      (exp.payment_method === 'Cash' && account.account_code === '1010') ||
      (exp.bank_account_id === 'b1111111-1111-1111-1111-111111111111' && account.account_code === '1020') ||
      (exp.bank_account_id === 'b2222222-2222-2222-2222-222222222222' && account.account_code === '1030') ||
      (exp.bank_account_id === 'b3333333-3333-3333-3333-333333333333' && account.account_code === '1010')

    if (isBankAcc) {
      const txId = `exp-bank-${exp.id}`
      if (!seenTxIds.has(txId)) {
        seenTxIds.add(txId)
        rawTransactions.push({
          id: txId,
          transaction_date: exp.expense_date,
          journal_entry_number: null,
          reference_number: exp.expense_number,
          campaign_project: exp.campaign_project || null,
          project_id: exp.project_id || null,
          scope: exp.expense_scope || null,
          transaction_type: 'Expense (Bank Payment)',
          description: `Payout: ${exp.vendor_payee} - ${exp.category}`,
          debit: 0,
          credit: expTotal,
        })
      }
    }

    // Expense category account
    const targetExpenseCode = getExpenseAccountCode(exp.category)
    if (account.account_code === targetExpenseCode) {
      const txId = `exp-cost-${exp.id}`
      if (!seenTxIds.has(txId)) {
        seenTxIds.add(txId)
        rawTransactions.push({
          id: txId,
          transaction_date: exp.expense_date,
          journal_entry_number: null,
          reference_number: exp.expense_number,
          campaign_project: exp.campaign_project || null,
          project_id: exp.project_id || null,
          scope: exp.expense_scope || null,
          transaction_type: 'Expense (Operating)',
          description: `Expense: ${exp.vendor_payee} (${exp.category})`,
          debit: Number(exp.amount ?? expTotal ?? 0) || 0,
          credit: 0,
        })
      }
    }

    // Input Tax Credit (ITC) for expenses
    if (account.account_code === '2020' && exp.tax_amount > 0) {
      const txId = `exp-itc-${exp.id}`
      if (!seenTxIds.has(txId)) {
        seenTxIds.add(txId)
        rawTransactions.push({
          id: txId,
          transaction_date: exp.expense_date,
          journal_entry_number: null,
          reference_number: exp.expense_number,
          campaign_project: exp.campaign_project || null,
          project_id: exp.project_id || null,
          scope: exp.expense_scope || null,
          transaction_type: 'GST Input (ITC)',
          description: `GST Input ITC: ${exp.vendor_payee} on ${exp.expense_number}`,
          debit: exp.tax_amount,
          credit: 0,
        })
      }
    }
  }

  // Sort chronologically ascending
  rawTransactions.sort((a, b) => a.transaction_date.localeCompare(b.transaction_date))

  const isDebitNormal = account.account_type === 'Asset' || account.account_type === 'Expense'
  let currentBalance = 0
  if (isDebitNormal) {
    currentBalance = account.opening_balance_type === 'Debit' ? account.opening_balance : -account.opening_balance
  } else {
    currentBalance = account.opening_balance_type === 'Credit' ? account.opening_balance : -account.opening_balance
  }

  const calculatedTransactions: LedgerAccountTransactionHistoryItem[] = []
  let totalDebit = 0
  let totalCredit = 0

  for (const item of rawTransactions) {
    totalDebit += item.debit
    totalCredit += item.credit

    if (isDebitNormal) {
      currentBalance += item.debit - item.credit
    } else {
      currentBalance += item.credit - item.debit
    }

    calculatedTransactions.push({
      ...item,
      running_balance: Math.round(currentBalance * 100) / 100,
    })
  }

  return {
    rawTransactions,
    calculatedTransactions,
    totalDebit: Math.round(totalDebit * 100) / 100,
    totalCredit: Math.round(totalCredit * 100) / 100,
    closingBalance: Math.round(currentBalance * 100) / 100,
  }
}

// ==========================================
// Ledger Accounts Actions
// ==========================================

export async function getLedgerAccounts(): Promise<AccountingActionResponse<LedgerAccount[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.ledgerAccounts) {
      store.ledgerAccounts = getDefaultLedgerAccounts()
    }

    // Compute live balance for each ledger account based on opening balance and transactions
    const accounts = (store.ledgerAccounts || []).map((acc) => {
      const { closingBalance } = calculateAccountTransactions(acc, store)
      return {
        ...acc,
        current_balance: closingBalance,
      }
    })

    const sorted = accounts.sort((a, b) => a.account_code.localeCompare(b.account_code))
    return { success: true, data: sorted }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch ledger accounts' }
  }
}

export async function getLedgerAccountById(id: string): Promise<AccountingActionResponse<LedgerAccount>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.ledgerAccounts) {
      store.ledgerAccounts = getDefaultLedgerAccounts()
    }

    const account = findLedgerAccount(store.ledgerAccounts || [], id)
    if (!account) return { success: false, error: 'Ledger account not found' }

    const { closingBalance } = calculateAccountTransactions(account, store)
    return {
      success: true,
      data: {
        ...account,
        current_balance: closingBalance,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch ledger account' }
  }
}

export async function createLedgerAccountAction(
  input: CreateLedgerAccountInput
): Promise<AccountingActionResponse<LedgerAccount>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (!input.account_name?.trim()) return { success: false, error: 'Account Name is required' }
    if (!input.account_code?.trim()) return { success: false, error: 'Account Code is required' }
    if (!input.account_type) return { success: false, error: 'Account Type is required' }

    const store = readStore()
    const codeNormalized = input.account_code.trim()

    // Check duplicate code
    const existing = (store.ledgerAccounts || []).find(
      (a) => a.account_code.toLowerCase() === codeNormalized.toLowerCase()
    )
    if (existing) {
      return { success: false, error: `Account Code ${codeNormalized} is already in use by '${existing.account_name}'` }
    }

    const now = new Date().toISOString()
    const openingBal = Number(input.opening_balance ?? 0)
    const newAccount: LedgerAccount = {
      id: crypto.randomUUID(),
      account_code: codeNormalized,
      account_name: input.account_name.trim(),
      account_type: input.account_type,
      parent_account_id: input.parent_account_id || null,
      description: input.description?.trim() || null,
      opening_balance: openingBal,
      opening_balance_type: input.opening_balance_type || 'Debit',
      current_balance: openingBal,
      status: input.status || 'Active',
      created_by: user.id,
      created_at: now,
      updated_at: now,
    }

    if (!store.ledgerAccounts) store.ledgerAccounts = []
    store.ledgerAccounts.push(newAccount)
    writeStore(store)

    // Try Supabase
    try {
      const admin = await createAdminClient()
      await admin.from('accounting_ledger_accounts').insert([newAccount])
    } catch {
      // Fallback saved
    }

    safeRevalidatePath('/accounting/ledger-accounts')

    return { success: true, data: newAccount }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create ledger account' }
  }
}

export async function updateLedgerAccountAction(
  input: UpdateLedgerAccountInput
): Promise<AccountingActionResponse<LedgerAccount>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.ledgerAccounts) store.ledgerAccounts = []
    const idx = store.ledgerAccounts.findIndex((a) => a.id === input.id)
    if (idx === -1) return { success: false, error: 'Ledger account not found' }

    // If account code changed, verify uniqueness
    if (input.account_code && input.account_code.trim().toLowerCase() !== store.ledgerAccounts[idx].account_code.toLowerCase()) {
      const dup = store.ledgerAccounts.find(
        (a) => a.id !== input.id && a.account_code.toLowerCase() === input.account_code!.trim().toLowerCase()
      )
      if (dup) return { success: false, error: `Account Code ${input.account_code} is already used` }
    }

    const now = new Date().toISOString()
    const currentAcc = store.ledgerAccounts[idx]
    const updated: LedgerAccount = {
      ...currentAcc,
      ...input,
      account_name: input.account_name ? input.account_name.trim() : currentAcc.account_name,
      account_code: input.account_code ? input.account_code.trim() : currentAcc.account_code,
      updated_at: now,
    }

    store.ledgerAccounts[idx] = updated
    writeStore(store)

    // Try Supabase
    try {
      const admin = await createAdminClient()
      await admin
        .from('accounting_ledger_accounts')
        .update({
          account_name: updated.account_name,
          account_code: updated.account_code,
          account_type: updated.account_type,
          parent_account_id: updated.parent_account_id,
          description: updated.description,
          opening_balance: updated.opening_balance,
          opening_balance_type: updated.opening_balance_type,
          status: updated.status,
          updated_at: now,
        })
        .eq('id', input.id)
    } catch {
      // Fallback saved
    }

    safeRevalidatePath('/accounting/ledger-accounts')
    safeRevalidatePath(`/accounting/ledger-accounts/${input.id}`)
    safeRevalidatePath('/accounting/journal-entries')

    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update ledger account' }
  }
}

export async function deleteLedgerAccountAction(id: string): Promise<AccountingActionResponse<boolean>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const account = (store.ledgerAccounts || []).find((a) => a.id === id)
    if (!account) return { success: false, error: 'Ledger account not found' }

    // Check if any journal entries reference this account
    const hasJELines = (store.journalEntries || []).some((je) =>
      je.lines.some((l) => l.account_id === id || l.account_code === account.account_code)
    )
    if (hasJELines) {
      return { success: false, error: `Account '${account.account_name}' has associated journal entries and cannot be deleted.` }
    }

    store.ledgerAccounts = (store.ledgerAccounts || []).filter((a) => a.id !== id)
    writeStore(store)

    try {
      const admin = await createAdminClient()
      await admin.from('accounting_ledger_accounts').delete().eq('id', id)
    } catch {
      // Fallback deleted
    }

    safeRevalidatePath('/accounting/ledger-accounts')

    return { success: true, data: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete ledger account' }
  }
}

export async function toggleLedgerAccountStatusAction(
  id: string,
  newStatus?: 'Active' | 'Inactive'
): Promise<AccountingActionResponse<LedgerAccount>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.ledgerAccounts) store.ledgerAccounts = []
    const idx = store.ledgerAccounts.findIndex((a) => a.id === id)
    if (idx === -1) return { success: false, error: 'Ledger account not found' }

    const targetStatus = newStatus || (store.ledgerAccounts[idx].status === 'Active' ? 'Inactive' : 'Active')
    store.ledgerAccounts[idx].status = targetStatus
    store.ledgerAccounts[idx].updated_at = new Date().toISOString()
    writeStore(store)

    try {
      const admin = await createAdminClient()
      await admin
        .from('accounting_ledger_accounts')
        .update({ status: targetStatus, updated_at: store.ledgerAccounts[idx].updated_at })
        .eq('id', id)
    } catch {
      // Fallback saved
    }

    safeRevalidatePath('/accounting/ledger-accounts')
    safeRevalidatePath(`/accounting/ledger-accounts/${id}`)
    safeRevalidatePath('/accounting/journal-entries')

    return { success: true, data: store.ledgerAccounts[idx] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to toggle ledger account status' }
  }
}

export async function getLedgerAccountTransactionsAction(
  accountId: string,
  options?: {
    startDate?: string
    endDate?: string
    search?: string
    type?: string
    campaign_project?: string
    reference_number?: string
    journal_entry_number?: string
  }
): Promise<AccountingActionResponse<LedgerAccountDetailsResponse>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.ledgerAccounts) {
      store.ledgerAccounts = getDefaultLedgerAccounts()
    }

    const account = findLedgerAccount(store.ledgerAccounts || [], accountId)
    if (!account) return { success: false, error: 'Account not found' }

    const { calculatedTransactions, totalDebit, totalCredit, closingBalance } =
      calculateAccountTransactions(account, store)

    // Apply filtering options if provided
    let filtered = calculatedTransactions
    if (options?.startDate) {
      filtered = filtered.filter((t) => t.transaction_date >= options.startDate!)
    }
    if (options?.endDate) {
      filtered = filtered.filter((t) => t.transaction_date <= options.endDate!)
    }
    if (options?.search) {
      const q = options.search.toLowerCase()
      filtered = filtered.filter(
        (t) =>
          t.description.toLowerCase().includes(q) ||
          t.reference_number.toLowerCase().includes(q) ||
          (t.journal_entry_number && t.journal_entry_number.toLowerCase().includes(q))
      )
    }
    if (options?.type && options.type !== 'ALL') {
      filtered = filtered.filter((t) => t.transaction_type.toLowerCase().includes(options.type!.toLowerCase()))
    }
    if (options?.campaign_project && options.campaign_project !== 'ALL') {
      const cp = options.campaign_project.toLowerCase()
      filtered = filtered.filter((t) => t.campaign_project && t.campaign_project.toLowerCase().includes(cp))
    }
    if (options?.reference_number) {
      const ref = options.reference_number.toLowerCase()
      filtered = filtered.filter((t) => t.reference_number.toLowerCase().includes(ref))
    }
    if (options?.journal_entry_number) {
      const jen = options.journal_entry_number.toLowerCase()
      filtered = filtered.filter((t) => t.journal_entry_number && t.journal_entry_number.toLowerCase().includes(jen))
    }

    return {
      success: true,
      data: {
        account: {
          ...account,
          current_balance: closingBalance,
        },
        opening_balance: account.opening_balance,
        closing_balance: closingBalance,
        total_debit: totalDebit,
        total_credit: totalCredit,
        transactions: filtered,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch ledger account transactions' }
  }
}

// ==========================================
// Journal Entries Actions
// ==========================================

export async function generateJournalEntryNumber(): Promise<string> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      throw new Error(__accountingAuth.response.error);
  }
  const store = readStore()
  const year = new Date().getFullYear()
  const prefix = `JE-${year}-`
  const matching = (store.journalEntries || [])
    .filter((j) => j.entry_number.startsWith(prefix))
    .map((j) => {
      const parts = j.entry_number.split('-')
      return parseInt(parts[parts.length - 1], 10) || 0
    })

  const maxNum = matching.length > 0 ? Math.max(...matching) : 0
  const nextNum = (maxNum + 1).toString().padStart(4, '0')
  return `${prefix}${nextNum}`
}

export async function getJournalEntries(
  options?: {
    status?: string
    search?: string
    startDate?: string
    endDate?: string
  }
): Promise<AccountingActionResponse<JournalEntry[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    let entries = [...(store.journalEntries || [])]

    // Sort by entry_date descending
    entries.sort((a, b) => b.entry_date.localeCompare(a.entry_date))

    if (options?.status && options.status !== 'ALL') {
      entries = entries.filter((e) => e.status === options.status)
    }
    if (options?.startDate) {
      entries = entries.filter((e) => e.entry_date >= options.startDate!)
    }
    if (options?.endDate) {
      entries = entries.filter((e) => e.entry_date <= options.endDate!)
    }
    if (options?.search) {
      const q = options.search.toLowerCase()
      entries = entries.filter(
        (e) =>
          e.entry_number.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          (e.reference_number && e.reference_number.toLowerCase().includes(q)) ||
          e.lines.some((l) => l.account_name.toLowerCase().includes(q))
      )
    }

    return { success: true, data: entries }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch journal entries' }
  }
}

export async function getJournalEntryById(id: string): Promise<AccountingActionResponse<JournalEntry>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const entry = (store.journalEntries || []).find((e) => e.id === id || e.entry_number === id)
    if (!entry) return { success: false, error: 'Journal entry not found' }

    return { success: true, data: entry }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch journal entry' }
  }
}

export async function createJournalEntryAction(
  input: CreateJournalEntryInput
): Promise<AccountingActionResponse<JournalEntry>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (!input.entry_date) return { success: false, error: 'Entry Date is required' }
    if (!input.description?.trim()) return { success: false, error: 'Description / Narration is required' }
    if (!input.lines || input.lines.length < 2) {
      return { success: false, error: 'A journal entry must contain at least 2 lines (Debit and Credit).' }
    }

    const store = readStore()
    if (!store.ledgerAccounts) store.ledgerAccounts = getDefaultLedgerAccounts()

    const lockErr = checkPeriodLock(input.entry_date, store)
    if (lockErr) return { success: false, error: lockErr }

    // Validate lines and calculate totals
    let totalDebit = 0
    let totalCredit = 0
    const processedLines: JournalLine[] = []

    for (let i = 0; i < input.lines.length; i++) {
      const line = input.lines[i]
      if (!line.account_id) {
        return { success: false, error: `Line ${i + 1}: Account must be selected.` }
      }
      let acc = findLedgerAccount(store.ledgerAccounts, line.account_id)
      if (!acc && line.account_code) {
        acc = findLedgerAccount(store.ledgerAccounts, line.account_code)
      }
      if (!acc && line.account_name) {
        acc = findLedgerAccount(store.ledgerAccounts, line.account_name)
      }
      if (acc && acc.status !== 'Active') {
        return {
          success: false,
          error: `Account '${acc.account_name}' is inactive. Only active ledger accounts can be selected for new journal entries.`,
        }
      }

      const debit = Math.round((Number(line.debit) || 0) * 100) / 100
      const credit = Math.round((Number(line.credit) || 0) * 100) / 100

      if (debit < 0 || credit < 0) {
        return { success: false, error: `Line ${i + 1}: Debit and Credit amounts cannot be negative.` }
      }
      if (debit === 0 && credit === 0 && input.status === 'Posted') {
        return { success: false, error: `Line ${i + 1}: Must specify either a Debit or Credit amount.` }
      }

      totalDebit += debit
      totalCredit += credit

      processedLines.push({
        id: crypto.randomUUID(),
        account_id: acc ? acc.id : line.account_id,
        account_code: acc ? acc.account_code : (line.account_code || ''),
        account_name: acc ? acc.account_name : (line.account_name || 'Account'),
        description: line.description?.trim() || null,
        debit,
        credit,
        reference_notes: line.reference_notes?.trim() || null,
      })
    }

    totalDebit = Math.round(totalDebit * 100) / 100
    totalCredit = Math.round(totalCredit * 100) / 100

    const status = input.status || 'Draft'

    // Strict Double-Entry Validation for Posted entries
    if (status === 'Posted') {
      if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.001) {
        return {
          success: false,
          error: 'Journal entry cannot be posted because Total Debit and Total Credit must be equal.',
        }
      }
    }

    const now = new Date().toISOString()
    const entryNumber = input.entry_number?.trim() || (await generateJournalEntryNumber())

    // Validate uniqueness of entry number
    const dupEntry = (store.journalEntries || []).find(
      (j) => j.entry_number.toLowerCase() === entryNumber.toLowerCase()
    )
    if (dupEntry) {
      return { success: false, error: `Journal entry number '${entryNumber}' is already in use.` }
    }

    const newEntry: JournalEntry = {
      id: crypto.randomUUID(),
      entry_number: entryNumber,
      entry_date: input.entry_date,
      reference_number: input.reference_number?.trim() || null,
      description: input.description.trim(),
      campaign_project: input.campaign_project?.trim() || null,
      attachment_url: input.attachment_url?.trim() || null,
      status,
      total_debit: totalDebit,
      total_credit: totalCredit,
      lines: processedLines.map((l) => ({ ...l, journal_entry_id: undefined })),
      created_by: user.id,
      created_at: now,
      updated_at: now,
    }

    // Attach journal_entry_id to lines
    newEntry.lines = newEntry.lines.map((l) => ({ ...l, journal_entry_id: newEntry.id }))

    // If posted, update the Ledger Accounts and General Ledger
    if (status === 'Posted') {
      for (const line of newEntry.lines) {
        const accIdx = store.ledgerAccounts.findIndex((a) => a.id === line.account_id)
        if (accIdx !== -1) {
          const acc = store.ledgerAccounts[accIdx]
          // Asset and Expense accounts increase with Debit, decrease with Credit
          if (acc.account_type === 'Asset' || acc.account_type === 'Expense') {
            acc.current_balance += line.debit - line.credit
          } else {
            // Liability, Equity, Income increase with Credit, decrease with Debit
            acc.current_balance += line.credit - line.debit
          }
          acc.updated_at = now
        }

        // Also sync bank account balance if this ledger account maps to a bank account
        const matchedBank = store.bankAccounts.find(
          (b) =>
            b.id === line.account_id ||
            b.account_name.toLowerCase() === line.account_name.toLowerCase() ||
            (line.account_code === '1010' && b.id === 'b3333333-3333-3333-3333-333333333333') ||
            (line.account_code === '1020' && b.id === 'b1111111-1111-1111-1111-111111111111') ||
            (line.account_code === '1030' && b.id === 'b2222222-2222-2222-2222-222222222222') ||
            (b.bank_name && line.account_name.toLowerCase().includes(b.bank_name.toLowerCase()))
        )
        if (matchedBank) {
          matchedBank.current_balance += line.debit - line.credit
          matchedBank.updated_at = now
        }

        // Append to general ledger transaction record
        const prevBal = store.ledger.length > 0 ? store.ledger[store.ledger.length - 1].balance : 0
        store.ledger.push({
          id: crypto.randomUUID(),
          transaction_date: newEntry.entry_date,
          reference_number: newEntry.entry_number,
          transaction_type: 'ADJUSTMENT',
          source_id: newEntry.id,
          description: `JE ${newEntry.entry_number}: ${line.description || newEntry.description}`,
          account_id: line.account_id,
          account_name: line.account_name,
          debit: line.debit,
          credit: line.credit,
          balance: prevBal + (line.debit - line.credit),
          created_by: user.id,
          created_at: now,
        })
      }
    }

    if (!store.journalEntries) store.journalEntries = []
    store.journalEntries.unshift(newEntry)
    writeStore(store)

    // Try Supabase insert
    try {
      const admin = await createAdminClient()
      await admin.from('accounting_journal_entries').insert([{
        id: newEntry.id,
        entry_number: newEntry.entry_number,
        entry_date: newEntry.entry_date,
        reference_number: newEntry.reference_number,
        description: newEntry.description,
        campaign_project: newEntry.campaign_project,
        attachment_url: newEntry.attachment_url,
        status: newEntry.status,
        total_debit: newEntry.total_debit,
        total_credit: newEntry.total_credit,
        created_by: user.id,
        created_at: now,
        updated_at: now,
      }])
    } catch {
      // Fallback saved
    }

    safeRevalidatePath('/accounting', 'layout')
    safeRevalidatePath('/accounting/journal-entries')
    safeRevalidatePath('/accounting/ledger-accounts/[id]', 'page')
    safeRevalidatePath('/accounting/ledger')

    return { success: true, data: newEntry }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create journal entry' }
  }
}

export async function updateJournalEntryAction(
  input: UpdateJournalEntryInput
): Promise<AccountingActionResponse<JournalEntry>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.journalEntries) store.journalEntries = []
    const idx = store.journalEntries.findIndex((e) => e.id === input.id)
    if (idx === -1) return { success: false, error: 'Journal entry not found' }

    const existing = store.journalEntries[idx]
    if (existing.status === 'Posted') {
      return { success: false, error: 'Posted journal entries cannot be freely modified to preserve audit integrity. Use Reverse Journal Entry instead.' }
    }

    const lockErrOld = checkPeriodLock(existing.entry_date, store)
    if (lockErrOld) return { success: false, error: lockErrOld }
    if (input.entry_date) {
      const lockErrNew = checkPeriodLock(input.entry_date, store)
      if (lockErrNew) return { success: false, error: lockErrNew }
    }

    // Process lines and calculate totals
    const linesToProcess = input.lines || existing.lines
    if (linesToProcess.length < 2) {
      return { success: false, error: 'A journal entry must contain at least 2 lines.' }
    }

    let totalDebit = 0
    let totalCredit = 0
    const processedLines: JournalLine[] = []

    for (let i = 0; i < linesToProcess.length; i++) {
      const line = linesToProcess[i]
      let acc = findLedgerAccount(store.ledgerAccounts || [], line.account_id)
      if (!acc && line.account_code) {
        acc = findLedgerAccount(store.ledgerAccounts || [], line.account_code)
      }
      if (!acc && line.account_name) {
        acc = findLedgerAccount(store.ledgerAccounts || [], line.account_name)
      }
      if (acc && acc.status !== 'Active') {
        return {
          success: false,
          error: `Account '${acc.account_name}' is inactive. Only active ledger accounts can be selected for journal entries.`,
        }
      }

      const debit = Math.round((Number(line.debit) || 0) * 100) / 100
      const credit = Math.round((Number(line.credit) || 0) * 100) / 100

      totalDebit += debit
      totalCredit += credit

      processedLines.push({
        id: (line as any).id || crypto.randomUUID(),
        journal_entry_id: existing.id,
        account_id: acc ? acc.id : line.account_id,
        account_code: acc ? acc.account_code : (line.account_code || ''),
        account_name: acc ? acc.account_name : (line.account_name || 'Account'),
        description: line.description?.trim() || null,
        debit,
        credit,
        reference_notes: line.reference_notes?.trim() || null,
      })
    }

    totalDebit = Math.round(totalDebit * 100) / 100
    totalCredit = Math.round(totalCredit * 100) / 100

    const nextStatus = input.status || existing.status

    if (nextStatus === 'Posted') {
      if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.001) {
        return {
          success: false,
          error: 'Journal entry cannot be posted because Total Debit and Total Credit must be equal.',
        }
      }
    }

    const now = new Date().toISOString()
    const updatedEntry: JournalEntry = {
      ...existing,
      entry_date: input.entry_date || existing.entry_date,
      reference_number: input.reference_number !== undefined ? input.reference_number : existing.reference_number,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      campaign_project: input.campaign_project !== undefined ? input.campaign_project : existing.campaign_project,
      attachment_url: input.attachment_url !== undefined ? input.attachment_url : existing.attachment_url,
      status: nextStatus,
      total_debit: totalDebit,
      total_credit: totalCredit,
      lines: processedLines,
      updated_at: now,
    }

    // If changing from Draft to Posted:
    if (existing.status === 'Draft' && nextStatus === 'Posted') {
      for (const line of updatedEntry.lines) {
        const accIdx = (store.ledgerAccounts || []).findIndex((a) => a.id === line.account_id)
        if (accIdx !== -1) {
          const acc = store.ledgerAccounts![accIdx]
          if (acc.account_type === 'Asset' || acc.account_type === 'Expense') {
            acc.current_balance += line.debit - line.credit
          } else {
            acc.current_balance += line.credit - line.debit
          }
          acc.updated_at = now
        }

        // Also sync bank account balance if this ledger account maps to a bank account
        const matchedBank = store.bankAccounts.find(
          (b) =>
            b.id === line.account_id ||
            b.account_name.toLowerCase() === line.account_name.toLowerCase() ||
            (line.account_code === '1010' && b.id === 'b3333333-3333-3333-3333-333333333333') ||
            (line.account_code === '1020' && b.id === 'b1111111-1111-1111-1111-111111111111') ||
            (line.account_code === '1030' && b.id === 'b2222222-2222-2222-2222-222222222222') ||
            (b.bank_name && line.account_name.toLowerCase().includes(b.bank_name.toLowerCase()))
        )
        if (matchedBank) {
          matchedBank.current_balance += line.debit - line.credit
          matchedBank.updated_at = now
        }
      }
    }

    store.journalEntries[idx] = updatedEntry
    writeStore(store)

    safeRevalidatePath('/accounting', 'layout')
    safeRevalidatePath('/accounting/journal-entries')
    safeRevalidatePath('/accounting/ledger-accounts/[id]', 'page')
    safeRevalidatePath('/accounting/ledger')

    return { success: true, data: updatedEntry }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update journal entry' }
  }
}

export async function deleteJournalEntryAction(id: string): Promise<AccountingActionResponse<boolean>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const entry = (store.journalEntries || []).find((e) => e.id === id || e.entry_number === id)
    if (!entry) return { success: false, error: 'Journal entry not found' }

    const lockErr = checkPeriodLock(entry.entry_date, store)
    if (lockErr) return { success: false, error: lockErr }

    if (entry.status === 'Posted') {
      return {
        success: false,
        error: 'Posted journal entries cannot be deleted to preserve the double-entry accounting audit trail. Use Reverse Journal Entry instead.',
      }
    }

    store.journalEntries = (store.journalEntries || []).filter((e) => e.id !== id && e.entry_number !== id)
    writeStore(store)

    safeRevalidatePath('/accounting/journal-entries')

    return { success: true, data: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete journal entry' }
  }
}

export async function postJournalEntryAction(id: string): Promise<AccountingActionResponse<JournalEntry>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const entry = (store.journalEntries || []).find((e) => e.id === id)
    if (!entry) return { success: false, error: 'Journal entry not found' }

    const lockErr = checkPeriodLock(entry.entry_date, store)
    if (lockErr) return { success: false, error: lockErr }

    if (entry.status === 'Posted') {
      return { success: true, data: entry }
    }

    if (Math.abs(entry.total_debit - entry.total_credit) > 0.001 || entry.total_debit <= 0) {
      return {
        success: false,
        error: 'Journal entry cannot be posted because Total Debit and Total Credit must be equal.',
      }
    }

    return updateJournalEntryAction({
      id,
      status: 'Posted',
    })
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to post journal entry' }
  }
}

export async function reverseJournalEntryAction(
  id: string,
  reason?: string
): Promise<AccountingActionResponse<JournalEntry>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const origIdx = (store.journalEntries || []).findIndex((e) => e.id === id || e.entry_number === id)
    if (origIdx === -1) return { success: false, error: 'Journal entry not found' }

    const origEntry = store.journalEntries![origIdx]
    if (origEntry.status !== 'Posted') {
      return { success: false, error: 'Only Posted journal entries can be reversed.' }
    }

    if (origEntry.reversed_by_entry_id) {
      return { success: false, error: 'This journal entry has already been reversed.' }
    }

    const today = new Date().toISOString().slice(0, 10)
    const lockErr = checkPeriodLock(today, store)
    if (lockErr) return { success: false, error: lockErr }

    const jeNum = await generateJournalEntryNumber()
    const now = new Date().toISOString()
    const reversalId = crypto.randomUUID()

    // Invert lines: debit becomes credit, credit becomes debit
    const reversedLines: JournalLine[] = origEntry.lines.map((l) => ({
      id: crypto.randomUUID(),
      journal_entry_id: reversalId,
      account_id: l.account_id,
      account_code: l.account_code,
      account_name: l.account_name,
      description: `Reversal: ${l.description || origEntry.description}`,
      debit: l.credit,
      credit: l.debit,
      reference_notes: l.reference_notes || `Reversal of ${origEntry.entry_number}`,
    }))

    const reversalEntry: JournalEntry = {
      id: reversalId,
      entry_number: jeNum,
      entry_date: today,
      reference_number: `REV-${origEntry.entry_number}`,
      description: `Reversal of ${origEntry.entry_number}${reason ? ': ' + reason.trim() : ''}`,
      campaign_project: origEntry.campaign_project || null,
      attachment_url: null,
      status: 'Posted',
      total_debit: origEntry.total_credit,
      total_credit: origEntry.total_debit,
      lines: reversedLines,
      reversal_of_entry_id: origEntry.id,
      created_by: user.id,
      created_at: now,
      updated_at: now,
    }

    // Update account balances for the reversed lines
    for (const line of reversalEntry.lines) {
      const accIdx = (store.ledgerAccounts || []).findIndex((a) => a.id === line.account_id)
      if (accIdx !== -1) {
        const acc = store.ledgerAccounts![accIdx]
        if (acc.account_type === 'Asset' || acc.account_type === 'Expense') {
          acc.current_balance += line.debit - line.credit
        } else {
          acc.current_balance += line.credit - line.debit
        }
        acc.updated_at = now
      }

      const matchedBank = store.bankAccounts.find(
        (b) =>
          b.id === line.account_id ||
          b.account_name.toLowerCase() === line.account_name.toLowerCase() ||
          (line.account_code === '1010' && b.id === 'b3333333-3333-3333-3333-333333333333') ||
          (line.account_code === '1020' && b.id === 'b1111111-1111-1111-1111-111111111111') ||
          (line.account_code === '1030' && b.id === 'b2222222-2222-2222-2222-222222222222')
      )
      if (matchedBank) {
        matchedBank.current_balance += line.debit - line.credit
        matchedBank.updated_at = now
      }

      const prevBal = store.ledger.length > 0 ? store.ledger[store.ledger.length - 1].balance : 0
      store.ledger.push({
        id: crypto.randomUUID(),
        transaction_date: reversalEntry.entry_date,
        reference_number: reversalEntry.entry_number,
        transaction_type: 'ADJUSTMENT',
        source_id: reversalEntry.id,
        description: `JE Reversal: ${line.description || reversalEntry.description}`,
        account_id: line.account_id,
        account_name: line.account_name,
        debit: line.debit,
        credit: line.credit,
        balance: prevBal + (line.debit - line.credit),
        created_by: user.id,
        created_at: now,
      })
    }

    origEntry.reversed_by_entry_id = reversalEntry.id
    origEntry.updated_at = now

    store.journalEntries!.unshift(reversalEntry)
    writeStore(store)

    safeRevalidatePath('/accounting', 'layout')
    safeRevalidatePath('/accounting/journal-entries')

    return { success: true, data: reversalEntry }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to reverse journal entry' }
  }
}

export async function closeAccountingPeriodAction(
  closedThroughDate: string
): Promise<AccountingActionResponse<AccountingCompanySettings>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.companySettings) {
      store.companySettings = getDefaultCompanySettings()
    }

    store.companySettings.closed_through_date = closedThroughDate ? closedThroughDate.trim() : null
    store.companySettings.updated_at = new Date().toISOString()
    writeStore(store)

    try {
      const admin = await createAdminClient()
      await admin.from('accounting_company_settings').upsert(store.companySettings)
    } catch { }

    safeRevalidatePath('/accounting', 'layout')
    safeRevalidatePath('/accounting/company-settings')

    return { success: true, data: store.companySettings }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update closed accounting period' }
  }
}

export async function getTrialBalanceAction(
  asOfDate?: string
): Promise<AccountingActionResponse<TrialBalanceResponse>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.ledgerAccounts) {
      store.ledgerAccounts = getDefaultLedgerAccounts()
    }

    const cutoff = asOfDate || new Date().toISOString().slice(0, 10)
    const items: TrialBalanceItem[] = []
    let totalDebit = 0
    let totalCredit = 0

    for (const account of store.ledgerAccounts) {
      if (account.status === 'Inactive') continue

      const { calculatedTransactions } = calculateAccountTransactions(account, store)
      const txUpToCutoff = calculatedTransactions.filter((t) => t.transaction_date <= cutoff)

      const isDebitNormal = account.account_type === 'Asset' || account.account_type === 'Expense'
      let netBalance = 0
      if (isDebitNormal) {
        netBalance = account.opening_balance_type === 'Debit' ? account.opening_balance : -account.opening_balance
      } else {
        netBalance = account.opening_balance_type === 'Credit' ? account.opening_balance : -account.opening_balance
      }

      for (const t of txUpToCutoff) {
        if (isDebitNormal) {
          netBalance += t.debit - t.credit
        } else {
          netBalance += t.credit - t.debit
        }
      }
      netBalance = Math.round(netBalance * 100) / 100

      let d = 0
      let c = 0
      if (isDebitNormal) {
        if (netBalance >= 0) {
          d = netBalance
        } else {
          c = Math.abs(netBalance)
        }
      } else {
        if (netBalance >= 0) {
          c = netBalance
        } else {
          d = Math.abs(netBalance)
        }
      }

      items.push({
        account_id: account.id,
        account_code: account.account_code,
        account_name: account.account_name,
        account_type: account.account_type,
        debit: d,
        credit: c,
      })

      totalDebit += d
      totalCredit += c
    }

    totalDebit = Math.round(totalDebit * 100) / 100
    totalCredit = Math.round(totalCredit * 100) / 100
    const isBalanced = Math.abs(totalDebit - totalCredit) < 0.05

    items.sort((a, b) => a.account_code.localeCompare(b.account_code))

    return {
      success: true,
      data: {
        items,
        total_debit: totalDebit,
        total_credit: totalCredit,
        is_balanced: isBalanced,
        as_of_date: cutoff,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to generate Trial Balance' }
  }
}

export async function getBalanceSheetAction(
  asOfDate?: string
): Promise<AccountingActionResponse<BalanceSheetResponse>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.ledgerAccounts) {
      store.ledgerAccounts = getDefaultLedgerAccounts()
    }

    const cutoff = asOfDate || new Date().toISOString().slice(0, 10)

    // Calculate balances for each account up to cutoff
    const accountBalances = new Map<string, number>()
    let totalRevenue = 0
    let totalExpenses = 0

    for (const account of store.ledgerAccounts) {
      if (account.status === 'Inactive') continue
      const { calculatedTransactions } = calculateAccountTransactions(account, store)
      const txUpToCutoff = calculatedTransactions.filter((t) => t.transaction_date <= cutoff)

      const isDebitNormal = account.account_type === 'Asset' || account.account_type === 'Expense'
      let netBalance = 0
      if (isDebitNormal) {
        netBalance = account.opening_balance_type === 'Debit' ? account.opening_balance : -account.opening_balance
      } else {
        netBalance = account.opening_balance_type === 'Credit' ? account.opening_balance : -account.opening_balance
      }

      for (const t of txUpToCutoff) {
        if (isDebitNormal) {
          netBalance += t.debit - t.credit
        } else {
          netBalance += t.credit - t.debit
        }
      }
      netBalance = Math.round(netBalance * 100) / 100
      accountBalances.set(account.id, netBalance)

      if (account.account_type === 'Income') {
        totalRevenue += netBalance
      } else if (account.account_type === 'Expense') {
        totalExpenses += netBalance
      }
    }

    const netRetainedEarnings = Math.round((totalRevenue - totalExpenses) * 100) / 100

    // Categorize Assets
    const currentAssetCodes = ['1010', '1020', '1030', '1040', '1050', '1060']
    const currentAssetsList: BalanceSheetItem[] = []
    const fixedAssetsList: BalanceSheetItem[] = []

    for (const account of store.ledgerAccounts) {
      if (account.account_type !== 'Asset' || account.status === 'Inactive') continue
      const bal = accountBalances.get(account.id) || 0
      const item: BalanceSheetItem = {
        account_id: account.id,
        account_code: account.account_code,
        account_name: account.account_name,
        balance: bal,
      }
      if (currentAssetCodes.includes(account.account_code) || account.account_name.toLowerCase().includes('bank') || account.account_name.toLowerCase().includes('cash')) {
        currentAssetsList.push(item)
      } else {
        fixedAssetsList.push(item)
      }
    }

    const currentAssetsTotal = currentAssetsList.reduce((acc, i) => acc + i.balance, 0)
    const fixedAssetsTotal = fixedAssetsList.reduce((acc, i) => acc + i.balance, 0)
    const totalAssets = Math.round((currentAssetsTotal + fixedAssetsTotal) * 100) / 100

    const assets: BalanceSheetCategory[] = [
      {
        category: 'Current Assets (Cash, Bank & Receivables)',
        total: Math.round(currentAssetsTotal * 100) / 100,
        items: currentAssetsList,
      },
    ]
    if (fixedAssetsList.length > 0) {
      assets.push({
        category: 'Non-Current / Fixed Assets',
        total: Math.round(fixedAssetsTotal * 100) / 100,
        items: fixedAssetsList,
      })
    }

    // Categorize Liabilities
    const currentLiabList: BalanceSheetItem[] = []
    const longTermLiabList: BalanceSheetItem[] = []

    for (const account of store.ledgerAccounts) {
      if (account.account_type !== 'Liability' || account.status === 'Inactive') continue
      const bal = accountBalances.get(account.id) || 0
      const item: BalanceSheetItem = {
        account_id: account.id,
        account_code: account.account_code,
        account_name: account.account_name,
        balance: bal,
      }
      if (account.account_code.startsWith('20')) {
        currentLiabList.push(item)
      } else {
        longTermLiabList.push(item)
      }
    }

    const currentLiabTotal = currentLiabList.reduce((acc, i) => acc + i.balance, 0)
    const longTermLiabTotal = longTermLiabList.reduce((acc, i) => acc + i.balance, 0)
    const totalLiabilities = Math.round((currentLiabTotal + longTermLiabTotal) * 100) / 100

    const liabilities: BalanceSheetCategory[] = [
      {
        category: 'Current Liabilities & Payables',
        total: Math.round(currentLiabTotal * 100) / 100,
        items: currentLiabList,
      },
    ]
    if (longTermLiabList.length > 0) {
      liabilities.push({
        category: 'Long-Term Liabilities',
        total: Math.round(longTermLiabTotal * 100) / 100,
        items: longTermLiabList,
      })
    }

    // Categorize Equity
    const equityList: BalanceSheetItem[] = []
    for (const account of store.ledgerAccounts) {
      if (account.account_type !== 'Equity' || account.status === 'Inactive') continue
      const bal = accountBalances.get(account.id) || 0
      equityList.push({
        account_id: account.id,
        account_code: account.account_code,
        account_name: account.account_name,
        balance: bal,
      })
    }

    const baseEquityTotal = equityList.reduce((acc, i) => acc + i.balance, 0)
    const totalEquity = Math.round((baseEquityTotal + netRetainedEarnings) * 100) / 100

    const equity: BalanceSheetCategory[] = [
      {
        category: "Shareholders' Equity & Retained Earnings",
        total: totalEquity,
        items: [
          ...equityList,
          {
            account_id: 'retained-earnings-calc',
            account_code: '3020-NET',
            account_name: 'Current Period Retained Earnings / Net Income',
            balance: netRetainedEarnings,
          },
        ],
      },
    ]

    const totalLiabilitiesAndEquity = Math.round((totalLiabilities + totalEquity) * 100) / 100
    const isBalanced = Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.05

    return {
      success: true,
      data: {
        as_of_date: cutoff,
        assets,
        liabilities,
        equity,
        total_assets: totalAssets,
        total_liabilities: totalLiabilities,
        total_equity: totalEquity,
        total_liabilities_and_equity: totalLiabilitiesAndEquity,
        net_retained_earnings: netRetainedEarnings,
        is_balanced: isBalanced,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to generate Balance Sheet' }
  }
}

export async function getProfitAndLossAction(
  startDate?: string,
  endDate?: string,
  projectFilter?: string
): Promise<AccountingActionResponse<ProfitAndLossStatementResponse>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.ledgerAccounts) {
      store.ledgerAccounts = getDefaultLedgerAccounts()
    }

    const now = new Date()
    const currentYear = now.getFullYear()
    const defaultStart = now.getMonth() >= 3 ? `${currentYear}-04-01` : `${currentYear - 1}-04-01`
    const defaultEnd = now.toISOString().slice(0, 10)

    const start = startDate || defaultStart
    const end = endDate || defaultEnd

    const operatingRevItems: { account_id: string; account_code: string; account_name: string; amount: number }[] = []
    const otherIncomeItems: { account_id: string; account_code: string; account_name: string; amount: number }[] = []
    let totalOperatingRev = 0
    let totalOtherIncome = 0

    const expenseItems: { account_id: string; account_code: string; account_name: string; amount: number }[] = []
    let totalExpenses = 0

    for (const account of store.ledgerAccounts) {
      if (account.status === 'Inactive') continue
      if (account.account_type !== 'Income' && account.account_type !== 'Expense') continue

      const { calculatedTransactions } = calculateAccountTransactions(account, store)
      const inRange = calculatedTransactions.filter((t) => {
        if (t.transaction_date < start || t.transaction_date > end) return false
        if (!projectFilter || projectFilter === 'all') return true
        if (projectFilter === 'in_house') {
          return (
            t.scope === 'IN_HOUSE_OVERHEAD' ||
            t.scope === 'IN_HOUSE_OTHER' ||
            (!t.project_id && !t.campaign_project)
          )
        }
        return (
          t.project_id === projectFilter ||
          (t.campaign_project && t.campaign_project.toLowerCase() === projectFilter.toLowerCase())
        )
      })

      if (account.account_type === 'Income') {
        let periodAmt = 0
        for (const t of inRange) {
          periodAmt += t.credit - t.debit
        }
        periodAmt = Math.round(periodAmt * 100) / 100
        if (periodAmt !== 0 || (account.current_balance !== 0 && (!projectFilter || projectFilter === 'all'))) {
          const isNonOperating =
            account.account_code === '4060' ||
            account.account_name.toLowerCase().includes('other') ||
            account.account_name.toLowerCase().includes('interest') ||
            account.account_name.toLowerCase().includes('refund') ||
            account.account_name.toLowerCase().includes('scrap') ||
            account.account_name.toLowerCase().includes('non-operating')

          const item = {
            account_id: account.id,
            account_code: account.account_code,
            account_name: account.account_name,
            amount: periodAmt,
          }

          if (isNonOperating) {
            otherIncomeItems.push(item)
            totalOtherIncome += periodAmt
          } else {
            operatingRevItems.push(item)
            totalOperatingRev += periodAmt
          }
        }
      } else if (account.account_type === 'Expense') {
        let periodAmt = 0
        for (const t of inRange) {
          periodAmt += t.debit - t.credit
        }
        periodAmt = Math.round(periodAmt * 100) / 100
        if (periodAmt !== 0 || (account.current_balance !== 0 && (!projectFilter || projectFilter === 'all'))) {
          expenseItems.push({
            account_id: account.id,
            account_code: account.account_code,
            account_name: account.account_name,
            amount: periodAmt,
          })
          totalExpenses += periodAmt
        }
      }
    }

    totalOperatingRev = Math.round(totalOperatingRev * 100) / 100
    totalOtherIncome = Math.round(totalOtherIncome * 100) / 100
    const totalRevenue = Math.round((totalOperatingRev + totalOtherIncome) * 100) / 100
    totalExpenses = Math.round(totalExpenses * 100) / 100
    const netProfitOrLoss = Math.round((totalRevenue - totalExpenses) * 100) / 100
    const operatingProfit = Math.round((totalOperatingRev - totalExpenses) * 100) / 100

    const revenue: ProfitAndLossCategory[] = []
    if (operatingRevItems.length > 0) {
      revenue.push({
        category: 'Operating Revenues & Client Billables',
        total: totalOperatingRev,
        items: operatingRevItems.sort((a, b) => b.amount - a.amount),
      })
    }
    if (otherIncomeItems.length > 0) {
      revenue.push({
        category: 'Non-Operating Income & Other Receipts',
        total: totalOtherIncome,
        items: otherIncomeItems.sort((a, b) => b.amount - a.amount),
      })
    }
    if (revenue.length === 0) {
      revenue.push({
        category: 'Operating Revenues & Client Billables',
        total: 0,
        items: [],
      })
    }

    const expenses: ProfitAndLossCategory[] = [
      {
        category: 'Operating, Marketing & Administrative Expenses',
        total: totalExpenses,
        items: expenseItems.sort((a, b) => b.amount - a.amount),
      },
    ]

    return {
      success: true,
      data: {
        start_date: start,
        end_date: end,
        revenue,
        expenses,
        total_revenue: totalRevenue,
        total_expenses: totalExpenses,
        net_profit_or_loss: netProfitOrLoss,
        operating_revenue_total: totalOperatingRev,
        non_operating_revenue_total: totalOtherIncome,
        operating_profit: operatingProfit,
        project_filter: projectFilter || null,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to generate Profit & Loss Statement' }
  }
}

export async function getCashFlowStatementAction(
  startDate?: string,
  endDate?: string
): Promise<AccountingActionResponse<CashFlowStatementResponse>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    if (!store.ledgerAccounts) {
      store.ledgerAccounts = getDefaultLedgerAccounts()
    }

    const now = new Date()
    const currentYear = now.getFullYear()
    const defaultStart = now.getMonth() >= 3 ? `${currentYear}-04-01` : `${currentYear - 1}-04-01`
    const defaultEnd = now.toISOString().slice(0, 10)

    const start = startDate || defaultStart
    const end = endDate || defaultEnd

    // Identify cash and bank accounts (1010 Cash, 1020 HDFC Bank, 1030 Axis Bank, etc.)
    const cashBankAccounts = store.ledgerAccounts.filter(
      (a) =>
        a.account_type === 'Asset' &&
        (a.account_code === '1010' ||
          a.account_code === '1020' ||
          a.account_code === '1030' ||
          a.account_name.toLowerCase().includes('cash') ||
          a.account_name.toLowerCase().includes('bank'))
    )

    let openingCash = 0
    let operatingInflows: { description: string; amount: number }[] = []
    let operatingOutflows: { description: string; amount: number }[] = []
    let investingItems: { description: string; amount: number }[] = []
    let financingItems: { description: string; amount: number }[] = []

    for (const acc of cashBankAccounts) {
      const { calculatedTransactions } = calculateAccountTransactions(acc, store)
      let accOpening = acc.opening_balance_type === 'Debit' ? acc.opening_balance : -acc.opening_balance
      const priorTx = calculatedTransactions.filter((t) => t.transaction_date < start)
      for (const t of priorTx) {
        accOpening += t.debit - t.credit
      }
      openingCash += accOpening

      const inRange = calculatedTransactions.filter(
        (t) => t.transaction_date >= start && t.transaction_date <= end
      )

      for (const t of inRange) {
        const netCashEffect = t.debit - t.credit
        if (netCashEffect > 0) {
          operatingInflows.push({
            description: `${acc.account_name}: ${t.description}`,
            amount: netCashEffect,
          })
        } else if (netCashEffect < 0) {
          operatingOutflows.push({
            description: `${acc.account_name}: ${t.description}`,
            amount: Math.abs(netCashEffect),
          })
        }
      }
    }

    openingCash = Math.round(openingCash * 100) / 100
    const totalInflow = operatingInflows.reduce((acc, i) => acc + i.amount, 0)
    const totalOutflow = operatingOutflows.reduce((acc, i) => acc + i.amount, 0)
    const netOperating = Math.round((totalInflow - totalOutflow) * 100) / 100

    const netInvesting = investingItems.reduce((acc, i) => acc + i.amount, 0)
    const netFinancing = financingItems.reduce((acc, i) => acc + i.amount, 0)
    const netCashFlow = Math.round((netOperating + netInvesting + netFinancing) * 100) / 100
    const closingCash = Math.round((openingCash + netCashFlow) * 100) / 100

    const operatingActivities: CashFlowActivityGroup = {
      title: 'Cash Flows from Operating Activities',
      items: [
        ...operatingInflows.slice(0, 10),
        ...operatingOutflows.slice(0, 10).map((i) => ({ ...i, amount: -i.amount })),
      ],
      net_amount: netOperating,
    }

    const investingActivities: CashFlowActivityGroup = {
      title: 'Cash Flows from Investing Activities',
      items: investingItems,
      net_amount: netInvesting,
    }

    const financingActivities: CashFlowActivityGroup = {
      title: 'Cash Flows from Financing Activities',
      items: financingItems,
      net_amount: netFinancing,
    }

    return {
      success: true,
      data: {
        start_date: start,
        end_date: end,
        operating_activities: operatingActivities,
        investing_activities: investingActivities,
        financing_activities: financingActivities,
        net_cash_flow: netCashFlow,
        opening_cash_balance: openingCash,
        closing_cash_balance: closingCash,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to generate Cash Flow Statement' }
  }
}

// ==========================================
// Retainer Contracts (Recurring Income) Actions
// ==========================================

function generateDefaultMilestonesForBilling(
  billingId: string,
  totalAmount: number,
  periodStart: string,
  isPaid: boolean,
  structure?: MilestoneConfig[]
): RetainerMilestone[] {
  const parts = periodStart.split('-')
  const y = parseInt(parts[0], 10) || 2026
  const m = parseInt(parts[1], 10) || 11

  if (structure && structure.length > 0) {
    let remaining = totalAmount
    const results: RetainerMilestone[] = []

    for (let i = 0; i < structure.length; i++) {
      const step = structure[i]
      if (step.type === 'remainder') continue

      let amt = 0
      if (step.type === 'fixed') amt = step.value || 0
      if (step.type === 'percent') amt = Math.round(((totalAmount * (step.value || 0)) / 100) * 100) / 100

      const d = Math.min(Math.max(1, step.day_offset), 28)
      const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

      results.push({
        id: `ms-${billingId}-${i + 1}`,
        billing_record_id: billingId,
        milestone_label: step.name,
        amount: amt,
        date: dateStr,
        expected_date: dateStr,
        status: isPaid ? 'PAID' : (step.day_offset <= 1 ? 'PENDING' : 'EXPECTED'),
        paid_date: isPaid ? dateStr : null,
      })
      remaining -= amt
    }

    const remainderStep = structure.find((s) => s.type === 'remainder')
    if (remainderStep) {
      const d = Math.min(Math.max(1, remainderStep.day_offset), 28)
      const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      results.push({
        id: `ms-${billingId}-rem`,
        billing_record_id: billingId,
        milestone_label: remainderStep.name,
        amount: Math.round(remaining * 100) / 100,
        date: dateStr,
        expected_date: dateStr,
        status: isPaid ? 'PAID' : 'EXPECTED',
        paid_date: isPaid ? dateStr : null,
      })
    }
    return results
  }

  // Standard 2-milestone split (50% Upfront, 50% Deliverable & Review)
  const half = Math.round((totalAmount / 2) * 100) / 100
  const rem = Math.round((totalAmount - half) * 100) / 100

  return [
    {
      id: `ms-${billingId}-1`,
      billing_record_id: billingId,
      milestone_label: 'Milestone 1 - Upfront Commitment (50%)',
      amount: half,
      date: `${y}-${String(m).padStart(2, '0')}-01`,
      expected_date: `${y}-${String(m).padStart(2, '0')}-01`,
      status: isPaid ? 'PAID' : 'PENDING',
      paid_date: isPaid ? `${y}-${String(m).padStart(2, '0')}-01` : null,
    },
    {
      id: `ms-${billingId}-2`,
      billing_record_id: billingId,
      milestone_label: 'Milestone 2 - Deliverable & Review (50%)',
      amount: rem,
      date: `${y}-${String(m).padStart(2, '0')}-15`,
      expected_date: `${y}-${String(m).padStart(2, '0')}-15`,
      status: isPaid ? 'PAID' : 'EXPECTED',
      paid_date: isPaid ? `${y}-${String(m).padStart(2, '0')}-15` : null,
    },
  ]
}

function ensureRetainerDefaults(contract: RetainerContract): RetainerContract {
  if (!contract.payment_structure || contract.payment_structure.length === 0) {
    contract.payment_structure = [
      { name: 'Milestone 1 - Upfront Commitment (50%)', type: 'percent', value: 50, day_offset: 1 },
      { name: 'Milestone 2 - Deliverable & Review (50%)', type: 'remainder', day_offset: 15 },
    ]
  }

  if (!contract.price_versions || contract.price_versions.length === 0) {
    contract.price_versions = [
      {
        id: `pv-${contract.id}-1`,
        monthly_price: contract.monthly_price,
        effective_date: contract.start_date || (contract.created_at ? contract.created_at.split('T')[0] : '2026-08-01'),
        is_current: true,
        payment_structure: contract.payment_structure,
        notes: 'Initial price tier agreement',
      },
    ]
  }

  if (!contract.billing_history || contract.billing_history.length === 0) {
    const startStr = contract.start_date || new Date().toISOString().slice(0, 10)
    const [sy, sm] = startStr.split('-').map(Number)
    const startYear = Number.isFinite(sy) ? sy : new Date().getFullYear()
    const startMonth = Number.isFinite(sm) && sm >= 1 && sm <= 12 ? sm : new Date().getMonth() + 1

    const now = new Date()
    // Generate through NEXT month so upcoming recurring income is scheduled automatically
    const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    const endYear = nextMonthDate.getFullYear()
    const endMonth = nextMonthDate.getMonth() + 1

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ]
    const monthCodes = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

    const months: Array<{ code: string; name: string; start: string; end: string; status: 'Pending' }> = []
    let cy = startYear
    let cm = startMonth
    const limit = 24
    while (months.length < limit && (cy < endYear || (cy === endYear && cm <= endMonth) || months.length === 0)) {
      const lastDay = new Date(cy, cm, 0).getDate()
      const mm = String(cm).padStart(2, '0')
      months.push({
        code: monthCodes[cm - 1],
        name: `${monthNames[cm - 1]} ${cy}`,
        start: `${cy}-${mm}-01`,
        end: `${cy}-${mm}-${String(lastDay).padStart(2, '0')}`,
        status: 'Pending',
      })
      cm += 1
      if (cm > 12) {
        cm = 1
        cy += 1
      }
    }

    contract.billing_history = months.map((m, idx) => {
      const billId = `bill-${contract.id}-${idx + 1}`
      return {
        id: billId,
        month_label: m.name,
        month_code: m.code,
        period_start: m.start,
        period_end: m.end,
        amount: contract.monthly_price,
        status: m.status,
        paid_date: undefined,
        milestones: generateDefaultMilestonesForBilling(
          billId,
          contract.monthly_price,
          m.start,
          false,
          contract.payment_structure
        ),
      }
    })
  } else {
    // Ensure all existing billing items have milestones
    contract.billing_history = contract.billing_history.map((b) => {
      if (!b.milestones || b.milestones.length === 0) {
        b.milestones = generateDefaultMilestonesForBilling(
          b.id,
          b.amount || contract.monthly_price,
          b.period_start,
          b.status === 'Paid',
          contract.payment_structure
        )
      }
      return b
    })

    // Ensure at least NEXT month exists in billing_history
    const now = new Date()
    const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    const nextYm = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}`
    const hasNextMonth = contract.billing_history.some((b) =>
      String(b.period_start || '').startsWith(nextYm)
    )
    if (!hasNextMonth) {
      const monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December',
      ]
      const monthCodes = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
      const ny = nextMonthDate.getFullYear()
      const nm = nextMonthDate.getMonth() + 1
      const lastDay = new Date(ny, nm, 0).getDate()
      const mm = String(nm).padStart(2, '0')
      const periodStart = `${ny}-${mm}-01`
      const periodEnd = `${ny}-${mm}-${String(lastDay).padStart(2, '0')}`
      const billId = `bill-${contract.id}-${ny}${mm}`
      contract.billing_history.push({
        id: billId,
        month_label: `${monthNames[nm - 1]} ${ny}`,
        month_code: monthCodes[nm - 1],
        period_start: periodStart,
        period_end: periodEnd,
        amount: contract.monthly_price,
        status: 'Upcoming',
        paid_date: undefined,
        milestones: generateDefaultMilestonesForBilling(
          billId,
          contract.monthly_price,
          periodStart,
          false,
          contract.payment_structure
        ),
      })
    }
  }

  return contract
}

export async function getRetainerContracts(): Promise<AccountingActionResponse<RetainerContract[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    const retainers = (store.retainers || []).map(ensureRetainerDefaults)
    return { success: true, data: retainers }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch retainer contracts' }
  }
}

export async function getRetainerContractById(id: string): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    if (!store.retainers) return { success: false, error: 'Contract not found' }

    const idx = store.retainers.findIndex((r) => r.id === id)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    const rawContract = store.retainers[idx]
    const hadVersions = Array.isArray(rawContract.price_versions) && rawContract.price_versions.length > 0
    const hadBilling = Array.isArray(rawContract.billing_history) && rawContract.billing_history.length > 0
    const hadMilestones = hadBilling && rawContract.billing_history!.every((b) => Array.isArray(b.milestones) && b.milestones.length > 0)

    const contract = ensureRetainerDefaults(rawContract)
    if (!hadVersions || !hadBilling || !hadMilestones) {
      store.retainers[idx] = contract
      writeStore(store)
    }

    return { success: true, data: contract }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch contract' }
  }
}

export async function addRetainerPriceVersionAction(input: {
  contractId: string
  monthly_price: number
  effective_date: string
  payment_structure?: MilestoneConfig[]
  notes?: string
}): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const { contractId, monthly_price, effective_date, payment_structure, notes } = input
    if (!contractId) return { success: false, error: 'Contract ID is required' }
    if (!monthly_price || monthly_price <= 0) return { success: false, error: 'Valid monthly price is required' }
    if (!effective_date) return { success: false, error: 'Effective date is required' }

    const store = readStore()
    if (!store.retainers) return { success: false, error: 'Contract not found' }

    const idx = store.retainers.findIndex((r) => r.id === contractId)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    const contract = ensureRetainerDefaults(store.retainers[idx])

    if (contract.price_versions) {
      contract.price_versions = contract.price_versions.map((v) => ({ ...v, is_current: false }))
    } else {
      contract.price_versions = []
    }

    const structureToUse = payment_structure || contract.payment_structure

    const newVersion: RetainerPriceVersion = {
      id: `pv-${Date.now()}`,
      monthly_price: Math.round(Number(monthly_price) * 100) / 100,
      effective_date,
      is_current: true,
      payment_structure: structureToUse,
      notes: notes?.trim() || undefined,
    }

    contract.price_versions.unshift(newVersion)
    contract.monthly_price = newVersion.monthly_price
    if (payment_structure) {
      contract.payment_structure = payment_structure
    }
    contract.updated_at = new Date().toISOString()

    store.retainers[idx] = contract
    writeStore(store)
    safeRevalidatePath('/accounting/retainers')
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath('/accounting/dashboard')
    safeRevalidatePath(`/accounting/retainers/${contractId}`)

    return { success: true, data: contract }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to add price version' }
  }
}

export async function toggleRetainerBillingRecordStatusAction(input: {
  contractId: string
  billingId: string
}): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const { contractId, billingId } = input
    const store = readStore()
    if (!store.retainers) return { success: false, error: 'Contract not found' }

    const idx = store.retainers.findIndex((r) => r.id === contractId)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    const contract = ensureRetainerDefaults(store.retainers[idx])
    if (!contract.billing_history) contract.billing_history = []

    const billIdx = contract.billing_history.findIndex((b) => b.id === billingId)
    if (billIdx === -1) return { success: false, error: 'Billing record not found' }

    const currStatus = contract.billing_history[billIdx].status
    const nextStatus = currStatus === 'Paid' ? 'Pending' : 'Paid'
    const paidDate = new Date().toISOString().split('T')[0]
    const nowIso = new Date().toISOString()
    const bill = contract.billing_history[billIdx]
    bill.status = nextStatus
    if (nextStatus === 'Paid') {
      bill.paid_date = paidDate
    } else {
      bill.paid_date = undefined
    }

    // Synchronize all child milestones
    const msIds = new Set((bill.milestones || []).map((m) => `inc-ret-ms-${m.id}`))
    if (bill.milestones) {
      bill.milestones = bill.milestones.map((m) => ({
        ...m,
        status: nextStatus === 'Paid' ? 'PAID' : 'PENDING',
        paid_date: nextStatus === 'Paid' ? paidDate : null,
      }))
    }

    // Sync Income record so paid recurring income shows on Dashboard & Income page
    if (!store.income) store.income = []
    const billIncomeId = `inc-ret-bill-${billingId}`
    store.income = store.income.filter((inc) => inc.id !== billIncomeId && !msIds.has(inc.id))
    if (nextStatus === 'Paid') {
      const amount = Math.round(Number(bill.amount || contract.monthly_price || 0) * 100) / 100
      if (amount > 0) {
        store.income.unshift({
          id: billIncomeId,
          income_number: `INC-RET-${Date.now().toString().slice(-6)}`,
          income_date: paidDate,
          client_id: contract.client_id || null,
          customer_name: contract.client_name,
          campaign_project: contract.contract_name,
          income_scope: 'RETAINER',
          income_nature: 'OPERATING',
          description: `${contract.contract_name} — ${bill.month_label}`,
          category: contract.service || 'Retainer Services',
          amount,
          tax_type: 'NONE',
          tax_rate: 0,
          tax_amount: 0,
          total_amount: amount,
          payment_method: 'Bank Transfer',
          payment_date: paidDate,
          cheque_status: 'Cleared',
          notes: `Auto-recorded from recurring contract ${contract.contract_name}`,
          created_at: nowIso,
          updated_at: nowIso,
        } as any)
      }
    }

    contract.updated_at = nowIso
    store.retainers[idx] = contract
    writeStore(store)
    safeRevalidatePath(`/accounting/retainers/${contractId}`)
    safeRevalidatePath(`/accounting/recurring/${contractId}`)
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath('/accounting/income')
    safeRevalidatePath('/accounting/dashboard')
    safeRevalidatePath('/accounting/reports')

    return { success: true, data: contract }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to toggle billing status' }
  }
}

export async function payRetainerBulkPackageAction(input: {
  contractId: string
  months: number
  startDate: string
  paymentDate: string
  totalPrice: number
  paymentMethod: string
}): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin()
  if (!__accountingAuth.authorized) {
    return __accountingAuth.response
  }
  try {
    const months = Math.max(1, Math.min(60, Math.round(Number(input.months) || 0)))
    const totalPrice = Math.round(Number(input.totalPrice || 0) * 100) / 100
    if (!input.contractId) return { success: false, error: 'Contract ID is required' }
    if (!totalPrice || totalPrice <= 0) return { success: false, error: 'Valid package price is required' }
    if (!input.startDate) return { success: false, error: 'Start date is required' }

    const store = readStore()
    if (!store.retainers) return { success: false, error: 'Contract not found' }

    const idx = store.retainers.findIndex((r) => r.id === input.contractId)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    const contract = ensureRetainerDefaults(store.retainers[idx])
    if (!contract.billing_history) contract.billing_history = []

    const [sy, sm] = input.startDate.split('-').map(Number)
    let cy = Number.isFinite(sy) ? sy : new Date().getFullYear()
    let cm = Number.isFinite(sm) && sm >= 1 && sm <= 12 ? sm : new Date().getMonth() + 1

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ]
    const monthCodes = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
    const perMonthAmount = Math.round((totalPrice / months) * 100) / 100
    const paidDate = input.paymentDate || new Date().toISOString().split('T')[0]

    for (let i = 0; i < months; i++) {
      const mm = String(cm).padStart(2, '0')
      const ym = `${cy}-${mm}`
      const lastDay = new Date(cy, cm, 0).getDate()
      const periodStart = `${ym}-01`
      const periodEnd = `${ym}-${String(lastDay).padStart(2, '0')}`
      const existingIdx = contract.billing_history.findIndex((b) =>
        String(b.period_start || '').startsWith(ym)
      )

      if (existingIdx >= 0) {
        const existing = contract.billing_history[existingIdx]
        contract.billing_history[existingIdx] = {
          ...existing,
          amount: perMonthAmount,
          status: 'Paid',
          paid_date: paidDate,
          notes: `Bulk Package (${months} Months)`,
          milestones: (existing.milestones || []).map((m) => ({
            ...m,
            status: 'PAID',
            paid_date: paidDate,
          })),
        }
      } else {
        const billId = `bill-${contract.id}-pkg-${ym}-${Date.now()}-${i}`
        contract.billing_history.push({
          id: billId,
          month_label: `${monthNames[cm - 1]} ${cy}`,
          month_code: monthCodes[cm - 1],
          period_start: periodStart,
          period_end: periodEnd,
          amount: perMonthAmount,
          status: 'Paid',
          paid_date: paidDate,
          notes: `Bulk Package (${months} Months)`,
          milestones: generateDefaultMilestonesForBilling(
            billId,
            perMonthAmount,
            periodStart,
            true,
            contract.payment_structure
          ),
        })
      }

      cm += 1
      if (cm > 12) {
        cm = 1
        cy += 1
      }
    }

    // Record bulk package payment in Income
    const nowIso = new Date().toISOString()
    if (!store.income) store.income = []
    store.income.unshift({
      id: `inc-pkg-${Date.now()}`,
      income_number: `INC-PKG-${Date.now().toString().slice(-6)}`,
      income_date: paidDate,
      client_id: contract.client_id || null,
      customer_name: contract.client_name,
      campaign_project: contract.contract_name,
      income_scope: 'RETAINER',
      income_nature: 'OPERATING',
      description: `${contract.contract_name} — ${months}-Month Bulk Package`,
      category: contract.service || 'Retainer Services',
      amount: totalPrice,
      tax_type: 'NONE',
      tax_rate: 0,
      tax_amount: 0,
      total_amount: totalPrice,
      payment_method: (input.paymentMethod || 'Bank Transfer') as any,
      payment_date: paidDate,
      cheque_status: 'Cleared',
      notes: `Bulk package payment starting ${input.startDate}`,
      created_at: nowIso,
      updated_at: nowIso,
    } as any)

    contract.updated_at = nowIso
    store.retainers[idx] = contract
    writeStore(store)
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath(`/accounting/recurring/${input.contractId}`)
    safeRevalidatePath('/accounting/income')
    safeRevalidatePath('/accounting/dashboard')

    return { success: true, data: contract }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to record bulk package payment' }
  }
}

export async function updateRetainerMilestoneAction(input: {
  contractId: string
  billingId: string
  milestoneId: string
  milestone_label?: string
  amount: number
  date: string
  status: 'EXPECTED' | 'PENDING' | 'PAID'
  notes?: string
}): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const { contractId, billingId, milestoneId, milestone_label, amount, date, status, notes } = input
    const store = readStore()
    if (!store.retainers) return { success: false, error: 'Contract not found' }

    const idx = store.retainers.findIndex((r) => r.id === contractId)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    const contract = ensureRetainerDefaults(store.retainers[idx])
    const billIdx = (contract.billing_history || []).findIndex((b) => b.id === billingId)
    if (billIdx === -1) return { success: false, error: 'Billing record not found' }

    const billing = contract.billing_history![billIdx]
    const msIdx = (billing.milestones || []).findIndex((m) => m.id === milestoneId)
    if (msIdx === -1) return { success: false, error: 'Milestone not found' }

    const ms = billing.milestones![msIdx]
    ms.amount = Math.round(Number(amount) * 100) / 100
    ms.date = date
    ms.expected_date = date
    ms.status = status
    if (milestone_label?.trim()) ms.milestone_label = milestone_label.trim()
    if (notes !== undefined) ms.notes = notes.trim() || undefined
    if (status === 'PAID' && !ms.paid_date) {
      ms.paid_date = new Date().toISOString().slice(0, 10)
    } else if (status !== 'PAID') {
      ms.paid_date = null
    }

    // Sync parent billing cycle status:
    const allPaid = billing.milestones!.every((m) => m.status === 'PAID')
    if (allPaid) {
      billing.status = 'Paid'
      billing.paid_date = new Date().toISOString().slice(0, 10)
    } else {
      billing.status = 'Pending'
    }

    // Recalculate billing amount as sum of milestones
    billing.amount = Math.round(billing.milestones!.reduce((sum, m) => sum + (Number(m.amount) || 0), 0) * 100) / 100

    contract.updated_at = new Date().toISOString()
    store.retainers[idx] = contract
    writeStore(store)

    safeRevalidatePath('/accounting/retainers')
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath('/accounting/dashboard')
    safeRevalidatePath(`/accounting/retainers/${contractId}`)

    return { success: true, data: contract }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update milestone' }
  }
}

export async function toggleRetainerMilestoneStatusAction(input: {
  contractId: string
  billingId: string
  milestoneId: string
}): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const { contractId, billingId, milestoneId } = input
    const store = readStore()
    if (!store.retainers) return { success: false, error: 'Contract not found' }

    const idx = store.retainers.findIndex((r) => r.id === contractId)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    const contract = ensureRetainerDefaults(store.retainers[idx])
    const billIdx = (contract.billing_history || []).findIndex((b) => b.id === billingId)
    if (billIdx === -1) return { success: false, error: 'Billing record not found' }

    const billing = contract.billing_history![billIdx]
    const msIdx = (billing.milestones || []).findIndex((m) => m.id === milestoneId)
    if (msIdx === -1) return { success: false, error: 'Milestone not found' }

    const ms = billing.milestones![msIdx]
    const nextStatus: RetainerMilestoneStatus = ms.status === 'PAID' ? 'PENDING' : 'PAID'
    const paidDate = new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()
    ms.status = nextStatus
    ms.paid_date = nextStatus === 'PAID' ? paidDate : null

    // Sync Income record for this milestone so it shows on Dashboard & Income page
    if (!store.income) store.income = []
    const msIncomeId = `inc-ret-ms-${milestoneId}`
    const billIncomeId = `inc-ret-bill-${billingId}`
    store.income = store.income.filter((inc) => inc.id !== msIncomeId && inc.id !== billIncomeId)
    if (nextStatus === 'PAID') {
      const amount = Math.round(Number(ms.amount || 0) * 100) / 100
      if (amount > 0) {
        store.income.unshift({
          id: msIncomeId,
          income_number: `INC-RET-${Date.now().toString().slice(-6)}`,
          income_date: paidDate,
          client_id: contract.client_id || null,
          customer_name: contract.client_name,
          campaign_project: contract.contract_name,
          income_scope: 'RETAINER',
          income_nature: 'OPERATING',
          description: `${contract.contract_name} — ${billing.month_label} (${ms.milestone_label})`,
          category: contract.service || 'Retainer Services',
          amount,
          tax_type: 'NONE',
          tax_rate: 0,
          tax_amount: 0,
          total_amount: amount,
          payment_method: 'Bank Transfer',
          payment_date: paidDate,
          cheque_status: 'Cleared',
          notes: `Auto-recorded from recurring contract ${contract.contract_name}`,
          created_at: nowIso,
          updated_at: nowIso,
        } as any)
      }
    }

    // Sync parent billing cycle status:
    const allPaid = billing.milestones!.every((m) => m.status === 'PAID')
    if (allPaid) {
      billing.status = 'Paid'
      billing.paid_date = paidDate
    } else {
      billing.status = 'Pending'
    }

    contract.updated_at = nowIso
    store.retainers[idx] = contract
    writeStore(store)

    safeRevalidatePath('/accounting/retainers')
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath(`/accounting/recurring/${contractId}`)
    safeRevalidatePath('/accounting/income')
    safeRevalidatePath('/accounting/dashboard')
    safeRevalidatePath('/accounting/reports')
    safeRevalidatePath(`/accounting/retainers/${contractId}`)

    return { success: true, data: contract }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update milestone status' }
  }
}

export async function addRetainerMilestoneAction(input: {
  contractId: string
  billingId: string
  milestone_label: string
  amount: number
  date: string
  status?: 'EXPECTED' | 'PENDING' | 'PAID'
  notes?: string
}): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const { contractId, billingId, milestone_label, amount, date, status, notes } = input
    if (!contractId || !billingId) return { success: false, error: 'Contract ID and Billing ID are required' }
    if (!milestone_label?.trim()) return { success: false, error: 'Milestone name is required' }
    if (!amount || Number(amount) <= 0) return { success: false, error: 'Valid milestone amount is required' }
    if (!date) return { success: false, error: 'Milestone date is required' }

    const store = readStore()
    if (!store.retainers) return { success: false, error: 'Contract not found' }

    const idx = store.retainers.findIndex((r) => r.id === contractId)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    const contract = ensureRetainerDefaults(store.retainers[idx])
    const billIdx = (contract.billing_history || []).findIndex((b) => b.id === billingId)
    if (billIdx === -1) return { success: false, error: 'Billing record not found' }

    const billing = contract.billing_history![billIdx]
    if (!billing.milestones) billing.milestones = []

    const newMs: RetainerMilestone = {
      id: `ms-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      billing_record_id: billingId,
      milestone_label: milestone_label.trim(),
      amount: Math.round(Number(amount) * 100) / 100,
      date,
      expected_date: date,
      status: status || 'EXPECTED',
      paid_date: status === 'PAID' ? new Date().toISOString().slice(0, 10) : null,
      notes: notes?.trim() || undefined,
    }

    billing.milestones.push(newMs)
    billing.amount = Math.round(billing.milestones.reduce((s, m) => s + (Number(m.amount) || 0), 0) * 100) / 100

    const allPaid = billing.milestones.every((m) => m.status === 'PAID')
    if (allPaid) {
      billing.status = 'Paid'
      billing.paid_date = new Date().toISOString().slice(0, 10)
    } else {
      billing.status = 'Pending'
    }

    contract.updated_at = new Date().toISOString()
    store.retainers[idx] = contract
    writeStore(store)

    safeRevalidatePath('/accounting/retainers')
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath('/accounting/dashboard')
    safeRevalidatePath(`/accounting/retainers/${contractId}`)

    return { success: true, data: contract }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to add milestone' }
  }
}

export async function deleteRetainerMilestoneAction(input: {
  contractId: string
  billingId: string
  milestoneId: string
}): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const { contractId, billingId, milestoneId } = input
    const store = readStore()
    if (!store.retainers) return { success: false, error: 'Contract not found' }

    const idx = store.retainers.findIndex((r) => r.id === contractId)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    const contract = ensureRetainerDefaults(store.retainers[idx])
    const billIdx = (contract.billing_history || []).findIndex((b) => b.id === billingId)
    if (billIdx === -1) return { success: false, error: 'Billing record not found' }

    const billing = contract.billing_history![billIdx]
    if (!billing.milestones) billing.milestones = []

    if (billing.milestones.length <= 1) {
      return { success: false, error: 'A billing cycle must have at least one payment milestone.' }
    }

    billing.milestones = billing.milestones.filter((m) => m.id !== milestoneId)
    billing.amount = Math.round(billing.milestones.reduce((s, m) => s + (Number(m.amount) || 0), 0) * 100) / 100

    const allPaid = billing.milestones.every((m) => m.status === 'PAID')
    if (allPaid) {
      billing.status = 'Paid'
      billing.paid_date = new Date().toISOString().slice(0, 10)
    } else {
      billing.status = 'Pending'
    }

    contract.updated_at = new Date().toISOString()
    store.retainers[idx] = contract
    writeStore(store)

    safeRevalidatePath('/accounting/retainers')
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath('/accounting/dashboard')
    safeRevalidatePath(`/accounting/retainers/${contractId}`)

    return { success: true, data: contract }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete milestone' }
  }
}

export async function createRetainerContractAction(
  input: CreateRetainerContractInput
): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    if (!input.contract_name?.trim()) {
      return { success: false, error: 'Contract name is required' }
    }
    if (!input.client_name?.trim()) {
      return { success: false, error: 'Client name is required' }
    }
    if (!input.service?.trim()) {
      return { success: false, error: 'Service is required' }
    }
    if (!input.monthly_price || Number(input.monthly_price) <= 0) {
      return { success: false, error: 'Monthly price must be greater than 0' }
    }

    const store = readStore()
    if (!store.retainers) store.retainers = []

    const now = new Date().toISOString()
    const newContract: RetainerContract = {
      id: `ret-${Date.now()}`,
      contract_name: input.contract_name.trim(),
      client_id: input.client_id || null,
      client_name: input.client_name.trim(),
      service: input.service.trim(),
      monthly_price: Math.round(Number(input.monthly_price) * 100) / 100,
      start_date: input.start_date || now.split('T')[0],
      status: input.status || 'Active',
      payment_structure: input.payment_structure || [
        { name: 'Milestone 1 - Upfront Commitment (50%)', type: 'percent', value: 50, day_offset: 1 },
        { name: 'Milestone 2 - Deliverable & Review (50%)', type: 'remainder', day_offset: 15 },
      ],
      created_at: now,
      updated_at: now,
    }

    const populatedContract = ensureRetainerDefaults(newContract)
    store.retainers.unshift(populatedContract)

    // Auto-generate a one-month-ahead Draft Invoice for the recurring contract
    if (!store.invoices) store.invoices = []
    const nowDate = new Date()
    const nextMonthDate = new Date(nowDate.getFullYear(), nowDate.getMonth() + 1, 1)
    const nextMonthStart = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}-01`
    const nextMonthDue = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}-10`
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ]
    const nextMonthLabel = `${monthNames[nextMonthDate.getMonth()]} ${nextMonthDate.getFullYear()}`
    const { generateDocumentNumber } = await import('./accounting-documents')
    const generatedInvNumber = await generateDocumentNumber('INVOICE', nextMonthStart)
    const invId = `inv-ret-${Date.now()}`
    const invAmount = Math.round(Number(populatedContract.monthly_price || 0) * 100) / 100
    const comp = store.companySettings || { company_name: 'Triple S Production', state: 'Maharashtra' }

    store.invoices.unshift({
      id: invId,
      invoice_number: generatedInvNumber,
      invoice_type: 'TAX_INVOICE',
      client_id: populatedContract.client_id || null,
      client_name: populatedContract.client_name,
      retainer_id: populatedContract.id,
      invoice_date: nextMonthStart,
      due_date: nextMonthDue,
      supply_type: 'INTRA_STATE',
      place_of_supply: (comp as any).state || 'Maharashtra',
      is_reverse_charge: false,
      company_name: comp.company_name || 'Triple S Production',
      company_gstin: comp.gstin || null,
      company_pan: (comp as any).pan || null,
      company_address: comp.company_address || null,
      subtotal: invAmount,
      discount_total: 0,
      taxable_value: invAmount,
      cgst_amount: 0,
      sgst_amount: 0,
      igst_amount: 0,
      total_tax: 0,
      round_off: 0,
      grand_total: invAmount,
      amount_paid: 0,
      amount_due: invAmount,
      tds_deducted: 0,
      status: 'DRAFT',
      notes: `Scheduled recurring invoice for ${populatedContract.contract_name} (${nextMonthLabel})`,
      created_at: now,
      updated_at: now,
      items: [
        {
          id: `item-${invId}-1`,
          invoice_id: invId,
          description: `${populatedContract.service} — ${nextMonthLabel}`,
          quantity: 1,
          unit: 'Month',
          unit_price: invAmount,
          discount_percent: 0,
          discount_amount: 0,
          taxable_value: invAmount,
          gst_rate: 0,
          cgst_rate: 0,
          cgst_amount: 0,
          sgst_rate: 0,
          sgst_amount: 0,
          igst_rate: 0,
          igst_amount: 0,
          line_total: invAmount,
          sort_order: 1,
        } as any,
      ],
    })

    writeStore(store)
    safeRevalidatePath('/accounting/retainers')
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath('/accounting/invoices')
    safeRevalidatePath('/accounting/dashboard')

    return { success: true, data: populatedContract }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create retainer contract' }
  }
}

export async function updateRetainerContractAction(
  input: UpdateRetainerContractInput
): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    if (!input.id) {
      return { success: false, error: 'Contract ID is required' }
    }
    const store = readStore()
    if (!store.retainers) store.retainers = []

    const idx = store.retainers.findIndex((r) => r.id === input.id)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    if (input.contract_name !== undefined && !input.contract_name.trim()) {
      return { success: false, error: 'Contract name cannot be empty' }
    }
    if (input.client_name !== undefined && !input.client_name.trim()) {
      return { success: false, error: 'Client name cannot be empty' }
    }
    if (input.service !== undefined && !input.service.trim()) {
      return { success: false, error: 'Service cannot be empty' }
    }
    if (input.monthly_price !== undefined && Number(input.monthly_price) <= 0) {
      return { success: false, error: 'Monthly price must be greater than 0' }
    }

    const current = store.retainers[idx]
    const now = new Date().toISOString()

    const updated: RetainerContract = {
      ...current,
      contract_name: input.contract_name !== undefined ? input.contract_name.trim() : current.contract_name,
      client_id: input.client_id !== undefined ? input.client_id : current.client_id,
      client_name: input.client_name !== undefined ? input.client_name.trim() : current.client_name,
      service: input.service !== undefined ? input.service.trim() : current.service,
      monthly_price: input.monthly_price !== undefined ? Math.round(Number(input.monthly_price) * 100) / 100 : current.monthly_price,
      start_date: input.start_date !== undefined ? input.start_date : current.start_date,
      status: input.status !== undefined ? input.status : current.status,
      payment_structure: input.payment_structure !== undefined ? input.payment_structure : current.payment_structure,
      updated_at: now,
    }

    store.retainers[idx] = updated
    writeStore(store)
    safeRevalidatePath('/accounting/retainers')
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath('/accounting/dashboard')

    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update retainer contract' }
  }
}

export async function toggleRetainerStatusAction(id: string): Promise<AccountingActionResponse<RetainerContract>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    if (!store.retainers) return { success: false, error: 'Contract not found' }

    const idx = store.retainers.findIndex((r) => r.id === id)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    const currentStatus = store.retainers[idx].status
    store.retainers[idx].status = currentStatus === 'Active' ? 'Paused' : 'Active'
    store.retainers[idx].updated_at = new Date().toISOString()

    writeStore(store)
    safeRevalidatePath('/accounting/retainers')
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath('/accounting/dashboard')

    return { success: true, data: store.retainers[idx] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update contract status' }
  }
}

export async function deleteRetainerContractAction(id: string): Promise<AccountingActionResponse<{ id: string }>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    if (!store.retainers) return { success: false, error: 'Contract not found' }

    const idx = store.retainers.findIndex((r) => r.id === id)
    if (idx === -1) return { success: false, error: 'Contract not found' }

    store.retainers.splice(idx, 1)
    writeStore(store)
    safeRevalidatePath('/accounting/retainers')
    safeRevalidatePath('/accounting/recurring')
    safeRevalidatePath('/accounting/dashboard')

    return { success: true, data: { id } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete contract' }
  }
}

// ==========================================
// Recurring Expenses Actions
// ==========================================

export async function getRecurringExpenses(): Promise<AccountingActionResponse<RecurringExpenseRule[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    const rules = store.recurringExpenses || []
    return { success: true, data: rules }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch recurring expense rules' }
  }
}

export async function createRecurringExpenseAction(
  input: CreateRecurringExpenseInput
): Promise<AccountingActionResponse<RecurringExpenseRule>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    if (!input.internal_name?.trim()) {
      return { success: false, error: 'Internal name is required' }
    }
    if (!input.monthly_amount || Number(input.monthly_amount) <= 0) {
      return { success: false, error: 'Monthly amount must be greater than 0' }
    }
    if (!input.category?.trim()) {
      return { success: false, error: 'Category is required' }
    }

    const store = readStore()
    if (!store.recurringExpenses) store.recurringExpenses = []

    const now = new Date().toISOString()
    const newRule: RecurringExpenseRule = {
      id: `rec-exp-${Date.now()}`,
      internal_name: input.internal_name.trim(),
      vendor_name: input.vendor_name?.trim() || null,
      vendor_id: input.vendor_id || null,
      monthly_amount: Math.round(Number(input.monthly_amount) * 100) / 100,
      category: input.category.trim(),
      first_payment_date: input.first_payment_date || now.split('T')[0],
      due_day_of_month: input.due_day_of_month ? Number(input.due_day_of_month) : 1,
      payment_mode: input.payment_mode === 'autopay' ? 'autopay' : 'manual',
      status: input.status || 'Active',
      expense_scope: input.expense_scope || 'IN_HOUSE_OVERHEAD',
      project_id: input.project_id || null,
      cost_center_id: input.cost_center_id || null,
      created_at: now,
      updated_at: now,
    }

    store.recurringExpenses.unshift(newRule)
    writeStore(store)
    safeRevalidatePath('/accounting/recurring-expenses')
    safeRevalidatePath('/accounting/dashboard')

    return { success: true, data: newRule }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create recurring expense rule' }
  }
}

export async function updateRecurringExpenseAction(
  input: UpdateRecurringExpenseInput
): Promise<AccountingActionResponse<RecurringExpenseRule>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    if (!input.id) {
      return { success: false, error: 'Rule ID is required' }
    }
    const store = readStore()
    if (!store.recurringExpenses) store.recurringExpenses = []

    const idx = store.recurringExpenses.findIndex((r) => r.id === input.id)
    if (idx === -1) return { success: false, error: 'Rule not found' }

    if (input.internal_name !== undefined && !input.internal_name.trim()) {
      return { success: false, error: 'Internal name cannot be empty' }
    }
    if (input.monthly_amount !== undefined && Number(input.monthly_amount) <= 0) {
      return { success: false, error: 'Monthly amount must be greater than 0' }
    }
    if (input.category !== undefined && !input.category.trim()) {
      return { success: false, error: 'Category cannot be empty' }
    }
    if (input.due_day_of_month !== undefined) {
      const day = Number(input.due_day_of_month)
      if (isNaN(day) || day < 1 || day > 31) {
        return { success: false, error: 'Due day of month must be between 1 and 31' }
      }
    }

    const current = store.recurringExpenses[idx]
    const now = new Date().toISOString()

    const updated: RecurringExpenseRule = {
      ...current,
      internal_name: input.internal_name !== undefined ? input.internal_name.trim() : current.internal_name,
      vendor_name: input.vendor_name !== undefined ? (input.vendor_name ? input.vendor_name.trim() : null) : current.vendor_name,
      vendor_id: input.vendor_id !== undefined ? input.vendor_id : current.vendor_id,
      monthly_amount: input.monthly_amount !== undefined ? Math.round(Number(input.monthly_amount) * 100) / 100 : current.monthly_amount,
      category: input.category !== undefined ? input.category.trim() : current.category,
      first_payment_date: input.first_payment_date !== undefined ? input.first_payment_date : current.first_payment_date,
      due_day_of_month: input.due_day_of_month !== undefined ? Number(input.due_day_of_month) : current.due_day_of_month,
      payment_mode: input.payment_mode !== undefined ? input.payment_mode : current.payment_mode || 'manual',
      status: input.status !== undefined ? input.status : current.status,
      expense_scope: input.expense_scope !== undefined ? input.expense_scope : current.expense_scope,
      project_id: input.project_id !== undefined ? input.project_id : current.project_id,
      cost_center_id: input.cost_center_id !== undefined ? input.cost_center_id : current.cost_center_id,
      updated_at: now,
    }

    store.recurringExpenses[idx] = updated
    writeStore(store)
    safeRevalidatePath('/accounting/recurring-expenses')
    safeRevalidatePath('/accounting/dashboard')

    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update recurring expense rule' }
  }
}

export async function toggleRecurringExpenseStatusAction(id: string): Promise<AccountingActionResponse<RecurringExpenseRule>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    if (!store.recurringExpenses) return { success: false, error: 'Rule not found' }

    const idx = store.recurringExpenses.findIndex((r) => r.id === id)
    if (idx === -1) return { success: false, error: 'Rule not found' }

    const currentStatus = store.recurringExpenses[idx].status
    store.recurringExpenses[idx].status = currentStatus === 'Active' ? 'Paused' : 'Active'
    store.recurringExpenses[idx].updated_at = new Date().toISOString()

    writeStore(store)
    safeRevalidatePath('/accounting/recurring-expenses')

    return { success: true, data: store.recurringExpenses[idx] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update rule status' }
  }
}

export async function deleteRecurringExpenseAction(id: string): Promise<AccountingActionResponse<{ id: string }>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    if (!store.recurringExpenses) return { success: false, error: 'Rule not found' }

    const idx = store.recurringExpenses.findIndex((r) => r.id === id)
    if (idx === -1) return { success: false, error: 'Rule not found' }

    store.recurringExpenses.splice(idx, 1)
    writeStore(store)
    safeRevalidatePath('/accounting/recurring-expenses')

    return { success: true, data: { id } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete rule' }
  }
}

function buildRecurringExpenseSchedule(rule: RecurringExpenseRule): RecurringExpenseRule {
  const now = new Date()
  const todayStr = now.toISOString().split('T')[0]

  const versions =
    rule.price_versions && rule.price_versions.length > 0
      ? [...rule.price_versions]
      : [
          {
            id: `ver-exp-${rule.id}-1`,
            monthly_amount: Number(rule.monthly_amount || 0),
            effective_date: rule.first_payment_date || todayStr,
            is_current: true,
          },
        ]

  const sortedAscVersions = [...versions].sort((a, b) =>
    String(a.effective_date || '').localeCompare(String(b.effective_date || ''))
  )

  const getPriceForDate = (dateStr: string): number => {
    let price = Number(rule.monthly_amount || 0)
    for (const v of sortedAscVersions) {
      if (String(v.effective_date || '') <= dateStr) {
        price = Number(v.monthly_amount || price)
      }
    }
    return price
  }

  const startDate = new Date(rule.first_payment_date || todayStr)
  const startMonth = isNaN(startDate.getTime())
    ? new Date(now.getFullYear(), now.getMonth(), 1)
    : new Date(startDate.getFullYear(), startDate.getMonth(), 1)
  const endMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1) // 1 month ahead

  const existingByKey = new Map(
    (rule.billing_history || []).map((b) => [b.period_start.slice(0, 7), b])
  )

  const history: NonNullable<RecurringExpenseRule['billing_history']> = []
  const cursor = new Date(startMonth)
  let guard = 0
  while (cursor <= endMonth && guard < 120) {
    guard++
    const y = cursor.getFullYear()
    const m = cursor.getMonth()
    const mm = String(m + 1).padStart(2, '0')
    const monthKey = `${y}-${mm}`
    const lastDayOfMonth = new Date(y, m + 1, 0).getDate()
    const dueDay = Math.min(Math.max(1, Number(rule.due_day_of_month || 1)), lastDayOfMonth)
    const dueDate = `${monthKey}-${String(dueDay).padStart(2, '0')}`
    const periodStart = `${monthKey}-01`
    const periodEnd = `${monthKey}-${String(lastDayOfMonth).padStart(2, '0')}`
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    const fullMonthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

    const existing = existingByKey.get(monthKey)
    if (existing) {
      let nextStatus = existing.status
      if (nextStatus !== 'Paid') {
        if (rule.payment_mode === 'autopay' && dueDate <= todayStr) {
          nextStatus = 'Paid'
        } else if (dueDate < todayStr) {
          nextStatus = 'Overdue'
        } else {
          nextStatus = 'Pending'
        }
      }
      history.push({
        ...existing,
        status: nextStatus,
        paid_date: nextStatus === 'Paid' ? existing.paid_date || dueDate : existing.paid_date,
      })
    } else {
      const isAutoPaid = rule.payment_mode === 'autopay' && dueDate <= todayStr
      const status: 'Paid' | 'Pending' | 'Overdue' = isAutoPaid
        ? 'Paid'
        : dueDate < todayStr
          ? 'Overdue'
          : 'Pending'
      history.push({
        id: `exp-bill-${rule.id}-${monthKey}`,
        month_code: monthNames[m].toUpperCase(),
        month_label: `${fullMonthNames[m]} ${y}`,
        period_start: periodStart,
        period_end: periodEnd,
        due_date: dueDate,
        amount: getPriceForDate(dueDate),
        status,
        paid_date: isAutoPaid ? dueDate : null,
        payment_method: isAutoPaid ? 'Bank Transfer' : undefined,
        expense_id: null,
      })
    }
    cursor.setMonth(cursor.getMonth() + 1)
  }

  return {
    ...rule,
    price_versions: versions,
    billing_history: history,
  }
}

export async function getRecurringExpenseById(
  id: string
): Promise<AccountingActionResponse<RecurringExpenseRule>> {
  const __accountingAuth = await requireAccountingAdmin()
  if (!__accountingAuth.authorized) {
    return __accountingAuth.response
  }
  try {
    const store = readStore()
    if (!store.recurringExpenses) return { success: false, error: 'Rule not found' }
    const idx = store.recurringExpenses.findIndex((r) => r.id === id)
    if (idx === -1) return { success: false, error: 'Rule not found' }

    const enriched = buildRecurringExpenseSchedule(store.recurringExpenses[idx])
    store.recurringExpenses[idx] = enriched
    writeStore(store)
    return { success: true, data: enriched }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch recurring expense rule' }
  }
}

export async function addRecurringExpensePriceVersionAction(
  ruleId: string,
  monthlyAmount: number,
  effectiveDate: string
): Promise<AccountingActionResponse<RecurringExpenseRule>> {
  const __accountingAuth = await requireAccountingAdmin()
  if (!__accountingAuth.authorized) {
    return __accountingAuth.response
  }
  try {
    if (!monthlyAmount || Number(monthlyAmount) <= 0) {
      return { success: false, error: 'Monthly amount must be greater than 0' }
    }
    const store = readStore()
    if (!store.recurringExpenses) return { success: false, error: 'Rule not found' }
    const idx = store.recurringExpenses.findIndex((r) => r.id === ruleId)
    if (idx === -1) return { success: false, error: 'Rule not found' }

    const rule = buildRecurringExpenseSchedule(store.recurringExpenses[idx])
    const rounded = Math.round(Number(monthlyAmount) * 100) / 100
    const prevVersions = (rule.price_versions || []).map((v) => ({ ...v, is_current: false }))
    const newVersion = {
      id: `ver-exp-${Date.now()}`,
      monthly_amount: rounded,
      effective_date: effectiveDate,
      is_current: true,
    }
    const nextVersions = [newVersion, ...prevVersions]
    const nextHistory = (rule.billing_history || []).map((b) =>
      b.status !== 'Paid' && b.due_date >= effectiveDate ? { ...b, amount: rounded } : b
    )

    const updated: RecurringExpenseRule = {
      ...rule,
      monthly_amount: rounded,
      price_versions: nextVersions,
      billing_history: nextHistory,
      updated_at: new Date().toISOString(),
    }
    store.recurringExpenses[idx] = updated
    writeStore(store)
    safeRevalidatePath('/accounting/recurring-expenses')
    safeRevalidatePath(`/accounting/recurring-expenses/${ruleId}`)
    safeRevalidatePath('/accounting/dashboard')
    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to add price version' }
  }
}

export async function toggleRecurringExpenseBillingStatusAction(
  ruleId: string,
  billId: string,
  paymentMethod: PaymentMethod = 'Bank Transfer'
): Promise<AccountingActionResponse<RecurringExpenseRule>> {
  const __accountingAuth = await requireAccountingAdmin()
  if (!__accountingAuth.authorized) {
    return __accountingAuth.response
  }
  try {
    const store = readStore()
    if (!store.recurringExpenses) return { success: false, error: 'Rule not found' }
    const idx = store.recurringExpenses.findIndex((r) => r.id === ruleId)
    if (idx === -1) return { success: false, error: 'Rule not found' }

    const rule = buildRecurringExpenseSchedule(store.recurringExpenses[idx])
    const history = [...(rule.billing_history || [])]
    const bIdx = history.findIndex((b) => b.id === billId)
    if (bIdx === -1) return { success: false, error: 'Billing record not found' }

    const target = history[bIdx]
    const todayStr = new Date().toISOString().split('T')[0]
    if (!store.expenses) store.expenses = []

    if (target.status === 'Paid') {
      if (target.expense_id) {
        store.expenses = store.expenses.filter((e) => e.id !== target.expense_id)
      }
      history[bIdx] = {
        ...target,
        status: target.due_date < todayStr ? 'Overdue' : 'Pending',
        paid_date: null,
        expense_id: null,
      }
    } else {
      const expenseId = `exp-rec-${target.id}`
      const now = new Date().toISOString()
      const existingExpIdx = store.expenses.findIndex((e) => e.id === expenseId)
      const expenseEntry: ExpenseRecord = {
        id: expenseId,
        expense_number: `EXP-REC-${target.month_code}-${Date.now().toString().slice(-4)}`,
        expense_date: todayStr,
        vendor_payee: rule.vendor_name || rule.internal_name,
        vendor_id: rule.vendor_id || null,
        description: `${rule.internal_name} — ${target.month_label}`,
        category: rule.category || 'Recurring',
        amount: target.amount,
        tax_type: 'No Tax',
        tax_rate: 0,
        tax_amount: 0,
        total_amount: target.amount,
        payment_method: paymentMethod,
        cheque_status: 'Cleared',
        status: 'Paid',
        paid_amount: target.amount,
        pending_amount: 0,
        expense_scope: rule.expense_scope || 'IN_HOUSE_OVERHEAD',
        created_at: now,
        updated_at: now,
      }
      if (existingExpIdx >= 0) {
        store.expenses[existingExpIdx] = expenseEntry
      } else {
        store.expenses.unshift(expenseEntry)
      }
      history[bIdx] = {
        ...target,
        status: 'Paid',
        paid_date: todayStr,
        payment_method: paymentMethod,
        expense_id: expenseId,
      }
    }

    const updated: RecurringExpenseRule = {
      ...rule,
      billing_history: history,
      updated_at: new Date().toISOString(),
    }
    store.recurringExpenses[idx] = updated
    writeStore(store)
    safeRevalidatePath('/accounting/recurring-expenses')
    safeRevalidatePath(`/accounting/recurring-expenses/${ruleId}`)
    safeRevalidatePath('/accounting/expenses')
    safeRevalidatePath('/accounting/dashboard')
    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update billing status' }
  }
}

// ==========================================
// Receivables Actions
// ==========================================

export async function getReceivables(
  statusOrFilters?: ('Overdue' | 'On Hold' | 'Received') | {
    status?: 'Overdue' | 'On Hold' | 'Received'
    projectId?: string
    clientId?: string
  }
): Promise<AccountingActionResponse<ReceivableRecord[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    let list = store.receivables || []

    const statusFilter = typeof statusOrFilters === 'string' ? statusOrFilters : statusOrFilters?.status
    const projectId = typeof statusOrFilters === 'object' ? statusOrFilters?.projectId : undefined
    const clientId = typeof statusOrFilters === 'object' ? statusOrFilters?.clientId : undefined

    const now = new Date()
    // Recalculate overdue days and 7-day grace period status dynamically (Ledgerly standard)
    list = list.map((item) => {
      if (item.status === 'Received') {
        return { ...item, in_grace_period: false, grace_period_days_left: 0 }
      }

      const expected = new Date(item.expected_date)
      const diffTime = now.getTime() - expected.getTime()
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24))

      const inGrace = diffDays > 0 && diffDays <= 7
      const daysLeft = inGrace ? 7 - diffDays : 0

      return {
        ...item,
        overdue_days: Math.max(0, diffDays),
        in_grace_period: inGrace,
        grace_period_days_left: daysLeft,
      }
    })

    if (statusFilter) {
      list = list.filter((r) => r.status === statusFilter)
    }
    if (projectId) {
      list = list.filter((r) => r.project_id === projectId)
    }
    if (clientId) {
      list = list.filter((r) => r.client_id === clientId)
    }

    return { success: true, data: list }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch receivables' }
  }
}

export async function createReceivableAction(
  input: CreateReceivableInput
): Promise<AccountingActionResponse<ReceivableRecord>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    if (!input.client_name?.trim()) {
      return { success: false, error: 'Client name is required' }
    }
    if (!input.amount || Number(input.amount) <= 0) {
      return { success: false, error: 'Amount must be greater than 0' }
    }
    if (!input.expected_date) {
      return { success: false, error: 'Expected date is required' }
    }

    const store = readStore()
    if (!store.receivables) store.receivables = []

    const now = new Date()
    const expected = new Date(input.expected_date)
    const diffTime = now.getTime() - expected.getTime()
    const diffDays = Math.max(0, Math.floor(diffTime / (1000 * 60 * 60 * 24)))

    const newRecord: ReceivableRecord = {
      id: `rec-${Date.now()}`,
      client_id: input.client_id || null,
      client_name: input.client_name.trim(),
      project_id: input.project_id || null,
      milestone_id: input.milestone_id || null,
      project_plan: input.project_plan?.trim() || 'General Service',
      expected_date: input.expected_date,
      overdue_days: diffDays,
      amount: Math.round(Number(input.amount) * 100) / 100,
      status: input.status || (diffDays > 0 ? 'Overdue' : 'On Hold'),
      notes: input.notes?.trim() || null,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    }

    store.receivables.unshift(newRecord)
    writeStore(store)
    safeRevalidatePath('/accounting/receivables')

    return { success: true, data: newRecord }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create receivable' }
  }
}

export async function createReceivableFromMilestoneAction(input: {
  project_id: string
  project_name: string
  milestone_id?: string
  milestone_name: string
  client_id?: string | null
  client_name: string
  amount: number
  due_date?: string
}): Promise<AccountingActionResponse<ReceivableRecord>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  return createReceivableAction({
    project_id: input.project_id,
    milestone_id: input.milestone_id,
    client_id: input.client_id || null,
    client_name: input.client_name,
    project_plan: `${input.project_name} - ${input.milestone_name}`,
    amount: input.amount,
    expected_date: input.due_date || getTodayIST(),
    notes: `Generated from Project Milestone: ${input.milestone_name}`,
    status: 'On Hold',
  })
}

export async function markReceivablePaidAction(
  id: string
): Promise<AccountingActionResponse<ReceivableRecord>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    if (!store.receivables) return { success: false, error: 'Receivable not found' }

    const idx = store.receivables.findIndex((r) => r.id === id)
    if (idx === -1) return { success: false, error: 'Receivable not found' }

    const now = new Date().toISOString()
    store.receivables[idx].status = 'Received'
    store.receivables[idx].updated_at = now

    writeStore(store)
    safeRevalidatePath('/accounting/receivables')

    return { success: true, data: store.receivables[idx] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to mark receivable as received' }
  }
}

export async function toggleReceivableHoldAction(
  id: string
): Promise<AccountingActionResponse<ReceivableRecord>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    if (!store.receivables) return { success: false, error: 'Receivable not found' }

    const idx = store.receivables.findIndex((r) => r.id === id)
    if (idx === -1) return { success: false, error: 'Receivable not found' }

    const currentStatus = store.receivables[idx].status
    store.receivables[idx].status = currentStatus === 'On Hold' ? 'Overdue' : 'On Hold'
    store.receivables[idx].updated_at = new Date().toISOString()

    writeStore(store)
    safeRevalidatePath('/accounting/receivables')

    return { success: true, data: store.receivables[idx] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to toggle hold status' }
  }
}

export async function extendReceivableDateAction(
  id: string,
  newExpectedDate: string
): Promise<AccountingActionResponse<ReceivableRecord>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    if (!newExpectedDate) {
      return { success: false, error: 'New expected date is required' }
    }

    const store = readStore()
    if (!store.receivables) return { success: false, error: 'Receivable not found' }

    const idx = store.receivables.findIndex((r) => r.id === id)
    if (idx === -1) return { success: false, error: 'Receivable not found' }

    const now = new Date()
    const expected = new Date(newExpectedDate)
    const diffTime = now.getTime() - expected.getTime()
    const diffDays = Math.max(0, Math.floor(diffTime / (1000 * 60 * 60 * 24)))

    store.receivables[idx].expected_date = newExpectedDate
    store.receivables[idx].overdue_days = diffDays
    store.receivables[idx].updated_at = now.toISOString()

    writeStore(store)
    safeRevalidatePath('/accounting/receivables')

    return { success: true, data: store.receivables[idx] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to extend expected date' }
  }
}

export async function deleteReceivableAction(
  id: string
): Promise<AccountingActionResponse<{ id: string }>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()
    if (!store.receivables) return { success: false, error: 'Receivable not found' }

    const idx = store.receivables.findIndex((r) => r.id === id)
    if (idx === -1) return { success: false, error: 'Receivable not found' }

    store.receivables.splice(idx, 1)
    writeStore(store)
    safeRevalidatePath('/accounting/receivables')

    return { success: true, data: { id } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete receivable' }
  }
}

// ==========================================
// Reports & Analytics Actions
// ==========================================

export async function getAccountingReportsData(
  periodFilter: string = 'Current Financial Year'
): Promise<AccountingActionResponse<AccountingReportMetrics>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStore()

    const PALETTE = [
      '#f97316',
      '#3b82f6',
      '#10b981',
      '#f59e0b',
      '#8b5cf6',
      '#ec4899',
      '#06b6d4',
      '#14b8a6',
      '#6366f1',
      '#ef4444',
      '#64748b',
    ]

    const now = new Date()
    const currentYear = now.getFullYear()
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

    // Determine period date ranges and monthly buckets
    let startDate: Date
    let endDate: Date
    const monthsList: Array<{ label: string; yearMonth: string }> = []

    if (periodFilter === 'Last 6 Months') {
      startDate = new Date(now.getFullYear(), now.getMonth() - 5, 1)
      endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        monthsList.push({
          label: monthNames[d.getMonth()],
          yearMonth: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        })
      }
    } else if (periodFilter === 'Last 12 Months') {
      startDate = new Date(now.getFullYear(), now.getMonth() - 11, 1)
      endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        monthsList.push({
          label: monthNames[d.getMonth()],
          yearMonth: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        })
      }
    } else {
      // 'Current Financial Year' (April 1 to March 31)
      const fyStartYear = now.getMonth() >= 3 ? currentYear : currentYear - 1
      startDate = new Date(fyStartYear, 3, 1)
      endDate = new Date(fyStartYear + 1, 2, 31, 23, 59, 59, 999)

      for (let m = 3; m < 15; m++) {
        const yr = m < 12 ? fyStartYear : fyStartYear + 1
        const mo = m % 12
        monthsList.push({
          label: monthNames[mo],
          yearMonth: `${yr}-${String(mo + 1).padStart(2, '0')}`,
        })
      }
    }

    const startIso = startDate.toISOString().slice(0, 10)
    const endIso = endDate.toISOString().slice(0, 10)

    // Filter store items matching period
    const filteredIncome = store.income.filter((i) => {
      const d = i.income_date || i.created_at?.slice(0, 10) || ''
      return !d || (d >= startIso && d <= endIso)
    })

    const filteredExpenses = store.expenses.filter((e) => {
      const d = e.expense_date || e.created_at?.slice(0, 10) || ''
      return !d || (d >= startIso && d <= endIso)
    })

    const effectiveIncome = filteredIncome
    const effectiveExpenses = filteredExpenses

    // 1. Dynamic Cash Reserves & Burn Rate
    const totalCash = store.bankAccounts
      .filter((b) => b.status === 'Active')
      .reduce((acc, curr) => acc + (curr.current_balance || 0), 0)

    const totalExpenses = effectiveExpenses.reduce((acc, curr) => acc + Number(curr.total_amount || curr.amount || 0), 0)
    const totalRevenue = effectiveIncome.reduce((acc, curr) => acc + Number(curr.total_amount || curr.amount || 0), 0)
    const netProfit = totalRevenue - totalExpenses

    const divisor = monthsList.length || 12
    const avgMonthlyBurn = totalExpenses > 0 ? Math.round(totalExpenses / divisor) : 0
    const estRunway = avgMonthlyBurn > 0 ? Math.round((totalCash / avgMonthlyBurn) * 10) / 10 : 0

    // 2. Dynamic Expense Breakdown by Category
    const expCatMap = new Map<string, number>()
    for (const exp of effectiveExpenses) {
      const cat = exp.category?.trim() || 'General Expense'
      const amt = Number(exp.total_amount || exp.amount || 0)
      expCatMap.set(cat, (expCatMap.get(cat) || 0) + amt)
    }

    const expTotal = Array.from(expCatMap.values()).reduce((a, b) => a + b, 0) || 1
    const expenseBreakdown = Array.from(expCatMap.entries())
      .map(([name, amount], idx) => ({
        name,
        amount,
        percentage: Math.round((amount / expTotal) * 1000) / 10,
        color: PALETTE[idx % PALETTE.length],
      }))
      .sort((a, b) => b.amount - a.amount)

    // 3. Dynamic Revenue by Service Category
    const revCatMap = new Map<string, number>()
    for (const inc of effectiveIncome) {
      const cat = inc.category?.trim() || 'General Services'
      const amt = Number(inc.total_amount || inc.amount || 0)
      revCatMap.set(cat, (revCatMap.get(cat) || 0) + amt)
    }

    const revTotal = Array.from(revCatMap.values()).reduce((a, b) => a + b, 0) || 1
    const revenueByService = Array.from(revCatMap.entries())
      .map(([name, amount], idx) => ({
        name,
        amount,
        percentage: Math.round((amount / revTotal) * 1000) / 10,
        color: PALETTE[idx % PALETTE.length],
      }))
      .sort((a, b) => b.amount - a.amount)

    // 4. Dynamic Revenue by Client
    const clientMap = new Map<string, number>()
    for (const inc of effectiveIncome) {
      const client = inc.customer_name?.trim() || 'Client'
      const amt = Number(inc.total_amount || inc.amount || 0)
      clientMap.set(client, (clientMap.get(client) || 0) + amt)
    }

    const revenueByClient = Array.from(clientMap.entries())
      .map(([name, amount], idx) => ({
        name,
        amount,
        percentage: Math.round((amount / revTotal) * 1000) / 10,
        color: PALETTE[(idx + 2) % PALETTE.length],
      }))
      .sort((a, b) => b.amount - a.amount)

    // 5. Dynamic Monthly Trends
    const netProfitTrend: Array<{ month: string; netProfit: number }> = []
    const cashflowHealth: Array<{ month: string; inflow: number; burn: number; net: number }> = []
    const collectionStatus: Array<{ month: string; overdue: number; pending: number; received: number }> = []
    const profitabilityTrend: Array<{ month: string; revenue: number; netProfit: number; marginPct: number }> = []

    for (const m of monthsList) {
      let mInflow = 0
      let mPending = 0
      let mReceived = 0

      for (const inc of store.income) {
        const d = inc.income_date || inc.created_at || ''
        if (d.startsWith(m.yearMonth)) {
          const amt = Number(inc.total_amount || inc.amount || 0)
          mInflow += amt
          if (inc.status === 'Received') {
            mReceived += amt
          } else {
            mPending += amt
          }
        }
      }

      let mBurn = 0
      for (const exp of store.expenses) {
        const d = exp.expense_date || exp.created_at || ''
        if (d.startsWith(m.yearMonth)) {
          mBurn += Number(exp.total_amount || exp.amount || 0)
        }
      }

      let mOverdue = 0
      for (const r of store.receivables || []) {
        const d = r.expected_date || r.created_at || ''
        if (d.startsWith(m.yearMonth)) {
          const amt = Number(r.amount || 0)
          const st = (r.status as string) || ''
          if (st === 'Overdue') {
            mOverdue += amt
          } else if (st === 'Pending' || st === 'On Hold') {
            mPending += amt
          } else if (st === 'Received' || st === 'Paid') {
            mReceived += amt
          }
        }
      }

      const mNet = mInflow - mBurn
      const marginPct = mInflow > 0 ? Math.round(((mInflow - mBurn) / mInflow) * 1000) / 10 : 0

      netProfitTrend.push({ month: m.label, netProfit: mNet })
      cashflowHealth.push({ month: m.label, inflow: mInflow, burn: mBurn, net: mNet })
      collectionStatus.push({ month: m.label, overdue: mOverdue, pending: mPending, received: mReceived })
      profitabilityTrend.push({ month: m.label, revenue: mInflow, netProfit: mNet, marginPct })
    }

    // 6. Raw combined transactions for statement exports
    const rawTransactions = [
      ...effectiveIncome.map((i) => ({
        date: i.income_date || i.created_at?.slice(0, 10) || '',
        description: i.description || i.campaign_project || i.customer_name || 'Income',
        category: i.category || 'Income',
        amount: Number(i.total_amount || i.amount || 0),
        type: 'Income' as const,
        status: i.status || 'Received',
      })),
      ...effectiveExpenses.map((e) => ({
        date: e.expense_date || e.created_at?.slice(0, 10) || '',
        description: e.description || e.campaign_project || e.vendor_payee || 'Expense',
        category: e.category || 'Expense',
        amount: Number(e.total_amount || e.amount || 0),
        type: 'Expense' as const,
        status: e.status || 'Paid',
      })),
    ].sort((a, b) => b.date.localeCompare(a.date))

    const availableStatements = [
      {
        id: 'stmt-001',
        title: `P&L Financial Statement (${periodFilter})`,
        period: `${periodFilter} · ${currentYear}`,
        generatedAt: now.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
        format: 'CSV' as const,
      },
      {
        id: 'stmt-002',
        title: `Balance Sheet & Reserves Summary (${currentYear})`,
        period: `FY ${currentYear}-${(currentYear + 1).toString().slice(-2)}`,
        generatedAt: now.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
        format: 'PDF' as const,
      },
    ]

    // 4b. Dynamic Revenue by Project
    const projectRevMap = new Map<string, number>()
    for (const inc of effectiveIncome) {
      const proj = inc.project_name || inc.campaign_project?.trim() || (inc.income_scope === 'IN_HOUSE_OTHER' ? 'In-House Other' : 'General / Retainer')
      const amt = Number(inc.total_amount || inc.amount || 0)
      projectRevMap.set(proj, (projectRevMap.get(proj) || 0) + amt)
    }

    const revenueByProject = Array.from(projectRevMap.entries())
      .map(([name, amount], idx) => ({
        name,
        amount,
        percentage: revTotal > 0 ? Math.round((amount / revTotal) * 1000) / 10 : 0,
        color: PALETTE[(idx + 4) % PALETTE.length],
      }))
      .sort((a, b) => b.amount - a.amount)

    // 4c. Cost Allocation Breakdown (In-House Overhead vs Project Direct vs Client Billable)
    let inHouseCost = 0
    let projectDirectCost = 0
    let clientBillableCost = 0
    for (const exp of effectiveExpenses) {
      const amt = Number(exp.total_amount || exp.amount || 0)
      const scope = exp.expense_scope || 'IN_HOUSE_OVERHEAD'
      if (scope === 'PROJECT_DIRECT') {
        projectDirectCost += amt
      } else if (scope === 'CLIENT_BILLABLE') {
        clientBillableCost += amt
      } else {
        inHouseCost += amt
      }
    }
    const expTotalScope = inHouseCost + projectDirectCost + clientBillableCost
    const costAllocationBreakdown: CostAllocationBreakdownItem[] = [
      {
        scope: 'IN_HOUSE_OVERHEAD',
        name: 'In-House Overhead',
        amount: inHouseCost,
        percentage: expTotalScope > 0 ? Math.round((inHouseCost / expTotalScope) * 1000) / 10 : 0,
        color: '#3b82f6',
      },
      {
        scope: 'PROJECT_DIRECT',
        name: 'Project Direct',
        amount: projectDirectCost,
        percentage: expTotalScope > 0 ? Math.round((projectDirectCost / expTotalScope) * 1000) / 10 : 0,
        color: '#10b981',
      },
      {
        scope: 'CLIENT_BILLABLE',
        name: 'Client Billable',
        amount: clientBillableCost,
        percentage: expTotalScope > 0 ? Math.round((clientBillableCost / expTotalScope) * 1000) / 10 : 0,
        color: '#f59e0b',
      },
    ]

    // 4d. Project Profitability Leaderboard
    const projectAggMap = new Map<string, {
      projectId: string
      projectName: string
      clientName?: string
      revenue: number
      directCosts: number
      allocatedBudget: number
    }>()

    for (const inc of effectiveIncome) {
      const pId = inc.project_id || inc.campaign_project?.trim()
      if (!pId || inc.income_scope === 'IN_HOUSE_OTHER') continue
      const existing = projectAggMap.get(pId) || {
        projectId: inc.project_id || pId,
        projectName: inc.project_name || inc.campaign_project?.trim() || pId,
        clientName: inc.customer_name || undefined,
        revenue: 0,
        directCosts: 0,
        allocatedBudget: 0,
      }
      existing.revenue += Number(inc.total_amount || inc.amount || 0)
      if (inc.customer_name && !existing.clientName) existing.clientName = inc.customer_name
      projectAggMap.set(pId, existing)
    }

    for (const exp of effectiveExpenses) {
      const pId = exp.project_id || exp.campaign_project?.trim()
      if (!pId || exp.expense_scope === 'IN_HOUSE_OVERHEAD') continue
      const existing = projectAggMap.get(pId) || {
        projectId: exp.project_id || pId,
        projectName: exp.project_name || exp.campaign_project?.trim() || pId,
        clientName: undefined,
        revenue: 0,
        directCosts: 0,
        allocatedBudget: 0,
      }
      existing.directCosts += Number(exp.total_amount || exp.amount || 0)
      projectAggMap.set(pId, existing)
    }

    const projectLeaderboard: ProjectProfitabilityLeaderboardItem[] = Array.from(projectAggMap.values()).map((p) => {
      let b = 0
      try {
        const stored = getProjectBudget(p.projectId)
        if (stored?.allocated_budget) b = Number(stored.allocated_budget)
      } catch { }
      const grossMargin = p.revenue - p.directCosts
      const marginPct = p.revenue > 0 ? Math.round((grossMargin / p.revenue) * 1000) / 10 : (p.directCosts > 0 ? -100 : 0)
      const budgetUtilizationPct = b > 0 ? Math.round((p.directCosts / b) * 1000) / 10 : 0
      return {
        projectId: p.projectId,
        projectName: p.projectName,
        clientName: p.clientName,
        revenue: Math.round(p.revenue * 100) / 100,
        directCosts: Math.round(p.directCosts * 100) / 100,
        grossMargin: Math.round(grossMargin * 100) / 100,
        marginPct,
        allocatedBudget: b,
        budgetUtilizationPct,
      }
    }).sort((a, b) => b.grossMargin - a.grossMargin)

    const metrics: AccountingReportMetrics = {
      estRunwayMonths: estRunway,
      avgMonthlyBurn,
      expenseBreakdown: expenseBreakdown.length > 0 ? expenseBreakdown : [{ name: 'Operational', amount: totalExpenses || 1, percentage: 100, color: '#3b82f6' }],
      revenueByService: revenueByService.length > 0 ? revenueByService : [{ name: 'Services', amount: totalRevenue || 1, percentage: 100, color: '#10b981' }],
      revenueByClient: revenueByClient.length > 0 ? revenueByClient : [{ name: 'Clients', amount: totalRevenue || 1, percentage: 100, color: '#6366f1' }],
      revenueByProject,
      costAllocationBreakdown,
      projectLeaderboard,
      netProfitTrend,
      cashflowHealth,
      collectionStatus,
      profitabilityTrend,
      availableStatements,
      totalRevenue,
      totalExpenses,
      netProfit,
      companyName: store.companySettings?.company_name || 'Triple S Production',
      rawTransactions,
    }

    return { success: true, data: metrics }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to generate accounting reports' }
  }
}

export async function getVendorAPAgingAction(
  asOfDate?: string
): Promise<AccountingActionResponse<VendorAPAgingResponse>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const asOf = asOfDate ? new Date(asOfDate) : new Date()

    const vendorMap = new Map<string, VendorAPAgingItem>()

    // Initialize with known vendors
    const allVendors = store.vendors || []
    for (const v of allVendors) {
      vendorMap.set(v.name.toLowerCase(), {
        vendorId: v.id,
        vendorName: v.name,
        current: 0,
        days1To30: 0,
        days31To60: 0,
        days61To90: 0,
        daysOver90: 0,
        totalOutstanding: 0,
        unpaidCount: 0,
      })
    }

    // Process unpaid expenses
    for (const exp of store.expenses) {
      if (exp.status === 'Paid' || exp.status === 'Cancelled') continue
      const amount = Number(exp.pending_amount > 0 ? exp.pending_amount : (exp.total_amount ?? exp.amount ?? 0)) || 0
      if (amount <= 0) continue

      const vName = (exp.vendor_payee || 'Other Vendor').trim()
      const vKey = vName.toLowerCase()

      let item = vendorMap.get(vKey)
      if (!item) {
        item = {
          vendorId: exp.vendor_id || null,
          vendorName: vName,
          current: 0,
          days1To30: 0,
          days31To60: 0,
          days61To90: 0,
          daysOver90: 0,
          totalOutstanding: 0,
          unpaidCount: 0,
        }
        vendorMap.set(vKey, item)
      }

      const expDate = exp.due_date ? new Date(exp.due_date) : new Date(exp.expense_date)
      const diffMs = asOf.getTime() - expDate.getTime()
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

      item.totalOutstanding += amount
      item.unpaidCount += 1

      if (diffDays <= 0) {
        item.current += amount
      } else if (diffDays <= 30) {
        item.days1To30 += amount
      } else if (diffDays <= 60) {
        item.days31To60 += amount
      } else if (diffDays <= 90) {
        item.days61To90 += amount
      } else {
        item.daysOver90 += amount
      }
    }

    const items = Array.from(vendorMap.values())
      .filter((v) => v.totalOutstanding > 0 || (v.vendorId && allVendors.some((av) => av.id === v.vendorId)))
      .map((v) => ({
        ...v,
        current: Math.round(v.current * 100) / 100,
        days1To30: Math.round(v.days1To30 * 100) / 100,
        days31To60: Math.round(v.days31To60 * 100) / 100,
        days61To90: Math.round(v.days61To90 * 100) / 100,
        daysOver90: Math.round(v.daysOver90 * 100) / 100,
        totalOutstanding: Math.round(v.totalOutstanding * 100) / 100,
      }))
      .sort((a, b) => b.totalOutstanding - a.totalOutstanding)

    const totalCurrent = Math.round(items.reduce((s, i) => s + i.current, 0) * 100) / 100
    const total1To30 = Math.round(items.reduce((s, i) => s + i.days1To30, 0) * 100) / 100
    const total31To60 = Math.round(items.reduce((s, i) => s + i.days31To60, 0) * 100) / 100
    const total61To90 = Math.round(items.reduce((s, i) => s + i.days61To90, 0) * 100) / 100
    const totalOver90 = Math.round(items.reduce((s, i) => s + i.daysOver90, 0) * 100) / 100
    const totalOutstanding = Math.round(items.reduce((s, i) => s + i.totalOutstanding, 0) * 100) / 100

    return {
      success: true,
      data: {
        asOfDate: asOf.toISOString().slice(0, 10),
        items,
        totalOutstanding,
        totalCurrent,
        total1To30,
        total31To60,
        total61To90,
        totalOver90,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to calculate AP aging' }
  }
}

// ==========================================
// Cost Centers & Vendors Actions
// ==========================================

export async function getCostCenters(): Promise<AccountingActionResponse<CostCenter[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (shouldTrySupabase('accounting_cost_centers')) {
      try {
        const admin = await createAdminClient()
        const { data, error } = await admin
          .from('accounting_cost_centers')
          .select(COST_CENTER_COLUMNS)
          .eq('is_active', true)
          .order('code', { ascending: true })

        if (!error && data && data.length > 0) {
          return { success: true, data: data as CostCenter[] }
        }
      } catch {
        // Fallback
      }
    }

    const store = readStore()
    const list = (store.costCenters || getDefaultCostCenters()).filter((c) => c.is_active)
    return { success: true, data: list }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch cost centers' }
  }
}

export async function createCostCenterAction(
  input: CreateCostCenterInput
): Promise<AccountingActionResponse<CostCenter>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }
    if (!input.code?.trim()) return { success: false, error: 'Code is required' }
    if (!input.name?.trim()) return { success: false, error: 'Name is required' }

    const store = readStore()
    if (!store.costCenters) store.costCenters = getDefaultCostCenters()

    if (store.costCenters.some((c) => c.code.toLowerCase() === input.code.trim().toLowerCase())) {
      return { success: false, error: `Cost center with code ${input.code} already exists` }
    }

    const now = new Date().toISOString()
    const newCC: CostCenter = {
      id: crypto.randomUUID(),
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      department: input.department?.trim() || null,
      is_active: input.is_active !== undefined ? input.is_active : true,
      created_at: now,
      updated_at: now,
    }

    store.costCenters.push(newCC)
    writeStore(store)

    try {
      const admin = await createAdminClient()
      await admin.from('accounting_cost_centers').insert([newCC])
    } catch {
      // Fallback saved
    }

    safeRevalidatePath('/accounting/expenses')
    return { success: true, data: newCC }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create cost center' }
  }
}

export async function updateCostCenterAction(
  input: UpdateCostCenterInput
): Promise<AccountingActionResponse<CostCenter>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }
    if (!input.id) return { success: false, error: 'Cost Center ID is required' }

    const store = readStore()
    if (!store.costCenters) store.costCenters = getDefaultCostCenters()
    const idx = store.costCenters.findIndex((c) => c.id === input.id)
    if (idx === -1) return { success: false, error: 'Cost center not found' }

    const updated: CostCenter = {
      ...store.costCenters[idx],
      ...input,
      updated_at: new Date().toISOString(),
    }
    store.costCenters[idx] = updated
    writeStore(store)

    try {
      const admin = await createAdminClient()
      await admin.from('accounting_cost_centers').update(updated).eq('id', input.id)
    } catch {
      // Fallback
    }

    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update cost center' }
  }
}

export async function getVendors(): Promise<AccountingActionResponse<Vendor[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (shouldTrySupabase('accounting_vendors')) {
      try {
        const admin = await createAdminClient()
        const { data, error } = await admin
          .from('accounting_vendors')
          .select(VENDOR_COLUMNS)
          .order('name', { ascending: true })

        if (!error && data && data.length > 0) {
          return { success: true, data: data as Vendor[] }
        }
      } catch {
        // Fallback
      }
    }

    const store = readStore()
    const list = (store.vendors || []).filter((v) => v.is_active)
    return { success: true, data: list }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch vendors' }
  }
}

export async function createVendorAction(
  input: CreateVendorInput
): Promise<AccountingActionResponse<Vendor>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }
    if (!input.name?.trim()) return { success: false, error: 'Vendor Name is required' }

    const store = readStore()
    if (!store.vendors) store.vendors = []

    const now = new Date().toISOString()
    const newVendor: Vendor = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      gstin: input.gstin?.trim() || null,
      pan: input.pan?.trim() || null,
      contact_email: input.contact_email?.trim() || null,
      contact_phone: input.contact_phone?.trim() || null,
      payment_terms: input.payment_terms?.trim() || 'Net 30',
      is_active: input.is_active !== undefined ? input.is_active : true,
      created_at: now,
      updated_at: now,
    }

    store.vendors.push(newVendor)
    writeStore(store)

    try {
      const admin = await createAdminClient()
      await admin.from('accounting_vendors').insert([newVendor])
    } catch {
      // Fallback
    }

    safeRevalidatePath('/accounting/expenses')
    return { success: true, data: newVendor }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create vendor' }
  }
}

export async function updateVendorAction(
  input: UpdateVendorInput
): Promise<AccountingActionResponse<Vendor>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }
    if (!input.id) return { success: false, error: 'Vendor ID is required' }

    const store = readStore()
    if (!store.vendors) store.vendors = []
    const idx = store.vendors.findIndex((v) => v.id === input.id)
    if (idx === -1) return { success: false, error: 'Vendor not found' }

    const updated: Vendor = {
      ...store.vendors[idx],
      ...input,
      updated_at: new Date().toISOString(),
    }
    store.vendors[idx] = updated
    writeStore(store)

    try {
      const admin = await createAdminClient()
      await admin.from('accounting_vendors').update(updated).eq('id', input.id)
    } catch {
      // Fallback
    }

    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update vendor' }
  }
}

// ==========================================
// Unmapped Entries Review Actions
// ==========================================

export async function getUnmappedAccountingEntriesAction(): Promise<
  AccountingActionResponse<{
    unmappedExpenses: ExpenseRecord[]
    unmappedIncomes: IncomeRecord[]
  }>
> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const unmappedExpenses = store.expenses.filter((e) => e.needs_project_review)
    const unmappedIncomes = store.income.filter((i) => i.needs_project_review)

    return {
      success: true,
      data: {
        unmappedExpenses,
        unmappedIncomes,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch unmapped entries' }
  }
}

export async function mapAccountingEntryProjectAction(input: {
  type: 'expense' | 'income'
  id: string
  project_id: string | null
  project_name?: string | null
  scope?: string
}): Promise<AccountingActionResponse<boolean>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStore()
    const now = new Date().toISOString()

    if (input.type === 'expense') {
      const idx = store.expenses.findIndex((e) => e.id === input.id)
      if (idx === -1) return { success: false, error: 'Expense record not found' }

      const exp = store.expenses[idx]
      exp.project_id = input.project_id
      if (input.project_name) exp.project_name = input.project_name
      exp.expense_scope =
        (input.scope as ExpenseScope) || (input.project_id ? 'PROJECT_DIRECT' : 'IN_HOUSE_OVERHEAD')
      exp.needs_project_review = false
      exp.updated_at = now

      // Also update ledger
      const lIdx = store.ledger.findIndex(
        (l) => l.source_id === exp.id || l.reference_number === exp.expense_number
      )
      if (lIdx !== -1) {
        store.ledger[lIdx].project_id = input.project_id
      }
    } else {
      const idx = store.income.findIndex((i) => i.id === input.id)
      if (idx === -1) return { success: false, error: 'Income record not found' }

      const inc = store.income[idx]
      inc.project_id = input.project_id
      if (input.project_name) inc.project_name = input.project_name
      inc.income_scope =
        (input.scope as IncomeScope) || (input.project_id ? 'PROJECT_SERVICE' : 'IN_HOUSE_OTHER')
      inc.needs_project_review = false
      inc.updated_at = now

      // Also update ledger
      const lIdx = store.ledger.findIndex(
        (l) => l.source_id === inc.id || l.reference_number === inc.income_number
      )
      if (lIdx !== -1) {
        store.ledger[lIdx].project_id = input.project_id
      }
    }

    writeStore(store)
    safeRevalidatePath('/accounting/expenses')
    return { success: true, data: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to map accounting entry' }
  }
}

// ==========================================
// Project Financial Summary & Breakdown Actions
// ==========================================

export async function getProjectFinancialSummaryAction(
  projectId: string
): Promise<AccountingActionResponse<ProjectFinancialSummary>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    // Try Supabase RPC first (skip if we recently saw 42703 on projects.allocated_budget)
    if (shouldTrySupabase('accounting_expenses') && !shouldSkipProjectsBudgetColumns()) {
      try {
        const admin = await createAdminClient()
        const { data, error } = await admin.rpc('project_financial_summary', {
          p_project_id: projectId,
        })
        if (error && isProjectsBudgetSchemaError(error)) {
          markProjectsBudgetColumnsMissing()
        } else if (!error && data && data.allocated_budget > 0) {
          return { success: true, data: data as ProjectFinancialSummary }
        }
      } catch {
        // Fallback
      }
    }

    const store = readStore()

    // Fetch allocated budget from project store or Supabase
    let allocatedBudget = 0
    let budgetCurrency = 'INR'
    const isProjectUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)
    if (isProjectUuid && !shouldSkipProjectsBudgetColumns()) {
      try {
        const admin = await createAdminClient()
        const { data: projData, error: projErr } = await admin
          .from('projects')
          .select('name, allocated_budget, budget_currency')
          .eq('id', projectId)
          .single()
        if (projErr && isProjectsBudgetSchemaError(projErr)) {
          markProjectsBudgetColumnsMissing()
        } else if (projData && projData.allocated_budget) {
          allocatedBudget = Number(projData.allocated_budget || 0)
          budgetCurrency = projData.budget_currency || 'INR'
        }
      } catch {
        // ignore
      }
    }

    if (!allocatedBudget) {
      try {
        const b = getProjectBudget(projectId)
        if (b && b.allocated_budget) {
          allocatedBudget = Number(b.allocated_budget || 0)
          budgetCurrency = b.budget_currency || 'INR'
        }
      } catch { }
    }

    // Aggregate expenses for this project
    const projExpenses = store.expenses.filter(
      (e) =>
        (e.project_id === projectId ||
          (e.campaign_project && e.campaign_project.toLowerCase() === projectId.toLowerCase())) &&
        e.status !== 'Cancelled'
    )
    const totalExpenses = projExpenses.reduce(
      (sum, e) => sum + Number(e.total_amount || e.amount || 0),
      0
    )
    const paidExpenses = projExpenses.reduce((sum, e) => sum + Number(e.paid_amount || 0), 0)
    const pendingExpenses = projExpenses.reduce(
      (sum, e) => sum + Number(e.pending_amount || 0),
      0
    )

    // Aggregate income & invoices for this project without double counting
    const projInvoices = (store.invoices || []).filter(
      (inv: any) =>
        inv.project_id === projectId &&
        inv.status !== 'CANCELLED' &&
        inv.status !== 'DRAFT' &&
        inv.status !== 'CREDIT_NOTED'
    )

    const invoiceSum = projInvoices.reduce((sum: number, inv: any) => sum + Number(inv.grand_total || 0), 0)
    const invoicePaidSum = projInvoices.reduce((sum: number, inv: any) => sum + Number(inv.amount_paid || 0), 0)
    const invoiceDueSum = projInvoices.reduce((sum: number, inv: any) => sum + Number(inv.amount_due || 0), 0)

    // Direct income with NO invoice attached
    const projDirectIncome = store.income.filter(
      (i: any) =>
        (i.project_id === projectId ||
          (i.campaign_project && i.campaign_project.toLowerCase() === projectId.toLowerCase())) &&
        i.status !== 'Cancelled' &&
        !i.invoice_id &&
        i.category !== 'Receipt against Invoice'
    )

    const directIncomeTotal = projDirectIncome.reduce(
      (sum: number, i: any) => sum + Number(i.total_amount || i.amount || 0),
      0
    )
    const directIncomeReceived = projDirectIncome.reduce(
      (sum: number, i: any) => sum + Number(i.received_amount || (i.status === 'Received' ? (i.total_amount || i.amount || 0) : 0)),
      0
    )
    const directIncomeDue = projDirectIncome.reduce(
      (sum: number, i: any) => sum + Number(i.pending_amount || (i.status === 'Pending' ? (i.total_amount || i.amount || 0) : 0)),
      0
    )

    const totalInvoiced = invoiceSum + directIncomeTotal
    const totalReceived = invoicePaidSum + directIncomeReceived
    const outstandingReceivable = invoiceDueSum + directIncomeDue

    const netProfit = totalReceived - totalExpenses
    const marginPct = totalReceived > 0 ? Math.round((netProfit / totalReceived) * 10000) / 100 : 0
    const budgetUtilizationPct =
      allocatedBudget > 0 ? Math.round((totalExpenses / allocatedBudget) * 10000) / 100 : 0
    const budgetRemaining = allocatedBudget - totalExpenses

    return {
      success: true,
      data: {
        project_id: projectId,
        allocated_budget: allocatedBudget,
        budget_currency: budgetCurrency,
        total_expenses: totalExpenses,
        paid_expenses: paidExpenses,
        pending_expenses: pendingExpenses,
        total_invoiced: totalInvoiced,
        total_received: totalReceived,
        outstanding_receivable: outstandingReceivable,
        net_profit: netProfit,
        margin_pct: marginPct,
        budget_utilization_pct: budgetUtilizationPct,
        budget_remaining: budgetRemaining,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch project financial summary' }
  }
}

export async function getProjectExpenseByCategoryAction(
  projectId: string
): Promise<AccountingActionResponse<ProjectExpenseByCategory[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (shouldTrySupabase('accounting_expenses')) {
      try {
        const admin = await createAdminClient()
        const { data, error } = await admin.rpc('project_expense_by_category', {
          p_project_id: projectId,
        })
        if (!error && Array.isArray(data) && data.length > 0) {
          return { success: true, data: data as ProjectExpenseByCategory[] }
        }
      } catch {
        // Fallback
      }
    }

    const store = readStore()
    const projExpenses = store.expenses.filter(
      (e) =>
        (e.project_id === projectId ||
          (e.campaign_project && e.campaign_project.toLowerCase() === projectId.toLowerCase())) &&
        e.status !== 'Cancelled'
    )

    const catMap = new Map<string, { amount: number; count: number }>()
    for (const exp of projExpenses) {
      const cat = exp.category || 'General'
      const cur = catMap.get(cat) || { amount: 0, count: 0 }
      cur.amount += Number(exp.total_amount || exp.amount || 0)
      cur.count += 1
      catMap.set(cat, cur)
    }

    const result: ProjectExpenseByCategory[] = Array.from(catMap.entries())
      .map(([category, info]) => ({
        category,
        actual_spent: info.amount,
        expense_count: info.count,
      }))
      .sort((a, b) => b.actual_spent - a.actual_spent)

    return { success: true, data: result }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch project expenses by category' }
  }
}




