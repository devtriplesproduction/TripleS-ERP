import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TaskCard } from '@/components/tasks/TaskCard'
import { Task } from '@/types/project-management'

const baseTask: Task = {
  id: 'task-1',
  task_id_display: 'TSK-001',
  title: 'Completed Task',
  description: 'Sample description',
  project_id: 'proj-1',
  project_name: 'Core ERP',
  priority: 'MEDIUM',
  status: 'DONE',
  start_date: '2026-10-01',
  due_date: '2026-10-07',
  estimated_hours: 40,
  worked_hours: 45,
  dependencies: [],
  attachments: [],
  order_index: 0,
  created_by: 'user-1',
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
  comments_count: 3,
  is_overdue: false,
  assignees: [
    {
      id: 'asg-1',
      task_id: 'task-1',
      user_id: 'u-1',
      assigned_at: '2026-10-01T00:00:00Z',
      profile: {
        id: 'u-1',
        first_name: 'Omkar',
        last_name: 'Sawant',
        employee_id: 'EMP-001',
        profile_photo: 'https://example.com/photo1.jpg',
      },
    },
    {
      id: 'asg-2',
      task_id: 'task-1',
      user_id: 'u-2',
      assigned_at: '2026-10-01T00:00:00Z',
      profile: {
        id: 'u-2',
        first_name: 'Pravin',
        last_name: 'Farkade',
        employee_id: 'EMP-002',
        profile_photo: null,
      },
    },
    {
      id: 'asg-3',
      task_id: 'task-1',
      user_id: 'u-3',
      assigned_at: '2026-10-01T00:00:00Z',
      profile: {
        id: 'u-3',
        first_name: 'Third',
        last_name: 'Member',
        employee_id: 'EMP-003',
        profile_photo: null,
      },
    },
    {
      id: 'asg-4',
      task_id: 'task-1',
      user_id: 'u-4',
      assigned_at: '2026-10-01T00:00:00Z',
      profile: {
        id: 'u-4',
        first_name: 'Fourth',
        last_name: 'Member',
        employee_id: 'EMP-004',
        profile_photo: null,
      },
    },
    {
      id: 'asg-5',
      task_id: 'task-1',
      user_id: 'u-5',
      assigned_at: '2026-10-01T00:00:00Z',
      profile: {
        id: 'u-5',
        first_name: 'Fifth',
        last_name: 'Member',
        employee_id: 'EMP-005',
        profile_photo: null,
      },
    },
  ],
}

describe('Kanban TaskCard Component Layout (HOD Content Structure)', () => {
  it('1. Renders top row with Type/Category pill badge and Status badge', () => {
    const html = renderToStaticMarkup(
      <TaskCard
        task={baseTask}
        onClick={vi.fn()}
        canManage={true}
      />
    )

    // Type/Category badge
    expect(html).toContain('TSK-001')
    // Status badge
    expect(html).toContain('Completed')
  })

  it('2. Renders title row with Circle indicator and Project name row with folder icon', () => {
    const html = renderToStaticMarkup(
      <TaskCard
        task={baseTask}
        onClick={vi.fn()}
        canManage={true}
      />
    )

    // Task title
    expect(html).toContain('Completed Task')
    // Project name
    expect(html).toContain('Core ERP')
  })

  it('3. Renders footer row with Due Date, Priority badge, Comments, and Assignee avatars', () => {
    const html = renderToStaticMarkup(
      <TaskCard
        task={baseTask}
        onClick={vi.fn()}
        canManage={true}
      />
    )

    // Formatted due date Oct 7
    expect(html).toContain('Oct 7')
    // Priority badge
    expect(html).toContain('MEDIUM')
    // Comments count
    expect(html).toContain('3')
    // Assignee avatars: PF fallback and +2 pill for 5 assignees
    expect(html).toContain('PF')
    expect(html).toContain('+2')
  })

  it('4. Applies overdue styling (rose border/bg) when past due date and not completed', () => {
    const overdueTask: Task = {
      ...baseTask,
      status: 'IN_PROGRESS',
      due_date: '2020-01-01',
    }

    const html = renderToStaticMarkup(
      <TaskCard
        task={overdueTask}
        onClick={vi.fn()}
        canManage={true}
      />
    )

    expect(html).toContain('border-rose-500/30')
    expect(html).toContain('bg-rose-500/5')
    expect(html).toContain('text-rose-500')
  })

  it('5. Handles unassigned task gracefully without rendering avatar list', () => {
    const unassignedTask: Task = {
      ...baseTask,
      assignees: [],
    }

    const html = renderToStaticMarkup(
      <TaskCard
        task={unassignedTask}
        onClick={vi.fn()}
        canManage={true}
      />
    )

    expect(html).toContain('Completed Task')
    expect(html).not.toContain('PF')
    expect(html).not.toContain('+2')
  })
})
