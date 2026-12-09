-- ==============================================================================
-- 20261209150000_quick_tasks_daily_recurring.sql
-- TripleS ERP — Daily Recurring Quick Tasks
--
-- 1. Creates public.quick_task_recurring_rules for Admin-managed daily / Mon-Sat
--    recurring Quick Task assignments.
-- 2. Extends public.quick_tasks with recurring_rule_id, occurrence_date, and
--    is_recurring plus a unique partial index for idempotent daily materialization.
-- 3. Enables strict RLS on public.quick_task_recurring_rules.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.quick_task_recurring_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_to UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  schedule_type TEXT NOT NULL DEFAULT 'daily' CHECK (schedule_type IN ('daily', 'mon_sat')),
  priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_generated_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quick_task_recurring_rules_assigned_active
  ON public.quick_task_recurring_rules(assigned_to, is_active);

CREATE INDEX IF NOT EXISTS idx_quick_task_recurring_rules_created_by
  ON public.quick_task_recurring_rules(created_by);

DROP TRIGGER IF EXISTS update_quick_task_recurring_rules_timestamp ON public.quick_task_recurring_rules;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_timestamp_column') THEN
    CREATE TRIGGER update_quick_task_recurring_rules_timestamp
      BEFORE UPDATE ON public.quick_task_recurring_rules
      FOR EACH ROW
      EXECUTE FUNCTION update_timestamp_column();
  END IF;
END $$;

ALTER TABLE public.quick_tasks
  ADD COLUMN IF NOT EXISTS recurring_rule_id UUID REFERENCES public.quick_task_recurring_rules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS occurrence_date DATE,
  ADD COLUMN IF NOT EXISTS is_recurring BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_quick_tasks_recurring_unique
  ON public.quick_tasks(recurring_rule_id, assigned_to, occurrence_date)
  WHERE recurring_rule_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_quick_tasks_assigned_occurrence
  ON public.quick_tasks(assigned_to, occurrence_date, status);

ALTER TABLE public.quick_task_recurring_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quick_task_recurring_rules_select_policy" ON public.quick_task_recurring_rules;
CREATE POLICY "quick_task_recurring_rules_select_policy"
  ON public.quick_task_recurring_rules
  FOR SELECT
  TO authenticated
  USING (
    assigned_to = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'Admin'
    )
  );

DROP POLICY IF EXISTS "quick_task_recurring_rules_insert_policy" ON public.quick_task_recurring_rules;
CREATE POLICY "quick_task_recurring_rules_insert_policy"
  ON public.quick_task_recurring_rules
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'Admin'
    )
  );

DROP POLICY IF EXISTS "quick_task_recurring_rules_update_policy" ON public.quick_task_recurring_rules;
CREATE POLICY "quick_task_recurring_rules_update_policy"
  ON public.quick_task_recurring_rules
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'Admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'Admin'
    )
  );

DROP POLICY IF EXISTS "quick_task_recurring_rules_delete_policy" ON public.quick_task_recurring_rules;
CREATE POLICY "quick_task_recurring_rules_delete_policy"
  ON public.quick_task_recurring_rules
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'Admin'
    )
  );
