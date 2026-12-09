'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dayjs from 'dayjs'
import {
  CalendarClock,
  CalendarHeart,
  ChevronRight,
  Clock,
  FileText,
  Megaphone,
  Plane,
  Plus,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react'
import { AuthUser } from '@/lib/auth'
import { AssignableEmployee } from '@/lib/actions/team'
import { markAnnouncementAsRead } from '@/lib/actions/announcements'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import { getInitials } from '@/lib/utils/top-contributor'
import { DashboardWelcomeHeader } from '@/components/dashboard/DashboardWelcomeHeader'
import { DashboardDailyQuickTasksCard } from '@/components/dashboard/DashboardDailyQuickTasksCard'
import type { QuickTask } from '@/types/quick-tasks'

interface HRDashboardViewProps {
  user: AuthUser
  employees: AssignableEmployee[]
  onboardings: any[]
  todayEODs: any[]
  leaves: any[]
  holidays: any[]
  announcements: any[]
  dailyQuickTasks?: QuickTask[]
  todayIST: string
}

const calculateOnboardingProgress = (emp: any) => {
  const fieldsToCheck = [
    'first_name',
    'last_name',
    'phone',
    'department',
    'designation',
    'joining_date',
    'email',
    'profile_photo',
  ]
  let filled = 0
  for (const field of fieldsToCheck) {
    if (emp[field]) filled += 1
  }
  return Math.round((filled / fieldsToCheck.length) * 100)
}

export function HRDashboardView({
  user,
  employees = [],
  onboardings = [],
  todayEODs = [],
  leaves = [],
  holidays = [],
  announcements = [],
  dailyQuickTasks = [],
  todayIST,
}: HRDashboardViewProps) {
  const router = useRouter()
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<any | null>(null)

  const displayName = user.employee_name || 'HR'

  // 1. EOD Review Snapshot (Pending Review -> Approved -> Pending Submission)
  const { pendingEods, approvedEods, unsubmittedEmployees, totalSubmitted, totalExpected } =
    useMemo(() => {
      const pending = todayEODs.filter(
        (e) => (e.status || '').toLowerCase() !== 'approved'
      )
      const approved = todayEODs.filter(
        (e) => (e.status || '').toLowerCase() === 'approved'
      )
      const submittedIds = new Set(todayEODs.map((e) => e.employee_id).filter(Boolean))
      const unsubmitted = employees.filter((emp) => !submittedIds.has(emp.id))
      const submittedCount = pending.length + approved.length
      return {
        pendingEods: pending,
        approvedEods: approved,
        unsubmittedEmployees: unsubmitted,
        totalSubmitted: submittedCount,
        totalExpected: submittedCount + unsubmitted.length,
      }
    }, [todayEODs, employees])

  // 2. Leaves metrics & lists
  const pendingLeaves = useMemo(
    () => leaves.filter((l) => (l.status || '').toLowerCase() === 'pending'),
    [leaves]
  )

  const approvedLeaves = useMemo(
    () => leaves.filter((l) => (l.status || '').toLowerCase() === 'approved'),
    [leaves]
  )

  const onLeaveTodayCount = useMemo(() => {
    return approvedLeaves.filter(
      (l) => todayIST >= l.start_date && todayIST <= l.end_date
    ).length
  }, [approvedLeaves, todayIST])

  // 3. Onboarding in progress (incomplete profiles or non-completed status)
  const activeOnboardings = useMemo(() => {
    return onboardings
      .map((emp) => ({
        ...emp,
        progress: calculateOnboardingProgress(emp),
      }))
      .filter((emp) => emp.progress < 100 || (emp.status || '').toLowerCase() === 'pending')
  }, [onboardings])

  // 4. Upcoming Holidays (current month)
  const upcomingHolidays = useMemo(() => {
    const now = dayjs(todayIST)
    return holidays.filter((h) => {
      if (!h.date) return false
      const d = dayjs(h.date)
      return d.month() === now.month() && d.year() === now.year()
    })
  }, [holidays, todayIST])

  const handleOpenAnnouncement = async (announcement: any) => {
    setSelectedAnnouncement(announcement)
    if (announcement && announcement.isRead === false) {
      await markAnnouncementAsRead(announcement.id)
      router.refresh()
    }
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <DashboardWelcomeHeader
          name={displayName}
          subtitle="Overview of your team's pulse and tasks."
        />

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <Link
            href="/eod"
            className={cn(
              buttonVariants({ variant: 'outline' }),
              'h-9 px-3.5 rounded-xl text-xs font-semibold gap-1.5 bg-card hover:bg-accent'
            )}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Submit / Review EOD</span>
          </Link>
          <Link
            href="/employees/add"
            className={cn(
              buttonVariants({ variant: 'default' }),
              'h-9 px-3.5 rounded-xl text-xs font-semibold gap-1.5 shadow-xs'
            )}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Employee</span>
          </Link>
        </div>
      </div>

      {/* 4 KPI Cards (HRStatsRow) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          href="/employees"
          className="rounded-2xl border border-border bg-card px-4 py-3.5 flex items-center gap-3 shadow-xs hover:border-border-strong transition-colors"
        >
          <div className="w-9 h-9 rounded-xl bg-secondary border border-border flex items-center justify-center text-foreground shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider leading-none">
              Total Staff
            </p>
            <p className="text-xl font-bold text-foreground mt-1.5 leading-none tabular-nums">
              {employees.length}
            </p>
          </div>
        </Link>

        <Link
          href="/attendance"
          className="rounded-2xl border border-border bg-card px-4 py-3.5 flex items-center gap-3 shadow-xs hover:border-border-strong transition-colors"
        >
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <UserCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider leading-none">
              Present Today
            </p>
            <p className="text-xl font-bold text-foreground mt-1.5 leading-none tabular-nums">
              {totalSubmitted}
            </p>
          </div>
        </Link>

        <Link
          href="/leave"
          className="rounded-2xl border border-border bg-card px-4 py-3.5 flex items-center gap-3 shadow-xs hover:border-border-strong transition-colors"
        >
          <div className="w-9 h-9 rounded-xl bg-secondary border border-border flex items-center justify-center text-foreground shrink-0">
            <Plane className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider leading-none">
              On Leave Today
            </p>
            <p className="text-xl font-bold text-foreground mt-1.5 leading-none tabular-nums">
              {onLeaveTodayCount}
            </p>
          </div>
        </Link>

        <Link
          href="/leave"
          className="rounded-2xl border border-border bg-card px-4 py-3.5 flex items-center gap-3 shadow-xs hover:border-border-strong transition-colors"
        >
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
            <CalendarClock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider leading-none">
              Pending Leaves
            </p>
            <p className="text-xl font-bold text-foreground mt-1.5 leading-none tabular-nums">
              {pendingLeaves.length}
            </p>
          </div>
        </Link>
      </div>

      {/* Daily Recurring Quick Tasks */}
      <DashboardDailyQuickTasksCard
        userId={user.id}
        userRole={user.role}
        initialTasks={dailyQuickTasks}
      />

      {/* 6-Card Bento Grid (3x2, h-[380px] each) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* 1. EOD Review */}
        <Card className="h-[380px] flex flex-col overflow-hidden border-border bg-card rounded-2xl shadow-xs py-0 gap-0">
          <CardHeader className="pb-4 pt-5 px-5 border-b border-border bg-card-nested/40 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-secondary border border-border flex items-center justify-center shrink-0">
                  <UserCheck className="h-4 w-4 text-foreground" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base font-bold text-foreground tracking-tight">
                    EOD Review
                  </CardTitle>
                  <CardDescription className="text-xs font-medium mt-0.5">
                    Daily reports pulse
                  </CardDescription>
                </div>
              </div>
              <Badge
                variant="outline"
                className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md border-border bg-card tabular-nums"
              >
                {totalSubmitted}/{totalExpected}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="p-3 flex-1 overflow-y-auto space-y-2">
            {totalExpected === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <FileText className="h-8 w-8 text-muted-foreground/40 mb-2" />
                <p className="text-sm font-semibold text-foreground">No active staff</p>
                <p className="text-xs text-muted-foreground mt-1">
                  No employees expected for EOD submissions today.
                </p>
              </div>
            ) : (
              <>
                {pendingEods.map((eod: any) => {
                  const name = `${eod.profiles?.first_name || ''} ${eod.profiles?.last_name || ''}`.trim() || 'Employee'
                  const matchedEmp = employees.find((e) => e.id === eod.employee_id)
                  return (
                    <Link
                      key={eod.id}
                      href="/eod"
                      className="rounded-xl border border-border bg-card-nested/50 hover:bg-accent/50 px-3 py-2.5 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar className="h-8 w-8 shrink-0 border border-border">
                          {matchedEmp?.profile_photo && (
                            <AvatarImage src={matchedEmp.profile_photo} alt={name} className="object-cover" />
                          )}
                          <AvatarFallback className="text-[11px] font-semibold bg-secondary text-foreground">
                            {getInitials(name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{name}</p>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5 mt-0.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                            Pending Review · Today
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    </Link>
                  )
                })}

                {approvedEods.map((eod: any) => {
                  const name = `${eod.profiles?.first_name || ''} ${eod.profiles?.last_name || ''}`.trim() || 'Employee'
                  const matchedEmp = employees.find((e) => e.id === eod.employee_id)
                  return (
                    <Link
                      key={eod.id}
                      href="/eod"
                      className="rounded-xl border border-border bg-card-nested/50 hover:bg-accent/50 px-3 py-2.5 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar className="h-8 w-8 shrink-0 border border-border">
                          {matchedEmp?.profile_photo && (
                            <AvatarImage src={matchedEmp.profile_photo} alt={name} className="object-cover" />
                          )}
                          <AvatarFallback className="text-[11px] font-semibold bg-secondary text-foreground">
                            {getInitials(name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{name}</p>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 mt-0.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Approved · Today
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    </Link>
                  )
                })}

                {unsubmittedEmployees.map((emp) => (
                  <Link
                    key={emp.id}
                    href="/eod"
                    className="rounded-xl border border-border bg-card-nested/50 hover:bg-accent/50 px-3 py-2.5 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar className="h-8 w-8 shrink-0 border border-border">
                        {emp.profile_photo && (
                          <AvatarImage src={emp.profile_photo} alt={emp.name} className="object-cover" />
                        )}
                        <AvatarFallback className="text-[11px] font-semibold bg-secondary text-foreground">
                          {getInitials(emp.name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{emp.name}</p>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-destructive flex items-center gap-1.5 mt-0.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-destructive" />
                          Pending Submission
                        </p>
                      </div>
                    </div>
                    <Clock className="w-4 h-4 text-muted-foreground shrink-0" />
                  </Link>
                ))}
              </>
            )}
          </CardContent>
        </Card>

        {/* 2. Leave Approvals */}
        <Card className="h-[380px] flex flex-col overflow-hidden border-border bg-card rounded-2xl shadow-xs py-0 gap-0">
          <CardHeader className="pb-4 pt-5 px-5 border-b border-border bg-card-nested/40 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <CalendarClock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base font-bold text-foreground tracking-tight">
                    Leave Approvals
                  </CardTitle>
                  <CardDescription className="text-xs font-medium mt-0.5">
                    Requests awaiting review
                  </CardDescription>
                </div>
              </div>
              {pendingLeaves.length > 0 && (
                <Badge
                  variant="outline"
                  className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                >
                  {pendingLeaves.length} Pending
                </Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="p-0 flex-1 overflow-y-auto">
            {pendingLeaves.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <FileText className="h-8 w-8 text-muted-foreground/40 mb-2" />
                <p className="text-sm font-semibold text-foreground">All caught up!</p>
                <p className="text-xs text-muted-foreground mt-1">
                  No pending leave requests in the queue.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {pendingLeaves.map((leave: any) => {
                  const name =
                    `${leave.employee?.first_name || ''} ${leave.employee?.last_name || ''}`.trim() ||
                    'Employee'
                  const rawPhoto = leave.employee?.profile_photo
                  const photoUrl = rawPhoto ? getProfilePhotoUrl(rawPhoto) : null
                  return (
                    <Link
                      key={leave.id}
                      href="/leave"
                      className="p-4 flex items-center justify-between gap-3 hover:bg-accent/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar className="h-9 w-9 shrink-0 border border-border">
                          {photoUrl && (
                            <AvatarImage src={photoUrl} alt={name} className="object-cover" />
                          )}
                          <AvatarFallback className="text-xs font-semibold bg-secondary text-foreground">
                            {getInitials(name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">{name}</p>
                          <p className="text-xs text-muted-foreground capitalize mt-0.5 flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            {leave.leave_type || 'Leave'} ·{' '}
                            {dayjs(leave.start_date).format('DD MMM')}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    </Link>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 3. Announcements */}
        <Card className="h-[380px] flex flex-col overflow-hidden border-border bg-card rounded-2xl shadow-xs py-0 gap-0">
          <CardHeader className="pb-4 pt-5 px-5 border-b border-border bg-card-nested/40 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-secondary border border-border flex items-center justify-center shrink-0">
                  <Megaphone className="h-4 w-4 text-foreground" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base font-bold text-foreground tracking-tight">
                    Announcements
                  </CardTitle>
                  <CardDescription className="text-xs font-medium mt-0.5">
                    Latest company updates
                  </CardDescription>
                </div>
              </div>
              <Link
                href="/announcements"
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                View all
              </Link>
            </div>
          </CardHeader>

          <CardContent className="p-0 flex-1 overflow-y-auto">
            {announcements.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <Megaphone className="h-8 w-8 text-muted-foreground/40 mb-2" />
                <p className="text-sm font-semibold text-foreground">No announcements yet</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Keep the team informed by posting company news here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {announcements.map((post: any) => (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => handleOpenAnnouncement(post)}
                    className="w-full text-left p-4 hover:bg-accent/40 transition-colors cursor-pointer block"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-sm text-foreground line-clamp-1">
                        {post.title}
                      </p>
                      <span className="text-[11px] text-muted-foreground shrink-0">
                        {dayjs(post.published_at || post.created_at).format('DD MMM')}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">
                      {post.message || post.content}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 4. Onboarding */}
        <Card className="h-[380px] flex flex-col overflow-hidden border-border bg-card rounded-2xl shadow-xs py-0 gap-0">
          <CardHeader className="pb-4 pt-5 px-5 border-b border-border bg-card-nested/40 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-secondary border border-border flex items-center justify-center shrink-0">
                  <UserPlus className="h-4 w-4 text-foreground" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base font-bold text-foreground tracking-tight">
                    Onboarding
                  </CardTitle>
                  <CardDescription className="text-xs font-medium mt-0.5">
                    New hires pending setup
                  </CardDescription>
                </div>
              </div>
              <Badge
                variant="outline"
                className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md border-border bg-card tabular-nums"
              >
                {activeOnboardings.length}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="p-0 flex-1 overflow-y-auto">
            {activeOnboardings.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <UserPlus className="h-8 w-8 text-muted-foreground/40 mb-2" />
                <p className="text-xs text-muted-foreground">
                  No active onboardings right now.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {activeOnboardings.map((emp: any) => {
                  const name = `${emp.first_name || 'Unknown'} ${emp.last_name || ''}`.trim()
                  return (
                    <Link
                      key={emp.id}
                      href={`/employees/${emp.id}`}
                      className="p-4 hover:bg-accent/40 transition-colors block"
                    >
                      <div className="flex justify-between items-center gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-foreground truncate">{name}</p>
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {emp.email}
                          </p>
                        </div>
                        <Badge
                          variant="outline"
                          className="text-[10px] shrink-0 border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        >
                          {emp.status || 'Pending'}
                        </Badge>
                      </div>
                      <div className="mt-3 w-full bg-secondary rounded-full h-1.5 overflow-hidden">
                        <div
                          className="bg-primary h-1.5 rounded-full transition-all"
                          style={{ width: `${emp.progress}%` }}
                        />
                      </div>
                      <div className="flex justify-between items-center mt-1.5 text-[10px] text-muted-foreground font-medium">
                        <span>{emp.progress}%</span>
                        <span>Profile Incomplete</span>
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 5. Upcoming Holidays */}
        <Card className="h-[380px] flex flex-col overflow-hidden border-border bg-card rounded-2xl shadow-xs py-0 gap-0">
          <CardHeader className="pb-4 pt-5 px-5 border-b border-border bg-card-nested/40 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-secondary border border-border flex items-center justify-center shrink-0">
                  <CalendarHeart className="h-4 w-4 text-foreground" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base font-bold text-foreground tracking-tight">
                    Upcoming Holidays
                  </CardTitle>
                  <CardDescription className="text-xs font-medium mt-0.5">
                    Next official days off
                  </CardDescription>
                </div>
              </div>
              <Link
                href="/holidays"
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Manage
              </Link>
            </div>
          </CardHeader>

          <CardContent className="p-0 flex-1 overflow-y-auto">
            {upcomingHolidays.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <CalendarHeart className="h-8 w-8 text-muted-foreground/40 mb-2" />
                <p className="text-xs text-muted-foreground">
                  No upcoming holidays this month.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {upcomingHolidays.map((holiday: any) => (
                  <div
                    key={holiday.id}
                    className="p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-foreground truncate">
                        {holiday.name}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {holiday.is_optional ? 'Optional' : 'Mandatory'} Holiday
                      </p>
                    </div>
                    <div className="bg-card-nested border border-border px-3 py-1.5 rounded-lg text-center min-w-[58px] shrink-0">
                      <p className="text-[10px] font-bold text-muted-foreground uppercase leading-none mb-1">
                        {dayjs(holiday.date).format('MMM')}
                      </p>
                      <p className="text-base font-bold text-foreground leading-none tabular-nums">
                        {dayjs(holiday.date).format('DD')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 6. Team Leave Calendar */}
        <Card className="h-[380px] flex flex-col overflow-hidden border-border bg-card rounded-2xl shadow-xs py-0 gap-0">
          <CardHeader className="pb-4 pt-5 px-5 border-b border-border bg-card-nested/40 shrink-0">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-lg bg-secondary border border-border flex items-center justify-center shrink-0">
                <Plane className="h-4 w-4 text-foreground" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-base font-bold text-foreground tracking-tight">
                  Team Leave Calendar
                </CardTitle>
                <CardDescription className="text-xs font-medium mt-0.5">
                  Who&apos;s off this week
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0 flex-1 overflow-y-auto">
            {approvedLeaves.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <Plane className="h-8 w-8 text-muted-foreground/40 mb-2" />
                <p className="text-xs font-medium text-muted-foreground">
                  Everyone is in the office!
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {approvedLeaves.map((leave: any) => {
                  const name =
                    `${leave.employee?.first_name || ''} ${leave.employee?.last_name || ''}`.trim() ||
                    'Employee'
                  return (
                    <div
                      key={leave.id}
                      className="p-4 flex items-center justify-between gap-3 hover:bg-accent/30 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar className="h-9 w-9 shrink-0 border border-border">
                          <AvatarFallback className="text-xs font-bold bg-secondary text-foreground">
                            {getInitials(name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">{name}</p>
                          <p className="text-xs text-muted-foreground capitalize mt-0.5">
                            {leave.leave_type || 'Leave'}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-foreground bg-card-nested px-2.5 py-1.5 rounded-md border border-border whitespace-nowrap shrink-0 tabular-nums">
                        {dayjs(leave.start_date).format('MMM D')} -{' '}
                        {dayjs(leave.end_date).format('MMM D')}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Announcement Reader Dialog */}
      <Dialog
        open={Boolean(selectedAnnouncement)}
        onOpenChange={(open) => {
          if (!open) setSelectedAnnouncement(null)
        }}
      >
        <DialogContent className="sm:max-w-[600px]">
          {selectedAnnouncement && (
            <>
              <DialogHeader>
                <DialogTitle className="text-xl leading-tight">
                  {selectedAnnouncement.title}
                </DialogTitle>
                <div className="text-xs text-muted-foreground pt-1">
                  {dayjs(
                    selectedAnnouncement.published_at || selectedAnnouncement.created_at
                  ).format('DD MMM YYYY, h:mm A')}
                </div>
              </DialogHeader>
              <div className="py-4 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {selectedAnnouncement.message || selectedAnnouncement.content}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
