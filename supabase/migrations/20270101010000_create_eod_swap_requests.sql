-- ==============================================================================
-- Migration: 20270101010000_create_eod_swap_requests.sql
-- TripleS ERP — Missing EOD Swap / Backdated Recovery Requests
-- Enables employees to request backdated EOD submission for missed dates
-- within open (unfinalized) payroll months, verified by Time Tracker snapshots
-- and approved by Admin/HR into eod_reports.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.eod_swap_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    missed_date DATE NOT NULL,
    tasks_accomplished TEXT NOT NULL,
    office_hours NUMERIC NOT NULL CHECK (office_hours > 0 AND office_hours <= 24),
    location VARCHAR(50) NOT NULL DEFAULT 'Office' CHECK (location IN ('Office', 'Field', 'Work From Home')),
    blockers TEXT NOT NULL DEFAULT '',
    job_card_numbers TEXT DEFAULT '',
    tomorrows_plan TEXT NOT NULL DEFAULT '',
    photo_url TEXT,
    role_context TEXT NOT NULL DEFAULT 'Employee',
    swap_reason TEXT NOT NULL,
    tracker_snapshot JSONB,
    status VARCHAR(20) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    review_remarks TEXT,
    resulting_eod_id UUID REFERENCES public.eod_reports(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Only one active (Pending or Approved) swap request per employee per missed_date
CREATE UNIQUE INDEX IF NOT EXISTS uq_eod_swap_active_per_day
    ON public.eod_swap_requests (employee_id, missed_date)
    WHERE status IN ('Pending', 'Approved');

CREATE INDEX IF NOT EXISTS idx_eod_swap_status_date
    ON public.eod_swap_requests (status, missed_date DESC);

CREATE INDEX IF NOT EXISTS idx_eod_swap_employee_date
    ON public.eod_swap_requests (employee_id, missed_date DESC);

-- Auto-update updated_at if helper exists
DROP TRIGGER IF EXISTS update_eod_swap_requests_timestamp ON public.eod_swap_requests;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_timestamp_column') THEN
    CREATE TRIGGER update_eod_swap_requests_timestamp
      BEFORE UPDATE ON public.eod_swap_requests
      FOR EACH ROW
      EXECUTE FUNCTION update_timestamp_column();
  END IF;
END $$;

-- Row Level Security (strict isolation)
ALTER TABLE public.eod_swap_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "eod_swap_select_own_or_admin_hr" ON public.eod_swap_requests;
CREATE POLICY "eod_swap_select_own_or_admin_hr"
    ON public.eod_swap_requests
    FOR SELECT
    TO authenticated
    USING (
        auth.uid() = employee_id
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND UPPER(COALESCE(p.role, '')) IN ('ADMIN', 'SUPER_ADMIN', 'SUPER ADMIN', 'HR')
        )
    );

DROP POLICY IF EXISTS "eod_swap_insert_own" ON public.eod_swap_requests;
CREATE POLICY "eod_swap_insert_own"
    ON public.eod_swap_requests
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = employee_id);

DROP POLICY IF EXISTS "eod_swap_update_own_or_admin_hr" ON public.eod_swap_requests;
CREATE POLICY "eod_swap_update_own_or_admin_hr"
    ON public.eod_swap_requests
    FOR UPDATE
    TO authenticated
    USING (
        auth.uid() = employee_id
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND UPPER(COALESCE(p.role, '')) IN ('ADMIN', 'SUPER_ADMIN', 'SUPER ADMIN', 'HR')
        )
    );
