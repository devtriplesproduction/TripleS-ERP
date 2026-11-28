-- ==============================================================================
-- Migration: Add Budget Allocation to Projects
-- Adds: allocated_budget, budget_currency, budget_breakdown to public.projects
-- ==============================================================================

ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS allocated_budget NUMERIC(14, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS budget_currency TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN IF NOT EXISTS budget_breakdown JSONB DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS milestones JSONB DEFAULT '[]'::jsonb;

-- Comment for schema documentation
COMMENT ON COLUMN public.projects.allocated_budget IS 'Total allocated monetary budget for the project';
COMMENT ON COLUMN public.projects.budget_currency IS 'Currency code for project budget (e.g. INR, USD, EUR, GBP)';
COMMENT ON COLUMN public.projects.budget_breakdown IS 'JSON array of budget item categories and allocated amounts: [{"category":"Development","amount":300000}]';
COMMENT ON COLUMN public.projects.milestones IS 'JSON array of milestone structures: [{"name":"Kickoff","type":"percent","value":50,"due_date":"2026-12-01"}]';
