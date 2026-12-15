'use client'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { SalesSource, SalesStatus } from '@/types/sales'

const STATUS_STYLE_MAP: Record<SalesStatus, string> = {
  New: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  Contacted: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  Verified: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
  'Meeting Done': 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
  'Quote Sent': 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  Negotiation: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
  Won: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  Lost: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
}

export function SalesStatusBadge({
  status,
  className,
}: {
  status: SalesStatus
  className?: string
}) {
  return (
    <Badge
      variant="outline"
      className={cn('font-medium border', STATUS_STYLE_MAP[status] || '', className)}
    >
      {status}
    </Badge>
  )
}

export function SalesSourceBadge({
  source,
  className,
}: {
  source: SalesSource
  className?: string
}) {
  return (
    <Badge
      variant="secondary"
      className={cn('font-normal text-xs bg-muted/70 text-foreground/80', className)}
    >
      {source}
    </Badge>
  )
}
