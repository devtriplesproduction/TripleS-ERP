'use client'

import {
  Bug,
  Sparkles,
  Clock,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  AlertTriangle,
  CircleDot,
  PauseCircle,
  PlayCircle,
  Lock,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type {
  ErpTicketApprovalStatus,
  ErpTicketPriority,
  ErpTicketSeverity,
  ErpTicketStatus,
  ErpTicketType,
} from '@/types/support-tickets'

export function TicketTypeBadge({ type, className }: { type: ErpTicketType; className?: string }) {
  if (type === 'BUG_REPORT') {
    return (
      <Badge
        variant="outline"
        className={cn(
          'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 gap-1 font-medium',
          className
        )}
      >
        <Bug className="h-3 w-3" />
        Bug Report
      </Badge>
    )
  }
  return (
    <Badge
      variant="outline"
      className={cn(
        'border-primary/30 bg-primary/10 text-primary gap-1 font-medium',
        className
      )}
    >
      <Sparkles className="h-3 w-3" />
      Feature Request
    </Badge>
  )
}

export function TicketApprovalBadge({
  approvalStatus,
  className,
}: {
  approvalStatus: ErpTicketApprovalStatus
  className?: string
}) {
  switch (approvalStatus) {
    case 'PENDING_APPROVAL':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 gap-1 font-medium',
            className
          )}
        >
          <Lock className="h-3 w-3" />
          Pending Admin Approval
        </Badge>
      )
    case 'APPROVED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 gap-1 font-medium',
            className
          )}
        >
          <ShieldCheck className="h-3 w-3" />
          Approved by Admin
        </Badge>
      )
    case 'REJECTED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 gap-1 font-medium',
            className
          )}
        >
          <XCircle className="h-3 w-3" />
          Rejected by Admin
        </Badge>
      )
    case 'NOT_REQUIRED':
    default:
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 gap-1 font-medium',
            className
          )}
        >
          <CheckCircle2 className="h-3 w-3" />
          Dev Direct
        </Badge>
      )
  }
}

export function TicketWorkStatusBadge({
  status,
  className,
}: {
  status: ErpTicketStatus
  className?: string
}) {
  switch (status) {
    case 'IN_PROGRESS':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-primary/30 bg-primary/10 text-primary gap-1 font-medium',
            className
          )}
        >
          <PlayCircle className="h-3 w-3" />
          In Progress
        </Badge>
      )
    case 'ON_HOLD':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 gap-1 font-medium',
            className
          )}
        >
          <PauseCircle className="h-3 w-3" />
          On Hold
        </Badge>
      )
    case 'RESOLVED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 gap-1 font-medium',
            className
          )}
        >
          <CheckCircle2 className="h-3 w-3" />
          Resolved
        </Badge>
      )
    case 'CLOSED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-border bg-muted/60 text-muted-foreground gap-1 font-medium',
            className
          )}
        >
          <Clock className="h-3 w-3" />
          Closed
        </Badge>
      )
    case 'REJECTED':
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300 gap-1 font-medium',
            className
          )}
        >
          <XCircle className="h-3 w-3" />
          Rejected
        </Badge>
      )
    case 'OPEN':
    default:
      return (
        <Badge
          variant="outline"
          className={cn(
            'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 gap-1 font-medium',
            className
          )}
        >
          <CircleDot className="h-3 w-3" />
          Open
        </Badge>
      )
  }
}

export function TicketPriorityBadge({
  priority,
  className,
}: {
  priority: ErpTicketPriority
  className?: string
}) {
  const styles: Record<ErpTicketPriority, string> = {
    CRITICAL: 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300',
    HIGH: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    MEDIUM: 'border-border bg-muted/60 text-foreground',
    LOW: 'border-border/70 bg-muted/40 text-muted-foreground',
  }

  return (
    <Badge
      variant="outline"
      className={cn('text-[11px] font-medium gap-1', styles[priority], className)}
    >
      {priority === 'CRITICAL' && <AlertTriangle className="h-3 w-3" />}
      {priority.charAt(0) + priority.slice(1).toLowerCase()}
    </Badge>
  )
}

export function TicketSeverityBadge({
  severity,
  className,
}: {
  severity: ErpTicketSeverity | null
  className?: string
}) {
  if (!severity) return null
  const styles: Record<ErpTicketSeverity, string> = {
    BLOCKER: 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300',
    MAJOR: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    MINOR: 'border-border/70 bg-muted/40 text-muted-foreground',
  }

  return (
    <Badge
      variant="outline"
      className={cn('text-[11px] font-medium', styles[severity], className)}
    >
      Severity: {severity.charAt(0) + severity.slice(1).toLowerCase()}
    </Badge>
  )
}

export function formatTicketStatusLabel(status: ErpTicketStatus): string {
  switch (status) {
    case 'IN_PROGRESS':
      return 'In Progress'
    case 'ON_HOLD':
      return 'On Hold'
    case 'RESOLVED':
      return 'Resolved'
    case 'CLOSED':
      return 'Closed'
    case 'REJECTED':
      return 'Rejected'
    case 'OPEN':
    default:
      return 'Open'
  }
}
