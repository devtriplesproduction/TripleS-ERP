-- Migration: Create payroll_payslip_dispatches table for tracking automated salary slip emails & notifications
-- Strict sender enforcement: hr@triplesproduction.com

CREATE TABLE IF NOT EXISTS public.payroll_payslip_dispatches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_run_id UUID REFERENCES public.payroll_runs(id) ON DELETE SET NULL,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL CHECK (month >= 1 AND month <= 12),
  employee_id TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  employee_name TEXT,
  recipient_email TEXT,
  sender_email TEXT NOT NULL DEFAULT 'hr@triplesproduction.com' CHECK (lower(sender_email) = 'hr@triplesproduction.com'),
  net_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
  email_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (email_status IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED')),
  notification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (notification_status IN ('PENDING', 'SENT', 'FAILED')),
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  retried_count INTEGER NOT NULL DEFAULT 0,
  triggered_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_payroll_payslip_dispatches_period_employee UNIQUE (year, month, employee_id)
);

CREATE INDEX IF NOT EXISTS idx_payslip_dispatches_year_month
  ON public.payroll_payslip_dispatches (year, month);

CREATE INDEX IF NOT EXISTS idx_payslip_dispatches_email_status
  ON public.payroll_payslip_dispatches (email_status);

CREATE INDEX IF NOT EXISTS idx_payslip_dispatches_user_id
  ON public.payroll_payslip_dispatches (user_id);

-- Row Level Security
ALTER TABLE public.payroll_payslip_dispatches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin and HR can view payslip dispatches" ON public.payroll_payslip_dispatches;
CREATE POLICY "Admin and HR can view payslip dispatches"
  ON public.payroll_payslip_dispatches
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role IN ('Admin', 'HR')
    )
  );

DROP POLICY IF EXISTS "Admin and HR can manage payslip dispatches" ON public.payroll_payslip_dispatches;
CREATE POLICY "Admin and HR can manage payslip dispatches"
  ON public.payroll_payslip_dispatches
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role IN ('Admin', 'HR')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role IN ('Admin', 'HR')
    )
  );

-- Ensure employees can see their own notifications via Realtime if table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'notifications'
  ) THEN
    ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;
