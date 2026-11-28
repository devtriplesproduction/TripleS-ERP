import { describe, it, expect, beforeEach, vi } from 'vitest'
import * as XLSX from 'xlsx'
import crypto from 'crypto'

// Mock getCurrentUser and Supabase for tests running outside Next.js request scope (Accounting is Admin-only)
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({
    id: 'admin-user-001',
    email: 'admin@triplesproduction.com',
    role: 'Admin',
    employee_id: 'EMP-001',
    employee_name: 'Admin User',
  }),
  requireRole: vi.fn().mockResolvedValue({
    id: 'admin-user-001',
    email: 'admin@triplesproduction.com',
    role: 'Admin',
  }),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    from: () => ({
      select: () => Promise.resolve({ data: null, error: { message: 'fallback' } }),
    }),
  }),
  createAdminClient: vi.fn().mockResolvedValue({
    from: () => ({
      select: () => ({
        order: () => Promise.resolve({ data: null, error: { message: 'fallback' } }),
        eq: () => ({
          single: () => Promise.resolve({ data: null, error: { message: 'fallback' } }),
        }),
        limit: () => ({
          single: () => Promise.resolve({ data: null, error: { message: 'fallback' } }),
        }),
      }),
    }),
  }),
}))

import {
  parseStatementBuffer,
  saveBankStatementAction,
  getBankStatementsAction,
  createReconciliationSessionAction,
  getReconciliationSessionAction,
  autoMatchTransactionsAction,
  manualMatchTransactionAction,
  unmatchTransactionAction,
  createBankAdjustmentEntryAction,
  calculateBRSSummaryAction,
  updateReconciliationStatusAction,
  investigateHistoricalDiscrepancyAction,
} from '@/lib/actions/accounting-reconciliation'
import {
  getBankAccounts,
  createIncomeAction,
  createExpenseAction,
  getLedgerAccounts,
} from '@/lib/actions/accounting'

describe('TripleS ERP — Bank Reconciliation (BRS) Functionality', () => {
  let testBankId: string = 'b1111111-1111-1111-1111-111111111111' // HDFC Corporate Current

  beforeEach(async () => {
    const banks = await getBankAccounts()
    if (banks.success && banks.data && banks.data.length > 0) {
      testBankId = banks.data[0].id
    }
  })

  // 1. Statement Parsing & Preset Detection
  describe('1. Bank Statement Ingestion & Parsing', () => {
    it('should parse an HDFC format statement buffer with date, ref, debit, credit, balance', async () => {
      // Build sample HDFC Excel workbook
      const data = [
        ['HDFC BANK ACCOUNT STATEMENT'],
        ['Account Number: 50200012345678'],
        ['Date', 'Narration', 'Chq/Ref Number', 'Value Date', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance'],
        ['2026-11-01', 'OPENING BALANCE', '', '2026-11-01', '', '', '500000.00'],
        ['2026-11-05', 'NEFT CR-CLIENT-TECH-CORP', 'NEFT-INC-8812', '2026-11-05', '', '50000.00', '550000.00'],
        ['2026-11-10', 'CHQ PAID TO GOOGLE ADS', 'CHQ-550123', '2026-11-10', '25000.00', '', '525000.00'],
        ['2026-11-15', 'SMS & CONSOLIDATED CHARGES', 'CHG-99120', '2026-11-15', '500.00', '', '524500.00'],
        ['2026-11-20', 'SAVINGS / SWEEP INTEREST', 'INT-44211', '2026-11-20', '', '1200.00', '525700.00'],
      ]

      const ws = XLSX.utils.aoa_to_sheet(data)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Statement')
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

      const parsed = await parseStatementBuffer(buffer, 'HDFC')

      expect(parsed.lines.length).toBe(4) // 4 transaction lines (ignoring header rows)
      expect(parsed.totalDeposits).toBe(51200) // 50000 + 1200
      expect(parsed.totalWithdrawals).toBe(25500) // 25000 + 500
      expect(parsed.startDate).toBe('2026-11-05')
      expect(parsed.endDate).toBe('2026-11-20')
      expect(parsed.closingBalance).toBe(525700)
    })

    it('should parse an Axis Bank format statement correctly', async () => {
      const data = [
        ['Tran Date', 'Particulars', 'Chq No', 'Debit', 'Credit', 'Balance'],
        ['02/11/2026', 'UPI/COLLECTION/CLIENT-ALPHA', 'UPI-9921', '0.00', '10000.00', '210000.00'],
        ['08/11/2026', 'VENDOR CMS PAYOUT', 'CMS-4412', '4000.00', '0.00', '206000.00'],
      ]

      const ws = XLSX.utils.aoa_to_sheet(data)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Axis')
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

      const parsed = await parseStatementBuffer(buffer, 'Axis')
      expect(parsed.lines.length).toBe(2)
      expect(parsed.totalDeposits).toBe(10000)
      expect(parsed.totalWithdrawals).toBe(4000)
    })
  })

  // 2. Save Statement & Duplicate Prevention
  describe('2. Statement Persistence & Duplicate Prevention', () => {
    it('should save a bank statement and prevent duplicate file import', async () => {
      const dummyLines = [
        {
          lineNumber: 1,
          transactionDate: '2026-11-02',
          description: 'Client Deposit A',
          referenceNumber: 'NEFT-TEST-001',
          withdrawalAmount: 0,
          depositAmount: 15000,
          runningBalance: 515000,
        },
        {
          lineNumber: 2,
          transactionDate: '2026-11-04',
          description: 'Server Hosting Payout',
          referenceNumber: 'UPI-TEST-002',
          withdrawalAmount: 3000,
          depositAmount: 0,
          runningBalance: 512000,
        },
      ]

      const testHash = crypto.createHash('sha256').update(`test-file-${Date.now()}`).digest('hex')

      const saveRes = await saveBankStatementAction({
        bank_account_id: testBankId,
        statement_name: `Automated Test Statement ${Date.now()}`,
        file_name: 'test_hdfc_nov.xlsx',
        file_hash: testHash,
        statement_start_date: '2026-11-02',
        statement_end_date: '2026-11-04',
        opening_balance: 500000,
        closing_balance: 512000,
        total_deposits: 15000,
        total_withdrawals: 3000,
        lines: dummyLines,
      })

      expect(saveRes.success).toBe(true)
      expect(saveRes.data?.id).toBeDefined()
      expect(saveRes.data?.line_count).toBe(2)

      // Attempt duplicate upload with same hash
      const dupRes = await saveBankStatementAction({
        bank_account_id: testBankId,
        statement_name: 'Duplicate Upload',
        file_name: 'test_hdfc_nov.xlsx',
        file_hash: testHash,
        statement_start_date: '2026-11-02',
        statement_end_date: '2026-11-04',
        opening_balance: 500000,
        closing_balance: 512000,
        total_deposits: 15000,
        total_withdrawals: 3000,
        lines: dummyLines,
      })

      expect(dupRes.success).toBe(false)
      expect(dupRes.error).toMatch(/already been imported/i)
    })
  })

  // 3. Automated & Manual Matching Engine
  describe('3. Automated & Manual Matching Engine', () => {
    it('should create reconciliation session and auto-match transactions on exact reference', async () => {
      // 1. Post a known ERP income record
      const uniqueRef = `REF-MATCH-${Date.now()}`
      const incRes = await createIncomeAction({
        customer_name: 'Reconciliation Corp',
        campaign_project: 'Reconciliation Audit Testing',
        income_date: '2026-11-15',
        category: 'SEO Services',
        amount: 25000,
        tax_type: 'No Tax',
        payment_method: 'Bank Transfer',
        payment_reference: uniqueRef,
        bank_account_id: testBankId,
        status: 'Received',
      })
      expect(incRes.success).toBe(true)

      // 2. Save a bank statement with the identical reference
      const stmtRes = await saveBankStatementAction({
        bank_account_id: testBankId,
        statement_name: `Session Match Statement ${Date.now()}`,
        file_name: 'recon_match.xlsx',
        file_hash: crypto.randomBytes(16).toString('hex'),
        statement_start_date: '2026-11-01',
        statement_end_date: '2026-11-30',
        opening_balance: 500000,
        closing_balance: 525000,
        total_deposits: 25000,
        total_withdrawals: 0,
        lines: [
          {
            lineNumber: 1,
            transactionDate: '2026-11-15',
            description: 'NEFT PAYMENT RECEIVED',
            referenceNumber: uniqueRef,
            withdrawalAmount: 0,
            depositAmount: 25000,
            runningBalance: 525000,
          },
        ],
      })
      expect(stmtRes.success).toBe(true)

      // 3. Create a reconciliation session
      const sessRes = await createReconciliationSessionAction({
        bank_account_id: testBankId,
        statement_id: stmtRes.data!.id,
        reconciliation_date: '2026-11-30',
        notes: 'Auto-matching unit test session',
      })
      expect(sessRes.success).toBe(true)
      const sessionId = sessRes.data!.id

      // 4. Run auto-match
      const matchRes = await autoMatchTransactionsAction(sessionId, 3)
      expect(matchRes.success).toBe(true)
      expect(matchRes.data?.exactMatches).toBeGreaterThanOrEqual(1)

      // 5. Inspect session details
      const detailRes = await getReconciliationSessionAction(sessionId)
      expect(detailRes.success).toBe(true)
      const matchedLine = detailRes.data?.statementLines.find(
        (l) => l.reference_number === uniqueRef
      )
      expect(matchedLine?.is_reconciled).toBe(true)
    })

    it('should allow manual matching and unmatching', async () => {
      // Create session
      const sessRes = await createReconciliationSessionAction({
        bank_account_id: testBankId,
        reconciliation_date: '2026-11-30',
      })
      expect(sessRes.success).toBe(true)
      const sessionId = sessRes.data!.id

      // Create a statement line directly by saving a statement
      const stmtRes = await saveBankStatementAction({
        bank_account_id: testBankId,
        statement_name: `Manual Match Test ${Date.now()}`,
        file_name: 'manual.xlsx',
        file_hash: crypto.randomBytes(16).toString('hex'),
        statement_start_date: '2026-11-01',
        statement_end_date: '2026-11-30',
        opening_balance: 100000,
        closing_balance: 105000,
        total_deposits: 5000,
        total_withdrawals: 0,
        lines: [
          {
            lineNumber: 1,
            transactionDate: '2026-11-10',
            description: 'Manual Match Candidate',
            withdrawalAmount: 0,
            depositAmount: 5000,
            runningBalance: 105000,
          },
        ],
      })
      const stmtLine = stmtRes.data!.lines![0]

      // Manually match
      const manualMatchRes = await manualMatchTransactionAction({
        reconciliation_id: sessionId,
        statement_line_id: stmtLine.id,
        matched_amount: 5000,
        notes: 'Manual auditor verification match',
      })
      expect(manualMatchRes.success).toBe(true)
      expect(manualMatchRes.data?.match_type).toBe('MANUAL_MATCH')

      // Now unmatch
      const unmatchRes = await unmatchTransactionAction(manualMatchRes.data!.id)
      expect(unmatchRes.success).toBe(true)

      const refreshed = await getReconciliationSessionAction(sessionId)
      const lineAfterUnmatch = refreshed.data?.statementLines.find((l) => l.id === stmtLine.id)
      expect(lineAfterUnmatch?.is_reconciled).toBe(false)
    })
  })

  // 4. Bank Adjustment Entries
  describe('4. Bank Adjustment Workflow', () => {
    it('should create and post an adjustment journal entry for bank charges', async () => {
      const ledgers = await getLedgerAccounts()
      const bankChargesAcc =
        ledgers.data?.find((l) => l.account_code === '5080') ||
        ledgers.data?.[0] || { id: 'la-5080', account_name: 'Bank Charges' }

      const stmtRes = await saveBankStatementAction({
        bank_account_id: testBankId,
        statement_name: `Adjustment Test ${Date.now()}`,
        file_name: 'adj.xlsx',
        file_hash: crypto.randomBytes(16).toString('hex'),
        statement_start_date: '2026-11-01',
        statement_end_date: '2026-11-30',
        opening_balance: 100000,
        closing_balance: 99750,
        total_deposits: 0,
        total_withdrawals: 250,
        lines: [
          {
            lineNumber: 1,
            transactionDate: '2026-11-20',
            description: 'MONTHLY SMS & MAINTENANCE CHARGES',
            withdrawalAmount: 250,
            depositAmount: 0,
            runningBalance: 99750,
          },
        ],
      })
      const stmtLine = stmtRes.data!.lines![0]

      const sessRes = await createReconciliationSessionAction({
        bank_account_id: testBankId,
        statement_id: stmtRes.data!.id,
        reconciliation_date: '2026-11-30',
      })
      const sessionId = sessRes.data!.id

      const adjRes = await createBankAdjustmentEntryAction({
        reconciliation_id: sessionId,
        statement_line_id: stmtLine.id,
        adjustment_type: 'Bank Charges',
        amount: 250,
        contra_account_id: bankChargesAcc.id,
        contra_account_name: bankChargesAcc.account_name,
        description: 'Auto-debited SMS charges',
        entry_date: '2026-11-20',
      })

      expect(adjRes.success).toBe(true)
      expect(adjRes.data?.match_type).toBe('ADJUSTMENT_ENTRY')

      // Check session details
      const detail = await getReconciliationSessionAction(sessionId)
      const reconciledLine = detail.data?.statementLines.find((l) => l.id === stmtLine.id)
      expect(reconciledLine?.is_reconciled).toBe(true)
      expect(reconciledLine?.adjustment_journal_entry_id).toBeDefined()
    })
  })

  // 5. BRS Mathematical Proof & Calculations
  describe('5. Bank Reconciliation Statement (BRS) Mathematical Proof', () => {
    it('should compute Adjusted Bank Balance and Adjusted Book Balance transparently', async () => {
      const sessRes = await createReconciliationSessionAction({
        bank_account_id: testBankId,
        reconciliation_date: '2026-11-30',
      })
      const sessionId = sessRes.data!.id

      const brsRes = await calculateBRSSummaryAction(sessionId)
      expect(brsRes.success).toBe(true)
      const s = brsRes.data!

      // Mathematical Identity:
      // Adjusted Bank = Statement Closing + Deposits in Transit - Outstanding Cheques
      const calculatedAdjustedBank = Math.round((s.statementClosingBalance + s.depositsInTransit - s.outstandingCheques) * 100) / 100
      expect(s.adjustedBankBalance).toBeCloseTo(calculatedAdjustedBank, 1)

      // Adjusted Book = GL Book Balance + Unrecorded Credits - Unrecorded Debits
      const calculatedAdjustedBook = Math.round((s.glBookBalance + s.unrecordedCredits - s.unrecordedDebits) * 100) / 100
      expect(s.adjustedBookBalance).toBeCloseTo(calculatedAdjustedBook, 1)

      // Difference = |Adjusted Bank - Adjusted Book|
      expect(s.reconciliationDifference).toBeCloseTo(
        Math.abs(s.adjustedBankBalance - s.adjustedBookBalance),
        1
      )
    })
  })

  // 6. Approval & Audit Controls
  describe('6. Approval & Audit Controls', () => {
    it('should approve and lock session, and require minimum 5-char reason to reopen', async () => {
      const sessRes = await createReconciliationSessionAction({
        bank_account_id: testBankId,
        reconciliation_date: '2026-11-30',
      })
      const sessionId = sessRes.data!.id

      // Transition to Completed
      const compRes = await updateReconciliationStatusAction(sessionId, 'Completed')
      expect(compRes.success).toBe(true)
      expect(compRes.data?.status).toBe('Completed')

      // Transition to Approved
      const appRes = await updateReconciliationStatusAction(sessionId, 'Approved')
      expect(appRes.success).toBe(true)
      expect(appRes.data?.status).toBe('Approved')

      // Try modifying matching on approved session (should be rejected)
      const blockedMatch = await manualMatchTransactionAction({
        reconciliation_id: sessionId,
        statement_line_id: 'dummy',
        matched_amount: 100,
      })
      expect(blockedMatch.success).toBe(false)
      expect(blockedMatch.error).toMatch(/Cannot modify matches on an approved or locked session/i)

      // Try reopening without reason (should fail)
      const failReopen = await updateReconciliationStatusAction(sessionId, 'In_Progress', 'abc')
      expect(failReopen.success).toBe(false)
      expect(failReopen.error).toMatch(/mandatory reason of at least 5 characters/i)

      // Reopen with valid reason
      const okReopen = await updateReconciliationStatusAction(
        sessionId,
        'In_Progress',
        'Auditor requested recalculation due to delayed clearing.'
      )
      expect(okReopen.success).toBe(true)
      expect(okReopen.data?.status).toBe('In_Progress')
    })
  })

  // 7. Historical Discrepancy Investigation
  describe('7. Historical Discrepancy Investigation', () => {
    it('should analyze historical ledger drift without mutating database records', async () => {
      const diagRes = await investigateHistoricalDiscrepancyAction(testBankId)
      expect(diagRes.success).toBe(true)
      expect(diagRes.data?.bankAccountId).toBe(testBankId)
      expect(diagRes.data?.recommendations.length).toBeGreaterThan(0)
      expect(diagRes.data?.totalVariance).toBeDefined()
    })
  })
})
