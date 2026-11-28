import { describe, it, expect, beforeEach, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { canEditProject } from '@/lib/permissions/project-management'
import type { AuthUser } from '@/lib/auth'
import type { Project } from '@/types/project-management'

let mockCurrentUser: AuthUser | null = null
let mockExistingProject: Record<string, any> | null = null
let lastUpdatePayload: Record<string, any> | null = null

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/projects/prj-1',
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('@/lib/auth', async (importOriginal) => {
  const actual: any = await importOriginal()
  return {
    ...actual,
    getCurrentUser: vi.fn(async () => mockCurrentUser),
  }
})

vi.mock('@/lib/actions/accounting', () => ({
  getProjectFinancialSummaryAction: vi.fn(async () => ({ success: false })),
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

function createMockAdminClient() {
  return {
    from: (table: string) => {
      let isUpdate = false
      const builder: any = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        order: () => builder,
        limit: () => builder,
        insert: () => builder,
        update: (payload: Record<string, any>) => {
          isUpdate = true
          if (table === 'projects') {
            lastUpdatePayload = payload
          }
          return builder
        },
        maybeSingle: async () => {
          if (table === 'projects') {
            return { data: mockExistingProject, error: null }
          }
          return { data: null, error: null }
        },
        single: async () => {
          if (table === 'projects') {
            const merged = isUpdate
              ? { ...mockExistingProject, ...(lastUpdatePayload || {}) }
              : mockExistingProject
            return { data: merged, error: merged ? null : { message: 'Not found' } }
          }
          return { data: null, error: null }
        },
        then: (resolve: any) => resolve({ data: [], error: null }),
      }
      return builder
    },
  }
}

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(async () => createMockAdminClient()),
  createClient: vi.fn(async () => createMockAdminClient()),
}))

const adminUser: AuthUser = {
  id: 'admin-1',
  email: 'admin@triples.test',
  role: 'Admin',
  employee_id: 'EMP-001',
  employee_name: 'Admin User',
  is_hod: false,
  department: 'Management',
}

const contentHod: AuthUser = {
  id: 'hod-content',
  email: 'prince@triples.test',
  role: 'Employee',
  employee_id: 'EMP-010',
  employee_name: 'Prince Nandagawali',
  is_hod: true,
  department: 'Content',
}

const devHod: AuthUser = {
  id: 'hod-dev',
  email: 'dev@triples.test',
  role: 'Employee',
  employee_id: 'EMP-002',
  employee_name: 'Dev HOD',
  is_hod: true,
  department: 'Development',
}

const regularEmployee: AuthUser = {
  id: 'emp-1',
  email: 'emp@triples.test',
  role: 'Employee',
  employee_id: 'EMP-099',
  employee_name: 'Regular Employee',
  is_hod: false,
  department: 'Content',
}

const sampleProject: Project = {
  id: 'prj-1',
  project_id_display: 'PRJ-003',
  name: 'Rohini Dental Clinic',
  client_id: 'client-1',
  client_name: 'Rohini Dental Clinic',
  description: null,
  objective: null,
  status: 'IN_PROGRESS',
  priority: 'MEDIUM',
  department: 'Content',
  services: ['SEO'],
  progress: 0,
  created_by: 'admin-1',
  created_at: '2026-11-26T00:00:00.000Z',
  updated_at: '2026-11-26T00:00:00.000Z',
}

describe('Project Overview Inline Edit (Description & Scope / Project Objective)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCurrentUser = null
    lastUpdatePayload = null
    mockExistingProject = {
      id: 'prj-1',
      name: 'Rohini Dental Clinic',
      client_id: 'client-1',
      department: 'Content',
      project_manager_id: null,
      created_by: 'admin-1',
      is_frozen: false,
      description: null,
      objective: null,
    }
  })

  describe('1. Permission helper (canEditProject)', () => {
    it('allows Admin for any department project', () => {
      expect(canEditProject(adminUser, 'admin-1', 'Content')).toBe(true)
      expect(canEditProject(adminUser, 'admin-1', 'Development')).toBe(true)
    })

    it('allows HOD of the project department (including multi-department projects)', () => {
      expect(canEditProject(contentHod, 'admin-1', 'Content')).toBe(true)
      expect(canEditProject(contentHod, 'admin-1', 'Content, Development')).toBe(true)
    })

    it('denies HOD of a different department', () => {
      expect(canEditProject(devHod, 'admin-1', 'Content')).toBe(false)
      expect(canEditProject(contentHod, 'admin-1', 'Development')).toBe(false)
    })

    it('denies regular employees', () => {
      expect(canEditProject(regularEmployee, 'admin-1', 'Content')).toBe(false)
      expect(canEditProject(null, 'admin-1', 'Content')).toBe(false)
    })
  })

  describe('2. Backend enforcement (updateProjectAction)', () => {
    it('returns 403 when a regular employee attempts to update description or objective', async () => {
      const { updateProjectAction } = await import('@/lib/actions/projects')
      mockCurrentUser = regularEmployee

      const res = await updateProjectAction({
        id: 'prj-1',
        description: 'Unauthorized edit',
      })
      expect(res.success).toBe(false)
      expect(res.statusCode).toBe(403)
      expect(lastUpdatePayload).toBeNull()
    })

    it('returns 403 when an HOD from a different department attempts to update the project', async () => {
      const { updateProjectAction } = await import('@/lib/actions/projects')
      mockCurrentUser = devHod

      const res = await updateProjectAction({
        id: 'prj-1',
        objective: 'Cross-department unauthorized edit',
      })
      expect(res.success).toBe(false)
      expect(res.statusCode).toBe(403)
      expect(lastUpdatePayload).toBeNull()
    })

    it('allows Content HOD to update description and objective on a Content project', async () => {
      const { updateProjectAction } = await import('@/lib/actions/projects')
      mockCurrentUser = contentHod

      const descRes = await updateProjectAction({
        id: 'prj-1',
        description: 'Updated Content scope and deliverables.',
      })
      expect(descRes.success).toBe(true)
      expect(descRes.data?.description).toBe('Updated Content scope and deliverables.')

      const objRes = await updateProjectAction({
        id: 'prj-1',
        objective: 'Increase organic clinic inquiries by 40%.',
      })
      expect(objRes.success).toBe(true)
      expect(objRes.data?.objective).toBe('Increase organic clinic inquiries by 40%.')
    })

    it('allows Admin to update description and objective on any project', async () => {
      const { updateProjectAction } = await import('@/lib/actions/projects')
      mockCurrentUser = adminUser

      const res = await updateProjectAction({
        id: 'prj-1',
        description: 'Admin scope update',
        objective: 'Admin objective update',
      })
      expect(res.success).toBe(true)
      expect(res.data?.description).toBe('Admin scope update')
      expect(res.data?.objective).toBe('Admin objective update')
    })
  })

  describe('3. ProjectOverviewTab UI rendering', () => {
    it('renders edit icon buttons on Description & Scope and Project Objective when canEdit is true', async () => {
      const { ProjectOverviewTab } = await import('@/components/projects/details/ProjectOverviewTab')

      const html = renderToStaticMarkup(
        React.createElement(ProjectOverviewTab, {
          project: sampleProject,
          totalOperationalHours: 0,
          tasks: [],
          teamStats: [],
          activities: [],
          canEdit: true,
          canViewBudget: true,
        })
      )

      expect(html).toContain('aria-label="Edit Description &amp; Scope"')
      expect(html).toContain('aria-label="Edit Project Objective"')
      expect(html).toContain('No description provided for this project.')
      expect(html).toContain('No primary objective stated for this project.')
      expect(html).toContain('Recent Activity')
      expect(html).toContain('Allocated Budget')
      expect(html).toContain('Project Health')
    })

    it('hides edit icon buttons on Description & Scope and Project Objective when canEdit is false', async () => {
      const { ProjectOverviewTab } = await import('@/components/projects/details/ProjectOverviewTab')

      const html = renderToStaticMarkup(
        React.createElement(ProjectOverviewTab, {
          project: sampleProject,
          totalOperationalHours: 0,
          tasks: [],
          teamStats: [],
          activities: [],
          canEdit: false,
          canViewBudget: false,
        })
      )

      expect(html).not.toContain('Edit Description')
      expect(html).not.toContain('Edit Project Objective')
      expect(html).toContain('Description &amp; Scope')
      expect(html).toContain('Project Objective')
    })
  })
})
