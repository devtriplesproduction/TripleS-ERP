import { type AuthUser } from '@/lib/auth'
import { normalizeDepartmentKey } from '@/config/departments'

export function isUserAdmin(user: { role?: string | null } | null | undefined): boolean {
  if (!user) return false
  const r = (user.role || '').toLowerCase()
  return r === 'admin' || r === 'super admin' || r === 'super_admin'
}

export function isUserManager(user: AuthUser | null): boolean {
  if (!user) return false
  const r = (user.role || '').toLowerCase()
  return r === 'manager'
}

export function isUserHOD(user: AuthUser | null): boolean {
  if (!user) return false
  return !!user.is_hod
}

export function isUserHR(user: AuthUser | null): boolean {
  if (!user) return false
  return (user.role || '').toLowerCase() === 'hr'
}

export function canChangeProjectManager(user: AuthUser | null): boolean {
  if (!user) return false
  return isUserAdmin(user) || isUserHR(user) || isUserHOD(user)
}

export function canManageClients(user: AuthUser | null): boolean {
  return isUserAdmin(user) || isUserManager(user)
}

/**
 * Restricted fields: contact_number, whatsapp_number, email
 * Allowed ONLY for Admin and Manager.
 * Strictly forbidden for HOD and Employee.
 */
export function canViewRestrictedClientInfo(user: AuthUser | null): boolean {
  return isUserAdmin(user) || isUserManager(user)
}

/**
 * HOD is responsible for creating projects.
 * Admin and Manager also have project creation rights.
 */
export function canCreateProjects(user: AuthUser | null): boolean {
  if (!user) return false
  return isUserAdmin(user) || isUserManager(user) || isUserHOD(user)
}

export function canEditProject(
  user: AuthUser | null,
  projectCreatedBy?: string | null,
  projectDepartment?: string | null
): boolean {
  if (!user) return false
  if (isUserAdmin(user) || isUserManager(user)) return true
  if (isUserHOD(user)) {
    if (projectDepartment && user.department) {
      const userDeptKey = normalizeDepartmentKey(user.department)
      const projDeptTokens = projectDepartment
        .split(',')
        .map((part) => normalizeDepartmentKey(part))
        .filter(Boolean)
      return (
        projDeptTokens.includes(userDeptKey) ||
        projectDepartment.toLowerCase().includes(user.department.trim().toLowerCase())
      )
    }
    return true
  }
  return false
}

/**
 * Only authorized users (Admin, Manager, HOD, or assigned Project Manager) can assign or remove project members.
 */
export function canAssignProjectMembers(user: AuthUser | null, project?: { project_manager_id?: string | null; created_by?: string | null } | null): boolean {
  if (!user) return false
  if (isUserAdmin(user) || isUserManager(user) || isUserHOD(user)) return true
  if (project?.project_manager_id && project.project_manager_id === user.id) return true
  return false
}

/**
 * HOD / Project Manager can create and edit tasks.
 */
export function canManageTasks(user: AuthUser | null): boolean {
  return isUserAdmin(user) || isUserManager(user) || isUserHOD(user)
}

/**
 * Can an employee update task status?
 * HOD/Manager/Admin can always update any status.
 * An assigned employee can update their assigned task.
 */
export function canUpdateTaskStatus(user: AuthUser | null, isAssignee: boolean): boolean {
  if (!user) return false
  if (isUserAdmin(user) || isUserManager(user) || isUserHOD(user)) return true
  return isAssignee
}

/**
 * FINANCIAL DATA ACCESS:
 * Strictly limited to HR and Admin.
 * HOD, Manager, and Employee must NEVER be allowed access to salary, stipend, CTC, or payroll.
 */
export function canAccessFinancialData(user: AuthUser | null): boolean {
  if (!user) return false
  const r = (user.role || '').toLowerCase()
  return r === 'admin' || r === 'super admin' || r === 'super_admin' || r === 'hr'
}

/**
 * PROJECT BUDGET ACCESS:
 * Strictly limited to Admin and Super Admin users.
 * HODs, Managers, HR, and regular employees must not view project budgets, utilization, or milestones.
 */
export function canViewProjectBudget(user: { role?: string | null } | null | undefined): boolean {
  if (!user) return false
  return isUserAdmin(user)
}
