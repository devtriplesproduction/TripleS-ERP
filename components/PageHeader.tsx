import React, { ReactNode } from "react";
import {
  LucideIcon,
  LayoutDashboard,
  Users,
  UserPlus,
  Settings,
  FileText,
  ClipboardList,
  Building2,
  Briefcase,
  Star,
  Clock,
  Calendar,
  CalendarClock,
  CalendarDays,
  CalendarCheck2,
  CreditCard,
  Megaphone,
  FolderKanban,
  CheckSquare,
  ListTodo,
  BookOpen,
  StickyNote,
  GraduationCap,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingUp,
  Receipt,
  FileEdit,
  Ticket,
  Landmark,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface PageHeaderProps {
  title: string | ReactNode;
  mobileTitle?: string;
  subtitle?: string | ReactNode;
  icon?: LucideIcon;
  hideIcon?: boolean;
  iconClassName?: string;
  containerClassName?: string;
  actions?: ReactNode;
  className?: string;
}

const MOBILE_SINGLE_WORD_TITLES: Record<string, string> = {
  "company settings": "Company",
  "employees directory": "Employees",
  "eod reports": "EOD",
  "settings & profile": "Settings",
  "campaign expenses": "Campaigns",
  "accounting dashboard": "Accounting",
  "expense ledger": "Expenses",
  "income & revenue": "Income",
  "receivables & dues": "Receivables",
  "recurring expenses": "Recurring",
  "recurring income": "Recurring",
  "retainer contracts": "Retainers",
  "reports & analytics": "Reports",
  "service categories": "Services",
  "vendor payments": "Vendors",
  "vendors & accounts payable": "Vendors",
  "treasury & capital": "Treasury",
  "bank & cash accounts": "Accounts",
  "bank reconciliation (brs)": "Reconciliation",
  "financial statements": "Statements",
  "invoices & billing": "Invoices",
  "journal entries": "Journal",
  "chart of accounts": "Accounts",
  "quotations & estimates": "Quotations",
  "payment receipts": "Receipts",
  "trial balance": "Trial",
  "company announcements": "Announcements",
  "clients directory": "Clients",
  "project deadlines": "Deadlines",
  "attendance & leaves": "Attendance",
  "employee attendance": "Attendance",
  "create employee profile": "Onboarding",
  "my payroll": "Payroll",
  "salary slip": "Payslip",
  "payroll management": "Payroll",
  "meetings & schedules": "Meetings",
  "personal notes": "Notes",
  "projects & deliverables": "Projects",
  "quick tasks": "Tasks",
  "company rulebook": "Rulebook",
  "sales reports": "Reports",
  "sales crm": "Sales",
  "accounting settings": "Settings",
  "feature & bug tickets": "Tickets",
  "my tasks & daily view": "Tasks",
  "my tickets": "Tickets",
  "skill upscaling": "Upscaling",
  "comp-off credits": "Credits",
  "worklog & hours": "Worklog",
  "leave & wfh request": "Leave",
  "leave & wfh requests": "Leave",
};

function resolveMobileTitle(title: string | ReactNode, mobileTitle?: string): string | null {
  if (mobileTitle) return mobileTitle;
  if (typeof title === "string") {
    const key = title.trim().toLowerCase();
    if (MOBILE_SINGLE_WORD_TITLES[key]) return MOBILE_SINGLE_WORD_TITLES[key];
  }
  return null;
}

export function getPageHeaderIcon(title: string | ReactNode, PropIcon?: LucideIcon): LucideIcon {
  if (PropIcon) return PropIcon;
  if (typeof title === 'string') {
    const lowerTitle = title.toLowerCase();
    if (lowerTitle.includes('dashboard')) return LayoutDashboard;
    if (lowerTitle.includes('time') || lowerTitle.includes('track') || lowerTitle.includes('clock') || lowerTitle.includes('activity') || lowerTitle.includes('worklog')) return Clock;
    if (lowerTitle.includes('onboard') || lowerTitle.includes('create employee')) return UserPlus;
    if (lowerTitle.includes('employee') || lowerTitle.includes('user') || lowerTitle.includes('staff')) return Users;
    if (lowerTitle.includes('setting')) return Settings;
    if (lowerTitle.includes('quick task')) return CheckSquare;
    if (lowerTitle.includes('my task')) return ListTodo;
    if (lowerTitle.includes('tasks board') || lowerTitle.includes('task')) return CheckSquare;
    if (lowerTitle.includes('eod') || lowerTitle.includes('submission')) return ClipboardList;
    if (lowerTitle.includes('meeting') || lowerTitle.includes('schedule') || lowerTitle.includes('deadline')) return CalendarClock;
    if (lowerTitle.includes('service')) return Briefcase;
    if (lowerTitle.includes('income')) return ArrowDownLeft;
    if (lowerTitle.includes('revenue') || lowerTitle.includes('sales')) return TrendingUp;
    if (lowerTitle.includes('expense') || lowerTitle.includes('campaign')) return ArrowUpRight;
    if (lowerTitle.includes('receivable') || lowerTitle.includes('receipt')) return Receipt;
    if (lowerTitle.includes('quotation')) return FileEdit;
    if (lowerTitle.includes('invoice') || lowerTitle.includes('report') || lowerTitle.includes('document')) return FileText;
    if (lowerTitle.includes('ticket')) return Ticket;
    if (lowerTitle.includes('treasury')) return Landmark;
    if (lowerTitle.includes('announcement') || lowerTitle.includes('notice')) return Megaphone;
    if (lowerTitle.includes('rulebook') || lowerTitle.includes('policy')) return BookOpen;
    if (lowerTitle.includes('note')) return StickyNote;
    if (lowerTitle.includes('upscal')) return GraduationCap;
    if (lowerTitle.includes('holiday')) return CalendarDays;
    if (lowerTitle.includes('attendance')) return CalendarCheck2;
    if (lowerTitle.includes('leave')) return Calendar;
    if (lowerTitle.includes('payroll') || lowerTitle.includes('salary')) return CreditCard;
    if (lowerTitle.includes('project') || lowerTitle.includes('job')) return FolderKanban;
    if (lowerTitle.includes('company') || lowerTitle.includes('organization') || lowerTitle.includes('client') || lowerTitle.includes('vendor')) return Building2;
  }
  return Star;
}

export function PageHeader({
  title,
  mobileTitle,
  subtitle: _subtitle,
  icon: PropIcon,
  hideIcon = false,
  iconClassName = "text-foreground",
  containerClassName,
  actions,
  className
}: PageHeaderProps) {
  const IconComponent = getPageHeaderIcon(title, PropIcon);
  const resolvedMobileTitle = resolveMobileTitle(title, mobileTitle);

  return (
    <div className={cn("flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 w-full min-w-0 select-none", className)}>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {!hideIcon && (
          <div
            suppressHydrationWarning
            className={cn(
              "w-9 h-9 rounded-xl glass-card flex items-center justify-center shrink-0",
              containerClassName
            )}
          >
            <IconComponent className={cn("w-4 h-4 text-foreground stroke-[1.75]", iconClassName)} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground leading-tight line-clamp-2 sm:truncate font-sans">
            {resolvedMobileTitle ? (
              <>
                <span className="sm:hidden">{resolvedMobileTitle}</span>
                <span className="hidden sm:inline">{title}</span>
              </>
            ) : (
              title
            )}
          </h1>
        </div>
      </div>
      {actions && (
        <div className="page-header-actions flex flex-wrap items-center gap-2 sm:gap-3 min-w-0 max-w-full justify-start sm:justify-end sm:ml-auto w-full sm:w-auto">
          {actions}
        </div>
      )}
    </div>
  );
}
