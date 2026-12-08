-- ==============================================================================
-- Migration: Ensure Payroll Tables & All Snapshot Columns Exist (Idempotent)
-- Description: Fixes cases where 20261002000001_create_payroll_tables.sql ran
--              before 20261102000000_complete_payroll_system.sql, causing
--              CREATE TABLE IF NOT EXISTS public.payroll_items to skip adding
--              new snapshot columns.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.payroll_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    year INTEGER NOT NULL CHECK (year >= 2000 AND year <= 2100),
    month INTEGER NOT NULL CHECK (month >= 1 AND month <= 12),
    status VARCHAR(50) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'CALCULATED', 'REVIEWED', 'APPROVED', 'FINALIZED')),
    total_employees INTEGER NOT NULL DEFAULT 0,
    total_payout NUMERIC(14, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finalized_at TIMESTAMPTZ,
    finalized_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    UNIQUE(year, month)
    UNIQUE(year, month)
);

CREATE TABLE IF NOT EXISTS public.payroll_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payroll_run_id UUID NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES public.employee_onboarding(id) ON DELETE CASCADE,
    salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
    standard_hours NUMERIC(8, 2) NOT NULL DEFAULT 208,
    actual_worked_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    credited_leave_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    paid_holiday_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    wfh_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    extra_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    short_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    total_paid_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    overtime_pay NUMERIC(12, 2) NOT NULL DEFAULT 0,
    unpaid_leave_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
    short_hours_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
    gross_pay NUMERIC(12, 2) NOT NULL DEFAULT 0,
    net_payable NUMERIC(12, 2) NOT NULL DEFAULT 0,
    is_locked BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(payroll_run_id, employee_id)
);

-- Ensure all columns required by finalizePayrollRun exist on public.payroll_items
ALTER TABLE public.payroll_items
    ADD COLUMN IF NOT EXISTS name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS department VARCHAR(100),
    ADD COLUMN IF NOT EXISTS designation VARCHAR(100),
    ADD COLUMN IF NOT EXISTS employee_id_number VARCHAR(100),
    ADD COLUMN IF NOT EXISTS unpaid_leave_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS days_full_day NUMERIC(6, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS days_half_day NUMERIC(6, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS days_unpaid_leave_eod NUMERIC(6, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS days_absent NUMERIC(6, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS payable_worked_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS payable_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS comp_off_minutes_earned NUMERIC(10, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS attendance_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS manual_deductions NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_deductions NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS has_payroll_data BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- Ensure indexes exist
CREATE INDEX IF NOT EXISTS idx_payroll_runs_year_month ON public.payroll_runs(year, month);
CREATE INDEX IF NOT EXISTS idx_payroll_items_run_emp ON public.payroll_items(payroll_run_id, employee_id);
CREATE INDEX IF NOT EXISTS idx_payroll_items_emp ON public.payroll_items(employee_id);
