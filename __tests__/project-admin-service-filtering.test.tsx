import { describe, it, expect, beforeEach, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  SERVICE_CATEGORY_TO_DEPARTMENTS,
  filterEmployeesByDepartments,
  getAllowedDepartmentsForServiceCategories,
} from '@/config/departments'
import {
  getAllowedDepartmentsForServices,
  pruneMembersForSelectedServices,
} from '@/lib/constants/project-services'

let mockCurrentUser: any = null

const mockProfilesList = [
  { id: '11111111-1111-4111-8111-111111111101', first_name: 'Aarav', last_name: 'Content', employee_id: 'EMP-101', role: 'Employee', department: 'Content', is_active: true, deactivated_at: null },
  { id: '11111111-1111-4111-8111-111111111102', first_name: 'Diya', last_name: 'SEO', employee_id: 'EMP-102', role: 'Employee', department: 'Content', is_active: true, deactivated_at: null },
  { id: '22222222-2222-4222-8222-222222222201', first_name: 'Rohan', last_name: 'Fullstack', employee_id: 'EMP-201', role: 'Employee', department: 'Development', is_active: true, deactivated_at: null },
  { id: '22222222-2222-4222-8222-222222222202', first_name: 'Neha', last_name: 'Frontend', employee_id: 'EMP-202', role: 'Employee', department: 'Development', is_active: true, deactivated_at: null },
  { id: '33333333-3333-4333-8333-333333333301', first_name: 'Sana', last_name: 'Manager', employee_id: 'EMP-301', role: 'Manager', department: 'Management', is_active: true, deactivated_at: null },
]

const mockOnboardingList = [
  { id: 'onb-101', employee_id_number: 'EMP-101', first_name: 'Aarav', last_name: 'Content', department: 'Content', designation: 'Video Editor', employment_status: 'Active', profile_photo: null },
  { id: 'onb-102', employee_id_number: 'EMP-102', first_name: 'Diya', last_name: 'SEO', department: 'Content', designation: 'SEO Specialist', employment_status: 'Active', profile_photo: null },
  { id: 'onb-201', employee_id_number: 'EMP-201', first_name: 'Rohan', last_name: 'Fullstack', department: 'Development', designation: 'Full-Stack Developer', employment_status: 'Active', profile_photo: null },
  { id: 'onb-202', employee_id_number: 'EMP-202', first_name: 'Neha', last_name: 'Frontend', department: 'Development', designation: 'Frontend Developer', employment_status: 'Active', profile_photo: null },
  { id: 'onb-301', employee_id_number: 'EMP-301', first_name: 'Sana', last_name: 'Manager', department: 'Management', designation: 'Operations Manager', employment_status: 'Active', profile_photo: null },
]

let insertedProjects: any[] = []

function buildQuery(table: string) {
  let rows: any[] = []
  if (table === 'profiles') rows = [...mockProfilesList]
  else if (table === 'employee_onboarding') rows = [...mockOnboardingList]
  else if (table === 'clients') rows = [{ id: 'client-1', name: 'Acme Corp', location: 'Mumbai' }]
  else if (table === 'projects') rows = []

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

vi.mock('sonner', () => ({
  toast: {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  },
}))

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ open, children }: any) => (open ? <div data-testid="dialog">{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
  DialogClose: ({ children }: any) => <div>{children}</div>,
}))

import { createProjectAction } from '@/lib/actions/projects'
import { AssigneeSelector } from '@/components/common/AssigneeSelector'
import { ProjectModal } from '@/components/projects/ProjectModal'
import * as draftStorage from '@/lib/utils/draft-storage'

const allEmployees = mockProfilesList.map((p, idx) => ({
  id: p.id,
  name: `${p.first_name} ${p.last_name}`,
  employee_id: p.employee_id,
  department: mockOnboardingList[idx].department,
  designation: mockOnboardingList[idx].designation,
  profile_photo: null,
  employment_status: 'Active',
}))

describe('Admin Service-Based Project Member Filtering', () => {
  beforeEach(() => {
    insertedProjects = []
    vi.restoreAllMocks()
  })

  describe('1. Config-driven service-to-department mapping', () => {
    it('maps Content Services -> Content and Development Services -> Development', () => {
      expect(SERVICE_CATEGORY_TO_DEPARTMENTS.content).toEqual(['content'])
      expect(SERVICE_CATEGORY_TO_DEPARTMENTS.development).toEqual(['development'])
      expect(getAllowedDepartmentsForServiceCategories(['content'])).toEqual(['content'])
      expect(getAllowedDepartmentsForServiceCategories(['development'])).toEqual(['development'])
      expect(getAllowedDepartmentsForServiceCategories(['content', 'development'])).toEqual(['content', 'development'])
      expect(getAllowedDepartmentsForServiceCategories([])).toEqual([])
    })

    it('resolves allowed departments for selected services and filters employees cleanly', () => {
      expect(getAllowedDepartmentsForServices([])).toEqual([])
      expect(getAllowedDepartmentsForServices(['SEO'])).toEqual(['content'])
      expect(getAllowedDepartmentsForServices(['Business Website'])).toEqual(['development'])
      expect(getAllowedDepartmentsForServices(['SEO', 'Business Website'])).toEqual(['content', 'development'])

      expect(filterEmployeesByDepartments(allEmployees, []).map((e) => e.id)).toEqual([])
      expect(filterEmployeesByDepartments(allEmployees, ['content']).map((e) => e.department)).toEqual([
        'Content',
        'Content',
      ])
      expect(filterEmployeesByDepartments(allEmployees, ['development']).map((e) => e.department)).toEqual([
        'Development',
        'Development',
      ])
      expect(filterEmployeesByDepartments(allEmployees, ['content', 'development'])).toHaveLength(4)
    })
  })

  describe('2. UI Picker & Disabled "+" State', () => {
    it('renders empty picker with "Select a service first" hint and disabled "+" button when Admin has no services selected', () => {
      const html = renderToStaticMarkup(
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

      expect(html).toContain('Select a service first')
      expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Add members"/)
    })

    it('renders active member picker when services are pre-selected and disables "+" when empty in AssigneeSelector', () => {
      const contentHtml = renderToStaticMarkup(
        <ProjectModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          clients={[{ id: 'client-1', client_id_display: 'CL-001', name: 'Acme', location: 'Mumbai', created_at: '' }]}
          employees={allEmployees}
          projectToEdit={{
            id: 'proj-edit-1',
            project_id_display: 'PRJ-001',
            name: 'Content Project',
            client_id: 'client-1',
            status: 'PLANNED',
            priority: 'MEDIUM',
            services: ['Photoshoot'],
            members: [],
          } as any}
          currentUserId="admin-1"
          currentUserRole="Admin"
          isCurrentUserHod={false}
          currentUserDepartment="Management"
        />
      )
      expect(contentHtml).toContain('No project members assigned')
      expect(contentHtml).not.toContain('Select a service first')

      // Directly verify AssigneeSelector receives disabled add button when disableAddButton=true
      const disabledSelectorHtml = renderToStaticMarkup(
        <AssigneeSelector
          employees={[]}
          selectedAssignees={[]}
          onChange={vi.fn()}
          placeholder="Select a service first"
          disableAddButton={true}
        />
      )
      expect(disabledSelectorHtml).toContain('Select a service first')
      expect(disabledSelectorHtml).toMatch(/<button[^>]*disabled=""/)
    })

    it('prunes out-of-department members and updates Project Manager when services change or clear', () => {
      const contentOnly = pruneMembersForSelectedServices(
        ['11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222201'], // Content + Dev
        '22222222-2222-4222-8222-222222222201', // Dev member as PM
        allEmployees,
        ['Photoshoot'] // Switched to Content-only
      )
      expect(contentOnly.removedCount).toBe(1)
      expect(contentOnly.retainedMembers).toEqual(['11111111-1111-4111-8111-111111111101'])
      expect(contentOnly.nextProjectManagerId).toBe('11111111-1111-4111-8111-111111111101')
      expect(contentOnly.allowedEmployees.every((e) => e.department === 'Content')).toBe(true)

      const clearedAll = pruneMembersForSelectedServices(
        ['11111111-1111-4111-8111-111111111101'],
        '11111111-1111-4111-8111-111111111101',
        allEmployees,
        [] // Cleared all services
      )
      expect(clearedAll.removedCount).toBe(1)
      expect(clearedAll.retainedMembers).toEqual([])
      expect(clearedAll.nextProjectManagerId).toBe('')
      expect(clearedAll.allowedEmployees).toEqual([])
    })
  })

  describe('3. Backend validation on project creation (createProjectAction)', () => {
    it('rejects (400) Development member ID when only Content Services are selected', async () => {
      mockCurrentUser = { id: 'admin-1', role: 'Admin', is_hod: false, department: 'Management' }

      const res = await createProjectAction({
        name: 'Brand Photoshoot',
        client_id: 'client-1',
        services: ['Photoshoot', 'SEO'],
        project_manager_id: '11111111-1111-4111-8111-111111111101',
        team_members: [
          '11111111-1111-4111-8111-111111111101', // Content
          '22222222-2222-4222-8222-222222222201', // Development -> invalid for Content-only service
        ],
      })

      expect(res.success).toBe(false)
      expect(res.statusCode).toBe(400)
      expect(res.error).toContain('Rohan Fullstack')
      expect(insertedProjects).toHaveLength(0)
    })

    it('rejects (400) Content member ID when only Development Services are selected', async () => {
      mockCurrentUser = { id: 'admin-1', role: 'Admin', is_hod: false, department: 'Management' }

      const res = await createProjectAction({
        name: 'ERP Build',
        client_id: 'client-1',
        services: ['ERP Development'],
        project_manager_id: '22222222-2222-4222-8222-222222222201',
        team_members: [
          '22222222-2222-4222-8222-222222222201', // Development
          '11111111-1111-4111-8111-111111111102', // Content -> invalid for Dev-only service
        ],
      })

      expect(res.success).toBe(false)
      expect(res.statusCode).toBe(400)
      expect(res.error).toContain('Diya SEO')
      expect(insertedProjects).toHaveLength(0)
    })

    it('rejects (400) out-of-department member even when both Content and Development Services are selected', async () => {
      mockCurrentUser = { id: 'admin-1', role: 'Admin', is_hod: false, department: 'Management' }

      const res = await createProjectAction({
        name: 'Hybrid Campaign',
        client_id: 'client-1',
        services: ['SEO', 'Business Website'],
        project_manager_id: '11111111-1111-4111-8111-111111111101',
        team_members: [
          '11111111-1111-4111-8111-111111111101', // Content
          '22222222-2222-4222-8222-222222222201', // Development
          '33333333-3333-4333-8333-333333333301', // Management -> does not match Content or Development
        ],
      })

      expect(res.success).toBe(false)
      expect(res.statusCode).toBe(400)
      expect(res.error).toContain('Sana Manager')
      expect(insertedProjects).toHaveLength(0)
    })

    it('allows Admin project creation when all members match Content, Development, or combined selected services', async () => {
      mockCurrentUser = { id: 'admin-1', role: 'Admin', is_hod: false, department: 'Management' }

      const contentRes = await createProjectAction({
        name: 'Content Only Project',
        client_id: 'client-1',
        services: ['Photoshoot'],
        project_manager_id: '11111111-1111-4111-8111-111111111101',
        team_members: ['11111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111102'],
      })
      expect(contentRes.success).toBe(true)

      const bothRes = await createProjectAction({
        name: 'Full Cross-Service Launch',
        client_id: 'client-1',
        services: ['SEO', 'Business Website'],
        project_manager_id: '22222222-2222-4222-8222-222222222201',
        team_members: ['11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222201'],
      })
      expect(bothRes.success).toBe(true)
      expect(insertedProjects).toHaveLength(2)
    })
  })
})
