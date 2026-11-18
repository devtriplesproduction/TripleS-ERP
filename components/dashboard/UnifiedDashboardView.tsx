'use client'

import React, { useState, useMemo } from 'react'
import Link from 'next/link'
import { AuthUser } from '@/lib/auth'
import { Project, Task } from '@/types/project-management'
import { AccountingDashboardData } from '@/types/accounting'
import { PageHeader } from '@/components/PageHeader'
import { DashboardAnnouncementReader } from '@/components/announcements/DashboardAnnouncementReader'
import { DashboardMyTasks } from '@/components/dashboard/DashboardMyTasks'
import { DashboardMyProjects } from '@/components/dashboard/DashboardMyProjects'
import { TopContributorCard } from '@/components/dashboard/TopContributorCard'
import { ContentManagementView } from '@/components/content-management/ContentManagementView'
import { AccountingDashboardView } from '@/components/accounting/AccountingDashboardView'
import { ContentItem, ContentType } from '@/types/content-management'
import { AssignableEmployee } from '@/lib/actions/team'
import {
  LayoutDashboard,
  Code2,
  FileText,
  Landmark,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Calendar,
  Layers,
  Camera,
  Clock,
} from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

interface UnifiedDashboardViewProps {
  user: AuthUser
  announcements: any[]
  myProjects: Project[]
  allProjects?: Project[]
  taskData: any
  topContributorData: any
  accountingData: AccountingDashboardData
  existingClients: { id: string; name: string }[]
  contentItems?: ContentItem[]
  contentTypes?: ContentType[]
  contentEmployees?: AssignableEmployee[]
}

export function UnifiedDashboardView({
  user,
  announcements = [],
  myProjects = [],
  allProjects = [],
  taskData,
  topContributorData,
  accountingData,
  existingClients = [],
  contentItems = [],
  contentTypes = [],
  contentEmployees = [],
}: UnifiedDashboardViewProps) {
  const isContentHod = Boolean(user.is_hod && user.department?.toLowerCase() === 'content')
  const isContentDept = Boolean(user.department?.toLowerCase() === 'content')
  const isPrince = Boolean(
    user.email?.toLowerCase().includes('prince') ||
    user.employee_name?.toLowerCase().includes('prince') ||
    user.employee_id === 'EMP-001'
  )
  const isAdmin = user.role === 'Admin'
  const canAccessContent = isAdmin || user.role === 'Manager' || isContentHod || isContentDept || isPrince

  const [activeDashboardTab, setActiveDashboardTab] = useState<'DEVELOPER' | 'CONTENT' | 'ACCOUNTING'>(
    isPrince || isContentHod || isContentDept ? 'CONTENT' : 'DEVELOPER'
  )

  // Strictly Content Management projects only
  const contentManagementProjects = useMemo(() => {
    const source = allProjects && allProjects.length > 0 ? allProjects : myProjects
    return source.filter((p) => {
      const dept = (p.department || '').toLowerCase()
      return (
        dept.includes('content') ||
        dept.includes('marketing') ||
        ['Agency ERP', 'Constrotrait', 'Construction ERP', 'Maleehouse', 'GIS'].includes(p.name)
      )
    })
  }, [allProjects, myProjects])

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Segmented Dashboard View Switcher - Hidden on Prince Dashboard */}
      {!isPrince && (isAdmin || canAccessContent) && (
        <div className="p-3 bg-card border border-border rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-primary/10 rounded-xl border border-primary/20 text-primary">
              <LayoutDashboard className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-foreground">Enterprise Dashboard Overview</h1>
                <Badge variant="outline" className="text-[10px] text-muted-foreground border-border bg-muted/40">
                  {user.role} {user.is_hod ? '• HOD' : ''}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Switch dynamically between Developer tasks, Content Operations, and Financial Intelligence.
              </p>
            </div>
          </div>

          {/* Tab Controls */}
          <div className="flex items-center bg-muted/60 border border-border rounded-xl p-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveDashboardTab('DEVELOPER')}
              className={cn(
                "flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer",
                activeDashboardTab === 'DEVELOPER'
                  ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Developer View</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveDashboardTab('CONTENT')}
              className={cn(
                "flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer",
                activeDashboardTab === 'CONTENT'
                  ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Content Operations</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveDashboardTab('ACCOUNTING')}
              className={cn(
                "flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer",
                activeDashboardTab === 'ACCOUNTING'
                  ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>Accounting Module</span>
            </button>
          </div>
        </div>
      )}

      {/* 1. DEVELOPER DASHBOARD VIEW */}
      {activeDashboardTab === 'DEVELOPER' && (
        <div className="space-y-8 animate-in fade-in duration-200">
          <PageHeader
            title="Developer Dashboard"
            subtitle="My active sprints, pending code deliverables, projects, and announcements."
            icon={Code2}
          />

          {/* Admin Dashboard: Top Contributor Card & Screen Monitoring */}
          {isAdmin && (
            <div className="flex flex-wrap gap-6 items-start">
              {topContributorData && <TopContributorCard data={topContributorData} />}
              <div className="w-full max-w-[340px] sm:w-[340px] rounded-2xl sm:rounded-3xl border border-border bg-card p-5 text-card-foreground shadow-xs shrink-0 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Camera className="h-5 w-5 text-foreground stroke-[2.2] shrink-0" />
                      <h3 className="text-base sm:text-lg font-semibold tracking-tight text-foreground whitespace-nowrap">
                        Screen Monitoring
                      </h3>
                    </div>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/20">
                      Live
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mb-4 leading-relaxed">
                    Inspect employee desktop screenshots and active work intervals filtered by staff members and date.
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-border">
                  <Link
                    href="/time-tracking?tab=screenshots"
                    className={cn(
                      buttonVariants({ variant: 'default' }),
                      "w-full h-10 rounded-xl text-xs font-semibold gap-2 shadow-xs cursor-pointer"
                    )}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>View Employee Screenshots</span>
                  </Link>
                  <Link
                    href="/time-tracking"
                    className={cn(
                      buttonVariants({ variant: 'outline' }),
                      "w-full h-9 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
                    )}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Time Tracking Dashboard</span>
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* Integrated My Projects Section */}
          <DashboardMyProjects projects={myProjects} />

          {/* Integrated My Tasks Section */}
          <DashboardMyTasks
            todayTasks={taskData?.todayTasks || []}
            upcomingTasks={taskData?.upcomingTasks || []}
            pendingTasks={taskData?.pendingTasks || []}
            overdueTasks={taskData?.overdueTasks || []}
            recentlyAssignedTasks={taskData?.recentlyAssignedTasks || []}
            userProjectsCount={(taskData?.userProjects || []).length}
          />

          {announcements.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-100">
                Recent Announcements
              </h2>
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                {announcements.map((announcement) => (
                  <DashboardAnnouncementReader key={announcement.id} announcement={announcement} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. CONTENT MANAGEMENT OPERATIONS DASHBOARD */}
      {activeDashboardTab === 'CONTENT' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <ContentManagementView
            initialItems={contentItems || []}
            initialTypes={contentTypes || []}
            employees={contentEmployees || []}
            projects={contentManagementProjects}
            clients={existingClients}
            user={user}
            hideHeader={isPrince}
          />
        </div>
      )}

      {/* 3. ACCOUNTING & FINANCIAL DASHBOARD */}
      {activeDashboardTab === 'ACCOUNTING' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <AccountingDashboardView
            data={accountingData}
            existingClients={existingClients}
          />
        </div>
      )}
    </div>
  )
}
