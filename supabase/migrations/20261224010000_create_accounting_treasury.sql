-- ==============================================================================
-- 20261224010000_create_accounting_treasury.sql
-- TripleS ERP — Accounting Treasury Module (Petty Cash, Loans, Investments)
-- Creates cleanly separated tables with constraints, indexes, and RLS policies.
-- ==============================================================================

-- ==========================================
-- 1. PETTY CASH TABLES
-- ==========================================
CREATE TABLE IF NOT EXISTS public.accounting_petty_cash_funds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  custodian_id UUID NULL,
  custodian_name TEXT NULL,
  opening_balance NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (opening_balance >= 0),
  imprest_limit NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (imprest_limit >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.accounting_petty_cash_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fund_id UUID NOT NULL REFERENCES public.accounting_petty_cash_funds(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('TOPUP', 'EXPENSE', 'ADJUSTMENT')),
  entry_date DATE NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  recipient_name TEXT NULL,
  voucher_number TEXT NULL,
  payment_method TEXT NOT NULL DEFAULT 'CASH' CHECK (payment_method IN ('CASH', 'UPI', 'BANK_TRANSFER')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  notes TEXT NULL,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_petty_cash_entries_fund_date
  ON public.accounting_petty_cash_entries (fund_id, entry_date DESC);

-- ==========================================
-- 2. LOAN MANAGEMENT TABLES
-- ==========================================
CREATE TABLE IF NOT EXISTS public.accounting_loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_name TEXT NOT NULL,
  lender_or_party TEXT NOT NULL,
  loan_direction TEXT NOT NULL DEFAULT 'BORROWED' CHECK (loan_direction IN ('BORROWED', 'LENT')),
  loan_type TEXT NOT NULL DEFAULT 'TERM_LOAN' CHECK (loan_type IN ('TERM_LOAN', 'VEHICLE', 'EQUIPMENT', 'WORKING_CAPITAL', 'PERSONAL', 'OTHER')),
  principal_amount NUMERIC(14,2) NOT NULL CHECK (principal_amount > 0),
  interest_rate_annual NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (interest_rate_annual >= 0),
  interest_type TEXT NOT NULL DEFAULT 'REDUCING' CHECK (interest_type IN ('REDUCING', 'FLAT')),
  tenure_months INTEGER NOT NULL CHECK (tenure_months > 0),
  emi_amount NUMERIC(12,2) NOT NULL CHECK (emi_amount >= 0),
  start_date DATE NOT NULL,
  next_due_date DATE NULL,
  payment_account TEXT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CLOSED', 'DEFAULTED')),
  notes TEXT NULL,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.accounting_loan_repayments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id UUID NOT NULL REFERENCES public.accounting_loans(id) ON DELETE CASCADE,
  installment_number INTEGER NOT NULL CHECK (installment_number > 0),
  payment_date DATE NOT NULL,
  amount_paid NUMERIC(12,2) NOT NULL CHECK (amount_paid > 0),
  principal_component NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (principal_component >= 0),
  interest_component NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (interest_component >= 0),
  payment_method TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
  reference_number TEXT NULL,
  notes TEXT NULL,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_loans_direction_status
  ON public.accounting_loans (loan_direction, status, start_date DESC);

CREATE INDEX IF NOT EXISTS idx_accounting_loan_repayments_loan_date
  ON public.accounting_loan_repayments (loan_id, payment_date DESC);

-- ==========================================
-- 3. INVESTMENTS TABLES
-- ==========================================
CREATE TABLE IF NOT EXISTS public.accounting_investments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  investment_type TEXT NOT NULL DEFAULT 'FD' CHECK (investment_type IN ('FD', 'MUTUAL_FUND', 'EQUITY', 'GOLD', 'BONDS', 'REAL_ESTATE', 'EQUIPMENT_ASSET', 'OTHER')),
  platform_or_institution TEXT NOT NULL,
  folio_or_account_no TEXT NULL,
  invested_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (invested_amount >= 0),
  current_value NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (current_value >= 0),
  expected_return_rate NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (expected_return_rate >= 0),
  start_date DATE NOT NULL,
  maturity_date DATE NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MATURED', 'REDEEMED')),
  notes TEXT NULL,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.accounting_investment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  investment_id UUID NOT NULL REFERENCES public.accounting_investments(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('BUY', 'ADD_CAPITAL', 'DIVIDEND_INTEREST', 'VALUATION_UPDATE', 'REDEEM')),
  tx_date DATE NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  notes TEXT NULL,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_investments_status_type
  ON public.accounting_investments (status, investment_type, start_date DESC);

CREATE INDEX IF NOT EXISTS idx_accounting_investment_tx_inv_date
  ON public.accounting_investment_transactions (investment_id, tx_date DESC);

-- ==========================================
-- 4. ROW LEVEL SECURITY
-- ==========================================
ALTER TABLE public.accounting_petty_cash_funds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_petty_cash_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_loan_repayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_investment_transactions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'accounting_petty_cash_funds',
    'accounting_petty_cash_entries',
    'accounting_loans',
    'accounting_loan_repayments',
    'accounting_investments',
    'accounting_investment_transactions'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_admin_all" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "%s_admin_all" ON public.%I FOR ALL TO authenticated
       USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(coalesce(p.role, '''')) IN (''admin'', ''super admin'', ''superadmin'')))
       WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND lower(coalesce(p.role, '''')) IN (''admin'', ''super admin'', ''superadmin'')));',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS "%s_service_role_all" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "%s_service_role_all" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
      tbl, tbl
    );
  END LOOP;
END $$;
