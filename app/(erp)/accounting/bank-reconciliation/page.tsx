import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import {
  getBankAccounts,
  getLedgerAccounts,
  getCompanySettings,
} from '@/lib/actions/accounting'
import {
  getBankStatementsAction,
  getReconciliationSessionsAction,
} from '@/lib/actions/accounting-reconciliation'
import { BankReconciliationView } from '@/components/accounting/BankReconciliationView'

export const metadata: Metadata = {
  title: 'Bank Reconciliation (BRS) | TripleS ERP',
  description: 'Corporate bank statement ingestion, automated GL matching, and BRS statutory compliance',
}

export default async function BankReconciliationPage() {
  await requireRole('/accounting')

  const [banksRes, stmtsRes, sessionsRes, ledgersRes, settingsRes] = await Promise.all([
    getBankAccounts(),
    getBankStatementsAction(),
    getReconciliationSessionsAction(),
    getLedgerAccounts(),
    getCompanySettings(),
  ])

  const bankAccounts = banksRes.data || []
  const initialStatements = stmtsRes.data || []
  const initialSessions = sessionsRes.data || []
  const ledgerAccounts = ledgersRes.data || []
  const companySettings = settingsRes.data || null

  return (
    <BankReconciliationView
      bankAccounts={bankAccounts}
      initialStatements={initialStatements}
      initialSessions={initialSessions}
      ledgerAccounts={ledgerAccounts}
      companySettings={companySettings}
    />
  )
}
