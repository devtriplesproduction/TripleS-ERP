# Admin Dashboard — Important Implemented ERP Features That Should Reflect on `/dashboard`

> Based on an audit of the TripleS-ERP codebase (`app/(erp)/*`, `lib/actions/*`, `lib/services/*`, and [AdminDashboardView.tsx](components/dashboard/AdminDashboardView.tsx)).

---

## What Admin's Main Dashboard Currently Shows
Right now, `AdminDashboardView` (`Developer View` tab) only surfaces:
- **4 KPIs**: Total Headcount, Active Tasks, Pending Approval (`IN_REVIEW` tasks), and **Avg Team Score** *(currently hardcoded to `0.0/100`)*
- **Command Center**: New Task, Manage Employees, Create Project, Send Broadcast
- **Top Contributor Card**
- **My Task Runway** & **Tasks for Review**
- **Announcements** & **Today's EOD Submission Status**

*(While `Accounting Module` and `Content Operations` exist as separate tabs, almost all HR, Payroll, Leave, Time Tracking, Project Health, Tickets, Compliance, and Quick-Action items below are already implemented in the ERP but invisible on the Admin home dashboard.)*

---

## Must-Reflect Implemented Features for Admin Dashboard

### 1. Approvals & Action Queues (Highest Priority)
- **Pending Leave & WFH Requests** (`actions/leave.actions.ts`, `/leave`):
  - Count and quick-approve/review list of pending **Leave** and **Work From Home (WFH)** requests, plus **"On Leave / WFH Today"** headcount badge.
  - *(Currently fetched in `app/(erp)/dashboard/page.tsx` only for `isHR`, skipped for `isAdmin`.)*
- **Pending EOD Reviews** (`lib/actions/eod.ts`, `/admin-eod`):
  - Separate count for **Submitted EODs awaiting review/approval** vs **Employees who haven't submitted today's EOD**, with quick Approve/Review access.
- **Quick Tasks & Urgent Escalations** (`lib/actions/quick-tasks.ts`, `/quick-tasks`):
  - Unread/pending Quick Tasks count and quick-assign widget for urgent ad-hoc tasks.

### 2. People, Onboarding & Attendance Pulse
- **Employment Mix & Status Breakdown** (`lib/actions/onboarding.ts`, `/employees`):
  - Headcount split across **Full Time**, **Part Time** (6h/day), **Intern**, **Contract**, plus employees currently in **Probation** (and upcoming probation end dates).
- **Onboarding Readiness & Upcoming Salary Hikes** (`lib/actions/onboarding.ts`, `lib/actions/payroll.ts`):
  - Employees with incomplete onboarding profiles/missing documents or **missing salary/stipend structure** (which blocks safe payroll finalization).
  - **Upcoming / Overdue Annual Salary Hikes** counter based on `salary_history` + `joining_date`.
- **Today's Attendance Snapshot** (`lib/actions/attendance.ts`, `/attendance`):
  - Live daily summary: **Present**, **WFH**, **On Leave**, **Absent / Not Marked**, and **Upcoming Holidays** (`/holidays`).

### 3. Live Time Tracking & Team Productivity
- **Active Clocked-In Sessions & Live Efficiency** (`lib/actions/time-tracking.ts`, `/time-tracking`):
  - Count of employees **currently clocked in / in progress** today, total tracked vs. active hours, average efficiency %, and real `AVG TEAM SCORE` replacing the hardcoded `0.0/100` KPI.
- **Worklog Overview** (`lib/actions/worklog.ts`):
  - Approved worklog summary across teams/departments.

### 4. Payroll & Comp-Off Readiness
- **Current Month Payroll Status** (`lib/actions/payroll.ts`, `lib/services/payroll.service.ts`, `lib/services/payroll-records.service.ts`, `/payroll`):
  - Status card showing whether the current month's payroll is **Draft vs. Finalized & Locked**, **Estimated / Final Total Payout**, **Eligible Employees**, **Per-Day Costing**, and **Missing Salary Warnings** before finalization.
- **Comp-Off Credits Overview** (`lib/actions/compoff.ts`, `/leave` Credits tab):
  - Total org available Comp-Off hours, employees eligible to redeem (`>= 8h` Full Time / `>= 6h` Part Time), and pending Comp-Off leave requests.

### 5. Projects, Clients, Tickets & Content Operations
- **Project Health, Deadlines & Sync Progress** (`lib/actions/projects.ts`, `/projects`):
  - Active vs. **Frozen** projects, projects **behind schedule / near due date**, overall `% SYNC` progress summary, and project budget utilization alerts.
- **Open Project Tickets / Issues** (`lib/actions/tickets.ts`, `/my-tickets`):
  - Open / unassigned / high-priority tickets across projects requiring attention.
- **Content Operations Snapshot** (`lib/actions/content-management.ts`, `/content-management`):
  - Quick summary KPI on the main Admin view (overdue deliverables, due this week, unassigned items) instead of requiring a tab switch just to spot bottlenecks.
- **Active Clients Overview** (`lib/actions/clients.ts`, `/clients`):
  - Active client count and projects/retainers linked per client.

### 6. Finance & Accounting Alerts (Cross-View Summary)
*(Already powered by `getAccountingDashboardData` in `lib/actions/accounting.ts` and `/accounting/*`)*
- **Cashflow & Bank Balance Pulse**: Total Bank Balance, Net Balance, Monthly Income vs. Expense snapshot.
- **Pending Receivables, Invoices & Retainers Alerts** (`/accounting/receivables`, `/accounting/invoices`, `/accounting/retainers`): Overdue/pending client payments and pending vendor expenses needing settlement.
- **Recurring Expenses & Bank Reconciliation Alerts** (`/accounting/recurring-expenses`, `/accounting/bank-reconciliation`): Upcoming due recurring expenses and unreconciled bank transactions.

### 7. Governance, Compliance & Security
- **Company Rulebook Acknowledgments** (`lib/actions/rulebook.ts`, `/rulebook`):
  - Policies with **pending/missing employee acknowledgments** + quick button to trigger acknowledgment reminders.
- **Security Audit & Active Sessions** (`lib/actions/security-audit.ts`, `components/hr/onboarding/employee-security-audit-tab.tsx`):
  - High-risk/recent security events (role changes, password resets, deactivation/reactivation events from `lib/actions/deactivation.ts`).

---

## Recommended Quick Implementation Grouping for Admin Dashboard
1. **Top KPI Strip (6–8 compact cards or 4 + alert strip)**: Total Headcount (FT/PT/Intern split), Today's Attendance & Leaves, Active/Overdue Tasks + Tickets, Current Month Payroll Status, Pending Approvals (Leave + WFH + EOD), Cash / Bank & Receivables Snapshot.
2. **Action & Approval Queue Widget**: Unified tabs for **Leaves/WFH**, **EOD Reviews**, **Tasks in Review**, and **Open Tickets**.
3. **HR, Payroll & Compliance Readiness Widget**: Missing Salary/Onboarding alerts, Overdue Hikes, Comp-Off liability, Unacknowledged Rulebook policies.
4. **Projects & Financial Pulse**: Overdue/Frozen Projects, Upcoming Retainers/Receivables, and Live Time-Tracking active count (plus real score calculation for `AVG TEAM SCORE`).
