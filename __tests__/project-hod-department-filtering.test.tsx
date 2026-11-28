import { describe, it, expect, beforeEach, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  HOD_ALLOWED_MEMBER_DEPARTMENTS,
  filterEmployeesForUser,
  getAllowedMemberDepartments,
  normalizeDepartmentKey,
} from '@/config/departments'

let mockCurrentUser: any = null

const mockProfilesList = [
  { id: '11111111-1111-4111-8111-111111111101', first_name: 'Aarav', last_name: 'Content', employee_id: 'EMP-101', role: 'Employee', department: 'Content', is_active: true, deactivated_at: null },
  { id: '11111111-1111-4111-8111-111111111102', first_name: 'Diya', last_name: 'SEO', employee_id: 'EMP-102', role: 'Employee', department: 'Content', is_active: true, deactivated_at: null },
  { id: '11111111-1111-4111-8111-111111111103', first_name: 'Kabir', last_name: 'Writer', employee_id: 'EMP-103', role: 'Employee', department: 'Content', is_active: true, deactivated_at: null },
  { id: '11111111-1111-4111-8111-111111111104', first_name: 'Meera', last_name: 'Designer', employee_id: 'EMP-104', role: 'Employee', department: 'Content', is_active: true, deactivated_at: null },
  { id: '22222222-2222-4222-8222-222222222201', first_name: 'Rohan', last_name: 'Fullstack', employee_id: 'EMP-201', role: 'Employee', department: 'Development', is_active: true, deactivated_at: null },
  { id: '22222222-2222-4222-8222-222222222202', first_name: 'Neha', last_name: 'Frontend', employee_id: 'EMP-202', role: 'Employee', department: 'Development', is_active: true, deactivated_at: null },
  { id: '22222222-2222-4222-8222-222222222203', first_name: 'Vikram', last_name: 'Backend', employee_id: 'EMP-203', role: 'Employee', department: 'Development', is_active: true, deactivated_at: null },
  { id: '33333333-3333-4333-8333-333333333301', first_name: 'Sana', last_name: 'Manager', employee_id: 'EMP-301', role: 'Manager', department: 'Management', is_active: true, deactivated_at: null },
]

const mockOnboardingList = [
  { id: 'onb-101', employee_id_number: 'EMP-101', first_name: 'Aarav', last_name: 'Content', department: 'Content', designation: 'Video Editor', employment_status: 'Active', profile_photo: null },
  { id: 'onb-102', employee_id_number: 'EMP-102', first_name: 'Diya', last_name: 'SEO', department: 'Content', designation: 'SEO Specialist', employment_status: 'Active', profile_photo: null },
  { id: 'onb-103', employee_id_number: 'EMP-103', first_name: 'Kabir', last_name: 'Writer', department: 'Content', designation: 'Content Writer', employment_status: 'Active', profile_photo: null },
  { id: 'onb-104', employee_id_number: 'EMP-104', first_name: 'Meera', last_name: 'Designer', department: 'Content', designation: 'Graphic Designer', employment_status: 'Active', profile_photo: null },
  { id: 'onb-201', employee_id_number: 'EMP-201', first_name: 'Rohan', last_name: 'Fullstack', department: 'Development', designation: 'Full-Stack Developer', employment_status: 'Active', profile_photo: null },
  { id: 'onb-202', employee_id_number: 'EMP-202', first_name: 'Neha', last_name: 'Frontend', department: 'Development', designation: 'Frontend Developer', employment_status: 'Active', profile_photo: null },
  { id: 'onb-203', employee_id_number: 'EMP-203', first_name: 'Vikram', last_name: 'Backend', department: 'Development', designation: 'Backend Developer', employment_status: 'Active', profile_photo: null },
  { id: 'onb-301', employee_id_number: 'EMP-301', first_name: 'Sana', last_name: 'Manager', department: 'Management', designation: 'HR', employment_status: 'Active', profile_photo: null },
]

let insertedProjects: any[] = []
let insertedProjectMembers: any[] = []

function buildQuery(table: string) {
  let rows: any[] = []
  if (table === 'profiles') rows = [...mockProfilesList]
  else if (table === 'employee_onboarding') rows = [...mockOnboardingList]
  else if (table === 'clients') rows = [{ id: 'client-1', name: 'Acme Corp', location: 'Mumbai' }]
  else if (table === 'projects') {
    rows = [
      { id: 'prj-existing-1', project_id_display: 'PRJ-001', name: 'Existing Project', project_manager_id: '11111111-1111-4111-8111-111111111101', created_by: '11111111-1111-4111-8111-111111111101', is_frozen: false },
    ]
  } else if (table === 'project_members') {
    rows = [
      { id: 'pm-1', project_id: 'prj-existing-1', user_id: '11111111-1111-4111-8111-111111111101', role: 'Project Manager' },
    ]
  }

  let filters: Array<(r: any) => boolean> = []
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
      if (table === 'projects') {
        const created = { id: `prj-${insertedProjects.length + 1}`, ...payload }
        insertedProjects.push(created)
        rows = [created]
      } else if (table === 'project_members') {
        const list = Array.isArray(payload) ? payload : [payload]
        insertedProjectMembers.push(...list)
      }
      return builder
    },
    update: () => builder,
    delete: () => builder,
    maybeSingle: async () => {
      const data = insertPayload ? rows[0] : applyFilters()[0] || null
      return { data, error: null }
    },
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
    getCurrentUser: vi.fn(async () => mockCurrentUser),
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

vi.mock('@/lib/actions/accounting-documents', () => ({
  syncProjectInvoices: vi.fn(async () => ({ success: true })),
}))

vi.mock('@/lib/utils/project-budgets-store', () => ({
  saveProjectBudget: vi.fn(),
  getProjectBudget: vi.fn(() => null),
  readProjectBudgetsStore: vi.fn(() => ({})),
  writeProjectBudgetsStore: vi.fn(),
}))

let capturedSelectorEmployees: any[] = []
vi.mock('@/components/tasks/TaskAssigneeSelector', () => ({
  TaskAssigneeSelector: (props: any) => {
    capturedSelectorEmployees = props.employees || []
    return <div data-testid="task-assignee-selector" data-count={capturedSelectorEmployees.length} />
  },
}))

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ open, children }: any) => (open ? <div data-testid="dialog">{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogClose: ({ children }: any) => <div>{children}</div>,
}))

import { getAssignableEmployees, invalidateAssignableEmployeesCache } from '@/lib/actions/team'
import {
  createProjectAction,
  updateProjectAction,
  assignProjectMembersAction,
} from '@/lib/actions/projects'
import { ProjectModal } from '@/components/projects/ProjectModal'

describe('HOD Department Filtering for Project Members', () => {
  beforeEach(async () => {
    insertedProjects = []
    insertedProjectMembers = []
    capturedSelectorEmployees = []
    await invalidateAssignableEmployeesCache()
  })

  describe('1. Config-driven Department Policy (config/departments.ts)', () => {
    it('maps Content and Development HODs to their respective allowed departments', () => {
      expect(HOD_ALLOWED_MEMBER_DEPARTMENTS.content).toEqual(['content'])
      expect(HOD_ALLOWED_MEMBER_DEPARTMENTS.development).toEqual(['development'])
      expect(normalizeDepartmentKey('Content Department')).toBe('content')
      expect(normalizeDepartmentKey('Developer Department')).toBe('development')
      expect(getAllowedMemberDepartments({ role: 'Employee', is_hod: true, department: 'Content' })).toEqual(['content'])
      expect(getAllowedMemberDepartments({ role: 'Employee', is_hod: true, department: 'Development' })).toEqual(['development'])
    })

    it('keeps Admin and Super Admin unrestricted (returns null)', () => {
      expect(getAllowedMemberDepartments({ role: 'Admin', is_hod: false, department: 'Management' })).toBeNull()
      expect(getAllowedMemberDepartments({ role: 'Admin', is_hod: true, department: 'Content' })).toBeNull()
      expect(getAllowedMemberDepartments({ role: 'Super Admin', is_hod: false, department: null })).toBeNull()
    })

    it('supports adding a new department dynamically via config', () => {
      ;(HOD_ALLOWED_MEMBER_DEPARTMENTS as Record<string, readonly string[]>).marketing = ['marketing', 'content']
      try {
        expect(getAllowedMemberDepartments({ role: 'Employee', is_hod: true, department: 'Marketing' })).toEqual([
          'marketing',
          'content',
        ])
        const sample = [
          { id: '1', department: 'Marketing' },
          { id: '2', department: 'Content' },
          { id: '3', department: 'Development' },
        ]
        expect(filterEmployeesForUser(sample, { role: 'Employee', is_hod: true, department: 'Marketing' }).map((e) => e.id)).toEqual([
          '1',
          '2',
        ])
      } finally {
        delete (HOD_ALLOWED_MEMBER_DEPARTMENTS as Record<string, readonly string[]>).marketing
      }
    })
  })

  describe('2. Backend Members/Users API (getAssignableEmployees)', () => {
    it('returns ONLY Content department employees for Content HOD, even after Admin warms cache', async () => {
      // Warm cache as Admin first
      mockCurrentUser = { id: 'admin-1', role: 'Admin', is_hod: false, department: 'Management' }
      const adminRes = await getAssignableEmployees()
      expect(adminRes.success).toBe(true)
      expect(adminRes.data).toHaveLength(8)

      // Now call as Content HOD
      mockCurrentUser = { id: 'hod-content', role: 'Employee', is_hod: true, department: 'Content' }
      const contentHodRes = await getAssignableEmployees()
      expect(contentHodRes.success).toBe(true)
      expect(contentHodRes.data).toHaveLength(4)
      expect(contentHodRes.data.every((e) => e.department === 'Content')).toBe(true)
      expect(contentHodRes.data.map((e) => e.designation)).toEqual([
        'Video Editor',
        'SEO Specialist',
        'Content Writer',
        'Graphic Designer',
      ])
    })

    it('returns ONLY Development department employees for Developer HOD', async () => {
      mockCurrentUser = { id: 'hod-dev', role: 'Employee', is_hod: true, department: 'Development' }
      const devHodRes = await getAssignableEmployees()
      expect(devHodRes.success).toBe(true)
      expect(devHodRes.data).toHaveLength(3)
      expect(devHodRes.data.every((e) => e.department === 'Development')).toBe(true)
      expect(devHodRes.data.map((e) => e.designation)).toEqual([
        'Full-Stack Developer',
        'Frontend Developer',
        'Backend Developer',
      ])
    })

    it('returns ALL employees for Super Admin', async () => {
      mockCurrentUser = { id: 'super-1', role: 'Super Admin', is_hod: false, department: null }
      const res = await getAssignableEmployees()
      expect(res.success).toBe(true)
      expect(res.data).toHaveLength(8)
    })
  })

  describe('3. Backend Project Creation & Member Assignment Enforcement', () => {
    it('rejects (403) project creation when Content HOD passes a Development member ID', async () => {
      mockCurrentUser = { id: 'hod-content', role: 'Employee', is_hod: true, department: 'Content' }

      const res = await createProjectAction({
        name: 'Content Campaign X',
        client_id: 'client-1',
        services: ['SEO'],
        project_manager_id: '11111111-1111-4111-8111-111111111101',
        team_members: [
          '11111111-1111-4111-8111-111111111101', // Content
          '22222222-2222-4222-8222-222222222201', // Development -> disallowed
        ],
      })

      expect(res.success).toBe(false)
      expect(res.statusCode).toBe(403)
      expect(res.error).toMatch(/outside your department/i)
      expect(res.error).toContain('Rohan Fullstack')
      expect(insertedProjects).toHaveLength(0)
    })

    it('rejects (403) project creation when Developer HOD passes a Content member ID as PM or member', async () => {
      mockCurrentUser = { id: 'hod-dev', role: 'Employee', is_hod: true, department: 'Development' }

      const res = await createProjectAction({
        name: 'ERP Portal',
        client_id: 'client-1',
        services: ['Business Website'],
        project_manager_id: '11111111-1111-4111-8111-111111111102', // Content -> disallowed
        team_members: ['11111111-1111-4111-8111-111111111102'],
      })

      expect(res.success).toBe(false)
      expect(res.statusCode).toBe(403)
      expect(insertedProjects).toHaveLength(0)
    })

    it('allows Content HOD to create project with only Content members', async () => {
      mockCurrentUser = { id: 'hod-content', role: 'Employee', is_hod: true, department: 'Content' }

      const res = await createProjectAction({
        name: 'Brand Shoot',
        client_id: 'client-1',
        services: ['Photoshoot', 'SEO'],
        project_manager_id: '11111111-1111-4111-8111-111111111101',
        team_members: [
          '11111111-1111-4111-8111-111111111101',
          '11111111-1111-4111-8111-111111111102',
        ],
      })

      expect(res.success).toBe(true)
      expect(insertedProjects).toHaveLength(1)
    })

    it('allows Admin to create project with members from any department', async () => {
      mockCurrentUser = { id: 'admin-1', role: 'Admin', is_hod: false, department: 'Management' }

      const res = await createProjectAction({
        name: 'Cross-Department Launch',
        client_id: 'client-1',
        services: ['SEO', 'Business Website'],
        project_manager_id: '22222222-2222-4222-8222-222222222201',
        team_members: [
          '11111111-1111-4111-8111-111111111101',
          '22222222-2222-4222-8222-222222222201',
        ],
      })

      expect(res.success).toBe(true)
      expect(insertedProjects).toHaveLength(1)
    })

    it('rejects (403) adding out-of-department member via updateProjectAction and assignProjectMembersAction for HOD', async () => {
      mockCurrentUser = { id: 'hod-content', role: 'Employee', is_hod: true, department: 'Content' }

      const updateRes = await updateProjectAction({
        id: 'prj-existing-1',
        team_members: [
          '11111111-1111-4111-8111-111111111101',
          '22222222-2222-4222-8222-222222222202', // Development
        ],
      })
      expect(updateRes.success).toBe(false)
      expect(updateRes.statusCode).toBe(403)

      const assignRes = await assignProjectMembersAction(
        'prj-existing-1',
        [
          '11111111-1111-4111-8111-111111111101',
          '22222222-2222-4222-8222-222222222202',
        ],
        '11111111-1111-4111-8111-111111111101'
      )
      expect(assignRes.success).toBe(false)
      expect(assignRes.statusCode).toBe(403)
    })
  })

  describe('4. Create New Project Modal Picker Filtering', () => {
    const allEmployees = mockProfilesList.map((p, idx) => ({
      id: p.id,
      name: `${p.first_name} ${p.last_name}`,
      employee_id: p.employee_id,
      department: mockOnboardingList[idx].department,
      designation: mockOnboardingList[idx].designation,
      profile_photo: null,
      employment_status: 'Active',
    }))

    it('passes ONLY Content department employees to the Project Members picker for Content HOD', () => {
      renderToStaticMarkup(
        <ProjectModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          clients={[{ id: 'client-1', client_id_display: 'CL-001', name: 'Acme', location: 'Mumbai', created_at: '' }]}
          employees={allEmployees}
          currentUserId="hod-content"
          currentUserRole="Employee"
          isCurrentUserHod={true}
          currentUserDepartment="Content"
        />
      )

      expect(capturedSelectorEmployees).toHaveLength(4)
      expect(capturedSelectorEmployees.every((e) => e.department === 'Content')).toBe(true)
    })

    it('passes ONLY Development department employees to the Project Members picker for Developer HOD', () => {
      renderToStaticMarkup(
        <ProjectModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          clients={[{ id: 'client-1', client_id_display: 'CL-001', name: 'Acme', location: 'Mumbai', created_at: '' }]}
          employees={allEmployees}
          currentUserId="hod-dev"
          currentUserRole="Employee"
          isCurrentUserHod={true}
          currentUserDepartment="Development"
        />
      )

      expect(capturedSelectorEmployees).toHaveLength(3)
      expect(capturedSelectorEmployees.every((e) => e.department === 'Development')).toBe(true)
    })

    it('requires Admin and Super Admin to pick services before listing department employees in Create Project modal', () => {
      renderToStaticMarkup(
        <ProjectModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          clients={[{ id: 'client-1', client_id_display: 'CL-001', name: 'Acme', location: 'Mumbai', created_at: '' }]}
          employees={allEmployees}
          currentUserId="admin-1"
          currentUserRole="Admin"
          isCurrentUserHod={false}
          currentUserDepartment="Management"
        />
      )

      expect(capturedSelectorEmployees).toHaveLength(0)

      capturedSelectorEmployees = []
      renderToStaticMarkup(
        <ProjectModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          clients={[{ id: 'client-1', client_id_display: 'CL-001', name: 'Acme', location: 'Mumbai', created_at: '' }]}
          employees={allEmployees}
          currentUserId="super-1"
          currentUserRole="Super Admin"
          isCurrentUserHod={false}
          currentUserDepartment={null}
        />
      )

      expect(capturedSelectorEmployees).toHaveLength(0)
    })
  })
})
