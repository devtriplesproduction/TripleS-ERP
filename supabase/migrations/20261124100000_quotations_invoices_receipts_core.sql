-- ==============================================================================
-- Migration: 20261124100000_quotations_invoices_receipts_core.sql
-- Description: Core schema for Quotations, Invoices, Receipts, Payment Vouchers,
--              Credit Notes, Document Sequencing, and No-Double-Counting Accrual Rules.
-- ==============================================================================

-- 1. Document Numbering Series Table
CREATE TABLE IF NOT EXISTS public.accounting_document_series (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_type TEXT NOT NULL CHECK (document_type IN ('QUOTATION', 'INVOICE', 'PROFORMA', 'RECEIPT', 'ADVANCE_RECEIPT', 'PAYMENT_VOUCHER', 'CREDIT_NOTE')),
    prefix TEXT NOT NULL,
    financial_year TEXT NOT NULL, -- e.g. '2026-27'
    current_number INT NOT NULL DEFAULT 0,
    padding_digits INT NOT NULL DEFAULT 4,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_accounting_doc_series UNIQUE (document_type, financial_year)
);

CREATE INDEX IF NOT EXISTS idx_accounting_doc_series_lookup ON public.accounting_document_series(document_type, financial_year);

-- Enable RLS
ALTER TABLE public.accounting_document_series ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow authenticated read accounting_document_series" ON public.accounting_document_series FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert accounting_document_series" ON public.accounting_document_series FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update accounting_document_series" ON public.accounting_document_series FOR UPDATE TO authenticated USING (true);

-- Atomic Gap-Free Document Number Generator (Indian Financial Year standard)
CREATE OR REPLACE FUNCTION public.next_accounting_document_number(
    p_doc_type TEXT,
    p_date DATE DEFAULT CURRENT_DATE
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_year INT;
    v_month INT;
    v_fy TEXT;
    v_prefix TEXT;
    v_padding INT := 4;
    v_next_num INT;
    v_formatted_num TEXT;
BEGIN
    -- Extract year and month from document date
    v_year := EXTRACT(YEAR FROM p_date);
    v_month := EXTRACT(MONTH FROM p_date);

    -- Indian Financial Year calculation (April 1 to March 31)
    IF v_month >= 4 THEN
        v_fy := v_year::TEXT || '-' || LPAD(((v_year + 1) % 100)::TEXT, 2, '0');
    ELSE
        v_fy := (v_year - 1)::TEXT || '-' || LPAD((v_year % 100)::TEXT, 2, '0');
    END IF;

    -- Assign default document prefixes
    CASE p_doc_type
        WHEN 'QUOTATION' THEN v_prefix := 'QTN';
        WHEN 'INVOICE' THEN v_prefix := 'INV';
        WHEN 'PROFORMA' THEN v_prefix := 'PI';
        WHEN 'RECEIPT' THEN v_prefix := 'REC';
        WHEN 'ADVANCE_RECEIPT' THEN v_prefix := 'ARV';
        WHEN 'PAYMENT_VOUCHER' THEN v_prefix := 'PV';
        WHEN 'CREDIT_NOTE' THEN v_prefix := 'CN';
        ELSE v_prefix := 'DOC';
    END CASE;

    -- Lock the series row for update to guarantee concurrency safety and zero gaps
    SELECT current_number + 1, padding_digits, prefix
    INTO v_next_num, v_padding, v_prefix
    FROM public.accounting_document_series
    WHERE document_type = p_doc_type AND financial_year = v_fy
    FOR UPDATE;

    IF NOT FOUND THEN
        v_next_num := 1;
        INSERT INTO public.accounting_document_series (
            document_type,
            prefix,
            financial_year,
            current_number,
            padding_digits,
            updated_at
        )
        VALUES (
            p_doc_type,
            v_prefix,
            v_fy,
            1,
            v_padding,
            NOW()
        );
    ELSE
        UPDATE public.accounting_document_series
        SET current_number = v_next_num,
            updated_at = NOW()
        WHERE document_type = p_doc_type AND financial_year = v_fy;
    END IF;

    -- Format final sequential string: e.g. INV-2026-27-0001
    v_formatted_num := v_prefix || '-' || v_fy || '-' || LPAD(v_next_num::TEXT, v_padding, '0');
    RETURN v_formatted_num;
END;
$$;

-- 2. Quotations & Quotation Line Items
CREATE TABLE IF NOT EXISTS public.accounting_quotations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_number TEXT UNIQUE NOT NULL,
    version INT NOT NULL DEFAULT 1,
    parent_quotation_id UUID REFERENCES public.accounting_quotations(id) ON DELETE SET NULL,
    client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
    expiry_date DATE NOT NULL,
    place_of_supply TEXT NOT NULL DEFAULT '07-Delhi',
    supply_type TEXT NOT NULL DEFAULT 'INTRA_STATE' CHECK (supply_type IN ('INTRA_STATE', 'INTER_STATE')),
    subtotal NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    discount_total NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    taxable_value NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    cgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    grand_total NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    terms_and_conditions TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'EXPIRED', 'CONVERTED')),
    converted_invoice_id UUID,
    pdf_url TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_quotations_client ON public.accounting_quotations(client_id);
CREATE INDEX IF NOT EXISTS idx_accounting_quotations_project ON public.accounting_quotations(project_id);
CREATE INDEX IF NOT EXISTS idx_accounting_quotations_status ON public.accounting_quotations(status);
CREATE INDEX IF NOT EXISTS idx_accounting_quotations_number ON public.accounting_quotations(quotation_number);
CREATE INDEX IF NOT EXISTS idx_accounting_quotations_expiry ON public.accounting_quotations(expiry_date);

CREATE TABLE IF NOT EXISTS public.accounting_quotation_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_id UUID NOT NULL REFERENCES public.accounting_quotations(id) ON DELETE CASCADE,
    item_order INT NOT NULL DEFAULT 0,
    description TEXT NOT NULL,
    hsn_sac TEXT,
    quantity NUMERIC(12, 2) NOT NULL DEFAULT 1.00,
    unit TEXT NOT NULL DEFAULT 'Units',
    rate NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    discount_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    discount_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    taxable_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 18.00,
    cgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 9.00,
    cgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    sgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 9.00,
    sgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    igst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    line_total NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_quotation_items_qid ON public.accounting_quotation_items(quotation_id);

ALTER TABLE public.accounting_quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_quotation_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow authenticated read quotations" ON public.accounting_quotations FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert quotations" ON public.accounting_quotations FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update quotations" ON public.accounting_quotations FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow authenticated delete quotations" ON public.accounting_quotations FOR DELETE TO authenticated USING (true);

CREATE POLICY "Allow authenticated read quotation_items" ON public.accounting_quotation_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert quotation_items" ON public.accounting_quotation_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update quotation_items" ON public.accounting_quotation_items FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow authenticated delete quotation_items" ON public.accounting_quotation_items FOR DELETE TO authenticated USING (true);

-- 3. Invoices & Invoice Line Items
CREATE TABLE IF NOT EXISTS public.accounting_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number TEXT UNIQUE NOT NULL,
    invoice_type TEXT NOT NULL DEFAULT 'TAX_INVOICE' CHECK (invoice_type IN ('TAX_INVOICE', 'PROFORMA', 'BILL_OF_SUPPLY')),
    client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    milestone_id TEXT,
    retainer_id UUID,
    quotation_id UUID REFERENCES public.accounting_quotations(id) ON DELETE SET NULL,
    invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
    due_date DATE NOT NULL,
    supply_type TEXT NOT NULL DEFAULT 'INTRA_STATE' CHECK (supply_type IN ('INTRA_STATE', 'INTER_STATE')),
    place_of_supply TEXT NOT NULL DEFAULT '07-Delhi',
    is_reverse_charge BOOLEAN NOT NULL DEFAULT false,
    billing_address TEXT,
    shipping_address TEXT,
    client_gstin TEXT,
    client_pan TEXT,
    company_name TEXT NOT NULL DEFAULT 'Triple S Production',
    company_gstin TEXT,
    company_pan TEXT,
    company_address TEXT,
    company_bank_details JSONB,
    subtotal NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    discount_total NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    taxable_value NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    cgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    total_tax NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    round_off NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
    grand_total NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    amount_paid NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    amount_due NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    tds_deducted NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED', 'CREDIT_NOTED')),
    journal_entry_id UUID REFERENCES public.accounting_journal_entries(id) ON DELETE SET NULL,
    pdf_url TEXT,
    terms_and_conditions TEXT,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_invoices_client ON public.accounting_invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_accounting_invoices_project ON public.accounting_invoices(project_id);
CREATE INDEX IF NOT EXISTS idx_accounting_invoices_status ON public.accounting_invoices(status);
CREATE INDEX IF NOT EXISTS idx_accounting_invoices_date ON public.accounting_invoices(invoice_date);
CREATE INDEX IF NOT EXISTS idx_accounting_invoices_due ON public.accounting_invoices(due_date);
CREATE INDEX IF NOT EXISTS idx_accounting_invoices_number ON public.accounting_invoices(invoice_number);

CREATE TABLE IF NOT EXISTS public.accounting_invoice_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES public.accounting_invoices(id) ON DELETE CASCADE,
    item_order INT NOT NULL DEFAULT 0,
    description TEXT NOT NULL,
    hsn_sac TEXT,
    quantity NUMERIC(12, 2) NOT NULL DEFAULT 1.00,
    unit TEXT NOT NULL DEFAULT 'Units',
    rate NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    discount_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    discount_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    taxable_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 18.00,
    cgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 9.00,
    cgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    sgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 9.00,
    sgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    igst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    line_total NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_invoice_items_iid ON public.accounting_invoice_items(invoice_id);

ALTER TABLE public.accounting_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_invoice_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow authenticated read invoices" ON public.accounting_invoices FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert invoices" ON public.accounting_invoices FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update invoices" ON public.accounting_invoices FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow authenticated delete invoices" ON public.accounting_invoices FOR DELETE TO authenticated USING (true);

CREATE POLICY "Allow authenticated read invoice_items" ON public.accounting_invoice_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert invoice_items" ON public.accounting_invoice_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update invoice_items" ON public.accounting_invoice_items FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow authenticated delete invoice_items" ON public.accounting_invoice_items FOR DELETE TO authenticated USING (true);

-- Immutability enforcement trigger for issued invoices
CREATE OR REPLACE FUNCTION public.check_invoice_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Prevent deletion of issued, partially paid, or paid invoices
    IF TG_OP = 'DELETE' THEN
        IF OLD.status IN ('ISSUED', 'PARTIALLY_PAID', 'PAID') THEN
            RAISE EXCEPTION 'Cannot delete issued or paid invoice (%). Cancel or issue a credit note instead.', OLD.invoice_number;
        END IF;
        RETURN OLD;
    END IF;

    -- If previously issued, lock immutable financial fields
    IF OLD.status IN ('ISSUED', 'PARTIALLY_PAID', 'PAID') THEN
        IF NEW.invoice_number <> OLD.invoice_number OR
           NEW.client_id <> OLD.client_id OR
           NEW.subtotal <> OLD.subtotal OR
           NEW.taxable_value <> OLD.taxable_value OR
           NEW.grand_total <> OLD.grand_total OR
           NEW.cgst_amount <> OLD.cgst_amount OR
           NEW.sgst_amount <> OLD.sgst_amount OR
           NEW.igst_amount <> OLD.igst_amount THEN
            RAISE EXCEPTION 'Financial parameters of issued invoice (%) cannot be modified directly.', OLD.invoice_number;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_invoice_immutability ON public.accounting_invoices;
CREATE TRIGGER trg_invoice_immutability
    BEFORE UPDATE OR DELETE ON public.accounting_invoices
    FOR EACH ROW
    EXECUTE FUNCTION public.check_invoice_immutability();

-- 4. Payment Receipts & Multi-Invoice Receipt Allocations
CREATE TABLE IF NOT EXISTS public.accounting_payment_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_number TEXT UNIQUE NOT NULL,
    receipt_type TEXT NOT NULL DEFAULT 'MONEY_RECEIPT' CHECK (receipt_type IN ('MONEY_RECEIPT', 'ADVANCE_RECEIPT_VOUCHER')),
    receipt_date DATE NOT NULL DEFAULT CURRENT_DATE,
    client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    amount_received NUMERIC(15, 2) NOT NULL CHECK (amount_received > 0),
    tds_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (tds_amount >= 0),
    bank_charges NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (bank_charges >= 0),
    total_credit_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    advance_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (advance_amount >= 0),
    gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    cgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    payment_method TEXT NOT NULL DEFAULT 'Bank Transfer',
    payment_reference TEXT,
    bank_account_id UUID REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
    bank_account_name TEXT,
    notes TEXT,
    attachment_url TEXT,
    income_id UUID REFERENCES public.accounting_income(id) ON DELETE SET NULL,
    journal_entry_id UUID REFERENCES public.accounting_journal_entries(id) ON DELETE SET NULL,
    pdf_url TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_receipts_client ON public.accounting_payment_receipts(client_id);
CREATE INDEX IF NOT EXISTS idx_accounting_receipts_date ON public.accounting_payment_receipts(receipt_date);
CREATE INDEX IF NOT EXISTS idx_accounting_receipts_number ON public.accounting_payment_receipts(receipt_number);
CREATE INDEX IF NOT EXISTS idx_accounting_receipts_bank ON public.accounting_payment_receipts(bank_account_id);

CREATE TABLE IF NOT EXISTS public.accounting_receipt_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_id UUID NOT NULL REFERENCES public.accounting_payment_receipts(id) ON DELETE CASCADE,
    invoice_id UUID NOT NULL REFERENCES public.accounting_invoices(id) ON DELETE RESTRICT,
    allocated_amount NUMERIC(15, 2) NOT NULL CHECK (allocated_amount > 0),
    tds_allocated NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (tds_allocated >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_accounting_receipt_invoice UNIQUE (receipt_id, invoice_id)
);

CREATE INDEX IF NOT EXISTS idx_receipt_alloc_receipt ON public.accounting_receipt_allocations(receipt_id);
CREATE INDEX IF NOT EXISTS idx_receipt_alloc_invoice ON public.accounting_receipt_allocations(invoice_id);

ALTER TABLE public.accounting_payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_receipt_allocations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow authenticated read receipts" ON public.accounting_payment_receipts FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert receipts" ON public.accounting_payment_receipts FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update receipts" ON public.accounting_payment_receipts FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow authenticated delete receipts" ON public.accounting_payment_receipts FOR DELETE TO authenticated USING (true);

CREATE POLICY "Allow authenticated read receipt_allocations" ON public.accounting_receipt_allocations FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert receipt_allocations" ON public.accounting_receipt_allocations FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update receipt_allocations" ON public.accounting_receipt_allocations FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow authenticated delete receipt_allocations" ON public.accounting_receipt_allocations FOR DELETE TO authenticated USING (true);

-- 5. Payment Vouchers (Disbursements) & Credit Notes
CREATE TABLE IF NOT EXISTS public.accounting_payment_vouchers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    voucher_number TEXT UNIQUE NOT NULL,
    voucher_date DATE NOT NULL DEFAULT CURRENT_DATE,
    expense_id UUID REFERENCES public.accounting_expenses(id) ON DELETE SET NULL,
    vendor_id UUID REFERENCES public.accounting_vendors(id) ON DELETE SET NULL,
    payee_name TEXT NOT NULL,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    payment_method TEXT NOT NULL DEFAULT 'Bank Transfer',
    bank_account_id UUID REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
    reference_number TEXT,
    notes TEXT,
    pdf_url TEXT,
    journal_entry_id UUID REFERENCES public.accounting_journal_entries(id) ON DELETE SET NULL,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_vouchers_expense ON public.accounting_payment_vouchers(expense_id);
CREATE INDEX IF NOT EXISTS idx_accounting_vouchers_date ON public.accounting_payment_vouchers(voucher_date);
CREATE INDEX IF NOT EXISTS idx_accounting_vouchers_number ON public.accounting_payment_vouchers(voucher_number);

CREATE TABLE IF NOT EXISTS public.accounting_credit_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    credit_note_number TEXT UNIQUE NOT NULL,
    invoice_id UUID NOT NULL REFERENCES public.accounting_invoices(id) ON DELETE RESTRICT,
    credit_note_date DATE NOT NULL DEFAULT CURRENT_DATE,
    reason TEXT NOT NULL,
    taxable_value NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    cgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    total_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('DRAFT', 'ISSUED')),
    journal_entry_id UUID REFERENCES public.accounting_journal_entries(id) ON DELETE SET NULL,
    pdf_url TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_credit_notes_invoice ON public.accounting_credit_notes(invoice_id);
CREATE INDEX IF NOT EXISTS idx_accounting_credit_notes_date ON public.accounting_credit_notes(credit_note_date);
CREATE INDEX IF NOT EXISTS idx_accounting_credit_notes_number ON public.accounting_credit_notes(credit_note_number);

ALTER TABLE public.accounting_payment_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_credit_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow authenticated read payment_vouchers" ON public.accounting_payment_vouchers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert payment_vouchers" ON public.accounting_payment_vouchers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update payment_vouchers" ON public.accounting_payment_vouchers FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow authenticated delete payment_vouchers" ON public.accounting_payment_vouchers FOR DELETE TO authenticated USING (true);

CREATE POLICY "Allow authenticated read credit_notes" ON public.accounting_credit_notes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert credit_notes" ON public.accounting_credit_notes FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update credit_notes" ON public.accounting_credit_notes FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow authenticated delete credit_notes" ON public.accounting_credit_notes FOR DELETE TO authenticated USING (true);

-- 6. Enhance accounting_income with nullable invoice_id (No Double-Counting Bridge)
ALTER TABLE public.accounting_income
    ADD COLUMN IF NOT EXISTS invoice_id UUID REFERENCES public.accounting_invoices(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_accounting_income_invoice_id ON public.accounting_income(invoice_id);

-- 7. Chart of Accounts Seed (Idempotent additions)
INSERT INTO public.accounting_ledger_accounts (account_code, account_name, account_type, opening_balance, opening_balance_type, current_balance, status, description)
VALUES
    ('1040', 'Accounts Receivable', 'Asset', 0.00, 'Debit', 0.00, 'Active', 'Uncollected client invoices and pending trade receivables'),
    ('1050', 'TDS Receivable', 'Asset', 0.00, 'Debit', 0.00, 'Active', 'Tax Deducted at Source by clients under Income Tax Act'),
    ('2020', 'GST Output Tax Payable', 'Liability', 0.00, 'Credit', 0.00, 'Active', 'Consolidated output GST collected on outward supplies'),
    ('2021', 'Output CGST', 'Liability', 0.00, 'Credit', 0.00, 'Active', 'Central GST collected on intra-state supplies'),
    ('2022', 'Output SGST', 'Liability', 0.00, 'Credit', 0.00, 'Active', 'State GST collected on intra-state supplies'),
    ('2023', 'Output IGST', 'Liability', 0.00, 'Credit', 0.00, 'Active', 'Integrated GST collected on inter-state supplies'),
    ('2030', 'Advance from Customers', 'Liability', 0.00, 'Credit', 0.00, 'Active', 'Unadjusted customer payments received prior to invoice issuance'),
    ('4010', 'Service Revenue', 'Income', 0.00, 'Credit', 0.00, 'Active', 'Gross revenue from client services and project deliverables'),
    ('5990', 'Round-off Account', 'Expense', 0.00, 'Debit', 0.00, 'Active', 'Paise rounding reconciliation on tax invoices')
ON CONFLICT (account_code) DO UPDATE
SET updated_at = NOW();

-- 8. Update project_financial_summary RPC to eliminate double-counting
-- Invoiced = issued invoices only (excluding cancelled/credit noted)
-- Received = invoice receipt allocations + direct non-invoice project income
CREATE OR REPLACE FUNCTION public.project_financial_summary(p_project_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_allocated_budget NUMERIC(15, 2) := 0;
    v_budget_currency TEXT := 'INR';
    v_total_expenses NUMERIC(15, 2) := 0;
    v_paid_expenses NUMERIC(15, 2) := 0;
    v_pending_expenses NUMERIC(15, 2) := 0;
    v_total_invoiced NUMERIC(15, 2) := 0;
    v_total_received NUMERIC(15, 2) := 0;
    v_allocated_receipts NUMERIC(15, 2) := 0;
    v_direct_income NUMERIC(15, 2) := 0;
    v_pending_receivables NUMERIC(15, 2) := 0;
    v_net_profit NUMERIC(15, 2) := 0;
    v_margin_pct NUMERIC(5, 2) := 0;
    v_budget_utilization_pct NUMERIC(5, 2) := 0;
    v_budget_remaining NUMERIC(15, 2) := 0;
BEGIN
    -- 1. Project Budget
    SELECT COALESCE(allocated_budget, 0), COALESCE(budget_currency, 'INR')
    INTO v_allocated_budget, v_budget_currency
    FROM public.projects
    WHERE id = p_project_id;

    -- 2. Project Expenses
    SELECT
        COALESCE(SUM(total_amount), 0),
        COALESCE(SUM(paid_amount), 0),
        COALESCE(SUM(pending_amount), 0)
    INTO v_total_expenses, v_paid_expenses, v_pending_expenses
    FROM public.accounting_expenses
    WHERE project_id = p_project_id
      AND status <> 'Cancelled';

    -- 3. Invoiced Revenue: strictly from accounting_invoices (excluding Draft, Cancelled, Credit Noted)
    SELECT COALESCE(SUM(grand_total), 0)
    INTO v_total_invoiced
    FROM public.accounting_invoices
    WHERE project_id = p_project_id
      AND status NOT IN ('DRAFT', 'CANCELLED', 'CREDIT_NOTED');

    -- If no new invoices exist yet for this project, fallback to legacy project income
    -- to maintain 100% backward compatibility for pre-existing projects!
    IF v_total_invoiced = 0 THEN
        SELECT COALESCE(SUM(total_amount), 0)
        INTO v_total_invoiced
        FROM public.accounting_income
        WHERE project_id = p_project_id
          AND status <> 'Cancelled'
          AND invoice_id IS NULL;
    END IF;

    -- 4. Received Revenue:
    -- Part A: Allocated receipts against project invoices
    SELECT COALESCE(SUM(ra.allocated_amount), 0)
    INTO v_allocated_receipts
    FROM public.accounting_receipt_allocations ra
    JOIN public.accounting_invoices inv ON ra.invoice_id = inv.id
    WHERE inv.project_id = p_project_id;

    -- Part B: Direct project income that is NOT linked to an invoice (legacy / direct receipts)
    SELECT COALESCE(SUM(received_amount), 0)
    INTO v_direct_income
    FROM public.accounting_income
    WHERE project_id = p_project_id
      AND status <> 'Cancelled'
      AND invoice_id IS NULL;

    v_total_received := v_allocated_receipts + v_direct_income;

    -- 5. Outstanding Receivables:
    -- Invoiced amount minus settled amount
    v_pending_receivables := GREATEST(0, v_total_invoiced - v_total_received);

    -- 6. Profitability & Margins
    v_net_profit := v_total_received - v_paid_expenses;

    IF v_total_received > 0 THEN
        v_margin_pct := ROUND(((v_net_profit / v_total_received) * 100)::NUMERIC, 2);
    ELSE
        v_margin_pct := 0.00;
    END IF;

    -- 7. Budget Utilization
    IF v_allocated_budget > 0 THEN
        v_budget_utilization_pct := ROUND(((v_total_expenses / v_allocated_budget) * 100)::NUMERIC, 2);
        v_budget_remaining := v_allocated_budget - v_total_expenses;
    ELSE
        v_budget_utilization_pct := 0.00;
        v_budget_remaining := -v_total_expenses;
    END IF;

    RETURN jsonb_build_object(
        'project_id', p_project_id,
        'allocated_budget', v_allocated_budget,
        'budget_currency', v_budget_currency,
        'total_expenses', v_total_expenses,
        'paid_expenses', v_paid_expenses,
        'pending_expenses', v_pending_expenses,
        'total_invoiced', v_total_invoiced,
        'total_received', v_total_received,
        'outstanding_receivable', v_pending_receivables,
        'net_profit', v_net_profit,
        'margin_pct', v_margin_pct,
        'budget_utilization_pct', v_budget_utilization_pct,
        'budget_remaining', v_budget_remaining
    );
END;
$$;

