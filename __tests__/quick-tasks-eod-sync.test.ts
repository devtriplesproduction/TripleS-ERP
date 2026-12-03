import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  createQuickTasksAction,
  getQuickTasksAction,
  getQuickTasksBadgeCountAction,
  completeAndMoveQuickTaskToEODAction,
  getTodaySyncedQuickTasksForEODAction,
  markSyncedQuickTasksConsumedForEOD,
} from '@/lib/actions/quick-tasks'
import {
  getTodayISTDateString,
  normalizeQuickTaskForEOD,
  mergeSyncedQuickTasksIntoEODText,
} from '@/lib/utils/eod-quick-tasks'

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockImplementation(() =>
    Promise.resolve({
      get: vi.fn().mockReturnValue(undefined),
      set: vi.fn(),
      delete: vi.fn(),
    })
  ),
  headers: vi.fn().mockReturnValue(new Map()),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}))

const mockCurrentUser = vi.fn()
vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => mockCurrentUser(),
  requireAuth: () => {
    const user = mockCurrentUser()
    if (!user) throw new Error('Authentication required')
    return user
  },
}))

const { mockProfiles } = vi.hoisted(() => ({
  mockProfiles: [
    { id: 'admin-uuid-eod-1', first_name: 'Admin', last_name: 'User', role: 'Admin', is_active: true, deactivated_at: null },
    { id: 'emp-uuid-eod-a', first_name: 'Omkar', last_name: 'Sawant', role: 'Employee', is_active: true, deactivated_at: null },
    { id: 'emp-uuid-eod-b', first_name: 'Suraj', last_name: 'Mane', role: 'Employee', is_active: true, deactivated_at: null },
  ],
}))

function createChainableMock(table?: string): any {
  const p = Promise.resolve({
    data: null,
    error: { code: 'PGRST205', message: 'Table missing' },
    count: null,
  }) as any

  p.eq = () => createChainableMock(table)
  p.neq = () => createChainableMock(table)
  p.is = () => createChainableMock(table)
  p.in = (_field: string, values: any[]) => {
    if (table === 'profiles') {
      const matched = mockProfiles.filter((prof: any) => values.includes(prof.id))
      return Promise.resolve({ data: matched, error: null })
    }
    return Promise.resolve({ data: [], error: null })
  }
  p.or = () => createChainableMock(table)
  p.order = () => createChainableMock(table)
  p.limit = () => createChainableMock(table)
  p.select = () => createChainableMock(table)
  p.single = () => Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'Table missing' } })
  return p
}

vi.mock('@/lib/supabase/server', () => {
  const mockClient = {
    from: (table: string) => ({
      select: () => createChainableMock(table),
      insert: () => createChainableMock(table),
      update: () => createChainableMock(table),
      upsert: () => createChainableMock(table),
      delete: () => createChainableMock(table),
    }),
  }
  return {
    createClient: vi.fn().mockImplementation(async () => mockClient),
    createAdminClient: vi.fn().mockImplementation(async () => mockClient),
  }
})

const STORE_PATH = path.join(process.cwd(), 'scratch', 'quick_tasks_eod_sync_test_store.json')
const EOD_SYNC_STORE_PATH = path.join(process.cwd(), 'scratch', 'quick_tasks_eod_sync_test_store.eod_synced.json')
process.env.QUICK_TASKS_STORE_PATH = STORE_PATH

describe('Quick Tasks -> Today EOD Auto-Sync', () => {
  const adminUser = {
    id: 'admin-uuid-eod-1',
    email: 'admin@triples.com',
    role: 'Admin' as const,
    employee_id: null,
    employee_name: 'Admin User',
  }

  const employeeA = {
    id: 'emp-uuid-eod-a',
    email: 'omkar@triples.com',
    role: 'Employee' as const,
    employee_id: 'EMP-001',
    employee_name: 'Omkar Sawant',
  }

  const employeeB = {
    id: 'emp-uuid-eod-b',
    email: 'suraj@triples.com',
    role: 'Employee' as const,
    employee_id: 'EMP-002',
    employee_name: 'Suraj Mane',
  }

  beforeEach(() => {
    if (fs.existsSync(STORE_PATH)) fs.unlinkSync(STORE_PATH)
    if (fs.existsSync(EOD_SYNC_STORE_PATH)) fs.unlinkSync(EOD_SYNC_STORE_PATH)
    vi.clearAllMocks()
  })

  it('1. Completing a Quick Task removes it from active Quick Tasks & badge counts and syncs to assigned_to EOD for today IST', async () => {
    const todayIST = getTodayISTDateString()

    // Employee A creates a personal task with multiline text
    mockCurrentUser.mockResolvedValue(employeeA)
    const createdA = await createQuickTasksAction({
      description: 'Review PR #42\n  and deploy staging build',
    })
    expect(createdA.success).toBe(true)
    const taskAId = createdA.data![0].id

    // Admin assigns a task to Employee A
    mockCurrentUser.mockResolvedValue(adminUser)
    const assignedA = await createQuickTasksAction({
      description: 'Prepare client invoice sheet',
      assigned_to: [employeeA.id],
    })
    expect(assignedA.success).toBe(true)
    const assignedTaskId = assignedA.data![0].id

    // Before completion: Employee A has 2 pending tasks
    mockCurrentUser.mockResolvedValue(employeeA)
    const beforeList = await getQuickTasksAction({ status: 'All' })
    expect(beforeList.data?.length).toBe(2)
    const beforeBadge = await getQuickTasksBadgeCountAction()
    expect(beforeBadge.pendingCount).toBe(2)

    // Employee A completes personal task -> removed from Quick Tasks, synced to Employee A's EOD
    const syncRes1 = await completeAndMoveQuickTaskToEODAction(taskAId)
    expect(syncRes1.success).toBe(true)
    expect(syncRes1.data?.taskId).toBe(taskAId)
    expect(syncRes1.data?.employeeId).toBe(employeeA.id)
    expect(syncRes1.data?.reportDate).toBe(todayIST)
    expect(syncRes1.data?.taskText).toBe('Review PR #42 and deploy staging build')

    // Admin completes the assigned task for Employee A -> MUST sync to Employee A's EOD, NOT Admin's!
    mockCurrentUser.mockResolvedValue(adminUser)
    const syncRes2 = await completeAndMoveQuickTaskToEODAction(assignedTaskId)
    expect(syncRes2.success).toBe(true)
    expect(syncRes2.data?.employeeId).toBe(employeeA.id)
    expect(syncRes2.data?.taskText).toBe('Prepare client invoice sheet')

    // Quick Tasks Pending list & badge count for Employee A are now 0,
    // while Completed & All retain the completed tasks so the employee can keep or delete them
    mockCurrentUser.mockResolvedValue(employeeA)
    expect((await getQuickTasksAction({ status: 'Pending' })).data?.length).toBe(0)
    expect((await getQuickTasksAction({ status: 'Completed' })).data?.length).toBe(2)
    expect((await getQuickTasksAction({ status: 'All' })).data?.length).toBe(2)
    const afterBadge = await getQuickTasksBadgeCountAction()
    expect(afterBadge.pendingCount).toBe(0)
    expect(afterBadge.unreadAssignmentCount).toBe(0)

    // Admin has 0 synced EOD tasks
    mockCurrentUser.mockResolvedValue(adminUser)
    const adminSynced = await getTodaySyncedQuickTasksForEODAction(adminUser.id, todayIST)
    expect(adminSynced.success).toBe(true)
    expect(adminSynced.data).toEqual([])
  })

  it('2. Scopes synced EOD tasks per employee & date, preserves chronological order, and deduplicates on merge', async () => {
    const todayIST = getTodayISTDateString()

    // Employee A creates & completes two tasks
    mockCurrentUser.mockResolvedValue(employeeA)
    const t1 = await createQuickTasksAction({ description: 'First morning task' })
    const t2 = await createQuickTasksAction({ description: 'Second afternoon task' })

    await completeAndMoveQuickTaskToEODAction(t1.data![0].id)
    await new Promise((r) => setTimeout(r, 10))
    await completeAndMoveQuickTaskToEODAction(t2.data![0].id)

    // Employee B cannot read Employee A's synced tasks
    mockCurrentUser.mockResolvedValue(employeeB)
    const unauthorizedRes = await getTodaySyncedQuickTasksForEODAction(employeeA.id, todayIST)
    expect(unauthorizedRes.success).toBe(false)
    expect(unauthorizedRes.error).toContain('Unauthorized')

    // Employee B's own synced tasks are empty
    const empBSynced = await getTodaySyncedQuickTasksForEODAction(employeeB.id, todayIST)
    expect(empBSynced.success).toBe(true)
    expect(empBSynced.data).toEqual([])

    // Employee A gets both tasks in chronological order for todayIST
    mockCurrentUser.mockResolvedValue(employeeA)
    const empASynced = await getTodaySyncedQuickTasksForEODAction(employeeA.id, todayIST)
    expect(empASynced.success).toBe(true)
    expect(empASynced.data?.map((e) => e.task_text)).toEqual([
      'First morning task',
      'Second afternoon task',
    ])

    // Different date returns empty
    const otherDateRes = await getTodaySyncedQuickTasksForEODAction(employeeA.id, '2025-01-01')
    expect(otherDateRes.success).toBe(true)
    expect(otherDateRes.data).toEqual([])

    // Merge preserves manually typed lines and deduplicates case-insensitively
    const syncedLines = empASynced.data!.map((e) => e.task_text)
    const merged = mergeSyncedQuickTasksIntoEODText(
      'Manual standup notes\nfirst morning task',
      syncedLines
    )
    expect(merged).toBe('Manual standup notes\nfirst morning task\nSecond afternoon task')

    // Re-merging (e.g. page refresh / duplicate event) is idempotent
    const mergedAgain = mergeSyncedQuickTasksIntoEODText(merged, syncedLines)
    expect(mergedAgain).toBe(merged)

    // Marking consumed hides already-submitted tasks from unconsumed staging, while new ones still appear
    await markSyncedQuickTasksConsumedForEOD(employeeA.id, todayIST)
    const afterConsume = await getTodaySyncedQuickTasksForEODAction(employeeA.id, todayIST)
    expect(afterConsume.success).toBe(true)
    expect(afterConsume.data).toEqual([])

    const t3 = await createQuickTasksAction({ description: 'Late evening task' })
    await completeAndMoveQuickTaskToEODAction(t3.data![0].id)
    const afterLateTask = await getTodaySyncedQuickTasksForEODAction(employeeA.id, todayIST)
    expect(afterLateTask.data?.map((e) => e.task_text)).toEqual(['Late evening task'])
  })

  it('3. Normalizes multiline Quick Task descriptions into clean single-line EOD entries', () => {
    expect(normalizeQuickTaskForEOD('  Line one\r\n\nLine   two  ', 'Fallback')).toBe('Line one Line two')
    expect(normalizeQuickTaskForEOD(null, '  Only title\nline  ')).toBe('Only title line')
    expect(normalizeQuickTaskForEOD('   ', '')).toBe('')
  })
})
