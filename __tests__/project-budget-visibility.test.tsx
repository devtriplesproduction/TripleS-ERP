import { describe, it, expect, beforeEach, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { canViewProjectBudget, isUserAdmin } from '@/lib/permissions/project-management'

let mockCurrentUser: any = null

const mockProjectRow = {
  id: 'prj-budget-1',
  project_id_display: 'PRJ-010',
  name: 'Website Revamp',
  client_id: 'client-1',
  clients: { id: 'client-1', client_id_display: 'CL-001', name: 'Acme Corp', location: 'Mumbai' },
  description: 'Full redesign',
  start_date: '2026-11-01',
  deadline: '2026-12-31',
  status: 'IN_PROGRESS',
  priority: 'HIGH',
  department: 'Development',
  services: ['Business Website'],
  is_frozen: false,
  project_manager_id: 'user-hod-1',
  project_manager: { id: 'user-hod-1', first_name: 'Dev', last_name: 'Hod', employee_id: 'EMP-010', designation: 'HOD' },
  members: [
    {
      id: 'pm-1',
      user_id: 'user-emp-1',
      role: 'Member',
      profile: { id: 'user-emp-1', first_name: 'Staff', last_name: 'Member', employee_id: 'EMP-011', designation: 'Developer', department: 'Development' },
    },
  ],
  tasks: [],
  objective: 'Launch new portal',
  notes: null,
  allocated_budget: 250000,
  budget_currency: 'INR',
  budget_breakdown: [{ category: 'Development', amount: 250000 }],
  milestones: [{ id: 'm1', name: 'Kickoff', type: 'percent', value: 50 }],
  created_by: 'user-admin-1',
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
}

function buildMockQuery(table: string) {
  let rows: any[] = []
  if (table === 'projects') rows = [mockProjectRow]
  else if (table === 'project_members') rows = [{ id: 'pm-1', project_id: 'prj-budget-1', user_id: 'user-emp-1' }]
  else if (table === 'task_assignees') rows = []
  else if (table === 'tasks') rows = []
  else if (table === 'project_activity') rows = []
  else if (table === 'employee_onboarding') rows = []

  const builder: any = {
    select: () => builder,
    eq: () => builder,
    in: () => builder,
    or: () => builder,
    order: () => builder,
    limit: () => builder,
    maybeSingle: async () => ({ data: rows[0] || null, error: null }),
    single: async () => ({ data: rows[0] || null, error: null }),
    then: (resolve: any) => resolve({ data: rows, error: null }),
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
    from: (table: string) => buildMockQuery(table),
  })),
  createClient: vi.fn(async () => ({
    from: (table: string) => buildMockQuery(table),
  })),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}))

vi.mock('@/lib/utils/profile-photos', () => ({
  attachProfilePhotos: vi.fn(async () => {}),
}))

vi.mock('@/lib/utils/project-budgets-store', () => ({
  saveProjectBudget: vi.fn(),
  getProjectBudget: vi.fn(() => ({
    allocated_budget: 250000,
    budget_currency: 'INR',
    budget_breakdown: [{ category: 'Development', amount: 250000 }],
    milestones: [{ id: 'm1', name: 'Kickoff', type: 'percent', value: 50 }],
  })),
  readProjectBudgetsStore: vi.fn(() => ({
    'prj-budget-1': {
      allocated_budget: 250000,
      budget_currency: 'INR',
      budget_breakdown: [{ category: 'Development', amount: 250000 }],
      milestones: [{ id: 'm1', name: 'Kickoff', type: 'percent', value: 50 }],
    },
  })),
  writeProjectBudgetsStore: vi.fn(),
}))

import { getProjectById, getProjects, getMyProjects } from '@/lib/actions/projects'
import { ProjectOverviewTab } from '@/components/projects/details/ProjectOverviewTab'
import { ProjectHeader } from '@/components/projects/details/ProjectHeader'
import { ProjectCard } from '@/components/projects/ProjectCard'

describe('Admin-Only Project Allocated Budget Restriction', () => {
  beforeEach(() => {
    mockCurrentUser = null
  })

  describe('1. Permission Helpers', () => {
    it('allows only Admin and Super Admin via canViewProjectBudget / isUserAdmin', () => {
      expect(isUserAdmin({ role: 'Admin' })).toBe(true)
      expect(isUserAdmin({ role: 'Super Admin' })).toBe(true)
      expect(isUserAdmin({ role: 'SUPER_ADMIN' })).toBe(true)
      expect(canViewProjectBudget({ role: 'Admin' })).toBe(true)
      expect(canViewProjectBudget({ role: 'Super Admin' })).toBe(true)

      expect(canViewProjectBudget({ id: '1', email: 'h@t.com', role: 'Employee', employee_id: null, employee_name: null, is_hod: true })).toBe(false)
      expect(canViewProjectBudget({ id: '2', email: 'm@t.com', role: 'Manager', employee_id: null, employee_name: null, is_hod: false })).toBe(false)
      expect(canViewProjectBudget({ id: '3', email: 'e@t.com', role: 'Employee', employee_id: null, employee_name: null, is_hod: false })).toBe(false)
      expect(canViewProjectBudget({ id: '4', email: 'hr@t.com', role: 'HR', employee_id: null, employee_name: null, is_hod: false })).toBe(false)
      expect(canViewProjectBudget(null)).toBe(false)
    })
  })

  describe('2. Backend API (getProjectById, getProjects, getMyProjects)', () => {
    it('returns budget fields and milestones for Admin and Super Admin', async () => {
      for (const role of ['Admin', 'Super Admin']) {
        mockCurrentUser = { id: 'user-admin-1', email: 'admin@tsp.com', role, is_hod: false, department: 'Management' }

        const detailRes = await getProjectById('prj-budget-1')
        expect(detailRes.success).toBe(true)
        expect(detailRes.data?.project.allocated_budget).toBe(250000)
        expect(detailRes.data?.project.budget_currency).toBe('INR')
        expect(detailRes.data?.project.milestones).toHaveLength(1)

        const listRes = await getProjects()
        expect(listRes.success).toBe(true)
        expect(listRes.data[0].allocated_budget).toBe(250000)

        const myRes = await getMyProjects()
        expect(myRes.success).toBe(true)
        expect(myRes.data[0].allocated_budget).toBe(250000)
      }
    })

    it('omits allocated_budget, budget_currency, budget_breakdown, and milestones for HOD, Manager, and Employee', async () => {
      const nonAdmins = [
        { id: 'user-hod-1', email: 'hod@tsp.com', role: 'Employee', is_hod: true, department: 'Development' },
        { id: 'user-mgr-1', email: 'mgr@tsp.com', role: 'Manager', is_hod: false, department: 'Management' },
        { id: 'user-emp-1', email: 'emp@tsp.com', role: 'Employee', is_hod: false, department: 'Development' },
      ]

      for (const u of nonAdmins) {
        mockCurrentUser = u

        const detailRes = await getProjectById('prj-budget-1')
        expect(detailRes.success).toBe(true)
        const proj = detailRes.data!.project as any
        expect('allocated_budget' in proj).toBe(false)
        expect('budget_currency' in proj).toBe(false)
        expect('budget_breakdown' in proj).toBe(false)
        expect('milestones' in proj).toBe(false)

        const listRes = await getProjects()
        expect(listRes.success).toBe(true)
        const listProj = listRes.data[0] as any
        expect('allocated_budget' in listProj).toBe(false)
        expect('milestones' in listProj).toBe(false)

        const myRes = await getMyProjects()
        expect(myRes.success).toBe(true)
        const myProj = myRes.data[0] as any
        expect('allocated_budget' in myProj).toBe(false)
        expect('milestones' in myProj).toBe(false)
      }
    })
  })

  describe('3. UI Components (Overview Tab, Header Dropdown, Project Cards)', () => {
    const fullProject: any = {
      ...mockProjectRow,
      client_name: 'Acme Corp',
      progress: 40,
      task_summary: { total: 5, done: 2, in_progress: 2, in_review: 0, todo: 1, on_hold: 0 },
    }

    it('renders Allocated Budget card on ProjectOverviewTab ONLY when canViewBudget is true', () => {
      const adminHtml = renderToStaticMarkup(
        <ProjectOverviewTab
          project={fullProject}
          totalOperationalHours={10}
          tasks={[]}
          teamStats={[]}
          activities={[]}
          canViewBudget={true}
        />
      )
      expect(adminHtml).toContain('Allocated Budget')
      expect(adminHtml).toContain('2,50,000')
      expect(adminHtml).toContain('Project Milestones')
      expect(adminHtml).toContain('Project Objective')
      expect(adminHtml).toContain('Project Health')

      const nonAdminHtml = renderToStaticMarkup(
        <ProjectOverviewTab
          project={fullProject}
          totalOperationalHours={10}
          tasks={[]}
          teamStats={[]}
          activities={[]}
          canViewBudget={false}
        />
      )
      expect(nonAdminHtml).not.toContain('Allocated Budget')
      expect(nonAdminHtml).not.toContain('2,50,000')
      expect(nonAdminHtml).not.toContain('Project Milestones')
      expect(nonAdminHtml).not.toContain('% Utilized')
      expect(nonAdminHtml).toContain('Project Objective')
      expect(nonAdminHtml).toContain('Project Health')
      expect(nonAdminHtml).toContain('Project Members')
    })

    it('hides Finance option in ProjectHeader Overview dropdown for non-admins', () => {
      const adminHeader = renderToStaticMarkup(
        <ProjectHeader project={fullProject} totalOperationalHours={0} canViewBudget={true} />
      )
      expect(adminHeader).toContain('Overview')

      const nonAdminHeader = renderToStaticMarkup(
        <ProjectHeader project={fullProject} totalOperationalHours={0} canViewBudget={false} activeTab="finance" />
      )
      expect(nonAdminHeader).toContain('Overview')
      expect(nonAdminHeader).not.toContain('>Finance<')
    })

    it('hides allocated budget badge on ProjectCard (Grid & List) for non-admins and shows it for Admin', () => {
      const adminGrid = renderToStaticMarkup(<ProjectCard project={fullProject} viewMode="GRID" canViewBudget={true} />)
      const hodGrid = renderToStaticMarkup(<ProjectCard project={fullProject} viewMode="GRID" canViewBudget={false} />)
      expect(adminGrid).toContain('2.5L')
      expect(hodGrid).not.toContain('2.5L')

      const adminList = renderToStaticMarkup(<ProjectCard project={fullProject} viewMode="LIST" canViewBudget={true} />)
      const hodList = renderToStaticMarkup(<ProjectCard project={fullProject} viewMode="LIST" canViewBudget={false} />)
      expect(adminList).toContain('2,50,000')
      expect(hodList).not.toContain('2,50,000')
    })
  })
})
