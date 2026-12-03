-- ==============================================================================
-- Migration: Ensure Project Budget Columns Exist on public.projects
-- Fixes Postgres 42703 ("column projects.allocated_budget does not exist")
-- when 20261121180000_add_project_budget_allocation.sql was not yet applied.
-- ==============================================================================

ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS allocated_budget NUMERIC(14, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS budget_currency TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN IF NOT EXISTS budget_breakdown JSONB DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS milestones JSONB DEFAULT '[]'::jsonb;

NOTIFY pgrst, 'reload schema';
