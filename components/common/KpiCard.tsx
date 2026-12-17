'use client'

import React from 'react'
import type { LucideIcon } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export interface KpiCardProps {
  label: string
  value: React.ReactNode
  description?: React.ReactNode
  icon: LucideIcon
  iconClassName?: string
  iconContainerClassName?: string
  highlight?: boolean
  active?: boolean
  onClick?: () => void
  className?: string
}

export function KpiCard({
  label,
  value,
  description,
  icon: Icon,
  iconClassName = 'text-primary',
  iconContainerClassName = 'bg-primary/10 border-primary/20',
  highlight = false,
  active = false,
  onClick,
  className,
}: KpiCardProps) {
  const card = (
    <Card
      className={cn(
        'border-border/60 bg-card rounded-xl shadow-xs py-0 h-full hover:border-border transition-all',
        highlight && 'border-destructive/40',
        active && 'border-primary/60 ring-1 ring-primary/20',
        onClick && 'cursor-pointer group-hover:border-primary/40',
        className
      )}
    >
      <CardContent className="p-4 sm:p-5 flex items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">
            {label}
          </p>
          <div className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground font-sans">
            {value}
          </div>
          {description && (
            <div className="text-xs text-muted-foreground">{description}</div>
          )}
        </div>
        <div
          className={cn(
            'p-2.5 rounded-lg shrink-0 border',
            iconContainerClassName
          )}
        >
          <Icon className={cn('h-5 w-5', iconClassName)} />
        </div>
      </CardContent>
    </Card>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="text-left group w-full cursor-pointer"
      >
        {card}
      </button>
    )
  }

  return card
}
