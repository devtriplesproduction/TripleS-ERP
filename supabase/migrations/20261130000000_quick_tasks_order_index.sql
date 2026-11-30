-- 20261130000000_quick_tasks_order_index.sql
-- Adds order_index column to public.quick_tasks for persistent drag-and-drop prioritization.

ALTER TABLE public.quick_tasks
  ADD COLUMN IF NOT EXISTS order_index INTEGER;

CREATE INDEX IF NOT EXISTS idx_quick_tasks_order_index
  ON public.quick_tasks(order_index ASC NULLS FIRST);
