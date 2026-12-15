-- ==============================================================================
-- 20261215180000_performance_optimization_indexes.sql
-- TripleS ERP — Additive Composite Indexes for Hot Query Patterns
-- Non-destructive, idempotent (guards on information_schema.columns + IF NOT EXISTS).
-- Zero schema, trigger, or RLS changes.
-- ==============================================================================

DO $$
BEGIN
  -- 1. Attendance logs: (employee_id, date) & (date, status)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'attendance_logs' AND column_name = 'employee_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'attendance_logs' AND column_name = 'date'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_attendance_logs_emp_date
      ON public.attendance_logs(employee_id, date);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'attendance_logs' AND column_name = 'date'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'attendance_logs' AND column_name = 'status'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_attendance_logs_date_status
      ON public.attendance_logs(date, status);
  END IF;

  -- 2. EOD Reports: (report_date DESC, created_at DESC)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'eod_reports' AND column_name = 'report_date'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'eod_reports' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_eod_reports_date_created_desc
      ON public.eod_reports(report_date DESC, created_at DESC);
  END IF;

  -- 3. Tasks: (project_id, status), (assigned_to, status), (due_date)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'project_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'status'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_tasks_project_status
      ON public.tasks(project_id, status);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'assigned_to'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'status'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_tasks_assigned_status
      ON public.tasks(assigned_to, status);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'due_date'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_tasks_due_date
      ON public.tasks(due_date);
  END IF;

  -- 4. Payroll runs & items: (year, month), (payroll_run_id, employee_id), (employee_id, year, month)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payroll_runs' AND column_name = 'year'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payroll_runs' AND column_name = 'month'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_payroll_runs_year_month
      ON public.payroll_runs(year, month);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payroll_items' AND column_name = 'payroll_run_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payroll_items' AND column_name = 'employee_id'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_payroll_items_run_emp
      ON public.payroll_items(payroll_run_id, employee_id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payroll_items' AND column_name = 'employee_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payroll_items' AND column_name = 'year'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payroll_items' AND column_name = 'month'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_payroll_items_emp_year_month
      ON public.payroll_items(employee_id, year, month);
  END IF;

  -- 5. Notifications: (user_id, is_read, created_at DESC)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'user_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'is_read'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created_desc
      ON public.notifications(user_id, is_read, created_at DESC);
  END IF;

  -- 6. Time tracking sessions, breaks & screenshots
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'time_sessions' AND column_name = 'employee_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'time_sessions' AND column_name = 'session_date'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_time_sessions_emp_date_clockin
      ON public.time_sessions(employee_id, session_date, clock_in DESC);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'session_breaks' AND column_name = 'session_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'session_breaks' AND column_name = 'end_time'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_session_breaks_session_end
      ON public.session_breaks(session_id, end_time);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'session_screenshots' AND column_name = 'session_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'session_screenshots' AND column_name = 'captured_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_session_screenshots_session_captured_desc
      ON public.session_screenshots(session_id, captured_at DESC);
  END IF;

  -- 7. Support tickets, Sales leads, Meetings, Upscaling
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'erp_tickets' AND column_name = 'status'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'erp_tickets' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_erp_tickets_status_created_desc
      ON public.erp_tickets(status, created_at DESC);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sales_leads' AND column_name = 'status'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sales_leads' AND column_name = 'next_follow_up_date'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_sales_leads_status_followup
      ON public.sales_leads(status, next_follow_up_date);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'erp_meetings' AND column_name = 'end_time'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'erp_meetings' AND column_name = 'start_time'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_erp_meetings_end_start
      ON public.erp_meetings(end_time, start_time);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'upscaling_items' AND column_name = 'plan_year'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'upscaling_items' AND column_name = 'plan_month'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'upscaling_items' AND column_name = 'user_id'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_upscaling_items_year_month_user
      ON public.upscaling_items(plan_year, plan_month, user_id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'upscaling_checklist_items' AND column_name = 'item_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'upscaling_checklist_items' AND column_name = 'order_index'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_upscaling_checklist_item_order
      ON public.upscaling_checklist_items(item_id, order_index);
  END IF;
END $$;
