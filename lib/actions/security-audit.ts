'use server'

import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser, invalidateAuthUserCache } from '@/lib/auth'
import { headers } from 'next/headers'
import {
  SecurityAuditRecord,
  getPersistentAuditLogs,
  readCloudAuditLogs,
  logSecurityEvent,
  markSessionRevoked,
  isSecurityAuditLogsTableAvailable
} from '@/lib/utils/audit-logger'
import {
  resolveClientMetadata,
  classifyIp,
  type IpClassification
} from '@/lib/utils/device-parser'
import { revalidatePath } from 'next/cache'

const ERP_EVENT_TYPES = new Set([
  'login_success',
  'login_failed',
  'logout',
  'password_change',
  'password_reset',
  'session_revoked',
  'suspicious_attempt',
])

const WEB_SESSION_TTL_MS = 24 * 60 * 60 * 1000

function isErpAuditRecord(r: SecurityAuditRecord): boolean {
  if (!ERP_EVENT_TYPES.has(r.event_type)) return false
  if (r.client_type === 'desktop_app') return false
  if (r.app_name === 'TripleS Time Tracker') return false
  if (r.id?.startsWith('sess_login_') || r.id?.startsWith('sess_logout_')) return false
  if (r.auth_method === 'Session Termination' || r.auth_method?.includes('Time Tracker')) return false
  return true
}

export interface AuditLogFilter {
  search?: string
  status?: 'all' | 'success' | 'failed' | 'suspicious'
  dateRange?: 'all' | 'today' | '7days' | '30days'
  page?: number
  pageSize?: number
}

export interface SecurityAuditSummary {
  totalAttempts: number
  successfulLogins: number
  failedLogins: number
  activeSessions: number
}

export interface SecurityAuditResponse {
  records: SecurityAuditRecord[]
  totalCount: number
  summary: SecurityAuditSummary
  page: number
  pageSize: number
  totalPages: number
}

/**
 * Fetch security audit logs for a specific employee.
 * Enforces role-based access:
 * - Ordinary employees can only view their own logs.
 * - HR, Admin, Super Admin can view any employee's logs.
 */
// In-memory cache for auth users lookup to accelerate audit history queries
let cachedAuthUsersData: { users: any[]; timestamp: number } | null = null
const AUTH_CACHE_TTL_MS = 60000

interface CachedEmployeeMetadata {
  empOnboarding: any
  empIdNumber: string | null
  targetAuthUserIdList: string[]
  empName: string | null
  timestamp: number
}
const employeeMetadataCache = new Map<string, CachedEmployeeMetadata>()
const EMP_CACHE_TTL_MS = 60000

async function getCachedAuthUsers(admin: any): Promise<any[]> {
  const now = Date.now()
  if (cachedAuthUsersData && now - cachedAuthUsersData.timestamp < AUTH_CACHE_TTL_MS) {
    return cachedAuthUsersData.users
  }
  try {
    const { data } = await admin.auth.admin.listUsers({ perPage: 100 })
    if (data?.users) {
      cachedAuthUsersData = { users: data.users, timestamp: now }
      return data.users
    }
  } catch {
    // Non-blocking
  }
  return cachedAuthUsersData?.users || []
}

export async function getEmployeeAuditLogs(
  employeeId: string,
  filter: AuditLogFilter = {}
): Promise<SecurityAuditResponse> {
  const currentUser = await getCurrentUser()
  if (!currentUser) {
    throw new Error('Authentication required')
  }

  const admin = await createAdminClient()

  // 1. Resolve employee metadata (onboarding record, employee_id_number, and all auth user IDs)
  const now = Date.now()
  const cachedEmp = employeeMetadataCache.get(employeeId)
  let empOnboarding: any = null
  let empIdNumber: string | null = null
  let targetAuthUserIdList: string[] = []
  let empName: string | null = null

  if (cachedEmp && now - cachedEmp.timestamp < EMP_CACHE_TTL_MS) {
    empOnboarding = cachedEmp.empOnboarding
    empIdNumber = cachedEmp.empIdNumber
    targetAuthUserIdList = cachedEmp.targetAuthUserIdList
    empName = cachedEmp.empName
  } else {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(employeeId)

    if (isUuid) {
      const { data } = await admin
        .from('employee_onboarding')
        .select('id, employee_id_number, first_name, last_name, personal_email, email')
        .eq('id', employeeId)
        .maybeSingle()
      empOnboarding = data
    }

    if (!empOnboarding) {
      const { data } = await admin
        .from('employee_onboarding')
        .select('id, employee_id_number, first_name, last_name, personal_email, email')
        .eq('employee_id_number', employeeId)
        .maybeSingle()
      empOnboarding = data
    }

    empIdNumber = empOnboarding?.employee_id_number || (isUuid ? null : employeeId)
    const targetAuthUserIds = new Set<string>()

    // Resolve matching profiles (using .limit() rather than .maybeSingle() to handle duplicate profiles gracefully)
    if (empIdNumber) {
      const { data: profs } = await admin
        .from('profiles')
        .select('id, employee_id, first_name, last_name')
        .eq('employee_id', empIdNumber)

      if (profs && profs.length > 0) {
        const nameMatch = profs.find(p =>
          p.first_name?.toLowerCase() === empOnboarding?.first_name?.toLowerCase() &&
          p.last_name?.toLowerCase() === empOnboarding?.last_name?.toLowerCase()
        )
        if (nameMatch) {
          targetAuthUserIds.add(nameMatch.id)
        } else {
          profs.forEach(p => targetAuthUserIds.add(p.id))
        }
      }
    }

    // Also match auth.users by email or employee_id metadata
    const emails = [empOnboarding?.email, empOnboarding?.personal_email].filter(Boolean)
    const authUsersList = await getCachedAuthUsers(admin)
    authUsersList.forEach(u => {
      const matchesEmail = emails.some(e => e.toLowerCase() === u.email?.toLowerCase())
      const matchesEmpNum = empIdNumber && u.user_metadata?.employee_id === empIdNumber
      if (matchesEmail || matchesEmpNum) {
        targetAuthUserIds.add(u.id)
      }
    })

    targetAuthUserIdList = Array.from(targetAuthUserIds)
    empName = empOnboarding
      ? `${empOnboarding.first_name || ''} ${empOnboarding.last_name || ''}`.trim()
      : null

    employeeMetadataCache.set(employeeId, {
      empOnboarding,
      empIdNumber,
      targetAuthUserIdList,
      empName,
      timestamp: now,
    })
  }

  // 2. Authorization check
  const isAdminOrHr = ['HR', 'Admin', 'Super Admin'].includes(currentUser.role)
  const isSelf = targetAuthUserIdList.length > 0
    ? targetAuthUserIdList.includes(currentUser.id)
    : false

  if (!isAdminOrHr && !isSelf) {
    throw new Error('Access denied: You do not have permission to view this employee’s security logs.')
  }

  // 3. Query security_audit_logs (ERP web events only; time_sessions is excluded)
  let dbAuditRecords: SecurityAuditRecord[] = []

  const orClauses: string[] = []
  if (empOnboarding?.id) orClauses.push(`employee_id.eq.${empOnboarding.id}`)
  if (empIdNumber) orClauses.push(`employee_id_number.eq.${empIdNumber}`)
  targetAuthUserIdList.forEach(uid => orClauses.push(`user_id.eq.${uid}`))

  try {
    if (orClauses.length > 0 && isSecurityAuditLogsTableAvailable) {
      const auditLogsRes = await admin
        .from('security_audit_logs')
        .select(
          'id, user_id, employee_id, employee_id_number, event_type, session_id, session_status, ip_address, user_agent, device_type, browser, os, client_type, app_name, app_version, runtime, browser_version, browser_engine, os_version, country, region, city, isp, timezone, latitude, longitude, clock_in, clock_out, worked_minutes, active_minutes, last_activity_at, metadata, created_at'
        )
        .or(orClauses.join(','))
        .order('created_at', { ascending: false })
        .limit(500)

        if (!auditLogsRes.error && auditLogsRes.data) {
          dbAuditRecords = (auditLogsRes.data as any[]).map(row => {
            const meta = (row.metadata && typeof row.metadata === 'object') ? row.metadata : {}
            return {
              ...row,
              client_type: row.client_type ?? meta.client_type ?? null,
              app_name: row.app_name ?? meta.app_name ?? null,
              app_version: row.app_version ?? meta.app_version ?? null,
              runtime: row.runtime ?? meta.runtime ?? null,
              browser_version: row.browser_version ?? meta.browser_version ?? null,
              browser_engine: row.browser_engine ?? meta.browser_engine ?? null,
              os_version: row.os_version ?? meta.os_version ?? null,
              country: row.country ?? meta.country ?? null,
              region: row.region ?? meta.region ?? null,
              city: row.city ?? meta.city ?? null,
              isp: row.isp ?? meta.isp ?? null,
              timezone: row.timezone ?? meta.timezone ?? null,
              latitude: row.latitude ?? meta.latitude ?? null,
              longitude: row.longitude ?? meta.longitude ?? null,
              clock_in: row.clock_in ?? meta.clock_in ?? null,
              clock_out: row.clock_out ?? meta.clock_out ?? null,
              worked_minutes: row.worked_minutes ?? meta.worked_minutes ?? null,
              active_minutes: row.active_minutes ?? meta.active_minutes ?? null,
              last_activity_at: row.last_activity_at ?? meta.last_activity_at ?? null,
            } as SecurityAuditRecord
          })
        }
      }
    } catch (err) {
      console.warn('[getEmployeeAuditLogs] Exception querying audit logs:', err)
    }

    // 5. Query persistent store, in-memory fallback, and cloud storage fallback logs for this employee
    const cloudLogs = dbAuditRecords.length === 0 ? await readCloudAuditLogs().catch(() => []) : []
    const combinedFallback = [...getPersistentAuditLogs(), ...cloudLogs]
    const persistentLogs = combinedFallback.filter(m => {
      if (m.employee_id && (m.employee_id === empOnboarding?.id || m.employee_id === employeeId)) return true
      if (m.user_id && (targetAuthUserIdList.includes(m.user_id) || m.user_id === employeeId)) return true
      if (empIdNumber && m.employee_id_number === empIdNumber) return true
      // Match by email if recorded in metadata
      const attemptedEmail = m.metadata?.attempted_email?.toLowerCase() || m.metadata?.email?.toLowerCase()
      if (attemptedEmail) {
        if (empOnboarding?.email && attemptedEmail === empOnboarding.email.toLowerCase()) return true
        if (empOnboarding?.personal_email && attemptedEmail === empOnboarding.personal_email.toLowerCase()) return true
      }
      return false
    })

    // 6. Combine, deduplicate, and filter strictly to ERP events
    const recordMap = new Map<string, SecurityAuditRecord>()
    dbAuditRecords.forEach(r => {
      if (isErpAuditRecord(r)) recordMap.set(r.id, r)
    })
    persistentLogs.forEach(r => {
      if (isErpAuditRecord(r)) recordMap.set(r.id, r)
    })

    const rawRecords = Array.from(recordMap.values())

    // Fold append-only logout, revocation, and stale web session expiry at read time
    const revokedSessionIds = new Set<string>()
        const loggedOutSessionIds = new Set<string>()
        const latestLegacyLogoutByUser = new Map<string, number>()

        rawRecords.forEach(r => {
          if (r.event_type === 'session_revoked' || r.session_status === 'Revoked') {
            if (r.session_id) revokedSessionIds.add(r.session_id)
            if (r.metadata?.target_session_id) revokedSessionIds.add(r.metadata.target_session_id)
          }
          if (r.event_type === 'logout') {
            if (r.session_id) {
              loggedOutSessionIds.add(r.session_id)
            } else if (r.user_id) {
              const ts = new Date(r.created_at).getTime()
              const prev = latestLegacyLogoutByUser.get(r.user_id) || 0
              if (ts > prev) latestLegacyLogoutByUser.set(r.user_id, ts)
            }
          }
        })

        let allRecords = rawRecords

        // Ensure session status reflects revocation, logout, and stale TTL expiry; classify IP and hydrate metadata
        const nowMs = Date.now()
        allRecords = allRecords.map(r => {
          let sessionStatus = r.session_status
          if (r.session_id && revokedSessionIds.has(r.session_id)) {
            sessionStatus = 'Revoked'
          } else if (r.session_id && loggedOutSessionIds.has(r.session_id)) {
            sessionStatus = 'Logged Out'
          } else if (r.event_type === 'login_success' && sessionStatus === 'Active') {
            const createdMs = new Date(r.created_at).getTime()
            const legacyLogoutMs = r.user_id ? (latestLegacyLogoutByUser.get(r.user_id) || 0) : 0
            if (legacyLogoutMs > createdMs) {
              sessionStatus = 'Logged Out'
            } else if (!isNaN(createdMs) && nowMs - createdMs > WEB_SESSION_TTL_MS) {
              sessionStatus = 'Expired'
            }
          }

          const meta = r.metadata || {}
          const isNoIp = !r.ip_address || r.ip_address === '-' || r.ip_address === 'Unknown'
          const cleanIp = isNoIp ? null : r.ip_address
          const cleanClassification: IpClassification = cleanIp
            ? (r.ip_classification || classifyIp(cleanIp))
            : 'Unavailable'

          let cleanLocation: string
          let resolvedIsp: string | null = null
          let resolvedCity: string | null = null
          let resolvedRegion: string | null = null
          let resolvedCountry: string | null = null
          let resolvedLat: number | null = null
          let resolvedLon: number | null = null
          let resolvedTz: string | null = r.timezone || meta.timezone || 'Asia/Kolkata'

          if (cleanClassification === 'Localhost') {
            cleanLocation = 'Localhost (Development Environment)'
            resolvedIsp = null
            resolvedCity = null
            resolvedRegion = null
            resolvedCountry = null
            resolvedLat = null
            resolvedLon = null
          } else if (cleanClassification === 'Private Network') {
            cleanLocation = 'Private / Corporate Network'
            resolvedIsp = null
            resolvedCity = null
            resolvedRegion = null
            resolvedCountry = null
            resolvedLat = null
            resolvedLon = null
          } else if (cleanIp) {
            cleanLocation = r.location && r.location !== 'Unknown' && r.location !== 'Localhost (Development Environment)'
              ? r.location
              : 'Approximate Location Unavailable'
            resolvedIsp = r.isp || meta.isp || null
            resolvedCity = r.city || meta.city || null
            resolvedRegion = r.region || meta.region || null
            resolvedCountry = r.country || meta.country || null
            resolvedLat = r.latitude ?? meta.latitude ?? null
            resolvedLon = r.longitude ?? meta.longitude ?? null
          } else {
            cleanLocation = 'Not captured'
            resolvedIsp = null
            resolvedCity = null
            resolvedRegion = null
            resolvedCountry = null
            resolvedLat = null
            resolvedLon = null
          }

          const clientType = r.client_type || meta.client_type || 'browser'
          const appName = r.app_name || meta.app_name || null
          const appVersion = r.app_version || meta.app_version || null
          const runtime = r.runtime || meta.runtime || null

          return {
            ...r,
            ip_address: cleanIp,
            ip_classification: cleanClassification,
            location: cleanLocation,
            session_status: sessionStatus,
            client_type: clientType,
            app_name: appName,
            app_version: appVersion,
            runtime: runtime,
            browser_version: r.browser_version || meta.browser_version || null,
            browser_engine: r.browser_engine || meta.browser_engine || null,
            os_version: r.os_version || meta.os_version || null,
            city: resolvedCity,
            region: resolvedRegion,
            country: resolvedCountry,
            isp: resolvedIsp,
            timezone: resolvedTz,
            latitude: resolvedLat,
            longitude: resolvedLon,
            last_activity_at: r.last_activity_at || meta.last_activity_at || r.created_at,
          }
        })

        // Sort descending by created_at (newest first)
        allRecords.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

        // 7. Calculate KPI Summary metrics across the employee's records
        const activeSessionIds = new Set<string>()
        allRecords.forEach(r => {
          if (r.session_status === 'Active' && r.session_id) {
            activeSessionIds.add(r.session_id)
          }
        })

        const summary: SecurityAuditSummary = {
          totalAttempts: allRecords.filter(r => r.event_type === 'login_success' || r.event_type === 'login_failed').length,
          successfulLogins: allRecords.filter(r => r.event_type === 'login_success' && r.status === 'Success').length,
          failedLogins: allRecords.filter(r => r.event_type === 'login_failed' || (r.status === 'Failed' && r.event_type.includes('login'))).length,
          activeSessions: activeSessionIds.size,
        }

        // 8. Apply Filters across complete historical records
        let filtered = [...allRecords]

        // Status Filter
        if (filter.status && filter.status !== 'all') {
          if (filter.status === 'success') {
            filtered = filtered.filter(r => r.status === 'Success')
          } else if (filter.status === 'failed') {
            filtered = filtered.filter(r => r.status === 'Failed')
          } else if (filter.status === 'suspicious') {
            filtered = filtered.filter(r => r.is_suspicious || r.event_type === 'suspicious_attempt')
          }
        }

        // Date Range Filter (Asia/Kolkata timezone standard)
        if (filter.dateRange && filter.dateRange !== 'all') {
          const now = new Date()
          // Kolkata date string format: YYYY-MM-DD
          const kolkataFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })
          const todayKolkata = kolkataFormatter.format(now)

          filtered = filtered.filter(r => {
            const recDate = new Date(r.created_at)
            if (isNaN(recDate.getTime())) return false

            if (filter.dateRange === 'today') {
              return kolkataFormatter.format(recDate) === todayKolkata
            }
            if (filter.dateRange === '7days') {
              const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
              return recDate >= sevenDaysAgo
            }
            if (filter.dateRange === '30days') {
              const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
              return recDate >= thirtyDaysAgo
            }
            return true
          })
        }

        // Search Filter across all fields
        if (filter.search && filter.search.trim()) {
          const q = filter.search.toLowerCase().trim()
          filtered = filtered.filter(r => {
            return (
              r.ip_address?.toLowerCase().includes(q) ||
              r.location?.toLowerCase().includes(q) ||
              r.browser?.toLowerCase().includes(q) ||
              r.os?.toLowerCase().includes(q) ||
              r.device?.toLowerCase().includes(q) ||
              r.event_type?.toLowerCase().includes(q) ||
              r.status?.toLowerCase().includes(q) ||
              r.flag_reason?.toLowerCase().includes(q) ||
              r.auth_method?.toLowerCase().includes(q) ||
              r.session_id?.toLowerCase().includes(q)
            )
          })
        }

        // 9. Pagination
        const page = Math.max(1, filter.page || 1)
        const pageSize = Math.max(1, filter.pageSize || 10)
        const totalCount = filtered.length
        const totalPages = Math.ceil(totalCount / pageSize) || 1

        const startIndex = (page - 1) * pageSize
        const paginatedRecords = filtered.slice(startIndex, startIndex + pageSize)

        return {
          records: paginatedRecords,
          totalCount,
          summary,
          page,
          pageSize,
          totalPages,
        }
      }

      /**
       * Revoke an active session. Restricted to HR and Administrators.
       */
      export async function revokeSessionAction(
        sessionId: string,
        employeeId: string
      ): Promise<{ success: boolean; message?: string }> {
        const currentUser = await getCurrentUser()
        if (!currentUser || !['HR', 'Admin', 'Super Admin'].includes(currentUser.role)) {
          return { success: false, message: 'Unauthorized. Admin permissions required.' }
        }

        try {
          const headerStore = await headers()
          const { ip, sourceHeader, classification, location } = await resolveClientMetadata(headerStore)
          const userAgent = headerStore.get('user-agent') || ''

          // 1. Mark session revoked in-memory for immediate request rejection (append-only, no historical mutation)
          markSessionRevoked(sessionId)

          // 2. Resolve target employee auth user(s) and invalidate their real Supabase Auth session
          const admin = await createAdminClient()
          let targetUserId: string | null = null
          try {
            const cachedEmp = employeeMetadataCache.get(employeeId)
            if (cachedEmp?.targetAuthUserIdList?.length) {
              targetUserId = cachedEmp.targetAuthUserIdList[0]
            } else {
              const { data: ob } = await admin
                .from('employee_onboarding')
                .select('employee_id_number')
                .or(`id.eq.${employeeId},employee_id_number.eq.${employeeId}`)
                .maybeSingle()
              const empNum = ob?.employee_id_number || employeeId
              const { data: prof } = await admin
                .from('profiles')
                .select('id')
                .eq('employee_id', empNum)
                .limit(1)
              if (prof?.[0]?.id) targetUserId = prof[0].id
            }

            if (targetUserId) {
              invalidateAuthUserCache(targetUserId)
              if (typeof (admin.auth.admin as any).signOut === 'function') {
                await (admin.auth.admin as any).signOut(targetUserId, 'global').catch(() => { })
              }
            }
          } catch {
            // Non-blocking fallback: markSessionRevoked + audit event still enforce revocation
          }

          // 3. Append immutable revocation event to the audit log
          await logSecurityEvent({
            eventType: 'session_revoked',
            status: 'Success',
            userId: targetUserId || currentUser.id,
            employeeId,
            authMethod: 'Admin Action',
            ipAddress: ip,
            ipClassification: classification,
            location,
            userAgent,
            sessionId,
            sessionStatus: 'Revoked',
            metadataSource: sourceHeader,
            metadata: {
              revoked_by_email: currentUser.email,
              revoked_by_role: currentUser.role,
              target_session_id: sessionId,
              target_user_id: targetUserId,
            },
          })

          revalidatePath(`/employees/${employeeId}`)
          revalidatePath(`/hr/onboarding/${employeeId}`)
          return { success: true }
        } catch (err: any) {
          console.error('[revokeSessionAction] Failed:', err)
          return { success: false, message: err.message || 'Failed to revoke session' }
        }
      }
