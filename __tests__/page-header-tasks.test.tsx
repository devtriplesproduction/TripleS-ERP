import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PageHeader, getPageHeaderIcon } from '@/components/PageHeader'
import {
  LayoutDashboard,
  Clock,
  UserPlus,
  Users,
  Settings,
  CheckSquare,
  ListTodo,
  ClipboardList,
  FileText,
  Building2,
  FolderKanban,
  CalendarDays,
  CalendarCheck2,
  Calendar,
  CreditCard,
  Megaphone,
  BookOpen,
  StickyNote,
  Star,
  Shield,
} from 'lucide-react'

describe('PageHeader Component and Design System', () => {
  it('renders title and standardized 36px rounded-xl container with 16px icon', () => {
    const html = renderToStaticMarkup(
      <PageHeader
        title="Dashboard"
        subtitle="Real-time operations overview"
      />
    )

    // Check title and wrapper
    expect(html).toContain('Dashboard')
    expect(html).toContain('flex items-center gap-3 min-w-0 flex-1')

    // Standardized glassmorphic container styling (36px container w-9 h-9, rounded-xl, glass-card)
    expect(html).toContain('w-9 h-9 rounded-xl glass-card flex items-center justify-center shrink-0')

    // Standardized icon styling (16px icon w-4 h-4, stroke-[1.75], text-foreground)
    expect(html).toContain('w-4 h-4')
    expect(html).toContain('stroke-[1.75]')
    expect(html).toContain('text-foreground')

    // Typography hierarchy (font-bold, tracking-tight, leading-tight)
    expect(html).toContain('text-lg sm:text-2xl font-bold tracking-tight text-foreground leading-tight line-clamp-2 sm:truncate font-sans')
  })

  it('renders actions and custom icon when explicitly provided', () => {
    const html = renderToStaticMarkup(
      <PageHeader
        title="Security Center"
        icon={Shield}
        actions={<button id="test-action-btn">Action Button</button>}
      />
    )

    expect(html).toContain('Security Center')
    expect(html).toContain('Action Button')
    expect(html).toContain('id="test-action-btn"')
  })

  describe('getPageHeaderIcon icon resolver', () => {
    it('returns custom icon when passed as PropIcon', () => {
      expect(getPageHeaderIcon('Arbitrary Title', Shield)).toBe(Shield)
    })

    it('resolves correct Lucide icon for each core module keyword', () => {
      expect(getPageHeaderIcon('Admin Dashboard')).toBe(LayoutDashboard)
      expect(getPageHeaderIcon('Time Tracking')).toBe(Clock)
      expect(getPageHeaderIcon('Activity Tracker')).toBe(Clock)
      expect(getPageHeaderIcon('Onboard New Employee')).toBe(UserPlus)
      expect(getPageHeaderIcon('Employees Directory')).toBe(Users)
      expect(getPageHeaderIcon('Settings & Profile')).toBe(Settings)
      expect(getPageHeaderIcon('Quick Tasks')).toBe(CheckSquare)
      expect(getPageHeaderIcon('My Tasks')).toBe(ListTodo)
      expect(getPageHeaderIcon('Tasks Board')).toBe(CheckSquare)
      expect(getPageHeaderIcon('EOD Reports')).toBe(ClipboardList)
      expect(getPageHeaderIcon('Reports & Analytics')).toBe(FileText)
      expect(getPageHeaderIcon('Company Directory')).toBe(Building2)
      expect(getPageHeaderIcon('Projects List')).toBe(FolderKanban)
      expect(getPageHeaderIcon('Holiday Calendar')).toBe(CalendarDays)
      expect(getPageHeaderIcon('Attendance Logs')).toBe(CalendarCheck2)
      expect(getPageHeaderIcon('Leave Requests')).toBe(Calendar)
      expect(getPageHeaderIcon('Payroll Processing')).toBe(CreditCard)
      expect(getPageHeaderIcon('Company Announcements')).toBe(Megaphone)
      expect(getPageHeaderIcon('Company Rulebook')).toBe(BookOpen)
      expect(getPageHeaderIcon('Personal Notes')).toBe(StickyNote)
      expect(getPageHeaderIcon('Unknown Custom Page')).toBe(Star)
    })
  })
})
