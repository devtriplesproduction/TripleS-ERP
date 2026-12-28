'use server'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import * as XLSX from 'xlsx'
import type {
  BankStatement,
  BankStatementLine,
  BankReconciliationSession,
  ReconciliationMatch,
  BankReconciliationAuditLog,
  BankAdjustmentType,
  CreateBankAdjustmentInput,
  BRSSummary,
  HistoricalDiscrepancyInvestigationReport,
  BankColumnMapping,
  ReconciliationStatus,
  AccountingActionResponse,
  BankAccount,
  LedgerTransaction,
  LedgerAccount,
} from '@/types/accounting'
import {
  createJournalEntryAction,
  postJournalEntryAction,
  getCompanySettings,
} from '@/lib/actions/accounting'
import { requireAccountingAdmin } from '@/lib/permissions/accounting';

function safeRevalidatePath(pathUrl: string, type?: 'page' | 'layout') {
  try {
    if (type) {
      revalidatePath(pathUrl, type)
    } else {
      revalidatePath(pathUrl)
    }
  } catch {
    // ignore in non-request contexts
  }
}

// Fallback persistent storage (scratch/accounting_store.json)
const FALLBACK_DIR = path.join(process.cwd(), 'scratch')
const DEFAULT_STORE_FILE = 'accounting_store.json'

function getStoreFilePath(): string {
  return path.join(FALLBACK_DIR, DEFAULT_STORE_FILE)
}

function ensureStoreDir(): void {
  if (!fs.existsSync(FALLBACK_DIR)) {
    fs.mkdirSync(FALLBACK_DIR, { recursive: true })
  }
}

import { readJsonStoreSync, writeJsonStoreSync } from '@/lib/utils/file-store-cache'

function readStoreData(): any {
  try {
    ensureStoreDir()
    const filePath = getStoreFilePath()
    const parsed = readJsonStoreSync<any>(filePath, {})
    if (!parsed.bankStatements) parsed.bankStatements = []
    if (!parsed.bankStatementLines) parsed.bankStatementLines = []
    if (!parsed.bankReconciliations) parsed.bankReconciliations = []
    if (!parsed.reconciliationMatches) parsed.reconciliationMatches = []
    if (!parsed.reconciliationAuditLogs) parsed.reconciliationAuditLogs = []
    return parsed
  } catch (err) {
    console.error('[AccountingReconciliationStore] Failed reading store:', err)
    return {
      bankStatements: [],
      bankStatementLines: [],
      bankReconciliations: [],
      reconciliationMatches: [],
      reconciliationAuditLogs: [],
    }
  }
}

function writeStoreData(data: any): void {
  try {
    ensureStoreDir()
    writeJsonStoreSync(getStoreFilePath(), data)
  } catch (err) {
    console.error('[AccountingReconciliationStore] Failed writing store:', err)
  }
}

// Bank Presets column headers configuration
const BANK_COLUMN_PRESETS: Record<string, BankColumnMapping> = {
  HDFC: {
    presetName: 'HDFC',
    dateCol: 'Date',
    valueDateCol: 'Value Date',
    descCol: 'Narration',
    refCol: 'Chq/Ref Number',
    debitCol: 'Withdrawal Amt.',
    creditCol: 'Deposit Amt.',
    balanceCol: 'Closing Balance',
  },
  Axis: {
    presetName: 'Axis',
    dateCol: 'Tran Date',
    valueDateCol: 'Value Date',
    descCol: 'Particulars',
    refCol: 'Chq No',
    debitCol: 'Debit',
    creditCol: 'Credit',
    balanceCol: 'Balance',
  },
  ICICI: {
    presetName: 'ICICI',
    dateCol: 'Transaction Date',
    valueDateCol: 'Value Date',
    descCol: 'Remarks',
    refCol: 'Cheque/Ref No',
    debitCol: 'Withdrawal',
    creditCol: 'Deposit',
    balanceCol: 'Balance',
  },
  SBI: {
    presetName: 'SBI',
    dateCol: 'Txn Date',
    valueDateCol: 'Value Date',
    descCol: 'Description',
    refCol: 'Ref No./Cheque No.',
    debitCol: 'Debit',
    creditCol: 'Credit',
    balanceCol: 'Balance',
  },
  Generic: {
    presetName: 'Generic',
    dateCol: 'Date',
    valueDateCol: 'Value Date',
    descCol: 'Description',
    refCol: 'Reference',
    debitCol: 'Debit',
    creditCol: 'Credit',
    balanceCol: 'Balance',
  },
}

// Helper to normalize amount numbers
function parseAmount(val: any): number {
  if (val === undefined || val === null || val === '') return 0
  if (typeof val === 'number') return isNaN(val) ? 0 : Math.abs(val)
  const cleaned = String(val).replace(/[₹$,\s]/g, '').trim()
  const parsed = parseFloat(cleaned)
  return isNaN(parsed) ? 0 : Math.abs(parsed)
}

// Helper to normalize dates to YYYY-MM-DD
function parseDate(val: any): string {
  if (!val) return new Date().toISOString().split('T')[0]
  if (val instanceof Date) {
    return val.toISOString().split('T')[0]
  }
  const str = String(val).trim()
  // Check if excel serial date
  if (/^\d{5}$/.test(str)) {
    const excelEpoch = new Date(1899, 11, 30)
    const date = new Date(excelEpoch.getTime() + parseInt(str, 10) * 86400000)
    return date.toISOString().split('T')[0]
  }
  // Try DD/MM/YYYY or DD-MM-YYYY
  const ddmmyyyy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
  if (ddmmyyyy) {
    const day = ddmmyyyy[1].padStart(2, '0')
    const month = ddmmyyyy[2].padStart(2, '0')
    const year = ddmmyyyy[3]
    return `${year}-${month}-${day}`
  }
  // Try YYYY-MM-DD
  const yyyymmdd = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/)
  if (yyyymmdd) {
    const year = yyyymmdd[1]
    const month = yyyymmdd[2].padStart(2, '0')
    const day = yyyymmdd[3].padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  const dt = new Date(str)
  if (!isNaN(dt.getTime())) {
    return dt.toISOString().split('T')[0]
  }
  return new Date().toISOString().split('T')[0]
}

// Parse statement buffer with XLSX
export async function parseStatementBuffer(
  buffer: Buffer,
  presetKey: string = 'Generic',
  customMapping?: Partial<BankColumnMapping>
): Promise<{
  lines: Array<{
    lineNumber: number
    transactionDate: string
    valueDate?: string
    description: string
    referenceNumber?: string
    withdrawalAmount: number
    depositAmount: number
    runningBalance?: number
  }>
  startDate: string
  endDate: string
  openingBalance: number
  closingBalance: number
  totalDeposits: number
  totalWithdrawals: number
  lineCount: number
  warnings: string[]
}> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      throw new Error(__accountingAuth.response.error);
  }
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const firstSheetName = workbook.SheetNames[0]
  const sheet = workbook.Sheets[firstSheetName]
  const rawRows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })

  if (!rawRows || rawRows.length === 0) {
    throw new Error('The uploaded statement sheet contains no readable rows.')
  }

  // Find header row (search first 20 rows for words like Date, Narration, Debit, Credit)
  let headerIndex = -1
  for (let i = 0; i < Math.min(rawRows.length, 25); i++) {
    const rowStr = rawRows[i].map((c) => String(c).toLowerCase()).join(' ')
    if (
      (rowStr.includes('date') || rowStr.includes('txn') || rowStr.includes('tran')) &&
      (rowStr.includes('debit') ||
        rowStr.includes('withdrawal') ||
        rowStr.includes('credit') ||
        rowStr.includes('deposit') ||
        rowStr.includes('balance') ||
        rowStr.includes('amount'))
    ) {
      headerIndex = i
      break
    }
  }

  if (headerIndex === -1) {
    headerIndex = 0
  }

  const headerRow = rawRows[headerIndex].map((c) => String(c).trim())
  const mapping: BankColumnMapping = {
    ...BANK_COLUMN_PRESETS[presetKey] || BANK_COLUMN_PRESETS.Generic,
    ...customMapping,
  }

  // Match columns indices
  const findColIndex = (candidates: string[]): number => {
    for (const cand of candidates) {
      const idx = headerRow.findIndex(
        (h) => h.toLowerCase() === cand.toLowerCase() || h.toLowerCase().includes(cand.toLowerCase())
      )
      if (idx !== -1) return idx
    }
    return -1
  }

  const dateIdx = findColIndex([mapping.dateCol, 'date', 'txn date', 'tran date', 'trans date', 'transaction date'])
  const valueDateIdx = findColIndex([mapping.valueDateCol || '', 'value date', 'val date'])
  const descIdx = findColIndex([
    mapping.descCol,
    'narration',
    'particulars',
    'description',
    'remarks',
    'details',
    'transaction details',
  ])
  const refIdx = findColIndex([
    mapping.refCol || '',
    'chq/ref number',
    'chq no',
    'cheque no',
    'ref no',
    'reference',
    'utr',
    'reference number',
  ])
  const debitIdx = findColIndex([mapping.debitCol, 'withdrawal', 'withdrawal amt', 'debit', 'dr', 'debit amount'])
  const creditIdx = findColIndex([mapping.creditCol, 'deposit', 'deposit amt', 'credit', 'cr', 'credit amount'])
  const balanceIdx = findColIndex([mapping.balanceCol || '', 'balance', 'closing balance', 'running balance'])

  if (dateIdx === -1) {
    throw new Error(
      `Could not detect a Date column in the statement header: [${headerRow.filter(Boolean).join(', ')}]`
    )
  }

  const lines: any[] = []
  let totalDeposits = 0
  let totalWithdrawals = 0
  const warnings: string[] = []

  for (let r = headerIndex + 1; r < rawRows.length; r++) {
    const row = rawRows[r]
    if (!row || row.every((c) => c === '' || c === null || c === undefined)) continue

    const rawDate = row[dateIdx]
    if (!rawDate) continue
    const dateStr = parseDate(rawDate)

    const desc = descIdx !== -1 ? String(row[descIdx] || '').trim() : 'Bank Transaction'
    // Skip summary / footer lines (e.g. "Total", "Grand Total", "Generated on")
    if (
      desc.toLowerCase().startsWith('total') ||
      desc.toLowerCase().startsWith('grand total') ||
      desc.toLowerCase().startsWith('closing balance')
    ) {
      continue
    }

    const valueDateStr = valueDateIdx !== -1 && row[valueDateIdx] ? parseDate(row[valueDateIdx]) : undefined
    const refNum = refIdx !== -1 && row[refIdx] ? String(row[refIdx]).trim() : undefined
    const debit = debitIdx !== -1 ? parseAmount(row[debitIdx]) : 0
    const credit = creditIdx !== -1 ? parseAmount(row[creditIdx]) : 0
    const balance = balanceIdx !== -1 && row[balanceIdx] !== '' ? parseAmount(row[balanceIdx]) : undefined

    if (debit === 0 && credit === 0) continue

    totalWithdrawals += debit
    totalDeposits += credit

    lines.push({
      lineNumber: lines.length + 1,
      transactionDate: dateStr,
      valueDate: valueDateStr,
      description: desc || 'Bank transaction line',
      referenceNumber: refNum || null,
      withdrawalAmount: Math.round(debit * 100) / 100,
      depositAmount: Math.round(credit * 100) / 100,
      runningBalance: balance !== undefined ? Math.round(balance * 100) / 100 : null,
    })
  }

  if (lines.length === 0) {
    throw new Error('No valid transaction rows found in the uploaded statement sheet.')
  }

  // Sort chronologically
  lines.sort((a, b) => a.transactionDate.localeCompare(b.transactionDate))

  const startDate = lines[0].transactionDate
  const endDate = lines[lines.length - 1].transactionDate

  // Determine opening & closing balance
  const firstBal = lines[0].runningBalance
  const lastBal = lines[lines.length - 1].runningBalance
  let openingBalance = 0
  let closingBalance = 0

  if (firstBal !== null && firstBal !== undefined) {
    // If running balance is after transaction: opening = runningBal - deposit + withdrawal
    openingBalance = firstBal - lines[0].depositAmount + lines[0].withdrawalAmount
  }
  if (lastBal !== null && lastBal !== undefined) {
    closingBalance = lastBal
  } else {
    closingBalance = openingBalance + totalDeposits - totalWithdrawals
  }

  // Verify internal arithmetic
  const calculatedClosing = openingBalance + totalDeposits - totalWithdrawals
  if (closingBalance && Math.abs(calculatedClosing - closingBalance) > 1.0) {
    warnings.push(
      `Statement opening balance (${openingBalance.toFixed(2)}) + deposits (${totalDeposits.toFixed(2)}) - withdrawals (${totalWithdrawals.toFixed(2)}) calculates ${calculatedClosing.toFixed(2)}, which differs from statement closing balance ${closingBalance.toFixed(2)}.`
    )
  }

  return {
    lines,
    startDate,
    endDate,
    openingBalance: Math.round(openingBalance * 100) / 100,
    closingBalance: Math.round(closingBalance * 100) / 100,
    totalDeposits: Math.round(totalDeposits * 100) / 100,
    totalWithdrawals: Math.round(totalWithdrawals * 100) / 100,
    lineCount: lines.length,
    warnings,
  }
}

// ==========================================
// 1. Upload & Parse Statement File Action
// ==========================================
export async function parseStatementFileAction(
  formData: FormData,
  bankAccountId: string,
  presetKey: string = 'Generic'
): Promise<
  AccountingActionResponse<{
    previewLines: any[]
    totalLines: number
    startDate: string
    endDate: string
    openingBalance: number
    closingBalance: number
    totalDeposits: number
    totalWithdrawals: number
    fileHash: string
    fileName: string
    warnings: string[]
    isDuplicateFile: boolean
  }>
> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const file = formData.get('file') as File
    if (!file) {
      return { success: false, error: 'No file provided in upload.' }
    }

    const { validateUploadedFile, sanitizeCsvBuffer } = await import('@/lib/security/file-upload-guard')
    const validation = await validateUploadedFile(file, {
      profile: 'BANK_STATEMENT',
      maxSizeBytes: 10 * 1024 * 1024,
      context: `bank_statement:${bankAccountId}`,
    })
    if (!validation.valid) {
      return { success: false, error: validation.error }
    }

    const buffer = validation.extension === '.csv'
      ? sanitizeCsvBuffer(validation.buffer)
      : validation.buffer
    const fileHash = crypto.createHash('sha256').update(buffer).digest('hex')

    const parsed = await parseStatementBuffer(buffer, presetKey)

    // Check duplicate detection against existing statements
    const store = readStoreData()
    const existingStatements: BankStatement[] = store.bankStatements || []
    const isDuplicate = existingStatements.some(
      (s) =>
        s.bank_account_id === bankAccountId &&
        (s.file_hash === fileHash ||
          (s.statement_start_date === parsed.startDate &&
            s.statement_end_date === parsed.endDate &&
            s.closing_balance === parsed.closingBalance))
    )

    return {
      success: true,
      data: {
        previewLines: parsed.lines.slice(0, 30),
        totalLines: parsed.lineCount,
        startDate: parsed.startDate,
        endDate: parsed.endDate,
        openingBalance: parsed.openingBalance,
        closingBalance: parsed.closingBalance,
        totalDeposits: parsed.totalDeposits,
        totalWithdrawals: parsed.totalWithdrawals,
        fileHash,
        fileName: file.name,
        warnings: parsed.warnings,
        isDuplicateFile: isDuplicate,
      },
    }
  } catch (err: any) {
    console.error('[parseStatementFileAction] Error:', err)
    return { success: false, error: err.message || 'Failed to parse bank statement file.' }
  }
}

// ==========================================
// 2. Save Bank Statement Action
// ==========================================
export async function saveBankStatementAction(input: {
  bank_account_id: string
  statement_name: string
  file_name: string
  file_hash?: string
  statement_start_date: string
  statement_end_date: string
  opening_balance: number
  closing_balance: number
  total_deposits: number
  total_withdrawals: number
  lines: Array<{
    lineNumber: number
    transactionDate: string
    valueDate?: string | null
    description: string
    referenceNumber?: string | null
    withdrawalAmount: number
    depositAmount: number
    runningBalance?: number | null
  }>
}): Promise<AccountingActionResponse<BankStatement>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    if (!input.bank_account_id) {
      return { success: false, error: 'Target Bank Account ID is required.' }
    }
    if (!input.lines || input.lines.length === 0) {
      return { success: false, error: 'Cannot save a statement with 0 transaction lines.' }
    }

    const store = readStoreData()
    const now = new Date().toISOString()
    const user = await getCurrentUser()

    // Duplicate check
    const existingStatements: BankStatement[] = store.bankStatements || []
    const isDup = existingStatements.find(
      (s) =>
        s.bank_account_id === input.bank_account_id &&
        s.file_hash &&
        input.file_hash &&
        s.file_hash === input.file_hash
    )
    if (isDup) {
      return {
        success: false,
        error: `This statement file has already been imported on ${isDup.created_at.split('T')[0]} as "${isDup.statement_name}".`,
      }
    }

    const statementId = `stmt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`
    const newStatement: BankStatement = {
      id: statementId,
      bank_account_id: input.bank_account_id,
      statement_name: input.statement_name || `Statement ${input.statement_start_date} to ${input.statement_end_date}`,
      file_name: input.file_name,
      file_hash: input.file_hash || null,
      statement_start_date: input.statement_start_date,
      statement_end_date: input.statement_end_date,
      opening_balance: input.opening_balance,
      closing_balance: input.closing_balance,
      total_deposits: input.total_deposits,
      total_withdrawals: input.total_withdrawals,
      line_count: input.lines.length,
      status: 'Uploaded',
      uploaded_by: user?.id || 'system-user',
      created_at: now,
      updated_at: now,
    }

    const newLines: BankStatementLine[] = input.lines.map((l, idx) => ({
      id: `line-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
      statement_id: statementId,
      bank_account_id: input.bank_account_id,
      line_number: l.lineNumber || idx + 1,
      transaction_date: l.transactionDate,
      value_date: l.valueDate || null,
      description: l.description,
      reference_number: l.referenceNumber || null,
      withdrawal_amount: l.withdrawalAmount || 0,
      deposit_amount: l.depositAmount || 0,
      running_balance: l.runningBalance ?? null,
      is_reconciled: false,
      matched_amount: 0,
      reconciled_at: null,
      reconciled_by: null,
      adjustment_journal_entry_id: null,
      created_at: now,
    }))

    store.bankStatements = [newStatement, ...(store.bankStatements || [])]
    store.bankStatementLines = [...(store.bankStatementLines || []), ...newLines]

    writeStoreData(store)
    safeRevalidatePath('/accounting/bank-reconciliation')

    return { success: true, data: { ...newStatement, lines: newLines } }
  } catch (err: any) {
    console.error('[saveBankStatementAction] Error:', err)
    return { success: false, error: err.message || 'Failed to save bank statement.' }
  }
}

// ==========================================
// 3. Get Bank Statements Action
// ==========================================
export async function getBankStatementsAction(
  bankAccountId?: string
): Promise<AccountingActionResponse<BankStatement[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    let list: BankStatement[] = store.bankStatements || []
    if (bankAccountId) {
      list = list.filter((s) => s.bank_account_id === bankAccountId)
    }
    list.sort((a, b) => b.statement_start_date.localeCompare(a.statement_start_date))
    return { success: true, data: list }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch bank statements.' }
  }
}

// ==========================================
// 4. Get Bank Statement By ID Action
// ==========================================
export async function getBankStatementByIdAction(
  statementId: string
): Promise<AccountingActionResponse<BankStatement | null>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    const stmt = (store.bankStatements || []).find((s: BankStatement) => s.id === statementId)
    if (!stmt) return { success: true, data: null }
    const lines = (store.bankStatementLines || []).filter(
      (l: BankStatementLine) => l.statement_id === statementId
    )
    lines.sort((a: BankStatementLine, b: BankStatementLine) => a.line_number - b.line_number)
    return { success: true, data: { ...stmt, lines } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch statement.' }
  }
}

// ==========================================
// 5. Delete Bank Statement Action
// ==========================================
export async function deleteBankStatementAction(
  statementId: string
): Promise<AccountingActionResponse<boolean>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    // Verify statement is not in an approved/locked reconciliation
    const activeRecon = (store.bankReconciliations || []).find(
      (r: BankReconciliationSession) =>
        r.statement_id === statementId && (r.status === 'Approved' || r.status === 'Locked')
    )
    if (activeRecon) {
      return {
        success: false,
        error: `Cannot delete statement associated with approved reconciliation "${activeRecon.reconciliation_number}".`,
      }
    }

    store.bankStatements = (store.bankStatements || []).filter((s: BankStatement) => s.id !== statementId)
    store.bankStatementLines = (store.bankStatementLines || []).filter(
      (l: BankStatementLine) => l.statement_id !== statementId
    )
    writeStoreData(store)
    safeRevalidatePath('/accounting/bank-reconciliation')
    return { success: true, data: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete statement.' }
  }
}

// ==========================================
// 6. Create Reconciliation Session Action
// ==========================================
export async function createReconciliationSessionAction(input: {
  bank_account_id: string
  statement_id?: string
  reconciliation_date: string
  notes?: string
}): Promise<AccountingActionResponse<BankReconciliationSession>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    if (!input.bank_account_id) {
      return { success: false, error: 'Bank account is required to start reconciliation.' }
    }
    const store = readStoreData()
    const user = await getCurrentUser()
    const now = new Date().toISOString()

    // Determine GL Book Balance for this bank account
    let glBookBalance = 0
    const matchedBank = (store.bankAccounts || []).find((b: BankAccount) => b.id === input.bank_account_id)
    if (!matchedBank) {
      return { success: false, error: 'Selected bank account does not exist.' }
    }

    // Find corresponding ledger account (e.g. 1020, 1030, 1010)
    const ledgerAcc = (store.ledgerAccounts || []).find(
      (la: LedgerAccount) =>
        la.account_name.toLowerCase() === matchedBank.account_name.toLowerCase() ||
        (matchedBank.bank_name && la.account_name.toLowerCase().includes(matchedBank.bank_name.toLowerCase()))
    )
    if (ledgerAcc) {
      glBookBalance = ledgerAcc.current_balance
    } else {
      glBookBalance = matchedBank.current_balance
    }

    // Determine statement closing balance
    let stmtClosingBalance = matchedBank.current_balance
    if (input.statement_id) {
      const stmt = (store.bankStatements || []).find((s: BankStatement) => s.id === input.statement_id)
      if (stmt) {
        stmtClosingBalance = stmt.closing_balance
      }
    }

    const count = (store.bankReconciliations || []).length + 1
    const reconNumber = `BRS-2026-${String(count).padStart(4, '0')}`
    const sessionId = `recon-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`

    const newSession: BankReconciliationSession = {
      id: sessionId,
      reconciliation_number: reconNumber,
      bank_account_id: input.bank_account_id,
      statement_id: input.statement_id || null,
      reconciliation_date: input.reconciliation_date || now.split('T')[0],
      statement_closing_balance: stmtClosingBalance,
      gl_book_balance: glBookBalance,
      cleared_deposits: 0,
      cleared_withdrawals: 0,
      deposits_in_transit: 0,
      outstanding_cheques: 0,
      unrecorded_bank_credits: 0,
      unrecorded_bank_debits: 0,
      adjusted_bank_balance: stmtClosingBalance,
      adjusted_book_balance: glBookBalance,
      unreconciled_difference: Math.abs(stmtClosingBalance - glBookBalance),
      status: 'In_Progress',
      notes: input.notes || null,
      prepared_by: user?.id || 'system-user',
      approved_by: null,
      approved_at: null,
      locked_at: null,
      reopened_by: null,
      reopened_at: null,
      reopening_reason: null,
      created_at: now,
      updated_at: now,
    }

    const auditLog: BankReconciliationAuditLog = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      reconciliation_id: sessionId,
      action: 'CREATED',
      performed_by: user?.id || null,
      performed_by_name: user?.employee_name || user?.email || 'System User',
      details: {
        reconciliation_number: reconNumber,
        bank_account_id: input.bank_account_id,
        statement_id: input.statement_id,
        gl_book_balance: glBookBalance,
        statement_closing_balance: stmtClosingBalance,
      },
      created_at: now,
    }

    store.bankReconciliations = [newSession, ...(store.bankReconciliations || [])]
    store.reconciliationAuditLogs = [auditLog, ...(store.reconciliationAuditLogs || [])]
    writeStoreData(store)
    safeRevalidatePath('/accounting/bank-reconciliation')

    return { success: true, data: newSession }
  } catch (err: any) {
    console.error('[createReconciliationSessionAction] Error:', err)
    return { success: false, error: err.message || 'Failed to create reconciliation session.' }
  }
}

// ==========================================
// 7. Get Reconciliation Session Action
// ==========================================
export async function getReconciliationSessionAction(
  sessionId: string
): Promise<
  AccountingActionResponse<{
    session: BankReconciliationSession
    statementLines: BankStatementLine[]
    matches: ReconciliationMatch[]
    auditLogs: BankReconciliationAuditLog[]
    summary: BRSSummary
  }>
> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    const session = (store.bankReconciliations || []).find(
      (s: BankReconciliationSession) => s.id === sessionId
    )
    if (!session) {
      return { success: false, error: 'Reconciliation session not found.' }
    }

    // Statement lines
    let statementLines: BankStatementLine[] = []
    if (session.statement_id) {
      statementLines = (store.bankStatementLines || []).filter(
        (l: BankStatementLine) => l.statement_id === session.statement_id
      )
    } else {
      statementLines = (store.bankStatementLines || []).filter(
        (l: BankStatementLine) => l.bank_account_id === session.bank_account_id
      )
    }

    // Matches
    const matches: ReconciliationMatch[] = (store.reconciliationMatches || []).filter(
      (m: ReconciliationMatch) => m.reconciliation_id === sessionId
    )

    // Audit logs
    const auditLogs: BankReconciliationAuditLog[] = (store.reconciliationAuditLogs || []).filter(
      (a: BankReconciliationAuditLog) => a.reconciliation_id === sessionId
    )
    auditLogs.sort((a, b) => b.created_at.localeCompare(a.created_at))

    // Calculate BRS
    const summary = calculateBRS(session, statementLines, matches, store)

    return {
      success: true,
      data: {
        session,
        statementLines,
        matches,
        auditLogs,
        summary,
      },
    }
  } catch (err: any) {
    console.error('[getReconciliationSessionAction] Error:', err)
    return { success: false, error: err.message || 'Failed to fetch session details.' }
  }
}

// ==========================================
// 8. Get Reconciliation Sessions Action
// ==========================================
export async function getReconciliationSessionsAction(
  bankAccountId?: string
): Promise<AccountingActionResponse<BankReconciliationSession[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    let list: BankReconciliationSession[] = store.bankReconciliations || []
    if (bankAccountId) {
      list = list.filter((s) => s.bank_account_id === bankAccountId)
    }
    list.sort((a, b) => b.reconciliation_date.localeCompare(a.reconciliation_date))
    return { success: true, data: list }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to list reconciliation sessions.' }
  }
}

// ==========================================
// 9. Get Unreconciled GL Transactions
// ==========================================
export async function getUnreconciledGLTransactionsAction(
  bankAccountId: string,
  asOfDate: string
): Promise<
  AccountingActionResponse<
    Array<{
      id: string
      date: string
      reference: string
      description: string
      direction: 'DEBIT' | 'CREDIT'
      amount: number
      sourceType: 'INCOME' | 'EXPENSE' | 'JOURNAL_ENTRY' | 'LEDGER_ENTRY'
      isMatched: boolean
    }>
  >
> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    const targetBank = (store.bankAccounts || []).find((b: BankAccount) => b.id === bankAccountId)
    if (!targetBank) {
      return { success: false, error: 'Target bank account not found.' }
    }

    const matchedLines = new Set<string>()
    ;(store.reconciliationMatches || []).forEach((m: ReconciliationMatch) => {
      if (m.ledger_transaction_id) matchedLines.add(m.ledger_transaction_id)
    })

    const glResults: any[] = []

    // 1. Check Income records linked to this bank account
    ;(store.income || []).forEach((inc: any) => {
      if (inc.bank_account_id === bankAccountId && inc.income_date <= asOfDate && inc.status === 'Received') {
        const id = `inc-${inc.id}`
        glResults.push({
          id,
          date: inc.income_date,
          reference: inc.payment_reference || inc.income_number || inc.cheque_number || 'INCOME',
          description: `${inc.category}: ${inc.customer_name || 'Client Payment'}`,
          direction: 'DEBIT', // Bank Inflow is Debit
          amount: inc.received_amount || inc.amount,
          sourceType: 'INCOME',
          isMatched: matchedLines.has(id),
        })
      }
    })

    // 2. Check Expense records linked to this bank account
    ;(store.expenses || []).forEach((exp: any) => {
      if (exp.bank_account_id === bankAccountId && exp.expense_date <= asOfDate && exp.status === 'Paid') {
        const id = `exp-${exp.id}`
        glResults.push({
          id,
          date: exp.expense_date,
          reference: exp.payment_reference || exp.expense_number || exp.cheque_number || 'EXPENSE',
          description: `${exp.category}: ${exp.vendor_payee || 'Vendor Payout'}`,
          direction: 'CREDIT', // Bank Outflow is Credit
          amount: exp.paid_amount || exp.amount,
          sourceType: 'EXPENSE',
          isMatched: matchedLines.has(id),
        })
      }
    })

    // 3. Check General Ledger and Journal Entries
    ;(store.ledger || []).forEach((tx: LedgerTransaction) => {
      if (
        (tx.account_id === bankAccountId ||
          tx.account_name.toLowerCase().includes(targetBank.bank_name.toLowerCase())) &&
        tx.transaction_date <= asOfDate
      ) {
        // avoid duplicating income/expenses already picked up
        const isAlreadyAdded = glResults.some(
          (r) => r.reference === tx.reference_number || (r.amount === (tx.debit || tx.credit) && r.date === tx.transaction_date)
        )
        if (!isAlreadyAdded) {
          glResults.push({
            id: tx.id,
            date: tx.transaction_date,
            reference: tx.reference_number,
            description: tx.description,
            direction: tx.debit > 0 ? 'DEBIT' : 'CREDIT',
            amount: tx.debit > 0 ? tx.debit : tx.credit,
            sourceType: 'LEDGER_ENTRY',
            isMatched: matchedLines.has(tx.id),
          })
        }
      }
    })

    glResults.sort((a, b) => b.date.localeCompare(a.date))
    return { success: true, data: glResults }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch GL transactions.' }
  }
}

// ==========================================
// 10. Auto-Match Transactions Engine
// ==========================================
export async function autoMatchTransactionsAction(
  sessionId: string,
  dateToleranceDays: number = 3
): Promise<
  AccountingActionResponse<{
    matchedCount: number
    exactMatches: number
    suggestedMatches: number
    remainingUnmatched: number
  }>
> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    const session = (store.bankReconciliations || []).find(
      (s: BankReconciliationSession) => s.id === sessionId
    )
    if (!session) return { success: false, error: 'Reconciliation session not found.' }

    if (session.status === 'Approved' || session.status === 'Locked') {
      return { success: false, error: 'Cannot auto-match transactions on an approved or locked session.' }
    }

    const user = await getCurrentUser()
    const now = new Date().toISOString()

    // Get statement lines
    const stmtLines: BankStatementLine[] = (store.bankStatementLines || []).filter(
      (l: BankStatementLine) =>
        session.statement_id ? l.statement_id === session.statement_id : l.bank_account_id === session.bank_account_id
    )

    // Get unreconciled GL transactions
    const glRes = await getUnreconciledGLTransactionsAction(session.bank_account_id, session.reconciliation_date)
    if (!glRes.success || !glRes.data) {
      return { success: false, error: glRes.error || 'Failed to load GL transactions for auto-match.' }
    }

    const availableGL = glRes.data.filter((g) => !g.isMatched)
    let exactMatches = 0
    let suggestedMatches = 0
    const matchedGLIds = new Set<string>()

    for (const line of stmtLines) {
      if (line.is_reconciled) continue

      const isDeposit = line.deposit_amount > 0
      const lineAmt = isDeposit ? line.deposit_amount : line.withdrawal_amount
      const requiredDirection = isDeposit ? 'DEBIT' : 'CREDIT'

      // Tier 1: Exact UTR / Reference number match
      if (line.reference_number) {
        const cleanRef = line.reference_number.trim().toLowerCase()
        const exactCandidate = availableGL.find((g) => {
          if (matchedGLIds.has(g.id)) return false
          if (g.direction !== requiredDirection) return false
          if (Math.abs(g.amount - lineAmt) > 0.01) return false
          const gRef = g.reference.toLowerCase()
          return gRef.includes(cleanRef) || cleanRef.includes(gRef)
        })

        if (exactCandidate) {
          matchedGLIds.add(exactCandidate.id)
          line.is_reconciled = true
          line.matched_amount = lineAmt
          line.reconciled_at = now
          line.reconciled_by = user?.id || 'system'

          const newMatch: ReconciliationMatch = {
            id: `match-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            reconciliation_id: sessionId,
            statement_line_id: line.id,
            ledger_transaction_id: exactCandidate.id,
            match_type: 'EXACT_AUTO',
            matched_amount: lineAmt,
            confidence_score: 100,
            notes: `Auto-matched on exact reference "${line.reference_number}" and amount ₹${lineAmt.toFixed(2)}`,
            created_by: user?.id || null,
            created_at: now,
          }
          store.reconciliationMatches = [...(store.reconciliationMatches || []), newMatch]
          exactMatches++
          continue
        }
      }

      // Tier 2: Exact Amount + Transaction Direction + Date Tolerance
      const lineDate = new Date(line.transaction_date).getTime()
      const candidates = availableGL.filter((g) => {
        if (matchedGLIds.has(g.id)) return false
        if (g.direction !== requiredDirection) return false
        if (Math.abs(g.amount - lineAmt) > 0.01) return false
        const gDate = new Date(g.date).getTime()
        const diffDays = Math.abs(lineDate - gDate) / (1000 * 3600 * 24)
        return diffDays <= dateToleranceDays
      })

      if (candidates.length === 1) {
        const best = candidates[0]
        matchedGLIds.add(best.id)
        line.is_reconciled = true
        line.matched_amount = lineAmt
        line.reconciled_at = now
        line.reconciled_by = user?.id || 'system'

        const newMatch: ReconciliationMatch = {
          id: `match-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          reconciliation_id: sessionId,
          statement_line_id: line.id,
          ledger_transaction_id: best.id,
          match_type: 'SUGGESTED_RULE',
          matched_amount: lineAmt,
          confidence_score: 90,
          notes: `Auto-matched on amount ₹${lineAmt.toFixed(2)} with date tolerance within ${dateToleranceDays} days`,
          created_by: user?.id || null,
          created_at: now,
        }
        store.reconciliationMatches = [...(store.reconciliationMatches || []), newMatch]
        suggestedMatches++
        continue
      }
    }

    // Update statement lines in store
    store.bankStatementLines = store.bankStatementLines.map((l: BankStatementLine) => {
      const updated = stmtLines.find((sl) => sl.id === l.id)
      return updated || l
    })

    const auditLog: BankReconciliationAuditLog = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      reconciliation_id: sessionId,
      action: 'AUTO_MATCHED',
      performed_by: user?.id || null,
      performed_by_name: user?.employee_name || user?.email || 'System User',
      details: {
        exactMatches,
        suggestedMatches,
        dateToleranceDays,
      },
      created_at: now,
    }
    store.reconciliationAuditLogs = [auditLog, ...(store.reconciliationAuditLogs || [])]

    writeStoreData(store)
    safeRevalidatePath('/accounting/bank-reconciliation')

    const remaining = stmtLines.filter((l) => !l.is_reconciled).length

    return {
      success: true,
      data: {
        matchedCount: exactMatches + suggestedMatches,
        exactMatches,
        suggestedMatches,
        remainingUnmatched: remaining,
      },
    }
  } catch (err: any) {
    console.error('[autoMatchTransactionsAction] Error:', err)
    return { success: false, error: err.message || 'Auto-matching engine failed.' }
  }
}

// ==========================================
// 11. Manual Match Transaction Action
// ==========================================
export async function manualMatchTransactionAction(input: {
  reconciliation_id: string
  statement_line_id: string
  ledger_transaction_id?: string
  journal_entry_id?: string
  matched_amount: number
  notes?: string
}): Promise<AccountingActionResponse<ReconciliationMatch>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    const session = (store.bankReconciliations || []).find(
      (s: BankReconciliationSession) => s.id === input.reconciliation_id
    )
    if (!session) return { success: false, error: 'Reconciliation session not found.' }
    if (session.status === 'Approved' || session.status === 'Locked') {
      return { success: false, error: 'Cannot modify matches on an approved or locked session.' }
    }

    const line = (store.bankStatementLines || []).find(
      (l: BankStatementLine) => l.id === input.statement_line_id
    )
    if (!line) return { success: false, error: 'Statement line not found.' }

    const lineTotal = line.deposit_amount > 0 ? line.deposit_amount : line.withdrawal_amount
    const currentMatched = line.matched_amount || 0
    if (currentMatched + input.matched_amount > lineTotal + 0.01) {
      return {
        success: false,
        error: `Cannot match ₹${input.matched_amount}. Exceeds remaining unmatched statement line balance ₹${(
          lineTotal - currentMatched
        ).toFixed(2)}.`,
      }
    }

    const user = await getCurrentUser()
    const now = new Date().toISOString()

    const matchType = input.matched_amount < lineTotal ? 'PARTIAL_MATCH' : 'MANUAL_MATCH'
    const newMatch: ReconciliationMatch = {
      id: `match-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      reconciliation_id: input.reconciliation_id,
      statement_line_id: input.statement_line_id,
      ledger_transaction_id: input.ledger_transaction_id || null,
      journal_entry_id: input.journal_entry_id || null,
      match_type: matchType,
      matched_amount: input.matched_amount,
      confidence_score: 100,
      notes: input.notes || 'Manually reconciled by user',
      created_by: user?.id || null,
      created_at: now,
    }

    // Update statement line
    line.matched_amount += input.matched_amount
    if (line.matched_amount >= lineTotal - 0.01) {
      line.is_reconciled = true
      line.reconciled_at = now
      line.reconciled_by = user?.id || 'manual'
    }

    store.reconciliationMatches = [...(store.reconciliationMatches || []), newMatch]

    // Audit log
    const auditLog: BankReconciliationAuditLog = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      reconciliation_id: input.reconciliation_id,
      action: 'MANUAL_MATCH',
      performed_by: user?.id || null,
      performed_by_name: user?.employee_name || user?.email || 'System User',
      details: {
        statement_line_id: input.statement_line_id,
        ledger_transaction_id: input.ledger_transaction_id,
        matched_amount: input.matched_amount,
        match_type: matchType,
      },
      created_at: now,
    }
    store.reconciliationAuditLogs = [auditLog, ...(store.reconciliationAuditLogs || [])]

    writeStoreData(store)
    safeRevalidatePath('/accounting/bank-reconciliation')

    return { success: true, data: newMatch }
  } catch (err: any) {
    console.error('[manualMatchTransactionAction] Error:', err)
    return { success: false, error: err.message || 'Failed to match transaction.' }
  }
}

// ==========================================
// 12. Unmatch Transaction Action
// ==========================================
export async function unmatchTransactionAction(
  matchId: string
): Promise<AccountingActionResponse<boolean>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    const match = (store.reconciliationMatches || []).find(
      (m: ReconciliationMatch) => m.id === matchId
    )
    if (!match) return { success: false, error: 'Match record not found.' }

    const session = (store.bankReconciliations || []).find(
      (s: BankReconciliationSession) => s.id === match.reconciliation_id
    )
    if (session && (session.status === 'Approved' || session.status === 'Locked')) {
      return { success: false, error: 'Cannot unmatch transactions on an approved or locked session.' }
    }

    const line = (store.bankStatementLines || []).find(
      (l: BankStatementLine) => l.id === match.statement_line_id
    )
    if (line) {
      line.matched_amount = Math.max(0, (line.matched_amount || 0) - match.matched_amount)
      line.is_reconciled = false
      line.reconciled_at = null
      line.reconciled_by = null
    }

    const user = await getCurrentUser()
    const now = new Date().toISOString()

    store.reconciliationMatches = (store.reconciliationMatches || []).filter(
      (m: ReconciliationMatch) => m.id !== matchId
    )

    const auditLog: BankReconciliationAuditLog = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      reconciliation_id: match.reconciliation_id,
      action: 'UNMATCHED',
      performed_by: user?.id || null,
      performed_by_name: user?.employee_name || user?.email || 'System User',
      details: {
        matchId,
        statement_line_id: match.statement_line_id,
        matched_amount: match.matched_amount,
      },
      created_at: now,
    }
    store.reconciliationAuditLogs = [auditLog, ...(store.reconciliationAuditLogs || [])]

    writeStoreData(store)
    safeRevalidatePath('/accounting/bank-reconciliation')

    return { success: true, data: true }
  } catch (err: any) {
    console.error('[unmatchTransactionAction] Error:', err)
    return { success: false, error: err.message || 'Failed to unmatch transaction.' }
  }
}

// ==========================================
// 13. Create Bank Adjustment Entry Action
// ==========================================
export async function createBankAdjustmentEntryAction(
  input: CreateBankAdjustmentInput
): Promise<AccountingActionResponse<ReconciliationMatch>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    const session = (store.bankReconciliations || []).find(
      (s: BankReconciliationSession) => s.id === input.reconciliation_id
    )
    if (!session) return { success: false, error: 'Reconciliation session not found.' }
    if (session.status === 'Approved' || session.status === 'Locked') {
      return { success: false, error: 'Cannot post adjustments to an approved or locked session.' }
    }

    const line = (store.bankStatementLines || []).find(
      (l: BankStatementLine) => l.id === input.statement_line_id
    )
    if (!line) return { success: false, error: 'Statement line not found.' }
    if (line.is_reconciled) {
      return { success: false, error: 'Statement line is already reconciled.' }
    }

    const bankAcc = (store.bankAccounts || []).find(
      (b: BankAccount) => b.id === session.bank_account_id
    )
    if (!bankAcc) return { success: false, error: 'Bank account not found.' }

    // Find bank's ledger account
    const bankLedgerAcc = (store.ledgerAccounts || []).find(
      (la: LedgerAccount) =>
        la.account_name.toLowerCase() === bankAcc.account_name.toLowerCase() ||
        (bankAcc.bank_name && la.account_name.toLowerCase().includes(bankAcc.bank_name.toLowerCase()))
    )
    const bankLedgerAccId = bankLedgerAcc?.id || 'la-1020'
    const bankLedgerAccName = bankLedgerAcc?.account_name || bankAcc.account_name

    const user = await getCurrentUser()
    const now = new Date().toISOString()
    const amount = Number(input.amount)

    // Build double-entry lines:
    // If statement line is Withdrawal (money went out):
    // Debit: Contra Expense / Liability Account
    // Credit: Bank Ledger Account
    // If statement line is Deposit (money came in):
    // Debit: Bank Ledger Account
    // Credit: Contra Income / Asset Account
    const isWithdrawal = line.withdrawal_amount > 0
    const isInterest = input.adjustment_type === 'Interest Received'
    const defaultScope = isWithdrawal
      ? (input.expense_scope || (input.project_id ? 'PROJECT_DIRECT' : 'IN_HOUSE_OVERHEAD'))
      : (input.income_scope || (isInterest ? 'IN_HOUSE_OTHER' : (input.project_id ? 'PROJECT_SERVICE' : 'IN_HOUSE_OTHER')))

    let journalLines: any[] = []
    if (isWithdrawal) {
      journalLines = [
        {
          account_id: input.contra_account_id,
          account_name: input.contra_account_name,
          description: `${input.adjustment_type}: ${input.description}`,
          debit: amount,
          credit: 0,
          project_id: input.project_id || null,
          expense_scope: defaultScope,
        },
        {
          account_id: bankLedgerAccId,
          account_name: bankLedgerAccName,
          description: `Bank adjustment deduction for ${input.adjustment_type}`,
          debit: 0,
          credit: amount,
        },
      ]
    } else {
      journalLines = [
        {
          account_id: bankLedgerAccId,
          account_name: bankLedgerAccName,
          description: `Bank adjustment inflow for ${input.adjustment_type}`,
          debit: amount,
          credit: 0,
        },
        {
          account_id: input.contra_account_id,
          account_name: input.contra_account_name,
          description: `${input.adjustment_type}: ${input.description}`,
          debit: 0,
          credit: amount,
          project_id: input.project_id || null,
          income_scope: defaultScope,
        },
      ]
    }

    // Create & Post Journal Entry
    const jvRes = await createJournalEntryAction({
      entry_date: input.entry_date || line.transaction_date,
      description: `[BRS Adjustment] ${input.adjustment_type} - ${input.description}`,
      reference_number: input.reference_number || line.reference_number || `ADJ-${line.id.substring(0, 8)}`,
      lines: journalLines,
    })

    if (!jvRes.success || !jvRes.data) {
      return { success: false, error: jvRes.error || 'Failed to create adjustment journal entry.' }
    }

    // Post it immediately
    const postRes = await postJournalEntryAction(jvRes.data.id)
    if (!postRes.success) {
      return { success: false, error: postRes.error || 'Failed to post adjustment journal entry.' }
    }

    // Link adjustment to statement line
    line.is_reconciled = true
    line.matched_amount = amount
    line.reconciled_at = now
    line.reconciled_by = user?.id || 'adjustment'
    line.adjustment_journal_entry_id = jvRes.data.id

    const newMatch: ReconciliationMatch = {
      id: `match-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      reconciliation_id: input.reconciliation_id,
      statement_line_id: input.statement_line_id,
      journal_entry_id: jvRes.data.id,
      match_type: 'ADJUSTMENT_ENTRY',
      matched_amount: amount,
      confidence_score: 100,
      notes: `Adjustment posted: ${input.adjustment_type} (${jvRes.data.entry_number})`,
      created_by: user?.id || null,
      created_at: now,
    }

    store.reconciliationMatches = [...(store.reconciliationMatches || []), newMatch]

    // Audit log
    const auditLog: BankReconciliationAuditLog = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      reconciliation_id: input.reconciliation_id,
      action: 'ADJUSTMENT_POSTED',
      performed_by: user?.id || null,
      performed_by_name: user?.employee_name || user?.email || 'System User',
      details: {
        adjustment_type: input.adjustment_type,
        journal_entry_id: jvRes.data.id,
        entry_number: jvRes.data.entry_number,
        amount,
        contra_account: input.contra_account_name,
      },
      created_at: now,
    }
    store.reconciliationAuditLogs = [auditLog, ...(store.reconciliationAuditLogs || [])]

    writeStoreData(store)
    safeRevalidatePath('/accounting/bank-reconciliation')

    return { success: true, data: newMatch }
  } catch (err: any) {
    console.error('[createBankAdjustmentEntryAction] Error:', err)
    return { success: false, error: err.message || 'Failed to post bank adjustment.' }
  }
}

// ==========================================
// 14. Helper: Calculate BRS
// ==========================================
function calculateBRS(
  session: BankReconciliationSession,
  statementLines: BankStatementLine[],
  matches: ReconciliationMatch[],
  store: any
): BRSSummary {
  const statementClosing = session.statement_closing_balance || 0
  const glBookBalance = session.gl_book_balance || 0

  let clearedDeposits = 0
  let clearedWithdrawals = 0
  let unrecordedCredits = 0
  let unrecordedDebits = 0

  for (const match of matches) {
    const line = statementLines.find((l) => l.id === match.statement_line_id)
    if (!line) continue
    if (line.deposit_amount > 0) {
      clearedDeposits += match.matched_amount
    } else {
      clearedWithdrawals += match.matched_amount
    }
    if (match.match_type === 'ADJUSTMENT_ENTRY') {
      if (line.deposit_amount > 0) {
        unrecordedCredits += match.matched_amount
      } else {
        unrecordedDebits += match.matched_amount
      }
    }
  }

  // Find uncleared deposits in transit & outstanding cheques from ERP ledger up to reconciliation date
  const matchedTxIds = new Set<string>()
  matches.forEach((m) => {
    if (m.ledger_transaction_id) matchedTxIds.add(m.ledger_transaction_id)
  })

  const unclearedDepositItems: any[] = []
  const outstandingChequeItems: any[] = []
  let depositsInTransit = 0
  let outstandingCheques = 0

  // Income records (Deposits in transit)
  ;(store.income || []).forEach((inc: any) => {
    if (
      inc.bank_account_id === session.bank_account_id &&
      inc.income_date <= session.reconciliation_date &&
      inc.status === 'Received'
    ) {
      const id = `inc-${inc.id}`
      if (!matchedTxIds.has(id)) {
        const amt = inc.received_amount || inc.amount
        depositsInTransit += amt
        unclearedDepositItems.push({
          id,
          date: inc.income_date,
          reference: inc.payment_reference || inc.income_number || inc.cheque_number || 'INCOME',
          amount: amt,
          description: `${inc.category}: ${inc.customer_name || 'Client Payment'}`,
        })
      }
    }
  })

  // Expense records (Outstanding Cheques / Outflows in transit)
  ;(store.expenses || []).forEach((exp: any) => {
    if (
      exp.bank_account_id === session.bank_account_id &&
      exp.expense_date <= session.reconciliation_date &&
      exp.status === 'Paid'
    ) {
      const id = `exp-${exp.id}`
      if (!matchedTxIds.has(id)) {
        const amt = exp.paid_amount || exp.amount
        outstandingCheques += amt
        outstandingChequeItems.push({
          id,
          date: exp.expense_date,
          reference: exp.payment_reference || exp.expense_number || exp.cheque_number || 'EXPENSE',
          amount: amt,
          description: `${exp.category}: ${exp.vendor_payee || 'Vendor Payout'}`,
        })
      }
    }
  })

  // BRS Mathematical Equations:
  // Adjusted Bank Balance = Statement Ending Balance + Deposits in Transit - Outstanding Cheques
  const adjustedBankBalance = statementClosing + depositsInTransit - outstandingCheques

  // Adjusted Book Balance = GL Book Balance + Unrecorded Credits - Unrecorded Debits
  const adjustedBookBalance = glBookBalance + unrecordedCredits - unrecordedDebits

  // Reconciliation Difference
  const reconciliationDifference = Math.abs(adjustedBankBalance - adjustedBookBalance)
  const isReconciled = reconciliationDifference < 0.05

  return {
    statementClosingBalance: Math.round(statementClosing * 100) / 100,
    glBookBalance: Math.round(glBookBalance * 100) / 100,
    clearedDeposits: Math.round(clearedDeposits * 100) / 100,
    clearedWithdrawals: Math.round(clearedWithdrawals * 100) / 100,
    depositsInTransit: Math.round(depositsInTransit * 100) / 100,
    outstandingCheques: Math.round(outstandingCheques * 100) / 100,
    unrecordedCredits: Math.round(unrecordedCredits * 100) / 100,
    unrecordedDebits: Math.round(unrecordedDebits * 100) / 100,
    adjustedBankBalance: Math.round(adjustedBankBalance * 100) / 100,
    adjustedBookBalance: Math.round(adjustedBookBalance * 100) / 100,
    reconciliationDifference: Math.round(reconciliationDifference * 100) / 100,
    isReconciled,
    unclearedDepositItems,
    outstandingChequeItems,
  }
}

// ==========================================
// 15. Calculate BRS Summary Action
// ==========================================
export async function calculateBRSSummaryAction(
  sessionId: string
): Promise<AccountingActionResponse<BRSSummary>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    const session = (store.bankReconciliations || []).find(
      (s: BankReconciliationSession) => s.id === sessionId
    )
    if (!session) return { success: false, error: 'Reconciliation session not found.' }

    let statementLines: BankStatementLine[] = []
    if (session.statement_id) {
      statementLines = (store.bankStatementLines || []).filter(
        (l: BankStatementLine) => l.statement_id === session.statement_id
      )
    } else {
      statementLines = (store.bankStatementLines || []).filter(
        (l: BankStatementLine) => l.bank_account_id === session.bank_account_id
      )
    }

    const matches = (store.reconciliationMatches || []).filter(
      (m: ReconciliationMatch) => m.reconciliation_id === sessionId
    )

    const summary = calculateBRS(session, statementLines, matches, store)

    // Update session cached totals
    session.cleared_deposits = summary.clearedDeposits
    session.cleared_withdrawals = summary.clearedWithdrawals
    session.deposits_in_transit = summary.depositsInTransit
    session.outstanding_cheques = summary.outstandingCheques
    session.unrecorded_bank_credits = summary.unrecordedCredits
    session.unrecorded_bank_debits = summary.unrecordedDebits
    session.adjusted_bank_balance = summary.adjustedBankBalance
    session.adjusted_book_balance = summary.adjustedBookBalance
    session.unreconciled_difference = summary.reconciliationDifference

    writeStoreData(store)
    return { success: true, data: summary }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to calculate BRS summary.' }
  }
}

// ==========================================
// 16. Update Reconciliation Status Action
// ==========================================
export async function updateReconciliationStatusAction(
  sessionId: string,
  newStatus: ReconciliationStatus,
  reopeningReason?: string
): Promise<AccountingActionResponse<BankReconciliationSession>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    const session = (store.bankReconciliations || []).find(
      (s: BankReconciliationSession) => s.id === sessionId
    )
    if (!session) return { success: false, error: 'Reconciliation session not found.' }

    const user = await getCurrentUser()
    const now = new Date().toISOString()

    // Period-lock enforcement
    const settingsRes = await getCompanySettings()
    if (settingsRes.success && settingsRes.data?.closed_through_date) {
      if (session.reconciliation_date <= settingsRes.data.closed_through_date) {
        if (newStatus === 'In_Progress' && session.status !== 'In_Progress') {
          return {
            success: false,
            error: `Period is closed through ${settingsRes.data.closed_through_date}. Cannot reopen reconciliation without period unlock.`,
          }
        }
      }
    }

    if (newStatus === 'In_Progress' && (session.status === 'Approved' || session.status === 'Locked')) {
      if (!reopeningReason || reopeningReason.trim().length < 5) {
        return {
          success: false,
          error: 'A mandatory reason of at least 5 characters is required to reopen an approved or locked reconciliation.',
        }
      }
      session.reopened_by = user?.id || null
      session.reopened_at = now
      session.reopening_reason = reopeningReason.trim()
    }

    if (newStatus === 'Approved') {
      session.approved_by = user?.id || null
      session.approved_at = now
    }

    if (newStatus === 'Locked') {
      session.locked_at = now
    }

    const previousStatus = session.status
    session.status = newStatus
    session.updated_at = now

    const auditLog: BankReconciliationAuditLog = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      reconciliation_id: sessionId,
      action: `STATUS_${newStatus.toUpperCase()}`,
      performed_by: user?.id || null,
      performed_by_name: user?.employee_name || user?.email || 'System User',
      details: {
        fromStatus: previousStatus,
        toStatus: newStatus,
        reopeningReason: reopeningReason || null,
      },
      created_at: now,
    }
    store.reconciliationAuditLogs = [auditLog, ...(store.reconciliationAuditLogs || [])]

    writeStoreData(store)
    safeRevalidatePath('/accounting/bank-reconciliation')

    return { success: true, data: session }
  } catch (err: any) {
    console.error('[updateReconciliationStatusAction] Error:', err)
    return { success: false, error: err.message || 'Failed to update reconciliation status.' }
  }
}

// ==========================================
// 17. Historical Discrepancy Investigation Action
// ==========================================
export async function investigateHistoricalDiscrepancyAction(
  bankAccountId: string
): Promise<AccountingActionResponse<HistoricalDiscrepancyInvestigationReport>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const store = readStoreData()
    const bank = (store.bankAccounts || []).find((b: BankAccount) => b.id === bankAccountId)
    if (!bank) return { success: false, error: 'Bank account not found.' }

    // Find GL Account
    const glAcc = (store.ledgerAccounts || []).find(
      (la: LedgerAccount) =>
        la.account_name.toLowerCase() === bank.account_name.toLowerCase() ||
        (bank.bank_name && la.account_name.toLowerCase().includes(bank.bank_name.toLowerCase()))
    )

    const glBal = glAcc ? glAcc.current_balance : 0
    const bankBal = bank.current_balance || 0
    const totalVariance = bankBal - glBal

    // Scan income & expenses for direct balance mutations
    const missingPostings: any[] = []
    const duplicateMap: Record<string, any[]> = {}

    // Track income
    ;(store.income || []).forEach((inc: any) => {
      if (inc.bank_account_id === bankAccountId) {
        const ref = inc.payment_reference || inc.income_number
        if (ref) {
          duplicateMap[ref] = duplicateMap[ref] || []
          duplicateMap[ref].push(inc)
        }
      }
    })

    // Track expenses
    ;(store.expenses || []).forEach((exp: any) => {
      if (exp.bank_account_id === bankAccountId) {
        const ref = exp.payment_reference || exp.expense_number
        if (ref) {
          duplicateMap[ref] = duplicateMap[ref] || []
          duplicateMap[ref].push(exp)
        }
      }
    })

    const duplicates: any[] = []
    Object.keys(duplicateMap).forEach((k) => {
      if (duplicateMap[k].length > 1) {
        const total = duplicateMap[k].reduce((s, e) => s + (e.amount || 0), 0)
        duplicates.push({
          key: k,
          count: duplicateMap[k].length,
          totalAmount: total,
          sampleDesc: duplicateMap[k][0].description || duplicateMap[k][0].category,
        })
      }
    })

    const recommendations: string[] = [
      `Historical bank balance drift between Bank Account table (₹${bankBal.toLocaleString('en-IN')}) and General Ledger (₹${glBal.toLocaleString('en-IN')}) is ₹${Math.abs(totalVariance).toLocaleString('en-IN')}.`,
      'Do not perform direct SQL balance overwrites; preserve existing accounting audit trails.',
      'Reconcile historical opening balance records via formal adjustment journal voucher rather than manual record edits.',
      'Enforce statement import verification before posting bank clearing statuses.',
    ]

    return {
      success: true,
      data: {
        bankAccountId: bank.id,
        bankAccountName: bank.account_name,
        bankRecordBalance: bankBal,
        glAccountCode: glAcc?.account_code || '1020',
        glAccountName: glAcc?.account_name || bank.account_name,
        glCurrentBalance: glBal,
        totalVariance,
        missingLedgerPostings: missingPostings,
        duplicatePostings: duplicates.slice(0, 10),
        directBalanceMutationsCount: (store.income || []).length + (store.expenses || []).length,
        recommendations,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to run discrepancy investigation.' }
  }
}
