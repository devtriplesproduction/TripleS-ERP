import { createClient, createAdminClient } from '@/lib/supabase/server'
import { headers } from 'next/headers'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  resolveClientMetadata,
  parseDetailedUserAgent,
  type ResolvedClientMetadata,
  type DetailedClientInfo,
} from '@/lib/utils/device-parser'
import { logSecurityEvent } from '@/lib/utils/audit-logger'
import { extractSessionIdFromAccessToken } from '@/lib/utils/auth-token'
import { checkRateLimitDistributed } from '@/lib/utils/rate-limiter'
import { measureAsync } from '@/lib/utils/perf-monitor'
import {
  buildCompactAppMetadata,
  buildCompactUserMetadata,
} from '@/lib/utils/cookie-hygiene'
import { authUserCache } from '@/lib/services/auth-cache.service'
import { type AppRole } from '@/config/rbac'
import { type AuthUser } from '@/lib/auth'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'

export interface LoginResult {
  success: boolean
  error?: string
  sessionTokens?: {
    access_token: string
    refresh_token: string
  }
}

function sanitizeEnv(value: string | undefined): string {
  if (!value) return ''
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

export function validateSupabaseEnv():
  | { ok: true; url: string; anonKey: string; serviceKey: string }
  | { ok: false; error: string } {
  const url = sanitizeEnv(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)
  if (!url || url.includes('placeholder')) {
    return {
      ok: false,
      error: 'Server configuration error: NEXT_PUBLIC_SUPABASE_URL is missing or invalid.',
    }
  }

  const anonKey = sanitizeEnv(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.SUPABASE_KEY
  )
  if (!anonKey || anonKey.includes('placeholder')) {
    return {
      ok: false,
      error: 'Server configuration error: NEXT_PUBLIC_SUPABASE_ANON_KEY is missing or invalid.',
    }
  }

  const serviceKey = sanitizeEnv(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SERVICE_KEY ||
      process.env.SUPABASE_SECRET_KEY
  )
  if (!serviceKey || serviceKey.includes('placeholder')) {
    return {
      ok: false,
      error: 'Server configuration error: SUPABASE_SERVICE_ROLE_KEY is missing or invalid.',
    }
  }

  return { ok: true, url, anonKey, serviceKey }
}

function buildFallbackGeoMeta(): ResolvedClientMetadata {
  return {
    ip: null,
    sourceHeader: 'unavailable',
    classification: 'Unavailable',
    location: 'Unavailable',
    city: null,
    region: null,
    country: null,
    latitude: null,
    longitude: null,
    timezone: null,
    isp: null,
    geoStatus: 'unavailable',
    isProxy: false,
    isHosting: false,
  }
}

function buildFallbackClientInfo(userAgent: string): DetailedClientInfo {
  return {
    clientType: 'unknown',
    appName: null,
    appVersion: null,
    runtime: null,
    displayName: 'Unknown Browser',
    browserName: null,
    browserVersion: null,
    browserMajorVersion: null,
    browserEngine: null,
    osName: 'Unknown OS',
    osVersion: null,
    fullOs: 'Unknown OS',
    deviceType: 'Unknown',
    userAgent,
  }
}

/**
 * Shared server-side login implementation used by both `loginAction` and `POST /api/auth/login`.
 * Guaranteed never to throw an unhandled exception; always returns `{ success, error? }`.
 */
export async function performLogin(
  email: string,
  password: string,
  options?: {
    supabase?: SupabaseClient
    headerStore?: Headers
    includeSessionTokens?: boolean
  }
): Promise<LoginResult> {
  try {
    return await measureAsync('loginAction', async () => {
      const normalizedEmail = typeof email === 'string' ? email.trim() : ''
      if (!normalizedEmail || typeof password !== 'string' || !password) {
        return { success: false, error: 'Email and password are required.' }
      }

      const envCheck = validateSupabaseEnv()
      if (!envCheck.ok) {
        console.error('[loginAction] Environment validation failed:', envCheck.error)
        return { success: false, error: envCheck.error }
      }

      const supabase = options?.supabase ?? (await createClient())
      const headerStore = options?.headerStore ?? (await headers())
      const userAgent = headerStore.get('user-agent') || ''

      let geoMeta: ResolvedClientMetadata
      try {
        geoMeta = await resolveClientMetadata(headerStore)
      } catch (geoErr) {
        console.warn('[loginAction] resolveClientMetadata failed:', geoErr)
        geoMeta = buildFallbackGeoMeta()
      }

      let clientInfo: DetailedClientInfo
      try {
        clientInfo = parseDetailedUserAgent(userAgent, headerStore)
      } catch (uaErr) {
        console.warn('[loginAction] parseDetailedUserAgent failed:', uaErr)
        clientInfo = buildFallbackClientInfo(userAgent)
      }

      // Safe development diagnostics (strictly non-sensitive)
      if (process.env.NODE_ENV !== 'production') {
        console.log('[Auth Login Diagnostic]', {
          email: normalizedEmail,
          sourceHeader: geoMeta.sourceHeader,
          ipFound: Boolean(geoMeta.ip),
          ipAddress: geoMeta.ip,
          classification: geoMeta.classification,
        })
      }

      // Rate limit: max 5 attempts per min per email, 10 per min per IP (non-blocking on limiter failure)
      try {
        const emailKey = `login:email:${normalizedEmail.toLowerCase()}`
        const ipKey = `login:ip:${geoMeta.ip || 'unknown'}`
        const [emailLimit, ipLimit] = await Promise.all([
          checkRateLimitDistributed(emailKey, 5, 60 * 1000),
          checkRateLimitDistributed(ipKey, 10, 60 * 1000),
        ])

        if (!emailLimit.success || !ipLimit.success) {
          const retryAfter = Math.max(
            emailLimit.retryAfterSeconds || 30,
            ipLimit.retryAfterSeconds || 30
          )
          return {
            success: false,
            error: `Too many login attempts. Please wait ${retryAfter} seconds before trying again.`,
          }
        }
      } catch (rateErr) {
        console.warn('[loginAction] checkRateLimitDistributed failed, allowing login:', rateErr)
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      })

      if (error) {
        let empId: string | null = null
        let empNum: string | null = null
        let empName: string | null = null
        let targetUserId: string | null = null

        try {
          const admin = await createAdminClient()
          const { data: ob } = await admin
            .from('employee_onboarding')
            .select('id, employee_id_number, first_name, last_name')
            .or(`email.ilike.${normalizedEmail},personal_email.ilike.${normalizedEmail}`)
            .limit(1)

          if (ob && ob.length > 0) {
            empId = ob[0].id
            empNum = ob[0].employee_id_number
            empName = `${ob[0].first_name || ''} ${ob[0].last_name || ''}`.trim()
          }

          if (empNum) {
            const { data: profs } = await admin
              .from('profiles')
              .select('id')
              .eq('employee_id', empNum)
              .limit(1)
            if (profs && profs.length > 0) {
              targetUserId = profs[0].id
            }
          }
        } catch {
          // Non-blocking lookup
        }

        try {
          await logSecurityEvent({
            eventType: 'login_failed',
            status: 'Failed',
            userId: targetUserId,
            employeeId: empId,
            employeeIdNumber: empNum,
            employeeName: empName,
            authMethod: 'Password',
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
            metadataSource: geoMeta.sourceHeader,
            metadata: {
              attempted_email: normalizedEmail.toLowerCase(),
              failure_reason: error.message || 'Invalid credentials',
            },
          })
        } catch (auditErr) {
          console.warn('[loginAction] Failed to log login_failed event:', auditErr)
        }

        const friendlyError =
          error.message === 'fetch failed'
            ? 'Cannot connect to Supabase. Please ensure your Supabase project is active and environment variables are configured.'
            : error.message
        return { success: false, error: friendlyError }
      }

      let activeSession = data?.session ?? null

      if (data?.user) {
        const admin = await createAdminClient()
        const [profileRes, onboardingRes] = await Promise.all([
          admin
            .from('profiles')
            .select('role, employee_id, first_name, last_name, is_hod')
            .eq('id', data.user.id)
            .maybeSingle(),
          admin
            .from('employee_onboarding')
            .select(
              'id, employee_id_number, is_hod, department, designation, division, role, employment_status, profile_photo'
            )
            .or(`id.eq.${data.user.id},email.ilike.${normalizedEmail}`)
            .maybeSingle(),
        ])

        const profile = profileRes.data
        let emp = onboardingRes.data

        if (!emp && profile?.employee_id) {
          const { data: empByCode } = await admin
            .from('employee_onboarding')
            .select(
              'id, employee_id_number, is_hod, department, designation, division, role, employment_status, profile_photo'
            )
            .eq('employee_id_number', profile.employee_id)
            .maybeSingle()
          emp = empByCode
        }

        const isInactive = Boolean(
          data.user.app_metadata?.deactivated ||
            (data.user as { banned_until?: string | null }).banned_until ||
            emp?.employment_status === 'Inactive' ||
            emp?.employment_status === 'Terminated'
        )

        const empName = profile
          ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim()
          : null

        if (isInactive) {
          try {
            await supabase.auth.signOut({ scope: 'local' })
          } catch (signOutErr) {
            console.warn('[loginAction] signOut for inactive user failed:', signOutErr)
          }

          try {
            logSecurityEvent({
              eventType: 'login_failed',
              status: 'Failed',
              userId: data.user.id,
              employeeId: emp?.id || null,
              employeeIdNumber: profile?.employee_id || emp?.employee_id_number || null,
              employeeName: empName || null,
              authMethod: 'Password',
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
              sessionStatus: 'Revoked',
              isSuspicious: true,
              flagReason: 'Attempted login to deactivated account',
              metadataSource: geoMeta.sourceHeader,
              metadata: {
                failure_reason: 'Account deactivated',
              },
            }).catch(() => {})
          } catch {
            // Non-blocking audit log
          }

          return {
            success: false,
            error: 'Your account has been deactivated. Please contact your administrator.',
          }
        }

        // Strip oversized non-essential fields from user_metadata/app_metadata so Supabase SSR auth cookies stay < 3 KB
        try {
          const compactedMeta = buildCompactUserMetadata(data.user.user_metadata)
          const compactedAppMeta = buildCompactAppMetadata(data.user.app_metadata)
          if (
            (compactedMeta || compactedAppMeta) &&
            typeof admin.auth?.admin?.updateUserById === 'function'
          ) {
            await admin.auth.admin.updateUserById(data.user.id, {
              ...(compactedMeta ? { user_metadata: compactedMeta } : {}),
              ...(compactedAppMeta ? { app_metadata: compactedAppMeta } : {}),
            })
            if (typeof supabase.auth?.refreshSession === 'function') {
              const refreshed = await supabase.auth.refreshSession()
              if (refreshed?.data?.session) {
                activeSession = refreshed.data.session
              }
            }
          }
        } catch (trimErr) {
          console.warn('[loginAction] Failed to trim oversized metadata:', trimErr)
        }

        // Pre-warm server-side AuthUser cache so downstream page requests resolve in <1ms without DB hits
        if (profile) {
          try {
            const is_hod = !!profile.is_hod || !!emp?.is_hod
            let resolvedRole = (profile.role || 'Employee') as AppRole
            if (resolvedRole === 'Employee' && emp?.role === 'Manager') {
              resolvedRole = 'Manager'
            }
            const resolvedPhotoUrl = getProfilePhotoUrl(emp?.profile_photo || null)
            const authUser: AuthUser = {
              id: data.user.id,
              email: data.user.email || normalizedEmail,
              role: resolvedRole,
              employee_id: profile.employee_id,
              employee_name: empName,
              is_hod,
              department: emp?.department || null,
              designation: emp?.designation || null,
              division: emp?.division || null,
              onboarding_id: emp?.id || null,
              avatar_url: resolvedPhotoUrl,
              profile_photo: resolvedPhotoUrl,
            }
            authUserCache.set(data.user.id, authUser, 90)
          } catch (cacheErr) {
            console.warn('[loginAction] Failed to pre-warm authUserCache:', cacheErr)
          }
        }

        // Non-blocking security audit logging (runs asynchronously without delaying response)
        try {
          logSecurityEvent({
            eventType: 'login_success',
            status: 'Success',
            userId: data.user.id,
            employeeId: emp?.id || null,
            employeeIdNumber: profile?.employee_id || emp?.employee_id_number || null,
            employeeName: empName || null,
            authMethod: 'Password',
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
            sessionId:
              extractSessionIdFromAccessToken(data.session?.access_token) ||
              (data.session ? `sess_${crypto.randomUUID().slice(0, 8)}` : null),
            sessionStatus: 'Active',
            metadataSource: geoMeta.sourceHeader,
            metadata: {
              session_type: 'web_session',
              auth_provider: 'password',
            },
          }).catch((err) => {
            console.error('[loginAction] logSecurityEvent error:', err)
          })
        } catch (auditErr) {
          console.warn('[loginAction] Failed to dispatch login_success event:', auditErr)
        }
      }

      if (
        options?.includeSessionTokens &&
        activeSession?.access_token &&
        activeSession?.refresh_token
      ) {
        return {
          success: true,
          sessionTokens: {
            access_token: activeSession.access_token,
            refresh_token: activeSession.refresh_token,
          },
        }
      }

      return { success: true }
    })
  } catch (err) {
    const errorObj = err as { message?: string; code?: string | number; stack?: string } | null
    const message = errorObj?.message || (typeof err === 'string' ? err : 'Unknown error')
    const code = errorObj?.code
    const stack = errorObj?.stack

    console.error('[loginAction] Unhandled login error:', {
      message,
      code,
      stack,
    })

    if (message === 'fetch failed' || /ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(message)) {
      return {
        success: false,
        error: 'Unable to reach the authentication service. Please try again in a moment.',
      }
    }

    if (message.includes('Server configuration error')) {
      return {
        success: false,
        error: message,
      }
    }

    return {
      success: false,
      error: 'Unable to complete sign-in right now. Please try again or contact support.',
    }
  }
}
