-- ==============================================================================
-- Migration: 20261124000000_create_bank_reconciliation_module.sql
-- Description: Bank Statement Ingestion, Automated Matching, and BRS Workflow
-- Tables:
--   1. accounting_bank_statements
--   2. accounting_bank_statement_lines
--   3. accounting_bank_reconciliations
--   4. accounting_bank_reconciliation_matches
--   5. accounting_bank_reconciliation_audit_logs
-- ==============================================================================

-- 1. Bank Statements Table
CREATE TABLE IF NOT EXISTS public.accounting_bank_statements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
    statement_name TEXT NOT NULL,
    file_name TEXT,
    file_hash TEXT,
    statement_start_date DATE NOT NULL,
    statement_end_date DATE NOT NULL,
    opening_balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    closing_balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    total_deposits NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    total_withdrawals NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    line_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Uploaded' CHECK (status IN ('Uploaded', 'Partially Reconciled', 'Reconciled', 'Archived')),
    uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bank_stmt_account_dates 
    ON public.accounting_bank_statements(bank_account_id, statement_start_date, statement_end_date);
CREATE INDEX IF NOT EXISTS idx_bank_stmt_hash 
    ON public.accounting_bank_statements(file_hash);

-- 2. Bank Statement Lines Table
CREATE TABLE IF NOT EXISTS public.accounting_bank_statement_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    statement_id UUID NOT NULL REFERENCES public.accounting_bank_statements(id) ON DELETE CASCADE,
    bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
    line_number INTEGER NOT NULL,
    transaction_date DATE NOT NULL,
    value_date DATE,
    description TEXT NOT NULL,
    reference_number TEXT,
    withdrawal_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (withdrawal_amount >= 0),
    deposit_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (deposit_amount >= 0),
    running_balance NUMERIC(15, 2),
    is_reconciled BOOLEAN NOT NULL DEFAULT FALSE,
    matched_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    reconciled_at TIMESTAMPTZ,
    reconciled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    adjustment_journal_entry_id UUID REFERENCES public.accounting_journal_entries(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stmt_lines_stmt_id ON public.accounting_bank_statement_lines(statement_id);
CREATE INDEX IF NOT EXISTS idx_stmt_lines_account_date ON public.accounting_bank_statement_lines(bank_account_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_stmt_lines_reconciled ON public.accounting_bank_statement_lines(is_reconciled);
CREATE INDEX IF NOT EXISTS idx_stmt_lines_ref ON public.accounting_bank_statement_lines(reference_number);

-- 3. Bank Reconciliation Sessions (BRS) Table
CREATE TABLE IF NOT EXISTS public.accounting_bank_reconciliations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reconciliation_number TEXT UNIQUE NOT NULL,
    bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
    statement_id UUID REFERENCES public.accounting_bank_statements(id) ON DELETE SET NULL,
    reconciliation_date DATE NOT NULL,
    statement_closing_balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    gl_book_balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    cleared_deposits NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    cleared_withdrawals NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    deposits_in_transit NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    outstanding_cheques NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    unrecorded_bank_credits NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    unrecorded_bank_debits NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    adjusted_bank_balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    adjusted_book_balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    unreconciled_difference NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'In_Progress' CHECK (status IN ('In_Progress', 'Completed', 'Approved', 'Locked')),
    notes TEXT,
    prepared_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    locked_at TIMESTAMPTZ,
    reopened_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reopened_at TIMESTAMPTZ,
    reopening_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reconcil_account_date ON public.accounting_bank_reconciliations(bank_account_id, reconciliation_date);
CREATE INDEX IF NOT EXISTS idx_reconcil_status ON public.accounting_bank_reconciliations(status);

-- 4. Reconciliation Matches Table
CREATE TABLE IF NOT EXISTS public.accounting_bank_reconciliation_matches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reconciliation_id UUID NOT NULL REFERENCES public.accounting_bank_reconciliations(id) ON DELETE CASCADE,
    statement_line_id UUID NOT NULL REFERENCES public.accounting_bank_statement_lines(id) ON DELETE RESTRICT,
    ledger_transaction_id UUID REFERENCES public.accounting_ledger(id) ON DELETE SET NULL,
    journal_entry_id UUID REFERENCES public.accounting_journal_entries(id) ON DELETE SET NULL,
    match_type TEXT NOT NULL CHECK (match_type IN ('EXACT_AUTO', 'SUGGESTED_RULE', 'MANUAL_MATCH', 'PARTIAL_MATCH', 'ADJUSTMENT_ENTRY')),
    matched_amount NUMERIC(15, 2) NOT NULL CHECK (matched_amount > 0),
    confidence_score NUMERIC(5, 2) NOT NULL DEFAULT 100.00,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reconcil_matches_rec_id ON public.accounting_bank_reconciliation_matches(reconciliation_id);
CREATE INDEX IF NOT EXISTS idx_reconcil_matches_stmt_line ON public.accounting_bank_reconciliation_matches(statement_line_id);
CREATE INDEX IF NOT EXISTS idx_reconcil_matches_ledger_tx ON public.accounting_bank_reconciliation_matches(ledger_transaction_id);

-- 5. Reconciliation Audit Logs Table
CREATE TABLE IF NOT EXISTS public.accounting_bank_reconciliation_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reconciliation_id UUID NOT NULL REFERENCES public.accounting_bank_reconciliations(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    performed_by_name TEXT,
    details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reconcil_audit_rec_id ON public.accounting_bank_reconciliation_audit_logs(reconciliation_id);

-- Enable RLS
ALTER TABLE public.accounting_bank_statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_bank_statement_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_bank_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_bank_reconciliation_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_bank_reconciliation_audit_logs ENABLE ROW LEVEL SECURITY;

-- Standard Authenticated Policies
CREATE POLICY "Authenticated users can read bank statements"
    ON public.accounting_bank_statements FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert bank statements"
    ON public.accounting_bank_statements FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update bank statements"
    ON public.accounting_bank_statements FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read bank statement lines"
    ON public.accounting_bank_statement_lines FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert bank statement lines"
    ON public.accounting_bank_statement_lines FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update bank statement lines"
    ON public.accounting_bank_statement_lines FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read bank reconciliations"
    ON public.accounting_bank_reconciliations FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert bank reconciliations"
    ON public.accounting_bank_reconciliations FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update bank reconciliations"
    ON public.accounting_bank_reconciliations FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read reconciliation matches"
    ON public.accounting_bank_reconciliation_matches FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert reconciliation matches"
    ON public.accounting_bank_reconciliation_matches FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can delete reconciliation matches"
    ON public.accounting_bank_reconciliation_matches FOR DELETE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read reconciliation audit logs"
    ON public.accounting_bank_reconciliation_audit_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert reconciliation audit logs"
    ON public.accounting_bank_reconciliation_audit_logs FOR INSERT TO authenticated WITH CHECK (true);
