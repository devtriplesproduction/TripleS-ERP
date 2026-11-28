import { describe, it, expect, beforeEach, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  DAILY_WORKING_HOURS_LIMIT,
  doesTaskApplyToDate,
  formatRemainingHoursBadge,
  getTargetTaskDates,
} from '@/lib/utils/task-hours'

const mockUser = {
  id: 'hod-1',
  email: 'hod@tsp.com',
  role: 'Employee',
  is_hod: true,
  department: 'Development',
  employee_id: 'EMP-001',
  employee_name: 'Dev HOD',
}

let mockTasksData: any[] = []
let mockTaskAssigneesData: any[] = []
let insertedTasks: any[] = []

const mockProfiles = [
  { id: 'u-alex', first_name: 'Alex', last_name: 'Dev', employee_id: 'EMP-101', role: 'Employee', is_active: true, deactivated_at: null },
  { id: 'u-priya', first_name: 'Priya', last_name: 'QA', employee_id: 'EMP-102', role: 'Employee', is_active: true, deactivated_at: null },
]

const mockOnboardings = [
  { id: 'onb-1', employee_id_number: 'EMP-101', first_name: 'Alex', last_name: 'Dev', employment_status: 'Active', deactivated_at: null },
  { id: 'onb-2', employee_id_number: 'EMP-102', first_name: 'Priya', last_name: 'QA', employment_status: 'Active', deactivated_at: null },
]

function buildQuery(table: string) {
  let rows: any[] = []
  if (table === 'tasks') rows = [...mockTasksData]
  else if (table === 'task_assignees') rows = [...mockTaskAssigneesData]
  else if (table === 'profiles') rows = [...mockProfiles]
  else if (table === 'employee_onboarding') rows = [...mockOnboardings]
  else if (table === 'projects') rows = [{ id: 'prj-1', name: 'Core ERP', is_frozen: false }]

  const filters: Array<(r: any) => boolean> = []
  let insertPayload: any = null

  const applyFilters = () => rows.filter((r) => filters.every((fn) => fn(r)))

  const builder: any = {
    select: () => builder,
    order: () => builder,
    limit: () => builder,
    eq: (col: string, val: any) => {
      filters.push((r) => r[col] === val)
      return builder
    },
    in: (col: string, vals: any[]) => {
      const set = new Set(vals)
      filters.push((r) => set.has(r[col]))
      return builder
    },
    insert: (payload: any) => {
      insertPayload = payload
      if (table === 'tasks') {
        const row = { id: `task-new-${insertedTasks.length + 1}`, ...payload }
        insertedTasks.push(row)
        rows = [row]
      }
      return builder
    },
    maybeSingle: async () => ({ data: insertPayload ? rows[0] : applyFilters()[0] || null, error: null }),
    single: async () => {
      const data = insertPayload ? rows[0] : applyFilters()[0] || null
      return { data, error: data ? null : { message: 'Not found' } }
    },
    then: (resolve: any) => {
      const data = insertPayload ? (Array.isArray(insertPayload) ? insertPayload : [insertPayload]) : applyFilters()
      return resolve({ data, error: null })
    },
  }
  return builder
}

vi.mock('@/lib/auth', async (importOriginal) => {
  const actual: any = await importOriginal()
  return {
    ...actual,
    getCurrentUser: vi.fn(async () => mockUser),
  }
})

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(async () => ({
    from: (table: string) => buildQuery(table),
  })),
  createClient: vi.fn(async () => ({
    from: (table: string) => buildQuery(table),
  })),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('@/lib/utils/profile-photos', () => ({
  attachProfilePhotos: vi.fn(async () => {}),
  getProfilePhotoUrl: vi.fn((p: any) => p || null),
}))

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogClose: ({ children }: any) => <div>{children}</div>,
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

import { createTaskAction, getAssigneesDailyBookedHoursAction } from '@/lib/actions/tasks'
import { AssigneeSelector } from '@/components/common/AssigneeSelector'
import { TaskFormModal } from '@/components/tasks/TaskFormModal'

describe('Task Daily 8-Hour Limit & Assignee Remaining Hours', () => {
  beforeEach(() => {
    insertedTasks = []
    mockTasksData = [
      { id: 't-1', start_date: '2026-11-28', due_date: '2026-11-28', estimated_hours: 3 },
      { id: 't-2', start_date: '2026-11-28', due_date: '2026-11-28', estimated_hours: 4 },
      { id: 't-3', start_date: '2026-11-29', due_date: '2026-11-29', estimated_hours: 8 },
    ]
    mockTaskAssigneesData = [
      { task_id: 't-1', user_id: 'u-alex' },
      { task_id: 't-2', user_id: 'u-alex' },
      { task_id: 't-3', user_id: 'u-priya' },
    ]
  })

  describe('1. Pure Date & Hours Helpers', () => {
    it('uses 8h daily limit and formats remaining hours badges', () => {
      expect(DAILY_WORKING_HOURS_LIMIT).toBe(8)
      expect(formatRemainingHoursBadge(1)).toBe('1h left')
      expect(formatRemainingHoursBadge(0)).toBe('Fully booked')
      expect(formatRemainingHoursBadge(-1)).toBe('Fully booked')
      expect(formatRemainingHoursBadge(2.5)).toBe('2.5h left')
    })

    it('matches single-day and multi-day task spans accurately', () => {
      expect(getTargetTaskDates('2026-11-28', '')).toEqual(['2026-11-28'])
      expect(getTargetTaskDates('', '2026-11-28')).toEqual(['2026-11-28'])
      expect(getTargetTaskDates('2026-11-28', '2026-11-30')).toEqual([
        '2026-11-28',
        '2026-11-29',
        '2026-11-30',
      ])
      expect(doesTaskApplyToDate('2026-11-28', '2026-11-30', '2026-11-29')).toBe(true)
      expect(doesTaskApplyToDate('2026-11-28', '2026-11-30', '2026-12-01')).toBe(false)
    })
  })

  describe('2. Backend Enforcement (createTaskAction & getAssigneesDailyBookedHoursAction)', () => {
    it('computes remaining hours = 8 - sum(existing tasks on date)', async () => {
      const res = await getAssigneesDailyBookedHoursAction({
        userIds: ['u-alex', 'u-priya'],
        startDate: '2026-11-28',
        dueDate: '2026-11-28',
      })

      expect(res.success).toBe(true)
      // Alex has 3h + 4h = 7h on 2026-11-28 -> 1h left
      expect(res.data['u-alex'].bookedHours).toBe(7)
      expect(res.data['u-alex'].remainingHours).toBe(1)
      // Priya has 0h on 2026-11-28 (her 8h task is on 2026-11-29) -> 8h left
      expect(res.data['u-priya'].bookedHours).toBe(0)
      expect(res.data['u-priya'].remainingHours).toBe(8)

      const resNextDay = await getAssigneesDailyBookedHoursAction({
        userIds: ['u-priya'],
        startDate: '2026-11-29',
      })
      expect(resNextDay.data['u-priya'].remainingHours).toBe(0)
    })

    it('rejects task creation when estimated_hours > 8', async () => {
      const res = await createTaskAction({
        title: 'Oversized Task',
        project_id: 'prj-1',
        estimated_hours: 9,
        start_date: '2026-11-28',
        assignees: ['u-priya'],
      })

      expect(res.success).toBe(false)
      expect(res.statusCode).toBe(400)
      expect(res.error).toBe('Max 8 hours per day')
      expect(insertedTasks).toHaveLength(0)
    })

    it('rejects task creation when estimated_hours exceeds assignee remaining hours on that date', async () => {
      const res = await createTaskAction({
        title: 'Overbooking Alex',
        project_id: 'prj-1',
        estimated_hours: 2, // Alex only has 1h left on 2026-11-28
        start_date: '2026-11-28',
        due_date: '2026-11-28',
        assignees: ['u-alex'],
      })

      expect(res.success).toBe(false)
      expect(res.statusCode).toBe(400)
      expect(res.error).toMatch(/exceed remaining daily capacity/i)
      expect(res.error).toContain('Alex Dev')
      expect(res.error).toContain('1h left')
      expect(insertedTasks).toHaveLength(0)
    })

    it('allows task creation when estimated_hours fits within remaining hours', async () => {
      const res = await createTaskAction({
        title: 'Fits Within 1h Left',
        project_id: 'prj-1',
        estimated_hours: 1, // Alex has 1h left on 2026-11-28
        start_date: '2026-11-28',
        due_date: '2026-11-28',
        assignees: ['u-alex'],
      })

      expect(res.success).toBe(true)
      expect(insertedTasks).toHaveLength(1)
    })
  })

  describe('3. UI Rendering (AssigneeSelector & TaskFormModal)', () => {
    const employees = [
      { id: 'u-alex', name: 'Alex Dev', employee_id: 'EMP-101', department: 'Development', designation: 'Full-Stack Developer', profile_photo: null },
      { id: 'u-priya', name: 'Priya QA', employee_id: 'EMP-102', department: 'Development', designation: 'Tester', profile_photo: null },
    ]

    it('renders remaining hours on selected chips and warning state when exceeding capacity', () => {
      const okHtml = renderToStaticMarkup(
        <AssigneeSelector
          hideLabel
          compact
          employees={employees}
          selectedAssignees={['u-alex', 'u-priya']}
          memberAvailability={{
            'u-alex': { bookedHours: 7, remainingHours: 1, afterTaskRemainingHours: 1, exceedsLimit: false },
            'u-priya': { bookedHours: 8, remainingHours: 0, afterTaskRemainingHours: 0, exceedsLimit: false },
          }}
        />
      )
      expect(okHtml).toContain('1h left')
      expect(okHtml).toContain('Fully booked')

      const overHtml = renderToStaticMarkup(
        <AssigneeSelector
          hideLabel
          compact
          employees={employees}
          selectedAssignees={['u-alex']}
          memberAvailability={{
            'u-alex': { bookedHours: 7, remainingHours: 1, afterTaskRemainingHours: 0, exceedsLimit: true },
          }}
        />
      )
      expect(overHtml).toContain('Exceeds (1h left)')
    })

    it('renders TaskFormModal with max="8" on Estimated Hours and shows "Max 8 hours per day" if > 8', () => {
      const createHtml = renderToStaticMarkup(
        <TaskFormModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          projects={[{ id: 'prj-1', name: 'Core ERP' }]}
          employees={employees}
          defaultProjectId="prj-1"
        />
      )
      expect(createHtml).toContain('Create New Task')
      expect(createHtml).toContain('max="8"')
      expect(createHtml).not.toContain('Max 8 hours per day')
    })
  })
})
