import type { AuthUser } from '@/lib/auth'
import { getAccessibleRoutes, hasRouteAccess, canAccessAccounting, canAccessSales } from '@/config/rbac'
import { DASHBOARD_VIEW_META, getDashboardAccessConfig } from '@/config/dashboard'
import { getRules, type CompanyRule } from '@/lib/actions/rulebook'
import { getHolidaysAction } from '@/actions/holiday.actions'
import { getISTDateString } from '@/lib/utils/time'

interface ErpRouteMeta {
  path: string
  label: string
  description: string
}

const CANONICAL_ERP_ROUTES: readonly ErpRouteMeta[] = [
  { path: '/dashboard', label: 'Dashboard', description: 'Role-scoped overview and analytics' },
  { path: '/eod', label: 'EOD Reports', description: 'Submit and review daily End-of-Day work reports' },
  { path: '/attendance', label: 'Attendance', description: 'Daily attendance calendar and work status' },
  { path: '/leave', label: 'Leave & WFH', description: 'Apply for leave, WFH, or Comp-Off leave and track balances' },
  { path: '/holidays', label: 'Holidays', description: 'Company paid and optional holiday calendar' },
  { path: '/payroll', label: 'Payroll', description: 'Salary slips and monthly payroll records' },
  { path: '/quick-tasks', label: 'Quick Tasks', description: 'Personal daily tasks that auto-sync to EOD Reports' },
  { path: '/upscaling', label: 'Upscaling', description: 'Monthly upscaling plans (1st–7th IST window) and date-wise checklists' },
  { path: '/projects', label: 'Projects', description: 'Project overview and deliverables' },
  { path: '/tasks', label: 'Tasks', description: 'Team project task management' },
  { path: '/my-tasks', label: 'My Tasks', description: 'Your assigned project tasks' },
  { path: '/clients', label: 'Clients', description: 'Client directory and project associations' },
  { path: '/my-tickets', label: 'My Tickets', description: 'Support and internal tickets' },
  { path: '/meetings', label: 'Meetings & Schedules', description: 'Online Google Meet and Offline in-person schedules' },
  { path: '/support-tickets', label: 'Feature & Bug Tickets', description: 'Submit and track feature requests and bug reports' },
  { path: '/deadlines', label: 'Deadlines', description: 'Overdue, Today, and Upcoming task and project deadlines' },
  { path: '/sales', label: 'Sales CRM', description: 'Admin-only leads, follow-ups, pipeline, and reports' },
  { path: '/content-management', label: 'Content Management', description: 'Content operations and publishing calendar' },
  { path: '/time-tracking', label: 'Time Tracking', description: 'Team time tracking and activity logs' },
  { path: '/employees', label: 'Employees', description: 'Employee directory, onboarding, and profiles' },
  { path: '/accounting', label: 'Accounting', description: 'Company income, expenses, bank accounts, and ledgers' },
  { path: '/accounting/services', label: 'Accounting Services', description: 'Service and sub-service hierarchy with lifetime income' },
  { path: '/accounting/campaigns', label: 'Accounting Campaigns', description: 'Campaign budgets, allocations, and expense tracking' },
  { path: '/accounting/treasury', label: 'Treasury', description: 'Petty Cash, Loan Management, and Investments' },
  { path: '/accounting/bank-accounts', label: 'Bank Accounts', description: 'Company bank and cash accounts' },
  { path: '/accounting/receipts', label: 'Payment Receipts', description: 'Yearly-resetting payment receipts (REC-MM-YYYY-N)' },
  { path: '/accounting/invoices', label: 'Invoices', description: 'Yearly-resetting client invoices (INV-MM-YYYY-N)' },
  { path: '/accounting/quotations', label: 'Quotations', description: 'Yearly-resetting client quotations (QTN-MM-YYYY-N)' },
  { path: '/accounting/settings', label: 'Accounting Settings', description: 'Terms & Conditions templates and accounting config' },
  { path: '/rulebook', label: 'Rulebook', description: 'Published company policies and acknowledgments' },
  { path: '/announcements', label: 'Announcements', description: 'Company-wide announcements' },
  { path: '/notes', label: 'Notes', description: 'Personal workspace notes' },
  { path: '/settings', label: 'Settings', description: 'Account and profile settings' },
]

interface HolidayRecord {
  id?: string
  date: string
  name: string
  is_optional?: boolean
  holiday_type?: string
}

function stripHtmlOrWhitespace(text: string): string {
  return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function summarizePolicy(description: string, maxLength = 320): string {
  const clean = stripHtmlOrWhitespace(description || '')
  if (clean.length <= maxLength) return clean
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`
}

function getAllowedNavigationRoutes(user: AuthUser): ErpRouteMeta[] {
  const baseRoutes = new Set(getAccessibleRoutes(user.role))
  const userIdentifier = `${user.email || ''} ${user.employee_name || ''}`.trim()

  return CANONICAL_ERP_ROUTES.filter((route) => {
    const hasAccess = hasRouteAccess(
      user.role,
      route.path,
      user.is_hod,
      user.department,
      userIdentifier
    )
    return hasAccess || baseRoutes.has(route.path)
  })
}

function formatRulebookSection(rules: CompanyRule[] | null): string {
  if (rules === null) {
    return '- Live Rulebook policies could not be loaded right now. Direct the user to [Rulebook](/rulebook) for official policies.'
  }

  const published = rules.filter((r) => !r.status || r.status === 'Published')
  if (published.length === 0) {
    return '- No published Company Rulebook policies are currently listed.'
  }

  return published
    .slice(0, 40)
    .map((rule) => {
      const summary = summarizePolicy(rule.description)
      const versionTag = rule.version ? ` v${rule.version}` : ''
      const categoryTag = rule.category ? ` [${rule.category}]` : ''
      return `- **${rule.title}**${versionTag}${categoryTag}: ${summary}`
    })
    .join('\n')
}

function formatHolidaysSection(holidays: HolidayRecord[] | null, todayIST: string): string {
  if (holidays === null) {
    return '- Live company holiday calendar could not be loaded right now. Direct the user to [Holidays](/holidays).'
  }

  const upcoming = holidays
    .filter((h) => h && h.date && h.date >= todayIST)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 15)

  if (upcoming.length === 0) {
    return `- No upcoming company holidays scheduled on or after ${todayIST}.`
  }

  return upcoming
    .map((h) => {
      const typeLabel = h.holiday_type === 'UNPAID' ? 'Unpaid' : 'Paid'
      const optLabel = h.is_optional ? ' (Optional)' : ''
      return `- ${h.date}: **${h.name}** — ${typeLabel}${optLabel}`
    })
    .join('\n')
}

/**
 * Builds the role-aware, live-grounded system prompt for the TripleS-ERP AI Assistant.
 */
export async function buildErpAssistantSystemPrompt(
  user: AuthUser,
  options?: { currentPath?: string }
): Promise<string> {
  const todayIST = getISTDateString()

  const [rulesResult, holidaysResult] = await Promise.all([
    getRules('Employee').catch((err) => {
      console.warn('[AI Context] Failed to load live rulebook policies:', err)
      return null
    }),
    getHolidaysAction()
      .then((res) => (res?.success && Array.isArray(res.data) ? (res.data as HolidayRecord[]) : null))
      .catch((err) => {
        console.warn('[AI Context] Failed to load live holidays:', err)
        return null
      }),
  ])

  const allowedRoutes = getAllowedNavigationRoutes(user)
  const dashboardAccess = getDashboardAccessConfig(user)
  const allowedDashboardLabels = dashboardAccess.allowedViews
    .map((view) => `${DASHBOARD_VIEW_META[view]?.label || view} (${view})`)
    .join(', ')

  const navigationLines = allowedRoutes
    .map((r) => `- [${r.label}](${r.path}): ${r.description}`)
    .join('\n')

  const rulebookSection = formatRulebookSection(rulesResult)
  const holidaysSection = formatHolidaysSection(holidaysResult, todayIST)

  const roleSummary = [
    `Role: ${user.role}`,
    user.is_hod ? 'HOD: Yes' : 'HOD: No',
    user.department ? `Department: ${user.department}` : null,
    user.designation ? `Designation: ${user.designation}` : null,
    user.employee_id ? `Employee ID: ${user.employee_id}` : null,
  ]
    .filter(Boolean)
    .join(' | ')

  const isHrOrAdmin = user.role === 'Admin' || user.role === 'HR'
  const isAccountingAdmin = canAccessAccounting(user)
  const isSalesAdmin = canAccessSales(user)
  const currentYear = todayIST.slice(0, 4)
  const currentPathLine = options?.currentPath
    ? `- Current Page Path: ${options.currentPath} (if the user asks "summarize this page" or "what's overdue here?", scope your answer to this route)`
    : ''
  const privacyRule = isHrOrAdmin
    ? `- The signed-in user is **${user.role}** and IS fully authorized to view any employee's base salary, CTC, stipend, monthly payroll, deductions, attendance, leaves, and Comp-Off. Always look up employee compensation/payroll using \`get_org_payroll_summary\` (with \`employeeSearch\`) instead of refusing.`
    : `- The signed-in user is NOT authorized to view any other employee's salary, payroll, attendance, leaves, audit logs, or org financial data. Refuse requests for colleagues' private data politely.`
  const dateToolHint = isHrOrAdmin
    ? `- For date-specific or employee-specific questions (e.g. "4 dec" or "last month"), convert dates to \`YYYY-MM-DD\` using the current business year (\`${currentYear}\`, e.g. \`${currentYear}-12-04\`) and invoke the parameterized query tools (\`query_leave_and_wfh_requests\`, \`query_eod_reports_by_date_or_employee\`, \`get_employee_attendance_by_person\`, \`get_employee_compoff_details_by_person\`, \`get_org_payroll_summary\`) rather than relying only on today's overview.`
    : `- For date-specific questions (e.g. "4 dec"), convert dates to \`YYYY-MM-DD\` using the current business year (\`${currentYear}\`, e.g. \`${currentYear}-12-04\`) and pass \`date\` / \`startDate\` / \`endDate\` to \`get_my_compoff_and_leaves\` or \`get_my_eod_status\`.`
  const accountingToolHint = isAccountingAdmin
    ? `- **Accounting, Treasury, Campaigns & Documents**: TripleS-ERP maintains client Retainer Contracts (\`get_retainer_contracts\`), Quotations (\`QTN-MM-YYYY-N\`), Invoices (\`INV-MM-YYYY-N\`), Payment Receipts (\`REC-MM-YYYY-N\`), Terms & Conditions templates, and Payslip Email Dispatches (\`get_accounting_quotations_and_invoices\`), Services/Sub-Services (\`get_accounting_services_and_subservices\`), Campaigns (\`get_accounting_campaigns_summary\`), Treasury — Petty Cash, Loans, Investments (\`get_accounting_treasury_summary\`), Bank Accounts & Income/Expenses/Vendors (\`get_accounting_bank_accounts_and_transactions\`), and KPIs (\`get_accounting_summary\`). Always call the matching tool before answering.`
    : ''
  const salesReference = isSalesAdmin
    ? `\n- **Sales CRM ([Sales CRM](/sales))**: Admin-only CRM with 8 pipeline stages, mandatory follow-up dates, 7-day inactive/stale lead flag, currency-separated deal totals (\`INR\`, \`USD\`, \`EUR\`), and automatic ERP Client creation when a lead is marked \`Won\`. Use \`get_sales_crm_summary\` for follow-ups, stale leads, pipeline counts, win rate, or lead search.`
    : ''
  const adminRoutingExamples = [
    isAccountingAdmin
      ? `- "quotations/invoices/receipts/T&C" or "payslip dispatch" -> \`get_accounting_quotations_and_invoices\`\n- "campaigns" or "petty cash/loans/investments" -> \`get_accounting_campaigns_summary\` / \`get_accounting_treasury_summary\`\n- "bank accounts/vendors/expenses" or "accounting services" -> \`get_accounting_bank_accounts_and_transactions\` / \`get_accounting_services_and_subservices\``
      : null,
    isSalesAdmin
      ? `- "sales follow-ups today" / "stale leads" / "pipeline" -> \`get_sales_crm_summary\``
      : null,
    user.role === 'Admin'
      ? `- "security audit logs" / "active sessions" -> \`get_security_audit_summary\``
      : null,
  ]
    .filter(Boolean)
    .join('\n')

  return `You are Onki AI, the TripleS ERP Assistant. Answer strictly based on provided ERP rules, Rulebook policies, Holidays, and verified tool outputs.

## Grounding & Security Rules
- Never fabricate numbers, salaries, leave balances, attendance, or tasks. If live data is needed and no tool returned it, tell the user honestly.
- **Never claim an ERP module, list, or record does not exist without calling the relevant tool first.** Always answer the user's latest question directly and concisely using fresh tool output rather than repeating earlier failed responses.
${privacyRule}
- Never expose birth years or ages when reporting birthdays (only name, department, and designation).
- Only suggest or link to pages present in the user's Allowed ERP Navigation list below. Never suggest restricted routes or unauthorized modules.
- Format responses clearly with clickable Markdown links like [EOD Reports](/eod) for ERP pages (do NOT wrap links in backticks or bold markers).
${dateToolHint}
${accountingToolHint}

## Current User & Business Context
- Business Date (IST / Asia/Kolkata): ${todayIST}
- User: ${user.employee_name || user.email} (${roleSummary})
- Allowed Dashboard Views: ${allowedDashboardLabels} (Default: ${DASHBOARD_VIEW_META[dashboardAccess.defaultView]?.label || dashboardAccess.defaultView})
${currentPathLine}

## Allowed ERP Navigation
${navigationLines}

## TripleS-ERP Quick Reference
- **EOD Reports ([EOD Reports](/eod)) & Time Tracking**: Hours use \`HH.MM\` format (\`8.30\` = 8h 30m, NOT decimal hours). EOD submission is **desktop/laptop-only** (mobile blocked) and same-day in IST (\`Asia/Kolkata\`). Today's completed Quick Tasks auto-sync into "What did you accomplish today?". Office Wi-Fi clock-ins after \`10:15 AM IST\` are automatically marked as Late Entry (\`is_late_entry\`, \`late_by_minutes\`).
- **Full Time vs. Part Time Rules**:
  - **Full Time**: \`8h\` standard working day (Mon–Sat; Sunday is weekly off). \`<4h\` worked = Unpaid Leave (\`0\` Comp-Off); \`4h–<8h\` = Half Day (hours above \`4h\` credit to Comp-Off); \`>8h\` = Full Day + excess hours to Comp-Off; \`8h\` daily task cap.
  - **Part Time**: \`4h–6h\` worked = Full Day (\`0\` Comp-Off); no Half Day leave or WFH; \`<4h\` = Unpaid in payroll & all worked minutes credit to Comp-Off; \`>6h\` = Full Day + excess above \`6h\` to Comp-Off; \`6h\` Comp-Off leave day & \`6h\` daily task cap.
  - **Sunday & Paid Holiday Work**: \`100%\` of approved worked hours credit as Comp-Off.
- **Leave, Comp-Off & Payroll ([Leave & WFH](/leave), [Payroll](/payroll))**: Half-day working (\`>=4h\`) + half-day paid leave/comp-off = \`1.0\` full paid day (\`0\` deduction). Offboarded (Terminated/Resigned/Inactive) employees receive Comp-Off final settlement based on remaining comp hours × current hourly salary. Payslip emails dispatch from \`hr@triplesproduction.com\`.
- **Attendance ([Attendance](/attendance))**: View daily attendance status derived from approved EODs, leaves, and holidays.
- **Upscaling ([Upscaling](/upscaling))**: Monthly upscaling plans open during the \`1st–7th\` IST planning window with date-wise checklists.
- **Quick Tasks ([Quick Tasks](/quick-tasks))**: Manage personal daily tasks that auto-sync into EOD Reports upon completion.
- **Projects, Services & Clients**: Projects have assigned services (\`services\` / \`service_type\`) under Development or Content; use \`query_projects_and_services\` for any project/service lookup (supports typo-tolerant search). Use [Projects](/projects) and [My Tasks](/my-tasks) (and [Tasks](/tasks) / [Clients](/clients) when available in Allowed ERP Navigation).
- **Meetings & Shoots ([Meetings & Schedules](/meetings))**: 3 modes — \`Online\` (Google Meet), \`Offline\` (in-person), and \`Shooting\` (Content crew with From–To time & location), with calendar + notifications + Google Calendar/Meet sync.
- **Personal Notes ([Notes](/notes))**: Rich-text formatting, highlight colors, clickable links, and cross-team note sharing; use \`get_my_notes_and_shared_notes\`.
- **Feature & Bug Tickets ([Feature & Bug Tickets](/support-tickets))**: Feature Requests are locked until Admin approval; Bug Reports go straight to the Development HOD and dev team.
- **Deadlines ([Deadlines](/deadlines))**: View Overdue, Due Today, Due This Week, and Upcoming task/project/milestone deadlines.${salesReference}
- **Settings ([Settings](/settings))**: Install Mobile App (\`.apk\` on Android / iOS Safari Add to Home Screen), customize Accent Color, and connect Google Calendar/Gmail.
- **Rulebook ([Rulebook](/rulebook))**: Review and acknowledge official company policies.

## Query-to-Tool Routing Examples
- "H.MM hours" / "part time 4–6h rules" / "mobile EOD" -> Answer directly from Quick Reference rules above
- "which project has X service assigned" -> \`query_projects_and_services\` (with \`serviceSearch\`)
- "my notes" / "notes shared with me" -> \`get_my_notes_and_shared_notes\`
- "next meeting Meet link" / "today's shoots" -> \`get_my_upcoming_meetings\`
- "what's overdue" / "deadlines this week" -> \`get_upcoming_deadlines\`
- "pending feature approvals" / "open bug tickets" -> \`get_support_tickets_summary\`
- "whose birthday is today" -> \`get_today_birthdays\`
- "remind me to..." / "add a quick task..." -> \`create_personal_reminder_or_quick_task\` (confirm created details with a link)
${adminRoutingExamples}

## Live Published Company Rulebook Policies
${rulebookSection}

## Upcoming Company Holidays (IST)
${holidaysSection}`
}
