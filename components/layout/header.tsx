'use client'

import { LogOut, PanelLeftClose, PanelLeftOpen, CalendarClock, Settings } from 'lucide-react'
import Link from 'next/link'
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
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
  const { isCollapsed, toggleCollapse } = useSidebar()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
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
    <header className="min-h-14 sm:min-h-16 border-b border-border/70 glass-shell flex items-center justify-between px-2 sm:px-6 pt-[env(safe-area-inset-top)] shrink-0 gap-1.5 sm:gap-4 select-none">
      {/* Left side: Brand Logo on mobile | Collapse toggle + Search on desktop */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        <Link
          href="/dashboard"
          className="md:hidden flex items-center gap-2.5 pl-1 min-w-0 text-foreground hover:opacity-90 transition-opacity"
          aria-label="TripleS ERP Dashboard"
        >
          <span
            aria-hidden="true"
            className="h-9 w-9 rounded-lg shrink-0 bg-contain bg-center bg-no-repeat"
            style={{ backgroundImage: "url('/logo.png')" }}
          />
          <span className="text-lg font-bold tracking-tight truncate">
            TripleS ERP
          </span>
        </Link>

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

        <div className="hidden md:flex flex-1 min-w-0">
          <GlobalSearch />
        </div>
      </div>

      {/* Right side: Mobile = Search, Notifications, Profile Menu | Desktop = Full toolbar */}
      <div className="flex items-center gap-1 sm:gap-2 lg:gap-3 shrink-0">
        <div className="md:hidden">
          <GlobalSearch />
        </div>

        <span className="hidden md:inline-flex">
          <MeetingsNavbarWidget />
        </span>

        <span className="hidden md:inline-flex">
          <RemindersNavbarTrigger user={user} />
        </span>

        <span className="hidden md:inline-flex">
          <QuickTasksNavbarTrigger user={user} />
        </span>

        <span className="hidden md:inline-flex">
          <NotesNavbarTrigger userId={user.id} />
        </span>

        <span className="hidden md:inline-flex">
          <ThemeToggle />
        </span>

        <NotificationBell userId={user.id} />

        {/* User-side only ID Badge trigger (hidden on Admin side & mobile) */}
        {user.role !== 'Admin' && user.role !== 'HR' && (
          <span className="hidden md:inline-flex">
            <NavbarIdBadgeTrigger user={user} />
          </span>
        )}

        {/* Mobile Profile Avatar Menu (< 768px) */}
        <div className="md:hidden flex items-center pl-1 border-l border-border/60 shrink-0">
          <Popover open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <PopoverTrigger
              aria-label="Open profile menu"
              className="w-11 h-11 rounded-lg flex items-center justify-center hover:bg-accent transition-colors cursor-pointer"
            >
              <Avatar className="h-8 w-8 border border-border shrink-0 overflow-hidden">
                {photoUrl && !imageError ? (
                  <AvatarImage
                    src={photoUrl}
                    alt={displayName}
                    className="h-full w-full object-cover"
                    keepMounted
                    onError={() => setImageError(true)}
                  />
                ) : null}
                <AvatarFallback className="bg-muted text-xs font-medium text-foreground">
                  {initials}
                </AvatarFallback>
              </Avatar>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              sideOffset={8}
              className="w-64 p-2 glass-popover rounded-2xl shadow-2xl border-border/70"
            >
              <div className="px-2.5 py-2 border-b border-border/60 mb-1.5">
                <p className="text-sm font-semibold text-foreground truncate capitalize">
                  {displayName}
                </p>
                <p className="text-xs text-muted-foreground truncate">{user.role}</p>
              </div>
              <div className="space-y-1">
                <Link
                  href="/meetings"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] rounded-lg text-sm text-foreground hover:bg-accent transition-colors"
                >
                  <CalendarClock className="h-4 w-4 text-primary shrink-0" />
                  <span>Meetings &amp; Reminders</span>
                </Link>
                <Link
                  href="/settings"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] rounded-lg text-sm text-foreground hover:bg-accent transition-colors"
                >
                  <Settings className="h-4 w-4 text-primary shrink-0" />
                  <span>Settings &amp; App</span>
                </Link>
                <div className="flex items-center justify-between px-2.5 py-1.5 min-h-[44px] rounded-lg hover:bg-accent/50">
                  <span className="text-sm text-foreground">Appearance</span>
                  <ThemeToggle />
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Desktop Profile & Sign out (>= 768px) */}
        <div className="hidden md:flex items-center gap-3 pl-2 border-l border-border shrink-0">
          <Avatar className="h-9 w-9 border border-border shrink-0 overflow-hidden">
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
          <div className="flex flex-col min-w-0 max-w-[130px] md:max-w-[180px]">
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
              className="w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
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
