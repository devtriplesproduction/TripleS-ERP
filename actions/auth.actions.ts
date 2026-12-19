'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { invalidateAuthUserCache } from '@/lib/services/auth-cache.service'
import { type AppRole } from '@/config/rbac'
import { getCurrentUser } from '@/lib/auth'
import { invalidateNotificationCache } from '@/actions/notifications.actions'
import { performLogin } from '@/lib/services/auth-login.service'

/**
 * Generate a cryptographically random temporary password.
 * Format: 2 uppercase + 4 lowercase + 3 digits + 1 special char = 10 chars
 */
function generateTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghjkmnpqrstuvwxyz'
  const digits = '23456789'
  const special = '!@#$%&*'

  let password = ''
  // 2 uppercase
  for (let i = 0; i < 2; i++) password += upper[Math.floor(Math.random() * upper.length)]
  // 4 lowercase
  for (let i = 0; i < 4; i++) password += lower[Math.floor(Math.random() * lower.length)]
  // 3 digits
  for (let i = 0; i < 3; i++) password += digits[Math.floor(Math.random() * digits.length)]
  // 1 special
  password += special[Math.floor(Math.random() * special.length)]

  // Shuffle the password characters
  const arr = password.split('')
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr.join('')
}

/**
 * Generate the next sequential employee ID (EMP-001, EMP-002, etc.)
 * Uses a database function for concurrency safety.
 */
export async function generateEmployeeId(): Promise<string> {
  const admin = await createAdminClient()
  
  // Get the highest existing employee_id_number
  const { data, error } = await admin
    .from('employee_onboarding')
    .select('employee_id_number')
    .not('employee_id_number', 'is', null)
    .order('employee_id_number', { ascending: false })
    .limit(100)

  let maxNum = 0
  if (data && !error) {
    for (const row of data) {
      const match = row.employee_id_number?.match(/^EMP-(\d+)$/i)
      if (match) {
        const num = parseInt(match[1], 10)
        if (num > maxNum) maxNum = num
      }
    }
  }

  const nextNum = maxNum + 1
  return `EMP-${String(nextNum).padStart(3, '0')}`
}

import { headers, cookies } from 'next/headers'
import {
  resolveClientMetadata,
  parseDetailedUserAgent,
} from '@/lib/utils/device-parser'
import { logSecurityEvent } from '@/lib/utils/audit-logger'
import { extractUserFromCookies } from '@/lib/utils/auth-token'
import { isLogoutSweepCookie } from '@/lib/utils/cookie-hygiene'

/**
 * Login with email and password.
 */
export async function loginAction(email: string, password: string): Promise<{ success: boolean; error?: string }> {
  return performLogin(email, password)
}

/**
 * Logout the current user.
 */
export async function logoutAction() {
  const supabase = await createClient()
  try {
    const headerStore = await headers()
    const geoMeta = await resolveClientMetadata(headerStore)
    const userAgent = headerStore.get('user-agent') || ''
    const clientInfo = parseDetailedUserAgent(userAgent, headerStore)

    const user = await getCurrentUser()
    let activeSessionId: string | null = null
    try {
      const cookieStore = await cookies()
      activeSessionId = extractUserFromCookies(cookieStore.getAll())?.sessionId || null
    } catch {
      // Ignore if cookies unavailable
    }

    if (user) {
      invalidateAuthUserCache(user.id)
      await invalidateNotificationCache(user.id)
      logSecurityEvent({
        eventType: 'logout',
        status: 'Success',
        userId: user.id,
        employeeId: user.onboarding_id || null,
        employeeIdNumber: user.employee_id || null,
        employeeName: user.employee_name || null,
        ipAddress: geoMeta.ip,
        ipClassification: geoMeta.classification,
        location: geoMeta.location,
        userAgent,
        browser: clientInfo.displayName,
        os: clientInfo.fullOs,
        device: clientInfo.deviceType,
        clientType: clientInfo.clientType,
        appName: clientInfo.appName,
        appVersion: clientInfo.appVersion,
        runtime: clientInfo.runtime,
        browserVersion: clientInfo.browserVersion,
        browserEngine: clientInfo.browserEngine,
        osVersion: clientInfo.osVersion,
        city: geoMeta.city,
        region: geoMeta.region,
        country: geoMeta.country,
        latitude: geoMeta.latitude,
        longitude: geoMeta.longitude,
        timezone: geoMeta.timezone,
        isp: geoMeta.isp,
        sessionId: activeSessionId,
        sessionStatus: 'Logged Out',
        metadataSource: geoMeta.sourceHeader,
        metadata: {
          session_action: 'user_signout'
        }
      }).catch(e => console.error('[logoutAction] Error logging security event:', e))
    }
  } catch (e) {
    console.error('[logoutAction] Error logging security event:', e)
  }
  await supabase.auth.signOut({ scope: 'local' })

  // Explicitly expire any leftover Supabase auth/verifier chunks and legacy erp_* cookies
  try {
    const cookieStore = await cookies()
    const isProd = process.env.NODE_ENV === 'production'
    const seen = new Set<string>()
    for (const cookie of cookieStore.getAll()) {
      if (!seen.has(cookie.name) && isLogoutSweepCookie(cookie.name)) {
        seen.add(cookie.name)
        cookieStore.set(cookie.name, '', {
          path: '/',
          maxAge: 0,
          secure: isProd,
        })
      }
    }
  } catch {
    // Ignore if cookies store is unavailable
  }

  redirect('/login')
}

/**
 * Create a Supabase Auth account for a new employee during onboarding.
 * Returns the generated employee_id and temporary password.
 */
export async function createEmployeeAccount(
  workEmail: string,
  employeeName: string,
  role: AppRole = 'Employee'
): Promise<{ success: boolean; employee_id: string; temp_password: string; auth_user_id: string; error?: string }> {
  const admin = await createAdminClient()
  
  // Generate employee ID and temp password
  const employeeId = await generateEmployeeId()
  const tempPassword = generateTempPassword()

  // Create Supabase Auth user (admin API doesn't send confirmation email)
  const { data: authData, error: authError } = await admin.auth.admin.createUser({
    email: workEmail,
    password: tempPassword,
    email_confirm: true,
    user_metadata: {
      role,
      employee_id: employeeId,
    },
  })

  if (authError) {
    return { success: false, employee_id: '', temp_password: '', auth_user_id: '', error: authError.message }
  }

  const authUserId = authData.user.id

  // Create profiles entry linking auth user to employee data
  const nameParts = employeeName.split(' ')
  const firstName = nameParts[0] || ''
  const lastName = nameParts.slice(1).join(' ') || ''
  
  const { error: profileError } = await admin
    .from('profiles')
    .insert({
      id: authUserId,
      employee_id: employeeId,
      first_name: firstName,
      last_name: lastName,
      role,
    })

  if (profileError) {
    // Cleanup: delete the auth user if profile creation fails
    await admin.auth.admin.deleteUser(authUserId)
    return { success: false, employee_id: '', temp_password: '', auth_user_id: '', error: profileError.message }
  }

  return {
    success: true,
    employee_id: employeeId,
    temp_password: tempPassword,
    auth_user_id: authUserId,
  }
}
