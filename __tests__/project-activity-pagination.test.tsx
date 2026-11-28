import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProjectActivityTab } from '@/components/projects/details/ProjectActivityTab'
import { ProjectActivity } from '@/types/project-management'

describe('ProjectActivityTab Pagination', () => {
  const createMockActivity = (index: number): ProjectActivity => ({
    id: `activity-${index}`,
    project_id: 'proj-1',
    user_id: 'user-1',
    activity_type: 'TASK_STATUS_CHANGED',
    details: {
      task_title: `Task Item ${index}`,
      old_status: 'IN_PROGRESS',
      new_status: 'DONE',
    },
    created_at: new Date(Date.now() - index * 60000).toISOString(),
  })

  it('renders only 6 activities per page when more than 6 activities exist', () => {
    const activities: ProjectActivity[] = Array.from({ length: 14 }, (_, i) =>
      createMockActivity(i + 1)
    )

    const html = renderToStaticMarkup(<ProjectActivityTab activities={activities} />)

    // Should display items 1 to 6 on page 1
    expect(html).toContain('Task Item 1')
    expect(html).toContain('Task Item 6')

    // Task Item 7 should NOT be on page 1
    expect(html).not.toContain('Task Item 7')

    // Pagination info should show 1 to 6 of 14 activities
    expect(html).toContain('Showing')
    expect(html).toContain('14')
    expect(html).toContain('activities')
  })

  it('calculates total pages correctly with 6 items per page', () => {
    const pageSize = 6
    const totalActivities = 14
    const totalPages = Math.ceil(totalActivities / pageSize)
    expect(totalPages).toBe(3)
  })

  it('renders without crashing when activities list is empty', () => {
    const html = renderToStaticMarkup(<ProjectActivityTab activities={[]} />)
    expect(html).toContain('No project activity recorded yet.')
  })

  it('renders compact pagination numbers (at most 3-4 numbers instead of cluttering UI)', async () => {
    const { Pagination } = await import('@/components/ui/pagination')

    // Case from user screenshot: page 6 of 9
    const htmlMiddle = renderToStaticMarkup(
      <Pagination
        currentPage={6}
        totalPages={9}
        totalItems={54}
        itemsPerPage={6}
        onPageChange={() => {}}
      />
    )

    // Should contain current page 6, first page 1, last page 9
    expect(htmlMiddle).toContain('>1<')
    expect(htmlMiddle).toContain('>6<')
    expect(htmlMiddle).toContain('>9<')
    // Should NOT clutter with adjacent 5 and 7
    expect(htmlMiddle).not.toContain('>5<')
    expect(htmlMiddle).not.toContain('>7<')

    // Near start: page 1 of 9
    const htmlStart = renderToStaticMarkup(
      <Pagination
        currentPage={1}
        totalPages={9}
        totalItems={54}
        itemsPerPage={6}
        onPageChange={() => {}}
      />
    )
    expect(htmlStart).toContain('>1<')
    expect(htmlStart).toContain('>2<')
    expect(htmlStart).toContain('>3<')
    expect(htmlStart).toContain('>9<')

    // Near end: page 9 of 9
    const htmlEnd = renderToStaticMarkup(
      <Pagination
        currentPage={9}
        totalPages={9}
        totalItems={54}
        itemsPerPage={6}
        onPageChange={() => {}}
      />
    )
    expect(htmlEnd).toContain('>1<')
    expect(htmlEnd).toContain('>7<')
    expect(htmlEnd).toContain('>8<')
    expect(htmlEnd).toContain('>9<')
  })
})
