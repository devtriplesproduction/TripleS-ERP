'use client'

import Link from 'next/link'
import {
  CheckSquare,
  Clock,
  FolderKanban,
  Megaphone,
  Calendar,
  ChevronRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { canAccessProjectManagement, type AppRole } from '@/config/rbac'
import type { Project, Task } from '@/types/project-management'

export interface MobileKpiCardItem {
  id: string
  label: string
  value: number | string
  sublabel: string
  href: string
  tone?: 'default' | 'danger' | 'primary'
  iconKey: 'tasks' | 'deadlines' | 'projects' | 'announcements' | 'leave'
}

export interface MobileDashboardKpiInput {
  userRole: AppRole
  isHod?: boolean
  allTasks?: Task[]
  taskData?: {
    todayTasks?: Task[]
    upcomingTasks?: Task[]
    pendingTasks?: Task[]
    overdueTasks?: Task[]
  }
  allProjects?: Project[]
  myProjects?: Project[]
  announcementsCount?: number
  pendingLeavesCount?: number
}

export function buildMobileDashboardKpis(input: MobileDashboardKpiInput): MobileKpiCardItem[] {
  const hasPmAccess = canAccessProjectManagement(input.userRole, input.isHod)
  const tasksSource = hasPmAccess
    ? input.allTasks || []
    : [
        ...(input.taskData?.overdueTasks || []),
        ...(input.taskData?.todayTasks || []),
        ...(input.taskData?.upcomingTasks || []),
        ...(input.taskData?.pendingTasks || []),
      ]

  const uniqueTasks = Array.from(new Map(tasksSource.map((t) => [t.id, t])).values())
  const openTasks = uniqueTasks.filter((t) => t.status !== 'DONE')
  const overdueCount = hasPmAccess
    ? openTasks.filter((t) => t.is_overdue).length
    : (input.taskData?.overdueTasks || []).filter((t) => t.status !== 'DONE').length

  const projectsSource =
    hasPmAccess && (input.allProjects?.length || 0) > 0
      ? input.allProjects || []
      : input.myProjects || []
  const activeProjectsCount = projectsSource.filter(
    (p) => p.status !== 'COMPLETED' && p.status !== 'CANCELLED'
  ).length

  const cards: MobileKpiCardItem[] = [
    {
      id: 'tasks',
      label: 'Open Tasks',
      value: openTasks.length,
      sublabel: hasPmAccess ? 'Taskboard' : 'My Tasks',
      href: hasPmAccess ? '/tasks' : '/my-tasks',
      tone: 'primary',
      iconKey: 'tasks',
    },
    {
      id: 'deadlines',
      label: 'Overdue',
      value: overdueCount,
      sublabel: overdueCount > 0 ? 'Needs attention' : 'On track',
      href: '/deadlines',
      tone: overdueCount > 0 ? 'danger' : 'default',
      iconKey: 'deadlines',
    },
  ]

  if (hasPmAccess || projectsSource.length > 0) {
    cards.push({
      id: 'projects',
      label: 'Projects',
      value: activeProjectsCount,
      sublabel: 'Active',
      href: '/projects',
      tone: 'default',
      iconKey: 'projects',
    })
  } else {
    cards.push({
      id: 'leave',
      label: 'Leave & WFH',
      value: 'Apply',
      sublabel: 'Quick request',
      href: '/leave',
      tone: 'default',
      iconKey: 'leave',
    })
  }

  if (input.userRole === 'HR' && typeof input.pendingLeavesCount === 'number') {
    cards.push({
      id: 'leave-approvals',
      label: 'Leave Queue',
      value: input.pendingLeavesCount,
      sublabel: 'Pending approval',
      href: '/leave',
      tone: input.pendingLeavesCount > 0 ? 'primary' : 'default',
      iconKey: 'leave',
    })
  } else {
    cards.push({
      id: 'announcements',
      label: 'Notices',
      value: input.announcementsCount ?? 0,
      sublabel: 'Announcements',
      href: '/announcements',
      tone: 'default',
      iconKey: 'announcements',
    })
  }

  return cards.slice(0, 4)
}

function renderKpiIcon(iconKey: MobileKpiCardItem['iconKey'], tone: MobileKpiCardItem['tone']) {
  const cls = cn(
    'h-4 w-4 shrink-0',
    tone === 'danger' ? 'text-destructive' : 'text-primary'
  )
  switch (iconKey) {
    case 'tasks':
      return <CheckSquare className={cls} />
    case 'deadlines':
      return <Clock className={cls} />
    case 'projects':
      return <FolderKanban className={cls} />
    case 'leave':
      return <Calendar className={cls} />
    case 'announcements':
      return <Megaphone className={cls} />
  }
}

export function MobileDashboardKpiStrip(props: MobileDashboardKpiInput) {
  const cards = buildMobileDashboardKpis(props)

  return (
    <section aria-label="Mobile quick KPIs" className="md:hidden grid grid-cols-2 gap-2.5">
      {cards.map((card) => (
        <Link
          key={card.id}
          href={card.href as any}
          className={cn(
            'glass-card rounded-xl border p-3.5 flex flex-col justify-between gap-2 transition-transform active:scale-[0.98] min-w-0',
            card.tone === 'danger'
              ? 'border-destructive/35 bg-destructive/5'
              : 'border-border/70 hover:border-border'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground truncate">
              {card.label}
            </span>
            {renderKpiIcon(card.iconKey, card.tone)}
          </div>
          <div className="flex items-baseline justify-between gap-1.5">
            <span
              className={cn(
                'text-xl font-bold tracking-tight tabular-nums',
                card.tone === 'danger' ? 'text-destructive' : 'text-foreground'
              )}
            >
              {card.value}
            </span>
            <span className="inline-flex items-center text-[10px] text-muted-foreground truncate">
              {card.sublabel}
              <ChevronRight className="h-3 w-3 ml-0.5 shrink-0" />
            </span>
          </div>
        </Link>
      ))}
    </section>
  )
}
