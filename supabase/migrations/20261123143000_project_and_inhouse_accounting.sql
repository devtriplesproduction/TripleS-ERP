-- ==============================================================================
-- Migration: 20261123143000_project_and_inhouse_accounting.sql
-- Description: Project-Wise and In-House Expense & Income Management in Accounting
-- Adds:
--  1. public.accounting_vendors (Vendor master directory)
--  2. public.accounting_cost_centers (Cost center / departmental accounting)
--  3. project_id, expense_scope, vendor_id, cost_center_id, needs_project_review to accounting_expenses
--  4. project_id, income_scope, income_nature, needs_project_review to accounting_income; customer_name nullable
--  5. project_id, cost_center_id to accounting_journal_lines and accounting_ledger
--  6. project_id, milestone_id to accounting_receivables
--  7. Backfill existing records based on campaign_project match against projects.name
--  8. RPC functions: project_financial_summary, project_expense_by_category
-- ==============================================================================

-- 1. Vendors Master Table
CREATE TABLE IF NOT EXISTS public.accounting_vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    gstin TEXT,
    pan TEXT,
    contact_email TEXT,
    contact_phone TEXT,
    payment_terms TEXT DEFAULT 'Net 30',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_vendors_name ON public.accounting_vendors(name);
CREATE INDEX IF NOT EXISTS idx_accounting_vendors_active ON public.accounting_vendors(is_active);

-- Enable RLS for accounting_vendors
ALTER TABLE public.accounting_vendors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow authenticated read accounting_vendors" ON public.accounting_vendors FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert accounting_vendors" ON public.accounting_vendors FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update accounting_vendors" ON public.accounting_vendors FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow authenticated delete accounting_vendors" ON public.accounting_vendors FOR DELETE TO authenticated USING (true);

-- 2. Cost Centers Table
CREATE TABLE IF NOT EXISTS public.accounting_cost_centers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    department TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_cost_centers_code ON public.accounting_cost_centers(code);
CREATE INDEX IF NOT EXISTS idx_accounting_cost_centers_active ON public.accounting_cost_centers(is_active);

-- Enable RLS for accounting_cost_centers
ALTER TABLE public.accounting_cost_centers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow authenticated read accounting_cost_centers" ON public.accounting_cost_centers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert accounting_cost_centers" ON public.accounting_cost_centers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update accounting_cost_centers" ON public.accounting_cost_centers FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow authenticated delete accounting_cost_centers" ON public.accounting_cost_centers FOR DELETE TO authenticated USING (true);

-- Seed initial default cost centers
INSERT INTO public.accounting_cost_centers (code, name, department)
VALUES
    ('CC-GEN', 'General Operations & Administration', 'Operations'),
    ('CC-TECH', 'Technology & Infrastructure', 'Engineering'),
    ('CC-MKTG', 'Marketing & Sales Development', 'Marketing'),
    ('CC-CREATIVE', 'Creative & Design Studio', 'Design'),
    ('CC-HR', 'Human Resources & Talent Management', 'HR')
ON CONFLICT (code) DO NOTHING;

-- 3. Enhance public.accounting_expenses
ALTER TABLE public.accounting_expenses
    ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS expense_scope TEXT NOT NULL DEFAULT 'IN_HOUSE_OVERHEAD',
    ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES public.accounting_vendors(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cost_center_id UUID REFERENCES public.accounting_cost_centers(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS needs_project_review BOOLEAN NOT NULL DEFAULT false;

-- Indexes on expenses
CREATE INDEX IF NOT EXISTS idx_accounting_expenses_project ON public.accounting_expenses(project_id);
CREATE INDEX IF NOT EXISTS idx_accounting_expenses_scope ON public.accounting_expenses(expense_scope);
CREATE INDEX IF NOT EXISTS idx_accounting_expenses_vendor ON public.accounting_expenses(vendor_id);
CREATE INDEX IF NOT EXISTS idx_accounting_expenses_cost_center ON public.accounting_expenses(cost_center_id);
CREATE INDEX IF NOT EXISTS idx_accounting_expenses_needs_review ON public.accounting_expenses(needs_project_review);

-- 4. Enhance public.accounting_income
ALTER TABLE public.accounting_income
    ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS income_scope TEXT NOT NULL DEFAULT 'PROJECT_SERVICE',
    ADD COLUMN IF NOT EXISTS income_nature TEXT NOT NULL DEFAULT 'OPERATING',
    ADD COLUMN IF NOT EXISTS needs_project_review BOOLEAN NOT NULL DEFAULT false;

-- Make customer_name nullable for non-client in-house income
ALTER TABLE public.accounting_income ALTER COLUMN customer_name DROP NOT NULL;

-- Indexes on income
CREATE INDEX IF NOT EXISTS idx_accounting_income_project ON public.accounting_income(project_id);
CREATE INDEX IF NOT EXISTS idx_accounting_income_scope ON public.accounting_income(income_scope);
CREATE INDEX IF NOT EXISTS idx_accounting_income_nature ON public.accounting_income(income_nature);
CREATE INDEX IF NOT EXISTS idx_accounting_income_needs_review ON public.accounting_income(needs_project_review);

-- 5. Enhance public.accounting_journal_lines & accounting_ledger
ALTER TABLE public.accounting_journal_lines
    ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cost_center_id UUID REFERENCES public.accounting_cost_centers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_journal_lines_project ON public.accounting_journal_lines(project_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_cost_center ON public.accounting_journal_lines(cost_center_id);

ALTER TABLE public.accounting_ledger
    ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cost_center_id UUID REFERENCES public.accounting_cost_centers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_accounting_ledger_project ON public.accounting_ledger(project_id);
CREATE INDEX IF NOT EXISTS idx_accounting_ledger_cost_center ON public.accounting_ledger(cost_center_id);

-- 6. Enhance public.accounting_receivables (if table exists)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'accounting_receivables' AND table_schema = 'public') THEN
        ALTER TABLE public.accounting_receivables
            ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
            ADD COLUMN IF NOT EXISTS milestone_id TEXT;
        CREATE INDEX IF NOT EXISTS idx_receivables_project ON public.accounting_receivables(project_id);
        CREATE INDEX IF NOT EXISTS idx_receivables_milestone ON public.accounting_receivables(milestone_id);
    END IF;
END $$;

-- 7. Backfill Existing Data
-- Backfill Expenses: Match campaign_project to projects.name
DO $$
DECLARE
    matched_count INT := 0;
BEGIN
    -- Update expenses where campaign_project matches projects.name
    UPDATE public.accounting_expenses e
    SET 
        project_id = p.id,
        expense_scope = 'PROJECT_DIRECT',
        needs_project_review = false
    FROM public.projects p
    WHERE e.project_id IS NULL
      AND e.campaign_project IS NOT NULL
      AND TRIM(e.campaign_project) <> ''
      AND LOWER(TRIM(e.campaign_project)) = LOWER(TRIM(p.name));

    -- Mark remaining unlinked expenses that have a non-empty campaign_project as needing review
    UPDATE public.accounting_expenses
    SET 
        expense_scope = 'IN_HOUSE_OVERHEAD',
        needs_project_review = true
    WHERE project_id IS NULL
      AND campaign_project IS NOT NULL
      AND TRIM(campaign_project) <> '';

    -- Expenses with no campaign_project are standard in-house overheads
    UPDATE public.accounting_expenses
    SET 
        expense_scope = 'IN_HOUSE_OVERHEAD',
        needs_project_review = false
    WHERE project_id IS NULL
      AND (campaign_project IS NULL OR TRIM(campaign_project) = '');
END $$;

-- Backfill Income: Match campaign_project to projects.name
DO $$
BEGIN
    -- Update income where campaign_project matches projects.name
    UPDATE public.accounting_income i
    SET 
        project_id = p.id,
        income_scope = 'PROJECT_SERVICE',
        income_nature = 'OPERATING',
        needs_project_review = false
    FROM public.projects p
    WHERE i.project_id IS NULL
      AND i.campaign_project IS NOT NULL
      AND TRIM(i.campaign_project) <> ''
      AND LOWER(TRIM(i.campaign_project)) = LOWER(TRIM(p.name));

    -- Income with category 'Other Income' or where client is null defaults to in-house
    UPDATE public.accounting_income
    SET 
        income_scope = 'IN_HOUSE_OTHER',
        income_nature = 'NON_OPERATING',
        needs_project_review = false
    WHERE project_id IS NULL
      AND (category = 'Other Income' OR customer_name IS NULL OR TRIM(customer_name) = '' OR customer_name ILIKE '%Internal%' OR customer_name ILIKE '%Bank%');

    -- Retainer Services category
    UPDATE public.accounting_income
    SET 
        income_scope = 'RETAINER',
        income_nature = 'OPERATING',
        needs_project_review = false
    WHERE project_id IS NULL
      AND category = 'Retainer Services';

    -- Remaining unlinked income entries with campaign_project get flagged for review
    UPDATE public.accounting_income
    SET 
        needs_project_review = true
    WHERE project_id IS NULL
      AND campaign_project IS NOT NULL
      AND TRIM(campaign_project) <> ''
      AND income_scope = 'PROJECT_SERVICE';
END $$;

-- 8. Add Constraints now that data is backfilled
DO $$
BEGIN
    -- Expenses scope check
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_accounting_expenses_scope') THEN
        ALTER TABLE public.accounting_expenses
            ADD CONSTRAINT chk_accounting_expenses_scope
            CHECK (expense_scope IN ('IN_HOUSE_OVERHEAD', 'PROJECT_DIRECT', 'CLIENT_BILLABLE'));
    END IF;

    -- Expenses scope-project consistency check: project_id required for project scopes; null for in-house
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_accounting_expenses_project_link') THEN
        ALTER TABLE public.accounting_expenses
            ADD CONSTRAINT chk_accounting_expenses_project_link
            CHECK (
                (expense_scope = 'IN_HOUSE_OVERHEAD' AND project_id IS NULL)
                OR (expense_scope IN ('PROJECT_DIRECT', 'CLIENT_BILLABLE') AND project_id IS NOT NULL)
            );
    END IF;

    -- Income scope check
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_accounting_income_scope') THEN
        ALTER TABLE public.accounting_income
            ADD CONSTRAINT chk_accounting_income_scope
            CHECK (income_scope IN ('PROJECT_SERVICE', 'RETAINER', 'IN_HOUSE_OTHER'));
    END IF;

    -- Income nature check
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_accounting_income_nature') THEN
        ALTER TABLE public.accounting_income
            ADD CONSTRAINT chk_accounting_income_nature
            CHECK (income_nature IN ('OPERATING', 'NON_OPERATING'));
    END IF;

    -- Income scope-project consistency check: in-house must have null project_id
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_accounting_income_project_link') THEN
        ALTER TABLE public.accounting_income
            ADD CONSTRAINT chk_accounting_income_project_link
            CHECK (
                (income_scope = 'IN_HOUSE_OTHER' AND project_id IS NULL)
                OR (income_scope = 'PROJECT_SERVICE' AND project_id IS NOT NULL)
                OR (income_scope = 'RETAINER')
            );
    END IF;

    -- Income customer_name check: required for project_service and retainer, optional for in_house_other
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_accounting_income_customer_required') THEN
        ALTER TABLE public.accounting_income
            ADD CONSTRAINT chk_accounting_income_customer_required
            CHECK (
                (income_scope IN ('PROJECT_SERVICE', 'RETAINER') AND customer_name IS NOT NULL AND TRIM(customer_name) <> '')
                OR (income_scope = 'IN_HOUSE_OTHER')
            );
    END IF;
END $$;

-- 9. RPC Functions & Analytical Summaries

-- Function: project_financial_summary(p_project_id)
CREATE OR REPLACE FUNCTION public.project_financial_summary(p_project_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_budget NUMERIC(15, 2) := 0;
    v_currency TEXT := 'INR';
    v_total_expenses NUMERIC(15, 2) := 0;
    v_paid_expenses NUMERIC(15, 2) := 0;
    v_pending_expenses NUMERIC(15, 2) := 0;
    v_total_invoiced NUMERIC(15, 2) := 0;
    v_total_received NUMERIC(15, 2) := 0;
    v_pending_receivables NUMERIC(15, 2) := 0;
    v_net_profit NUMERIC(15, 2) := 0;
    v_margin_pct NUMERIC(6, 2) := 0;
    v_budget_utilization_pct NUMERIC(6, 2) := 0;
    v_budget_remaining NUMERIC(15, 2) := 0;
BEGIN
    -- Fetch allocated budget from projects
    SELECT 
        COALESCE(allocated_budget, 0),
        COALESCE(budget_currency, 'INR')
    INTO v_budget, v_currency
    FROM public.projects
    WHERE id = p_project_id;

    -- Aggregate actual expenses for this project
    SELECT 
        COALESCE(SUM(total_amount), 0),
        COALESCE(SUM(paid_amount), 0),
        COALESCE(SUM(pending_amount), 0)
    INTO v_total_expenses, v_paid_expenses, v_pending_expenses
    FROM public.accounting_expenses
    WHERE project_id = p_project_id
      AND status <> 'Cancelled';

    -- Aggregate revenue / income for this project
    SELECT 
        COALESCE(SUM(total_amount), 0),
        COALESCE(SUM(received_amount), 0),
        COALESCE(SUM(pending_amount), 0)
    INTO v_total_invoiced, v_total_received, v_pending_receivables
    FROM public.accounting_income
    WHERE project_id = p_project_id
      AND status <> 'Cancelled';

    -- Computed metrics
    v_net_profit := v_total_received - v_total_expenses;
    v_budget_remaining := v_budget - v_total_expenses;

    IF v_total_received > 0 THEN
        v_margin_pct := ROUND(((v_net_profit / v_total_received) * 100)::numeric, 2);
    ELSE
        v_margin_pct := 0;
    END IF;

    IF v_budget > 0 THEN
        v_budget_utilization_pct := ROUND(((v_total_expenses / v_budget) * 100)::numeric, 2);
    ELSE
        v_budget_utilization_pct := 0;
    END IF;

    RETURN jsonb_build_object(
        'project_id', p_project_id,
        'allocated_budget', v_budget,
        'budget_currency', v_currency,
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

-- Function: project_expense_by_category(p_project_id)
CREATE OR REPLACE FUNCTION public.project_expense_by_category(p_project_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_result JSONB;
BEGIN
    SELECT jsonb_agg(
        jsonb_build_object(
            'category', category,
            'actual_spent', total_cat,
            'expense_count', cnt
        )
    )
    INTO v_result
    FROM (
        SELECT 
            category,
            SUM(total_amount) as total_cat,
            COUNT(*) as cnt
        FROM public.accounting_expenses
        WHERE project_id = p_project_id
          AND status <> 'Cancelled'
        GROUP BY category
        ORDER BY total_cat DESC
    ) sub;

    RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;
