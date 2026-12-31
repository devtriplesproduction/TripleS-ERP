'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { format, parseISO } from 'date-fns'
import { Plus, Search, TrendingUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { CampaignModal } from './CampaignModal'
import { getCampaignsListAction } from '@/lib/actions/accounting-campaigns'
import type { CampaignStatus, CampaignWithStats } from '@/types/accounting-campaigns'

interface CampaignsOverviewClientProps {
  initialCampaigns: CampaignWithStats[]
  clients: Array<{ id: string; name: string }>
}

type StatusFilter = 'ALL' | CampaignStatus

const STATUS_BADGE_MAP: Record<CampaignStatus, { label: string; className: string }> = {
  ACTIVE: {
    label: 'ACTIVE',
    className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  },
  PAUSED: {
    label: 'PAUSED',
    className: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
  },
  COMPLETED: {
    label: 'COMPLETED',
    className: 'bg-muted text-muted-foreground border-border',
  },
}

function formatReadableDate(dateStr: string): string {
  try {
    const parsed = parseISO(dateStr)
    if (isNaN(parsed.getTime())) return dateStr
    return format(parsed, 'MMM d, yyyy')
  } catch {
    return dateStr
  }
}

export function CampaignsOverviewClient({
  initialCampaigns,
  clients,
}: CampaignsOverviewClientProps) {
  const router = useRouter()
  const [campaigns, setCampaigns] = useState<CampaignWithStats[]>(initialCampaigns)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [isCreateOpen, setIsCreateOpen] = useState(false)

  const refreshCampaigns = async () => {
    const res = await getCampaignsListAction()
    if (res.success && res.data) {
      setCampaigns(res.data.campaigns)
    }
  }

  const filteredCampaigns = useMemo(() => {
    const q = search.trim().toLowerCase()
    return campaigns.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        (c.client_name ? c.client_name.toLowerCase().includes(q) : false)
      )
    })
  }, [campaigns, search, statusFilter])

  const filterTabs: Array<{ key: StatusFilter; label: string }> = [
    { key: 'ALL', label: `All (${campaigns.length})` },
    {
      key: 'ACTIVE',
      label: `Active (${campaigns.filter((c) => c.status === 'ACTIVE').length})`,
    },
    {
      key: 'PAUSED',
      label: `Paused (${campaigns.filter((c) => c.status === 'PAUSED').length})`,
    },
    {
      key: 'COMPLETED',
      label: `Completed (${campaigns.filter((c) => c.status === 'COMPLETED').length})`,
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campaign Expenses"
        subtitle="Manage marketing and launch campaigns, budgets, and spending parameters."
        icon={TrendingUp}
        actions={
          <Button
            type="button"
            className="w-full sm:w-auto"
            onClick={() => setIsCreateOpen(true)}
          >
            <Plus className="h-4 w-4" />
            Create Campaign
          </Button>
        }
      />

      {/* Search & Status Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card/80 p-3 rounded-xl border border-border shadow-xs">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search campaigns or clients..."
            className="pl-9 h-9"
          />
        </div>

        <div className="flex w-full sm:w-auto overflow-x-auto no-scrollbar items-center min-h-9 p-1 rounded-lg bg-muted/40 border border-border/60 gap-1">
          {filterTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={cn(
                'shrink-0 px-2.5 sm:px-3 h-7 flex items-center rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                statusFilter === tab.key
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Campaign Card Grid */}
      {filteredCampaigns.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground bg-card rounded-2xl border border-border border-dashed">
          <p className="text-sm">No campaigns found.</p>
          <Button
            type="button"
            variant="link"
            onClick={() => setIsCreateOpen(true)}
          >
            Create your first campaign
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCampaigns.map((campaign) => {
            const badgeMeta = STATUS_BADGE_MAP[campaign.status] || STATUS_BADGE_MAP.ACTIVE
            const isOverBudget = campaign.remaining < 0
            const progressWidth = Math.min(100, Math.max(0, campaign.spentPercent))

            return (
              <div
                key={campaign.id}
                role="button"
                tabIndex={0}
                onClick={() => router.push(`/accounting/campaigns/${campaign.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    router.push(`/accounting/campaigns/${campaign.id}`)
                  }
                }}
                className="bg-card border border-border rounded-xl p-5 hover:border-border/80 transition-all cursor-pointer flex flex-col justify-between gap-4 shadow-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-lg font-bold text-foreground truncate min-w-0" title={campaign.name}>
                      {campaign.name}
                    </h3>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] font-bold tracking-wider px-2.5 py-0.5 shrink-0',
                        badgeMeta.className
                      )}
                    >
                      {badgeMeta.label}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <p className="truncate min-w-0">
                      {campaign.client_name ? (
                        <>
                          Client:{' '}
                          <span className="text-foreground font-medium">
                            {campaign.client_name}
                          </span>
                        </>
                      ) : (
                        'Internal Campaign'
                      )}
                    </p>
                    <p className="text-[11px] text-muted-foreground whitespace-nowrap shrink-0">
                      {formatReadableDate(campaign.start_date)} –{' '}
                      {formatReadableDate(campaign.end_date)}
                    </p>
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-border/50">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold tracking-wider text-muted-foreground uppercase">
                      Budget
                    </span>
                    <span className="text-sm font-bold font-mono text-foreground tabular-nums">
                      ₹{campaign.total_budget.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold tracking-wider text-muted-foreground uppercase">
                      Spent
                    </span>
                    <span className="text-sm font-bold font-mono text-rose-600 dark:text-rose-400 tabular-nums">
                      ₹{campaign.spent.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all',
                        isOverBudget ? 'bg-rose-500' : 'bg-primary'
                      )}
                      style={{ width: `${progressWidth}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <span className="font-semibold tracking-wider text-muted-foreground uppercase">
                      Remaining
                    </span>
                    <span
                      className={cn(
                        'text-sm font-bold font-mono tabular-nums',
                        isOverBudget
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {isOverBudget ? '-' : ''}₹
                      {Math.abs(campaign.remaining).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <CampaignModal
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
        clients={clients}
        onSuccess={refreshCampaigns}
      />
    </div>
  )
}
