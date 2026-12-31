'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  FolderKanban,
  Search,
  CheckSquare,
  Flag,
} from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import {
  formatDeadlineCountdown,
  groupDeadlineItems,
  type DeadlineBucket,
  type DeadlineItem,
} from '@/lib/utils/deadlines'

interface DeadlinesViewProps {
  items: DeadlineItem[]
}

type TypeFilter = 'all' | 'tasks' | 'projects'

const BUCKET_META: Array<{
  key: DeadlineBucket
  label: string
  emptyText: string
  badgeClass: string
}> = [
  {
    key: 'overdue',
    label: 'Overdue',
    emptyText: 'No overdue tasks or milestones.',
    badgeClass: 'bg-destructive/15 text-destructive border-destructive/30',
  },
  {
    key: 'today',
    label: 'Due Today',
    emptyText: 'Nothing due today.',
    badgeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  },
  {
    key: 'week',
    label: 'Due This Week',
    emptyText: 'No items due in the next 7 days.',
    badgeClass: 'bg-primary/15 text-primary border-primary/30',
  },
  {
    key: 'upcoming',
    label: 'Upcoming',
    emptyText: 'No later upcoming deadlines.',
    badgeClass: 'bg-muted text-muted-foreground border-border',
  },
]

function formatISTDisplayDate(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00+05:30`)
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d)
}

export function DeadlinesView({ items }: DeadlinesViewProps) {
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [activeBucket, setActiveBucket] = useState<DeadlineBucket | 'all'>('all')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((item) => {
      if (typeFilter === 'tasks' && item.kind !== 'task') return false
      if (typeFilter === 'projects' && item.kind === 'task') return false
      if (!q) return true
      return (
        item.title.toLowerCase().includes(q) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(q))
      )
    })
  }, [items, search, typeFilter])

  const grouped = useMemo(() => groupDeadlineItems(filtered), [filtered])

  const visibleBuckets = useMemo(
    () =>
      activeBucket === 'all'
        ? BUCKET_META.filter((b) => grouped[b.key].length > 0)
        : BUCKET_META.filter((b) => b.key === activeBucket),
    [activeBucket, grouped]
  )

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <PageHeader
        title="Project Deadlines"
        subtitle="Open tasks and project milestones grouped in IST"
        icon={CalendarClock}
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {BUCKET_META.map((bucket) => {
          const count = grouped[bucket.key].length
          const isSelected = activeBucket === bucket.key
          return (
            <button
              key={bucket.key}
              type="button"
              onClick={() => setActiveBucket(isSelected ? 'all' : bucket.key)}
              className={cn(
                'glass-card rounded-xl p-3.5 text-left transition-all cursor-pointer border min-h-[44px]',
                isSelected
                  ? 'border-primary ring-1 ring-primary/40'
                  : 'border-border/70 hover:border-border'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground truncate">
                  {bucket.label}
                </span>
                {bucket.key === 'overdue' && count > 0 && (
                  <AlertTriangle className="h-3.5 w-3.5 text-destructive shrink-0" />
                )}
              </div>
              <p className="text-2xl font-bold tracking-tight mt-1 text-foreground">
                {count}
              </p>
            </button>
          )
        })}
      </div>

      {/* Search & Type Filter */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks, projects, milestones..."
            className="pl-9 h-10 sm:h-9"
            aria-label="Search deadlines"
          />
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-1.5 w-full sm:w-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'tasks', label: 'Tasks' },
              { id: 'projects', label: 'Projects' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTypeFilter(opt.id)}
              className={cn(
                'px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-[36px] rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0 border flex items-center justify-center',
                typeFilter === opt.id
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'glass-card text-muted-foreground hover:text-foreground border-border/70'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Deadline Groups */}
      {filtered.length === 0 ? (
        <div className="glass-card rounded-2xl border border-border/70 p-8 text-center">
          <CheckCircle2 className="h-9 w-9 text-muted-foreground/60 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-foreground">All caught up</p>
          <p className="text-xs text-muted-foreground mt-1">
            No open deadlines match your current filters.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {visibleBuckets.map((bucket) => {
            const list = grouped[bucket.key]
            return (
              <section key={bucket.key} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <span>{bucket.label}</span>
                    <Badge variant="outline" className={cn('text-[11px]', bucket.badgeClass)}>
                      {list.length}
                    </Badge>
                  </h2>
                </div>

                {list.length === 0 ? (
                  <div className="glass-card rounded-xl border border-border/60 p-4 text-xs text-muted-foreground">
                    {bucket.emptyText}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {list.map((item) => (
                      <Link
                        key={item.id}
                        href={item.href as any}
                        className="glass-card rounded-xl border border-border/70 hover:border-border p-4 flex items-center justify-between gap-3 transition-colors min-w-0"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="w-9 h-9 rounded-lg bg-muted/60 border border-border/60 flex items-center justify-center shrink-0 mt-0.5">
                            {item.kind === 'task' ? (
                              <CheckSquare className="h-4 w-4 text-primary" />
                            ) : item.kind === 'milestone' ? (
                              <Flag className="h-4 w-4 text-amber-500" />
                            ) : (
                              <FolderKanban className="h-4 w-4 text-primary" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-sm font-medium text-foreground truncate">
                              {item.title}
                            </p>
                            {item.subtitle && (
                              <p className="text-xs text-muted-foreground truncate">
                                {item.subtitle}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <Badge
                                variant="outline"
                                className={cn('text-[11px] font-medium', bucket.badgeClass)}
                              >
                                <Clock className="h-3 w-3 mr-1" />
                                {formatDeadlineCountdown(item.daysDelta)}
                              </Badge>
                              <span className="text-[11px] text-muted-foreground">
                                {formatISTDisplayDate(item.dueDateKey)}
                              </span>
                              {item.priority && (
                                <Badge variant="secondary" className="text-[10px] uppercase">
                                  {item.priority}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
