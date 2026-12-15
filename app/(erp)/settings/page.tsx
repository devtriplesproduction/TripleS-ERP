import { Suspense } from 'react'
import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { UserChangePasswordButton } from '@/components/settings/UserChangePasswordModal'
import { UserProfileIdCardButton } from '@/components/id-card/UserProfileIdCardButton'
import { TimeTrackerDownloadButtons } from '@/components/settings/TimeTrackerDownloadButtons'
import { MobileAppDownloadButtons } from '@/components/settings/MobileAppDownloadButtons'
import { AccentColorCard } from '@/components/settings/AccentColorCard'
import { GoogleCalendarSettingsCard } from '@/components/settings/GoogleCalendarSettingsCard'
import { getUserAccentPreferenceAction } from '@/lib/actions/preferences'
import { getGoogleIntegrationStatus } from '@/lib/services/google-calendar.service'
import { Settings, User, Briefcase, Mail, Building, Key, Clock, CreditCard, Smartphone } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Settings & Profile | TripleS ERP',
  description: 'Manage your profile details and application preferences',
}

export default async function SettingsPage() {
  const user = await requireRole('/settings')
  const [accentColor, googleStatus] = await Promise.all([
    getUserAccentPreferenceAction(),
    getGoogleIntegrationStatus(user.id),
  ])

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-24 sm:pb-14 min-w-0">
      <PageHeader
        title="Settings & Profile"
        subtitle="Profile and security"
        icon={Settings}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start min-w-0">
        {/* User Profile Overview & Appearance */}
        <div className="md:col-span-2 space-y-6 min-w-0 order-2 md:order-1">
        <Card size="sm" className="shadow-sm border border-border/60">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xl flex items-center gap-2">
                <User className="h-5 w-5 text-primary" />
                User Profile
              </CardTitle>
              <Badge variant="outline" className="px-3 py-1 font-semibold text-xs uppercase tracking-wider">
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

            {/* Employee ID Badge Quick Action - User side only (hidden on Admin side) */}
            {user.role !== 'Admin' && user.role !== 'HR' && (
              <div className="p-4 rounded-xl border border-border/60 bg-gradient-to-r from-muted/30 via-background to-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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

        <AccentColorCard initialAccent={accentColor ?? undefined} />

        <Suspense
          fallback={
            <Card size="sm" className="shadow-sm border border-border/60 animate-pulse">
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
        </div>

        {/* Preferences & Security Sidebar */}
        <div className="flex flex-col gap-4 min-w-0 order-1 md:order-2">
          {/* Time Tracker Software Download */}
          <Card size="sm" className="shadow-sm border border-border/60 order-2 md:order-1">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                Time Tracker
              </CardTitle>
              <CardDescription>
                Windows (.exe) &amp; macOS (.dmg) • v1.0.2
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TimeTrackerDownloadButtons />
            </CardContent>
          </Card>

          {/* Mobile App Download / Install (Android & iOS) */}
          <Card size="sm" className="shadow-sm border border-border/60 order-1 md:order-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-primary" />
                TripleS ERP Mobile App
              </CardTitle>
              <CardDescription>
                Android &amp; iOS (iPhone / iPad)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <MobileAppDownloadButtons />
            </CardContent>
          </Card>

          <Card size="sm" className="shadow-sm border border-border/60 order-3">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <Key className="h-4 w-4 text-primary" />
                Security & Password
              </CardTitle>
              <CardDescription>
                Active session authentication and login credentials.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex justify-center">
                <UserChangePasswordButton
                  userEmail={user.email}
                  userName={user.employee_name}
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
