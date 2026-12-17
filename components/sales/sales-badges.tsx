'use client'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { SalesSource, SalesStatus } from '@/types/sales'

const STATUS_STYLE_MAP: Record<SalesStatus, string> = {
  New: 'bg-sky-500/[0.04] text-sky-700/85 dark:text-sky-300/75 border-sky-500/15',
  Contacted: 'bg-indigo-500/[0.04] text-indigo-700/85 dark:text-indigo-300/75 border-indigo-500/15',
  Verified: 'bg-cyan-500/[0.04] text-cyan-700/85 dark:text-cyan-300/75 border-cyan-500/15',
  'Meeting Done': 'bg-violet-500/[0.04] text-violet-700/85 dark:text-violet-300/75 border-violet-500/15',
  'Quote Sent': 'bg-amber-500/[0.04] text-amber-700/85 dark:text-amber-300/75 border-amber-500/15',
  Negotiation: 'bg-orange-500/[0.04] text-orange-700/85 dark:text-orange-300/75 border-orange-500/15',
  Won: 'bg-emerald-500/[0.04] text-emerald-700/85 dark:text-emerald-300/75 border-emerald-500/15',
  Lost: 'bg-rose-500/[0.04] text-rose-700/85 dark:text-rose-300/75 border-rose-500/15',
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
