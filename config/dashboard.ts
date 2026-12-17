import { canAccessAccounting, type AppRole } from '@/config/rbac'
import { isAdminRole } from '@/config/departments'
import type { AccountingDashboardData } from '@/types/accounting'

export const EMPTY_ACCOUNTING_DATA: AccountingDashboardData = {
  totalIncome: 0,
  totalExpenses: 0,
  netBalance: 0,
  bankAccountBalance: 0,
  activeBankAccountsCount: 0,
  pendingIncomeCount: 0,
  pendingExpensesCount: 0,
  recentTransactions: [],
  monthlyBreakdown: [],
  topExpenseCategories: [],
  topIncomeCategories: [],
  bankAccounts: [],
}

export type DashboardView = 'ADMIN' | 'DEVELOPER' | 'CONTENT' | 'ACCOUNTING'

export const ALL_DASHBOARD_VIEWS: readonly DashboardView[] = [
  'ADMIN',
  'DEVELOPER',
  'CONTENT',
  'ACCOUNTING',
] as const

export interface DashboardViewMeta {
  id: DashboardView
  label: string
}

export const DASHBOARD_VIEW_META: Record<DashboardView, DashboardViewMeta> = {
  ADMIN: { id: 'ADMIN', label: 'Admin View' },
  DEVELOPER: { id: 'DEVELOPER', label: 'Developer View' },
  CONTENT: { id: 'CONTENT', label: 'Content View' },
  ACCOUNTING: { id: 'ACCOUNTING', label: 'Accounting' },
}

export interface DashboardAccessRule {
  /** Dashboard views visible and accessible on /dashboard */
  allowedViews: readonly DashboardView[]
  /** Default view selected when /dashboard loads */
  defaultView: DashboardView
  /**
   * Whether the view switcher UI should be displayed.
   * Defaults to true only when more than one view is allowed.
   */
  showSwitcher?: boolean
  /**
   * When true, any view outside `allowedViews` is strictly blocked (HTTP 403)
   * on backend endpoints, server actions, and direct URL access (e.g. /dashboard?view=... or /accounting).
   * Defaults to true for department-HOD entries (`:HOD` / `:HOD:<dept>`) and false for legacy base roles.
   */
  enforceStrict?: boolean
}

export interface ResolvedDashboardAccessConfig {
  matchedKey: string
  allowedViews: readonly DashboardView[]
  defaultView: DashboardView
  showSwitcher: boolean
  enforceStrict: boolean
}

export interface DashboardUserContext {
  role?: AppRole | string | null
  is_hod?: boolean | null
  department?: string | null
  employee_name?: string | null
  email?: string | null
}

const STANDARD_EMPLOYEE_NAMES = new Set(['harishchandra nanavare', 'harishchandra'])

function shouldUseStandardEmployeeDashboard(
  user: DashboardUserContext | null | undefined,
  role: string,
  isHod: boolean
): boolean {
  if (role !== 'Employee' || isHod) return false
  const normalizedName = (user?.employee_name || '').trim().toLowerCase()
  const normalizedEmail = (user?.email || '').trim().toLowerCase()
  return (
    STANDARD_EMPLOYEE_NAMES.has(normalizedName) ||
    normalizedName.startsWith('harishchandra ') ||
    normalizedEmail.startsWith('harishchandra')
  )
}

/**
 * Config-driven role -> allowed dashboards map.
 *
 * Lookup priority (most specific to least specific):
 * 1. `${role}:HOD:${department}` (lowercase trimmed department, e.g. `Employee:HOD:content`)
 * 2. `${role}:HOD`
 * 3. `${role}:${department}` (lowercase trimmed department, e.g. `Employee:content`)
 * 4. `${role}` (base role fallback)
 *
 * To restrict additional departments later, add an entry such as:
 * `'Employee:HOD:accounts': { allowedViews: ['ACCOUNTING'], defaultView: 'ACCOUNTING' }`
 */
export const ROLE_DASHBOARD_MAP: Record<string, DashboardAccessRule> = {
  // Employee · HOD in Content Department: strictly Content Operations only
  'Employee:HOD:content': {
    allowedViews: ['CONTENT'],
    defaultView: 'CONTENT',
    showSwitcher: false,
    enforceStrict: true,
  },

  // Preserve existing behavior for non-HOD Content department Employees and Managers
  'Employee:content': {
    allowedViews: ['DEVELOPER', 'CONTENT'],
    defaultView: 'CONTENT',
    showSwitcher: true,
    enforceStrict: false,
  },
  'Manager:content': {
    allowedViews: ['DEVELOPER', 'CONTENT'],
    defaultView: 'CONTENT',
    showSwitcher: true,
    enforceStrict: false,
  },

  // Base role defaults (Accounting is Admin-only across the entire ERP)
  Admin: {
    allowedViews: ['ADMIN', 'DEVELOPER', 'CONTENT', 'ACCOUNTING'],
    defaultView: 'ADMIN',
    showSwitcher: true,
    enforceStrict: false,
  },
  Manager: {
    allowedViews: ['DEVELOPER', 'CONTENT'],
    defaultView: 'DEVELOPER',
    showSwitcher: true,
    enforceStrict: false,
  },
  HR: {
    allowedViews: ['DEVELOPER'],
    defaultView: 'DEVELOPER',
    showSwitcher: false,
    enforceStrict: false,
  },
  Employee: {
    allowedViews: ['DEVELOPER'],
    defaultView: 'DEVELOPER',
    showSwitcher: false,
    enforceStrict: false,
  },
}

const DEFAULT_FALLBACK_RULE: DashboardAccessRule = {
  allowedViews: ['DEVELOPER'],
  defaultView: 'DEVELOPER',
  showSwitcher: false,
  enforceStrict: false,
}

/**
 * Resolve the dashboard access configuration for a user from ROLE_DASHBOARD_MAP.
 */
export function getDashboardAccessConfig(
  user: DashboardUserContext | null | undefined
): ResolvedDashboardAccessConfig {
  const role = isAdminRole(user?.role) ? 'Admin' : (user?.role || '').trim()
  const dept = (user?.department || '').trim().toLowerCase()
  const isHod = Boolean(user?.is_hod)

  if (shouldUseStandardEmployeeDashboard(user, role, isHod)) {
    const employeeRule = ROLE_DASHBOARD_MAP.Employee
    return {
      matchedKey: 'Employee',
      allowedViews: employeeRule.allowedViews,
      defaultView: employeeRule.defaultView,
      showSwitcher: false,
      enforceStrict: Boolean(employeeRule.enforceStrict),
    }
  }

  const candidates: string[] = []
  if (role) {
    if (isHod && dept) candidates.push(`${role}:HOD:${dept}`)
    if (isHod) candidates.push(`${role}:HOD`)
    if (dept) candidates.push(`${role}:${dept}`)
    candidates.push(role)
  }

  let matchedKey = 'default'
  let rule: DashboardAccessRule = DEFAULT_FALLBACK_RULE

  for (const key of candidates) {
    if (Object.prototype.hasOwnProperty.call(ROLE_DASHBOARD_MAP, key)) {
      matchedKey = key
      rule = ROLE_DASHBOARD_MAP[key]
      break
    }
  }

  const allowedViews = rule.allowedViews.length > 0 ? rule.allowedViews : [rule.defaultView]
  const defaultView = allowedViews.includes(rule.defaultView) ? rule.defaultView : allowedViews[0]
  const showSwitcher =
    typeof rule.showSwitcher === 'boolean' ? rule.showSwitcher && allowedViews.length > 1 : allowedViews.length > 1
  const enforceStrict =
    typeof rule.enforceStrict === 'boolean' ? rule.enforceStrict : matchedKey.includes(':HOD')

  return {
    matchedKey,
    allowedViews,
    defaultView,
    showSwitcher,
    enforceStrict,
  }
}

/**
 * Returns true if the user is allowed to see the given view in the /dashboard view switcher.
 */
export function canAccessDashboardView(
  user: DashboardUserContext | null | undefined,
  view: DashboardView
): boolean {
  if (!user || !user.role) return false
  if (view === 'ACCOUNTING' && !canAccessAccounting(user)) return false
  const config = getDashboardAccessConfig(user)
  return config.allowedViews.includes(view)
}

/**
 * Returns true when the user is explicitly blocked at the backend/route level (403)
 * from accessing the given dashboard view or its underlying module/API data.
 */
export function isDashboardViewBlocked(
  user: DashboardUserContext | null | undefined,
  view: DashboardView
): boolean {
  if (!user || !user.role) return true
  if (view === 'ACCOUNTING' && !canAccessAccounting(user)) return true
  const config = getDashboardAccessConfig(user)
  if (!config.enforceStrict) return false
  return !config.allowedViews.includes(view)
}

const VIEW_QUERY_ALIASES: Record<string, DashboardView> = {
  admin: 'ADMIN',
  'admin-view': 'ADMIN',
  developer: 'DEVELOPER',
  dev: 'DEVELOPER',
  'developer-view': 'DEVELOPER',
  content: 'CONTENT',
  'content-operations': 'CONTENT',
  accounting: 'ACCOUNTING',
  accounts: 'ACCOUNTING',
  'accounting-module': 'ACCOUNTING',
}

/**
 * Normalize a raw view string (e.g. from query params or API requests) into a DashboardView.
 * Returns null if not provided, or 'INVALID' if a non-empty unrecognized value was passed.
 */
export function normalizeDashboardViewParam(
  raw: string | string[] | null | undefined
): DashboardView | 'INVALID' | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (!value || !value.trim()) return null
  const normalized = value.trim().toLowerCase()
  return VIEW_QUERY_ALIASES[normalized] || 'INVALID'
}

/**
 * Extract the requested dashboard view from URL search params (`view`, `tab`, or `dashboard`).
 */
export function parseRequestedDashboardView(
  searchParams:
    | URLSearchParams
    | Record<string, string | string[] | undefined>
    | null
    | undefined
): DashboardView | 'INVALID' | null {
  if (!searchParams) return null

  const getParam = (key: string): string | string[] | undefined => {
    if (searchParams instanceof URLSearchParams) {
      return searchParams.get(key) ?? undefined
    }
    return searchParams[key]
  }

  for (const key of ['view', 'tab', 'dashboard']) {
    const parsed = normalizeDashboardViewParam(getParam(key))
    if (parsed !== null) return parsed
  }

  return null
}
