import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MeetingsNavbarWidget } from '@/components/meetings/MeetingsNavbarWidget'

vi.mock('@/lib/actions/meetings', () => ({
  getNavbarUpcomingMeetingsAction: vi.fn().mockResolvedValue({
    success: true,
    data: {
      liveMeeting: null,
      nextMeeting: null,
      upcoming: [],
      totalToday: 0,
    },
  }),
}))

describe('MeetingsNavbarWidget', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders only the compact meeting icon trigger without a text pill or dot when empty', () => {
    const html = renderToStaticMarkup(<MeetingsNavbarWidget />)
    expect(html).toContain('data-testid="meetings-navbar-trigger"')
    expect(html).toContain('p-1.5 sm:p-2')
    expect(html).not.toContain('No meetings today')
    expect(html).not.toContain('data-testid="meetings-navbar-dot"')
  })
})
