'use client'

import Link from 'next/link'
import { Project } from '@/types/project-management'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Calendar, Building2, ClipboardList, Eye, Pencil, Lock } from 'lucide-react'
import dayjs from 'dayjs'
import { cn } from '@/lib/utils'

interface ProjectCardProps {
  project: Project
  viewMode?: 'GRID' | 'LIST'
  canEdit?: boolean
  isAdmin?: boolean
  canViewBudget?: boolean
  onEdit?: (project: Project) => void
}

export function ProjectCard({
  project,
  viewMode = 'GRID',
  canEdit = false,
  isAdmin = false,
  canViewBudget,
  onEdit,
}: ProjectCardProps) {
  const showBudget = canViewBudget ?? isAdmin
  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'IN_PROGRESS':
        return 'ACTIVE'
      case 'PLANNING':
        return 'PLANNING'
      case 'COMPLETED':
        return 'COMPLETED'
      case 'ON_HOLD':
        return 'ON HOLD'
      case 'CANCELLED':
        return 'CANCELLED'
      default:
        return status.replace('_', ' ')
    }
  }

  const getStatusBadgeStyle = (status: string) => {
    switch (status) {
      case 'IN_PROGRESS':
        return 'border border-blue-500/30 bg-blue-500/10 text-blue-400 dark:text-blue-300'
      case 'PLANNING':
        return 'border border-purple-500/30 bg-purple-500/10 text-purple-400 dark:text-purple-300'
      case 'COMPLETED':
        return 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 dark:text-emerald-300'
      case 'ON_HOLD':
        return 'border border-amber-500/30 bg-amber-500/10 text-amber-400 dark:text-amber-300'
      case 'CANCELLED':
        return 'border border-destructive/30 bg-destructive/10 text-destructive'
      default:
        return 'border border-border bg-muted/40 text-muted-foreground'
    }
  }

  const summary = project.task_summary || { total: 0, done: 0, in_progress: 0, in_review: 0, todo: 0, on_hold: 0 }
  const members = project.members || []
  const isOverdue = project.is_overdue && project.status !== 'COMPLETED'
  const isList = viewMode === 'LIST'
  const progressValue = Math.max(0, Math.min(100, project.progress || 0))
  const formattedDate = project.deadline
    ? dayjs(project.deadline).format('DD MMM')
    : project.start_date
    ? dayjs(project.start_date).format('DD MMM')
    : null

  const isFrozen = !!project.is_frozen
  const showEditButton = canEdit && onEdit && (!isFrozen || isAdmin)

  if (isList) {
    return (
      <Card className={cn(
        "border-border/60 bg-card shadow-xs hover:border-border hover:shadow-md hover:-translate-y-[1px] transition-all flex group relative rounded-[10px] !py-0",
        isFrozen && "border-amber-500/30 bg-card/80"
      )}>
        <Link href={`/projects/${project.id}`} className="absolute inset-0 z-10" aria-label={`View ${project.name}`} />
        <CardContent className="px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col md:flex-row md:items-center justify-between w-full relative z-20 pointer-events-none gap-5 md:gap-0">
          
          {/* LEFT: Project Info */}
          <div className="flex-[1.2] flex flex-col justify-center min-w-0 md:pr-6">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="font-bold text-[16px] text-foreground group-hover:text-primary transition-colors truncate font-sans">
                {project.name}
              </h3>
              {isFrozen && (
                <Badge
                  variant="outline"
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full border-amber-500/40 bg-amber-500/15 text-amber-500 inline-flex items-center gap-1 shrink-0"
                >
                  <Lock className="h-3 w-3" />
                  <span>Frozen</span>
                </Badge>
              )}
            </div>
            <div className="mt-1 flex items-center gap-2 text-[12px] text-muted-foreground font-medium flex-wrap">
              <div className="flex items-center gap-1.5 min-w-0">
                <Building2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{project.client_name || 'No Client Assigned'}</span>
              </div>
              <span className="text-[10px] text-muted-foreground/50 shrink-0">•</span>
              <span className="font-mono text-[11px] shrink-0">{project.project_id_display}</span>
              {showBudget && project.allocated_budget !== undefined && project.allocated_budget !== null && project.allocated_budget > 0 && (
                <>
                  <span className="text-[10px] text-muted-foreground/50 shrink-0">•</span>
                  <span className="font-mono text-[11px] font-semibold text-foreground shrink-0 bg-secondary/80 px-1.5 py-0.5 rounded border border-border/60">
                    {project.budget_currency === 'INR' || !project.budget_currency ? '₹' : ''}
                    {project.allocated_budget.toLocaleString('en-IN')}
                    {project.budget_currency && project.budget_currency !== 'INR' ? ` ${project.budget_currency}` : ''}
                  </span>
                </>
              )}
            </div>
          </div>
          
          {/* MIDDLE: Meta (Deadline, Tasks, Members) */}
          <div className="flex-1 flex flex-col gap-3 md:px-6 md:border-l md:border-border/50 h-full justify-center">
            <div className="flex items-center gap-5 text-[12px] text-muted-foreground font-medium">
               <span className={cn('flex items-center gap-1.5', isOverdue ? 'text-rose-700 dark:text-rose-400 font-medium' : '')}>
                 <Calendar className="h-3.5 w-3.5 shrink-0" />
                 <span>{project.deadline ? dayjs(project.deadline).format('DD MMM YYYY') : 'Unset'}</span>
               </span>
               <span className="flex items-center gap-1.5"><ClipboardList className="h-3.5 w-3.5 shrink-0" /> {summary.total} Tasks</span>
            </div>
          </div>

          {/* RIGHT: Progress & Action */}
          <div className="flex-1 flex items-center justify-between gap-5 md:pl-6 md:border-l md:border-border/50">
            <div className="w-[120px] sm:w-[140px] shrink-0 flex flex-col justify-center gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Progress</span>
                <span className="text-[11px] font-mono font-medium text-foreground">{progressValue}%</span>
              </div>
              <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden flex">
                {progressValue > 0 && (
                  <div
                    className={cn(
                      'h-full transition-all duration-500 rounded-full',
                      progressValue === 100 ? 'bg-emerald-500' : 'bg-primary/80'
                    )}
                    style={{ width: `${progressValue}%` }}
                  />
                )}
              </div>
            </div>

            <div className="relative z-30 shrink-0 flex items-center gap-2 pointer-events-auto">
              <Button 
                variant="outline"
                className="flex items-center justify-center rounded-lg border-border/80 bg-secondary/60 hover:bg-secondary text-foreground hover:border-foreground/30 px-3.5 sm:px-4 shadow-2xs h-8 text-xs font-medium transition-colors pointer-events-none"
              >
                <Eye className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                View Details
              </Button>
              {showEditButton && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    onEdit(project)
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="h-8 w-8 rounded-full border border-border/80 bg-secondary/70 hover:bg-secondary text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors shadow-2xs cursor-pointer pointer-events-auto"
                  title="Edit Project"
                  aria-label="Edit Project"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  // Grid view matching requested structure:
  // Top: Status pill on left, Member avatars on right
  // Middle: Large bold project title, description underneath
  // Bottom: X% SYNC on left, Calendar Date on right + Full width progress bar
  return (
    <Card className={cn(
      "border border-border/80 bg-card rounded-[22px] p-5 sm:p-6 shadow-xs hover:border-foreground/30 hover:shadow-md transition-all duration-200 group relative flex flex-col justify-between overflow-hidden",
      isFrozen && "border-amber-500/30"
    )}>
      <Link href={`/projects/${project.id}`} className="absolute inset-0 z-10 rounded-[22px]" aria-label={`View ${project.name}`} />

      {/* Top Row: Status pill on left, Member avatars & Actions on right */}
      <div className="flex items-center justify-between gap-2 relative z-20 pointer-events-none">
        <div className="flex items-center gap-2 flex-wrap min-w-0 pointer-events-auto">
          <Badge
            variant="outline"
            className={cn(
              'text-[10px] sm:text-[11px] font-bold px-3 py-0.5 rounded-full uppercase tracking-wider shrink-0 pointer-events-auto',
              getStatusBadgeStyle(project.status)
            )}
          >
            {getStatusLabel(project.status)}
          </Badge>
          {isFrozen && (
            <Badge
              variant="outline"
              className="text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full border-amber-500/40 bg-amber-500/15 text-amber-500 inline-flex items-center gap-1 shrink-0"
            >
              <Lock className="h-3 w-3" />
              <span>Frozen</span>
            </Badge>
          )}
          {showBudget && project.allocated_budget !== undefined && project.allocated_budget !== null && project.allocated_budget > 0 && (
            <Badge
              variant="secondary"
              className="text-[10px] sm:text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-secondary/80 text-foreground border border-border/80 shrink-0"
              title={`Allocated Budget: ₹${project.allocated_budget.toLocaleString('en-IN')}`}
            >
              {project.budget_currency === 'INR' || !project.budget_currency ? '₹' : ''}
              {project.allocated_budget >= 10000000
                ? `${(project.allocated_budget / 10000000).toFixed(1)}Cr`
                : project.allocated_budget >= 100000
                ? `${(project.allocated_budget / 100000).toFixed(1)}L`
                : project.allocated_budget >= 1000
                ? `${Math.round(project.allocated_budget / 1000)}k`
                : project.allocated_budget.toLocaleString('en-IN')}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 pointer-events-auto">
          <div className="flex items-center -space-x-1.5 overflow-hidden shrink-0">
            {members.length > 0 ? (
              members.slice(0, 3).map((m, idx) => {
                const name = m.profile ? `${m.profile.first_name || ''} ${m.profile.last_name || ''}`.trim() : 'User'
                const initials = name.slice(0, 2).toUpperCase()
                return (
                  <Avatar key={idx} className="h-7 w-7 border-2 border-card bg-muted text-[10px] shadow-2xs">
                    {m.profile?.profile_photo && <AvatarImage src={m.profile.profile_photo} alt={name} className="object-cover" />}
                    <AvatarFallback className="bg-secondary text-foreground text-[9px] font-semibold">{initials}</AvatarFallback>
                  </Avatar>
                )
              })
            ) : (
              <Avatar className="h-7 w-7 border-2 border-card bg-secondary/60 text-[10px]">
                <AvatarFallback className="text-[9px] font-semibold text-muted-foreground">--</AvatarFallback>
              </Avatar>
            )}
            {members.length > 3 && (
              <div className="h-7 w-7 rounded-full bg-secondary border-2 border-card flex items-center justify-center text-[9px] font-bold text-foreground z-10 shadow-2xs">
                +{members.length - 3}
              </div>
            )}
          </div>

          {showEditButton && (
            <div className="flex items-center gap-1.5 pl-1.5 border-l border-border/70 shrink-0 relative z-30 pointer-events-auto">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  onEdit(project)
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className="h-7 w-7 rounded-full border border-border/80 bg-secondary/70 hover:bg-secondary text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors shadow-2xs cursor-pointer pointer-events-auto"
                title="Edit Project"
                aria-label="Edit Project"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Middle Section: Project Name & Description */}
      <div className="my-5 flex-1 min-w-0 relative z-0">
        <h3 className="font-bold text-lg sm:text-[21px] text-foreground group-hover:text-primary transition-colors line-clamp-1 tracking-tight font-sans leading-tight">
          {project.name}
        </h3>
        <p className="mt-1.5 text-xs sm:text-sm text-muted-foreground line-clamp-2 leading-relaxed font-sans">
          {project.description && project.description !== 'NA'
            ? project.description
            : (project.client_name ? `Client: ${project.client_name}` : 'No description provided')}
        </p>
      </div>

      {/* Bottom Section: Progress % SYNC on left, Calendar Date on right + Progress Bar */}
      <div className="pt-2 relative z-0">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="font-bold text-foreground tracking-wider uppercase text-[11px] sm:text-xs">
            {progressValue}% SYNC
          </span>

          {formattedDate && (
            <span
              className={cn(
                'flex items-center gap-1.5 text-xs font-medium',
                isOverdue ? 'text-destructive font-semibold' : 'text-muted-foreground'
              )}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>{formattedDate}</span>
            </span>
          )}
        </div>

        {/* Full-width horizontal progress bar line */}
        <div className="h-1.5 w-full bg-secondary/80 rounded-full overflow-hidden mt-2.5">
          {progressValue > 0 && (
            <div
              className="h-full rounded-full transition-all duration-500 bg-primary"
              style={{ width: `${progressValue}%` }}
            />
          )}
        </div>
      </div>
    </Card>
  )
}
