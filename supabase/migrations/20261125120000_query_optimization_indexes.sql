-- ==============================================================================
-- Migration: 20261125120000_query_optimization_indexes.sql
-- Description: Indexes on filtered, joined, and sorted columns (projectId,
--              assigneeId, status, date) for tasks, projects, EODs, leaves,
--              and announcements.
-- DO NOT RUN AUTOMATICALLY: Propose and execute manually per MIGRATION_RUNBOOK.md
-- ==============================================================================

-- 1. Tasks & Task Assignees / Comments
CREATE INDEX IF NOT EXISTS idx_tasks_project_status_order
  ON public.tasks(project_id, status, order_index ASC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tasks_status_due_date
  ON public.tasks(status, due_date);

CREATE INDEX IF NOT EXISTS idx_task_assignees_task_user
  ON public.task_assignees(task_id, user_id);

CREATE INDEX IF NOT EXISTS idx_task_comments_task_created
  ON public.task_comments(task_id, created_at ASC);

-- 2. Projects & Project Members
CREATE INDEX IF NOT EXISTS idx_projects_status_created
  ON public.projects(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_manager_status
  ON public.projects(project_manager_id, status);

CREATE INDEX IF NOT EXISTS idx_project_members_project_user
  ON public.project_members(project_id, user_id);

CREATE INDEX IF NOT EXISTS idx_project_members_user_project
  ON public.project_members(user_id, project_id);

-- 3. EOD Reports
CREATE INDEX IF NOT EXISTS idx_eod_reports_date_status
  ON public.eod_reports(report_date DESC, status);

CREATE INDEX IF NOT EXISTS idx_eod_reports_emp_date
  ON public.eod_reports(employee_id, report_date DESC);

-- 4. Leave Requests
CREATE INDEX IF NOT EXISTS idx_leave_requests_status_start
  ON public.leave_requests(status, start_date DESC);

CREATE INDEX IF NOT EXISTS idx_leave_requests_emp_start
  ON public.leave_requests(employee_id, start_date DESC);

-- 5. Announcements
CREATE INDEX IF NOT EXISTS idx_announcements_status_pinned_published
  ON public.announcements(status, pinned DESC, published_at DESC);
