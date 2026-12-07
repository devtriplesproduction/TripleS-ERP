'use client'

import React, { useState, useMemo, useTransition } from 'react'
import {
  BankAccount,
  BankStatement,
  BankStatementLine,
  BankReconciliationSession,
  ReconciliationMatch,
  BankReconciliationAuditLog,
  LedgerAccount,
  AccountingCompanySettings,
  BRSSummary,
  HistoricalDiscrepancyInvestigationReport,
  BankAdjustmentType,
  ReconciliationStatus,
} from '@/types/accounting'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dropdown } from '@/components/ui/Dropdown'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
  parseStatementFileAction,
  saveBankStatementAction,
  createReconciliationSessionAction,
  getReconciliationSessionAction,
  getUnreconciledGLTransactionsAction,
  autoMatchTransactionsAction,
  manualMatchTransactionAction,
  unmatchTransactionAction,
  createBankAdjustmentEntryAction,
  calculateBRSSummaryAction,
  updateReconciliationStatusAction,
  investigateHistoricalDiscrepancyAction,
  deleteBankStatementAction,
} from '@/lib/actions/accounting-reconciliation'
import { formatCurrency, cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  CheckCheck,
  Building2,
  FileSpreadsheet,
  Upload,
  RefreshCw,
  Plus,
  Trash2,
  Lock,
  Unlock,
  AlertTriangle,
  FileCheck,
  Search,
  CheckCircle2,
  ArrowRight,
  Filter,
  Download,
  ShieldCheck,
  HelpCircle,
  Eye,
  History,
  TrendingDown,
  TrendingUp,
  SlidersHorizontal,
  FileText,
} from 'lucide-react'

interface BankReconciliationViewProps {
  bankAccounts: BankAccount[]
  initialStatements: BankStatement[]
  initialSessions: BankReconciliationSession[]
  ledgerAccounts: LedgerAccount[]
  companySettings: AccountingCompanySettings | null
}

export function BankReconciliationView({
  bankAccounts,
  initialStatements,
  initialSessions,
  ledgerAccounts,
  companySettings,
}: BankReconciliationViewProps) {
  const [isPending, startTransition] = useTransition()

  // Primary navigation tab
  const [activeTab, setActiveTab] = useState<'dashboard' | 'import' | 'workspace' | 'summary' | 'history' | 'diagnostic'>('dashboard')

  // Selected bank account
  const [selectedBankId, setSelectedBankId] = useState<string>(bankAccounts[0]?.id || '')

  // State collections
  const [statements, setStatements] = useState<BankStatement[]>(initialStatements)
  const [sessions, setSessions] = useState<BankReconciliationSession[]>(initialSessions)

  // Active Session in Workspace
  const [activeSessionId, setActiveSessionId] = useState<string>(initialSessions[0]?.id || '')
  const [sessionDetail, setSessionDetail] = useState<{
    session: BankReconciliationSession
    statementLines: BankStatementLine[]
    matches: ReconciliationMatch[]
    auditLogs: BankReconciliationAuditLog[]
    summary: BRSSummary
  } | null>(null)

  // GL transactions for matching
  const [glTransactions, setGlTransactions] = useState<any[]>([])

  // Tolerance days for auto-match
  const [dateTolerance, setDateTolerance] = useState<number>(3)

  // Workspace filters
  const [stmtSearch, setStmtSearch] = useState('')
  const [stmtFilter, setStmtFilter] = useState<'ALL' | 'UNMATCHED' | 'MATCHED' | 'ADJUSTMENT'>('ALL')
  const [glSearch, setGlSearch] = useState('')
  const [glFilter, setGlFilter] = useState<'ALL' | 'UNMATCHED' | 'MATCHED'>('ALL')

  // Import Tab State
  const [importPreset, setImportPreset] = useState<string>('HDFC')
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importPreview, setImportPreview] = useState<any | null>(null)
  const [customStmtName, setCustomStmtName] = useState('')

  // Modals state
  // Manual Match Modal
  const [isMatchModalOpen, setIsMatchModalOpen] = useState(false)
  const [selectedStmtLineForMatch, setSelectedStmtLineForMatch] = useState<BankStatementLine | null>(null)
  const [selectedGLForMatch, setSelectedGLForMatch] = useState<string | null>(null)

  // Adjustment Modal
  const [isAdjustmentModalOpen, setIsAdjustmentModalOpen] = useState(false)
  const [selectedStmtLineForAdj, setSelectedStmtLineForAdj] = useState<BankStatementLine | null>(null)
  const [adjType, setAdjType] = useState<BankAdjustmentType>('Bank Charges')
  const [adjContraAccount, setAdjContraAccount] = useState<string>(
    ledgerAccounts.find((l) => l.account_code === '5080')?.id || ledgerAccounts[0]?.id || ''
  )
  const [adjDescription, setAdjDescription] = useState('')

  // New Session Modal
  const [isNewSessionModalOpen, setIsNewSessionModalOpen] = useState(false)
  const [newSessionBankId, setNewSessionBankId] = useState(bankAccounts[0]?.id || '')
  const [newSessionStmtId, setNewSessionStmtId] = useState('')
  const [newSessionDate, setNewSessionDate] = useState(new Date().toISOString().split('T')[0])
  const [newSessionNotes, setNewSessionNotes] = useState('')

  // Reopen Modal
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false)
  const [reopenReason, setReopenReason] = useState('')

  // Diagnostic state
  const [diagnosticReport, setDiagnosticReport] = useState<HistoricalDiscrepancyInvestigationReport | null>(null)
  const [isDiagnosticLoading, setIsDiagnosticLoading] = useState(false)

  // Delete Statement Modal
  const [deletingStmtId, setDeletingStmtId] = useState<string | null>(null)

  // Current selected bank account object
  const activeBank = useMemo(
    () => bankAccounts.find((b) => b.id === selectedBankId) || bankAccounts[0],
    [bankAccounts, selectedBankId]
  )

  // Options for common Dropdown components
  const bankAccountOptions = useMemo(
    () =>
      bankAccounts.map((b) => ({
        value: b.id,
        label: `${b.account_name} (${b.bank_name || b.account_type})`,
      })),
    [bankAccounts]
  )

  const presetOptions = useMemo(
    () => [
      { value: 'HDFC', label: 'HDFC Bank (Narration, Chq/Ref, Dr/Cr)' },
      { value: 'Axis', label: 'Axis Bank (Particulars, Chq No, Dr/Cr)' },
      { value: 'ICICI', label: 'ICICI Bank (Remarks, Cheque/Ref, Dr/Cr)' },
      { value: 'SBI', label: 'State Bank of India (Txn Date, Ref/Chq, Dr/Cr)' },
      { value: 'Generic', label: 'Generic Format (Auto-detect columns)' },
    ],
    []
  )

  const sessionOptions = useMemo(
    () =>
      sessions.map((s) => ({
        value: s.id,
        label: `${s.reconciliation_number} (${s.reconciliation_date}) - ${s.status}`,
      })),
    [sessions]
  )

  const toleranceOptions = useMemo(
    () => [
      { value: '1', label: '±1 Day' },
      { value: '3', label: '±3 Days' },
      { value: '7', label: '±7 Days' },
    ],
    []
  )

  const stmtFilterOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Lines' },
      { value: 'UNMATCHED', label: 'Unmatched Only' },
      { value: 'MATCHED', label: 'Matched Only' },
      { value: 'ADJUSTMENT', label: 'Adjustments' },
    ],
    []
  )

  const glFilterOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Entries' },
      { value: 'UNMATCHED', label: 'Unmatched Only' },
      { value: 'MATCHED', label: 'Matched Only' },
    ],
    []
  )

  const adjTypeOptions = useMemo(
    () => [
      { value: 'Bank Charges', label: 'Bank Charges & Processing Fees' },
      { value: 'Interest Received', label: 'Interest Received' },
      { value: 'TDS Deduction', label: 'TDS Deduction on Interest' },
      { value: 'Direct Customer Deposit', label: 'Direct Customer Deposit' },
      { value: 'ECS/NACH Payment', label: 'ECS / NACH Automated Debit' },
      { value: 'Other Adjustment', label: 'Other Bank Adjustment' },
    ],
    []
  )

  const contraAccountOptions = useMemo(
    () =>
      ledgerAccounts.map((la) => ({
        value: la.id,
        label: `${la.account_code} - ${la.account_name} (${la.account_type})`,
      })),
    [ledgerAccounts]
  )

  const newSessionStmtOptions = useMemo(() => {
    const matchingStmts = statements.filter((s) => s.bank_account_id === newSessionBankId)
    return [
      { value: 'NONE', label: 'No linked statement (reconcile manually)' },
      ...matchingStmts.map((s) => ({
        value: s.id,
        label: `${s.statement_name} (${s.statement_start_date} to ${s.statement_end_date})`,
      })),
    ]
  }, [statements, newSessionBankId])

  // Load session detail whenever activeSessionId changes or tab changes to workspace/summary
  const loadSession = async (sessionId: string) => {
    if (!sessionId) return
    startTransition(async () => {
      const res = await getReconciliationSessionAction(sessionId)
      if (res.success && res.data) {
        setSessionDetail(res.data)
        // Load GL transactions
        const glRes = await getUnreconciledGLTransactionsAction(
          res.data.session.bank_account_id,
          res.data.session.reconciliation_date
        )
        if (glRes.success && glRes.data) {
          setGlTransactions(glRes.data)
        }
      } else {
        toast.error(res.error || 'Failed to load reconciliation session.')
      }
    })
  }

  // Handle file selection in Import tab
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImportFile(file)

    const formData = new FormData()
    formData.append('file', file)

    startTransition(async () => {
      toast.loading('Analyzing bank statement file...', { id: 'parse-toast' })
      const res = await parseStatementFileAction(formData, selectedBankId, importPreset)
      toast.dismiss('parse-toast')
      if (res.success && res.data) {
        setImportPreview(res.data)
        setCustomStmtName(
          `${importPreset} Statement (${res.data.startDate} to ${res.data.endDate})`
        )
        toast.success(`Parsed ${res.data.totalLines} transaction lines successfully.`)
      } else {
        toast.error(res.error || 'Failed to parse statement.')
        setImportPreview(null)
      }
    })
  }

  // Confirm Import Statement
  const handleConfirmImport = async () => {
    if (!importPreview || !importFile) return

    startTransition(async () => {
      const res = await saveBankStatementAction({
        bank_account_id: selectedBankId,
        statement_name: customStmtName,
        file_name: importFile.name,
        file_hash: importPreview.fileHash,
        statement_start_date: importPreview.startDate,
        statement_end_date: importPreview.endDate,
        opening_balance: importPreview.openingBalance,
        closing_balance: importPreview.closingBalance,
        total_deposits: importPreview.totalDeposits,
        total_withdrawals: importPreview.totalWithdrawals,
        lines: importPreview.previewLines,
      })

      if (res.success && res.data) {
        toast.success('Bank statement saved and registered successfully.')
        setStatements((prev) => [res.data!, ...prev])
        setImportFile(null)
        setImportPreview(null)
        setActiveTab('dashboard')
      } else {
        toast.error(res.error || 'Failed to save bank statement.')
      }
    })
  }

  // Delete statement
  const handleDeleteStatement = async (id: string) => {
    startTransition(async () => {
      const res = await deleteBankStatementAction(id)
      if (res.success) {
        toast.success('Statement deleted.')
        setStatements((prev) => prev.filter((s) => s.id !== id))
        setDeletingStmtId(null)
      } else {
        toast.error(res.error || 'Failed to delete statement.')
      }
    })
  }

  // Start new reconciliation session
  const handleCreateSession = async () => {
    startTransition(async () => {
      const res = await createReconciliationSessionAction({
        bank_account_id: newSessionBankId,
        statement_id: newSessionStmtId || undefined,
        reconciliation_date: newSessionDate,
        notes: newSessionNotes,
      })

      if (res.success && res.data) {
        toast.success(`Reconciliation session ${res.data.reconciliation_number} initiated.`)
        setSessions((prev) => [res.data!, ...prev])
        setActiveSessionId(res.data.id)
        setIsNewSessionModalOpen(false)
        await loadSession(res.data.id)
        setActiveTab('workspace')
      } else {
        toast.error(res.error || 'Failed to create reconciliation session.')
      }
    })
  }

  // Run auto-matching
  const handleAutoMatch = async () => {
    if (!activeSessionId) return
    startTransition(async () => {
      toast.loading('Running 3-tier matching engine...', { id: 'match-toast' })
      const res = await autoMatchTransactionsAction(activeSessionId, dateTolerance)
      toast.dismiss('match-toast')
      if (res.success && res.data) {
        toast.success(
          `Matched ${res.data.matchedCount} transactions (${res.data.exactMatches} exact, ${res.data.suggestedMatches} suggested).`
        )
        await loadSession(activeSessionId)
      } else {
        toast.error(res.error || 'Auto-matching engine failed.')
      }
    })
  }

  // Open Manual Match Modal
  const handleOpenManualMatch = (stmtLine: BankStatementLine) => {
    setSelectedStmtLineForMatch(stmtLine)
    setSelectedGLForMatch(null)
    setIsMatchModalOpen(true)
  }

  // Confirm Manual Match
  const handleConfirmManualMatch = async () => {
    if (!selectedStmtLineForMatch || !selectedGLForMatch || !activeSessionId) return
    const lineAmt =
      selectedStmtLineForMatch.deposit_amount > 0
        ? selectedStmtLineForMatch.deposit_amount
        : selectedStmtLineForMatch.withdrawal_amount

    startTransition(async () => {
      const res = await manualMatchTransactionAction({
        reconciliation_id: activeSessionId,
        statement_line_id: selectedStmtLineForMatch.id,
        ledger_transaction_id: selectedGLForMatch,
        matched_amount: lineAmt,
      })

      if (res.success) {
        toast.success('Transaction matched successfully.')
        setIsMatchModalOpen(false)
        await loadSession(activeSessionId)
      } else {
        toast.error(res.error || 'Failed to match transaction.')
      }
    })
  }

  // Unmatch a transaction
  const handleUnmatch = async (stmtLineId: string) => {
    if (!sessionDetail) return
    const match = sessionDetail.matches.find((m) => m.statement_line_id === stmtLineId)
    if (!match) return

    startTransition(async () => {
      const res = await unmatchTransactionAction(match.id)
      if (res.success) {
        toast.success('Transaction un-matched.')
        await loadSession(activeSessionId)
      } else {
        toast.error(res.error || 'Failed to unmatch.')
      }
    })
  }

  // Open Adjustment Modal
  const handleOpenAdjustment = (stmtLine: BankStatementLine) => {
    setSelectedStmtLineForAdj(stmtLine)
    setAdjDescription(stmtLine.description)
    // auto-detect adjustment type from description
    const desc = stmtLine.description.toLowerCase()
    if (desc.includes('charge') || desc.includes('fee') || desc.includes('chg') || desc.includes('gst')) {
      setAdjType('Bank Charges')
      const feeAcc = ledgerAccounts.find((l) => l.account_code === '5080')
      if (feeAcc) setAdjContraAccount(feeAcc.id)
    } else if (desc.includes('interest') || desc.includes('int.')) {
      setAdjType('Interest Received')
      const intAcc = ledgerAccounts.find((l) => l.account_code === '4080')
      if (intAcc) setAdjContraAccount(intAcc.id)
    } else if (desc.includes('tds')) {
      setAdjType('TDS Deduction')
    } else if (desc.includes('ecs') || desc.includes('nach')) {
      setAdjType('ECS/NACH Payment')
    }
    setIsAdjustmentModalOpen(true)
  }

  // Confirm Adjustment Post
  const handleConfirmAdjustment = async () => {
    if (!selectedStmtLineForAdj || !activeSessionId) return
    const amount =
      selectedStmtLineForAdj.deposit_amount > 0
        ? selectedStmtLineForAdj.deposit_amount
        : selectedStmtLineForAdj.withdrawal_amount
    const contraObj = ledgerAccounts.find((l) => l.id === adjContraAccount)

    startTransition(async () => {
      const res = await createBankAdjustmentEntryAction({
        reconciliation_id: activeSessionId,
        statement_line_id: selectedStmtLineForAdj.id,
        adjustment_type: adjType,
        amount,
        contra_account_id: adjContraAccount,
        contra_account_name: contraObj?.account_name || 'Contra Account',
        description: adjDescription || selectedStmtLineForAdj.description,
        entry_date: selectedStmtLineForAdj.transaction_date,
        reference_number: selectedStmtLineForAdj.reference_number || undefined,
      })

      if (res.success) {
        toast.success(`Bank adjustment posted and double-entry created.`)
        setIsAdjustmentModalOpen(false)
        await loadSession(activeSessionId)
      } else {
        toast.error(res.error || 'Failed to post adjustment.')
      }
    })
  }

  // Recalculate BRS
  const handleRecalculateBRS = async () => {
    if (!activeSessionId) return
    startTransition(async () => {
      const res = await calculateBRSSummaryAction(activeSessionId)
      if (res.success) {
        toast.success('BRS recalculation updated.')
        await loadSession(activeSessionId)
      } else {
        toast.error(res.error || 'Failed to recalculate.')
      }
    })
  }

  // Change Reconciliation Status (Approve / Lock)
  const handleChangeStatus = async (newStatus: ReconciliationStatus) => {
    if (!activeSessionId) return
    startTransition(async () => {
      const res = await updateReconciliationStatusAction(activeSessionId, newStatus)
      if (res.success) {
        toast.success(`Reconciliation marked as ${newStatus}.`)
        setSessions((prev) =>
          prev.map((s) => (s.id === activeSessionId ? { ...s, status: newStatus } : s))
        )
        await loadSession(activeSessionId)
      } else {
        toast.error(res.error || 'Failed to update status.')
      }
    })
  }

  // Reopen session with reason
  const handleConfirmReopen = async () => {
    if (!activeSessionId || reopenReason.trim().length < 5) {
      toast.error('A reason of at least 5 characters is required.')
      return
    }
    startTransition(async () => {
      const res = await updateReconciliationStatusAction(activeSessionId, 'In_Progress', reopenReason)
      if (res.success) {
        toast.success('Reconciliation session reopened for editing.')
        setIsReopenModalOpen(false)
        setReopenReason('')
        setSessions((prev) =>
          prev.map((s) => (s.id === activeSessionId ? { ...s, status: 'In_Progress' } : s))
        )
        await loadSession(activeSessionId)
      } else {
        toast.error(res.error || 'Failed to reopen session.')
      }
    })
  }

  // Run Historical Discrepancy Investigation
  const handleRunDiagnostic = async () => {
    setIsDiagnosticLoading(true)
    const res = await investigateHistoricalDiscrepancyAction(selectedBankId)
    setIsDiagnosticLoading(false)
    if (res.success && res.data) {
      setDiagnosticReport(res.data)
      setActiveTab('diagnostic')
    } else {
      toast.error(res.error || 'Failed to run diagnostic scan.')
    }
  }

  // Export BRS to PDF
  const handleExportPDF = async () => {
    if (!sessionDetail) return
    const { session, summary } = sessionDetail
    const { jsPDF } = await import('jspdf')
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

    // Header
    doc.setFontSize(16)
    doc.setFont('helvetica', 'bold')
    doc.text('Triple S Production — Bank Reconciliation Statement (BRS)', 14, 20)

    doc.setFontSize(10)
    doc.setFont('helvetica', 'normal')
    doc.text(`Bank Account: ${activeBank?.account_name || 'Bank Account'} (${activeBank?.bank_name})`, 14, 28)
    doc.text(`Account Number: ${activeBank?.account_number || '—'}`, 14, 34)
    doc.text(`Reconciliation Date: ${session.reconciliation_date}`, 14, 40)
    doc.text(`Session Number: ${session.reconciliation_number} | Status: ${session.status}`, 14, 46)

    doc.setLineWidth(0.5)
    doc.line(14, 50, 196, 50)

    // BRS Calculations Table
    let y = 60
    doc.setFontSize(11)
    doc.setFont('helvetica', 'bold')
    doc.text('PART A: BANK STATEMENT BALANCE RECONCILIATION', 14, y)

    y += 8
    doc.setFontSize(10)
    doc.setFont('helvetica', 'normal')
    doc.text('1. Balance as per Bank Statement (Closing)', 20, y)
    doc.text(formatCurrency(summary.statementClosingBalance), 160, y, { align: 'right' })

    y += 7
    doc.text(`2. ADD: Deposits in Transit (${summary.unclearedDepositItems.length} items)`, 20, y)
    doc.text(`+ ${formatCurrency(summary.depositsInTransit)}`, 160, y, { align: 'right' })

    y += 7
    doc.text(`3. LESS: Outstanding Cheques / Outflows (${summary.outstandingChequeItems.length} items)`, 20, y)
    doc.text(`- ${formatCurrency(summary.outstandingCheques)}`, 160, y, { align: 'right' })

    y += 9
    doc.setFont('helvetica', 'bold')
    doc.text('ADJUSTED BANK BALANCE:', 20, y)
    doc.text(formatCurrency(summary.adjustedBankBalance), 160, y, { align: 'right' })

    y += 14
    doc.line(14, y - 2, 196, y - 2)
    doc.text('PART B: GENERAL LEDGER BOOK BALANCE RECONCILIATION', 14, y + 4)

    y += 12
    doc.setFont('helvetica', 'normal')
    doc.text('1. Balance as per General Ledger (Book Balance)', 20, y)
    doc.text(formatCurrency(summary.glBookBalance), 160, y, { align: 'right' })

    y += 7
    doc.text('2. ADD: Unrecorded Bank Credits (Interest / Collections)', 20, y)
    doc.text(`+ ${formatCurrency(summary.unrecordedCredits)}`, 160, y, { align: 'right' })

    y += 7
    doc.text('3. LESS: Unrecorded Bank Debits (Charges / Auto-Debits)', 20, y)
    doc.text(`- ${formatCurrency(summary.unrecordedDebits)}`, 160, y, { align: 'right' })

    y += 9
    doc.setFont('helvetica', 'bold')
    doc.text('ADJUSTED BOOK BALANCE:', 20, y)
    doc.text(formatCurrency(summary.adjustedBookBalance), 160, y, { align: 'right' })

    y += 14
    doc.line(14, y - 2, 196, y - 2)
    doc.setFontSize(12)
    doc.text('NET RECONCILIATION DIFFERENCE (VARIANCE):', 20, y + 5)
    doc.text(formatCurrency(summary.reconciliationDifference), 160, y + 5, { align: 'right' })

    y += 20
    doc.setFontSize(10)
    doc.setFont('helvetica', 'italic')
    if (summary.isReconciled) {
      doc.text('✓ STATUS: RECONCILED. No variance between adjusted bank and book balances.', 14, y)
    } else {
      doc.text(`! STATUS: VARIANCE PRESENT. Unadjusted difference of ${formatCurrency(summary.reconciliationDifference)}.`, 14, y)
    }

    // Signatures
    y += 25
    doc.setFont('helvetica', 'normal')
    doc.text('Prepared By: ___________________________', 14, y)
    doc.text('Approved By: ___________________________', 110, y)
    doc.text(`Generated on: ${new Date().toLocaleString('en-IN')}`, 14, y + 10)

    doc.save(`BRS_${session.reconciliation_number}_${session.reconciliation_date}.pdf`)
    toast.success('BRS PDF report downloaded.')
  }

  // Export to Excel / CSV
  const handleExportExcel = async () => {
    if (!sessionDetail) return
    const { session, statementLines, matches, summary } = sessionDetail
    const XLSX = await import('xlsx')

    const wb = XLSX.utils.book_new()

    // Sheet 1: Summary
    const summaryData = [
      ['Triple S Production - Bank Reconciliation Statement'],
      ['Session Number', session.reconciliation_number],
      ['Bank Account', activeBank?.account_name || 'Bank'],
      ['Reconciliation Date', session.reconciliation_date],
      ['Status', session.status],
      [''],
      ['Line Item', 'Amount (INR)'],
      ['Statement Closing Balance', summary.statementClosingBalance],
      ['(+) Deposits in Transit', summary.depositsInTransit],
      ['(-) Outstanding Cheques', summary.outstandingCheques],
      ['(=) Adjusted Bank Balance', summary.adjustedBankBalance],
      [''],
      ['GL Book Balance', summary.glBookBalance],
      ['(+) Unrecorded Bank Credits', summary.unrecordedCredits],
      ['(-) Unrecorded Bank Debits', summary.unrecordedDebits],
      ['(=) Adjusted Book Balance', summary.adjustedBookBalance],
      [''],
      ['Reconciliation Difference', summary.reconciliationDifference],
      ['Status', summary.isReconciled ? 'RECONCILED' : 'DISCREPANCY'],
    ]
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryData)
    XLSX.utils.book_append_sheet(wb, wsSummary, 'BRS Summary')

    // Sheet 2: Statement Lines
    const linesData = statementLines.map((l) => ({
      'Line #': l.line_number,
      Date: l.transaction_date,
      Description: l.description,
      Reference: l.reference_number || '',
      Withdrawal: l.withdrawal_amount,
      Deposit: l.deposit_amount,
      Balance: l.running_balance || '',
      Status: l.is_reconciled ? 'Reconciled' : 'Unreconciled',
      'Matched Amount': l.matched_amount,
    }))
    const wsLines = XLSX.utils.json_to_sheet(linesData)
    XLSX.utils.book_append_sheet(wb, wsLines, 'Statement Lines')

    // Sheet 3: Outstanding Cheques
    const wsCheques = XLSX.utils.json_to_sheet(summary.outstandingChequeItems)
    XLSX.utils.book_append_sheet(wb, wsCheques, 'Outstanding Cheques')

    // Sheet 4: Deposits in Transit
    const wsDeposits = XLSX.utils.json_to_sheet(summary.unclearedDepositItems)
    XLSX.utils.book_append_sheet(wb, wsDeposits, 'Deposits in Transit')

    XLSX.writeFile(wb, `Reconciliation_${session.reconciliation_number}.xlsx`)
    toast.success('Reconciliation workbook exported to Excel.')
  }

  // Filtered statement lines
  const filteredStmtLines = useMemo(() => {
    if (!sessionDetail) return []
    return sessionDetail.statementLines.filter((l) => {
      const matchSearch =
        !stmtSearch ||
        l.description.toLowerCase().includes(stmtSearch.toLowerCase()) ||
        (l.reference_number && l.reference_number.toLowerCase().includes(stmtSearch.toLowerCase()))
      if (!matchSearch) return false

      if (stmtFilter === 'UNMATCHED') return !l.is_reconciled
      if (stmtFilter === 'MATCHED') return l.is_reconciled && !l.adjustment_journal_entry_id
      if (stmtFilter === 'ADJUSTMENT') return !!l.adjustment_journal_entry_id
      return true
    })
  }, [sessionDetail, stmtSearch, stmtFilter])

  // Filtered GL lines
  const filteredGLLines = useMemo(() => {
    return glTransactions.filter((g) => {
      const matchSearch =
        !glSearch ||
        g.description.toLowerCase().includes(glSearch.toLowerCase()) ||
        g.reference.toLowerCase().includes(glSearch.toLowerCase())
      if (!matchSearch) return false

      if (glFilter === 'UNMATCHED') return !g.isMatched
      if (glFilter === 'MATCHED') return g.isMatched
      return true
    })
  }, [glTransactions, glSearch, glFilter])

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-12">
      <PageHeader
        title="Bank Reconciliation (BRS)"
        subtitle="Reconcile bank statements with ledger accounts"
        icon={CheckCheck}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRunDiagnostic}
              disabled={isPending || isDiagnosticLoading}
              className="text-xs h-8"
              title="Forensic Diagnostic of Historical Variance"
            >
              <History className="w-3.5 h-3.5 mr-1 text-amber-500" />
              Historical Diagnostic
            </Button>
            <Button
              size="sm"
              onClick={() => setIsNewSessionModalOpen(true)}
              className="text-xs h-8 font-semibold"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              New BRS Session
            </Button>
          </div>
        }
      />

      {/* Main Tabs Navigation */}
      <Tabs
        value={activeTab}
        onValueChange={(val: any) => {
          setActiveTab(val)
          if ((val === 'workspace' || val === 'summary' || val === 'history') && activeSessionId && !sessionDetail) {
            loadSession(activeSessionId)
          }
        }}
        className="w-full"
      >
        <TabsList className="grid grid-cols-2 sm:grid-cols-6 h-9 w-full bg-muted/60 p-0.5 rounded-lg border border-border/50 text-xs">
          <TabsTrigger value="dashboard" className="text-xs py-1">Dashboard</TabsTrigger>
          <TabsTrigger value="import" className="text-xs py-1">Statement Import</TabsTrigger>
          <TabsTrigger value="workspace" className="text-xs py-1">Matching Workspace</TabsTrigger>
          <TabsTrigger value="summary" className="text-xs py-1">BRS Summary</TabsTrigger>
          <TabsTrigger value="history" className="text-xs py-1">Audit Trail</TabsTrigger>
          <TabsTrigger value="diagnostic" className="text-xs py-1">Investigation</TabsTrigger>
        </TabsList>

        {/* ========================================================================= */}
        {/* TAB 1: DASHBOARD OVERVIEW                                                */}
        {/* ========================================================================= */}
        <TabsContent value="dashboard" className="space-y-4 pt-2">
          {/* Top Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <Card className="rounded-xl border border-border bg-card shadow-xs p-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                Active Bank Accounts
              </span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-lg font-bold font-mono text-foreground">
                  {bankAccounts.filter((b) => b.status === 'Active').length}
                </span>
                <Building2 className="w-4 h-4 text-primary/70" />
              </div>
              <p className="text-[10px] text-muted-foreground mt-0.5">Corporate accounts configured</p>
            </Card>

            <Card className="rounded-xl border border-border bg-card shadow-xs p-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                Statements Ingested
              </span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-lg font-bold font-mono text-foreground">
                  {statements.length}
                </span>
                <FileSpreadsheet className="w-4 h-4 text-emerald-500/70" />
              </div>
              <p className="text-[10px] text-muted-foreground mt-0.5">CSV / Excel files processed</p>
            </Card>

            <Card className="rounded-xl border border-border bg-card shadow-xs p-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                Reconciliation Sessions
              </span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-lg font-bold font-mono text-foreground">
                  {sessions.length}
                </span>
                <CheckCheck className="w-4 h-4 text-blue-500/70" />
              </div>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {sessions.filter((s) => s.status === 'Approved' || s.status === 'Locked').length} approved
              </p>
            </Card>

            <Card className="rounded-xl border border-border bg-card shadow-xs p-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                Total Liquid Reserves
              </span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-base font-bold font-mono text-foreground">
                  {formatCurrency(
                    bankAccounts
                      .filter((b) => b.status === 'Active')
                      .reduce((sum, b) => sum + (b.current_balance || 0), 0)
                  )}
                </span>
                <ShieldCheck className="w-4 h-4 text-amber-500/70" />
              </div>
              <p className="text-[10px] text-muted-foreground mt-0.5">Across active bank accounts</p>
            </Card>
          </div>

          {/* Quick Bank Accounts Picker */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {bankAccounts.map((b) => (
              <Card
                key={b.id}
                onClick={() => setSelectedBankId(b.id)}
                className={cn(
                  'rounded-xl border p-3 cursor-pointer transition-all',
                  selectedBankId === b.id
                    ? 'border-primary ring-1 ring-primary/30 bg-primary/5'
                    : 'border-border hover:border-foreground/30 bg-card'
                )}
              >
                <div className="flex items-start justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{b.account_name}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{b.bank_name} · {b.account_type}</p>
                  </div>
                  <Badge variant="outline" className="text-[9px] px-1.5 py-0">
                    {b.status}
                  </Badge>
                </div>
                <div className="mt-2 pt-2 border-t border-border/40 flex items-baseline justify-between">
                  <span className="text-[9px] text-muted-foreground uppercase">Bank Balance</span>
                  <span className="text-xs font-bold font-mono text-foreground">{formatCurrency(b.current_balance)}</span>
                </div>
              </Card>
            ))}
          </div>

          {/* Recent Reconciliation Sessions */}
          <Card className="rounded-xl border border-border bg-card shadow-xs">
            <CardHeader className="p-3 pb-2 border-b border-border/40 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold text-foreground">Reconciliation Sessions</CardTitle>
                <CardDescription className="text-[11px] text-muted-foreground">
                  Active and historical Bank Reconciliation Statements (BRS)
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="xs"
                onClick={() => setIsNewSessionModalOpen(true)}
                className="text-[11px] h-7"
              >
                <Plus className="w-3 h-3 mr-1" />
                Start Reconciliation
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {sessions.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No reconciliation sessions recorded yet. Click &quot;Start Reconciliation&quot; to begin your first session.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="text-[10px] uppercase text-muted-foreground hover:bg-transparent">
                      <TableHead className="h-8">Session #</TableHead>
                      <TableHead className="h-8">Date</TableHead>
                      <TableHead className="h-8">Bank Account</TableHead>
                      <TableHead className="h-8 text-right">Statement Closing</TableHead>
                      <TableHead className="h-8 text-right">GL Book Balance</TableHead>
                      <TableHead className="h-8 text-right">Difference</TableHead>
                      <TableHead className="h-8">Status</TableHead>
                      <TableHead className="h-8 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {sessions.map((s) => {
                      const bank = bankAccounts.find((b) => b.id === s.bank_account_id)
                      return (
                        <TableRow key={s.id} className="hover:bg-muted/40">
                          <TableCell className="font-mono font-medium">{s.reconciliation_number}</TableCell>
                          <TableCell>{s.reconciliation_date}</TableCell>
                          <TableCell className="max-w-[140px] truncate">{bank?.account_name || 'Bank'}</TableCell>
                          <TableCell className="text-right font-mono">{formatCurrency(s.statement_closing_balance)}</TableCell>
                          <TableCell className="text-right font-mono">{formatCurrency(s.gl_book_balance)}</TableCell>
                          <TableCell className="text-right font-mono">
                            <span className={cn(s.unreconciled_difference > 0.05 ? 'text-destructive font-bold' : 'text-emerald-600 dark:text-emerald-400')}>
                              {formatCurrency(s.unreconciled_difference)}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[9px] px-2 py-0.5 rounded-full font-semibold',
                                s.status === 'Approved' || s.status === 'Locked'
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : s.status === 'Completed'
                                    ? 'border-blue-500/40 bg-blue-500/10 text-blue-600'
                                    : 'border-amber-500/40 bg-amber-500/10 text-amber-600'
                              )}
                            >
                              {s.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right space-x-1">
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={async () => {
                                setActiveSessionId(s.id)
                                await loadSession(s.id)
                                setActiveTab('workspace')
                              }}
                              className="text-[10px] h-6 px-2 text-primary hover:bg-primary/10"
                            >
                              Open Workspace <ArrowRight className="w-2.5 h-2.5 ml-1" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* Ingested Statements List */}
          <Card className="rounded-xl border border-border bg-card shadow-xs">
            <CardHeader className="p-3 pb-2 border-b border-border/40 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold text-foreground">Imported Bank Statements</CardTitle>
                <CardDescription className="text-[11px] text-muted-foreground">
                  Original bank e-statements ingested with audit fingerprints
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="xs"
                onClick={() => setActiveTab('import')}
                className="text-[11px] h-7"
              >
                <Upload className="w-3 h-3 mr-1" />
                Upload New Statement
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {statements.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No bank statements uploaded yet. Go to &quot;Statement Import&quot; to upload your HDFC, Axis, ICICI, or SBI file.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="text-[10px] uppercase text-muted-foreground hover:bg-transparent">
                      <TableHead className="h-8">Statement Name</TableHead>
                      <TableHead className="h-8">Date Range</TableHead>
                      <TableHead className="h-8 text-right">Deposits</TableHead>
                      <TableHead className="h-8 text-right">Withdrawals</TableHead>
                      <TableHead className="h-8 text-right">Closing Balance</TableHead>
                      <TableHead className="h-8">Lines</TableHead>
                      <TableHead className="h-8 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {statements.map((stmt) => (
                      <TableRow key={stmt.id} className="hover:bg-muted/40">
                        <TableCell className="font-medium max-w-[200px] truncate">
                          {stmt.statement_name}
                          <span className="block text-[9px] text-muted-foreground font-mono truncate">{stmt.file_name}</span>
                        </TableCell>
                        <TableCell className="text-[11px]">{stmt.statement_start_date} to {stmt.statement_end_date}</TableCell>
                        <TableCell className="text-right font-mono text-emerald-600 dark:text-emerald-400">+{formatCurrency(stmt.total_deposits)}</TableCell>
                        <TableCell className="text-right font-mono text-destructive">-{formatCurrency(stmt.total_withdrawals)}</TableCell>
                        <TableCell className="text-right font-mono font-semibold">{formatCurrency(stmt.closing_balance)}</TableCell>
                        <TableCell className="font-mono text-[11px]">{stmt.line_count} lines</TableCell>
                        <TableCell className="text-right space-x-1">
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => setDeletingStmtId(stmt.id)}
                            className="h-6 w-6 text-muted-foreground hover:text-destructive"
                            title="Delete Statement"
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 2: STATEMENT IMPORT                                                  */}
        {/* ========================================================================= */}
        <TabsContent value="import" className="space-y-4 pt-2">
          <Card className="rounded-xl border border-border bg-card shadow-xs">
            <CardHeader className="p-4 border-b border-border/40">
              <CardTitle className="text-sm font-bold text-foreground flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-primary" />
                Upload & Ingest Bank E-Statement
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Supports official Excel (.xlsx, .xls) and CSV statement formats for Indian banks with automated column detection.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Bank Account Selection */}
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-foreground">Target Bank Account</Label>
                  <Dropdown
                    value={selectedBankId}
                    onChange={(val) => setSelectedBankId(val)}
                    options={bankAccountOptions}
                    placeholder="Select bank account..."
                    buttonClassName="h-9 text-xs bg-background border-input"
                  />
                </div>

                {/* Preset Selector */}
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-foreground">Bank Statement Format Preset</Label>
                  <Dropdown
                    value={importPreset}
                    onChange={(val) => setImportPreset(val)}
                    options={presetOptions}
                    placeholder="Select preset format..."
                    buttonClassName="h-9 text-xs bg-background border-input"
                  />
                </div>

                {/* File Input */}
                <div>
                  <Label className="text-xs font-semibold text-foreground">Select File (.csv, .xlsx, .xls)</Label>
                  <Input
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    onChange={handleFileSelect}
                    className="mt-1 h-9 text-xs file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-[11px] file:bg-primary/10 file:text-primary cursor-pointer"
                  />
                </div>
              </div>

              {/* Parsing Warnings / Duplicate Alert */}
              {importPreview && importPreview.isDuplicateFile && (
                <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Potential Duplicate Warning:</span> A statement file with the identical cryptographic hash or date range and closing balance has already been imported for this account.
                  </div>
                </div>
              )}

              {importPreview && importPreview.warnings?.length > 0 && (
                <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> Arithmetic Discrepancy Warnings:
                  </div>
                  {importPreview.warnings.map((w: string, idx: number) => (
                    <p key={idx} className="text-[11px]">{w}</p>
                  ))}
                </div>
              )}

              {/* Preview Summary */}
              {importPreview && (
                <div className="space-y-3 pt-2 border-t border-border/40">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                    <div className="p-2 rounded-md bg-muted/40 border border-border/50">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold block">Date Range</span>
                      <span className="font-medium text-foreground">{importPreview.startDate} → {importPreview.endDate}</span>
                    </div>
                    <div className="p-2 rounded-md bg-muted/40 border border-border/50">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold block">Opening Balance</span>
                      <span className="font-mono font-medium text-foreground">{formatCurrency(importPreview.openingBalance)}</span>
                    </div>
                    <div className="p-2 rounded-md bg-muted/40 border border-border/50">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold block">Total Deposits</span>
                      <span className="font-mono font-medium text-emerald-600 dark:text-emerald-400">+{formatCurrency(importPreview.totalDeposits)}</span>
                    </div>
                    <div className="p-2 rounded-md bg-muted/40 border border-border/50">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold block">Total Withdrawals</span>
                      <span className="font-mono font-medium text-destructive">-{formatCurrency(importPreview.totalWithdrawals)}</span>
                    </div>
                    <div className="p-2 rounded-md bg-muted/40 border border-border/50">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold block">Closing Balance</span>
                      <span className="font-mono font-bold text-foreground">{formatCurrency(importPreview.closingBalance)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <Label className="text-xs font-semibold text-foreground">Statement Name in ERP</Label>
                      <Input
                        value={customStmtName}
                        onChange={(e) => setCustomStmtName(e.target.value)}
                        className="mt-1 h-8 text-xs"
                      />
                    </div>
                    <div className="pt-5">
                      <Button
                        onClick={handleConfirmImport}
                        disabled={isPending}
                        className="h-8 text-xs font-semibold px-4"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                        Confirm & Ingest Statement ({importPreview.totalLines} lines)
                      </Button>
                    </div>
                  </div>

                  {/* Sample Lines Table */}
                  <div className="border border-border/50 rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="text-[10px] uppercase text-muted-foreground hover:bg-transparent">
                          <TableHead className="h-7">#</TableHead>
                          <TableHead className="h-7">Date</TableHead>
                          <TableHead className="h-7">Description</TableHead>
                          <TableHead className="h-7">Ref / UTR</TableHead>
                          <TableHead className="h-7 text-right">Withdrawal (Dr)</TableHead>
                          <TableHead className="h-7 text-right">Deposit (Cr)</TableHead>
                          <TableHead className="h-7 text-right">Running Bal</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="text-xs font-mono">
                        {importPreview.previewLines.map((l: any) => (
                          <TableRow key={l.lineNumber} className="hover:bg-muted/30">
                            <TableCell className="text-[10px] text-muted-foreground">{l.lineNumber}</TableCell>
                            <TableCell>{l.transactionDate}</TableCell>
                            <TableCell className="font-sans max-w-[260px] truncate">{l.description}</TableCell>
                            <TableCell className="text-[11px] text-muted-foreground truncate">{l.referenceNumber || '—'}</TableCell>
                            <TableCell className="text-right text-destructive">
                              {l.withdrawalAmount > 0 ? `-${formatCurrency(l.withdrawalAmount)}` : '—'}
                            </TableCell>
                            <TableCell className="text-right text-emerald-600 dark:text-emerald-400">
                              {l.depositAmount > 0 ? `+${formatCurrency(l.depositAmount)}` : '—'}
                            </TableCell>
                            <TableCell className="text-right font-semibold">
                              {l.runningBalance !== null ? formatCurrency(l.runningBalance) : '—'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 3: RECONCILIATION MATCHING WORKSPACE                                 */}
        {/* ========================================================================= */}
        <TabsContent value="workspace" className="space-y-4 pt-2">
          {/* Active Session Info Bar */}
          <Card className="rounded-xl border border-border bg-card shadow-xs p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div>
                  <span className="text-[10px] font-semibold uppercase text-muted-foreground block mb-0.5">Session</span>
                  <Dropdown
                    value={activeSessionId}
                    onChange={async (val) => {
                      setActiveSessionId(val)
                      await loadSession(val)
                    }}
                    options={sessionOptions}
                    placeholder="Select session..."
                    className="w-[280px]"
                    buttonClassName="h-8 text-xs font-bold bg-background border-input"
                  />
                </div>

                {sessionDetail && (
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-muted-foreground block">Status</span>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] px-2 py-0.5 rounded-full font-semibold mt-0.5',
                        sessionDetail.session.status === 'Approved' || sessionDetail.session.status === 'Locked'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : sessionDetail.session.status === 'Completed'
                            ? 'border-blue-500/40 bg-blue-500/10 text-blue-600'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-600'
                      )}
                    >
                      {sessionDetail.session.status}
                    </Badge>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1.5 bg-muted/40 p-1 rounded-md border border-border/50">
                  <span className="text-[10px] text-muted-foreground px-1">Tolerance:</span>
                  <Dropdown
                    value={String(dateTolerance)}
                    onChange={(val) => setDateTolerance(Number(val))}
                    options={toleranceOptions}
                    className="w-24"
                    buttonClassName="h-6 text-[10px] py-0 px-2 bg-background border-input"
                  />
                  <Button
                    size="xs"
                    onClick={handleAutoMatch}
                    disabled={isPending || sessionDetail?.session.status === 'Approved' || sessionDetail?.session.status === 'Locked'}
                    className="h-6 text-[10px] font-semibold px-2"
                  >
                    <CheckCheck className="w-3 h-3 mr-1" />
                    Run Auto-Match
                  </Button>
                </div>

                <Button
                  variant="outline"
                  size="xs"
                  onClick={handleRecalculateBRS}
                  disabled={isPending}
                  className="h-7 text-xs"
                  title="Recalculate BRS Totals"
                >
                  <RefreshCw className="w-3 h-3 mr-1" />
                  Recalculate
                </Button>

                {sessionDetail?.session.status === 'In_Progress' && (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => handleChangeStatus('Completed')}
                    disabled={isPending}
                    className="h-7 text-xs border-blue-500/40 text-blue-600 hover:bg-blue-500/10"
                  >
                    Mark Completed
                  </Button>
                )}

                {sessionDetail?.session.status === 'Completed' && (
                  <Button
                    size="xs"
                    onClick={() => handleChangeStatus('Approved')}
                    disabled={isPending}
                    className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <ShieldCheck className="w-3 h-3 mr-1" />
                    Approve & Lock
                  </Button>
                )}

                {(sessionDetail?.session.status === 'Approved' || sessionDetail?.session.status === 'Locked') && (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => setIsReopenModalOpen(true)}
                    className="h-7 text-xs text-amber-600 border-amber-500/40 hover:bg-amber-500/10"
                  >
                    <Unlock className="w-3 h-3 mr-1" />
                    Reopen Session
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {/* Split Panel Workbench */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left Panel: Bank Statement Lines */}
            <Card className="rounded-xl border border-border bg-card shadow-xs flex flex-col h-[650px]">
              <CardHeader className="p-3 pb-2 border-b border-border/40 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-primary" />
                    <CardTitle className="text-xs font-bold text-foreground">
                      Bank Statement Transactions
                    </CardTitle>
                  </div>
                  <Badge variant="outline" className="text-[10px] font-mono">
                    {sessionDetail?.statementLines.filter((l) => l.is_reconciled).length || 0} /{' '}
                    {sessionDetail?.statementLines.length || 0} Reconciled
                  </Badge>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2 top-2" />
                    <Input
                      placeholder="Search statement lines..."
                      value={stmtSearch}
                      onChange={(e) => setStmtSearch(e.target.value)}
                      className="pl-7 h-7 text-xs"
                    />
                  </div>
                  <Dropdown
                    value={stmtFilter}
                    onChange={(val: any) => setStmtFilter(val)}
                    options={stmtFilterOptions}
                    className="w-36"
                    buttonClassName="h-7 text-[11px] py-0 px-2 bg-background border-input"
                  />
                </div>
              </CardHeader>

              <CardContent className="p-0 flex-1 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="text-[10px] uppercase text-muted-foreground hover:bg-transparent">
                      <TableHead className="h-7">Date</TableHead>
                      <TableHead className="h-7">Description</TableHead>
                      <TableHead className="h-7 text-right">Amount</TableHead>
                      <TableHead className="h-7">Status</TableHead>
                      <TableHead className="h-7 text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {filteredStmtLines.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                          No statement lines match the selected filters.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredStmtLines.map((l) => {
                        const isDep = l.deposit_amount > 0
                        const amt = isDep ? l.deposit_amount : l.withdrawal_amount
                        return (
                          <TableRow key={l.id} className="hover:bg-muted/30">
                            <TableCell className="font-mono text-[10px] whitespace-nowrap">{l.transaction_date}</TableCell>
                            <TableCell className="max-w-[170px]">
                              <p className="truncate font-medium">{l.description}</p>
                              {l.reference_number && (
                                <span className="text-[9px] text-muted-foreground font-mono truncate block">
                                  Ref: {l.reference_number}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right font-mono font-medium whitespace-nowrap">
                              <span className={isDep ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}>
                                {isDep ? `+${formatCurrency(amt)}` : `-${formatCurrency(amt)}`}
                              </span>
                            </TableCell>
                            <TableCell>
                              {l.is_reconciled ? (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'text-[9px] px-1.5 py-0',
                                    l.adjustment_journal_entry_id
                                      ? 'border-purple-500/40 text-purple-600 bg-purple-500/10'
                                      : 'border-emerald-500/40 text-emerald-600 bg-emerald-500/10'
                                  )}
                                >
                                  {l.adjustment_journal_entry_id ? 'Adjustment' : 'Matched'}
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[9px] px-1.5 py-0 text-muted-foreground">
                                  Unmatched
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right space-x-1 whitespace-nowrap">
                              {!l.is_reconciled ? (
                                <>
                                  <Button
                                    variant="outline"
                                    size="xs"
                                    onClick={() => handleOpenManualMatch(l)}
                                    className="h-5 text-[10px] px-1.5"
                                  >
                                    Match
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="xs"
                                    onClick={() => handleOpenAdjustment(l)}
                                    className="h-5 text-[10px] px-1.5 text-purple-600 hover:bg-purple-500/10"
                                  >
                                    Adjust
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => handleUnmatch(l.id)}
                                  className="h-5 text-[10px] px-1.5 text-muted-foreground hover:text-destructive"
                                >
                                  Unmatch
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        )
                      })
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* Right Panel: ERP General Ledger Transactions */}
            <Card className="rounded-xl border border-border bg-card shadow-xs flex flex-col h-[650px]">
              <CardHeader className="p-3 pb-2 border-b border-border/40 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-emerald-500" />
                    <CardTitle className="text-xs font-bold text-foreground">
                      ERP General Ledger Transactions
                    </CardTitle>
                  </div>
                  <Badge variant="outline" className="text-[10px] font-mono">
                    {glTransactions.filter((g) => g.isMatched).length} / {glTransactions.length} Cleared
                  </Badge>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2 top-2" />
                    <Input
                      placeholder="Search ledger entries..."
                      value={glSearch}
                      onChange={(e) => setGlSearch(e.target.value)}
                      className="pl-7 h-7 text-xs"
                    />
                  </div>
                  <Dropdown
                    value={glFilter}
                    onChange={(val: any) => setGlFilter(val)}
                    options={glFilterOptions}
                    className="w-36"
                    buttonClassName="h-7 text-[11px] py-0 px-2 bg-background border-input"
                  />
                </div>
              </CardHeader>

              <CardContent className="p-0 flex-1 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="text-[10px] uppercase text-muted-foreground hover:bg-transparent">
                      <TableHead className="h-7">Date</TableHead>
                      <TableHead className="h-7">Description & Ref</TableHead>
                      <TableHead className="h-7">Type</TableHead>
                      <TableHead className="h-7 text-right">Amount</TableHead>
                      <TableHead className="h-7">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {filteredGLLines.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                          No GL transactions match the filter.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredGLLines.map((g) => (
                        <TableRow key={g.id} className="hover:bg-muted/30">
                          <TableCell className="font-mono text-[10px] whitespace-nowrap">{g.date}</TableCell>
                          <TableCell className="max-w-[190px]">
                            <p className="truncate font-medium">{g.description}</p>
                            <span className="text-[9px] text-muted-foreground font-mono truncate block">
                              Ref: {g.reference}
                            </span>
                          </TableCell>
                          <TableCell className="text-[10px]">
                            <Badge variant="outline" className="text-[8px] px-1 py-0 uppercase">
                              {g.sourceType}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono font-medium whitespace-nowrap">
                            <span className={g.direction === 'DEBIT' ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}>
                              {g.direction === 'DEBIT' ? `+${formatCurrency(g.amount)}` : `-${formatCurrency(g.amount)}`}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[9px] px-1.5 py-0',
                                g.isMatched
                                  ? 'border-emerald-500/40 text-emerald-600 bg-emerald-500/10'
                                  : 'text-muted-foreground'
                              )}
                            >
                              {g.isMatched ? 'Cleared' : 'Open'}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 4: BRS SUMMARY & REPORT EXPORTS                                      */}
        {/* ========================================================================= */}
        <TabsContent value="summary" className="space-y-4 pt-2">
          {sessionDetail ? (
            <div className="space-y-4">
              {/* Header card with export buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-border bg-card shadow-xs">
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    Bank Reconciliation Statement (BRS) — {sessionDetail.session.reconciliation_number}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    As of {sessionDetail.session.reconciliation_date} · Account: {activeBank?.account_name}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleExportPDF}
                    className="h-8 text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5 text-destructive" />
                    Download BRS (PDF)
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleExportExcel}
                    className="h-8 text-xs font-semibold"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                    Export to Excel
                  </Button>
                </div>
              </div>

              {/* Status Alert Banner */}
              {sessionDetail.summary.isReconciled ? (
                <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider">Perfect Alignment — Fully Reconciled</p>
                      <p className="text-[11px] text-emerald-600/90 dark:text-emerald-400/90">
                        Adjusted Bank Balance and Adjusted Book Balance match exactly with ₹0.00 difference.
                      </p>
                    </div>
                  </div>
                  <Badge className="bg-emerald-600 text-white font-mono text-xs">
                    Variance: ₹0.00
                  </Badge>
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-destructive/40 bg-destructive/10 text-destructive flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider">Unreconciled Variance Detected</p>
                      <p className="text-[11px] text-destructive/90">
                        There is an unexplained variance of {formatCurrency(sessionDetail.summary.reconciliationDifference)} between adjusted bank and book balances.
                      </p>
                    </div>
                  </div>
                  <Badge variant="destructive" className="font-mono text-xs">
                    Variance: {formatCurrency(sessionDetail.summary.reconciliationDifference)}
                  </Badge>
                </div>
              )}

              {/* Two-Column Equation Display */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Bank Statement Calculation */}
                <Card className="rounded-xl border border-border bg-card shadow-xs">
                  <CardHeader className="p-3 pb-2 border-b border-border/40">
                    <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider text-muted-foreground">
                      Bank Statement Adjusted Balance
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-3 space-y-2.5 text-xs">
                    <div className="flex justify-between items-center py-1">
                      <span className="text-muted-foreground">Statement Ending Balance</span>
                      <span className="font-mono font-semibold text-foreground">
                        {formatCurrency(sessionDetail.summary.statementClosingBalance)}
                      </span>
                    </div>

                    <div className="flex justify-between items-center py-1 text-emerald-600 dark:text-emerald-400">
                      <div>
                        <span>(+) Deposits in Transit</span>
                        <span className="text-[10px] text-muted-foreground block">
                          {sessionDetail.summary.unclearedDepositItems.length} client payments uncredited
                        </span>
                      </div>
                      <span className="font-mono font-semibold">
                        +{formatCurrency(sessionDetail.summary.depositsInTransit)}
                      </span>
                    </div>

                    <div className="flex justify-between items-center py-1 text-destructive">
                      <div>
                        <span>(-) Outstanding Cheques</span>
                        <span className="text-[10px] text-muted-foreground block">
                          {sessionDetail.summary.outstandingChequeItems.length} vendor cheques unpresented
                        </span>
                      </div>
                      <span className="font-mono font-semibold">
                        -{formatCurrency(sessionDetail.summary.outstandingCheques)}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-border/60 flex justify-between items-baseline font-bold text-sm">
                      <span className="text-foreground">Adjusted Bank Balance:</span>
                      <span className="font-mono text-primary text-base">
                        {formatCurrency(sessionDetail.summary.adjustedBankBalance)}
                      </span>
                    </div>
                  </CardContent>
                </Card>

                {/* General Ledger Book Calculation */}
                <Card className="rounded-xl border border-border bg-card shadow-xs">
                  <CardHeader className="p-3 pb-2 border-b border-border/40">
                    <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider text-muted-foreground">
                      General Ledger Adjusted Balance
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-3 space-y-2.5 text-xs">
                    <div className="flex justify-between items-center py-1">
                      <span className="text-muted-foreground">GL Book Balance (Account 1020)</span>
                      <span className="font-mono font-semibold text-foreground">
                        {formatCurrency(sessionDetail.summary.glBookBalance)}
                      </span>
                    </div>

                    <div className="flex justify-between items-center py-1 text-emerald-600 dark:text-emerald-400">
                      <div>
                        <span>(+) Unrecorded Bank Credits</span>
                        <span className="text-[10px] text-muted-foreground block">
                          Bank interest and direct collections adjusted
                        </span>
                      </div>
                      <span className="font-mono font-semibold">
                        +{formatCurrency(sessionDetail.summary.unrecordedCredits)}
                      </span>
                    </div>

                    <div className="flex justify-between items-center py-1 text-destructive">
                      <div>
                        <span>(-) Unrecorded Bank Debits</span>
                        <span className="text-[10px] text-muted-foreground block">
                          Bank charges, processing fees, and taxes adjusted
                        </span>
                      </div>
                      <span className="font-mono font-semibold">
                        -{formatCurrency(sessionDetail.summary.unrecordedDebits)}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-border/60 flex justify-between items-baseline font-bold text-sm">
                      <span className="text-foreground">Adjusted Book Balance:</span>
                      <span className="font-mono text-primary text-base">
                        {formatCurrency(sessionDetail.summary.adjustedBookBalance)}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Itemized Float Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Deposits in transit table */}
                <Card className="rounded-xl border border-border bg-card shadow-xs">
                  <CardHeader className="p-3 pb-2 border-b border-border/40">
                    <CardTitle className="text-xs font-bold text-foreground">
                      Deposits in Transit ({sessionDetail.summary.unclearedDepositItems.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 max-h-48 overflow-auto">
                    {sessionDetail.summary.unclearedDepositItems.length === 0 ? (
                      <p className="p-4 text-center text-xs text-muted-foreground">No deposits in transit.</p>
                    ) : (
                      <Table>
                        <TableBody className="text-xs">
                          {sessionDetail.summary.unclearedDepositItems.map((item) => (
                            <TableRow key={item.id}>
                              <TableCell className="font-mono text-[10px] py-1.5">{item.date}</TableCell>
                              <TableCell className="py-1.5 truncate max-w-[180px]">{item.description}</TableCell>
                              <TableCell className="py-1.5 text-right font-mono text-emerald-600 dark:text-emerald-400">
                                +{formatCurrency(item.amount)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>

                {/* Outstanding cheques table */}
                <Card className="rounded-xl border border-border bg-card shadow-xs">
                  <CardHeader className="p-3 pb-2 border-b border-border/40">
                    <CardTitle className="text-xs font-bold text-foreground">
                      Outstanding Cheques / Outflows ({sessionDetail.summary.outstandingChequeItems.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 max-h-48 overflow-auto">
                    {sessionDetail.summary.outstandingChequeItems.length === 0 ? (
                      <p className="p-4 text-center text-xs text-muted-foreground">No outstanding cheques.</p>
                    ) : (
                      <Table>
                        <TableBody className="text-xs">
                          {sessionDetail.summary.outstandingChequeItems.map((item) => (
                            <TableRow key={item.id}>
                              <TableCell className="font-mono text-[10px] py-1.5">{item.date}</TableCell>
                              <TableCell className="py-1.5 truncate max-w-[180px]">{item.description}</TableCell>
                              <TableCell className="py-1.5 text-right font-mono text-destructive">
                                -{formatCurrency(item.amount)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          ) : (
            <div className="p-12 text-center text-xs text-muted-foreground">
              Select or open a reconciliation session to view the BRS mathematical summary.
            </div>
          )}
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 5: AUDIT TRAIL & APPROVAL LOGS                                       */}
        {/* ========================================================================= */}
        <TabsContent value="history" className="space-y-4 pt-2">
          <Card className="rounded-xl border border-border bg-card shadow-xs">
            <CardHeader className="p-3 pb-2 border-b border-border/40 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold text-foreground">Reconciliation Audit Trail</CardTitle>
                <CardDescription className="text-[11px] text-muted-foreground">
                  Immutable chronological log of matching, adjustments, approvals, and reopenings
                </CardDescription>
              </div>
              <Badge variant="outline" className="text-[10px]">
                {sessionDetail?.auditLogs.length || 0} Events Logged
              </Badge>
            </CardHeader>
            <CardContent className="p-0">
              {!sessionDetail || sessionDetail.auditLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No audit logs recorded for this session yet.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="text-[10px] uppercase text-muted-foreground hover:bg-transparent">
                      <TableHead className="h-8">Timestamp</TableHead>
                      <TableHead className="h-8">Action</TableHead>
                      <TableHead className="h-8">Performed By</TableHead>
                      <TableHead className="h-8">Event Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {sessionDetail.auditLogs.map((log) => (
                      <TableRow key={log.id} className="hover:bg-muted/30">
                        <TableCell className="font-mono text-[10px] whitespace-nowrap text-muted-foreground">
                          {new Date(log.created_at).toLocaleString('en-IN')}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[9px] px-2 py-0.5 rounded-full font-mono font-semibold',
                              log.action.includes('APPROVED') || log.action.includes('LOCKED')
                                ? 'border-emerald-500/40 text-emerald-600 bg-emerald-500/10'
                                : log.action.includes('REOPENED')
                                  ? 'border-amber-500/40 text-amber-600 bg-amber-500/10'
                                  : 'border-border text-foreground'
                            )}
                          >
                            {log.action}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-medium">{log.performed_by_name || 'System'}</TableCell>
                        <TableCell className="font-mono text-[11px] text-muted-foreground max-w-[320px] truncate">
                          {JSON.stringify(log.details)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 6: HISTORICAL DISCREPANCY INVESTIGATION                               */}
        {/* ========================================================================= */}
        <TabsContent value="diagnostic" className="space-y-4 pt-2">
          {diagnosticReport ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400">
                <div className="flex items-start gap-3">
                  <History className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider">
                      Forensic Discrepancy Investigation — {diagnosticReport.bankAccountName}
                    </h4>
                    <p className="text-[11px] mt-0.5 text-amber-700/90 dark:text-amber-400/90">
                      Analysis of historical liquid asset drift between Bank Account record and General Ledger account {diagnosticReport.glAccountCode} ({diagnosticReport.glAccountName}).
                    </p>
                  </div>
                </div>
              </div>

              {/* Comparative Balances Card */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Card className="rounded-xl border border-border bg-card shadow-xs p-3">
                  <span className="text-[10px] uppercase font-semibold text-muted-foreground block">
                    Bank Account Table Balance
                  </span>
                  <span className="text-base font-bold font-mono text-foreground mt-1 block">
                    {formatCurrency(diagnosticReport.bankRecordBalance)}
                  </span>
                  <p className="text-[10px] text-muted-foreground mt-0.5">Stored in `bank_accounts` table</p>
                </Card>

                <Card className="rounded-xl border border-border bg-card shadow-xs p-3">
                  <span className="text-[10px] uppercase font-semibold text-muted-foreground block">
                    GL Chart of Accounts Balance
                  </span>
                  <span className="text-base font-bold font-mono text-foreground mt-1 block">
                    {formatCurrency(diagnosticReport.glCurrentBalance)}
                  </span>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    Account {diagnosticReport.glAccountCode} ({diagnosticReport.glAccountName})
                  </p>
                </Card>

                <Card className="rounded-xl border border-border bg-card shadow-xs p-3">
                  <span className="text-[10px] uppercase font-semibold text-muted-foreground block">
                    Historical Variance (Drift)
                  </span>
                  <span className="text-base font-bold font-mono text-destructive mt-1 block">
                    {formatCurrency(diagnosticReport.totalVariance)}
                  </span>
                  <p className="text-[10px] text-muted-foreground mt-0.5">Un-synchronized historical entries</p>
                </Card>
              </div>

              {/* Recommendations */}
              <Card className="rounded-xl border border-border bg-card shadow-xs p-4 space-y-2">
                <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                  Auditor Forensic Recommendations
                </h4>
                <ul className="list-disc list-inside text-xs text-muted-foreground space-y-1">
                  {diagnosticReport.recommendations.map((rec, idx) => (
                    <li key={idx}>{rec}</li>
                  ))}
                </ul>
              </Card>

              {/* Potential Duplicate Postings Detected */}
              {diagnosticReport.duplicatePostings.length > 0 && (
                <Card className="rounded-xl border border-border bg-card shadow-xs">
                  <CardHeader className="p-3 pb-2 border-b border-border/40">
                    <CardTitle className="text-xs font-bold text-foreground">
                      Potential Duplicate Payment References Detected
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader>
                        <TableRow className="text-[10px] uppercase text-muted-foreground">
                          <TableHead className="h-7">Reference Key</TableHead>
                          <TableHead className="h-7">Occurrences</TableHead>
                          <TableHead className="h-7 text-right">Combined Amount</TableHead>
                          <TableHead className="h-7">Sample Narration</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="text-xs font-mono">
                        {diagnosticReport.duplicatePostings.map((dup, idx) => (
                          <TableRow key={idx}>
                            <TableCell className="font-semibold">{dup.key}</TableCell>
                            <TableCell>{dup.count} entries</TableCell>
                            <TableCell className="text-right text-destructive">
                              {formatCurrency(dup.totalAmount)}
                            </TableCell>
                            <TableCell className="font-sans truncate max-w-[200px]">
                              {dup.sampleDesc}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}
            </div>
          ) : (
            <div className="p-12 text-center text-xs text-muted-foreground space-y-2">
              <History className="w-7 h-7 mx-auto text-muted-foreground/60" />
              <p>Click &quot;Historical Diagnostic&quot; above to run a forensic scan on historical ledger drift.</p>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* ========================================================================= */}
      {/* MODAL: MANUAL MATCH                                                      */}
      {/* ========================================================================= */}
      <Dialog open={isMatchModalOpen} onOpenChange={setIsMatchModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">Manual Transaction Matching</DialogTitle>
            <DialogDescription className="text-xs">
              Select the matching ERP General Ledger entry for statement line: &quot;
              {selectedStmtLineForMatch?.description}&quot; (
              {selectedStmtLineForMatch?.deposit_amount
                ? `+${formatCurrency(selectedStmtLineForMatch.deposit_amount)}`
                : `-${formatCurrency(selectedStmtLineForMatch?.withdrawal_amount || 0)}`}
              )
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-auto border border-border/50 rounded-lg">
            <Table>
              <TableHeader>
                <TableRow className="text-[10px] uppercase text-muted-foreground">
                  <TableHead className="w-8"></TableHead>
                  <TableHead className="h-7">Date</TableHead>
                  <TableHead className="h-7">Description & Ref</TableHead>
                  <TableHead className="h-7 text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {glTransactions
                  .filter((g) => !g.isMatched)
                  .map((g) => (
                    <TableRow
                      key={g.id}
                      onClick={() => setSelectedGLForMatch(g.id)}
                      className={cn(
                        'cursor-pointer transition-colors',
                        selectedGLForMatch === g.id ? 'bg-primary/10' : 'hover:bg-muted/40'
                      )}
                    >
                      <TableCell>
                        <input
                          type="radio"
                          name="selected_gl"
                          checked={selectedGLForMatch === g.id}
                          onChange={() => setSelectedGLForMatch(g.id)}
                          className="h-3.5 w-3.5"
                        />
                      </TableCell>
                      <TableCell className="font-mono text-[10px]">{g.date}</TableCell>
                      <TableCell className="max-w-[240px]">
                        <p className="truncate font-medium">{g.description}</p>
                        <span className="text-[9px] text-muted-foreground font-mono block truncate">
                          Ref: {g.reference}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono font-medium">
                        {formatCurrency(g.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>

          <DialogFooter className="mt-3">
            <Button variant="outline" size="xs" onClick={() => setIsMatchModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="xs"
              onClick={handleConfirmManualMatch}
              disabled={!selectedGLForMatch || isPending}
              className="font-semibold"
            >
              Confirm Match
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL: CREATE BANK ADJUSTMENT ENTRY                                      */}
      {/* ========================================================================= */}
      <Dialog open={isAdjustmentModalOpen} onOpenChange={setIsAdjustmentModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
              <SlidersHorizontal className="w-4 h-4 text-primary" />
              Create Bank Adjustment Entry
            </DialogTitle>
            <DialogDescription className="text-xs">
              Record a missing bank transaction into the General Ledger (double-entry journal entry).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Adjustment Type</Label>
              <Dropdown
                value={adjType}
                onChange={(val: any) => setAdjType(val)}
                options={adjTypeOptions}
                buttonClassName="h-9 text-xs bg-background border-input"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Contra Account (Chart of Accounts)</Label>
              <Dropdown
                value={adjContraAccount}
                onChange={(val) => setAdjContraAccount(val)}
                options={contraAccountOptions}
                placeholder="Select contra account..."
                buttonClassName="h-9 text-xs bg-background border-input"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Amount (INR)</Label>
              <Input
                readOnly
                value={
                  selectedStmtLineForAdj
                    ? formatCurrency(
                      selectedStmtLineForAdj.deposit_amount || selectedStmtLineForAdj.withdrawal_amount
                    )
                    : ''
                }
                className="mt-1 h-8 text-xs font-mono bg-muted/40 font-semibold"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Description / Narration</Label>
              <Input
                value={adjDescription}
                onChange={(e) => setAdjDescription(e.target.value)}
                placeholder="Narration for journal entry..."
                className="mt-1 h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="xs" onClick={() => setIsAdjustmentModalOpen(false)}>
              Cancel
            </Button>
            <Button size="xs" onClick={handleConfirmAdjustment} disabled={isPending} className="font-semibold">
              Post Adjustment & Reconcile
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL: NEW RECONCILIATION SESSION                                         */}
      {/* ========================================================================= */}
      <Dialog open={isNewSessionModalOpen} onOpenChange={setIsNewSessionModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">Start New Reconciliation Session</DialogTitle>
            <DialogDescription className="text-xs">
              Initialize a Bank Reconciliation Statement (BRS) session for a specific bank account.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Target Bank Account</Label>
              <Dropdown
                value={newSessionBankId}
                onChange={(val) => setNewSessionBankId(val)}
                options={bankAccountOptions}
                placeholder="Select bank account..."
                buttonClassName="h-9 text-xs bg-background border-input"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Link Ingested Statement (Optional)</Label>
              <Dropdown
                value={newSessionStmtId || 'NONE'}
                onChange={(val) => setNewSessionStmtId(val === 'NONE' ? '' : val)}
                options={newSessionStmtOptions}
                placeholder="Select linked statement..."
                buttonClassName="h-9 text-xs bg-background border-input"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Reconciliation Date (As of)</Label>
              <Input
                type="date"
                value={newSessionDate}
                onChange={(e) => setNewSessionDate(e.target.value)}
                className="mt-1 h-8 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Session Notes</Label>
              <Input
                value={newSessionNotes}
                onChange={(e) => setNewSessionNotes(e.target.value)}
                placeholder="e.g. November 2026 month-end statutory closing"
                className="mt-1 h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="xs" onClick={() => setIsNewSessionModalOpen(false)}>
              Cancel
            </Button>
            <Button size="xs" onClick={handleCreateSession} disabled={isPending} className="font-semibold">
              Create Session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL: REOPEN SESSION REASON                                             */}
      {/* ========================================================================= */}
      <Dialog open={isReopenModalOpen} onOpenChange={setIsReopenModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-amber-600 flex items-center gap-1.5">
              <Unlock className="w-4 h-4" />
              Reopen Locked Reconciliation Session
            </DialogTitle>
            <DialogDescription className="text-xs">
              Reopening an approved session requires a documented justification for statutory audit compliance.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs font-semibold">Mandatory Reason for Reopening</Label>
              <Input
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="e.g. Auditor identified omitted bank charges voucher..."
                className="mt-1 h-8 text-xs"
              />
              <p className="text-[10px] text-muted-foreground mt-1">Minimum 5 characters required.</p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="xs" onClick={() => setIsReopenModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="xs"
              onClick={handleConfirmReopen}
              disabled={isPending || reopenReason.trim().length < 5}
              className="bg-amber-600 hover:bg-amber-700 text-white font-semibold"
            >
              Confirm Reopen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL: CONFIRM DELETE STATEMENT                                          */}
      {/* ========================================================================= */}
      <ConfirmModal
        open={!!deletingStmtId}
        onOpenChange={(op) => !op && setDeletingStmtId(null)}
        onConfirm={() => {
          if (deletingStmtId) {
            return handleDeleteStatement(deletingStmtId)
          }
        }}
        title="Delete Bank Statement"
        description="Are you sure you want to delete this bank statement? All associated un-reconciled lines will be removed."
        confirmText="Delete Statement"
        variant="destructive"
      />
    </div>
  )
}
