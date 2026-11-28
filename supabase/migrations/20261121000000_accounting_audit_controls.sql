-- ==============================================================================
-- Migration: 20261121000000_accounting_audit_controls.sql
-- Description: Adds accounting audit controls (period locking & journal reversals)
-- ==============================================================================

-- 1. Add closed_through_date to accounting_company_settings for period locking
ALTER TABLE IF EXISTS public.accounting_company_settings 
ADD COLUMN IF NOT EXISTS closed_through_date DATE;

-- 2. Add reversal tracking columns to accounting_journal_entries
ALTER TABLE IF EXISTS public.accounting_journal_entries 
ADD COLUMN IF NOT EXISTS reversal_of_entry_id UUID REFERENCES public.accounting_journal_entries(id) ON DELETE SET NULL;

ALTER TABLE IF EXISTS public.accounting_journal_entries 
ADD COLUMN IF NOT EXISTS reversed_by_entry_id UUID REFERENCES public.accounting_journal_entries(id) ON DELETE SET NULL;

-- 3. Add performance and lookup indexes
CREATE INDEX IF NOT EXISTS idx_journal_entries_reversal_of ON public.accounting_journal_entries(reversal_of_entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_reversed_by ON public.accounting_journal_entries(reversed_by_entry_id);
