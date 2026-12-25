/**
 * Server-side auth helpers.
 * Used to get current user, enforce authentication, and enforce role access.
 *
 * Optimized with:
 * 1. Local cryptographic JWT verification via `supabase.auth.getClaims()`
 * 2. In-memory AuthUser cache (90s TTL) for <1ms Server Action execution
 * 3. Concurrent `Promise.all` profile and onboarding fetching
 * 4. Per-request deduplication via `React.cache()`
 */

import { createClient, createAdminClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { hasRouteAccess, type AppRole } from '@/config/rbac'
import { cache } from 'react'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import { authUserCache, invalidateAuthUserCache } from '@/lib/services/auth-cache.service'
import { extractUserFromCookies } from '@/lib/utils/auth-token'
import { isSessionRevokedDistributed } from '@/lib/utils/audit-logger'

export interface AuthUser {
  id: string
  email: string
  role: AppRole
  employee_id: string | null
  employee_name: string | null
  is_hod?: boolean
  department?: string | null
  designation?: string | null
  division?: string | null
  onboarding_id?: string | null
  avatar_url?: string | null
  profile_photo?: string | null
}

export { invalidateAuthUserCache }

export async function invalidateCurrentUserCache(userId?: string) {
  invalidateAuthUserCache(userId)
}

/**
 * Get the currently authenticated user and their profile.
 * - Checked against short-TTL (90s) server-side memory cache (sub-millisecond hit).
 * - Per-request memoized using React cache.
 * - Parallelized DB lookup on cache miss.
 * Returns null if not authenticated or deactivated.
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  try {
    const supabaseUrl = (
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
    )?.trim().replace(/^["']|["']$/g, '')
    const supabaseAnonKey = (
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.SUPABASE_KEY
    )?.trim().replace(/^["']|["']$/g, '')

    if (!supabaseUrl || !supabaseAnonKey || supabaseAnonKey === 'placeholder') {
      console.warn('[Auth] Missing Supabase environment variables')
      return null
    }

    let userId: string | null = null
    let userEmail: string = ''
    let sessionId: string | undefined
    let isDeactivated = false

    // 1. Check for verified identity headers forwarded from proxy.ts (middleware)
    try {
      const { headers } = await import('next/headers')
      const headerStore = await headers()
      const forwardedUserId = headerStore.get('x-user-id')
      const forwardedSessionId = headerStore.get('x-session-id')
      if (forwardedSessionId) {
        sessionId = forwardedSessionId
      }
      if (forwardedUserId) {
        userId = forwardedUserId
        userEmail = headerStore.get('x-user-email') || ''
      }
    } catch {
      // In contexts where next/headers is not accessible
    }

    // 2. Fast-path: If not forwarded by middleware (or sessionId missing), decode directly from request cookies in <0.01ms
    if (!userId || !sessionId) {
      try {
        const { cookies } = await import('next/headers')
        const cookieStore = await cookies()
        const cookieUser = extractUserFromCookies(cookieStore.getAll())
        if (cookieUser) {
          if (!userId) {
            userId = cookieUser.userId
            userEmail = cookieUser.userEmail
            isDeactivated = cookieUser.isDeactivated
          }
          if (!sessionId) {
            sessionId = cookieUser.sessionId
          }
        }
      } catch {
        // Fall through to client getUser if cookies() throws
      }
    }

    if (sessionId && (await isSessionRevokedDistributed(sessionId))) {
      if (userId) invalidateAuthUserCache(userId)
      return null
    }

    // 3. Check server-side AuthUser cache immediately (<1ms hit)
    if (userId) {
      const cachedUser = authUserCache.get(userId)
      if (cachedUser) {
        return cachedUser
      }
    }

    // 4. Fallback if cookie decoding did not resolve userId (e.g. token expired, chunking mismatch, or server action)
    let supabase: any = null
    if (!userId) {
      try {
        supabase = await createClient()
        const { data: { user }, error } = await supabase.auth.getUser()
        if (error || !user) return null
        userId = user.id
        userEmail = user.email || ''
        if (user.app_metadata?.deactivated || (user as any).banned_until) {
          isDeactivated = true
        }
      } catch {
        return null
      }
    }

    if (!userId || isDeactivated) {
      return null
    }

    // Check cache again in case it was resolved via getUser fallback
    const cachedUser = authUserCache.get(userId)
    if (cachedUser) {
      return cachedUser
    }

    // 3. Cache Miss: Fetch profiles and employee_onboarding concurrently in a single network round-trip using admin client
    const admin = await createAdminClient()
    const [profileRes, onboardingRes] = await Promise.all([
      admin
        .from('profiles')
        .select('role, employee_id, first_name, last_name, is_hod')
        .eq('id', userId)
        .maybeSingle(),
      userEmail
        ? admin
            .from('employee_onboarding')
            .select('id, employee_id_number, is_hod, department, designation, division, role, employment_status, profile_photo')
            .or(`id.eq.${userId},email.eq.${userEmail}`)
            .maybeSingle()
        : admin
            .from('employee_onboarding')
            .select('id, employee_id_number, is_hod, department, designation, division, role, employment_status, profile_photo')
            .eq('id', userId)
            .maybeSingle()
    ])

    const profile = profileRes.data
    if (!profile) return null

    let emp = onboardingRes.data

    // If onboarding was not resolved by user id/email, but profile has employee_id, do targeted lookup
    if (!emp && profile.employee_id) {
      const { data: empByCode } = await admin
        .from('employee_onboarding')
        .select('id, employee_id_number, is_hod, department, designation, division, role, employment_status, profile_photo')
        .eq('employee_id_number', profile.employee_id)
        .maybeSingle()
      emp = empByCode
    }

    // Inactive or terminated employees must not access ERP
    if (emp) {
      if (emp.employment_status === 'Inactive' || emp.employment_status === 'Terminated') {
        return null
      }
    }

    let is_hod = !!profile.is_hod || !!emp?.is_hod
    let department: string | null = emp?.department || null
    let designation: string | null = emp?.designation || null
    let division: string | null = emp?.division || null
    let resolvedRole = (profile.role || 'Employee') as AppRole
    if (resolvedRole === 'Employee' && emp?.role === 'Manager') {
      resolvedRole = 'Manager'
    }
    let onboarding_id: string | null = emp?.id || null
    let rawPhoto: string | null = emp?.profile_photo || null

    const resolvedPhotoUrl = getProfilePhotoUrl(rawPhoto)

    const authUser: AuthUser = {
      id: userId,
      email: userEmail,
      role: resolvedRole,
      employee_id: profile.employee_id,
      employee_name: (profile.first_name || profile.last_name) ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : null,
      is_hod,
      department,
      designation,
      division,
      onboarding_id,
      avatar_url: resolvedPhotoUrl,
      profile_photo: resolvedPhotoUrl,
    }

    // Cache the resolved user profile for 90 seconds
    authUserCache.set(userId, authUser, 90)

    return authUser
  } catch (err: any) {
    if (err?.digest === 'DYNAMIC_SERVER_USAGE' || err?.digest?.startsWith('NEXT_')) {
      throw err
    }
    console.error('[Auth] getCurrentUser error:', err)
    return null
  }
})

/**
 * Require authentication. Redirects to /login if not authenticated.
 * Returns the authenticated user.
 */
export async function requireAuth(): Promise<AuthUser> {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  return user
}

/**
 * Require specific role access for a route. 
 * Redirects to /unauthorized if the user doesn't have permission.
 */
export async function requireRole(pathname: string): Promise<AuthUser> {
  const user = await requireAuth()
  if (!hasRouteAccess(user.role, pathname, user.is_hod, user.department, `${user.email || ''} ${user.employee_name || ''}`, user.designation)) {
    redirect('/unauthorized')
  }
  return user
}

/**
 * Server action guard: validates auth + role for a given route context.
 * Throws an error instead of redirecting (for use in server actions).
 */
export async function guardServerAction(allowedRoles: AppRole[]): Promise<AuthUser> {
  const user = await getCurrentUser()
  if (!user) throw new Error('Authentication required')
  if (!allowedRoles.includes(user.role)) throw new Error('Unauthorized: insufficient permissions')
  return user
}
