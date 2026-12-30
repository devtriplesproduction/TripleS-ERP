import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  createQuickTasksAction,
  ensureTodayRecurringQuickTasks,
  getRecurringQuickTaskRulesAction,
  toggleRecurringQuickTaskRuleAction,
  deleteRecurringQuickTaskRuleAction,
  getDashboardDailyQuickTasksAction,
  completeAndMoveQuickTaskToEODAction,
  getQuickTasksAction,
  deleteQuickTaskAction,
} from '@/lib/actions/quick-tasks'
import { getTodayISTDateString } from '@/lib/utils/eod-quick-tasks'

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
    { id: 'admin-rec-1', first_name: 'Admin', last_name: 'User', role: 'Admin', is_active: true, deactivated_at: null },
    { id: 'hr-rec-2', first_name: 'HR', last_name: 'User', role: 'HR', is_active: true, deactivated_at: null },
    { id: 'emp-rec-a', first_name: 'Omkar', last_name: 'Sawant', role: 'Employee', is_active: true, deactivated_at: null },
    { id: 'emp-rec-b', first_name: 'Suraj', last_name: 'Mane', role: 'Employee', is_active: true, deactivated_at: null },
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
  p.maybeSingle = () => Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'Table missing' } })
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

const STORE_PATH = path.join(process.cwd(), 'scratch', 'quick_tasks_recurring_test_store.json')
const EOD_SYNC_STORE_PATH = path.join(process.cwd(), 'scratch', 'quick_tasks_recurring_test_store.eod_synced.json')
const RULES_STORE_PATH = path.join(process.cwd(), 'scratch', 'quick_tasks_recurring_test_store.recurring_rules.json')
process.env.QUICK_TASKS_STORE_PATH = STORE_PATH

describe('Daily Recurring Quick Tasks', () => {
  const adminUser = {
    id: 'admin-rec-1',
    email: 'admin@triples.com',
    role: 'Admin' as const,
    employee_id: null,
    employee_name: 'Admin User',
  }

  const hrUser = {
    id: 'hr-rec-2',
    email: 'hr@triples.com',
    role: 'HR' as const,
    employee_id: 'EMP-006',
    employee_name: 'HR User',
  }

  const employeeA = {
    id: 'emp-rec-a',
    email: 'omkar@triples.com',
    role: 'Employee' as const,
    employee_id: 'EMP-001',
    employee_name: 'Omkar Sawant',
  }

  const employeeB = {
    id: 'emp-rec-b',
    email: 'suraj@triples.com',
    role: 'Employee' as const,
    employee_id: 'EMP-002',
    employee_name: 'Suraj Mane',
  }

  beforeEach(() => {
    if (fs.existsSync(STORE_PATH)) fs.unlinkSync(STORE_PATH)
    if (fs.existsSync(EOD_SYNC_STORE_PATH)) fs.unlinkSync(EOD_SYNC_STORE_PATH)
    if (fs.existsSync(RULES_STORE_PATH)) fs.unlinkSync(RULES_STORE_PATH)
    vi.clearAllMocks()
  })

  it('1. Enforces Admin-only creation, listing, pausing/resuming, and deletion of recurring rules', async () => {
    // Employee cannot create recurring task
    mockCurrentUser.mockResolvedValue(employeeA)
    const empCreate = await createQuickTasksAction({
      description: 'Unauthorized recurring task',
      is_recurring: true,
    })
    expect(empCreate.success).toBe(false)
    expect(empCreate.error).toContain('Unauthorized')

    // HR cannot create recurring task
    mockCurrentUser.mockResolvedValue(hrUser)
    const hrCreate = await createQuickTasksAction({
      description: 'HR unauthorized recurring task',
      is_recurring: true,
    })
    expect(hrCreate.success).toBe(false)
    expect(hrCreate.error).toContain('Unauthorized')

    // Admin creates recurring task for Employee A
    mockCurrentUser.mockResolvedValue(adminUser)
    const adminCreate = await createQuickTasksAction({
      description: 'Check daily server health logs',
      assigned_to: [employeeA.id],
      is_recurring: true,
      schedule_type: 'daily',
    })
    expect(adminCreate.success).toBe(true)

    const rulesRes = await getRecurringQuickTaskRulesAction()
    expect(rulesRes.success).toBe(true)
    expect(rulesRes.data?.length).toBe(1)
    const ruleId = rulesRes.data![0].id

    // Non-admin cannot list, toggle, or delete rules
    mockCurrentUser.mockResolvedValue(employeeA)
    expect((await getRecurringQuickTaskRulesAction()).success).toBe(false)
    expect((await toggleRecurringQuickTaskRuleAction(ruleId, false)).success).toBe(false)
    expect((await deleteRecurringQuickTaskRuleAction(ruleId)).success).toBe(false)

    // Admin can pause, resume, and delete
    mockCurrentUser.mockResolvedValue(adminUser)
    const pauseRes = await toggleRecurringQuickTaskRuleAction(ruleId, false)
    expect(pauseRes.success).toBe(true)
    expect(pauseRes.data?.is_active).toBe(false)

    const resumeRes = await toggleRecurringQuickTaskRuleAction(ruleId, true)
    expect(resumeRes.success).toBe(true)
    expect(resumeRes.data?.is_active).toBe(true)

    const delRes = await deleteRecurringQuickTaskRuleAction(ruleId)
    expect(delRes.success).toBe(true)
    expect((await getRecurringQuickTaskRulesAction()).data?.length).toBe(0)
  })

  it('2. Materializes idempotently per IST day, skips mon_sat on Sunday, ignores paused rules, and generates fresh next-day instance', async () => {
    const todayIST = getTodayISTDateString()

    mockCurrentUser.mockResolvedValue(adminUser)
    await createQuickTasksAction({
      description: 'Daily backup verification',
      assigned_to: [employeeA.id],
      is_recurring: true,
      schedule_type: 'mon_sat',
    })

    const rules = (await getRecurringQuickTaskRulesAction()).data!
    const ruleId = rules[0].id

    // Calling ensureTodayRecurringQuickTasks repeatedly on a weekday never duplicates
    const weekday = '2026-12-08' // Tuesday
    const firstRun = await ensureTodayRecurringQuickTasks(employeeA.id, { dateOverride: weekday, force: true })
    expect(firstRun.createdCount).toBe(1)

    const secondRun = await ensureTodayRecurringQuickTasks(employeeA.id, { dateOverride: weekday, force: true })
    expect(secondRun.createdCount).toBe(0)

    // Sunday (2026-12-06) must be skipped for mon_sat
    const sundayRun = await ensureTodayRecurringQuickTasks(employeeA.id, { dateOverride: '2026-12-06', force: true })
    expect(sundayRun.createdCount).toBe(0)

    // Complete today's task (if todayIST materialized it) and verify re-running does NOT recreate today's task
    mockCurrentUser.mockResolvedValue(employeeA)
    const empTasks = (await getQuickTasksAction({ status: 'Pending' })).data || []
    const todayTask = empTasks.find((t) => t.recurring_rule_id === ruleId && t.occurrence_date === todayIST)
    if (todayTask) {
      const completeRes = await completeAndMoveQuickTaskToEODAction(todayTask.id)
      expect(completeRes.success).toBe(true)

      const rerunAfterComplete = await ensureTodayRecurringQuickTasks(employeeA.id, { dateOverride: todayIST, force: true })
      expect(rerunAfterComplete.createdCount).toBe(0)
    }

    // Next IST day generates a fresh Pending instance
    const nextDay = '2026-12-10' // Thursday
    const nextDayRun = await ensureTodayRecurringQuickTasks(employeeA.id, { dateOverride: nextDay, force: true })
    expect(nextDayRun.createdCount).toBe(1)

    // Paused rule does not materialize on future days
    mockCurrentUser.mockResolvedValue(adminUser)
    await toggleRecurringQuickTaskRuleAction(ruleId, false)
    const pausedDayRun = await ensureTodayRecurringQuickTasks(employeeA.id, { dateOverride: '2026-12-11', force: true })
    expect(pausedDayRun.createdCount).toBe(0)
  })

  it('3. Dashboard daily tasks query scopes strictly to signed-in user without leaking other employees tasks', async () => {
    // Admin assigns recurring task to Employee A only
    mockCurrentUser.mockResolvedValue(adminUser)
    await createQuickTasksAction({
      description: 'Employee A daily checklist',
      assigned_to: [employeeA.id],
      is_recurring: true,
      schedule_type: 'daily',
    })

    // Employee A sees it on their dashboard
    mockCurrentUser.mockResolvedValue(employeeA)
    const dashA = await getDashboardDailyQuickTasksAction(employeeA.id)
    expect(dashA.success).toBe(true)
    expect(dashA.data?.length).toBe(1)
    expect(dashA.data![0].assigned_to).toBe(employeeA.id)
    expect(dashA.data![0].is_recurring).toBe(true)

    // Employee B sees 0 tasks and cannot query Employee A's dashboard tasks
    mockCurrentUser.mockResolvedValue(employeeB)
    const dashB = await getDashboardDailyQuickTasksAction(employeeB.id)
    expect(dashB.success).toBe(true)
    expect(dashB.data).toEqual([])

    const crossRead = await getDashboardDailyQuickTasksAction(employeeA.id)
    expect(crossRead.success).toBe(false)
    expect(crossRead.error).toContain('Unauthorized')
  })

  it('4. Deleting today recurring task keeps it deleted on refresh, and uncompleted previous-day tasks do not stack as duplicates', async () => {
    const todayIST = getTodayISTDateString()

    // Admin creates a recurring task for Employee A
    mockCurrentUser.mockResolvedValue(adminUser)
    const created = await createQuickTasksAction({
      description: 'Updating Google Sheets for all clients',
      assigned_to: [employeeA.id],
      is_recurring: true,
      schedule_type: 'mon_sat',
    })
    expect(created.success).toBe(true)
    const taskId = created.data![0].id

    // Delete today's task
    const delRes = await deleteQuickTaskAction(taskId)
    expect(delRes.success).toBe(true)

    // Refreshing / re-running ensureTodayRecurringQuickTasks today must NOT recreate the deleted task
    await ensureTodayRecurringQuickTasks(employeeA.id, { dateOverride: todayIST, force: true })
    const afterDeleteList = await getQuickTasksAction({ status: 'Pending' })
    expect(afterDeleteList.data?.some((t) => t.id === taskId)).toBe(false)
    expect(afterDeleteList.data?.filter((t) => t.description === 'Updating Google Sheets for all clients').length).toBe(0)

    // Simulate next day materialization when an uncompleted previous-day Pending task exists
    const day1 = '2026-12-31'
    const day2 = '2027-01-01'
    // Reset last_generated_date via a fresh rule
    const created2 = await createQuickTasksAction({
      description: 'Daily sheet check',
      assigned_to: [employeeA.id],
      is_recurring: true,
      schedule_type: 'mon_sat',
    })
    const rule2Id = created2.data![0].recurring_rule_id!

    // Materialize day1, then day2 without completing day1 -> only 1 Pending card should remain
    await ensureTodayRecurringQuickTasks(employeeA.id, { dateOverride: day1, force: true })
    await ensureTodayRecurringQuickTasks(employeeA.id, { dateOverride: day2, force: true })

    const pendingAll = await getQuickTasksAction({ status: 'Pending' })
    const rule2Pending = pendingAll.data?.filter((t) => t.recurring_rule_id === rule2Id) || []
    expect(rule2Pending.length).toBe(1)
  })
})
