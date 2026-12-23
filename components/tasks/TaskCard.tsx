'use client'

import React from 'react'
import { Task, TaskStatus } from '@/types/project-management'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Clock,
  Circle,
  CheckCircle2,
  FileText,
  FolderKanban,
  CheckSquare,
  MessageSquare,
} from 'lucide-react'
import dayjs from 'dayjs'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import { cn } from '@/lib/utils'

interface TaskCardProps {
  task: Task
  onClick: () => void
  onDragStart?: (e: React.DragEvent, taskId: string) => void
  canManage: boolean
  onStatusChange?: (taskId: string, newStatus: TaskStatus) => void
}

const statusLabels: Record<TaskStatus, string> = {
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Completed',
  ON_HOLD: 'On Hold',
}

export function TaskCard({ task, onClick, onDragStart }: TaskCardProps) {
  const assignees = task.assignees || []

  // Overdue check
  const isDone = task.status === 'DONE'
  const isOverdue =
    Boolean(task.due_date && dayjs(task.due_date).isBefore(dayjs(), 'day') && !isDone)

  // Priority badge styling matching HOD Content Dashboard
  const getPriorityVariant = (priority?: string) => {
    const p = (priority || '').toUpperCase()
    switch (p) {
      case 'URGENT':
        return 'border-red-500/60 bg-red-500/10 text-red-500 font-bold'
      case 'HIGH':
        return 'border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-400 font-bold'
      case 'MEDIUM':
        return 'border-amber-500/60 bg-amber-500/10 text-amber-500 font-bold'
      case 'LOW':
        return 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold'
      default:
        return 'border-border/60 bg-secondary/30 text-muted-foreground font-semibold'
    }
  }

  // Status badge styling matching HOD Content Dashboard
  const getStatusBadgeStyle = (status: TaskStatus) => {
    switch (status) {
      case 'DONE':
        return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
      case 'IN_PROGRESS':
        return 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
      case 'IN_REVIEW':
        return 'bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30'
      case 'ON_HOLD':
        return 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30'
      case 'TODO':
      default:
        return 'bg-muted text-muted-foreground border-border/60'
    }
  }

  // Type/Category badge styling helper
  const getContentTypeStyle = (type?: string | null) => {
    const t = (type || '').toLowerCase()
    if (t.includes('video') || t.includes('script') || t.includes('reel') || t.includes('tiktok') || t.includes('youtube')) {
      return 'bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30'
    }
    if (t.includes('blog') || t.includes('post') || t.includes('article') || t.includes('guide') || t.includes('doc')) {
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30'
    }
    if (t.includes('social') || t.includes('instagram') || t.includes('linkedin') || t.includes('twitter')) {
      return 'bg-pink-500/15 text-pink-700 dark:text-pink-400 border-pink-500/30'
    }
    if (t.includes('newsletter') || t.includes('email') || t.includes('feature')) {
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
    }
    if (t.includes('copy') || t.includes('ad') || t.includes('banner') || t.includes('campaign') || t.includes('bug')) {
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
    }
    if (t.includes('graphic') || t.includes('design') || t.includes('ui') || t.includes('ux') || t.includes('image')) {
      return 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/30'
    }
    return 'bg-secondary/70 text-foreground border-border/80'
  }

  const categoryLabel =
    (task as any).content_type ||
    (task as any).category ||
    task.task_id_display ||
    'Task'

  return (
    <div
      draggable={true}
      onDragStart={(e) => onDragStart && onDragStart(e, task.id)}
      onClick={onClick}
      className={cn(
        "group relative rounded-xl border border-border/80 bg-card p-3 shadow-xs hover:shadow-md hover:border-border transition-all cursor-pointer flex flex-col gap-2 select-none",
        isOverdue && "border-rose-500/30 bg-rose-500/5"
      )}
    >
      {/* Top Row: Task Type/Category Badge & Status */}
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <span
          className={cn(
            "text-[10px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-1 shrink-0",
            getContentTypeStyle(categoryLabel)
          )}
        >
          <FileText className="w-2.5 h-2.5" />
          <span className="truncate max-w-[140px]">{categoryLabel}</span>
        </span>

        <span
          className={cn(
            "text-[10px] font-medium px-1.5 py-0.5 rounded border shrink-0",
            getStatusBadgeStyle(task.status)
          )}
        >
          {statusLabels[task.status] || 'To Do'}
        </span>
      </div>

      {/* Second Row: Circle Indicator + Task Title */}
      <div className="flex items-start gap-1.5 pt-0.5">
        {isDone ? (
          <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
        ) : (
          <Circle className="w-3.5 h-3.5 mt-0.5 text-muted-foreground/60 shrink-0" />
        )}
        <h4
          className={cn(
            "text-xs sm:text-[13px] font-medium leading-snug line-clamp-2",
            isDone ? "text-muted-foreground line-through" : "text-foreground"
          )}
          title={task.title}
        >
          {task.title}
        </h4>
      </div>

      {/* Third Row: Project Name (Matching HOD of Content layout) */}
      {task.project_name && (
        <div
          className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-primary transition-colors text-left"
          title={task.project_name}
        >
          <FolderKanban className="w-3 h-3 text-primary/70 shrink-0" />
          <span className="truncate">{task.project_name}</span>
        </div>
      )}

      {/* Bottom Metadata Footer: Due Date, Priority, Checklist, Comments, and Assignees */}
      <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-border/30 mt-auto text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Due Date */}
          {task.due_date && (
            <span
              className={cn(
                "flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border",
                isOverdue
                  ? "bg-rose-500/15 text-rose-500 border-rose-500/30"
                  : "bg-muted/70 text-muted-foreground border-border/70"
              )}
            >
              <Clock className="w-3 h-3 shrink-0" />
              <span>{dayjs(task.due_date).format('MMM D')}</span>
            </span>
          )}

          {/* Priority Badge */}
          <span
            className={cn(
              "text-[9px] px-1.5 py-0.5 rounded uppercase font-bold border",
              getPriorityVariant(task.priority)
            )}
          >
            {task.priority || 'MEDIUM'}
          </span>

          {/* Execution Checklist Progress */}
          {(task.checklist_total || 0) > 0 && (
            <span
              className="flex items-center gap-1 text-[10px] text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded border border-border/50 shrink-0"
              title="Execution Checklist items"
            >
              <CheckSquare className="w-2.5 h-2.5" />
              <span>{task.checklist_completed || 0}/{task.checklist_total}</span>
            </span>
          )}

          {/* Comments Count */}
          {(task.comments_count || 0) > 0 && (
            <span
              className="flex items-center gap-1 text-[10px] text-muted-foreground shrink-0"
              title="Task Comments"
            >
              <MessageSquare className="w-3 h-3" />
              <span>{task.comments_count}</span>
            </span>
          )}
        </div>

        {/* Assignees Avatars Stack */}
        {assignees.length > 0 && (
          <div className="flex items-center -space-x-1.5 overflow-hidden shrink-0 ml-auto">
            {assignees.slice(0, 3).map((a, idx) => {
              const name = a.profile
                ? `${a.profile.first_name || ''} ${a.profile.last_name || ''}`.trim()
                : 'User'
              const firstInitial = a.profile?.first_name?.charAt(0) || ''
              const lastInitial = a.profile?.last_name?.charAt(0) || ''
              const initials = (firstInitial && lastInitial ? `${firstInitial}${lastInitial}` : name.slice(0, 2)).toUpperCase()
              return (
                <Avatar
                  key={idx}
                  title={name}
                  className="h-5.5 w-5.5 border-2 border-card bg-secondary text-[8.5px] hover:z-10 transition-transform"
                >
                  {a.profile?.profile_photo && (
                    <AvatarImage src={getProfilePhotoUrl(a.profile.profile_photo) || undefined} alt={name} />
                  )}
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
              )
            })}
            {assignees.length > 3 && (
              <div
                title={assignees
                  .slice(3)
                  .map((a) => (a.profile ? `${a.profile.first_name} ${a.profile.last_name}`.trim() : 'User'))
                  .join(', ')}
                className="h-5.5 w-5.5 rounded-full bg-secondary border-2 border-card flex items-center justify-center text-[8.5px] font-bold text-muted-foreground z-10 cursor-help"
              >
                +{assignees.length - 3}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
