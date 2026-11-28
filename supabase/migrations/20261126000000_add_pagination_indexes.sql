-- ==============================================================================
-- 20261126000000_add_pagination_indexes.sql
-- TripleS ERP — Pagination & Sorting Performance Indexes
-- Safely creates indexes only when the target table and columns exist.
-- ==============================================================================

DO $$
BEGIN
  -- 1. Time Tracking Screenshots
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'session_screenshots' AND column_name = 'session_date'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'session_screenshots' AND column_name = 'captured_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_session_screenshots_date_captured
      ON public.session_screenshots(session_date, captured_at DESC, id);

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'session_screenshots' AND column_name = 'employee_id'
    ) THEN
      CREATE INDEX IF NOT EXISTS idx_session_screenshots_emp_date_captured
        ON public.session_screenshots(employee_id, session_date, captured_at DESC);
    END IF;
  END IF;

  -- 2. EOD Reports (Worklog Contribution Breakdown & EOD Review)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'eod_reports' AND column_name = 'report_date'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'eod_reports' AND column_name = 'status'
    ) THEN
      CREATE INDEX IF NOT EXISTS idx_eod_reports_status_report_date
        ON public.eod_reports(status, report_date DESC);
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'eod_reports' AND column_name = 'employee_id'
    ) THEN
      CREATE INDEX IF NOT EXISTS idx_eod_reports_employee_report_date
        ON public.eod_reports(employee_id, report_date DESC);
    END IF;
  END IF;

  -- 3. Profiles / Employees
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_profiles_created_at_desc
      ON public.profiles(created_at DESC);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'role'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'first_name'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_profiles_role_first_name
      ON public.profiles(role, first_name);
  END IF;

  -- 4. Projects & Clients
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'projects' AND column_name = 'status'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'projects' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_projects_status_created_at
      ON public.projects(status, created_at DESC);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'clients' AND column_name = 'status'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'clients' AND column_name = 'name'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_clients_status_name
      ON public.clients(status, name);
  END IF;

  -- 5. Leaves
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'leave_requests' AND column_name = 'employee_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'leave_requests' AND column_name = 'status'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'leave_requests' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_leave_requests_emp_status_created
      ON public.leave_requests(employee_id, status, created_at DESC);
  END IF;

  -- 6. Notifications
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'user_id'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_notifications_user_created_at
      ON public.notifications(user_id, created_at DESC);
  END IF;
END $$;
