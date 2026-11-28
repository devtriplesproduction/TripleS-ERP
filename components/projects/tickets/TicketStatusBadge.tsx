import React from 'react'
import { Badge } from '@/components/ui/badge'
import { TicketStatus } from '@/types/tickets'
import { CheckCircle2, Clock, PlayCircle, PauseCircle, CheckCheck, AlertCircle } from 'lucide-react'

interface TicketStatusBadgeProps {
  status: TicketStatus
  className?: string
  showIcon?: boolean
}

export function TicketStatusBadge({ status, className = '', showIcon = true }: TicketStatusBadgeProps) {
  switch (status) {
    case 'OPEN':
      return (
        <Badge
          variant="outline"
          className={`bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 font-medium px-2.5 py-0.5 text-xs inline-flex items-center gap-1.5 ${className}`}
        >
          {showIcon && <AlertCircle className="w-3 h-3 shrink-0" />}
          Open
        </Badge>
      )
    case 'ACKNOWLEDGED':
      return (
        <Badge
          variant="outline"
          className={`bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30 font-medium px-2.5 py-0.5 text-xs inline-flex items-center gap-1.5 ${className}`}
        >
          {showIcon && <Clock className="w-3 h-3 shrink-0" />}
          Acknowledged
        </Badge>
      )
    case 'IN_PROGRESS':
      return (
        <Badge
          variant="outline"
          className={`bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 font-medium px-2.5 py-0.5 text-xs inline-flex items-center gap-1.5 ${className}`}
        >
          {showIcon && <PlayCircle className="w-3 h-3 shrink-0" />}
          In Progress
        </Badge>
      )
    case 'ON_HOLD':
      return (
        <Badge
          variant="outline"
          className={`bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30 font-medium px-2.5 py-0.5 text-xs inline-flex items-center gap-1.5 ${className}`}
        >
          {showIcon && <PauseCircle className="w-3 h-3 shrink-0" />}
          On Hold
        </Badge>
      )
    case 'RESOLVED':
      return (
        <Badge
          variant="outline"
          className={`bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-medium px-2.5 py-0.5 text-xs inline-flex items-center gap-1.5 ${className}`}
        >
          {showIcon && <CheckCircle2 className="w-3 h-3 shrink-0" />}
          Resolved
        </Badge>
      )
    case 'CLOSED':
      return (
        <Badge
          variant="outline"
          className={`bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30 font-medium px-2.5 py-0.5 text-xs inline-flex items-center gap-1.5 ${className}`}
        >
          {showIcon && <CheckCheck className="w-3 h-3 shrink-0" />}
          Closed
        </Badge>
      )
    default:
      return (
        <Badge variant="outline" className={`font-medium px-2 py-0.5 text-xs ${className}`}>
          {status}
        </Badge>
      )
  }
}
