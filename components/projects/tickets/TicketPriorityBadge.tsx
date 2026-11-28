import React from 'react'
import { Badge } from '@/components/ui/badge'
import { TicketPriority } from '@/types/tickets'
import { AlertTriangle, ArrowDown, ArrowUp, Flame } from 'lucide-react'

interface TicketPriorityBadgeProps {
  priority: TicketPriority
  className?: string
  showIcon?: boolean
}

export function TicketPriorityBadge({ priority, className = '', showIcon = true }: TicketPriorityBadgeProps) {
  switch (priority) {
    case 'LOW':
      return (
        <Badge
          variant="outline"
          className={`bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30 font-semibold px-2 py-0.5 text-[11px] inline-flex items-center gap-1 ${className}`}
        >
          {showIcon && <ArrowDown className="w-3 h-3 text-slate-500 shrink-0" />}
          Low
        </Badge>
      )
    case 'MEDIUM':
      return (
        <Badge
          variant="outline"
          className={`bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 font-semibold px-2 py-0.5 text-[11px] inline-flex items-center gap-1 ${className}`}
        >
          {showIcon && <ArrowUp className="w-3 h-3 text-blue-500 shrink-0" />}
          Medium
        </Badge>
      )
    case 'HIGH':
      return (
        <Badge
          variant="outline"
          className={`bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 font-semibold px-2 py-0.5 text-[11px] inline-flex items-center gap-1 ${className}`}
        >
          {showIcon && <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />}
          High
        </Badge>
      )
    case 'URGENT':
      return (
        <Badge
          variant="outline"
          className={`bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/40 font-bold px-2.5 py-0.5 text-[11px] inline-flex items-center gap-1 animate-pulse ${className}`}
        >
          {showIcon && <Flame className="w-3 h-3 text-rose-500 shrink-0" />}
          Urgent
        </Badge>
      )
    default:
      return (
        <Badge variant="outline" className={`font-semibold px-2 py-0.5 text-[11px] ${className}`}>
          {priority}
        </Badge>
      )
  }
}
