'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  CheckSquare,
  FolderKanban,
  Calendar,
  CalendarClock,
  Clock,
  MoreHorizontal,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { hasRouteAccess, type AppRole } from '@/config/rbac'
import { getMobileNavItems } from './sidebar'
import { useSidebar } from './sidebar-context'

export interface MobileBottomTab {
  label: string
  href: string
  iconKey: 'home' | 'quick-tasks' | 'projects' | 'deadlines' | 'leave' | 'meetings'
}

interface MobileBottomNavProps {
  userRole: AppRole
  isHod?: boolean
  hasProjectAccess?: boolean
  hasTasks?: boolean
  department?: string | null
  designation?: string | null
}

export function getMobileBottomTabs(
  userRole: AppRole,
  isHod?: boolean,
  hasProjectAccess?: boolean,
  hasTasks?: boolean,
  department?: string | null,
  designation?: string | null
): MobileBottomTab[] {
  const allowed = getMobileNavItems(userRole, isHod, hasProjectAccess, hasTasks, department, designation)
  const allowedByHref = new Map(allowed.map((item) => [item.href, item]))

  const tabs: MobileBottomTab[] = [
    { label: 'Home', href: '/dashboard', iconKey: 'home' },
  ]

  if (hasRouteAccess(userRole, '/quick-tasks')) {
    tabs.push({ label: 'Quick Tasks', href: '/quick-tasks', iconKey: 'quick-tasks' })
  } else if (allowedByHref.has('/deadlines')) {
    tabs.push({ label: 'Deadlines', href: '/deadlines', iconKey: 'deadlines' })
  }

  if (allowedByHref.has('/projects')) {
    tabs.push({ label: 'Projects', href: '/projects', iconKey: 'projects' })
  }

  if (allowedByHref.has('/meetings') || hasRouteAccess(userRole, '/meetings')) {
    tabs.push({ label: 'Meetings', href: '/meetings', iconKey: 'meetings' })
  } else if (allowedByHref.has('/attendance')) {
    tabs.push({ label: 'Attendance', href: '/attendance', iconKey: 'deadlines' })
  }

  if (tabs.length < 4 && allowedByHref.has('/leave')) {
    tabs.push({ label: 'Leave', href: '/leave', iconKey: 'leave' })
  }

  // Reserve 5th slot for "More" drawer trigger, so cap route tabs at 4
  return tabs.slice(0, 4)
}

function renderTabIcon(iconKey: MobileBottomTab['iconKey'], active: boolean) {
  const cls = cn('h-5 w-5 shrink-0 transition-transform', active && 'scale-105')
  switch (iconKey) {
    case 'home':
      return <LayoutDashboard className={cls} />
    case 'quick-tasks':
      return <CheckSquare className={cls} />
    case 'projects':
      return <FolderKanban className={cls} />
    case 'deadlines':
      return <Clock className={cls} />
    case 'leave':
      return <Calendar className={cls} />
    case 'meetings':
      return <CalendarClock className={cls} />
  }
}

export function MobileBottomNav({
  userRole,
  isHod,
  hasProjectAccess,
  hasTasks,
  department,
  designation,
}: MobileBottomNavProps) {
  const pathname = usePathname()
  const { isOpen, toggleSidebar } = useSidebar()
  const tabs = getMobileBottomTabs(userRole, isHod, hasProjectAccess, hasTasks, department, designation)

  const isTabActive = (href: string) => {
    if (href === '/dashboard') return pathname === '/dashboard'
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  return (
    <nav
      aria-label="Mobile primary navigation"
      className="mobile-bottom-nav md:hidden fixed bottom-0 inset-x-0 z-30 bg-background/92 dark:bg-zinc-950/92 backdrop-blur-xl border-t border-border/80 pb-[env(safe-area-inset-bottom)] px-1 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] dark:shadow-[0_-4px_24px_rgba(0,0,0,0.5)] select-none"
    >
      <div className="flex items-stretch justify-around max-w-lg mx-auto">
        {tabs.map((tab) => {
          const active = isTabActive(tab.href)
          return (
            <Link
              key={tab.href}
              href={tab.href as any}
              className={cn(
                'relative flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[52px] min-w-[48px] py-1.5 px-1 rounded-lg transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-90',
                active
                  ? 'text-primary font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-primary"
                />
              )}
              {renderTabIcon(tab.iconKey, active)}
              <span className="text-[10px] leading-tight tracking-tight truncate max-w-full">
                {tab.label}
              </span>
            </Link>
          )
        })}

        <button
          type="button"
          onClick={toggleSidebar}
          aria-label="More modules"
          aria-expanded={isOpen}
          className={cn(
            'relative flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[52px] min-w-[48px] py-1.5 px-1 rounded-lg transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-90 cursor-pointer',
            isOpen
              ? 'text-primary font-semibold'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <MoreHorizontal className="h-5 w-5 shrink-0" />
          <span className="text-[10px] leading-tight tracking-tight">More</span>
        </button>
      </div>
    </nav>
  )
}
