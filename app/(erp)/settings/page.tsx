import { Suspense } from 'react'
import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { UserChangePasswordButton } from '@/components/settings/UserChangePasswordModal'
import { SettingsSignOutButton } from '@/components/settings/SettingsSignOutButton'
import { UserProfileIdCardButton } from '@/components/id-card/UserProfileIdCardButton'
import { TimeTrackerDownloadButtons } from '@/components/settings/TimeTrackerDownloadButtons'
import { MobileAppDownloadButtons } from '@/components/settings/MobileAppDownloadButtons'
import { AccentColorCard } from '@/components/settings/AccentColorCard'
import { GoogleCalendarSettingsCard } from '@/components/settings/GoogleCalendarSettingsCard'
import { SettingsShell } from '@/components/settings/SettingsShell'
import { resolveInitialSettingsTab } from '@/lib/settings/tabs'
import { getUserAccentPreferenceAction } from '@/lib/actions/preferences'
import { getGoogleIntegrationStatus } from '@/lib/services/google-calendar.service'
import {
  Settings,
  User,
  Briefcase,
  Mail,
  Building,
  Key,
  Clock,
  CreditCard,
  Smartphone,
  ShieldCheck,
} from 'lucide-react'

export const metadata: Metadata = {
  title: 'Settings & Profile | TripleS ERP',
  description: 'Manage your profile details and application preferences',
}

function getUserInitials(name?: string | null, email?: string | null): string {
  const source = (name || '').trim()
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
    }
    return source.slice(0, 2).toUpperCase()
  }
  return (email || 'US').slice(0, 2).toUpperCase()
}

interface SettingsPageProps {
  searchParams?: Promise<{ tab?: string; google?: string }>
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const user = await requireRole('/settings')
  const [accentColor, googleStatus, resolvedSearchParams] = await Promise.all([
    getUserAccentPreferenceAction(),
    getGoogleIntegrationStatus(user.id),
    searchParams ?? Promise.resolve({} as { tab?: string; google?: string }),
  ])

  const initialTab = resolveInitialSettingsTab(
    resolvedSearchParams?.tab,
    resolvedSearchParams?.google
  )
  const initials = getUserInitials(user.employee_name, user.email)

  const profileContent = (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch min-w-0">
      {/* Left: User Profile */}
      <Card size="sm" className="lg:col-span-2 h-full flex flex-col justify-between !bg-card shadow-xs border border-border min-w-0">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar size="lg" className="ring-1 ring-border/60">
                {user.avatar_url ? (
                  <AvatarImage
                    src={user.avatar_url}
                    alt={user.employee_name || 'User avatar'}
                  />
                ) : null}
                <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <CardTitle className="text-lg sm:text-xl truncate">
                  User Profile
                </CardTitle>
                <CardDescription className="truncate">
                  {user.employee_name || user.email}
                </CardDescription>
              </div>
            </div>
            <Badge
              variant="outline"
              className="px-3 py-1 font-semibold text-xs uppercase tracking-wider shrink-0"
            >
              {user.role}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-lg border border-border/50 bg-muted/20 space-y-1">
              <span className="text-xs font-medium text-muted-foreground uppercase flex items-center gap-1.5">
                <User className="h-3.5 w-3.5" /> Full Name
              </span>
              <p className="font-semibold text-foreground text-sm sm:text-base">
                {user.employee_name || 'Not Specified'}
              </p>
            </div>

            <div className="p-3 rounded-lg border border-border/50 bg-muted/20 space-y-1">
              <span className="text-xs font-medium text-muted-foreground uppercase flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" /> Corporate Email
              </span>
              <p className="font-semibold text-foreground text-sm sm:text-base break-all">
                {user.email}
              </p>
            </div>

            <div className="p-3 rounded-lg border border-border/50 bg-muted/20 space-y-1">
              <span className="text-xs font-medium text-muted-foreground uppercase flex items-center gap-1.5">
                <Building className="h-3.5 w-3.5" /> Department
              </span>
              <p className="font-semibold text-foreground text-sm sm:text-base">
                {user.department || 'General'}
              </p>
            </div>

            <div className="p-3 rounded-lg border border-border/50 bg-muted/20 space-y-1">
              <span className="text-xs font-medium text-muted-foreground uppercase flex items-center gap-1.5">
                <Briefcase className="h-3.5 w-3.5" /> Designation
              </span>
              <p className="font-semibold text-foreground text-sm sm:text-base">
                {user.designation || 'Staff Member'}
              </p>
            </div>
          </div>

          {/* Employee ID Badge Quick Action - User side only (hidden on Admin/HR side) */}
          {user.role !== 'Admin' && user.role !== 'HR' && (
            <div className="p-4 rounded-xl border border-border/50 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-primary" /> Official Staff Identity Badge
                </p>
                <p className="text-xs text-muted-foreground">
                  View, flip, and print your standardized corporate identity card with verification QR.
                </p>
              </div>
              <UserProfileIdCardButton user={user} />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Right: Security & Password */}
      <Card size="sm" className="lg:col-span-1 h-full flex flex-col justify-between !bg-card shadow-xs border border-border min-w-0">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Key className="h-4 w-4 text-primary" />
            Security &amp; Password
          </CardTitle>
          <CardDescription>
            Active session authentication and login credentials.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex-1 flex flex-col justify-between gap-4">
          <div className="rounded-lg border border-border/50 bg-muted/20 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Session Status
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Active
              </span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Signed in as <span className="font-medium text-foreground break-all">{user.email}</span>.
            </p>
            <div className="pt-1 border-t border-border/50 flex items-start gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <span>
                Keep your account secure with a strong password containing mixed case letters, numbers, and symbols.
              </span>
            </div>
          </div>

          <div className="pt-1 space-y-2.5">
            <UserChangePasswordButton
              userEmail={user.email}
              userName={user.employee_name}
              className="w-full"
            />
            <SettingsSignOutButton />
          </div>
        </CardContent>
      </Card>
    </div>
  )

  const appsContent = (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch min-w-0">
      {/* Time Tracker (Desktop) — second on mobile, first on desktop */}
      <Card size="sm" className="h-full flex flex-col !bg-card shadow-xs border border-border order-2 md:order-1 min-w-0">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" />
            Time Tracker
          </CardTitle>
          <CardDescription>
            Windows (.exe) &amp; macOS (.dmg) • v1.0.2
          </CardDescription>
        </CardHeader>
        <CardContent className="flex-1 flex flex-col justify-between">
          <TimeTrackerDownloadButtons />
        </CardContent>
      </Card>

      {/* TripleS ERP Mobile App — first on mobile, second on desktop */}
      <Card size="sm" className="h-full flex flex-col !bg-card shadow-xs border border-border order-first md:order-2 min-w-0">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-primary" />
            TripleS ERP Mobile App
          </CardTitle>
          <CardDescription>
            Android &amp; iOS (iPhone / iPad)
          </CardDescription>
        </CardHeader>
        <CardContent className="flex-1 flex flex-col justify-between">
          <MobileAppDownloadButtons />
        </CardContent>
      </Card>
    </div>
  )

  const appearanceContent = (
    <AccentColorCard initialAccent={accentColor ?? undefined} />
  )

  const integrationsContent = (
    <Suspense
      fallback={
        <Card size="sm" className="!bg-card shadow-xs border border-border animate-pulse">
          <CardHeader className="pb-2">
            <div className="h-5 w-44 rounded bg-muted/60" />
            <div className="h-3.5 w-64 rounded bg-muted/40 mt-1.5" />
          </CardHeader>
          <CardContent>
            <div className="h-10 w-full rounded-lg bg-muted/40" />
          </CardContent>
        </Card>
      }
    >
      <GoogleCalendarSettingsCard initialStatus={googleStatus} />
    </Suspense>
  )

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-24 sm:pb-14 min-w-0">
      <PageHeader
        title="Settings & Profile"
        subtitle="Profile and security"
        icon={Settings}
      />

      <SettingsShell
        initialTab={initialTab}
        profileContent={profileContent}
        appsContent={appsContent}
        appearanceContent={appearanceContent}
        integrationsContent={integrationsContent}
      />
    </div>
  )
}
