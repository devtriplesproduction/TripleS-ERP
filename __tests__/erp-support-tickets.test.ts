import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

const mockSendBulkNotifications = vi.fn().mockResolvedValue({
  totalRecipients: 0,
  sentCount: 0,
  failedCount: 0,
  errors: [],
})
vi.mock('@/lib/services/bulk-notification.service', () => ({
  sendBulkNotifications: (...args: any[]) => mockSendBulkNotifications(...args),
}))

const mockCurrentUser = vi.fn()
vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => mockCurrentUser(),
}))

const db = {
  erp_tickets: [] as any[],
  erp_ticket_comments: [] as any[],
  erp_ticket_activity: [] as any[],
  profiles: [
    { id: 'admin-1', role: 'Admin', employee_id: 'TSP-001', email: 'admin@tsp.com', first_name: 'Adam', last_name: 'Admin', is_hod: false, is_active: true },
    { id: 'dev-hod-1', role: 'Manager', employee_id: 'TSP-002', email: 'devhod@tsp.com', first_name: 'Dev', last_name: 'Lead', is_hod: true, is_active: true },
    { id: 'dev-1', role: 'Employee', employee_id: 'TSP-003', email: 'dev1@tsp.com', first_name: 'Alice', last_name: 'Coder', is_hod: false, is_active: true },
    { id: 'content-hod-1', role: 'Manager', employee_id: 'TSP-004', email: 'contenthod@tsp.com', first_name: 'Chris', last_name: 'Content', is_hod: true, is_active: true },
    { id: 'hr-1', role: 'HR', employee_id: 'TSP-005', email: 'hr@tsp.com', first_name: 'Hannah', last_name: 'HR', is_hod: false, is_active: true },
    { id: 'emp-1', role: 'Employee', employee_id: 'TSP-006', email: 'emp1@tsp.com', first_name: 'Bob', last_name: 'Staff', is_hod: false, is_active: true },
    { id: 'mgr-1', role: 'Manager', employee_id: 'TSP-007', email: 'mgr1@tsp.com', first_name: 'Maya', last_name: 'Manager', is_hod: false, is_active: true },
  ] as any[],
  employee_onboarding: [
    { employee_id_number: 'TSP-001', email: 'admin@tsp.com', first_name: 'Adam', last_name: 'Admin', department: 'Management', designation: 'Director', is_hod: false, employment_status: 'Active' },
    { employee_id_number: 'TSP-002', email: 'devhod@tsp.com', first_name: 'Dev', last_name: 'Lead', department: 'Development Department', designation: 'Engineering HOD', is_hod: true, employment_status: 'Active' },
    { employee_id_number: 'TSP-003', email: 'dev1@tsp.com', first_name: 'Alice', last_name: 'Coder', department: 'Development', designation: 'Full Stack Dev', is_hod: false, employment_status: 'Active' },
    { employee_id_number: 'TSP-004', email: 'contenthod@tsp.com', first_name: 'Chris', last_name: 'Content', department: 'Content', designation: 'Content HOD', is_hod: true, employment_status: 'Active' },
    { employee_id_number: 'TSP-005', email: 'hr@tsp.com', first_name: 'Hannah', last_name: 'HR', department: 'Management', designation: 'HR Manager', is_hod: false, employment_status: 'Active' },
    { employee_id_number: 'TSP-006', email: 'emp1@tsp.com', first_name: 'Bob', last_name: 'Staff', department: 'Content', designation: 'Editor', is_hod: false, employment_status: 'Active' },
    { employee_id_number: 'TSP-007', email: 'mgr1@tsp.com', first_name: 'Maya', last_name: 'Manager', department: 'Management', designation: 'Ops Manager', is_hod: false, employment_status: 'Active' },
  ] as any[],
}

let seq = 1
let idSeq = 1

function createQueryBuilder(table: keyof typeof db) {
  let filters: Array<(row: any) => boolean> = []
  let operation: 'select' | 'insert' | 'update' | 'delete' = 'select'
  let payload: any = null
  let orderBy: { col: string; asc: boolean } | null = null
  let singleMode: 'none' | 'single' | 'maybeSingle' = 'none'

  const execute = (): { data: any; error: any } => {
    const rows = db[table]
    if (operation === 'select') {
      let result = rows.filter((r) => filters.every((fn) => fn(r))).map((r) => ({ ...r }))
      if (orderBy) {
        const { col, asc } = orderBy
        result.sort((a, b) => {
          const av = String(a[col] || '')
          const bv = String(b[col] || '')
          return asc ? av.localeCompare(bv) : bv.localeCompare(av)
        })
      }
      if (singleMode === 'single') {
        return result[0]
          ? { data: result[0], error: null }
          : { data: null, error: { message: 'Not found' } }
      }
      if (singleMode === 'maybeSingle') {
        return { data: result[0] || null, error: null }
      }
      return { data: result, error: null }
    }

    if (operation === 'insert') {
      const items = Array.isArray(payload) ? payload : [payload]
      const now = new Date().toISOString()
      const inserted = items.map((item) => {
        const row: any = {
          id: item.id || `${table}-${idSeq++}`,
          created_at: now,
          updated_at: now,
          ...item,
        }
        if (table === 'erp_tickets' && !row.ticket_code) {
          row.ticket_code = `ERP-${String(seq++).padStart(4, '0')}`
        }
        rows.push(row)
        return { ...row }
      })
      if (singleMode === 'single' || singleMode === 'maybeSingle') {
        return { data: inserted[0] || null, error: null }
      }
      return { data: inserted, error: null }
    }

    if (operation === 'update') {
      const matched = rows.filter((r) => filters.every((fn) => fn(r)))
      const updated = matched.map((r) => {
        Object.assign(r, payload)
        return { ...r }
      })
      if (singleMode === 'single') {
        return updated[0]
          ? { data: updated[0], error: null }
          : { data: null, error: { message: 'Not found' } }
      }
      return { data: updated, error: null }
    }

    if (operation === 'delete') {
      const remaining = rows.filter((r) => !filters.every((fn) => fn(r)))
      const deleted = rows.filter((r) => filters.every((fn) => fn(r)))
      db[table] = remaining
      return { data: deleted, error: null }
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
      filters.push((r) => vals.includes(r[col]))
      return builder
    },
    or: (expr: string) => {
      // Handle `submitted_by.eq.X,assigned_to.eq.Y`
      const parts = expr.split(',').map((s) => s.trim())
      filters.push((r) =>
        parts.some((part) => {
          const [col, op, val] = part.split('.')
          if (op === 'eq') return String(r[col]) === val
          return false
        })
      )
      return builder
    },
    order: (col: string, opts?: { ascending?: boolean }) => {
      orderBy = { col, asc: opts?.ascending !== false }
      return builder
    },
    single: () => {
      singleMode = 'single'
      return Promise.resolve(execute())
    },
    maybeSingle: () => {
      singleMode = 'maybeSingle'
      return Promise.resolve(execute())
    },
    then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject),
  }

  return builder
}

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: async () => ({
    from: (table: keyof typeof db) => createQueryBuilder(table),
    storage: {
      from: () => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://example.com/shot.png' } }),
      }),
    },
  }),
}))

import {
  submitErpTicketAction,
  getErpTicketsAction,
  getErpTicketDetailAction,
  reviewFeatureRequestAction,
  assignErpTicketDeveloperAction,
  updateErpTicketStatusAction,
  addErpTicketCommentAction,
  deleteErpTicketAction,
} from '@/lib/actions/support-tickets'
import { hasRouteAccess } from '@/config/rbac'

const USERS = {
  admin: { id: 'admin-1', email: 'admin@tsp.com', role: 'Admin', employee_id: 'TSP-001', employee_name: 'Adam Admin', department: 'Management', is_hod: false },
  devHod: { id: 'dev-hod-1', email: 'devhod@tsp.com', role: 'Manager', employee_id: 'TSP-002', employee_name: 'Dev Lead', department: 'Development Department', is_hod: true },
  devMember: { id: 'dev-1', email: 'dev1@tsp.com', role: 'Employee', employee_id: 'TSP-003', employee_name: 'Alice Coder', department: 'Development', is_hod: false },
  contentHod: { id: 'content-hod-1', email: 'contenthod@tsp.com', role: 'Manager', employee_id: 'TSP-004', employee_name: 'Chris Content', department: 'Content', is_hod: true },
  hr: { id: 'hr-1', email: 'hr@tsp.com', role: 'HR', employee_id: 'TSP-005', employee_name: 'Hannah HR', department: 'Management', is_hod: false },
  employee: { id: 'emp-1', email: 'emp1@tsp.com', role: 'Employee', employee_id: 'TSP-006', employee_name: 'Bob Staff', department: 'Content', is_hod: false },
  manager: { id: 'mgr-1', email: 'mgr1@tsp.com', role: 'Manager', employee_id: 'TSP-007', employee_name: 'Maya Manager', department: 'Management', is_hod: false },
}

describe('ERP Support Tickets Module (Feature Requests & Bug Reports)', () => {
  beforeEach(() => {
    db.erp_tickets = []
    db.erp_ticket_comments = []
    db.erp_ticket_activity = []
    seq = 1
    idSeq = 1
    mockSendBulkNotifications.mockClear()
  })

  it('grants /support-tickets route access to all ERP roles without disturbing existing routes', () => {
    expect(hasRouteAccess('Admin', '/support-tickets')).toBe(true)
    expect(hasRouteAccess('HR', '/support-tickets')).toBe(true)
    expect(hasRouteAccess('Employee', '/support-tickets')).toBe(true)
    expect(hasRouteAccess('Manager', '/support-tickets')).toBe(true)
    expect(hasRouteAccess('Employee', '/my-tickets')).toBe(true)
  })

  it('allows Employee, HR, Content HOD, and Manager to submit both ticket types and only read their own', async () => {
    // Employee submits a Feature Request
    mockCurrentUser.mockResolvedValue(USERS.employee)
    const empFeature = await submitErpTicketAction({
      type: 'FEATURE_REQUEST',
      title: 'Add dark mode toggle in mobile menu',
      description: 'Allow users to switch themes directly from the drawer.',
      module_area: 'Dashboard',
      priority: 'MEDIUM',
    })
    expect(empFeature.success).toBe(true)
    expect(empFeature.data?.approval_status).toBe('PENDING_APPROVAL')
    expect(empFeature.data?.status).toBe('OPEN')
    expect(empFeature.data?.ticket_code).toMatch(/^ERP-\d{4}$/)

    // HR submits a Bug Report
    mockCurrentUser.mockResolvedValue(USERS.hr)
    const hrBug = await submitErpTicketAction({
      type: 'BUG_REPORT',
      title: 'Attendance CSV export omits weekends',
      description: 'Exported sheet skips Sunday rows during payroll check.',
      module_area: 'Attendance',
      priority: 'HIGH',
      severity: 'MAJOR',
    })
    expect(hrBug.success).toBe(true)
    expect(hrBug.data?.approval_status).toBe('NOT_REQUIRED')
    expect(hrBug.data?.status).toBe('OPEN')

    // Content HOD submits a Feature Request
    mockCurrentUser.mockResolvedValue(USERS.contentHod)
    const contentFeature = await submitErpTicketAction({
      type: 'FEATURE_REQUEST',
      title: 'Bulk caption templates',
      description: 'Save reusable social media caption templates in content module.',
      module_area: 'Projects',
      priority: 'LOW',
    })
    expect(contentFeature.success).toBe(true)

    // Manager submits a Bug Report
    mockCurrentUser.mockResolvedValue(USERS.manager)
    const mgrBug = await submitErpTicketAction({
      type: 'BUG_REPORT',
      title: 'Timer does not pause on logout',
      description: 'Running timer keeps counting after session ends.',
      module_area: 'Time Tracking',
      priority: 'HIGH',
      severity: 'BLOCKER',
    })
    expect(mgrBug.success).toBe(true)

    // Each non-admin / non-dev-HOD ONLY sees their own submitted ticket
    mockCurrentUser.mockResolvedValue(USERS.employee)
    const empList = await getErpTicketsAction()
    expect(empList.data?.tickets.map((t) => t.id)).toEqual([empFeature.data!.id])

    mockCurrentUser.mockResolvedValue(USERS.hr)
    const hrList = await getErpTicketsAction()
    expect(hrList.data?.tickets.map((t) => t.id)).toEqual([hrBug.data!.id])

    mockCurrentUser.mockResolvedValue(USERS.contentHod)
    const contentList = await getErpTicketsAction()
    expect(contentList.data?.tickets.map((t) => t.id)).toEqual([contentFeature.data!.id])

    // Direct detail fetch of another employee's ticket MUST be rejected with 403
    const denied = await getErpTicketDetailAction(empFeature.data!.id)
    expect(denied.success).toBe(false)
    expect(denied.status).toBe(403)
  })

  it('gives both Admin and Development HOD organization-wide visibility while hiding others from Content HOD', async () => {
    mockCurrentUser.mockResolvedValue(USERS.employee)
    await submitErpTicketAction({
      type: 'BUG_REPORT',
      title: 'Leave balance mismatch',
      description: 'Sick leave balance shows negative value after approval.',
      module_area: 'Leave',
      priority: 'HIGH',
      severity: 'MAJOR',
    })

    mockCurrentUser.mockResolvedValue(USERS.hr)
    await submitErpTicketAction({
      type: 'FEATURE_REQUEST',
      title: 'Automated payslip reminders',
      description: 'Notify staff automatically when payroll slips are published.',
      module_area: 'Payroll',
      priority: 'MEDIUM',
    })

    mockCurrentUser.mockResolvedValue(USERS.admin)
    const adminList = await getErpTicketsAction()
    expect(adminList.data?.tickets).toHaveLength(2)
    expect(adminList.data?.viewer.canViewAll).toBe(true)

    mockCurrentUser.mockResolvedValue(USERS.devHod)
    const devHodList = await getErpTicketsAction()
    expect(devHodList.data?.tickets).toHaveLength(2)
    expect(devHodList.data?.viewer.isDevHod).toBe(true)

    mockCurrentUser.mockResolvedValue(USERS.contentHod)
    const contentHodList = await getErpTicketsAction()
    expect(contentHodList.data?.tickets).toHaveLength(0)
    expect(contentHodList.data?.viewer.canViewAll).toBe(false)
  })

  it('strictly blocks Feature Request work and assignment until Admin approves, and denies approval to non-Admins', async () => {
    mockCurrentUser.mockResolvedValue(USERS.employee)
    const created = await submitErpTicketAction({
      type: 'FEATURE_REQUEST',
      title: 'Custom dashboard widgets',
      description: 'Let users pin and reorder KPI cards on the dashboard.',
      module_area: 'Dashboard',
      priority: 'HIGH',
    })
    const ticketId = created.data!.id

    // Development HOD tries to approve -> MUST receive 403
    mockCurrentUser.mockResolvedValue(USERS.devHod)
    const devHodApprove = await reviewFeatureRequestAction({ ticketId, decision: 'APPROVED' })
    expect(devHodApprove.success).toBe(false)
    expect(devHodApprove.status).toBe(403)

    // Employee tries to approve -> MUST receive 403
    mockCurrentUser.mockResolvedValue(USERS.employee)
    const empApprove = await reviewFeatureRequestAction({ ticketId, decision: 'APPROVED' })
    expect(empApprove.success).toBe(false)
    expect(empApprove.status).toBe(403)

    // Development HOD tries to assign a developer while PENDING_APPROVAL -> BLOCKED
    mockCurrentUser.mockResolvedValue(USERS.devHod)
    const assignBlocked = await assignErpTicketDeveloperAction({
      ticketId,
      developerId: USERS.devMember.id,
    })
    expect(assignBlocked.success).toBe(false)
    expect(assignBlocked.status).toBe(403)

    // Development HOD tries to move to IN_PROGRESS / RESOLVED while PENDING_APPROVAL -> BLOCKED
    const startBlocked = await updateErpTicketStatusAction({
      ticketId,
      status: 'IN_PROGRESS',
    })
    expect(startBlocked.success).toBe(false)
    expect(startBlocked.status).toBe(403)

    const resolveBlocked = await updateErpTicketStatusAction({
      ticketId,
      status: 'RESOLVED',
    })
    expect(resolveBlocked.success).toBe(false)
    expect(resolveBlocked.status).toBe(403)

    // Admin rejects -> work stays strictly locked
    mockCurrentUser.mockResolvedValue(USERS.admin)
    const rejected = await reviewFeatureRequestAction({
      ticketId,
      decision: 'REJECTED',
      note: 'Out of scope for this quarter.',
    })
    expect(rejected.success).toBe(true)
    expect(rejected.data?.approval_status).toBe('REJECTED')
    expect(rejected.data?.status).toBe('REJECTED')

    mockCurrentUser.mockResolvedValue(USERS.devHod)
    const workAfterReject = await updateErpTicketStatusAction({
      ticketId,
      status: 'IN_PROGRESS',
    })
    expect(workAfterReject.success).toBe(false)
    expect(workAfterReject.status).toBe(403)
  })

  it('allows Development HOD to assign a dev and complete a Feature Request once Admin approves', async () => {
    mockCurrentUser.mockResolvedValue(USERS.employee)
    const created = await submitErpTicketAction({
      type: 'FEATURE_REQUEST',
      title: 'Dark glass compact mode',
      description: 'Provide a compact table density preference in settings.',
      module_area: 'Dashboard',
      priority: 'MEDIUM',
    })
    const ticketId = created.data!.id

    // Admin approves
    mockCurrentUser.mockResolvedValue(USERS.admin)
    const approved = await reviewFeatureRequestAction({
      ticketId,
      decision: 'APPROVED',
      note: 'Approved for next sprint.',
    })
    expect(approved.success).toBe(true)
    expect(approved.data?.approval_status).toBe('APPROVED')

    // Assigning a non-Development member is rejected
    mockCurrentUser.mockResolvedValue(USERS.devHod)
    const badAssign = await assignErpTicketDeveloperAction({
      ticketId,
      developerId: USERS.employee.id,
    })
    expect(badAssign.success).toBe(false)
    expect(badAssign.status).toBe(400)

    // Assigning active Development member succeeds
    const goodAssign = await assignErpTicketDeveloperAction({
      ticketId,
      developerId: USERS.devMember.id,
    })
    expect(goodAssign.success).toBe(true)
    expect(goodAssign.data?.assigned_to).toBe(USERS.devMember.id)

    // Dev HOD moves to IN_PROGRESS
    const inProg = await updateErpTicketStatusAction({
      ticketId,
      status: 'IN_PROGRESS',
    })
    expect(inProg.success).toBe(true)
    expect(inProg.data?.status).toBe('IN_PROGRESS')

    // Assigned developer can view and mark RESOLVED
    mockCurrentUser.mockResolvedValue(USERS.devMember)
    const resolved = await updateErpTicketStatusAction({
      ticketId,
      status: 'RESOLVED',
      resolutionNote: 'Shipped compact mode toggle in Settings.',
    })
    expect(resolved.success).toBe(true)
    expect(resolved.data?.status).toBe('RESOLVED')
    expect(resolved.data?.resolution_note).toBe('Shipped compact mode toggle in Settings.')
  })

  it('allows Development HOD to triage, assign, progress, and resolve Bug Reports independently WITHOUT Admin approval', async () => {
    mockCurrentUser.mockResolvedValue(USERS.employee)
    const bug = await submitErpTicketAction({
      type: 'BUG_REPORT',
      title: 'Payroll tax rounding off by 1 rupee',
      description: 'Calculated TDS differs from payslip preview by ₹1.',
      module_area: 'Payroll',
      priority: 'HIGH',
      severity: 'MAJOR',
      steps_to_reproduce: '1. Open payroll 2. Compare preview vs PDF',
    })
    expect(bug.success).toBe(true)
    expect(bug.data?.approval_status).toBe('NOT_REQUIRED')
    const ticketId = bug.data!.id

    // Development HOD immediately triages, assigns, starts IN_PROGRESS, and resolves without any Admin action
    mockCurrentUser.mockResolvedValue(USERS.devHod)

    const assigned = await assignErpTicketDeveloperAction({
      ticketId,
      developerId: USERS.devMember.id,
    })
    expect(assigned.success).toBe(true)

    const inProgress = await updateErpTicketStatusAction({
      ticketId,
      status: 'IN_PROGRESS',
      priority: 'CRITICAL',
      severity: 'BLOCKER',
    })
    expect(inProgress.success).toBe(true)
    expect(inProgress.data?.status).toBe('IN_PROGRESS')
    expect(inProgress.data?.priority).toBe('CRITICAL')
    expect(inProgress.data?.severity).toBe('BLOCKER')

    const resolved = await updateErpTicketStatusAction({
      ticketId,
      status: 'RESOLVED',
      resolutionNote: 'Fixed rounding to match bank payout precision.',
    })
    expect(resolved.success).toBe(true)
    expect(resolved.data?.status).toBe('RESOLVED')
    expect(resolved.data?.resolved_by).toBe(USERS.devHod.id)

    // Submitter can comment on their ticket; unrelated employee cannot
    mockCurrentUser.mockResolvedValue(USERS.employee)
    const okComment = await addErpTicketCommentAction({
      ticketId,
      message: 'Verified fixed on staging, thank you!',
    })
    expect(okComment.success).toBe(true)

    mockCurrentUser.mockResolvedValue(USERS.contentHod)
    const blockedComment = await addErpTicketCommentAction({
      ticketId,
      message: 'Should not be allowed.',
    })
    expect(blockedComment.success).toBe(false)
    expect(blockedComment.status).toBe(403)
  })

  it('allows only Admin or the ticket submitter to delete a ticket', async () => {
    mockCurrentUser.mockResolvedValue(USERS.employee)
    const t1 = await submitErpTicketAction({
      type: 'BUG_REPORT',
      title: 'Minor typo in dashboard label',
      description: 'Misspelled label on the weekly overview card.',
      module_area: 'Dashboard',
      priority: 'LOW',
      severity: 'MINOR',
    })
    const t2 = await submitErpTicketAction({
      type: 'FEATURE_REQUEST',
      title: 'Export logs as PDF',
      description: 'Allow exporting filtered activity logs as PDF.',
      module_area: 'Projects',
      priority: 'LOW',
    })

    // Unrelated user & Dev HOD cannot delete someone else's ticket
    mockCurrentUser.mockResolvedValue(USERS.contentHod)
    const deniedOther = await deleteErpTicketAction(t1.data!.id)
    expect(deniedOther.success).toBe(false)
    expect(deniedOther.status).toBe(403)

    mockCurrentUser.mockResolvedValue(USERS.devHod)
    const deniedHod = await deleteErpTicketAction(t1.data!.id)
    expect(deniedHod.success).toBe(false)
    expect(deniedHod.status).toBe(403)

    // Submitter can delete their own ticket
    mockCurrentUser.mockResolvedValue(USERS.employee)
    const ownerDel = await deleteErpTicketAction(t1.data!.id)
    expect(ownerDel.success).toBe(true)

    // Admin can delete any ticket
    mockCurrentUser.mockResolvedValue(USERS.admin)
    const adminDel = await deleteErpTicketAction(t2.data!.id)
    expect(adminDel.success).toBe(true)
    expect(db.erp_tickets).toHaveLength(0)
  })
})
