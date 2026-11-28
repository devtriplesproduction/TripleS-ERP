/**
 * Config-driven mapping from an HOD's normalized department key
 * to the allowed member department keys they can view and assign
 * as Project Members.
 *
 * To support additional HOD departments in the future, add entries to
 * `HOD_ALLOWED_MEMBER_DEPARTMENTS` (and optional aliases in `DEPARTMENT_KEY_ALIASES`).
 */
export const HOD_ALLOWED_MEMBER_DEPARTMENTS: Record<string, readonly string[]> = {
  content: ['content'],
  development: ['development'],
  management: ['management'],
}

export type ServiceCategoryKey = 'content' | 'development'

/**
 * Config-driven mapping from a project service category key
 * to the allowed normalized employee department keys.
 */
export const SERVICE_CATEGORY_TO_DEPARTMENTS: Record<ServiceCategoryKey, readonly string[]> = {
  content: ['content'],
  development: ['development'],
}

export const DEPARTMENT_KEY_ALIASES: Record<string, string> = {
  content: 'content',
  'content department': 'content',
  'content operations': 'content',
  development: 'development',
  'development department': 'development',
  developer: 'development',
  'developer department': 'development',
  management: 'management',
  'management department': 'management',
}

export interface DepartmentScopedUser {
  role?: string | null
  is_hod?: boolean | null
  department?: string | null
}

/**
 * Normalizes a department string into a canonical config key.
 */
export function normalizeDepartmentKey(department?: string | null): string {
  const cleaned = (department || '').trim().toLowerCase().replace(/\s+/g, ' ')
  if (!cleaned) return ''
  if (DEPARTMENT_KEY_ALIASES[cleaned]) {
    return DEPARTMENT_KEY_ALIASES[cleaned]
  }
  const withoutSuffix = cleaned.replace(/\s+department$/, '').trim()
  return DEPARTMENT_KEY_ALIASES[withoutSuffix] || withoutSuffix
}

export function isAdminRole(role?: string | null): boolean {
  const r = (role || '').trim().toLowerCase()
  return r === 'admin' || r === 'super admin' || r === 'super_admin'
}

/**
 * Resolves allowed normalized member departments for the given user.
 * Returns `null` when unrestricted (Admin / Super Admin / non-HOD).
 * Returns `string[]` when restricted (non-Admin HODs); returns `[]` if HOD has no department.
 */
export function getAllowedMemberDepartments(user?: DepartmentScopedUser | null): string[] | null {
  if (!user) return []
  if (isAdminRole(user.role)) return null
  if (!user.is_hod) return null

  const hodDept = normalizeDepartmentKey(user.department)
  if (!hodDept) return []

  const configured = HOD_ALLOWED_MEMBER_DEPARTMENTS[hodDept]
  if (configured) {
    return Array.from(new Set(configured.map((d) => normalizeDepartmentKey(d)).filter(Boolean)))
  }

  return [hodDept]
}

/**
 * Checks whether a single employee record is permitted for the given user.
 */
export function isEmployeeAllowedForUser<T extends { department?: string | null }>(
  employee: T,
  user?: DepartmentScopedUser | null
): boolean {
  const allowedDepts = getAllowedMemberDepartments(user)
  if (allowedDepts === null) return true
  if (allowedDepts.length === 0) return false

  const empDept = normalizeDepartmentKey(employee?.department)
  if (!empDept) return false
  return allowedDepts.includes(empDept)
}

/**
 * Filters a list of employees to only those allowed for the given user.
 * Admin / Super Admin and non-HOD users receive the list unchanged.
 */
export function filterEmployeesForUser<T extends { department?: string | null }>(
  employees: T[],
  user?: DepartmentScopedUser | null
): T[] {
  const allowedDepts = getAllowedMemberDepartments(user)
  if (allowedDepts === null) return employees
  if (allowedDepts.length === 0) return []

  return employees.filter((emp) => {
    const empDept = normalizeDepartmentKey(emp?.department)
    return Boolean(empDept && allowedDepts.includes(empDept))
  })
}

/**
 * Resolves unique normalized department keys allowed for a list of service categories.
 */
export function getAllowedDepartmentsForServiceCategories(
  categories: readonly ServiceCategoryKey[]
): string[] {
  const allowed: string[] = []
  for (const cat of categories) {
    const depts = SERVICE_CATEGORY_TO_DEPARTMENTS[cat] || []
    for (const d of depts) {
      const key = normalizeDepartmentKey(d)
      if (key && !allowed.includes(key)) {
        allowed.push(key)
      }
    }
  }
  return allowed
}

/**
 * Filters employees to only those whose department belongs to `allowedDepartments`.
 */
export function filterEmployeesByDepartments<T extends { department?: string | null }>(
  employees: T[],
  allowedDepartments: readonly string[]
): T[] {
  const normalizedAllowed = allowedDepartments
    .map((d) => normalizeDepartmentKey(d))
    .filter(Boolean)

  if (normalizedAllowed.length === 0) return []

  return employees.filter((emp) => {
    const empDept = normalizeDepartmentKey(emp?.department)
    return Boolean(empDept && normalizedAllowed.includes(empDept))
  })
}
