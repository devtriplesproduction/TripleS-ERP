-- ==============================================================================
-- Migration: 20270101000000_add_erp_performance_composite_indexes.sql
-- Description: Composite indexes for highest-frequency ERP queries across
--              EOD reports, time tracking, leave management, projects/tasks,
--              accounting, and sales CRM.
--              Safely checks table existence via to_regclass() so environments
--              without optional module tables still succeed cleanly.
-- ==============================================================================

DO $$
BEGIN
    -- 1. EOD Reports
    IF to_regclass('public.eod_reports') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_eod_reports_employee_date_desc
            ON public.eod_reports (employee_id, report_date DESC);

        CREATE INDEX IF NOT EXISTS idx_eod_reports_status_date_desc
            ON public.eod_reports (status, report_date DESC);
    END IF;

    -- 2. Time Tracking Sessions
    IF to_regclass('public.time_sessions') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_time_sessions_employee_date_clockin
            ON public.time_sessions (employee_id, session_date, clock_in);
    END IF;

    -- 3. Leave Requests
    IF to_regclass('public.leave_requests') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_leave_requests_employee_start_desc
            ON public.leave_requests (employee_id, start_date DESC);

        CREATE INDEX IF NOT EXISTS idx_leave_requests_status_created_desc
            ON public.leave_requests (status, created_at DESC);
    END IF;

    -- 4. Projects & Tasks
    IF to_regclass('public.tasks') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_tasks_project_status_due
            ON public.tasks (project_id, status, due_date);
    END IF;

    IF to_regclass('public.task_assignees') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_task_assignees_user_task
            ON public.task_assignees (user_id, task_id);
    END IF;

    -- 5. Accounting (Income, Expenses, Invoices)
    IF to_regclass('public.accounting_income') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_accounting_income_date_desc
            ON public.accounting_income (income_date DESC);
    END IF;

    IF to_regclass('public.accounting_expenses') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_accounting_expenses_date_desc
            ON public.accounting_expenses (expense_date DESC);
    END IF;

    IF to_regclass('public.accounting_invoices') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_accounting_invoices_status_date_desc
            ON public.accounting_invoices (status, invoice_date DESC);
    END IF;

    -- 6. Sales CRM Leads
    IF to_regclass('public.sales_leads') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_sales_leads_status_followup
            ON public.sales_leads (status, next_follow_up_date);

        CREATE INDEX IF NOT EXISTS idx_sales_leads_owner_activity_desc
            ON public.sales_leads (owner_id, last_activity_at DESC);
    END IF;
END $$;
