'use server'

import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import { filterEmployeesForUser } from '@/config/departments'

export interface AssignableEmployee {
  id: string // profiles id / user_id
  name: string
  employee_id: string | null
  department: string | null
  designation: string | null
  profile_photo: string | null
  employment_status?: string | null
  employment_type?: string | null
}

// In-memory cache for assignable employees & note share members (60s TTL)
let assignableEmployeesCache: { data: AssignableEmployee[]; timestamp: number } | null = null
let noteShareMembersCache: { data: AssignableEmployee[]; timestamp: number } | null = null
const ASSIGNABLE_CACHE_TTL_MS = 60 * 1000 // 60 seconds

export async function invalidateAssignableEmployeesCache(): Promise<void> {
  assignableEmployeesCache = null
  noteShareMembersCache = null
}

export async function invalidateNoteShareMembersCache(): Promise<void> {
  noteShareMembersCache = null
}

/**
 * Fetch list of active employees for project & task assignments.
 * STRICT SECURITY RULE:
 * This action NEVER queries or exposes salary, stipend, basic_salary, CTC,
 * payroll, bank details, or private financial compensation.
 */
export const getAssignableEmployees = cache(async (): Promise<{ success: boolean; data: AssignableEmployee[]; error?: string }> => {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, data: [], error: 'Authentication required' }
    }

    // Serve from in-memory cache if fresh (always apply per-user department filtering)
    const now = Date.now()
    if (assignableEmployeesCache && now - assignableEmployeesCache.timestamp < ASSIGNABLE_CACHE_TTL_MS) {
      return { success: true, data: filterEmployeesForUser(assignableEmployeesCache.data, user) }
    }

    const admin = await createAdminClient()

    // 1. Fetch profiles and employee_onboarding concurrently
    const [profilesRes, onboardingRes] = await Promise.all([
      admin.from('profiles').select('id, first_name, last_name, employee_id, department').order('first_name', { ascending: true }),
      admin.from('employee_onboarding').select('employee_id_number, department, designation, profile_photo, employment_status, employment_type')
    ])

    const profiles = profilesRes.data
    const onboarding = onboardingRes.data

    if (profilesRes.error || !profiles) {
      return { success: true, data: [] }
    }

    const onboardingMap = new Map<string, any>()
    if (onboarding) {
      for (const emp of onboarding) {
        if (emp.employee_id_number) {
          onboardingMap.set(emp.employee_id_number, emp)
        }
      }
    }

    const result: AssignableEmployee[] = profiles
      .filter(p => p.first_name?.toLowerCase() !== 'admin' && `${p.first_name || ''} ${p.last_name || ''}`.trim().toLowerCase() !== 'admin')
      .filter(p => {
        // Exclude profiles that are deactivated or inactive
        const pAny = p as any
        if (pAny.is_active === false || pAny.deactivated_at != null) {
          return false
        }
        // Exclude profiles without matching onboarding record
        if (!p.employee_id || !onboardingMap.has(p.employee_id)) {
          return false
        }
        // Exclude inactive / terminated onboarding records
        const emp = onboardingMap.get(p.employee_id)
        const status = (emp?.employment_status || '').toLowerCase()
        if (status === 'inactive' || status === 'terminated' || (status && status !== 'active') || emp?.deactivated_at != null) {
          return false
        }
        return true
      })
      .map(p => {
      const emp = p.employee_id ? onboardingMap.get(p.employee_id) : null
      const fullName = `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Employee'

      return {
        id: p.id,
        name: fullName,
        employee_id: p.employee_id,
        department: emp?.department || (p as any)?.department || null,
        designation: emp?.designation || null,
        profile_photo: getProfilePhotoUrl(emp?.profile_photo),
        employment_status: emp?.employment_status || 'Active',
        employment_type: emp?.employment_type || null,
      }
    })

    // Cache the full active employee list; filter per-caller before returning
    assignableEmployeesCache = {
      data: result,
      timestamp: Date.now()
    }

    return { success: true, data: filterEmployeesForUser(result, user) }
  } catch (err: any) {
    return { success: false, data: [], error: err.message || 'Failed to fetch employees' }
  }
})

/**
 * Fetch all active ERP team members (including Admin, HR, Managers, HODs, and Employees)
 * across all departments for Personal Note sharing, excluding the current user and
 * deactivated accounts.
 * STRICT SECURITY RULE: Never queries or exposes salary, bank, or financial PII.
 */
export async function getNoteShareMembersAction(): Promise<{
  success: boolean
  data: AssignableEmployee[]
  error?: string
}> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, data: [], error: 'Authentication required' }
    }

    const now = Date.now()
    if (noteShareMembersCache && now - noteShareMembersCache.timestamp < ASSIGNABLE_CACHE_TTL_MS) {
      return {
        success: true,
        data: noteShareMembersCache.data.filter((m) => m.id !== user.id),
      }
    }

    const admin = await createAdminClient()

    const [profilesRes, onboardingRes] = await Promise.all([
      admin
        .from('profiles')
        .select('id, first_name, last_name, employee_id, department, role, is_active, deactivated_at')
        .order('first_name', { ascending: true }),
      admin
        .from('employee_onboarding')
        .select('employee_id_number, department, designation, profile_photo, employment_status, employment_type, deactivated_at'),
    ])

    const profiles = profilesRes.data
    const onboarding = onboardingRes.data

    if (profilesRes.error || !profiles) {
      return { success: true, data: [] }
    }

    const onboardingMap = new Map<string, any>()
    if (onboarding) {
      for (const emp of onboarding) {
        if (emp.employee_id_number) {
          onboardingMap.set(emp.employee_id_number, emp)
        }
      }
    }

    const result: AssignableEmployee[] = profiles
      .filter((p: any) => {
        if (p.is_active === false || p.deactivated_at != null) return false

        const emp = p.employee_id ? onboardingMap.get(p.employee_id) : null
        if (emp) {
          const status = (emp.employment_status || '').toLowerCase()
          if (
            status === 'inactive' ||
            status === 'terminated' ||
            (status && status !== 'active') ||
            emp.deactivated_at != null
          ) {
            return false
          }
        }
        return true
      })
      .map((p: any) => {
        const emp = p.employee_id ? onboardingMap.get(p.employee_id) : null
        const fullName =
          `${p.first_name || ''} ${p.last_name || ''}`.trim() ||
          (p.role ? String(p.role) : 'Team Member')

        return {
          id: p.id,
          name: fullName,
          employee_id: p.employee_id || null,
          department: emp?.department || p.department || null,
          designation: emp?.designation || (p.role ? String(p.role) : null),
          profile_photo: getProfilePhotoUrl(emp?.profile_photo),
          employment_status: emp?.employment_status || 'Active',
          employment_type: emp?.employment_type || null,
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))

    noteShareMembersCache = { data: result, timestamp: Date.now() }

    return { success: true, data: result.filter((m) => m.id !== user.id) }
  } catch (err: any) {
    return {
      success: false,
      data: [],
      error: err.message || 'Failed to fetch team members',
    }
  }
}
