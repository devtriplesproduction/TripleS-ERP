-- ==============================================================================
-- 20261203000000_quick_tasks_eod_sync.sql
-- TripleS ERP — Quick Task Completion -> Today's EOD Handoff Persistence
--
-- 1. Adds eod_synced_at and eod_report_date to public.quick_tasks so completed
--    tasks transferred to EOD are hidden from active Quick Tasks lists without
--    losing audit history.
-- 2. Creates public.eod_completed_quick_tasks to persistently stage completed
--    Quick Task lines per employee per IST report_date until/after EOD submit.
-- ==============================================================================

ALTER TABLE public.quick_tasks
  ADD COLUMN IF NOT EXISTS eod_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS eod_report_date DATE;

CREATE INDEX IF NOT EXISTS idx_quick_tasks_eod_synced_at
  ON public.quick_tasks(assigned_to, eod_synced_at);

CREATE TABLE IF NOT EXISTS public.eod_completed_quick_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  quick_task_id UUID REFERENCES public.quick_tasks(id) ON DELETE SET NULL,
  task_text TEXT NOT NULL,
  report_date DATE NOT NULL,
  consumed_in_eod BOOLEAN NOT NULL DEFAULT false,
  completed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eod_completed_quick_tasks_emp_date
  ON public.eod_completed_quick_tasks(employee_id, report_date, created_at ASC);

DROP INDEX IF EXISTS idx_eod_completed_quick_tasks_task_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_eod_completed_quick_tasks_task_unique
  ON public.eod_completed_quick_tasks(quick_task_id);

ALTER TABLE public.eod_completed_quick_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "eod_completed_quick_tasks_select_policy" ON public.eod_completed_quick_tasks;
CREATE POLICY "eod_completed_quick_tasks_select_policy"
  ON public.eod_completed_quick_tasks
  FOR SELECT
  TO authenticated
  USING (
    employee_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role IN ('Admin', 'HR')
    )
  );

DROP POLICY IF EXISTS "eod_completed_quick_tasks_insert_policy" ON public.eod_completed_quick_tasks;
CREATE POLICY "eod_completed_quick_tasks_insert_policy"
  ON public.eod_completed_quick_tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    employee_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'Admin'
    )
  );

DROP POLICY IF EXISTS "eod_completed_quick_tasks_update_policy" ON public.eod_completed_quick_tasks;
CREATE POLICY "eod_completed_quick_tasks_update_policy"
  ON public.eod_completed_quick_tasks
  FOR UPDATE
  TO authenticated
  USING (
    employee_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role IN ('Admin', 'HR')
    )
  )
  WITH CHECK (
    employee_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role IN ('Admin', 'HR')
    )
  );

DROP POLICY IF EXISTS "eod_completed_quick_tasks_delete_policy" ON public.eod_completed_quick_tasks;
CREATE POLICY "eod_completed_quick_tasks_delete_policy"
  ON public.eod_completed_quick_tasks
  FOR DELETE
  TO authenticated
  USING (
    employee_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'Admin'
    )
  );
