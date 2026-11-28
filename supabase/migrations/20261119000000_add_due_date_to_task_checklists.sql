-- ==============================================================================
-- 20261119000000_add_due_date_to_task_checklists.sql
-- Add due_date column to task_checklists for Execution Checklist item scheduling
-- ==============================================================================

ALTER TABLE IF EXISTS public.task_checklists
ADD COLUMN IF NOT EXISTS due_date DATE;
