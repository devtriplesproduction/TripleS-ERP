-- ==============================================================================
-- Migration: 20261125000000_performance_hardening_indexes.sql
-- Description: Composite and covering indexes on high-frequency query paths
-- DO NOT RUN AUTOMATICALLY: Propose and execute manually per MIGRATION_RUNBOOK.md
-- ==============================================================================

-- 1. Time Tracking Indexes
CREATE INDEX IF NOT EXISTS idx_time_sessions_date_clock_in 
  ON public.time_sessions(session_date, clock_in ASC);

CREATE INDEX IF NOT EXISTS idx_time_sessions_emp_date 
  ON public.time_sessions(employee_id, session_date);

CREATE INDEX IF NOT EXISTS idx_time_sessions_clock_out_null 
  ON public.time_sessions(clock_out) 
  WHERE clock_out IS NULL;

CREATE INDEX IF NOT EXISTS idx_session_screenshots_date_captured 
  ON public.session_screenshots(session_date, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_session_screenshots_session_captured 
  ON public.session_screenshots(session_id, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_session_screenshots_emp_date 
  ON public.session_screenshots(employee_id, session_date);

CREATE INDEX IF NOT EXISTS idx_activity_logs_session_start 
  ON public.activity_logs(session_id, start_time ASC);

CREATE INDEX IF NOT EXISTS idx_session_breaks_session_start 
  ON public.session_breaks(session_id, start_time ASC);

-- 2. Notifications & User Activity Indexes
CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created 
  ON public.notifications(user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_announcement_reads_user_announcement 
  ON public.announcement_reads(user_id, announcement_id);

-- 3. Projects & Project Tickets Indexes
CREATE INDEX IF NOT EXISTS idx_project_tickets_project_status 
  ON public.project_tickets(project_id, status);

CREATE INDEX IF NOT EXISTS idx_project_tickets_assigned_status 
  ON public.project_tickets(assigned_to, status);

CREATE INDEX IF NOT EXISTS idx_project_tickets_ticket_num 
  ON public.project_tickets(ticket_number);

CREATE INDEX IF NOT EXISTS idx_project_ticket_comments_ticket_created 
  ON public.project_ticket_comments(ticket_id, created_at ASC);

-- 4. Tasks & Checklists Indexes
CREATE INDEX IF NOT EXISTS idx_task_checklists_task_order 
  ON public.task_checklists(task_id, order_index ASC);

CREATE INDEX IF NOT EXISTS idx_task_assignees_user_task 
  ON public.task_assignees(user_id, task_id);

-- 5. Personal Notes & Quick Tasks Indexes
CREATE INDEX IF NOT EXISTS idx_personal_notes_user_pinned_updated 
  ON public.personal_notes(user_id, is_pinned DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_quick_tasks_assigned_to_status 
  ON public.quick_tasks(assigned_to, status);

CREATE INDEX IF NOT EXISTS idx_quick_tasks_assigned_by_status 
  ON public.quick_tasks(assigned_by, status);

-- 6. Comp-Off Ledger Optimization Indexes
CREATE INDEX IF NOT EXISTS idx_comp_off_ledger_emp_trans_created 
  ON public.comp_off_ledger(employee_id, transaction_type, created_at ASC);
