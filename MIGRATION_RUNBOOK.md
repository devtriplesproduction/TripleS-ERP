# TripleS-ERP Database Migration Runbook

**Target:** Remote Supabase Production Database (`sfjerymoxnolxblhelho.supabase.co`)  
**Scope:** Applying pending migrations from October & November 2026 to resolve `PGRST205` schema errors and eliminate disk fallback I/O.  
**Prepared by:** Performance Engineering  
**Date:** November 23, 2026  

---

## ⚠️ Pre-Flight Safety & Backup Instructions

Before running any SQL script on production:

1. **Create an Immediate Supabase Snapshot / Backup:**
   * Go to **Supabase Dashboard** $\rightarrow$ Project **`sfjerymoxnolxblhelho`** $\rightarrow$ **Database** $\rightarrow$ **Backups**.
   * Click **Take Backup Now** (or verify the automated daily backup timestamp).
   * Or run local CLI dump if configured:
     ```bash
     supabase db dump -f supabase/backup_pre_migration_$(date +%Y%m%d_%H%M%S).sql
     ```
2. **Maintenance Notice:**
   * Perform during low-activity hours to prevent table lock contention.

---

## 1. Migration Execution Order

Execute the migration scripts in the **exact numerical order** below via the **Supabase Dashboard $\rightarrow$ SQL Editor**:

| Step | Migration File | Target Table(s) / Changes | Purpose |
| :---: | :--- | :--- | :--- |
| **1** | `supabase/migrations/20261016000000_create_task_checklists.sql` | `public.task_checklists` | Task sub-items & checklist persistence |
| **2** | `supabase/migrations/20261017000000_create_security_audit_logs.sql` | `public.security_audit_logs` | Append-only security audit trail |
| **3** | `supabase/migrations/20261018000000_create_personal_notes.sql` | `public.personal_notes` | Private employee personal notes |
| **4** | `supabase/migrations/20261019000000_create_quick_tasks.sql` | `public.quick_tasks` | Non-project casual task assignments |
| **5** | `supabase/migrations/20261021000000_user_notification_cleared.sql` | `public.user_notification_clears` | Per-user notification feed clearing |
| **6** | `supabase/migrations/20261027000000_create_accounting_module.sql` | `bank_accounts`, `accounting_income`, `accounting_expenses`, `accounting_ledger`, `accounting_company_settings` | Full accounting database tables |
| **7** | `supabase/migrations/20261119000000_add_due_date_to_task_checklists.sql` | `task_checklists.due_date` | Adds due_date column to task checklists |
| **8** | `supabase/migrations/20261119180000_create_project_tickets_system.sql` | `project_tickets`, `project_ticket_comments`, `project_ticket_attachments` | Project tickets & ticketing module |
| **9** | `supabase/migrations/20261125000000_performance_hardening_indexes.sql` | Composite indexes on `time_sessions`, `session_screenshots`, `notifications`, etc. | Production query performance hardening |

---

## 2. Post-Migration Verification Queries

Run the following SQL block in the Supabase SQL Editor to verify that all 11 tables, sequences, and RLS policies are active:

```sql
SELECT 
    table_name,
    (SELECT count(*) FROM information_schema.columns WHERE columns.table_name = tables.table_name AND table_schema = 'public') AS column_count,
    rowsecurity AS rls_enabled
FROM information_schema.tables 
JOIN pg_tables ON pg_tables.tablename = tables.table_name AND pg_tables.schemaname = 'public'
WHERE table_name IN (
    'task_checklists',
    'security_audit_logs',
    'personal_notes',
    'quick_tasks',
    'user_notification_clears',
    'bank_accounts',
    'accounting_income',
    'accounting_expenses',
    'accounting_ledger',
    'accounting_company_settings',
    'project_tickets'
)
ORDER BY table_name;
```

**Expected Result:** 11 rows returned with `rls_enabled = true`.

---

## 3. Data Import for Accounting Store (`scratch/accounting_store.json`)

Once Migration #6 is executed on Supabase, import the 5.02 MB of accumulated accounting data:

### Step 3.1: Dry-Run Verification (Read-Only)
```bash
node scripts/import_accounting_store.cjs --dry-run
```
*Outputs the total record count for bank accounts, income, expenses, and ledger transactions without modifying the database.*

### Step 3.2: Production Import (Idempotent Upsert)
```bash
node scripts/import_accounting_store.cjs --commit
```
*Safely upserts all records into `bank_accounts`, `accounting_income`, `accounting_expenses`, and `accounting_ledger`.*
*The source JSON file `scratch/accounting_store.json` remains completely untouched.*

---

## 4. Rollback Plan

If an unexpected error occurs during migration, execute the corresponding rollback block:

```sql
-- Rollback Performance Hardening Indexes
DROP INDEX IF EXISTS idx_time_sessions_date_clock_in;
DROP INDEX IF EXISTS idx_time_sessions_emp_date;
DROP INDEX IF EXISTS idx_time_sessions_clock_out_null;
DROP INDEX IF EXISTS idx_session_screenshots_date_captured;
DROP INDEX IF EXISTS idx_session_screenshots_session_captured;
DROP INDEX IF EXISTS idx_session_screenshots_emp_date;
DROP INDEX IF EXISTS idx_activity_logs_session_start;
DROP INDEX IF EXISTS idx_session_breaks_session_start;
DROP INDEX IF EXISTS idx_notifications_user_read_created;
DROP INDEX IF EXISTS idx_announcement_reads_user_announcement;
DROP INDEX IF EXISTS idx_project_tickets_project_status;
DROP INDEX IF EXISTS idx_project_tickets_assigned_status;
DROP INDEX IF EXISTS idx_project_tickets_ticket_num;
DROP INDEX IF EXISTS idx_project_ticket_comments_ticket_created;
DROP INDEX IF EXISTS idx_task_checklists_task_order;
DROP INDEX IF EXISTS idx_task_assignees_user_task;
DROP INDEX IF EXISTS idx_personal_notes_user_pinned_updated;
DROP INDEX IF EXISTS idx_quick_tasks_assigned_to_status;
DROP INDEX IF EXISTS idx_quick_tasks_assigned_by_status;
DROP INDEX IF EXISTS idx_comp_off_ledger_emp_trans_created;

-- Rollback Project Tickets System
DROP TABLE IF EXISTS public.project_ticket_attachments CASCADE;
DROP TABLE IF EXISTS public.project_ticket_comments CASCADE;
DROP TABLE IF EXISTS public.project_tickets CASCADE;
DROP SEQUENCE IF EXISTS public.project_ticket_number_seq CASCADE;

-- Rollback Accounting Module
DROP TABLE IF EXISTS public.accounting_ledger CASCADE;
DROP TABLE IF EXISTS public.accounting_expenses CASCADE;
DROP TABLE IF EXISTS public.accounting_income CASCADE;
DROP TABLE IF EXISTS public.bank_accounts CASCADE;
DROP TABLE IF EXISTS public.accounting_company_settings CASCADE;

-- Rollback User Notification Clears
DROP TABLE IF EXISTS public.user_notification_clears CASCADE;

-- Rollback Quick Tasks
DROP TABLE IF EXISTS public.quick_tasks CASCADE;

-- Rollback Personal Notes
DROP TABLE IF EXISTS public.personal_notes CASCADE;

-- Rollback Security Audit Logs
DROP TABLE IF EXISTS public.security_audit_logs CASCADE;

-- Rollback Task Checklists
DROP TABLE IF EXISTS public.task_checklists CASCADE;
```
