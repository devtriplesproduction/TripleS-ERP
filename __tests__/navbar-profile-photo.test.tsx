import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Header } from '@/components/layout/header'
import { type AuthUser } from '@/lib/auth'

// Mock dependencies
vi.mock('@/components/layout/sidebar-context', () => ({
  useSidebar: () => ({ toggleSidebar: vi.fn(), isCollapsed: false }),
}))

vi.mock('@/components/global-search/global-search', () => ({
  GlobalSearch: () => <div data-testid="global-search" />,
}))

vi.mock('@/components/quick-tasks/QuickTasksNavbarTrigger', () => ({
  QuickTasksNavbarTrigger: () => <div data-testid="quick-tasks-trigger" />,
}))

vi.mock('@/components/notes/NotesNavbarTrigger', () => ({
  NotesNavbarTrigger: () => <div data-testid="notes-trigger" />,
}))

vi.mock('@/components/theme-toggle', () => ({
  ThemeToggle: () => <div data-testid="theme-toggle" />,
}))

vi.mock('@/components/announcements/NotificationBell', () => ({
  NotificationBell: () => <div data-testid="notification-bell" />,
}))

vi.mock('@/components/id-card/NavbarIdBadgeTrigger', () => ({
  NavbarIdBadgeTrigger: () => <div data-testid="navbar-id-badge" />,
}))

vi.mock('@/actions/auth.actions', () => ({
  logoutAction: vi.fn(),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null }),
        })),
      })),
    })),
  })),
}))

describe('Navbar Header Profile Photo', () => {
  it('renders employee profile photo when profile_photo URL is present', () => {
    const userWithPhoto: AuthUser = {
      id: 'user-1',
      email: 'omkar.sawant@tsp.com',
      role: 'Employee',
      employee_id: 'EMP-003',
      employee_name: 'Omkar Sawant',
      profile_photo: 'https://sfjerymoxnolxblhelho.supabase.co/storage/v1/object/public/employee-documents/onboarding/1790788912423-kf20t.png',
      avatar_url: 'https://sfjerymoxnolxblhelho.supabase.co/storage/v1/object/public/employee-documents/onboarding/1790788912423-kf20t.png',
    }

    const html = renderToStaticMarkup(<Header user={userWithPhoto} />)

    expect(html).toContain('Omkar Sawant')
    expect(html).toContain('Employee')
    expect(html).toContain('https://sfjerymoxnolxblhelho.supabase.co/storage/v1/object/public/employee-documents/onboarding/1790788912423-kf20t.png')
    expect(html).toContain('OS') // Fallback is also in markup for when img is loading
  })

  it('renders employee profile photo when avatar_url is provided', () => {
    const userWithAvatar: AuthUser = {
      id: 'user-2',
      email: 'harish@tsp.com',
      role: 'Employee',
      employee_id: 'EMP-002',
      employee_name: 'Harishchandra Nanavare',
      avatar_url: 'https://sfjerymoxnolxblhelho.supabase.co/storage/v1/object/public/employee-documents/profile-photos/ec90434e-901b-4dfa-b000-dca45d46cf71.jpeg',
    }

    const html = renderToStaticMarkup(<Header user={userWithAvatar} />)

    expect(html).toContain('Harishchandra Nanavare')
    expect(html).toContain('https://sfjerymoxnolxblhelho.supabase.co/storage/v1/object/public/employee-documents/profile-photos/ec90434e-901b-4dfa-b000-dca45d46cf71.jpeg')
    expect(html).toContain('HN')
  })

  it('renders fallback initials when user has no uploaded photo', () => {
    const userWithoutPhoto: AuthUser = {
      id: 'user-3',
      email: 'john.doe@tsp.com',
      role: 'Manager',
      employee_id: 'EMP-099',
      employee_name: 'John Doe',
      profile_photo: null,
      avatar_url: null,
    }

    const html = renderToStaticMarkup(<Header user={userWithoutPhoto} />)

    expect(html).toContain('John Doe')
    expect(html).toContain('Manager')
    expect(html).toContain('JD')
    expect(html).not.toContain('<img')
  })

  it('correctly resolves relative photo storage paths to full public URLs', async () => {
    const { getProfilePhotoUrl } = await import('@/lib/utils/profile-photos')
    
    // Onboarding folder path
    const url1 = getProfilePhotoUrl('onboarding/1790788912423-kf20t.png')
    expect(url1).toBe('https://sfjerymoxnolxblhelho.supabase.co/storage/v1/object/public/employee-documents/onboarding/1790788912423-kf20t.png')

    // Profile-photos folder path
    const url2 = getProfilePhotoUrl('profile-photos/ec90434e-901b-4dfa-b000-dca45d46cf71.jpeg')
    expect(url2).toBe('https://sfjerymoxnolxblhelho.supabase.co/storage/v1/object/public/employee-documents/profile-photos/ec90434e-901b-4dfa-b000-dca45d46cf71.jpeg')

    // Already fully qualified URL
    const fullUrl = 'https://custom-storage.com/my-photo.jpg'
    expect(getProfilePhotoUrl(fullUrl)).toBe(fullUrl)

    // Null and empty strings
    expect(getProfilePhotoUrl(null)).toBeNull()
    expect(getProfilePhotoUrl('')).toBeNull()
  })
})
