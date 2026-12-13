'use server'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import dayjs from 'dayjs'
import fs from 'fs'
import path from 'path'
import { readTicketNotificationsStore } from '@/lib/utils/tickets-store'

export type NotificationType = 'rulebook' | 'holiday' | 'announcement' | 'ticket' | 'PAYSLIP_READY'

export interface ERPNotificationItem {
  id: string
  rawId: string
  type: NotificationType
  typeLabel: 'Rulebook Policy' | 'Holiday' | 'Announcement' | 'Project Ticket' | 'Payslip Ready'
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

const creatorNameCache = new Map<string, string>()

let isNotificationsTableAvailable = false
let isUserNotificationStateTableAvailable = true

const STATE_FALLBACK_STORE_PATH = path.join(process.cwd(), 'scratch', 'user_notification_state_store.json')

function ensureStoreDir(): void {
  const dir = path.dirname(STATE_FALLBACK_STORE_PATH)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
}

function readAllFallbackStates(): Record<string, Record<string, UserNotificationStateRow>> {
  try {
    ensureStoreDir()
    if (!fs.existsSync(STATE_FALLBACK_STORE_PATH)) {
      return {}
    }
    const raw = fs.readFileSync(STATE_FALLBACK_STORE_PATH, 'utf-8')
    return JSON.parse(raw) as Record<string, Record<string, UserNotificationStateRow>>
  } catch {
    return {}
  }
}

function writeAllFallbackStates(all: Record<string, Record<string, UserNotificationStateRow>>): void {
  try {
    ensureStoreDir()
    fs.writeFileSync(STATE_FALLBACK_STORE_PATH, JSON.stringify(all, null, 2), 'utf-8')
  } catch (err) {
    console.error('[NotificationState] Failed to write fallback store:', err)
  }
}

function isMissingTableError(err: any): boolean {
  if (!err) return false
  return err.code === 'PGRST205' || err.code === '42P01' || Boolean(err.message?.includes('does not exist'))
}

export async function invalidateNotificationCache(_userId?: string) {
  // Server state is queried directly from user_notification_state without stale in-memory caching.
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
): Promise<Map<string, UserNotificationStateRow>> {
  const stateMap = new Map<string, UserNotificationStateRow>()
  if (candidates.length === 0) return stateMap

  const nowIso = new Date().toISOString()

  if (isUserNotificationStateTableAvailable) {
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
          isUserNotificationStateTableAvailable = false
        } else {
          console.warn('[NotificationState] Sync upsert warning:', upsertErr.message)
        }
      } else {
        const { data: rows, error: fetchErr } = await supabase
          .from('user_notification_state')
          .select('user_id, notification_id, notification_type, raw_id, read_at, deleted_at, created_at, updated_at')
          .eq('user_id', userId)
          .in(
            'notification_id',
            candidates.map((c) => c.notification_id)
          )

        if (!fetchErr && rows) {
          for (const row of rows as UserNotificationStateRow[]) {
            stateMap.set(row.notification_id, row)
          }
          return stateMap
        }
        if (isMissingTableError(fetchErr)) {
          isUserNotificationStateTableAvailable = false
        }
      }
    } catch {
      isUserNotificationStateTableAvailable = false
    }
  }

  const all = readAllFallbackStates()
  const userStates = all[userId] || {}
  let mutated = false

  for (const c of candidates) {
    if (!userStates[c.notification_id]) {
      userStates[c.notification_id] = {
        user_id: userId,
        notification_id: c.notification_id,
        notification_type: c.notification_type,
        raw_id: c.raw_id,
        read_at: c.initialReadAt,
        deleted_at: null,
        created_at: c.created_at,
        updated_at: nowIso,
      }
      mutated = true
    }
    stateMap.set(c.notification_id, userStates[c.notification_id])
  }

  if (mutated) {
    all[userId] = userStates
    writeAllFallbackStates(all)
  }

  return stateMap
}

async function computeServerUnreadCount(supabase: any, userId: string): Promise<number> {
  if (isUserNotificationStateTableAvailable) {
    try {
      const { count, error } = await supabase
        .from('user_notification_state')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('read_at', null)
        .is('deleted_at', null)

      if (!error && typeof count === 'number') {
        return count
      }
      if (isMissingTableError(error)) {
        isUserNotificationStateTableAvailable = false
      }
    } catch {
      isUserNotificationStateTableAvailable = false
    }
  }

  const all = readAllFallbackStates()
  const userStates = all[userId] || {}
  return Object.values(userStates).filter((s) => s.read_at === null && s.deleted_at === null).length
}

export async function getUserAnnouncementStates(
  userId: string,
  announcementIds: string[]
): Promise<Map<string, { isRead: boolean; isDeleted: boolean }>> {
  const result = new Map<string, { isRead: boolean; isDeleted: boolean }>()
  if (!userId || announcementIds.length === 0) return result

  const notifIds = announcementIds.map((id) => `announcement_${id}`)

  if (isUserNotificationStateTableAvailable) {
    try {
      const supabase = await createClient()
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
        return result
      }
      if (isMissingTableError(error)) {
        isUserNotificationStateTableAvailable = false
      }
    } catch {
      isUserNotificationStateTableAvailable = false
    }
  }

  const all = readAllFallbackStates()
  const userStates = all[userId] || {}
  for (const id of announcementIds) {
    const row = userStates[`announcement_${id}`]
    if (row) {
      result.set(id, {
        isRead: row.read_at !== null,
        isDeleted: row.deleted_at !== null,
      })
    }
  }
  return result
}

export async function markAnnouncementStateRead(userId: string, announcementId: string): Promise<void> {
  if (!userId || !announcementId) return
  const nowIso = new Date().toISOString()
  const notifId = `announcement_${announcementId}`

  if (isUserNotificationStateTableAvailable) {
    try {
      const supabase = await createClient()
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

      if (!error) return
      if (isMissingTableError(error)) {
        isUserNotificationStateTableAvailable = false
      }
    } catch {
      isUserNotificationStateTableAvailable = false
    }
  }

  const all = readAllFallbackStates()
  const userStates = all[userId] || {}
  const existing = userStates[notifId]
  userStates[notifId] = {
    user_id: userId,
    notification_id: notifId,
    notification_type: 'announcement',
    raw_id: announcementId,
    read_at: nowIso,
    deleted_at: existing?.deleted_at ?? null,
    created_at: existing?.created_at ?? nowIso,
    updated_at: nowIso,
  }
  all[userId] = userStates
  writeAllFallbackStates(all)
}

export async function getUnreadNotificationCountAction(): Promise<{ unreadCount: number }> {
  const user = await getCurrentUser()
  if (!user) return { unreadCount: 0 }
  const supabase = await createClient()
  const unreadCount = await computeServerUnreadCount(supabase, user.id)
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

    const supabase = await createClient()
    const empIdentifiers = [user.id, user.employee_id].filter(Boolean) as string[]

    const [rulesRes, acksRes, holidaysRes, announcementsRes] = await Promise.all([
      supabase
        .from('company_rules')
        .select('id, title, category, description, version, status, created_by, published_at, created_at')
        .eq('status', 'Published')
        .order('created_at', { ascending: false })
        .limit(50),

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
        .limit(50),

      supabase
        .from('announcements')
        .select(`
          id, title, message, target_audience, target_department, priority, status, created_by, created_at, published_at,
          created_by_profile:profiles!announcements_created_by_fkey(first_name, last_name),
          announcement_reads(user_id, read_at)
        `)
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .limit(50),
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
        profilesById.forEach((p) => {
          const fullName = `${p.first_name || ''} ${p.last_name || ''}`.trim()
          if (fullName) {
            creatorNameCache.set(p.id, fullName)
            if (p.employee_id) creatorNameCache.set(p.employee_id, fullName)
          }
        })
      }
    }

    interface CandidateItem {
      item: Omit<ERPNotificationItem, 'isRead'>
      initialReadAt: string | null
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

    try {
      let dbTicketNotifs: any[] = []
      if (isNotificationsTableAvailable) {
        const [{ data: dbTickets, error: notifErr }, { data: dbRulebookReminders }] = await Promise.all([
          supabase
            .from('notifications')
            .select('id, user_id, title, message, link, type, is_read, metadata, created_at')
            .eq('user_id', user.id)
            .eq('type', 'ticket')
            .order('created_at', { ascending: false })
            .limit(50),
          supabase
            .from('notifications')
            .select('id, user_id, title, message, link, type, is_read, metadata, created_at')
            .eq('user_id', user.id)
            .eq('type', 'rulebook')
            .order('created_at', { ascending: false })
            .limit(20),
        ])

        if (isMissingTableError(notifErr)) {
          isNotificationsTableAvailable = false
        } else {
          dbTicketNotifs = dbTickets || []
          for (const rem of dbRulebookReminders || []) {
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
      }
      // Fetch PAYSLIP_READY notifications from notifications table AND payroll_payslip_dispatches
      // (guarantees employees see Payslip Ready even if notifications table is unmigrated in Supabase)
      try {
        const payslipMonthsSeen = new Set<string>()
        const MONTH_NAMES = [
          'January', 'February', 'March', 'April', 'May', 'June',
          'July', 'August', 'September', 'October', 'November', 'December',
        ]

        const { data: dbPayslips, error: payslipErr } = await supabase
          .from('notifications')
          .select('id, user_id, message, type, is_read, created_at')
          .eq('user_id', user.id)
          .eq('type', 'PAYSLIP_READY')
          .order('created_at', { ascending: false })
          .limit(20)

        if (!payslipErr && dbPayslips && dbPayslips.length > 0) {
          for (const ps of dbPayslips) {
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

        const { getPayslipDispatchesForUser } = await import('@/lib/services/payslip-dispatch.service')
        const userDispatches = await getPayslipDispatchesForUser(user.id, user.employee_id)
        for (const d of userDispatches) {
          // Only notify when a slip was dispatched / attempted (not pure unsent draft)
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
        // Non-fatal if notifications / dispatch tables are unavailable
      }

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
      // Non-fatal if ticket notifications store is unavailable
    }

    const stateMap = await syncUserNotificationStates(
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

    const visibleItems: ERPNotificationItem[] = []
    for (const c of candidates) {
      const state = stateMap.get(c.item.id)
      if (state?.deleted_at) continue

      visibleItems.push({
        ...c.item,
        isRead: Boolean(state?.read_at),
      })
    }

    visibleItems.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

    const totalCount = visibleItems.length
    const offset = (page - 1) * pageSize
    const pagedNotifications = visibleItems.slice(offset, offset + pageSize)
    const hasMore = offset + pagedNotifications.length < totalCount

    const unreadCount = await computeServerUnreadCount(supabase, user.id)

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

  const supabase = await createClient()
  const nowIso = new Date().toISOString()

  await getUserNotificationsAction({ page: 1, pageSize: 50 })

  if (isUserNotificationStateTableAvailable) {
    try {
      const { error } = await supabase
        .from('user_notification_state')
        .update({
          deleted_at: nowIso,
          updated_at: nowIso,
        })
        .eq('user_id', user.id)
        .is('deleted_at', null)

      if (error) {
        if (isMissingTableError(error)) {
          isUserNotificationStateTableAvailable = false
        } else {
          return { success: false, error: error.message }
        }
      } else {
        const unreadCount = await computeServerUnreadCount(supabase, user.id)
        try {
          revalidatePath('/', 'layout')
          revalidatePath('/announcements')
          revalidatePath('/dashboard')
        } catch {}
        return { success: true, unreadCount }
      }
    } catch {
      isUserNotificationStateTableAvailable = false
    }
  }

  const all = readAllFallbackStates()
  const userStates = all[user.id] || {}
  for (const key of Object.keys(userStates)) {
    if (!userStates[key].deleted_at) {
      userStates[key] = {
        ...userStates[key],
        deleted_at: nowIso,
        updated_at: nowIso,
      }
    }
  }
  all[user.id] = userStates
  writeAllFallbackStates(all)

  const unreadCount = await computeServerUnreadCount(supabase, user.id)
  try {
    revalidatePath('/', 'layout')
    revalidatePath('/announcements')
    revalidatePath('/dashboard')
  } catch {}
  return { success: true, unreadCount }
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

  const supabase = await createClient()
  const nowIso = new Date().toISOString()

  if (isUserNotificationStateTableAvailable) {
    try {
      const { error } = await supabase
        .from('user_notification_state')
        .upsert(
          {
            user_id: user.id,
            notification_id: notifId,
            notification_type: type || 'announcement',
            raw_id: rawId || notifId,
            deleted_at: nowIso,
            updated_at: nowIso,
          },
          { onConflict: 'user_id,notification_id' }
        )

      if (error) {
        if (isMissingTableError(error)) {
          isUserNotificationStateTableAvailable = false
        } else {
          return { success: false, error: error.message }
        }
      } else {
        const unreadCount = await computeServerUnreadCount(supabase, user.id)
        try {
          revalidatePath('/', 'layout')
          revalidatePath('/announcements')
          revalidatePath('/dashboard')
        } catch {}
        return { success: true, unreadCount }
      }
    } catch {
      isUserNotificationStateTableAvailable = false
    }
  }

  const all = readAllFallbackStates()
  const userStates = all[user.id] || {}
  const existing = userStates[notifId]
  userStates[notifId] = {
    user_id: user.id,
    notification_id: notifId,
    notification_type: existing?.notification_type || type || 'announcement',
    raw_id: existing?.raw_id || rawId || notifId,
    read_at: existing?.read_at ?? null,
    deleted_at: nowIso,
    created_at: existing?.created_at ?? nowIso,
    updated_at: nowIso,
  }
  all[user.id] = userStates
  writeAllFallbackStates(all)

  const unreadCount = await computeServerUnreadCount(supabase, user.id)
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

  const supabase = await createClient()
  const nowIso = new Date().toISOString()

  if (type === 'announcement' && rawId) {
    await supabase.from('announcement_reads').upsert(
      {
        announcement_id: rawId,
        user_id: user.id,
        read_at: nowIso,
      },
      { onConflict: 'announcement_id, user_id' }
    )
  }

  if (isUserNotificationStateTableAvailable) {
    try {
      const { error } = await supabase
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

      if (!error) {
        const unreadCount = await computeServerUnreadCount(supabase, user.id)
        try {
          revalidatePath('/', 'layout')
          revalidatePath('/dashboard')
        } catch {}
        return { success: true, unreadCount }
      }
      if (isMissingTableError(error)) {
        isUserNotificationStateTableAvailable = false
      } else {
        return { success: false, error: error.message }
      }
    } catch {
      isUserNotificationStateTableAvailable = false
    }
  }

  const all = readAllFallbackStates()
  const userStates = all[user.id] || {}
  const existing = userStates[notifId]
  userStates[notifId] = {
    user_id: user.id,
    notification_id: notifId,
    notification_type: type,
    raw_id: String(rawId),
    read_at: nowIso,
    deleted_at: existing?.deleted_at ?? null,
    created_at: existing?.created_at ?? nowIso,
    updated_at: nowIso,
  }
  all[user.id] = userStates
  writeAllFallbackStates(all)

  const unreadCount = await computeServerUnreadCount(supabase, user.id)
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

  const supabase = await createClient()
  const nowIso = new Date().toISOString()

  if (isUserNotificationStateTableAvailable) {
    try {
      const { data: updatedRows, error } = await supabase
        .from('user_notification_state')
        .update({
          read_at: nowIso,
          updated_at: nowIso,
        })
        .eq('user_id', user.id)
        .is('read_at', null)
        .is('deleted_at', null)
        .select('raw_id, notification_type')

      if (error) {
        if (isMissingTableError(error)) {
          isUserNotificationStateTableAvailable = false
        } else {
          return { success: false, error: error.message }
        }
      } else {
        const announcementReads = (updatedRows || [])
          .filter((r: any) => r.notification_type === 'announcement' && r.raw_id)
          .map((r: any) => ({
            announcement_id: r.raw_id,
            user_id: user.id,
            read_at: nowIso,
          }))

        if (announcementReads.length > 0) {
          await supabase
            .from('announcement_reads')
            .upsert(announcementReads, { onConflict: 'announcement_id, user_id' })
        }

        const unreadCount = await computeServerUnreadCount(supabase, user.id)
        try {
          revalidatePath('/', 'layout')
          revalidatePath('/dashboard')
        } catch {}
        return { success: true, unreadCount }
      }
    } catch {
      isUserNotificationStateTableAvailable = false
    }
  }

  const all = readAllFallbackStates()
  const userStates = all[user.id] || {}
  const announcementReads: { announcement_id: string; user_id: string; read_at: string }[] = []

  for (const key of Object.keys(userStates)) {
    const row = userStates[key]
    if (row.read_at === null && row.deleted_at === null) {
      userStates[key] = {
        ...row,
        read_at: nowIso,
        updated_at: nowIso,
      }
      if (row.notification_type === 'announcement' && row.raw_id) {
        announcementReads.push({
          announcement_id: row.raw_id,
          user_id: user.id,
          read_at: nowIso,
        })
      }
    }
  }
  all[user.id] = userStates
  writeAllFallbackStates(all)

  if (announcementReads.length > 0) {
    await supabase
      .from('announcement_reads')
      .upsert(announcementReads, { onConflict: 'announcement_id, user_id' })
  }

  const unreadCount = await computeServerUnreadCount(supabase, user.id)
  try {
    revalidatePath('/', 'layout')
    revalidatePath('/dashboard')
  } catch {}
  return { success: true, unreadCount }
}
