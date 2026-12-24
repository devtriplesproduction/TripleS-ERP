-- ==============================================================================
-- 20261224000000_create_accounting_campaigns.sql
-- TripleS ERP — Accounting Campaign Expenses Module
-- Creates public.accounting_campaigns and public.accounting_campaign_expenses
-- with indexes, updated_at triggers, and accounting admin RLS policies.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.accounting_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  client_id UUID NULL,
  client_name TEXT NULL,
  total_budget NUMERIC(12,2) NOT NULL CHECK (total_budget >= 0),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'COMPLETED')),
  travel_budget NUMERIC(12,2) NOT NULL DEFAULT 0,
  accommodation_budget NUMERIC(12,2) NOT NULL DEFAULT 0,
  food_budget NUMERIC(12,2) NOT NULL DEFAULT 0,
  other_budget NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_accounting_campaigns_dates CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.accounting_campaign_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.accounting_campaigns(id) ON DELETE CASCADE,
  expense_date DATE NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('TRAVEL', 'ACCOMMODATION', 'FOOD', 'OTHER')),
  description TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL DEFAULT 'ONLINE' CHECK (payment_method IN ('ONLINE', 'CASH', 'UPI', 'CARD', 'BANK_TRANSFER')),
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_campaigns_status_start
  ON public.accounting_campaigns (status, start_date DESC);

CREATE INDEX IF NOT EXISTS idx_accounting_campaign_expenses_campaign_date
  ON public.accounting_campaign_expenses (campaign_id, expense_date DESC);

ALTER TABLE public.accounting_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_campaign_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "accounting_campaigns_admin_all" ON public.accounting_campaigns;
CREATE POLICY "accounting_campaigns_admin_all"
  ON public.accounting_campaigns
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND lower(coalesce(p.role, '')) IN ('admin', 'super admin', 'superadmin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND lower(coalesce(p.role, '')) IN ('admin', 'super admin', 'superadmin')
    )
  );

DROP POLICY IF EXISTS "accounting_campaigns_service_role_all" ON public.accounting_campaigns;
CREATE POLICY "accounting_campaigns_service_role_all"
  ON public.accounting_campaigns
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "accounting_campaign_expenses_admin_all" ON public.accounting_campaign_expenses;
CREATE POLICY "accounting_campaign_expenses_admin_all"
  ON public.accounting_campaign_expenses
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND lower(coalesce(p.role, '')) IN ('admin', 'super admin', 'superadmin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND lower(coalesce(p.role, '')) IN ('admin', 'super admin', 'superadmin')
    )
  );

DROP POLICY IF EXISTS "accounting_campaign_expenses_service_role_all" ON public.accounting_campaign_expenses;
CREATE POLICY "accounting_campaign_expenses_service_role_all"
  ON public.accounting_campaign_expenses
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
