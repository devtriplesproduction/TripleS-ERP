import { describe, it, expect } from 'vitest'
import { getMobileNavItems, getRoleNavItems } from '@/components/layout/sidebar'
import { getMobileBottomTabs } from '@/components/layout/MobileBottomNav'
import { buildMobileDashboardKpis } from '@/components/dashboard/MobileDashboardKpiStrip'
import { ALL_ROLES, hasRouteAccess } from '@/config/rbac'
import { buildDeadlineItems, groupDeadlineItems } from '@/lib/utils/deadlines'
import type { Project, Task } from '@/types/project-management'

const DISALLOWED_MOBILE_HREFS = [
  '/accounting',
  '/payroll',
  '/employees',
  '/time-tracking',
  '/eod',
  '/sales',
  '/clients',
  '/content-management',
  '/support-tickets',
  '/quick-tasks',
]

describe('Mobile Navigation Allowlist & Deadlines', () => {
  it('allows /deadlines for all ERP roles', () => {
    for (const role of ALL_ROLES) {
      expect(hasRouteAccess(role, '/deadlines')).toBe(true)
    }
  })

  it('returns only the 11 allowed mobile modules for Admin and hides desktop-heavy modules', () => {
    const mobileItems = getMobileNavItems('Admin', false, true, true)
    const labels = mobileItems.map((i) => i.label)
    const hrefs = mobileItems.map((i) => i.href)

    expect(labels).toEqual([
      'Taskboard',
      'Projectboard',
      'Deadlines',
      'Notifications',
      'Meetings & Reminders',
      'Leave Apply',
      'Rulebook',
      'Holiday',
      'Announcements',
      'Attendance',
      'Upscaling',
    ])

    for (const disallowed of DISALLOWED_MOBILE_HREFS) {
      expect(hrefs.some((h) => h.startsWith(disallowed))).toBe(false)
    }
  })

  it('keeps desktop getRoleNavItems untouched with full modules for Admin', () => {
    const desktopItems = getRoleNavItems('Admin', false, true, true)
    const desktopHrefs = desktopItems.map((i) => i.href)

    expect(desktopHrefs).toContain('/accounting')
    expect(desktopHrefs).toContain('/payroll')
    expect(desktopHrefs).toContain('/employees')
    expect(desktopHrefs).toContain('/time-tracking')
    expect(desktopHrefs).toContain('/eod')
    expect(desktopHrefs).toContain('/sales')
    expect(desktopHrefs).toContain('/clients')
    expect(desktopHrefs).toContain('/support-tickets')
  })

  it('filters Taskboard and Projectboard on mobile by role and access flags', () => {
    const basicEmployee = getMobileNavItems('Employee', false, false, false)
    expect(basicEmployee.map((i) => i.label)).not.toContain('Taskboard')
    expect(basicEmployee.map((i) => i.label)).not.toContain('Projectboard')
    expect(basicEmployee.map((i) => i.label)).toContain('Deadlines')

    const employeeWithTasksAndProject = getMobileNavItems('Employee', false, true, true)
    const taskItem = employeeWithTasksAndProject.find((i) => i.label === 'Taskboard')
    expect(taskItem?.href).toBe('/my-tasks')
    expect(employeeWithTasksAndProject.map((i) => i.label)).toContain('Projectboard')

    const hodEmployee = getMobileNavItems('Employee', true, false, false)
    expect(hodEmployee.find((i) => i.label === 'Taskboard')?.href).toBe('/tasks')
    expect(hodEmployee.find((i) => i.label === 'Projectboard')?.href).toBe('/projects')
  })

  it('groups open tasks and project milestones into overdue, today, week, and upcoming in IST', () => {
    // 2026-12-15 12:00 IST
    const refDate = new Date('2026-12-15T12:00:00+05:30')

    const tasks: Task[] = [
      {
        id: 't1',
        task_id_display: 'TSK-1',
        title: 'Overdue Task',
        description: null,
        project_id: 'p1',
        project_name: 'Alpha',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        start_date: null,
        due_date: '2026-12-12',
        estimated_hours: null,
        worked_hours: null,
        dependencies: [],
        attachments: [],
        order_index: 0,
        created_by: null,
        created_at: '',
        updated_at: '',
      },
      {
        id: 't2',
        task_id_display: 'TSK-2',
        title: 'Today Task',
        description: null,
        project_id: 'p1',
        project_name: 'Alpha',
        priority: 'MEDIUM',
        status: 'TODO',
        start_date: null,
        due_date: '2026-12-15',
        estimated_hours: null,
        worked_hours: null,
        dependencies: [],
        attachments: [],
        order_index: 1,
        created_by: null,
        created_at: '',
        updated_at: '',
      },
      {
        id: 't3',
        task_id_display: 'TSK-3',
        title: 'Done Task (ignored)',
        description: null,
        project_id: 'p1',
        priority: 'LOW',
        status: 'DONE',
        start_date: null,
        due_date: '2026-12-10',
        estimated_hours: null,
        worked_hours: null,
        dependencies: [],
        attachments: [],
        order_index: 2,
        created_by: null,
        created_at: '',
        updated_at: '',
      },
    ]

    const projects: Project[] = [
      {
        id: 'p1',
        project_id_display: 'PRJ-1',
        name: 'Alpha',
        client_id: 'c1',
        description: null,
        start_date: null,
        deadline: '2026-12-28',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        department: null,
        project_manager_id: null,
        objective: null,
        notes: null,
        created_by: null,
        created_at: '',
        updated_at: '',
        milestones: [
          {
            id: 'm1',
            name: 'Week Milestone',
            type: 'percent',
            due_date: '2026-12-19',
            status: 'IN_PROGRESS',
          },
        ],
      },
    ]

    const items = buildDeadlineItems({
      tasks,
      projects,
      taskBaseHref: '/tasks',
      referenceDate: refDate,
    })

    const grouped = groupDeadlineItems(items)
    expect(grouped.overdue.map((i) => i.title)).toEqual(['Overdue Task'])
    expect(grouped.overdue[0].daysDelta).toBe(-3)
    expect(grouped.today.map((i) => i.title)).toEqual(['Today Task'])
    expect(grouped.week.map((i) => i.title)).toEqual(['Alpha — Week Milestone'])
    expect(grouped.upcoming.map((i) => i.title)).toEqual(['Alpha'])
  })

  it('caps mobile bottom navigation route tabs at 4 (5 total including More) per role', () => {
    const adminTabs = getMobileBottomTabs('Admin', false, true, true)
    expect(adminTabs.length).toBeLessThanOrEqual(4)
    expect(adminTabs.map((t) => t.href)).toEqual([
      '/dashboard',
      '/quick-tasks',
      '/projects',
      '/meetings',
    ])

    const basicEmployeeTabs = getMobileBottomTabs('Employee', false, false, false)
    expect(basicEmployeeTabs.length).toBeLessThanOrEqual(4)
    expect(basicEmployeeTabs.map((t) => t.href)).toEqual([
      '/dashboard',
      '/quick-tasks',
      '/meetings',
      '/leave',
    ])
  })

  it('builds a 2x2 actionable mobile KPI strip per role', () => {
    const adminKpis = buildMobileDashboardKpis({
      userRole: 'Admin',
      allTasks: [
        {
          id: 't1',
          task_id_display: 'TSK-1',
          title: 'Overdue',
          description: null,
          project_id: 'p1',
          priority: 'HIGH',
          status: 'TODO',
          start_date: null,
          due_date: '2026-12-10',
          estimated_hours: null,
          worked_hours: null,
          dependencies: [],
          attachments: [],
          order_index: 0,
          created_by: null,
          created_at: '',
          updated_at: '',
          is_overdue: true,
        },
      ],
      allProjects: [],
      announcementsCount: 4,
    })
    expect(adminKpis).toHaveLength(4)
    expect(adminKpis.map((k) => k.href)).toEqual([
      '/tasks',
      '/deadlines',
      '/projects',
      '/announcements',
    ])
    expect(adminKpis[1].value).toBe(1)
    expect(adminKpis[1].tone).toBe('danger')

    const hrKpis = buildMobileDashboardKpis({
      userRole: 'HR',
      myProjects: [],
      pendingLeavesCount: 3,
    })
    expect(hrKpis).toHaveLength(4)
    expect(hrKpis[2].href).toBe('/leave')
    expect(hrKpis[3].value).toBe(3)
  })
})
