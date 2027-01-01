'use server'

import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser, type AuthUser } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import dayjs from 'dayjs'
import { readTicketNotificationsStore } from '@/lib/utils/tickets-store'

import { formatISTDate, formatISTRange } from '@/lib/utils/meetings'

export type NotificationType = 'rulebook' | 'holiday' | 'announcement' | 'ticket' | 'PAYSLIP_READY' | 'meeting' | 'note_share' | 'eod_swap'

export interface ERPNotificationItem {
  id: string
  rawId: string
  type: NotificationType
  typeLabel: 'Rulebook Policy' | 'Holiday' | 'Announcement' | 'Project Ticket' | 'Payslip Ready' | 'Meeting' | 'Shoot' | 'Shared Note' | 'EOD Swap'
  title: string
  description: string
  creatorName: string
  date: string
  createdAt: string
  link: string
  isRead: boolean
  priority?: 'low' | 'medium' | 'high'
  meta?: any
}

export interface UserNotificationData {
  notifications: ERPNotificationItem[]
  unreadCount: number
  totalCount: number
  page: number
  pageSize: number
  hasMore: boolean
}

export interface UserNotificationStateRow {
  user_id: string
  notification_id: string
  notification_type: NotificationType
  raw_id: string
  read_at: string | null
  deleted_at: string | null
  created_at: string
  updated_at: string
}

interface CandidateItem {
  item: Omit<ERPNotificationItem, 'isRead'>
  initialReadAt: string | null
  updatedAt?: string
}

interface ClearState {
  clearedAt: string | null
  clearedIds: Set<string>
  tableAvailable: boolean
}

interface AdminMetadataNotificationState {
  clearedAt: string | null
  clearedIds: string[]
  readAllAt: string | null
  readIds: string[]
}

const creatorNameCache = new Map<string, string>()

function isMissingTableError(err: any): boolean {
  if (!err) return false
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    Boolean(err.message?.includes('does not exist'))
  )
}

export async function invalidateNotificationCache(_userId?: string) {
  // Server state is queried directly from Supabase without in-memory caching.
}

function isCandidateCleared(
  candidate: CandidateItem,
  clearedAt: string | null,
  clearedIds: Set<string> | string[]
): boolean {
  const idSet = Array.isArray(clearedIds) ? new Set(clearedIds) : clearedIds
  if (idSet.has(candidate.item.id)) {
    return true
  }
  if (!clearedAt) {
    return false
  }
  const clearedMs = new Date(clearedAt).getTime()
  if (Number.isNaN(clearedMs)) return false

  const effectiveTimestamp = candidate.updatedAt || candidate.item.createdAt
  const itemMs = new Date(effectiveTimestamp).getTime()
  if (Number.isNaN(itemMs)) return false

  return itemMs <= clearedMs
}

function isTimestampAtOrBefore(timestamp: string, cutoffIso: string | null): boolean {
  if (!cutoffIso) return false
  const cutoffMs = new Date(cutoffIso).getTime()
  const itemMs = new Date(timestamp).getTime()
  if (Number.isNaN(cutoffMs) || Number.isNaN(itemMs)) return false
  return itemMs <= cutoffMs
}

async function getAdminMetadataState(
  supabase: any,
  userId: string
): Promise<AdminMetadataNotificationState> {
  const empty: AdminMetadataNotificationState = {
    clearedAt: null,
    clearedIds: [],
    readAllAt: null,
    readIds: [],
  }
  try {
    const adminApi = supabase?.auth?.admin
    if (!adminApi?.getUserById) return empty
    const { data, error } = await adminApi.getUserById(userId)
    if (error || !data?.user) return empty
    const raw = data.user.app_metadata?.erp_notification_state
    if (!raw || typeof raw !== 'object') return empty
    return {
      clearedAt: typeof raw.clearedAt === 'string' ? raw.clearedAt : null,
      clearedIds: Array.isArray(raw.clearedIds) ? raw.clearedIds : [],
      readAllAt: typeof raw.readAllAt === 'string' ? raw.readAllAt : null,
      readIds: Array.isArray(raw.readIds) ? raw.readIds : [],
    }
  } catch {
    return empty
  }
}

async function updateAdminMetadataState(
  supabase: any,
  userId: string,
  updater: (prev: AdminMetadataNotificationState) => AdminMetadataNotificationState
): Promise<boolean> {
  try {
    const adminApi = supabase?.auth?.admin
    if (!adminApi?.getUserById || !adminApi?.updateUserById) return false
    const { data, error } = await adminApi.getUserById(userId)
    if (error || !data?.user) return false

    const existingAppMeta = data.user.app_metadata || {}
    const raw = existingAppMeta.erp_notification_state || {}
    const prev: AdminMetadataNotificationState = {
      clearedAt: typeof raw.clearedAt === 'string' ? raw.clearedAt : null,
      clearedIds: Array.isArray(raw.clearedIds) ? raw.clearedIds : [],
      readAllAt: typeof raw.readAllAt === 'string' ? raw.readAllAt : null,
      readIds: Array.isArray(raw.readIds) ? raw.readIds : [],
    }
    const next = updater(prev)
    const bounded: AdminMetadataNotificationState = {
      clearedAt: next.clearedAt,
      clearedIds: Array.from(new Set(next.clearedIds)).slice(-500),
      readAllAt: next.readAllAt,
      readIds: Array.from(new Set(next.readIds)).slice(-500),
    }

    const { error: updateErr } = await adminApi.updateUserById(userId, {
      app_metadata: {
        ...existingAppMeta,
        erp_notification_state: bounded,
      },
    })
    return !updateErr
  } catch {
    return false
  }
}

async function getUserClearState(supabase: any, userId: string): Promise<ClearState> {
  try {
    const { data, error } = await supabase
      .from('user_notification_clears')
      .select('cleared_at, cleared_ids')
      .eq('user_id', userId)
      .maybeSingle()

    if (error) {
      if (isMissingTableError(error)) {
        return { clearedAt: null, clearedIds: new Set<string>(), tableAvailable: false }
      }
      console.warn('[NotificationClears] Fetch warning:', error.message)
      return { clearedAt: null, clearedIds: new Set<string>(), tableAvailable: true }
    }

    if (!data) {
      return { clearedAt: null, clearedIds: new Set<string>(), tableAvailable: true }
    }

    return {
      clearedAt: data.cleared_at || null,
      clearedIds: new Set<string>(Array.isArray(data.cleared_ids) ? data.cleared_ids : []),
      tableAvailable: true,
    }
  } catch (err) {
    console.warn('[NotificationClears] Unexpected error:', err)
    return { clearedAt: null, clearedIds: new Set<string>(), tableAvailable: false }
  }
}

async function appendClearedId(supabase: any, userId: string, notifId: string): Promise<boolean> {
  const nowIso = new Date().toISOString()
  try {
    const { data: existing, error: fetchErr } = await supabase
      .from('user_notification_clears')
      .select('cleared_at, cleared_ids')
      .eq('user_id', userId)
      .maybeSingle()

    if (fetchErr) {
      if (isMissingTableError(fetchErr)) return false
      console.warn('[NotificationClears] Read before append warning:', fetchErr.message)
      return true
    }

    const existingIds = Array.isArray(existing?.cleared_ids) ? existing.cleared_ids : []
    if (existingIds.includes(notifId)) return true

    const nextIds = [...existingIds, notifId]
    // Preserve existing cleared_at if present; use epoch if this is the first single-item delete
    // so we never accidentally hide unrelated older notifications.
    const clearedAt = existing?.cleared_at || new Date(0).toISOString()

    const { error: upsertErr } = await supabase
      .from('user_notification_clears')
      .upsert(
        {
          user_id: userId,
          cleared_at: clearedAt,
          cleared_ids: nextIds,
          updated_at: nowIso,
        },
        { onConflict: 'user_id' }
      )

    if (upsertErr) {
      if (isMissingTableError(upsertErr)) return false
      console.warn('[NotificationClears] Append cleared_id warning:', upsertErr.message)
    }
    return true
  } catch (err) {
    console.warn('[NotificationClears] Append cleared_id error:', err)
    return false
  }
}

async function syncUserNotificationStates(
  supabase: any,
  userId: string,
  candidates: {
    notification_id: string
    notification_type: NotificationType
    raw_id: string
    initialReadAt: string | null
    created_at: string
  }[]
): Promise<{ stateMap: Map<string, UserNotificationStateRow>; tableAvailable: boolean }> {
  const stateMap = new Map<string, UserNotificationStateRow>()
  if (candidates.length === 0) return { stateMap, tableAvailable: true }

  const nowIso = new Date().toISOString()

  try {
    const insertRows = candidates.map((c) => ({
      user_id: userId,
      notification_id: c.notification_id,
      notification_type: c.notification_type,
      raw_id: c.raw_id,
      read_at: c.initialReadAt,
      deleted_at: null,
      created_at: c.created_at,
      updated_at: nowIso,
    }))

    const { error: upsertErr } = await supabase
      .from('user_notification_state')
      .upsert(insertRows, {
        onConflict: 'user_id,notification_id',
        ignoreDuplicates: true,
      })

    if (upsertErr) {
      if (isMissingTableError(upsertErr)) {
        return { stateMap, tableAvailable: false }
      }
      console.warn('[NotificationState] Sync upsert warning:', upsertErr.message)
    }

    const { data: rows, error: fetchErr } = await supabase
      .from('user_notification_state')
      .select('user_id, notification_id, notification_type, raw_id, read_at, deleted_at, created_at, updated_at')
      .eq('user_id', userId)
      .in(
        'notification_id',
        candidates.map((c) => c.notification_id)
      )

    if (fetchErr) {
      if (isMissingTableError(fetchErr)) {
        return { stateMap, tableAvailable: false }
      }
      console.warn('[NotificationState] Fetch warning:', fetchErr.message)
      return { stateMap, tableAvailable: true }
    }

    if (rows) {
      for (const row of rows as UserNotificationStateRow[]) {
        stateMap.set(row.notification_id, row)
      }
    }
    return { stateMap, tableAvailable: true }
  } catch (err) {
    console.warn('[NotificationState] Unexpected sync error:', err)
    return { stateMap, tableAvailable: false }
  }
}

async function fetchNotificationCandidates(
  supabase: any,
  user: AuthUser,
  maxPerSource = 50
): Promise<CandidateItem[]> {
  const empIdentifiers = [user.id, user.employee_id].filter(Boolean) as string[]

  const [rulesRes, acksRes, holidaysRes, announcementsRes] = await Promise.all([
    supabase
      .from('company_rules')
      .select('id, title, category, description, version, status, created_by, published_at, created_at')
      .eq('status', 'Published')
      .order('created_at', { ascending: false })
      .limit(maxPerSource),

    empIdentifiers.length > 0
      ? supabase
          .from('employee_rule_acknowledgements')
          .select('rule_id, version')
          .in('employee_id', empIdentifiers)
      : Promise.resolve({ data: [] }),

    supabase
      .from('holidays')
      .select('id, name, date, is_optional, holiday_type, created_by, created_at')
      .order('created_at', { ascending: false })
      .limit(maxPerSource),

    supabase
      .from('announcements')
      .select(`
        id, title, message, target_audience, target_department, priority, status, created_by, created_at, published_at,
        created_by_profile:profiles!announcements_created_by_fkey(first_name, last_name),
        announcement_reads(user_id, read_at)
      `)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(maxPerSource),
  ])

  const rules = rulesRes.data || []
  const acks = acksRes.data || []
  const holidays = holidaysRes.data || []
  const announcements = announcementsRes.data || []

  const ackKeys = new Set<string>()
  acks.forEach((a: any) => {
    const v = String(a.version).trim()
    ackKeys.add(`${a.rule_id}_${v}`)
    if (!v.includes('.')) ackKeys.add(`${a.rule_id}_${v}.0`)
  })

  const userDept = user.department || null
  const eligibleAnnouncements = announcements.filter((a: any) => {
    if (a.target_audience === 'all') return true
    if (a.target_audience === 'department' && userDept && a.target_department === userDept) return true
    return false
  })

  const creatorIds = [
    ...new Set([
      ...rules.map((r: any) => r.created_by).filter(Boolean),
      ...holidays.map((h: any) => h.created_by).filter(Boolean),
    ]),
  ]

  const uncachedCreatorIds = creatorIds.filter((id) => !creatorNameCache.has(id))
  if (uncachedCreatorIds.length > 0) {
    const { data: profilesById } = await supabase
      .from('profiles')
      .select('id, employee_id, first_name, last_name')
      .in('id', uncachedCreatorIds)

    if (profilesById) {
      profilesById.forEach((p: any) => {
        const fullName = `${p.first_name || ''} ${p.last_name || ''}`.trim()
        if (fullName) {
          creatorNameCache.set(p.id, fullName)
          if (p.employee_id) creatorNameCache.set(p.employee_id, fullName)
        }
      })
    }
  }

  const candidates: CandidateItem[] = []
  const nowIso = new Date().toISOString()

  rules.forEach((r: any) => {
    const vStr = String(r.version || '1.0').trim()
    const normalizedV = vStr.includes('.') ? vStr : `${vStr}.0`
    const notifId = `rule_${r.id}_v${normalizedV}`
    const isAcked = ackKeys.has(`${r.id}_${vStr}`) || ackKeys.has(`${r.id}_${normalizedV}`)
    const createdAtIso = r.published_at || r.created_at || nowIso
    const creatorName =
      r.created_by && creatorNameCache.get(r.created_by)
        ? creatorNameCache.get(r.created_by)!
        : 'HR / Management'
    const isUpdatedVersion = normalizedV !== '1.0'

    candidates.push({
      item: {
        id: notifId,
        rawId: r.id,
        type: 'rulebook',
        typeLabel: 'Rulebook Policy',
        title: isUpdatedVersion
          ? `Updated: ${r.title} (v${normalizedV})`
          : `${r.title} (v${normalizedV})`,
        description: r.description
          ? r.description.length > 90
            ? `${r.description.slice(0, 90)}...`
            : r.description
          : isUpdatedVersion
            ? 'Policy updated.'
            : 'New policy published.',
        creatorName,
        date: r.published_at || r.created_at,
        createdAt: createdAtIso,
        link: '/rulebook',
        meta: r,
      },
      initialReadAt: isAcked ? nowIso : null,
    })
  })

  const userRole = user.role
  const holidayLink =
    userRole === 'Admin'
      ? '/admin-holiday'
      : userRole === 'HR'
        ? '/hr/holidays'
        : '/employee-holiday'

  holidays.forEach((h: any) => {
    const notifId = `holiday_${h.id}`
    const createdAtIso = h.created_at || new Date(h.date).toISOString()
    const creatorName =
      h.created_by && creatorNameCache.get(h.created_by)
        ? creatorNameCache.get(h.created_by)!
        : 'HR & Administration'

    candidates.push({
      item: {
        id: notifId,
        rawId: h.id,
        type: 'holiday',
        typeLabel: 'Holiday',
        title: `Holiday: ${h.name}`,
        description: `Scheduled on ${dayjs(h.date).format('dddd, MMMM D, YYYY')}${h.is_optional ? ' (Optional)' : ''}`,
        creatorName,
        date: h.created_at || h.date,
        createdAt: createdAtIso,
        link: holidayLink,
        meta: h,
      },
      initialReadAt: null,
    })
  })

  eligibleAnnouncements.forEach((a: any) => {
    const notifId = `announcement_${a.id}`
    const createdAtIso = a.published_at || a.created_at || nowIso
    const existingRead = (a.announcement_reads || []).find((ar: any) => ar.user_id === user.id)
    const isInitiallyRead = Boolean(existingRead) || a.created_by === user.id

    const creatorName = a.created_by_profile
      ? `${a.created_by_profile.first_name || ''} ${a.created_by_profile.last_name || ''}`.trim()
      : a.created_by && creatorNameCache.get(a.created_by)
        ? creatorNameCache.get(a.created_by)!
        : 'Management'

    candidates.push({
      item: {
        id: notifId,
        rawId: a.id,
        type: 'announcement',
        typeLabel: 'Announcement',
        title: a.title,
        description: a.message,
        creatorName: creatorName || 'Management',
        date: a.published_at || a.created_at,
        createdAt: createdAtIso,
        link: '/announcements',
        priority: a.priority,
        meta: a,
      },
      initialReadAt: isInitiallyRead ? existingRead?.read_at || nowIso : null,
    })
  })

  // Query user-specific notifications from `notifications` table (ticket, rulebook reminders, PAYSLIP_READY)
  let dbTicketNotifs: any[] = []
  try {
    const [ticketsRes, rulebookRemindersRes, payslipsRes, noteShareRes, eodSwapRes] = await Promise.all([
      supabase
        .from('notifications')
        .select('id, user_id, title, message, link, type, is_read, metadata, created_at')
        .eq('user_id', user.id)
        .eq('type', 'ticket')
        .order('created_at', { ascending: false })
        .limit(maxPerSource),
      supabase
        .from('notifications')
        .select('id, user_id, title, message, link, type, is_read, metadata, created_at')
        .eq('user_id', user.id)
        .eq('type', 'rulebook')
        .order('created_at', { ascending: false })
        .limit(Math.min(maxPerSource, 50)),
      supabase
        .from('notifications')
        .select('id, user_id, message, type, is_read, created_at')
        .eq('user_id', user.id)
        .eq('type', 'PAYSLIP_READY')
        .order('created_at', { ascending: false })
        .limit(Math.min(maxPerSource, 50)),
      supabase
        .from('notifications')
        .select('id, user_id, title, message, link, type, is_read, metadata, created_at')
        .eq('user_id', user.id)
        .eq('type', 'note_share')
        .order('created_at', { ascending: false })
        .limit(Math.min(maxPerSource, 50)),
      supabase
        .from('notifications')
        .select('id, user_id, title, message, link, type, is_read, metadata, created_at')
        .eq('user_id', user.id)
        .eq('type', 'eod_swap')
        .order('created_at', { ascending: false })
        .limit(Math.min(maxPerSource, 50)),
    ])

    if (!ticketsRes.error && ticketsRes.data) {
      dbTicketNotifs = ticketsRes.data
    }

    if (!eodSwapRes.error && eodSwapRes.data) {
      for (const sw of eodSwapRes.data) {
        const swCreatedIso = sw.created_at || nowIso
        candidates.push({
          item: {
            id: `eod_swap_${sw.id}`,
            rawId: sw.id,
            type: 'eod_swap',
            typeLabel: 'EOD Swap',
            title: sw.title || 'EOD Swap Update',
            description: sw.message || 'There is an update on a missing EOD swap request.',
            creatorName: sw.metadata?.actor_name || 'TripleS ERP',
            date: sw.created_at,
            createdAt: swCreatedIso,
            link: sw.link || '/eod?tab=swap-requests',
            priority: 'high',
            meta: sw.metadata || sw,
          },
          initialReadAt: sw.is_read ? swCreatedIso : null,
        })
      }
    }

    if (!noteShareRes.error && noteShareRes.data) {
      for (const sn of noteShareRes.data) {
        const snCreatedIso = sn.created_at || nowIso
        candidates.push({
          item: {
            id: `note_share_${sn.id}`,
            rawId: sn.id,
            type: 'note_share',
            typeLabel: 'Shared Note',
            title: sn.title || 'Shared Note',
            description: sn.message || 'Someone shared a note with you.',
            creatorName: sn.metadata?.sender_name || 'Team Member',
            date: sn.created_at,
            createdAt: snCreatedIso,
            link: sn.link || '/notes',
            meta: sn.metadata || sn,
          },
          initialReadAt: sn.is_read ? snCreatedIso : null,
        })
      }
    }

    if (!rulebookRemindersRes.error && rulebookRemindersRes.data) {
      for (const rem of rulebookRemindersRes.data) {
        const remCreatedIso = rem.created_at || nowIso
        candidates.push({
          item: {
            id: `rule_reminder_${rem.id}`,
            rawId: rem.id,
            type: 'rulebook',
            typeLabel: 'Rulebook Policy',
            title: rem.title || 'Rulebook Reminder',
            description: rem.message || 'Please review and acknowledge this policy.',
            creatorName: 'HR / Management',
            date: rem.created_at,
            createdAt: remCreatedIso,
            link: rem.link || '/rulebook',
            meta: rem.metadata || rem,
          },
          initialReadAt: rem.is_read ? remCreatedIso : null,
        })
      }
    }

    const payslipMonthsSeen = new Set<string>()
    const MONTH_NAMES = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ]

    if (!payslipsRes.error && payslipsRes.data && payslipsRes.data.length > 0) {
      for (const ps of payslipsRes.data) {
        const psCreatedIso = ps.created_at || nowIso
        if (ps.message) payslipMonthsSeen.add(String(ps.message).toLowerCase())
        candidates.push({
          item: {
            id: `payslip_${ps.id}`,
            rawId: ps.id,
            type: 'PAYSLIP_READY',
            typeLabel: 'Payslip Ready',
            title: 'Salary Slip Ready',
            description: ps.message || 'Your salary slip is ready to view and download.',
            creatorName: 'TripleS Production HR',
            date: ps.created_at,
            createdAt: psCreatedIso,
            link: '/payroll',
            priority: 'high',
            meta: ps,
          },
          initialReadAt: ps.is_read ? psCreatedIso : null,
        })
      }
    }

    try {
      const { getPayslipDispatchesForUser } = await import('@/lib/services/payslip-dispatch.service')
      const userDispatches = await getPayslipDispatchesForUser(user.id, user.employee_id)
      for (const d of userDispatches) {
        if (d.email_status !== 'SENT' && d.notification_status !== 'SENT') continue
        const mName = MONTH_NAMES[Math.max(1, Math.min(12, d.month)) - 1] || String(d.month)
        const message = `Your salary slip for ${mName} ${d.year} is ready to view and download.`
        if (payslipMonthsSeen.has(message.toLowerCase())) continue
        payslipMonthsSeen.add(message.toLowerCase())

        const createdAtIso = d.sent_at || d.updated_at || d.created_at || nowIso
        candidates.push({
          item: {
            id: `payslip_dispatch_${d.year}_${d.month}`,
            rawId: d.id,
            type: 'PAYSLIP_READY',
            typeLabel: 'Payslip Ready',
            title: `Salary Slip Ready — ${mName} ${d.year}`,
            description: message,
            creatorName: 'TripleS Production HR',
            date: createdAtIso,
            createdAt: createdAtIso,
            link: '/payroll',
            priority: 'high',
            meta: { year: d.year, month: d.month, net_salary: d.net_salary, email_status: d.email_status },
          },
          initialReadAt: null,
        })
      }
    } catch {
      // Non-fatal if payslip dispatch service is unavailable
    }
  } catch {
    // Non-fatal if notifications table is unavailable
  }

  try {
    const localTicketNotifs = readTicketNotificationsStore(user.id)
    const mergedTicketNotifs: any[] = [...dbTicketNotifs]
    localTicketNotifs.forEach((loc) => {
      if (!mergedTicketNotifs.some((d) => d.id === loc.id || (d.link === loc.link && d.title === loc.title))) {
        mergedTicketNotifs.push(loc)
      }
    })

    mergedTicketNotifs.forEach((t: any) => {
      const notifId = `ticket_${t.id}`
      const createdAtIso = t.created_at || nowIso
      const ticketId = t.ticket_id || t.metadata?.ticket_id || t.id
      const resolvedLink = ticketId ? `/my-tickets?ticket=${ticketId}` : t.link || '/my-tickets'

      candidates.push({
        item: {
          id: notifId,
          rawId: t.id,
          type: 'ticket',
          typeLabel: 'Project Ticket',
          title: t.title || 'Project Ticket Notification',
          description: t.message || '',
          creatorName: t.sender_name || 'Project Team',
          date: t.created_at,
          createdAt: createdAtIso,
          link: resolvedLink,
          priority: 'high',
          meta: t.metadata || { ticket_id: ticketId, project_id: t.project_id },
        },
        initialReadAt: t.is_read ? nowIso : null,
      })
    })
  } catch {
    // Non-fatal if local ticket notifications store is unavailable
  }

  // Query Meetings & Shoots where the user is an invited participant (excluding self-created)
  try {
    const { data: meetingRows, error: meetingErr } = await supabase
      .from('erp_meetings')
      .select('id, title, meeting_mode, status, start_time, end_time, location, organizer_id, organizer_name, created_at, updated_at')
      .contains('participant_ids', [user.id])
      .neq('organizer_id', user.id)
      .neq('status', 'CANCELLED')
      .order('created_at', { ascending: false })
      .limit(Math.min(maxPerSource, 50))

    if (!meetingErr && Array.isArray(meetingRows)) {
      for (const m of meetingRows) {
        const isShoot = m.meeting_mode === 'SHOOTING'
        const dateStr = formatISTDate(m.start_time)
        const timeRange = formatISTRange(m.start_time, m.end_time)
        const wherePart = m.location
          ? ` at ${m.location}`
          : m.meeting_mode === 'ONLINE'
            ? ' (Online • Google Meet)'
            : ''
        const createdAtIso = m.created_at || nowIso

        candidates.push({
          item: {
            id: `meeting_${m.id}`,
            rawId: m.id,
            type: 'meeting',
            typeLabel: isShoot ? 'Shoot' : 'Meeting',
            title: isShoot ? `Shoot Scheduled: ${m.title}` : `Meeting Scheduled: ${m.title}`,
            description: `${dateStr} • ${timeRange} IST${wherePart}`,
            creatorName: m.organizer_name || 'Team Member',
            date: m.start_time,
            createdAt: createdAtIso,
            link: '/meetings',
            priority: 'high',
            meta: { meeting_id: m.id, meeting_mode: m.meeting_mode, location: m.location },
          },
          initialReadAt: null,
          updatedAt: m.updated_at || createdAtIso,
        })
      }
    }
  } catch {
    // Non-fatal if erp_meetings table is unavailable
  }

  return candidates
}

async function resolveVisibleNotifications(
  supabase: any,
  user: AuthUser,
  maxPerSource = 50
): Promise<{
  visibleItems: ERPNotificationItem[]
  candidates: CandidateItem[]
  stateMap: Map<string, UserNotificationStateRow>
  clearState: ClearState
  tableAvailable: boolean
}> {
  const [candidates, clearState] = await Promise.all([
    fetchNotificationCandidates(supabase, user, maxPerSource),
    getUserClearState(supabase, user.id),
  ])

  const { stateMap, tableAvailable } = await syncUserNotificationStates(
    supabase,
    user.id,
    candidates.map((c) => ({
      notification_id: c.item.id,
      notification_type: c.item.type,
      raw_id: String(c.item.rawId),
      initialReadAt: c.initialReadAt,
      created_at: c.item.createdAt,
    }))
  )

  const metaState =
    !tableAvailable || !clearState.tableAvailable
      ? await getAdminMetadataState(supabase, user.id)
      : null

  const visibleItems: ERPNotificationItem[] = []
  for (const c of candidates) {
    const state = stateMap.get(c.item.id)
    if (state?.deleted_at) continue
    if (isCandidateCleared(c, clearState.clearedAt, clearState.clearedIds)) continue
    if (metaState && isCandidateCleared(c, metaState.clearedAt, metaState.clearedIds)) continue

    const effectiveTimestamp = c.updatedAt || c.item.createdAt
    const isRead = tableAvailable
      ? Boolean(state?.read_at)
      : Boolean(c.initialReadAt) ||
        Boolean(metaState?.readIds.includes(c.item.id)) ||
        Boolean(metaState && isTimestampAtOrBefore(effectiveTimestamp, metaState.readAllAt))

    visibleItems.push({
      ...c.item,
      isRead,
    })
  }

  visibleItems.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  return { visibleItems, candidates, stateMap, clearState, tableAvailable }
}

async function computeServerUnreadCount(supabase: any, user: AuthUser): Promise<number> {
  const { visibleItems } = await resolveVisibleNotifications(supabase, user, 50)
  return visibleItems.filter((n) => !n.isRead).length
}

async function markOwnNotificationRowRead(
  supabase: any,
  userId: string,
  rawId?: string,
  type?: NotificationType,
  notifId?: string
): Promise<void> {
  if (!rawId) return
  const isNotificationsTableType =
    type === 'PAYSLIP_READY' ||
    type === 'ticket' ||
    type === 'note_share' ||
    type === 'eod_swap' ||
    (type === 'rulebook' && Boolean(notifId?.startsWith('rule_reminder_')))
  if (!isNotificationsTableType) return

  try {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', rawId)
      .eq('user_id', userId)

    if (error && !isMissingTableError(error)) {
      console.warn('[NotificationActions] Failed updating notifications.is_read:', error.message)
    }
  } catch {
    // Non-fatal if notifications table is unavailable
  }
}

export async function getUserAnnouncementStates(
  userId: string,
  announcementIds: string[]
): Promise<Map<string, { isRead: boolean; isDeleted: boolean }>> {
  const result = new Map<string, { isRead: boolean; isDeleted: boolean }>()
  if (!userId || announcementIds.length === 0) return result

  const notifIds = announcementIds.map((id) => `announcement_${id}`)

  try {
    const supabase = await createAdminClient()
    const { data, error } = await supabase
      .from('user_notification_state')
      .select('raw_id, read_at, deleted_at')
      .eq('user_id', userId)
      .in('notification_id', notifIds)

    if (!error && data) {
      for (const row of data) {
        result.set(row.raw_id, {
          isRead: row.read_at !== null,
          isDeleted: row.deleted_at !== null,
        })
      }
    }
  } catch {
    // Non-fatal if user_notification_state is unavailable
  }

  return result
}

export async function markAnnouncementStateRead(userId: string, announcementId: string): Promise<void> {
  if (!userId || !announcementId) return
  const nowIso = new Date().toISOString()
  const notifId = `announcement_${announcementId}`

  try {
    const supabase = await createAdminClient()
    const { error } = await supabase
      .from('user_notification_state')
      .upsert(
        {
          user_id: userId,
          notification_id: notifId,
          notification_type: 'announcement',
          raw_id: announcementId,
          read_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'user_id,notification_id' }
      )

    if (error && !isMissingTableError(error)) {
      console.warn('[NotificationState] markAnnouncementStateRead warning:', error.message)
    }
  } catch {
    // Non-fatal
  }
}

export async function getUnreadNotificationCountAction(): Promise<{ unreadCount: number }> {
  const user = await getCurrentUser()
  if (!user) return { unreadCount: 0 }
  const supabase = await createAdminClient()
  const unreadCount = await computeServerUnreadCount(supabase, user)
  return { unreadCount }
}

export async function getUserNotificationsAction(options?: {
  page?: number
  pageSize?: number
}): Promise<UserNotificationData> {
  const page = Math.max(1, options?.page ?? 1)
  const pageSize = Math.min(50, Math.max(1, options?.pageSize ?? 20))

  try {
    const user = await getCurrentUser()
    if (!user) {
      return { notifications: [], unreadCount: 0, totalCount: 0, page, pageSize, hasMore: false }
    }

    const supabase = await createAdminClient()
    const { visibleItems } = await resolveVisibleNotifications(supabase, user, 50)

    const totalCount = visibleItems.length
    const offset = (page - 1) * pageSize
    const pagedNotifications = visibleItems.slice(offset, offset + pageSize)
    const hasMore = offset + pagedNotifications.length < totalCount
    const unreadCount = visibleItems.filter((n) => !n.isRead).length

    return {
      notifications: pagedNotifications,
      unreadCount,
      totalCount,
      page,
      pageSize,
      hasMore,
    }
  } catch (err) {
    console.error('[NotificationActions] Error fetching user notifications:', err)
    return { notifications: [], unreadCount: 0, totalCount: 0, page, pageSize, hasMore: false }
  }
}

export async function clearUserNotificationsAction(): Promise<{
  success: boolean
  unreadCount?: number
  error?: string
}> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: 'Unauthorized: User session required' }
  }

  const supabase = await createAdminClient()
  const nowIso = new Date().toISOString()

  // 1. Fetch & sync ALL current candidates (up to 200+ items) before clearing
  const [candidates, clearState] = await Promise.all([
    fetchNotificationCandidates(supabase, user, 200),
    getUserClearState(supabase, user.id),
  ])

  const { stateMap, tableAvailable: stateTableAvailable } = await syncUserNotificationStates(
    supabase,
    user.id,
    candidates.map((c) => ({
      notification_id: c.item.id,
      notification_type: c.item.type,
      raw_id: String(c.item.rawId),
      initialReadAt: c.initialReadAt ?? nowIso,
      created_at: c.item.createdAt,
    }))
  )

  // 2. Set deleted_at = nowIso AND read_at = COALESCE(read_at, nowIso) in user_notification_state
  let stateWriteError: string | null = null
  if (candidates.length > 0) {
    const clearRows = candidates.map((c) => {
      const existing = stateMap.get(c.item.id)
      return {
        user_id: user.id,
        notification_id: c.item.id,
        notification_type: c.item.type,
        raw_id: String(c.item.rawId),
        read_at: existing?.read_at ?? c.initialReadAt ?? nowIso,
        deleted_at: nowIso,
        created_at: existing?.created_at ?? c.item.createdAt,
        updated_at: nowIso,
      }
    })

    const { error: upsertStateErr } = await supabase
      .from('user_notification_state')
      .upsert(clearRows, { onConflict: 'user_id,notification_id' })

    if (upsertStateErr && !isMissingTableError(upsertStateErr)) {
      stateWriteError = upsertStateErr.message
    }
  }

  const [unreadDelRes, readDelRes] = await Promise.all([
    supabase
      .from('user_notification_state')
      .update({
        deleted_at: nowIso,
        read_at: nowIso,
        updated_at: nowIso,
      })
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .is('read_at', null),
    supabase
      .from('user_notification_state')
      .update({
        deleted_at: nowIso,
        updated_at: nowIso,
      })
      .eq('user_id', user.id)
      .is('deleted_at', null),
  ])

  if (unreadDelRes.error && !isMissingTableError(unreadDelRes.error)) {
    stateWriteError = stateWriteError || unreadDelRes.error.message
  }
  if (readDelRes.error && !isMissingTableError(readDelRes.error)) {
    stateWriteError = stateWriteError || readDelRes.error.message
  }

  // 3. Upsert cleared_at and cleared_ids into user_notification_clears as dual persistent DB guard
  const mergedClearedIds = Array.from(
    new Set([...clearState.clearedIds, ...candidates.map((c) => c.item.id)])
  )

  const { error: clearTableErr } = await supabase
    .from('user_notification_clears')
    .upsert(
      {
        user_id: user.id,
        cleared_at: nowIso,
        cleared_ids: mergedClearedIds,
        updated_at: nowIso,
      },
      { onConflict: 'user_id' }
    )

  if (clearTableErr && !isMissingTableError(clearTableErr) && stateWriteError) {
    return { success: false, error: stateWriteError }
  }

  // If either notification table is not migrated in Supabase, persist clear state in auth.users app_metadata
  if (!stateTableAvailable || !clearState.tableAvailable || (clearTableErr && isMissingTableError(clearTableErr))) {
    await updateAdminMetadataState(supabase, user.id, (prev) => ({
      ...prev,
      clearedAt: nowIso,
      readAllAt: nowIso,
      clearedIds: [...prev.clearedIds, ...candidates.map((c) => c.item.id)],
    }))
  }

  // 4. Mark any user-owned rows in notifications table as is_read = true
  try {
    const { error: notifErr } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', user.id)
      .eq('is_read', false)

    if (notifErr && !isMissingTableError(notifErr)) {
      console.warn('[NotificationActions] Failed marking notifications read on clear:', notifErr.message)
    }
  } catch {
    // Non-fatal if notifications table is unavailable
  }

  try {
    revalidatePath('/', 'layout')
    revalidatePath('/announcements')
    revalidatePath('/dashboard')
  } catch {}

  return { success: true, unreadCount: 0 }
}

export async function deleteNotificationAction(
  notifId: string,
  rawId?: string,
  type?: NotificationType
): Promise<{ success: boolean; unreadCount?: number; error?: string }> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: 'Unauthorized: User session required' }
  }

  const supabase = await createAdminClient()
  const nowIso = new Date().toISOString()

  // Preserve existing read_at if set; otherwise set read_at = nowIso (COALESCE(read_at, nowIso))
  let existingReadAt: string | null = null
  try {
    const { data: existingRow, error: fetchErr } = await supabase
      .from('user_notification_state')
      .select('read_at')
      .eq('user_id', user.id)
      .eq('notification_id', notifId)
      .maybeSingle()

    if (!fetchErr && existingRow?.read_at) {
      existingReadAt = existingRow.read_at
    }
  } catch {
    // Non-fatal
  }

  const { error: stateErr } = await supabase
    .from('user_notification_state')
    .upsert(
      {
        user_id: user.id,
        notification_id: notifId,
        notification_type: type || 'announcement',
        raw_id: rawId || notifId,
        read_at: existingReadAt ?? nowIso,
        deleted_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'user_id,notification_id' }
    )

  if (stateErr && !isMissingTableError(stateErr)) {
    return { success: false, error: stateErr.message }
  }

  const clearTableOk = await appendClearedId(supabase, user.id, notifId)
  if ((stateErr && isMissingTableError(stateErr)) || !clearTableOk) {
    await updateAdminMetadataState(supabase, user.id, (prev) => ({
      ...prev,
      clearedIds: [...prev.clearedIds, notifId],
      readIds: [...prev.readIds, notifId],
    }))
  }
  await markOwnNotificationRowRead(supabase, user.id, rawId, type, notifId)

  const unreadCount = await computeServerUnreadCount(supabase, user)
  try {
    revalidatePath('/', 'layout')
    revalidatePath('/announcements')
    revalidatePath('/dashboard')
  } catch {}
  return { success: true, unreadCount }
}

export async function markNotificationAsReadAction(
  notifId: string,
  rawId: string,
  type: NotificationType
): Promise<{ success: boolean; unreadCount?: number; error?: string }> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: 'Unauthorized: User session required' }
  }

  const supabase = await createAdminClient()
  const nowIso = new Date().toISOString()

  if (type === 'announcement' && rawId) {
    const { error: annErr } = await supabase.from('announcement_reads').upsert(
      {
        announcement_id: rawId,
        user_id: user.id,
        read_at: nowIso,
      },
      { onConflict: 'announcement_id, user_id' }
    )
    if (annErr && !isMissingTableError(annErr)) {
      console.warn('[NotificationActions] announcement_reads upsert warning:', annErr.message)
    }
  }

  await markOwnNotificationRowRead(supabase, user.id, rawId, type, notifId)

  const { error: stateErr } = await supabase
    .from('user_notification_state')
    .upsert(
      {
        user_id: user.id,
        notification_id: notifId,
        notification_type: type,
        raw_id: String(rawId),
        read_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'user_id,notification_id' }
    )

  if (stateErr) {
    if (isMissingTableError(stateErr)) {
      await updateAdminMetadataState(supabase, user.id, (prev) => ({
        ...prev,
        readIds: [...prev.readIds, notifId],
      }))
    } else {
      return { success: false, error: stateErr.message }
    }
  }

  const unreadCount = await computeServerUnreadCount(supabase, user)
  try {
    revalidatePath('/', 'layout')
    revalidatePath('/dashboard')
  } catch {}
  return { success: true, unreadCount }
}

export async function markAllNotificationsAsReadAction(
  _notifications?: { notifId: string; rawId: string; type: NotificationType }[]
): Promise<{ success: boolean; unreadCount?: number; error?: string }> {
  const user = await getCurrentUser()
  if (!user) {
    return { success: false, error: 'Unauthorized: User session required' }
  }

  const supabase = await createAdminClient()
  const nowIso = new Date().toISOString()

  // 1. Build & sync ALL current candidate notifications so every visible item has a row in user_notification_state
  const candidates = await fetchNotificationCandidates(supabase, user, 200)
  await syncUserNotificationStates(
    supabase,
    user.id,
    candidates.map((c) => ({
      notification_id: c.item.id,
      notification_type: c.item.type,
      raw_id: String(c.item.rawId),
      initialReadAt: c.initialReadAt ?? nowIso,
      created_at: c.item.createdAt,
    }))
  )

  // 2. Update read_at = nowIso on ALL non-deleted rows in user_notification_state where user_id = user.id and read_at IS NULL
  const { data: updatedRows, error: updateErr } = await supabase
    .from('user_notification_state')
    .update({
      read_at: nowIso,
      updated_at: nowIso,
    })
    .eq('user_id', user.id)
    .is('read_at', null)
    .is('deleted_at', null)
    .select('raw_id, notification_type')

  if (updateErr) {
    if (isMissingTableError(updateErr)) {
      await updateAdminMetadataState(supabase, user.id, (prev) => ({
        ...prev,
        readAllAt: nowIso,
        readIds: [...prev.readIds, ...candidates.map((c) => c.item.id)],
      }))
    } else {
      return { success: false, error: updateErr.message }
    }
  }

  // 3. Upsert announcement_reads for all eligible announcements
  const announcementIdSet = new Set<string>()
  for (const c of candidates) {
    if (c.item.type === 'announcement' && c.item.rawId) {
      announcementIdSet.add(String(c.item.rawId))
    }
  }
  for (const r of updatedRows || []) {
    if (r.notification_type === 'announcement' && r.raw_id) {
      announcementIdSet.add(String(r.raw_id))
    }
  }

  const announcementReads = Array.from(announcementIdSet).map((announcementId) => ({
    announcement_id: announcementId,
    user_id: user.id,
    read_at: nowIso,
  }))

  if (announcementReads.length > 0) {
    const { error: annErr } = await supabase
      .from('announcement_reads')
      .upsert(announcementReads, { onConflict: 'announcement_id, user_id' })
    if (annErr && !isMissingTableError(annErr)) {
      console.warn('[NotificationActions] announcement_reads bulk upsert warning:', annErr.message)
    }
  }

  // 4. Update notifications table (is_read = true where user_id = user.id)
  try {
    const { error: notifErr } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', user.id)
      .eq('is_read', false)

    if (notifErr && !isMissingTableError(notifErr)) {
      console.warn('[NotificationActions] notifications bulk update warning:', notifErr.message)
    }
  } catch {
    // Non-fatal if notifications table is unavailable
  }

  // 5. Recompute unreadCount strictly from visible non-deleted, non-cleared items
  const unreadCount = await computeServerUnreadCount(supabase, user)
  try {
    revalidatePath('/', 'layout')
    revalidatePath('/dashboard')
  } catch {}
  return { success: true, unreadCount }
}
