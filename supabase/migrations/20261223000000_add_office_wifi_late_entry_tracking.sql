-- Extend time_sessions and eod_reports with Office Wi-Fi IP detection & late entry tracking columns

ALTER TABLE public.time_sessions
  ADD COLUMN IF NOT EXISTS ip_address TEXT,
  ADD COLUMN IF NOT EXISTS is_office_wifi BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_late_entry BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS late_by_minutes INTEGER DEFAULT 0;

ALTER TABLE public.eod_reports
  ADD COLUMN IF NOT EXISTS clock_in_time TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_office_wifi BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_late_entry BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS late_by_minutes INTEGER DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_time_sessions_emp_date_clockin
  ON public.time_sessions (employee_id, session_date, clock_in ASC);
