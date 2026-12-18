import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  getUserNotificationsAction,
  clearUserNotificationsAction,
  markAllNotificationsAsReadAction,
  markNotificationAsReadAction,
  deleteNotificationAction,
  invalidateNotificationCache,
} from '@/actions/notifications.actions'

// Mock getCurrentUser from @/lib/auth
let mockUser: any = null
vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => Promise.resolve(mockUser),
  requireAuth: () => {
    if (!mockUser) throw new Error('Authentication required')
    return Promise.resolve(mockUser)
  },
}))

// Mock revalidatePath
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

// Mock payslip dispatch service
vi.mock('@/lib/services/payslip-dispatch.service', () => ({
  getPayslipDispatchesForUser: vi.fn().mockResolvedValue([]),
}))

// Mock Shared Source Data (Announcements, Company Rules, Holidays)
const initialRules = [
  {
    id: 'rule-uuid-001',
    title: 'Code of Conduct',
    category: 'Work Policy',
    description: 'Updated guidelines on remote conduct.',
    version: '1.0',
    status: 'Published',
    created_by: 'admin-uuid-001',
    published_at: '2026-10-10T10:00:00.000Z',
    created_at: '2026-10-10T10:00:00.000Z',
  },
]

const initialHolidays = [
  {
    id: 'hol-uuid-001',
    name: 'Diwali',
    date: '2026-11-18',
    is_optional: false,
    holiday_type: 'PAID',
    created_by: 'admin-uuid-001',
    created_at: '2026-09-29T05:53:47.000Z',
  },
]

let sharedAnnouncements = [
  {
    id: 'ann-uuid-001',
    title: 'Company Townhall Meeting',
    message: 'Join us on Friday for our quarterly review.',
    target_audience: 'all',
    target_department: null,
    priority: 'high',
    status: 'published',
    created_by: 'admin-uuid-001',
    created_at: '2026-10-13T09:00:00.000Z',
    published_at: '2026-10-13T09:00:00.000Z',
    created_by_profile: { first_name: 'Admin', last_name: 'User' },
    announcement_reads: [] as { user_id: string; read_at: string }[],
  },
]

interface MockNotificationRow {
  id: string
  user_id: string
  title?: string
  message: string
  link?: string
  type: 'ticket' | 'PAYSLIP_READY' | 'rulebook'
  is_read: boolean
  metadata?: any
  created_at: string
}

let mockNotificationsTable: MockNotificationRow[] = []

interface MockStateRow {
  user_id: string
  notification_id: string
  notification_type: string
  raw_id: string
  read_at: string | null
  deleted_at: string | null
  created_at: string
  updated_at: string
}

let mockDbNotificationState: MockStateRow[] = []
let mockDbNotificationClears: Record<
  string,
  { cleared_at: string; cleared_ids: string[]; updated_at: string }
> = {}
let simulateMissingNotificationTables = false
let mockAuthAppMetadata: Record<string, Record<string, any>> = {}

function createMockSupabase() {
  const missingTableError = {
    code: 'PGRST205',
    message: 'Could not find the table in the schema cache',
  }

  return {
    auth: {
      admin: {
        getUserById: async (userId: string) => ({
          data: {
            user: {
              id: userId,
              app_metadata: mockAuthAppMetadata[userId] || {},
            },
          },
          error: null,
        }),
        updateUserById: async (userId: string, attrs: { app_metadata?: Record<string, any> }) => {
          mockAuthAppMetadata[userId] = attrs.app_metadata || {}
          return { data: { user: { id: userId, app_metadata: mockAuthAppMetadata[userId] } }, error: null }
        },
      },
    },
    from: (table: string) => {
      if (table === 'company_rules') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => Promise.resolve({ data: initialRules, error: null }),
              }),
            }),
          }),
        }
      }

      if (table === 'holidays') {
        return {
          select: () => ({
            order: () => ({
              limit: () => Promise.resolve({ data: initialHolidays, error: null }),
            }),
          }),
        }
      }

      if (table === 'announcements') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => Promise.resolve({ data: sharedAnnouncements, error: null }),
              }),
            }),
          }),
        }
      }

      if (table === 'employee_rule_acknowledgements') {
        return {
          select: () => ({
            in: () => Promise.resolve({ data: [], error: null }),
          }),
        }
      }

      if (table === 'announcement_reads') {
        return {
          upsert: (items: any[]) => {
            const list = Array.isArray(items) ? items : [items]
            list.forEach((item) => {
              const ann = sharedAnnouncements.find((a) => a.id === item.announcement_id)
              if (ann && !ann.announcement_reads.some((r) => r.user_id === item.user_id)) {
                ann.announcement_reads.push({ user_id: item.user_id, read_at: item.read_at })
              }
            })
            return Promise.resolve({ data: null, error: null })
          },
        }
      }

      if (table === 'profiles') {
        return {
          select: () => ({
            in: () =>
              Promise.resolve({
                data: [
                  {
                    id: 'admin-uuid-001',
                    employee_id: 'EMP-001',
                    first_name: 'Admin',
                    last_name: 'User',
                  },
                ],
                error: null,
              }),
          }),
        }
      }

      if (table === 'notifications') {
        return {
          select: () => {
            const filters: Record<string, any> = {}
            const builder: any = {
              eq: (col: string, val: any) => {
                filters[col] = val
                return builder
              },
              order: () => builder,
              limit: () => {
                const rows = mockNotificationsTable.filter((r) =>
                  Object.entries(filters).every(([k, v]) => (r as any)[k] === v)
                )
                return Promise.resolve({ data: rows, error: null })
              },
            }
            return builder
          },
          update: (patch: Record<string, any>) => {
            const filters: Record<string, any> = {}
            const builder: any = {
              eq: (col: string, val: any) => {
                filters[col] = val
                return builder
              },
              then: (resolve: any) => {
                mockNotificationsTable = mockNotificationsTable.map((row) => {
                  const match = Object.entries(filters).every(
                    ([k, v]) => (row as any)[k] === v
                  )
                  return match ? { ...row, ...patch } : row
                })
                resolve({ data: null, error: null })
              },
            }
            return builder
          },
        }
      }

      if (table === 'user_notification_state') {
        if (simulateMissingNotificationTables) {
          const errPromise = Promise.resolve({ data: null, error: missingTableError })
          const errBuilder: any = {
            select: () => errBuilder,
            eq: () => errBuilder,
            in: () => errPromise,
            is: () => errBuilder,
            maybeSingle: () => errPromise,
            upsert: () => errPromise,
            update: () => errBuilder,
            then: (resolve: any) => errPromise.then(resolve),
          }
          return errBuilder
        }
        return {
          select: () => {
            const eqFilters: Record<string, any> = {}
            let inFilter: { col: string; vals: any[] } | null = null
            const builder: any = {
              eq: (col: string, val: any) => {
                eqFilters[col] = val
                return builder
              },
              in: (col: string, vals: any[]) => {
                inFilter = { col, vals }
                const rows = mockDbNotificationState.filter((r) => {
                  const eqOk = Object.entries(eqFilters).every(([k, v]) => (r as any)[k] === v)
                  const inOk = inFilter ? inFilter.vals.includes((r as any)[inFilter.col]) : true
                  return eqOk && inOk
                })
                return Promise.resolve({ data: rows, error: null })
              },
              maybeSingle: () => {
                const row =
                  mockDbNotificationState.find((r) =>
                    Object.entries(eqFilters).every(([k, v]) => (r as any)[k] === v)
                  ) || null
                return Promise.resolve({ data: row, error: null })
              },
            }
            return builder
          },
          upsert: (items: any | any[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) => {
            const list = Array.isArray(items) ? items : [items]
            for (const item of list) {
              const idx = mockDbNotificationState.findIndex(
                (r) =>
                  r.user_id === item.user_id && r.notification_id === item.notification_id
              )
              if (idx >= 0) {
                if (!opts?.ignoreDuplicates) {
                  mockDbNotificationState[idx] = {
                    ...mockDbNotificationState[idx],
                    ...item,
                  }
                }
              } else {
                mockDbNotificationState.push({
                  user_id: item.user_id,
                  notification_id: item.notification_id,
                  notification_type: item.notification_type,
                  raw_id: item.raw_id,
                  read_at: item.read_at ?? null,
                  deleted_at: item.deleted_at ?? null,
                  created_at: item.created_at ?? new Date().toISOString(),
                  updated_at: item.updated_at ?? new Date().toISOString(),
                })
              }
            }
            return Promise.resolve({ data: null, error: null })
          },
          update: (patch: Record<string, any>) => {
            const eqFilters: Record<string, any> = {}
            const isNullCols: string[] = []
            let wantSelect = false

            const applyUpdate = () => {
              const updated: MockStateRow[] = []
              mockDbNotificationState = mockDbNotificationState.map((r) => {
                const eqOk = Object.entries(eqFilters).every(([k, v]) => (r as any)[k] === v)
                const nullOk = isNullCols.every((c) => (r as any)[c] === null)
                if (eqOk && nullOk) {
                  const next = { ...r, ...patch }
                  updated.push(next)
                  return next
                }
                return r
              })
              return updated
            }

            const builder: any = {
              eq: (col: string, val: any) => {
                eqFilters[col] = val
                return builder
              },
              is: (col: string, val: any) => {
                if (val === null) isNullCols.push(col)
                return builder
              },
              select: () => {
                wantSelect = true
                return builder
              },
              then: (resolve: any) => {
                const updated = applyUpdate()
                resolve({ data: wantSelect ? updated : null, error: null })
              },
            }
            return builder
          },
        }
      }

      if (table === 'user_notification_clears') {
        if (simulateMissingNotificationTables) {
          const errPromise = Promise.resolve({ data: null, error: missingTableError })
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: () => errPromise,
              }),
            }),
            upsert: () => errPromise,
          }
        }
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: () => {
                const rec = mockDbNotificationClears[val]
                return Promise.resolve({ data: rec || null, error: null })
              },
            }),
          }),
          upsert: (record: any) => {
            mockDbNotificationClears[record.user_id] = {
              cleared_at: record.cleared_at,
              cleared_ids: record.cleared_ids,
              updated_at: record.updated_at,
            }
            return Promise.resolve({ data: null, error: null })
          },
        }
      }

      return {
        select: () => ({
          eq: () => Promise.resolve({ data: [], error: null }),
        }),
      }
    },
  }
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockImplementation(async () => createMockSupabase()),
  createAdminClient: vi.fn().mockImplementation(async () => createMockSupabase()),
}))

describe('TripleS ERP — Notification Persistence Across Relogin & Per-User Isolation', () => {
  const employeeA = {
    id: 'emp-aaa-1111',
    email: 'employeeA@triples.com',
    role: 'Employee' as const,
    employee_id: 'EMP-101',
    department: 'Engineering',
  }

  const employeeB = {
    id: 'emp-bbb-2222',
    email: 'employeeB@triples.com',
    role: 'Employee' as const,
    employee_id: 'EMP-102',
    department: 'Marketing',
  }

  beforeEach(() => {
    simulateMissingNotificationTables = false
    mockAuthAppMetadata = {}
    mockDbNotificationState = []
    mockDbNotificationClears = {}
    sharedAnnouncements = [
      {
        id: 'ann-uuid-001',
        title: 'Company Townhall Meeting',
        message: 'Join us on Friday for our quarterly review.',
        target_audience: 'all',
        target_department: null,
        priority: 'high',
        status: 'published',
        created_by: 'admin-uuid-001',
        created_at: '2026-10-13T09:00:00.000Z',
        published_at: '2026-10-13T09:00:00.000Z',
        created_by_profile: { first_name: 'Admin', last_name: 'User' },
        announcement_reads: [],
      },
    ]
    mockNotificationsTable = [
      {
        id: 'ticket-notif-a',
        user_id: employeeA.id,
        title: 'Ticket Assigned: Fix VPN',
        message: 'You were assigned a ticket.',
        link: '/my-tickets?ticket=TKT-1',
        type: 'ticket',
        is_read: false,
        created_at: '2026-10-14T10:00:00.000Z',
      },
      {
        id: 'payslip-notif-a',
        user_id: employeeA.id,
        message: 'Your salary slip for October 2026 is ready to view and download.',
        type: 'PAYSLIP_READY',
        is_read: false,
        created_at: '2026-10-15T10:00:00.000Z',
      },
      {
        id: 'ticket-notif-b',
        user_id: employeeB.id,
        title: 'Ticket Assigned: Marketing Deck',
        message: 'You were assigned a ticket.',
        link: '/my-tickets?ticket=TKT-2',
        type: 'ticket',
        is_read: false,
        created_at: '2026-10-14T10:00:00.000Z',
      },
      {
        id: 'payslip-notif-b',
        user_id: employeeB.id,
        message: 'Your salary slip for October 2026 is ready to view and download.',
        type: 'PAYSLIP_READY',
        is_read: false,
        created_at: '2026-10-15T10:00:00.000Z',
      },
    ]
    invalidateNotificationCache()
  })

  afterEach(() => {
    mockUser = null
    invalidateNotificationCache()
  })

  it('1. Mark All as Read -> simulated relogin keeps unreadCount === 0 and all types isRead: true', async () => {
    mockUser = employeeA
    const initial = await getUserNotificationsAction()
    expect(initial.notifications.length).toBe(5) // rulebook, holiday, announcement, ticket, PAYSLIP_READY
    expect(initial.unreadCount).toBe(5)

    const markRes = await markAllNotificationsAsReadAction()
    expect(markRes.success).toBe(true)
    expect(markRes.unreadCount).toBe(0)

    // Simulate logout -> relogin
    mockUser = null
    await invalidateNotificationCache(employeeA.id)
    mockUser = employeeA

    const afterRelogin = await getUserNotificationsAction()
    expect(afterRelogin.notifications.length).toBe(5)
    expect(afterRelogin.unreadCount).toBe(0)
    expect(afterRelogin.notifications.every((n) => n.isRead)).toBe(true)

    // Personal notifications table rows for Employee A are also marked is_read = true
    expect(
      mockNotificationsTable
        .filter((r) => r.user_id === employeeA.id)
        .every((r) => r.is_read)
    ).toBe(true)
  })

  it('2. Clear All Notifications -> simulated relogin keeps notifications: [] and unreadCount: 0 even with cleared_at guard', async () => {
    mockUser = employeeA
    const clearRes = await clearUserNotificationsAction()
    expect(clearRes.success).toBe(true)
    expect(clearRes.unreadCount).toBe(0)

    // Simulate logout -> relogin
    mockUser = null
    await invalidateNotificationCache(employeeA.id)
    mockUser = employeeA

    const afterRelogin = await getUserNotificationsAction()
    expect(afterRelogin.notifications).toEqual([])
    expect(afterRelogin.unreadCount).toBe(0)

    // Even if user_notification_state is wiped, user_notification_clears.cleared_at keeps them hidden
    mockDbNotificationState = mockDbNotificationState.filter((r) => r.user_id !== employeeA.id)
    const afterStateWipe = await getUserNotificationsAction()
    expect(afterStateWipe.notifications).toEqual([])
    expect(afterStateWipe.unreadCount).toBe(0)
  })

  it('3. Single Delete (deleteNotificationAction) -> simulated relogin stays deleted and excluded from unreadCount', async () => {
    mockUser = employeeA
    const before = await getUserNotificationsAction()
    expect(before.notifications.length).toBe(5)
    expect(before.unreadCount).toBe(5)

    const target = before.notifications.find((n) => n.type === 'PAYSLIP_READY')!
    const delRes = await deleteNotificationAction(target.id, target.rawId, target.type)
    expect(delRes.success).toBe(true)
    expect(delRes.unreadCount).toBe(4)

    // Simulate logout -> relogin
    mockUser = null
    await invalidateNotificationCache(employeeA.id)
    mockUser = employeeA

    const afterRelogin = await getUserNotificationsAction()
    expect(afterRelogin.notifications.length).toBe(4)
    expect(afterRelogin.unreadCount).toBe(4)
    expect(afterRelogin.notifications.some((n) => n.id === target.id)).toBe(false)
  })

  it('4. New announcement & payslip created AFTER cleared_at appear normally as unread', async () => {
    mockUser = employeeA
    await clearUserNotificationsAction()

    const cleared = await getUserNotificationsAction()
    expect(cleared.notifications.length).toBe(0)

    const futureTime = new Date(Date.now() + 60_000).toISOString()
    sharedAnnouncements.push({
      id: 'ann-uuid-002-new',
      title: 'Emergency Server Maintenance',
      message: 'Maintenance scheduled tonight at 11 PM.',
      target_audience: 'all',
      target_department: null,
      priority: 'high',
      status: 'published',
      created_by: 'admin-uuid-001',
      created_at: futureTime,
      published_at: futureTime,
      created_by_profile: { first_name: 'Admin', last_name: 'User' },
      announcement_reads: [],
    })
    mockNotificationsTable.push({
      id: 'payslip-notif-a-nov',
      user_id: employeeA.id,
      message: 'Your salary slip for November 2026 is ready to view and download.',
      type: 'PAYSLIP_READY',
      is_read: false,
      created_at: futureTime,
    })

    const afterNew = await getUserNotificationsAction()
    expect(afterNew.notifications.length).toBe(2)
    expect(afterNew.unreadCount).toBe(2)
    expect(afterNew.notifications.every((n) => !n.isRead)).toBe(true)
  })

  it('5. Per-user isolation: Employee A reading, deleting, or clearing never affects Employee B', async () => {
    // Employee A marks all read, deletes one, then clears all
    mockUser = employeeA
    const listA = await getUserNotificationsAction()
    await markNotificationAsReadAction(listA.notifications[0].id, listA.notifications[0].rawId, listA.notifications[0].type)
    await markAllNotificationsAsReadAction()
    await clearUserNotificationsAction()

    const finalA = await getUserNotificationsAction()
    expect(finalA.notifications.length).toBe(0)
    expect(finalA.unreadCount).toBe(0)

    // Employee B still has all 5 unread notifications
    mockUser = employeeB
    const resB = await getUserNotificationsAction()
    expect(resB.notifications.length).toBe(5)
    expect(resB.unreadCount).toBe(5)
    expect(resB.notifications.every((n) => !n.isRead)).toBe(true)
  })

  it('6. Unauthorized requests are rejected cleanly', async () => {
    mockUser = null
    const [clearRes, markAllRes, delRes, markOneRes] = await Promise.all([
      clearUserNotificationsAction(),
      markAllNotificationsAsReadAction(),
      deleteNotificationAction('ann_1'),
      markNotificationAsReadAction('ann_1', '1', 'announcement'),
    ])

    expect(clearRes.success).toBe(false)
    expect(markAllRes.success).toBe(false)
    expect(delRes.success).toBe(false)
    expect(markOneRes.success).toBe(false)
  })

  it('7. Unmigrated DB tables (PGRST205): Mark All Read, Single Delete, and Clear All still persist via auth app_metadata', async () => {
    simulateMissingNotificationTables = true
    mockUser = employeeA

    const initial = await getUserNotificationsAction()
    expect(initial.notifications.length).toBe(5)
    expect(initial.unreadCount).toBe(5)

    // Mark all read persists across relogin
    const markRes = await markAllNotificationsAsReadAction()
    expect(markRes.success).toBe(true)
    expect(markRes.unreadCount).toBe(0)

    const afterMark = await getUserNotificationsAction()
    expect(afterMark.notifications.length).toBe(5)
    expect(afterMark.unreadCount).toBe(0)
    expect(afterMark.notifications.every((n) => n.isRead)).toBe(true)

    // Single delete persists across relogin
    const target = afterMark.notifications[0]
    const delRes = await deleteNotificationAction(target.id, target.rawId, target.type)
    expect(delRes.success).toBe(true)

    const afterDelete = await getUserNotificationsAction()
    expect(afterDelete.notifications.length).toBe(4)
    expect(afterDelete.notifications.some((n) => n.id === target.id)).toBe(false)

    // Clear all persists across relogin
    const clearRes = await clearUserNotificationsAction()
    expect(clearRes.success).toBe(true)
    expect(clearRes.unreadCount).toBe(0)

    const afterClear = await getUserNotificationsAction()
    expect(afterClear.notifications).toEqual([])
    expect(afterClear.unreadCount).toBe(0)

    // Employee B remains completely unaffected
    mockUser = employeeB
    const resB = await getUserNotificationsAction()
    expect(resB.notifications.length).toBe(5)
    expect(resB.unreadCount).toBe(5)
  })
})
