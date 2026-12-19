import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import fs from 'fs'
import path from 'path'

const TEST_STORE_FILE = 'test_reminders_store.json'
process.env.REMINDERS_STORE_PATH = TEST_STORE_FILE

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

const mockCurrentUser = vi.fn()
vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => mockCurrentUser(),
}))

const { mockRemindersSupabase } = vi.hoisted(() => ({
  mockRemindersSupabase: async () => ({
  from: () => {
    const missingTableResult = {
      data: null,
      error: { code: '42P01', message: 'relation "public.reminders" does not exist' },
    }
    const chain: any = {
      select: () => chain,
      insert: () => chain,
      update: () => chain,
      delete: () => chain,
      eq: () => chain,
      order: () => Promise.resolve(missingTableResult),
      single: () => Promise.resolve(missingTableResult),
      then: (resolve: any) => resolve(missingTableResult),
    }
    return chain
  },
})
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: mockRemindersSupabase,
  createAdminClient: mockRemindersSupabase,
}))

import {
  acknowledgeReminderAction,
  createReminderAction,
  deleteReminderAction,
  getRemindersAction,
  getRemindersBadgeAndDueAction,
  snoozeReminderAction,
  updateReminderAction,
} from '@/lib/actions/reminders'

const ADMIN_USER = { id: 'admin-1', role: 'Admin', email: 'admin@test.com' }
const HR_USER = { id: 'hr-1', role: 'HR', email: 'hr@test.com' }
const EMP_USER = { id: 'emp-1', role: 'Employee', email: 'emp@test.com' }

const STORE_PATH = path.join(process.cwd(), 'scratch', TEST_STORE_FILE)

function cleanStore() {
  if (fs.existsSync(STORE_PATH)) {
    fs.unlinkSync(STORE_PATH)
  }
}

describe('Reminders Actions', () => {
  beforeEach(() => {
    cleanStore()
    mockCurrentUser.mockReset()
  })

  afterAll(() => {
    cleanStore()
  })

  it('allows Admin, HR, and Employee to create and view their own reminders with strict isolation', async () => {
    mockCurrentUser.mockResolvedValue(ADMIN_USER)
    const rAdmin = await createReminderAction({
      subject: 'Admin quarterly review',
      remind_date: '2026-12-01',
      remind_time: '10:00',
      total_count: 1,
    })
    expect(rAdmin.success).toBe(true)

    mockCurrentUser.mockResolvedValue(HR_USER)
    const rHr = await createReminderAction({
      subject: 'HR onboarding call',
      remind_date: '2026-12-01',
      remind_time: '11:00',
      total_count: 2,
      interval_minutes: 15,
    })
    expect(rHr.success).toBe(true)

    mockCurrentUser.mockResolvedValue(EMP_USER)
    const rEmp = await createReminderAction({
      subject: 'Submit EOD report',
      remind_date: '2026-12-01',
      remind_time: '18:00',
      total_count: 3,
      interval_minutes: 5,
    })
    expect(rEmp.success).toBe(true)

    // Employee sees only their own reminder
    const empList = await getRemindersAction()
    expect(empList.success).toBe(true)
    expect(empList.data).toHaveLength(1)
    expect(empList.data![0].subject).toBe('Submit EOD report')

    // Employee cannot update or delete Admin's reminder
    const unauthorizedUpdate = await updateReminderAction(rAdmin.data!.id, { subject: 'Hacked' })
    expect(unauthorizedUpdate.success).toBe(false)
  })

  it('handles repeat count lifecycle: acknowledge schedules next until final occurrence completes', async () => {
    mockCurrentUser.mockResolvedValue(EMP_USER)
    const created = await createReminderAction({
      subject: 'Check deployment',
      remind_date: '2026-12-01',
      remind_time: '00:01', // in the past -> immediately due
      total_count: 3,
      interval_minutes: 10,
    })
    expect(created.success).toBe(true)
    const id = created.data!.id

    // Due check should detect it
    const dueCheck1 = await getRemindersBadgeAndDueAction()
    expect(dueCheck1.success).toBe(true)
    expect(dueCheck1.data!.badge.hasActiveDot).toBe(true)
    expect(dueCheck1.data!.badge.hasDueReminder).toBe(true)
    expect(dueCheck1.data!.dueReminders).toHaveLength(1)

    // 1st acknowledge
    const ack1 = await acknowledgeReminderAction(id)
    expect(ack1.success).toBe(true)
    expect(ack1.data!.triggered_count).toBe(1)
    expect(ack1.data!.status).toBe('Active')
    expect(new Date(ack1.data!.next_trigger_at).getTime()).toBeGreaterThan(Date.now() + 8 * 60_000)

    // 2nd acknowledge
    const ack2 = await acknowledgeReminderAction(id)
    expect(ack2.success).toBe(true)
    expect(ack2.data!.triggered_count).toBe(2)
    expect(ack2.data!.status).toBe('Active')

    // 3rd (final) acknowledge -> Completed
    const ack3 = await acknowledgeReminderAction(id)
    expect(ack3.success).toBe(true)
    expect(ack3.data!.triggered_count).toBe(3)
    expect(ack3.data!.status).toBe('Completed')
    expect(ack3.data!.completed_at).toBeTruthy()

    // Badge dot should now be cleared
    const dueCheckFinal = await getRemindersBadgeAndDueAction()
    expect(dueCheckFinal.data!.badge.hasActiveDot).toBe(false)
    expect(dueCheckFinal.data!.badge.hasDueReminder).toBe(false)
  })

  it('snoozes a due reminder without consuming repeat count and allows deletion', async () => {
    mockCurrentUser.mockResolvedValue(HR_USER)
    const created = await createReminderAction({
      subject: 'Interview panel',
      remind_date: '2026-12-01',
      remind_time: '00:01',
      total_count: 2,
      interval_minutes: 5,
    })
    const id = created.data!.id

    const snoozed = await snoozeReminderAction(id, 5)
    expect(snoozed.success).toBe(true)
    expect(snoozed.data!.triggered_count).toBe(0)
    expect(snoozed.data!.status).toBe('Active')
    expect(new Date(snoozed.data!.next_trigger_at).getTime()).toBeGreaterThan(Date.now() + 4 * 60_000)

    const deleted = await deleteReminderAction(id)
    expect(deleted.success).toBe(true)

    const list = await getRemindersAction()
    expect(list.data).toHaveLength(0)
  })
})
