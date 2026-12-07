-- ==============================================================================
-- 20261207153000_add_hot_query_composite_indexes.sql
-- TripleS ERP — Additive Composite Indexes for Hot Query Patterns
-- Zero schema, trigger, or RLS changes.
-- ==============================================================================

DO $$
BEGIN
  -- 1. EOD Reports: (employee_id, status, report_date DESC)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'eod_reports' AND column_name = 'employee_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'eod_reports' AND column_name = 'status'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'eod_reports' AND column_name = 'report_date'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_eod_reports_emp_status_date
      ON public.eod_reports(employee_id, status, report_date DESC);
  END IF;

  -- 2. Leave Requests: (start_date DESC, created_at DESC) & (employee_id, status, start_date, end_date)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'leave_requests' AND column_name = 'start_date'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'leave_requests' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_leave_requests_start_created
      ON public.leave_requests(start_date DESC, created_at DESC);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'leave_requests' AND column_name = 'employee_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'leave_requests' AND column_name = 'status'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'leave_requests' AND column_name = 'start_date'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'leave_requests' AND column_name = 'end_date'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_leave_requests_emp_status_dates
      ON public.leave_requests(employee_id, status, start_date, end_date);
  END IF;

  -- 3. Task Assignees: (user_id, task_id) & (task_id, user_id)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'task_assignees' AND column_name = 'user_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'task_assignees' AND column_name = 'task_id'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_task_assignees_user_task
      ON public.task_assignees(user_id, task_id);
    CREATE INDEX IF NOT EXISTS idx_task_assignees_task_user
      ON public.task_assignees(task_id, user_id);
  END IF;

  -- 4. Comp-Off Ledger: (employee_id, status, created_at DESC) & (employee_id, eod_report_id)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'comp_off_ledger' AND column_name = 'employee_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'comp_off_ledger' AND column_name = 'status'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'comp_off_ledger' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_comp_off_ledger_emp_status_created
      ON public.comp_off_ledger(employee_id, status, created_at DESC);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'comp_off_ledger' AND column_name = 'employee_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'comp_off_ledger' AND column_name = 'eod_report_id'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_comp_off_ledger_emp_eod
      ON public.comp_off_ledger(employee_id, eod_report_id);
  END IF;

  -- 5. Quick Tasks: (user_id, is_completed, order_index) & (assigned_to, is_seen, created_at DESC)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'quick_tasks' AND column_name = 'user_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'quick_tasks' AND column_name = 'is_completed'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'quick_tasks' AND column_name = 'order_index'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_quick_tasks_user_completed_order
      ON public.quick_tasks(user_id, is_completed, order_index);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'quick_tasks' AND column_name = 'assigned_to'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'quick_tasks' AND column_name = 'is_seen'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'quick_tasks' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_quick_tasks_assigned_seen_created
      ON public.quick_tasks(assigned_to, is_seen, created_at DESC);
  END IF;
END $$;

