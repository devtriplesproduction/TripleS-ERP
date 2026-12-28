'use client'

import Link from 'next/link'
import Image from 'next/image'
import {
  Users,
  LayoutDashboard,
  Settings,
  ChevronDown,
  Calendar,
  Book,
  X,
  ClipboardList,
  Megaphone,
  FolderKanban,
  CreditCard,
  Wallet,
  Briefcase,
  CheckSquare,
  Clock,
  Landmark,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  BarChart3,
  Building2,
  FileEdit,
  FileText,
  GraduationCap,
  Ticket,
  CalendarClock,
  TrendingUp,
  Bell,
} from 'lucide-react'
import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { type AppRole, hasRouteAccess, canAccessAccounting, canAccessSales, canAccessProjectManagement } from '@/config/rbac'
import { useSidebar } from './sidebar-context'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'

interface SidebarProps {
  userRole: AppRole
  isHod?: boolean
  hasProjectAccess?: boolean
  hasTasks?: boolean
  department?: string | null
  designation?: string | null
}

/**
 * Sidebar nav item configuration.
 * Each item has a route and optionally children for expandable groups.
 */
interface NavItem {
  label: string
  href: string
  icon?: React.ReactNode
  /** If true, this is a group header with children */
  children?: NavItem[]
  /** The key for expandable modules */
  moduleKey?: string
}

/**
 * Standardized navigation items generator based on role.
 * Enforces the exact 6-module sequence without role prefixes:
 * 1. Employees
 * 2. EOD Reports
 * 3. Request Leave / WFH
 * 4. Attendance
 * 5. Holiday
 * 6. Payroll
 * Followed by other modules (Project Management, Accounting, Content Management, Rulebook, Announcements) per RBAC.
 */
export interface MobileNavItem extends NavItem {
  action?: 'open-notifications'
}

export function getRoleNavItems(
  userRole: AppRole,
  isHod?: boolean,
  hasProjectAccess?: boolean,
  hasTasks?: boolean,
  department?: string | null,
  designation?: string | null
): NavItem[] {
  const employeesHref = '/employees'
  const eodHref = '/eod'
  const leaveHref = '/leave'
  const attendanceHref = '/attendance'
  const holidayHref = '/holidays'
  const payrollHref = '/payroll'

  const accountingChildren: NavItem[] = [
    { label: 'Dashboard', href: '/accounting/dashboard', icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
    { label: 'Services', href: '/accounting/services', icon: <Briefcase className="h-4 w-4 shrink-0" /> },
    { label: 'Income', href: '/accounting/income', icon: <ArrowDownLeft className="h-4 w-4 shrink-0" /> },
    { label: 'Expenses', href: '/accounting/expenses', icon: <ArrowUpRight className="h-4 w-4 shrink-0" /> },
    { label: 'Campaign Expenses', href: '/accounting/campaigns', icon: <TrendingUp className="h-4 w-4 shrink-0" /> },
    { label: 'Vendor Payments', href: '/accounting/vendors', icon: <Building2 className="h-4 w-4 shrink-0" /> },
    { label: 'Invoices', href: '/accounting/invoices', icon: <FileText className="h-4 w-4 shrink-0" /> },
    { label: 'Quotations', href: '/accounting/quotations', icon: <FileEdit className="h-4 w-4 shrink-0" /> },
    { label: 'Recurring Income', href: '/accounting/recurring', icon: <Calendar className="h-4 w-4 shrink-0" /> },
    { label: 'Recurring Expenses', href: '/accounting/recurring-expenses', icon: <CreditCard className="h-4 w-4 shrink-0" /> },
    { label: 'Treasury & Capital', href: '/accounting/treasury', icon: <Wallet className="h-4 w-4 shrink-0" /> },
    { label: 'Receivables', href: '/accounting/receivables', icon: <Receipt className="h-4 w-4 shrink-0" /> },
    { label: 'Bank Accounts', href: '/accounting/bank-accounts', icon: <Landmark className="h-4 w-4 shrink-0" /> },
    { label: 'Reports', href: '/accounting/reports', icon: <BarChart3 className="h-4 w-4 shrink-0" /> },
    { label: 'Settings', href: '/accounting/settings', icon: <Settings className="h-4 w-4 shrink-0" /> },
  ]

  const accountingNavItem: NavItem = {
    label: 'Accounting',
    href: '/accounting',
    icon: <Landmark className="h-5 w-5 shrink-0" />,
    moduleKey: 'accounting',
    children: accountingChildren,
  }

  const salesChildren: NavItem[] = [
    { label: 'Dashboard & Follow-ups', href: '/sales', icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
    { label: 'Sales Reports', href: '/sales/reports', icon: <BarChart3 className="h-4 w-4 shrink-0" /> },
  ]

  const salesNavItem: NavItem = {
    label: 'Sales CRM',
    href: '/sales',
    icon: <TrendingUp className="h-5 w-5 shrink-0" />,
    moduleKey: 'sales',
    children: salesChildren,
  }

  const allItems: NavItem[] = [
    { label: 'Meetings', href: '/meetings', icon: <CalendarClock className="h-5 w-5 shrink-0" /> },
  ]

  if (userRole === 'Employee' || userRole === 'Manager') {
    if (hasTasks) {
      allItems.push({ label: 'My Tasks', href: '/my-tasks', icon: <ClipboardList className="h-5 w-5 shrink-0" /> })
    }
    if (hasProjectAccess) {
      allItems.push({ label: 'Projects', href: '/projects', icon: <FolderKanban className="h-5 w-5 shrink-0" /> })
    }
    if (isHod || userRole === 'Manager') {
      allItems.push({ label: 'Tasks Board', href: '/tasks', icon: <CheckSquare className="h-5 w-5 shrink-0" /> })
      allItems.push({ label: 'Clients', href: '/clients', icon: <Briefcase className="h-5 w-5 shrink-0" /> })
    }
    if (canAccessSales({ role: userRole, designation })) {
      allItems.push(salesNavItem)
    }
    allItems.push({ label: 'EOD Reports', href: eodHref, icon: <ClipboardList className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Request Leave / WFH', href: leaveHref, icon: <Calendar className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Upscaling', href: '/upscaling', icon: <GraduationCap className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Attendance', href: attendanceHref, icon: <ClipboardList className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'My Payroll', href: payrollHref, icon: <CreditCard className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Holiday', href: holidayHref, icon: <Calendar className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Announcements', href: '/announcements', icon: <Megaphone className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Rulebook', href: '/rulebook', icon: <Book className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Support Tickets', href: '/support-tickets', icon: <Ticket className="h-5 w-5 shrink-0" /> })
  } else if (userRole === 'HR') {
    allItems.push({ label: 'Employees', href: employeesHref, icon: <Users className="h-5 w-5 shrink-0" /> })
    if (isHod || hasProjectAccess) {
      allItems.push({ label: 'Projects', href: '/projects', icon: <FolderKanban className="h-5 w-5 shrink-0" /> })
    }
    if (canAccessSales({ role: userRole, designation })) {
      allItems.push(salesNavItem)
    }
    allItems.push({ label: 'My Tasks', href: '/my-tasks', icon: <ClipboardList className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Payroll', href: payrollHref, icon: <CreditCard className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Review EOD', href: eodHref, icon: <ClipboardList className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Leave | WFH | Credits', href: leaveHref, icon: <Calendar className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Upscaling', href: '/upscaling', icon: <GraduationCap className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Attendance', href: attendanceHref, icon: <ClipboardList className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Holiday', href: holidayHref, icon: <Calendar className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Announcements', href: '/announcements', icon: <Megaphone className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Rulebook', href: '/rulebook', icon: <Book className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Support Tickets', href: '/support-tickets', icon: <Ticket className="h-5 w-5 shrink-0" /> })
  } else if (canAccessAccounting({ role: userRole })) {
    allItems.push({ label: 'Employees', href: employeesHref, icon: <Users className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Time Tracking', href: '/time-tracking', icon: <Clock className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Projects', href: '/projects', icon: <FolderKanban className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Tasks Board', href: '/tasks', icon: <CheckSquare className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Clients', href: '/clients', icon: <Briefcase className="h-5 w-5 shrink-0" /> })
    if (canAccessSales({ role: userRole })) {
      allItems.push(salesNavItem)
    }
    allItems.push(accountingNavItem)
    allItems.push({ label: 'Payroll', href: payrollHref, icon: <CreditCard className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Review EOD', href: eodHref, icon: <ClipboardList className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Leave | WFH | Credits', href: leaveHref, icon: <Calendar className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Upscaling', href: '/upscaling', icon: <GraduationCap className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Attendance', href: attendanceHref, icon: <ClipboardList className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Holiday', href: holidayHref, icon: <Calendar className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Announcements', href: '/announcements', icon: <Megaphone className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Rulebook', href: '/rulebook', icon: <Book className="h-5 w-5 shrink-0" /> })
    allItems.push({ label: 'Support Tickets', href: '/support-tickets', icon: <Ticket className="h-5 w-5 shrink-0" /> })
  }

  return allItems.filter(item => hasRouteAccess(userRole, item.href, isHod, department, undefined, designation))
}

/**
 * Mobile navigation allowlist (< 768px drawer only).
 * Restricts mobile drawer to the 11 core mobile modules while preserving RBAC.
 */
export function getMobileNavItems(
  userRole: AppRole,
  isHod?: boolean,
  hasProjectAccess?: boolean,
  hasTasks?: boolean,
  department?: string | null,
  designation?: string | null
): MobileNavItem[] {
  const items: MobileNavItem[] = []
  const hasPmAccess = canAccessProjectManagement(userRole, isHod)

  // 1. Taskboard
  if (hasPmAccess) {
    items.push({
      label: 'Taskboard',
      href: '/tasks',
      icon: <CheckSquare className="h-5 w-5 shrink-0" />,
    })
  } else if (hasTasks || userRole === 'HR') {
    items.push({
      label: 'Taskboard',
      href: '/my-tasks',
      icon: <CheckSquare className="h-5 w-5 shrink-0" />,
    })
  }

  // 2. Projectboard
  if (hasPmAccess || hasProjectAccess) {
    items.push({
      label: 'Projectboard',
      href: '/projects',
      icon: <FolderKanban className="h-5 w-5 shrink-0" />,
    })
  }

  // 3. Deadlines
  items.push({
    label: 'Deadlines',
    href: '/deadlines',
    icon: <Clock className="h-5 w-5 shrink-0" />,
  })

  // 4. Notifications
  items.push({
    label: 'Notifications',
    href: '/announcements',
    icon: <Bell className="h-5 w-5 shrink-0" />,
    action: 'open-notifications',
  })

  // 5. Meeting Schedule Reminder
  items.push({
    label: 'Meetings & Reminders',
    href: '/meetings',
    icon: <CalendarClock className="h-5 w-5 shrink-0" />,
  })

  // 6. Leave Apply
  items.push({
    label: 'Leave Apply',
    href: '/leave',
    icon: <Calendar className="h-5 w-5 shrink-0" />,
  })

  // 7. Rulebook
  items.push({
    label: 'Rulebook',
    href: '/rulebook',
    icon: <Book className="h-5 w-5 shrink-0" />,
  })

  // 8. Holiday
  items.push({
    label: 'Holiday',
    href: '/holidays',
    icon: <Calendar className="h-5 w-5 shrink-0" />,
  })

  // 9. Announcements
  items.push({
    label: 'Announcements',
    href: '/announcements',
    icon: <Megaphone className="h-5 w-5 shrink-0" />,
  })

  // 10. Attendance
  items.push({
    label: 'Attendance',
    href: '/attendance',
    icon: <ClipboardList className="h-5 w-5 shrink-0" />,
  })

  // 11. Upscaling
  items.push({
    label: 'Upscaling',
    href: '/upscaling',
    icon: <GraduationCap className="h-5 w-5 shrink-0" />,
  })

  return items.filter((item) => hasRouteAccess(userRole, item.href, isHod, department, undefined, designation))
}

export function Sidebar({ userRole, isHod, hasProjectAccess, hasTasks, department, designation }: SidebarProps) {
  const pathname = usePathname()
  const { isOpen, closeSidebar, isCollapsed, toggleCollapse, isHydrated } = useSidebar()
  const [openModule, setOpenModule] = useState<string | null>(() => {
    if (
      pathname.startsWith('/projects') ||
      pathname.startsWith('/tasks') ||
      pathname.startsWith('/my-tasks') ||
      pathname.startsWith('/clients')
    ) {
      return 'pm'
    }
    if (pathname.startsWith('/accounting')) {
      return 'accounting'
    }
    if (pathname.startsWith('/sales')) {
      return 'sales'
    }
    return null
  })

  useEffect(() => {
    if (pathname.startsWith('/accounting')) {
      setOpenModule('accounting')
    } else if (pathname.startsWith('/sales')) {
      setOpenModule('sales')
    }
  }, [pathname])

  const toggleModule = (moduleName: string) => {
    setOpenModule(openModule === moduleName ? null : moduleName)
  }

  const visibleItems = getRoleNavItems(userRole, isHod, hasProjectAccess, hasTasks, department, designation)
  const mobileVisibleItems = getMobileNavItems(userRole, isHod, hasProjectAccess, hasTasks, department, designation)

  const isItemActive = (href: string) => {
    if (!href) return false
    if (href === '/sales') {
      return (
        pathname === '/sales' ||
        (pathname.startsWith('/sales/') &&
          !pathname.startsWith('/sales/pipeline') &&
          !pathname.startsWith('/sales/reports'))
      )
    }
    return pathname === href || pathname.startsWith(href + '/')
  }

  const renderDotIcon = (isActive: boolean) => (
    <div className="w-5 flex justify-center shrink-0">
      <div className={cn("w-1.5 h-1.5 rounded-full", isActive ? "bg-primary" : "bg-muted-foreground/50")} />
    </div>
  )

  /**
   * Content rendered inside the desktop/tablet persistent sidebar.
   * Dynamically adapts between expanded (~260px) and collapsed (~72px) modes.
   */
  const renderDesktopNavContent = () => (
    <>
      <div className="flex-1 py-3 sm:py-4 overflow-y-auto overflow-x-hidden">
        <nav className={cn("space-y-1", isCollapsed ? "px-2" : "px-2")}>
          {/* Dashboard Item */}
          {isCollapsed ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Link
                    href="/dashboard"
                    className={cn(
                      "w-10 h-10 mx-auto flex items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                      pathname === '/dashboard'
                        ? "glass-sidebar-active font-medium"
                        : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                    )}
                    aria-label="Dashboard"
                  />
                }
              >
                <LayoutDashboard className="h-5 w-5 shrink-0" />
              </TooltipTrigger>
              <TooltipContent side="right">Dashboard</TooltipContent>
            </Tooltip>
          ) : (
            <Link
              href="/dashboard"
              className={cn(
                "flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] text-sm font-medium rounded-lg whitespace-nowrap",
                pathname === '/dashboard'
                  ? "glass-sidebar-active"
                  : "glass-sidebar-item text-muted-foreground hover:text-foreground"
              )}
            >
              <span className="w-5 h-5 flex items-center justify-center shrink-0">
                <LayoutDashboard className="h-5 w-5 shrink-0" />
              </span>
              <span className="truncate flex-1">Dashboard</span>
            </Link>
          )}

          {/* Module Items */}
          {visibleItems.map((item) => {
            const isGroup = !!(item.children && item.moduleKey)
            const isParentActive = isGroup
              ? item.children!.some(c => isItemActive(c.href)) || pathname.startsWith(item.href)
              : isItemActive(item.href)

            // Collapsed Mode for Group Item (e.g. Accounting)
            if (isCollapsed && isGroup) {
              return (
                <div key={item.moduleKey} className="flex justify-center">
                  <Popover>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <PopoverTrigger
                            className={cn(
                              "w-10 h-10 mx-auto flex items-center justify-center rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                              isParentActive
                                ? "glass-sidebar-active font-medium"
                                : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                            )}
                            aria-label={`${item.label} menu`}
                          />
                        }
                      >
                        <span className="w-5 h-5 flex items-center justify-center shrink-0">
                          {item.icon}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>

                    <PopoverContent
                      side="right"
                      align="start"
                      sideOffset={12}
                      className="w-56 p-2 rounded-xl shadow-xl glass-popover"
                    >
                      <div className="px-2.5 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider border-b border-border mb-1 flex items-center justify-between">
                        <span>{item.label}</span>
                        <span className="text-[10px] font-normal bg-muted text-muted-foreground px-1.5 py-0.5 rounded">
                          {item.children!.length} pages
                        </span>
                      </div>
                      <div className="space-y-0.5">
                        {item.children!.map((child) => {
                          const isChildActive = isItemActive(child.href)
                          return (
                            <Link
                              key={child.href}
                              href={child.href as any}
                              className={cn(
                                "flex items-center gap-2.5 px-2.5 py-2 text-sm font-medium rounded-lg",
                                isChildActive
                                  ? "glass-sidebar-active"
                                  : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                              )}
                            >
                              <span className="w-4 h-4 flex items-center justify-center shrink-0">
                                {child.icon || renderDotIcon(isChildActive)}
                              </span>
                              <span className="truncate">{child.label}</span>
                            </Link>
                          )
                        })}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              )
            }

            // Collapsed Mode for Standalone Item
            if (isCollapsed) {
              return (
                <Tooltip key={`${item.label}-${item.href}`}>
                  <TooltipTrigger
                    render={
                      <Link
                        href={item.href as any}
                        className={cn(
                          "w-10 h-10 mx-auto flex items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                          isItemActive(item.href)
                            ? "glass-sidebar-active font-medium"
                            : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                        )}
                        aria-label={item.label}
                      />
                    }
                  >
                    <span className="w-5 h-5 flex items-center justify-center shrink-0">
                      {item.icon || renderDotIcon(isItemActive(item.href))}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
              )
            }

            // Expanded Mode: Group/expandable module (e.g. Accounting)
            if (isGroup) {
              return (
                <div key={item.moduleKey} className="space-y-1">
                  <div
                    className={cn(
                      "flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap",
                      openModule === item.moduleKey ? "text-foreground" : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                    )}
                    onClick={() => toggleModule(item.moduleKey!)}
                  >
                    <span className="w-5 h-5 flex items-center justify-center shrink-0">
                      {item.icon}
                    </span>
                    <span className="flex-1 truncate">{item.label}</span>
                    <ChevronDown className={cn("h-4 w-4 transition-transform shrink-0", openModule === item.moduleKey ? "" : "-rotate-90")} />
                  </div>

                  {openModule === item.moduleKey && (
                    <div className="pt-1 pb-2 space-y-1 pl-2">
                      {item.children!.map((child) => (
                        <Link
                          key={child.href}
                          href={child.href as any}
                          className={cn(
                            "flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] text-sm font-medium rounded-lg whitespace-nowrap",
                            isItemActive(child.href)
                              ? "glass-sidebar-active"
                              : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <span className="w-4 h-4 flex items-center justify-center shrink-0">
                            {child.icon || renderDotIcon(isItemActive(child.href))}
                          </span>
                          <span className="truncate">{child.label}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )
            }

            // Expanded Mode: Standalone module
            return (
              <Link
                key={`${item.label}-${item.href}`}
                href={item.href as any}
                className={cn(
                  "flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] text-sm font-medium rounded-lg mt-1 whitespace-nowrap",
                  isItemActive(item.href)
                    ? "glass-sidebar-active"
                    : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="w-5 h-5 flex items-center justify-center shrink-0">
                  {item.icon || renderDotIcon(isItemActive(item.href))}
                </span>
                <span className="truncate flex-1">{item.label}</span>
              </Link>
            )
          })}
        </nav>
      </div>

      {/* Settings at Bottom */}
      <div className={cn("border-t border-border/70 shrink-0", isCollapsed ? "p-3 flex justify-center" : "p-3 sm:p-4")}>
        {isCollapsed ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  href="/settings"
                  className={cn(
                    "w-10 h-10 flex items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                    isItemActive('/settings')
                      ? "glass-sidebar-active font-medium"
                      : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                  )}
                  aria-label="Settings"
                />
              }
            >
              <Settings className="h-5 w-5 shrink-0" />
            </TooltipTrigger>
            <TooltipContent side="right">Settings</TooltipContent>
          </Tooltip>
        ) : (
          <Link
            href="/settings"
            className={cn(
              "flex items-center gap-2.5 px-2.5 py-2 min-h-[38px] text-sm font-medium rounded-lg whitespace-nowrap",
              isItemActive('/settings')
                ? "glass-sidebar-active"
                : "glass-sidebar-item text-muted-foreground hover:text-foreground"
            )}
          >
            <Settings className="h-5 w-5 shrink-0" />
            <span className="truncate flex-1">Settings</span>
          </Link>
        )}
      </div>
    </>
  )

  /**
   * Content rendered inside the mobile drawer (< 768px).
   * Always full-width expanded layout with close handler on every link click.
   */
  const renderMobileDrawerNavContent = () => (
    <>
      <div className="flex-1 py-4 sm:py-6 overflow-y-auto">
        <nav className="space-y-1 px-3">
          <Link
            href="/dashboard"
            onClick={closeSidebar}
            className={cn(
              "flex items-center gap-3 px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-lg whitespace-nowrap",
              pathname === '/dashboard'
                ? "glass-sidebar-active"
                : "glass-sidebar-item text-muted-foreground hover:text-foreground"
            )}
          >
            <span className="w-5 h-5 flex items-center justify-center shrink-0">
              <LayoutDashboard className="h-5 w-5 shrink-0" />
            </span>
            <span className="truncate flex-1">Dashboard</span>
          </Link>

          {userRole === 'Admin'
            ? visibleItems.map((item) => {
                const isGroup = !!(item.children && item.moduleKey)

                if (isGroup) {
                  const isGroupOpen = openModule === item.moduleKey
                  return (
                    <div key={item.moduleKey} className="space-y-1 mt-1">
                      <button
                        type="button"
                        onClick={() => toggleModule(item.moduleKey!)}
                        aria-expanded={isGroupOpen}
                        className={cn(
                          "w-full text-left flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap",
                          isGroupOpen
                            ? "text-foreground"
                            : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <span className="w-5 h-5 flex items-center justify-center shrink-0">
                          {item.icon}
                        </span>
                        <span className="flex-1 truncate">{item.label}</span>
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 transition-transform shrink-0",
                            isGroupOpen ? "" : "-rotate-90"
                          )}
                        />
                      </button>

                      {isGroupOpen && (
                        <div className="pt-1 pb-2 space-y-1 pl-2">
                          {item.children!.map((child) => {
                            const active = isItemActive(child.href)
                            return (
                              <Link
                                key={child.href}
                                href={child.href as any}
                                onClick={closeSidebar}
                                className={cn(
                                  "flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] text-sm font-medium rounded-lg whitespace-nowrap",
                                  active
                                    ? "glass-sidebar-active"
                                    : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                                )}
                              >
                                <span className="w-4 h-4 flex items-center justify-center shrink-0">
                                  {child.icon || renderDotIcon(active)}
                                </span>
                                <span className="truncate">{child.label}</span>
                              </Link>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                }

                const active = isItemActive(item.href)
                return (
                  <Link
                    key={`${item.label}-${item.href}`}
                    href={item.href as any}
                    onClick={closeSidebar}
                    className={cn(
                      "flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] text-sm font-medium rounded-lg mt-1 whitespace-nowrap",
                      active
                        ? "glass-sidebar-active"
                        : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span className="w-5 h-5 flex items-center justify-center shrink-0">
                      {item.icon || renderDotIcon(active)}
                    </span>
                    <span className="truncate flex-1">{item.label}</span>
                  </Link>
                )
              })
            : mobileVisibleItems.map((item) => {
                if (item.action === 'open-notifications') {
                  return (
                    <button
                      key={`${item.label}-${item.action}`}
                      type="button"
                      onClick={() => {
                        closeSidebar()
                        if (typeof window !== 'undefined') {
                          window.dispatchEvent(new CustomEvent('erp-open-notifications'))
                        }
                      }}
                      className={cn(
                        "w-full text-left flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] text-sm font-medium rounded-lg mt-1 whitespace-nowrap cursor-pointer",
                        "glass-sidebar-item text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span className="w-5 h-5 flex items-center justify-center shrink-0">
                        {item.icon}
                      </span>
                      <span className="truncate flex-1">{item.label}</span>
                    </button>
                  )
                }

                return (
                  <Link
                    key={`${item.label}-${item.href}`}
                    href={item.href as any}
                    onClick={closeSidebar}
                    className={cn(
                      "flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] text-sm font-medium rounded-lg mt-1 whitespace-nowrap",
                      isItemActive(item.href)
                        ? "glass-sidebar-active"
                        : "glass-sidebar-item text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span className="w-5 h-5 flex items-center justify-center shrink-0">
                      {item.icon || renderDotIcon(isItemActive(item.href))}
                    </span>
                    <span className="truncate flex-1">{item.label}</span>
                  </Link>
                )
              })}
        </nav>
      </div>

      <div className="p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border/70 shrink-0">
        <Link
          href="/settings"
          onClick={closeSidebar}
          className={cn(
            "flex items-center gap-3 px-3 py-2 min-h-[44px] text-sm font-medium rounded-lg whitespace-nowrap",
            isItemActive('/settings')
              ? "glass-sidebar-active"
              : "glass-sidebar-item text-muted-foreground hover:text-foreground"
          )}
        >
          <Settings className="h-5 w-5 shrink-0" />
          <span className="truncate flex-1">Settings</span>
        </Link>
      </div>
    </>
  )

  return (
    <>
      {/* Desktop & Tablet Persistent Collapsible Sidebar (>= 768px) */}
      <aside
        className={cn(
          "hidden md:flex border-r border-border/70 glass-shell flex-col h-full text-muted-foreground shrink-0 select-none overflow-hidden",
          isHydrated ? "transition-[width] duration-300 ease-in-out" : "transition-none",
          isCollapsed ? "w-[72px]" : "w-[240px]"
        )}
      >
        {/* Persistent Sidebar Header */}
        <div
          className={cn(
            "h-16 flex items-center border-b border-border shrink-0 overflow-hidden",
            isCollapsed ? "justify-center px-2" : "px-3"
          )}
        >
          {isCollapsed ? (
            <Link
              href="/dashboard"
              className="relative h-10 w-10 rounded-lg flex items-center justify-center hover:bg-sidebar-accent transition-colors cursor-pointer group focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
              aria-label="TripleS ERP Dashboard"
            >
              <div className="relative h-9 w-9 overflow-hidden rounded-lg shrink-0 group-hover:scale-95 transition-transform">
                <Image src="/logo.png" alt="Company Logo" fill sizes="36px" className="object-contain" priority />
              </div>
            </Link>
          ) : (
            <Link
              href="/dashboard"
              className="flex items-center text-foreground min-w-0 overflow-hidden hover:opacity-90 transition-opacity"
              aria-label="TripleS ERP Dashboard"
            >
              <div className="relative h-10 w-10 overflow-hidden rounded-lg shrink-0">
                <Image src="/logo.png" alt="Company Logo" fill sizes="40px" className="object-contain" priority />
              </div>
              <h2 className="text-xl font-bold tracking-tight truncate ml-2.5">
                TripleS ERP
              </h2>
            </Link>
          )}
        </div>

        {renderDesktopNavContent()}
      </aside>

      {/* Mobile Drawer (< 768px) */}
      {isOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in-0"
            onClick={closeSidebar}
          />

          {/* Drawer Panel */}
          <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] glass-shell border-r border-border/70 shadow-2xl flex flex-col z-50 pt-[env(safe-area-inset-top)] animate-in slide-in-from-left duration-300">
            <div className="h-16 flex items-center justify-between px-4 border-b border-border/70 shrink-0">
              <div className="flex items-center text-foreground">
                <div className="relative h-10 w-10 overflow-hidden rounded-lg shrink-0">
                  <Image src="/logo.png" alt="Company Logo" fill sizes="40px" className="object-contain" priority />
                </div>
                <h2 className="text-lg font-bold tracking-tight truncate ml-2.5">TripleS ERP</h2>
              </div>
              <button
                type="button"
                onClick={closeSidebar}
                className="w-11 h-11 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground glass-sidebar-item cursor-pointer"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {renderMobileDrawerNavContent()}
          </div>
        </div>
      )}
    </>
  )
}
