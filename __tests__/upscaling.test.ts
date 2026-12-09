import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

const mockCurrentUser = vi.fn()
vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => mockCurrentUser(),
}))

// In-memory mock store for Supabase tables
const db = {
  upscaling_items: [] as any[],
  upscaling_time_logs: [] as any[],
  upscaling_checklist_items: [] as any[],
  profiles: [
    { id: 'emp-1', role: 'Employee', employee_id: 'TSP-001', first_name: 'Alice', last_name: 'Dev' },
    { id: 'emp-2', role: 'Employee', employee_id: 'TSP-002', first_name: 'Bob', last_name: 'Design' },
    { id: 'mgr-1', role: 'Manager', employee_id: 'TSP-003', first_name: 'Carol', last_name: 'Lead' },
    { id: 'hr-1', role: 'HR', employee_id: 'TSP-004', first_name: 'Hannah', last_name: 'HR' },
    { id: 'admin-1', role: 'Admin', employee_id: 'TSP-005', first_name: 'Adam', last_name: 'Admin' },
  ] as any[],
  employee_onboarding: [
    { id: 'onb-emp-1', employee_id_number: 'TSP-001', first_name: 'Alice', last_name: 'Dev', email: 'alice@tsp.com', department: 'Development', designation: 'Frontend Dev', role: 'Employee', employment_status: 'Active', profile_photo: null },
    { id: 'onb-emp-2', employee_id_number: 'TSP-002', first_name: 'Bob', last_name: 'Design', email: 'bob@tsp.com', department: 'Design', designation: 'UI Designer', role: 'Employee', employment_status: 'Active', profile_photo: null },
    { id: 'onb-mgr-1', employee_id_number: 'TSP-003', first_name: 'Carol', last_name: 'Lead', email: 'carol@tsp.com', department: 'Development', designation: 'Tech Lead', role: 'Manager', employment_status: 'Active', profile_photo: null },
    { id: 'onb-hr-1', employee_id_number: 'TSP-004', first_name: 'Hannah', last_name: 'HR', email: 'hr@tsp.com', department: 'Management', designation: 'HR Manager', role: 'HR', employment_status: 'Active', profile_photo: null },
    { id: 'onb-admin-1', employee_id_number: 'TSP-005', first_name: 'Adam', last_name: 'Admin', email: 'admin@tsp.com', department: 'Management', designation: 'Director', role: 'Admin', employment_status: 'Active', profile_photo: null },
  ] as any[],
}

let idCounter = 1

function createQueryBuilder(table: keyof typeof db) {
  let filters: Array<(row: any) => boolean> = []
  let operation: 'select' | 'insert' | 'update' | 'delete' = 'select'
  let payload: any = null

  const applyFilters = (rows: any[]) => rows.filter((r) => filters.every((fn) => fn(r)))

  const execute = (): { data: any; error: any } => {
    const rows = db[table]
    if (operation === 'select') {
      return { data: applyFilters(rows).map((r) => ({ ...r })), error: null }
    }
    if (operation === 'insert') {
      const toInsert = Array.isArray(payload) ? payload : [payload]
      const inserted = toInsert.map((item) => ({
        id: item.id || `${table}-${idCounter++}`,
        hr_audit_status: 'Pending',
        hr_audit_note: null,
        hr_audited_by: null,
        hr_audited_at: null,
        admin_audit_status: 'Pending',
        admin_audit_note: null,
        admin_audited_by: null,
        admin_audited_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...item,
      }))
      rows.push(...inserted)
      return { data: inserted.map((r) => ({ ...r })), error: null }
    }
    if (operation === 'update') {
      const matched = applyFilters(rows)
      matched.forEach((r) => Object.assign(r, payload))
      return { data: matched.map((r) => ({ ...r })), error: null }
    }
    if (operation === 'delete') {
      const matched = new Set(applyFilters(rows))
      db[table] = rows.filter((r) => !matched.has(r))
      return { data: null, error: null }
    }
    return { data: [], error: null }
  }

  const builder: any = {
    select: () => builder,
    insert: (p: any) => {
      operation = 'insert'
      payload = p
      return builder
    },
    update: (p: any) => {
      operation = 'update'
      payload = p
      return builder
    },
    delete: () => {
      operation = 'delete'
      return builder
    },
    eq: (col: string, val: any) => {
      filters.push((r) => r[col] === val)
      return builder
    },
    in: (col: string, vals: any[]) => {
      filters.push((r) => Array.isArray(vals) && vals.includes(r[col]))
      return builder
    },
    order: () => builder,
    single: () => {
      const res = execute()
      return Promise.resolve({
        data: Array.isArray(res.data) ? res.data[0] || null : res.data,
        error: res.error,
      })
    },
    maybeSingle: () => {
      const res = execute()
      return Promise.resolve({
        data: Array.isArray(res.data) ? res.data[0] || null : res.data,
        error: res.error,
      })
    },
    then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject),
  }

  return builder
}

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: async () => ({
    from: (table: keyof typeof db) => createQueryBuilder(table),
  }),
}))

import { getISTDateParts, getUpscalingPlanningWindow } from '@/lib/utils/upscaling'
import { hasRouteAccess } from '@/config/rbac'
import {
  addUpscalingChecklistItemAction,
  auditUpscalingItemAction,
  createUpscalingItemAction,
  deleteUpscalingChecklistItemAction,
  deleteUpscalingItemAction,
  getMyUpscalingItemsAction,
  getOrganizationUpscalingAuditAction,
  toggleUpscalingChecklistItemAction,
  updateUpscalingChecklistItemAction,
  updateUpscalingProgressAction,
} from '@/lib/actions/upscaling'

const EMP1 = { id: 'emp-1', role: 'Employee', email: 'alice@tsp.com', onboarding_id: 'onb-emp-1' }
const EMP2 = { id: 'emp-2', role: 'Employee', email: 'bob@tsp.com', onboarding_id: 'onb-emp-2' }
const HR1 = { id: 'hr-1', role: 'HR', email: 'hr@tsp.com', onboarding_id: 'onb-hr-1' }
const ADMIN1 = { id: 'admin-1', role: 'Admin', email: 'admin@tsp.com', onboarding_id: 'onb-admin-1' }

describe('Upscaling Module', () => {
  beforeEach(() => {
    db.upscaling_items = []
    db.upscaling_time_logs = []
    db.upscaling_checklist_items = []
    idCounter = 1
    mockCurrentUser.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('RBAC route access', () => {
    it('grants /upscaling access to Employee, Manager, HR, and Admin', () => {
      expect(hasRouteAccess('Employee', '/upscaling')).toBe(true)
      expect(hasRouteAccess('Manager', '/upscaling')).toBe(true)
      expect(hasRouteAccess('HR', '/upscaling')).toBe(true)
      expect(hasRouteAccess('Admin', '/upscaling')).toBe(true)
    })
  })

  describe('IST First-Week Window Helper', () => {
    it('allows days 1–7 in IST and locks days 8–31 in IST (including UTC boundary)', () => {
      // 2026-12-07 23:59 IST = 2026-12-07T18:29:00Z -> Day 7 (open, 1 day left)
      const day7End = new Date('2026-12-07T18:29:00Z')
      expect(getISTDateParts(day7End)).toEqual({ year: 2026, month: 12, day: 7 })
      const w7 = getUpscalingPlanningWindow(2026, 12, day7End)
      expect(w7.isFirstWeekOpen).toBe(true)
      expect(w7.remainingDays).toBe(1)

      // 2026-12-08 00:00 IST = 2026-12-07T18:30:00Z -> Day 8 (closed)
      const day8Start = new Date('2026-12-07T18:30:00Z')
      expect(getISTDateParts(day8Start)).toEqual({ year: 2026, month: 12, day: 8 })
      const w8 = getUpscalingPlanningWindow(2026, 12, day8Start)
      expect(w8.isFirstWeekOpen).toBe(false)
      expect(w8.remainingDays).toBe(0)

      // Day 1 -> open with 7 days left
      const day1 = new Date('2026-12-01T06:00:00Z')
      const w1 = getUpscalingPlanningWindow(2026, 12, day1)
      expect(w1.isFirstWeekOpen).toBe(true)
      expect(w1.remainingDays).toBe(7)

      // Past month -> closed even during 1st-7th
      const wPast = getUpscalingPlanningWindow(2026, 11, day1)
      expect(wPast.isFirstWeekOpen).toBe(false)
      expect(wPast.isPastMonth).toBe(true)
      expect(wPast.isLastWeekAuditOpen).toBe(true)

      // Last week of December (Dec 25-31) -> audit window open
      const day25 = new Date('2026-12-25T10:00:00+05:30')
      const w25 = getUpscalingPlanningWindow(2026, 12, day25)
      expect(w25.isLastWeekAuditOpen).toBe(true)
      expect(w25.auditWindowStartDay).toBe(25)
      expect(w8.isLastWeekAuditOpen).toBe(false)
    })

    it('allows employees to add goals and update progress on any day of the month', async () => {
      vi.useFakeTimers()
      // Day 5 IST -> create succeeds
      vi.setSystemTime(new Date('2026-12-05T10:00:00+05:30'))
      mockCurrentUser.mockResolvedValue(EMP1)

      const created = await createUpscalingItemAction({
        title: 'Master React 19 Compiler',
        category: 'Frontend',
      })
      expect(created.success).toBe(true)
      expect(created.data?.title).toBe('Master React 19 Compiler')

      // Advance to Day 12 IST -> adding a new goal ALSO succeeds
      vi.setSystemTime(new Date('2026-12-12T10:00:00+05:30'))
      const midMonthGoal = await createUpscalingItemAction({
        title: 'Mid-Month Goal',
        category: 'Backend',
      })
      expect(midMonthGoal.success).toBe(true)
      expect(midMonthGoal.data?.title).toBe('Mid-Month Goal')

      // Updating progress on existing item on Day 12 succeeds
      const updated = await updateUpscalingProgressAction(created.data!.id, {
        progress_percent: 50,
        learning_notes: 'Completed compiler internals module',
      })
      expect(updated.success).toBe(true)
      expect(updated.data?.progress_percent).toBe(50)
      expect(updated.data?.status).toBe('In Progress')
    })
  })

  describe('Role Isolation & Audit Permissions', () => {
    it('isolates Employee data and enforces HR vs Admin audit boundaries', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-12-03T11:00:00+05:30'))

      // Employee 1 creates a topic
      mockCurrentUser.mockResolvedValue(EMP1)
      const emp1Item = await createUpscalingItemAction({
        title: 'TypeScript Generics Deep Dive',
        category: 'Frontend',
        estimated_hours: 5,
      })
      expect(emp1Item.success).toBe(true)

      // HR creates own topic
      mockCurrentUser.mockResolvedValue(HR1)
      const hrItem = await createUpscalingItemAction({
        title: 'HR Analytics & OKR Design',
        category: 'Management',
        estimated_hours: 4,
      })
      expect(hrItem.success).toBe(true)

      // Admin creates an internal topic
      mockCurrentUser.mockResolvedValue(ADMIN1)
      const adminItem = await createUpscalingItemAction({
        title: 'Executive Finance Modeling',
        category: 'Management',
        estimated_hours: 8,
      })
      expect(adminItem.success).toBe(true)

      // Employee 2 cannot update, delete, or audit Employee 1's item, nor access org audit
      mockCurrentUser.mockResolvedValue(EMP2)
      const emp2List = await getMyUpscalingItemsAction(2026, 12)
      expect(emp2List.data?.items).toHaveLength(0)

      const hijackUpdate = await updateUpscalingProgressAction(emp1Item.data!.id, {
        add_minutes: 30,
      })
      expect(hijackUpdate.success).toBe(false)

      const hijackDelete = await deleteUpscalingItemAction(emp1Item.data!.id)
      expect(hijackDelete.success).toBe(false)

      const empOrgAudit = await getOrganizationUpscalingAuditAction({ year: 2026, month: 12 })
      expect(empOrgAudit.success).toBe(false)

      // HR can see Employee & own items in org audit, but NEVER Admin's items
      mockCurrentUser.mockResolvedValue(HR1)
      const hrOrgAudit = await getOrganizationUpscalingAuditAction({ year: 2026, month: 12 })
      expect(hrOrgAudit.success).toBe(true)
      const hrVisibleUserIds = hrOrgAudit.data!.items.map((i) => i.user_id)
      expect(hrVisibleUserIds).toContain('emp-1')
      expect(hrVisibleUserIds).toContain('hr-1')
      expect(hrVisibleUserIds).not.toContain('admin-1')

      // HR can audit Employee 1's item
      const hrAuditEmp = await auditUpscalingItemAction(emp1Item.data!.id, {
        auditStatus: 'Verified',
        auditNote: 'Great progress!',
      })
      expect(hrAuditEmp.success).toBe(true)
      expect(hrAuditEmp.data?.hr_audit_status).toBe('Verified')
      expect(hrAuditEmp.data?.admin_audit_status).toBe('Pending')

      // HR CANNOT audit own HR item or Admin's item
      const hrSelfAudit = await auditUpscalingItemAction(hrItem.data!.id, {
        auditStatus: 'Verified',
      })
      expect(hrSelfAudit.success).toBe(false)

      const hrAuditAdmin = await auditUpscalingItemAction(adminItem.data!.id, {
        auditStatus: 'Verified',
      })
      expect(hrAuditAdmin.success).toBe(false)

      // Admin sees ALL items including HR's own item, and can audit HR's item
      mockCurrentUser.mockResolvedValue(ADMIN1)
      const adminOrgAudit = await getOrganizationUpscalingAuditAction({ year: 2026, month: 12 })
      expect(adminOrgAudit.success).toBe(true)
      const adminVisibleUserIds = adminOrgAudit.data!.items.map((i) => i.user_id)
      expect(adminVisibleUserIds).toContain('emp-1')
      expect(adminVisibleUserIds).toContain('hr-1')
      expect(adminVisibleUserIds).toContain('admin-1')

      // Admin audits HR's own Upscaling item
      const adminAuditHr = await auditUpscalingItemAction(hrItem.data!.id, {
        auditStatus: 'Verified',
        auditNote: 'Well aligned with Q4 HR goals',
      })
      expect(adminAuditHr.success).toBe(true)
      expect(adminAuditHr.data?.admin_audit_status).toBe('Verified')
      expect(adminAuditHr.data?.admin_audit_note).toBe('Well aligned with Q4 HR goals')

      // Admin audits Employee 1's item while preserving HR's audit fields
      const adminAuditEmp = await auditUpscalingItemAction(emp1Item.data!.id, {
        auditStatus: 'Verified',
        auditNote: 'Verified by Admin',
      })
      expect(adminAuditEmp.success).toBe(true)
      expect(adminAuditEmp.data?.admin_audit_status).toBe('Verified')
      expect(adminAuditEmp.data?.hr_audit_status).toBe('Verified')
      expect(adminAuditEmp.data?.hr_audit_note).toBe('Great progress!')
    })
  })

  describe('Date-Wise Learning Checklist', () => {
    it('allows owner to create, add, toggle, and delete checklist items while blocking HR and Admin from mutating another user checklist', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-12-09T10:00:00+05:30'))

      // Employee 1 creates a topic with initial date-wise checklist items
      mockCurrentUser.mockResolvedValue(EMP1)
      const created = await createUpscalingItemAction({
        title: 'Next.js App Router Mastery',
        category: 'Frontend',
        checklist: [
          { target_date: '2026-12-15', title: 'Complete Server Actions guide' },
          { target_date: '2026-12-10', title: 'Read App Router docs' },
        ],
      })
      expect(created.success).toBe(true)
      expect(created.data?.checklist).toHaveLength(2)
      // Sorted chronologically by target_date
      expect(created.data?.checklist?.[0].target_date).toBe('2026-12-10')
      expect(created.data?.checklist?.[1].target_date).toBe('2026-12-15')

      // Employee 1 adds another checklist item later and toggles the first one
      const added = await addUpscalingChecklistItemAction(created.data!.id, {
        target_date: '2026-12-20',
        title: 'Build sample project',
      })
      expect(added.success).toBe(true)

      const firstChecklistId = created.data!.checklist![0].id
      const toggled = await toggleUpscalingChecklistItemAction(firstChecklistId, true)
      expect(toggled.success).toBe(true)
      expect(toggled.data?.is_completed).toBe(true)
      expect(toggled.data?.completed_at).toBeTruthy()

      // HR CANNOT toggle, add, edit, or delete Employee 1's checklist
      mockCurrentUser.mockResolvedValue(HR1)
      const hrToggle = await toggleUpscalingChecklistItemAction(firstChecklistId, false)
      expect(hrToggle.success).toBe(false)
      expect(hrToggle.error).toContain('Only the topic owner')

      const hrAdd = await addUpscalingChecklistItemAction(created.data!.id, {
        target_date: '2026-12-22',
        title: 'HR injected task',
      })
      expect(hrAdd.success).toBe(false)

      const hrEdit = await updateUpscalingChecklistItemAction(firstChecklistId, {
        title: 'HR edited',
      })
      expect(hrEdit.success).toBe(false)

      const hrDelete = await deleteUpscalingChecklistItemAction(firstChecklistId)
      expect(hrDelete.success).toBe(false)

      // Admin CANNOT toggle, add, edit, or delete Employee 1's checklist
      mockCurrentUser.mockResolvedValue(ADMIN1)
      const adminToggle = await toggleUpscalingChecklistItemAction(firstChecklistId, false)
      expect(adminToggle.success).toBe(false)
      expect(adminToggle.error).toContain('Only the topic owner')

      const adminAdd = await addUpscalingChecklistItemAction(created.data!.id, {
        target_date: '2026-12-22',
        title: 'Admin injected task',
      })
      expect(adminAdd.success).toBe(false)

      const adminDelete = await deleteUpscalingChecklistItemAction(firstChecklistId)
      expect(adminDelete.success).toBe(false)

      // Audit queries return sorted checklist with accurate is_completed states
      const adminAudit = await getOrganizationUpscalingAuditAction({ year: 2026, month: 12 })
      expect(adminAudit.success).toBe(true)
      const auditedItem = adminAudit.data!.items.find((i) => i.id === created.data!.id)
      expect(auditedItem?.checklist).toHaveLength(3)
      expect(auditedItem?.checklist?.[0].is_completed).toBe(true)
      expect(auditedItem?.checklist?.[1].is_completed).toBe(false)
      expect(auditedItem?.checklist_completed).toBe(1)
      expect(auditedItem?.checklist_total).toBe(3)
    })
  })
})
