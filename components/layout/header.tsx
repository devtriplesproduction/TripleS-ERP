'use client'

import { Bell, LogOut, Search, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { NotificationBell } from '@/components/announcements/NotificationBell'
import { clearNotificationSessionCache } from '@/lib/notifications-client'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import React, { useState, useEffect } from 'react'
import { ThemeToggle } from '@/components/theme-toggle'
import { logoutAction } from '@/actions/auth.actions'
import { type AuthUser } from '@/lib/auth'
import { useSidebar } from './sidebar-context'
import dynamic from 'next/dynamic'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import { NotesNavbarTrigger } from '@/components/notes/NotesNavbarTrigger'
import { RemindersNavbarTrigger } from '@/components/reminders/RemindersNavbarTrigger'
import { QuickTasksNavbarTrigger } from '@/components/quick-tasks/QuickTasksNavbarTrigger'
import { MeetingsNavbarWidget } from '@/components/meetings/MeetingsNavbarWidget'
import { NavbarIdBadgeTrigger } from '@/components/id-card/NavbarIdBadgeTrigger'

const GlobalSearch = dynamic(
  () => import('@/components/global-search/global-search').then((mod) => mod.GlobalSearch),
  {
    ssr: false,
    loading: () => <div className="h-8 w-8 md:h-9 md:w-44 lg:w-56 xl:w-64 rounded-lg bg-muted/40 animate-pulse" />,
  }
)
import { createClient } from '@/lib/supabase/client'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'

interface HeaderProps {
  user: AuthUser
}

export function Header({ user }: HeaderProps) {
  const { toggleSidebar, isCollapsed, toggleCollapse } = useSidebar()
  const [photoUrl, setPhotoUrl] = useState<string | null>(() => {
    const raw = user.profile_photo || user.avatar_url || null
    return raw ? getProfilePhotoUrl(raw) : null
  })
  const [imageError, setImageError] = useState(false)

  useEffect(() => {
    setImageError(false)
    const raw = user.profile_photo || user.avatar_url || null
    setPhotoUrl(raw ? getProfilePhotoUrl(raw) : null)
  }, [user])

  useEffect(() => {
    const handlePhotoUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ photoUrl?: string }>
      if (customEvent.detail?.photoUrl) {
        setImageError(false)
        setPhotoUrl(customEvent.detail.photoUrl)
      }
    }
    window.addEventListener('profile-photo-updated', handlePhotoUpdated)
    return () => {
      window.removeEventListener('profile-photo-updated', handlePhotoUpdated)
    }
  }, [])

  const initials = user.employee_name
    ? user.employee_name
        .split(' ')
        .map(n => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : user.email[0]?.toUpperCase() || 'U'

  const displayName = user.employee_name || user.email

  return (
    <header className="min-h-14 sm:min-h-16 border-b border-border/70 glass-shell flex items-center justify-between px-2 sm:px-6 pt-[env(safe-area-inset-top)] shrink-0 gap-1 sm:gap-4 select-none">
      {/* Left side: Hamburger button on mobile + Collapse toggle on desktop/tablet + Search */}
      <div className="flex items-center gap-0.5 sm:gap-3 shrink-0 md:flex-1 min-w-0">
        <button
          type="button"
          onClick={toggleSidebar}
          className="md:hidden w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0 cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={toggleCollapse}
                className="hidden md:flex w-9 h-9 rounded-lg items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!isCollapsed}
              />
            }
          >
            {isCollapsed ? (
              <PanelLeftOpen className="h-5 w-5" />
            ) : (
              <PanelLeftClose className="h-5 w-5" />
            )}
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          </TooltipContent>
        </Tooltip>

        <GlobalSearch />
      </div>
      
      {/* Right side: Meetings, Reminders, Tasks, Notes, Theme toggle, Notifications, Profile, Signout */}
      <div className="flex items-center gap-0.5 sm:gap-2 lg:gap-3 shrink-0">
        <MeetingsNavbarWidget />

        <RemindersNavbarTrigger user={user} />

        <span className="hidden md:inline-flex">
          <QuickTasksNavbarTrigger user={user} />
        </span>

        <span className="hidden md:inline-flex">
          <NotesNavbarTrigger userId={user.id} />
        </span>

        <ThemeToggle />

        <NotificationBell userId={user.id} />

        {/* User-side only ID Badge trigger (hidden on Admin side & mobile) */}
        {user.role !== 'Admin' && user.role !== 'HR' && (
          <span className="hidden md:inline-flex">
            <NavbarIdBadgeTrigger user={user} />
          </span>
        )}
        
        <div className="flex items-center gap-1 sm:gap-3 pl-1 sm:pl-2 border-l border-border shrink-0">
          <Avatar className="h-7 w-7 sm:h-9 sm:w-9 border border-border shrink-0 overflow-hidden">
            {photoUrl && !imageError ? (
              <AvatarImage
                src={photoUrl}
                alt={displayName}
                className="h-full w-full object-cover"
                keepMounted
                onError={() => setImageError(true)}
              />
            ) : null}
            <AvatarFallback className="bg-muted text-xs font-medium text-foreground">{initials}</AvatarFallback>
          </Avatar>
          <div className="hidden sm:flex flex-col min-w-0 max-w-[130px] md:max-w-[180px]">
            <span className="text-sm font-semibold leading-none truncate text-foreground capitalize">{displayName}</span>
            <span className="text-xs text-muted-foreground mt-1 truncate">{user.role}</span>
          </div>
          <form
            action={logoutAction}
            onSubmit={() => clearNotificationSessionCache()}
            className="flex items-center"
          >
            <button
              type="submit"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </header>
  )
}
