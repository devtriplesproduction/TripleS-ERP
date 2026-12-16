'use client'

import { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dayjs from 'dayjs'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Pagination } from '@/components/ui/pagination'
import {
  Plus,
  Search,
  Upload,
  BarChart3,
  Webhook,
  LayoutList,
  Kanban,
  AlertCircle,
  Clock,
  CalendarClock,
  TrendingUp,
  ArrowRight,
  Phone,
  Mail,
  MapPin,
  Trophy,
  Coins,
  RotateCcw,
  X,
  Trash2,
  ChevronDown,
} from 'lucide-react'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
  SALES_REQUIREMENTS,
  SALES_SOURCES,
  SALES_STATUSES,
  type SalesLead,
  type SalesOwnerOption,
  type SalesStatus,
} from '@/types/sales'
import {
  computeSalesReport,
  formatCurrencyAmount,
  getTodayISTDateString,
  isFollowUpDueToday,
  isFollowUpOverdue,
  isLeadStale,
  isOpenSalesStatus,
} from '@/lib/validations/sales'
import { deleteSalesLeadAction, updateSalesLeadStatusAction } from '@/lib/actions/sales'
import { toast } from 'sonner'
import { SalesSourceBadge, SalesStatusBadge } from './sales-badges'
import { LeadFormModal } from './LeadFormModal'
import { StatusTransitionModal } from './StatusTransitionModal'
import { ImportLeadsModal } from './ImportLeadsModal'
import { WebhookInfoModal } from './WebhookInfoModal'

interface SalesWorkspaceProps {
  initialLeads: SalesLead[]
  owners: SalesOwnerOption[]
  initialView?: 'list' | 'board'
  initialQuickFilter?: 'all' | 'overdue' | 'due_today' | 'stale'
  showOverview?: boolean
  pageTitle?: string
}

export function SalesWorkspace({
  initialLeads,
  owners,
  initialView = 'list',
  initialQuickFilter = 'all',
  showOverview = true,
  pageTitle = 'Sales CRM',
}: SalesWorkspaceProps) {
  const router = useRouter()
  const [leads, setLeads] = useState<SalesLead[]>(initialLeads)
  const [viewMode, setViewMode] = useState<'list' | 'board'>(initialView)

  useEffect(() => {
    setViewMode(initialView)
  }, [initialView])

  useEffect(() => {
    setLeads(initialLeads)
  }, [initialLeads])

  // Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [sourceFilter, setSourceFilter] = useState<string>('all')
  const [reqFilter, setReqFilter] = useState<string>('all')
  const [ownerFilter, setOwnerFilter] = useState<string>('all')
  const [quickFilter, setQuickFilter] = useState<'all' | 'overdue' | 'due_today' | 'stale'>(
    initialQuickFilter
  )
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [editingLead, setEditingLead] = useState<SalesLead | null>(null)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [webhookModalOpen, setWebhookModalOpen] = useState(false)

  // Status transition modal (for drag-drop & quick move)
  const [transitionLead, setTransitionLead] = useState<SalesLead | null>(null)
  const [transitionTarget, setTransitionTarget] = useState<SalesStatus | null>(null)
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null)
  const [dragOverColumn, setDragOverColumn] = useState<SalesStatus | null>(null)
  const [leadToDelete, setLeadToDelete] = useState<SalesLead | null>(null)
  const [deletingLead, setDeletingLead] = useState(false)
  const [queueExpanded, setQueueExpanded] = useState(false)

  const todayIST = getTodayISTDateString()

  const summary = useMemo(() => computeSalesReport(leads), [leads])

  const followUpQueue = useMemo(() => {
    const overdue = leads.filter((l) => isFollowUpOverdue(l, todayIST))
    const dueToday = leads.filter((l) => isFollowUpDueToday(l, todayIST))
    return [...overdue, ...dueToday]
  }, [leads, todayIST])

  const filteredLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return leads.filter((lead) => {
      if (q) {
        const haystack = [
          lead.lead_code,
          lead.name,
          lead.business_name || '',
          lead.contact_no || '',
          lead.email || '',
          lead.location,
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }

      if (statusFilter !== 'all' && lead.status !== statusFilter) return false
      if (sourceFilter !== 'all' && lead.source !== sourceFilter) return false
      if (reqFilter !== 'all' && !lead.requirements.includes(reqFilter as any)) return false
      if (ownerFilter !== 'all' && lead.owner_id !== ownerFilter) return false

      if (quickFilter === 'overdue' && !isFollowUpOverdue(lead, todayIST)) return false
      if (quickFilter === 'due_today' && !isFollowUpDueToday(lead, todayIST)) return false
      if (quickFilter === 'stale' && !isLeadStale(lead)) return false

      return true
    })
  }, [leads, searchQuery, statusFilter, sourceFilter, reqFilter, ownerFilter, quickFilter, todayIST])

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / Math.max(1, pageSize)))
  const safePage = Math.min(currentPage, totalPages)
  const paginatedLeads = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filteredLeads.slice(start, start + pageSize)
  }, [filteredLeads, safePage, pageSize])

  const refreshData = () => {
    router.refresh()
  }

  const handleLeadSaved = (saved: SalesLead) => {
    setLeads((prev) => {
      const idx = prev.findIndex((l) => l.id === saved.id)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = saved
        return next
      }
      return [saved, ...prev]
    })
    refreshData()
  }

  const requestStatusChange = async (lead: SalesLead, nextStatus: SalesStatus) => {
    if (lead.status === nextStatus) return

    // For Won, Lost, or open leads missing a follow-up date, open the transition modal
    if (
      nextStatus === 'Won' ||
      nextStatus === 'Lost' ||
      (isOpenSalesStatus(nextStatus) && !lead.next_follow_up_date)
    ) {
      setTransitionLead(lead)
      setTransitionTarget(nextStatus)
      return
    }

    // Instant optimistic move between open stages when next_follow_up_date is already set
    const prevLead = lead
    const optimisticLead: SalesLead = { ...lead, status: nextStatus }
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? optimisticLead : l)))

    const res = await updateSalesLeadStatusAction({
      leadId: lead.id,
      status: nextStatus,
      next_follow_up_date: lead.next_follow_up_date,
    })

    if (!res.success || !res.data) {
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? prevLead : l)))
      toast.error(res.error || 'Failed to move lead')
      return
    }

    setLeads((prev) => prev.map((l) => (l.id === lead.id ? res.data! : l)))
    toast.success(`Moved ${lead.lead_code} to ${nextStatus}`)
    refreshData()
  }

  const handleDropOnColumn = (targetStatus: SalesStatus) => {
    setDragOverColumn(null)
    if (!draggedLeadId) return
    const lead = leads.find((l) => l.id === draggedLeadId)
    setDraggedLeadId(null)
    if (!lead || lead.status === targetStatus) return
    void requestStatusChange(lead, targetStatus)
  }

  const handleConfirmDelete = async () => {
    if (!leadToDelete) return
    setDeletingLead(true)
    try {
      const res = await deleteSalesLeadAction(leadToDelete.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete lead')
        return
      }
      setLeads((prev) => prev.filter((l) => l.id !== leadToDelete.id))
      toast.success(`Deleted lead ${leadToDelete.lead_code}`)
      setLeadToDelete(null)
      refreshData()
    } finally {
      setDeletingLead(false)
    }
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-24 sm:pb-10">
      <PageHeader
        title={pageTitle}
        icon={TrendingUp}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setImportModalOpen(true)}
            >
              <Upload className="h-4 w-4 mr-1.5" />
              Import Sheet
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setWebhookModalOpen(true)}
            >
              <Webhook className="h-4 w-4 mr-1.5" />
              Website Webhook
            </Button>
            <Link href="/sales/reports">
              <Button type="button" variant="outline" size="sm">
                <BarChart3 className="h-4 w-4 mr-1.5" />
                Sales Report
              </Button>
            </Link>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingLead(null)
                setAddModalOpen(true)
              }}
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Add Lead
            </Button>
          </div>
        }
      />

      {showOverview && (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() =>
                setQuickFilter(quickFilter === 'due_today' ? 'all' : 'due_today')
              }
              className="text-left cursor-pointer group"
            >
              <Card
                className={`glass-card h-full py-0 transition-all group-hover:border-primary/40 ${
                  quickFilter === 'due_today' ? 'border-primary/60 ring-1 ring-primary/20' : ''
                }`}
              >
                <CardContent className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs text-muted-foreground font-medium">
                      Today&apos;s &amp; Overdue
                    </div>
                    <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                      <span className="text-2xl font-bold tracking-tight">
                        {summary.followUpHealth.dueTodayCount}
                      </span>
                      <span className="text-xs text-muted-foreground">due</span>
                      {summary.followUpHealth.overdueCount > 0 && (
                        <Badge
                          variant="outline"
                          className="border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 text-[10px] px-1.5 py-0 h-5"
                        >
                          {summary.followUpHealth.overdueCount} overdue
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="h-9 w-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                    <CalendarClock className="h-4 w-4" />
                  </div>
                </CardContent>
              </Card>
            </button>

            <button
              type="button"
              onClick={() => setQuickFilter(quickFilter === 'stale' ? 'all' : 'stale')}
              className="text-left cursor-pointer group"
            >
              <Card
                className={`glass-card h-full py-0 transition-all group-hover:border-amber-500/40 ${
                  quickFilter === 'stale' ? 'border-amber-500/60 ring-1 ring-amber-500/20' : ''
                }`}
              >
                <CardContent className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs text-muted-foreground font-medium">
                      7-Day Inactive Leads
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-bold tracking-tight">
                        {summary.followUpHealth.staleCount}
                      </span>
                      <span className="text-xs text-muted-foreground">idle 7d+</span>
                    </div>
                  </div>
                  <div className="h-9 w-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
                    <Clock className="h-4 w-4" />
                  </div>
                </CardContent>
              </Card>
            </button>

            <Card className="glass-card h-full py-0 hover:border-sky-500/30 transition-colors">
              <CardContent className="p-4 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs text-muted-foreground font-medium">
                    Open Pipeline Value
                  </div>
                  <div className="space-y-0.5 text-sm font-semibold">
                    {(['INR', 'USD', 'EUR'] as const).map((curr) => {
                      const item = summary.dealsByCurrency[curr]
                      if (item.pipelineValue <= 0) return null
                      return (
                        <div key={curr}>
                          {formatCurrencyAmount(item.pipelineValue, curr)}{' '}
                          <span className="text-xs font-normal text-muted-foreground">
                            ({item.pipelineCount})
                          </span>
                        </div>
                      )
                    })}
                    {summary.dealsByCurrency.INR.pipelineValue === 0 &&
                      summary.dealsByCurrency.USD.pipelineValue === 0 &&
                      summary.dealsByCurrency.EUR.pipelineValue === 0 && (
                        <div className="text-xs font-normal text-muted-foreground pt-1">
                          No active quotes yet
                        </div>
                      )}
                  </div>
                </div>
                <div className="h-9 w-9 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-500 shrink-0">
                  <Coins className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card h-full py-0 hover:border-emerald-500/30 transition-colors">
              <CardContent className="p-4 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs text-muted-foreground font-medium">Win Rate</div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold tracking-tight">{summary.winRate}%</span>
                    <span className="text-xs text-muted-foreground">
                      ({summary.wonCount}W / {summary.lostCount}L)
                    </span>
                  </div>
                </div>
                <div className="h-9 w-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500 shrink-0">
                  <Trophy className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Today's Follow-ups & Overdue Queue (Collapsible, collapsed by default) */}
          <Card className="glass-card py-0 border-primary/20">
            <CardHeader
              onClick={() => setQueueExpanded((prev) => !prev)}
              className={`px-4 py-3.5 flex flex-row items-center justify-between gap-2 cursor-pointer select-none hover:bg-muted/20 transition-colors ${
                queueExpanded ? 'border-b border-border/40' : ''
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <CalendarClock className="h-4 w-4 text-primary shrink-0" />
                <CardTitle className="text-base">
                  Today&apos;s Follow-ups &amp; Overdue Queue ({followUpQueue.length})
                </CardTitle>
                {summary.followUpHealth.overdueCount > 0 && (
                  <Badge
                    variant="outline"
                    className="border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 text-[11px]"
                  >
                    {summary.followUpHealth.overdueCount} overdue
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {queueExpanded && followUpQueue.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={(e) => {
                      e.stopPropagation()
                      setQuickFilter(quickFilter === 'overdue' ? 'all' : 'overdue')
                    }}
                  >
                    {quickFilter === 'overdue' ? 'Show All Leads' : 'Filter Overdue Only'}
                  </Button>
                )}
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  {queueExpanded ? 'Collapse' : 'Click to expand'}
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-200 ${
                      queueExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </div>
            </CardHeader>
            {queueExpanded && (
              <CardContent className="p-4">
                {followUpQueue.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-2">
                    All caught up! No overdue or due-today follow-ups right now.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {followUpQueue.slice(0, 6).map((lead) => {
                      const overdue = isFollowUpOverdue(lead, todayIST)
                      return (
                        <Link
                          key={lead.id}
                          href={`/sales/${lead.id}`}
                          className={`group rounded-xl border p-3.5 transition-all hover:shadow-sm flex flex-col justify-between gap-3 ${
                            overdue
                              ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 hover:bg-red-500/15'
                              : 'border-border/70 bg-muted/20 hover:bg-muted/40 hover:border-primary/30'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded bg-background/80 border border-border/60">
                                  {lead.lead_code}
                                </span>
                                <SalesStatusBadge status={lead.status} className="text-[10px] py-0 h-5" />
                              </div>
                              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                            </div>
                            <div>
                              <div className="text-sm font-semibold truncate">{lead.name}</div>
                              <div className="text-xs text-muted-foreground truncate">
                                {lead.business_name ? `${lead.business_name} • ` : ''}
                                {lead.location}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40 text-[11px]">
                            <span className="font-medium flex items-center gap-1">
                              <CalendarClock className="h-3 w-3 opacity-75" />
                              {overdue ? 'Overdue: ' : 'Due Today: '}
                              {lead.next_follow_up_date
                                ? dayjs(lead.next_follow_up_date).format('DD MMM YYYY')
                                : '—'}
                            </span>
                            <SalesSourceBadge source={lead.source} className="text-[10px] py-0 h-5" />
                          </div>
                        </Link>
                      )
                    })}
                  </div>
                )}
              </CardContent>
            )}
          </Card>
        </>
      )}

      {/* Search, Filters & View Switcher */}
      <Card className="glass-card py-0">
        <CardContent className="p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col md:flex-row gap-2.5 md:items-center justify-between">
            <div className="relative flex-1 min-w-0">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, business, phone, email, or LD-0001..."
                className="pl-9 pr-8 h-9"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-muted/50 border border-border/60 shrink-0 self-start md:self-auto">
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'list' ? 'default' : 'ghost'}
                className="h-7 px-3 text-xs"
                onClick={() => setViewMode('list')}
              >
                <LayoutList className="h-3.5 w-3.5 mr-1.5" />
                List
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'board' ? 'default' : 'ghost'}
                className="h-7 px-3 text-xs"
                onClick={() => setViewMode('board')}
              >
                <Kanban className="h-3.5 w-3.5 mr-1.5" />
                Board
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v || 'all')}>
              <SelectTrigger className="w-full h-9 text-xs" aria-label="Filter by Status">
                <SelectValue>
                  {statusFilter === 'all' ? 'All Statuses' : statusFilter}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                {SALES_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={sourceFilter} onValueChange={(v) => setSourceFilter(v || 'all')}>
              <SelectTrigger className="w-full h-9 text-xs" aria-label="Filter by Source">
                <SelectValue>
                  {sourceFilter === 'all' ? 'All Sources' : sourceFilter}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sources</SelectItem>
                {SALES_SOURCES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={reqFilter} onValueChange={(v) => setReqFilter(v || 'all')}>
              <SelectTrigger className="w-full h-9 text-xs" aria-label="Filter by Requirement">
                <SelectValue>
                  {reqFilter === 'all' ? 'All Requirements' : reqFilter}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Requirements</SelectItem>
                {SALES_REQUIREMENTS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={ownerFilter} onValueChange={(v) => setOwnerFilter(v || 'all')}>
              <SelectTrigger className="w-full h-9 text-xs" aria-label="Filter by Owner">
                <SelectValue>
                  {ownerFilter === 'all'
                    ? 'All Owners'
                    : owners.find((o) => o.id === ownerFilter)?.name || 'Owner'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Owners</SelectItem>
                {owners.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'all', label: 'All', count: leads.length, dot: '' },
                  {
                    key: 'overdue',
                    label: 'Overdue',
                    count: summary.followUpHealth.overdueCount,
                    dot: summary.followUpHealth.overdueCount > 0 ? 'bg-red-500' : '',
                  },
                  {
                    key: 'due_today',
                    label: 'Due Today',
                    count: summary.followUpHealth.dueTodayCount,
                    dot: summary.followUpHealth.dueTodayCount > 0 ? 'bg-primary' : '',
                  },
                  {
                    key: 'stale',
                    label: 'Inactive 7d+',
                    count: summary.followUpHealth.staleCount,
                    dot: summary.followUpHealth.staleCount > 0 ? 'bg-amber-500' : '',
                  },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setQuickFilter(pill.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                    quickFilter === pill.key
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background/50 text-muted-foreground border-border/70 hover:text-foreground hover:bg-muted/40'
                  }`}
                >
                  {pill.dot && quickFilter !== pill.key && (
                    <span className={`h-1.5 w-1.5 rounded-full ${pill.dot}`} />
                  )}
                  <span>{pill.label}</span>
                  <span className="opacity-75">({pill.count})</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground">
                Showing {filteredLeads.length} of {leads.length}
              </span>
              {(searchQuery ||
                statusFilter !== 'all' ||
                sourceFilter !== 'all' ||
                reqFilter !== 'all' ||
                ownerFilter !== 'all' ||
                quickFilter !== 'all') && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    setSearchQuery('')
                    setStatusFilter('all')
                    setSourceFilter('all')
                    setReqFilter('all')
                    setOwnerFilter('all')
                    setQuickFilter('all')
                  }}
                >
                  <RotateCcw className="h-3 w-3 mr-1" />
                  Reset
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Content: List View or Kanban Board View */}
      {viewMode === 'list' ? (
        <Card className="glass-card py-0 overflow-hidden">
          {filteredLeads.length === 0 ? (
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              No leads match your current filters. Click <strong>+ Add Lead</strong> or{' '}
              <strong>Import Sheet</strong> to get started.
            </CardContent>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader className="bg-muted/40 text-xs text-muted-foreground uppercase">
                    <TableRow>
                      <TableHead>Lead</TableHead>
                      <TableHead>Contact &amp; Location</TableHead>
                      <TableHead>Requirements</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Follow-Up</TableHead>
                      <TableHead className="text-right">Quote / Deal</TableHead>
                      <TableHead className="w-10 text-right"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedLeads.map((lead) => {
                      const overdue = isFollowUpOverdue(lead, todayIST)
                      const stale = isLeadStale(lead)
                      return (
                        <TableRow key={lead.id}>
                          <TableCell className="min-w-[200px]">
                            <Link
                              href={`/sales/${lead.id}`}
                              className="group flex items-center gap-2.5"
                            >
                              <div className="h-8 w-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold text-xs shrink-0">
                                {lead.name.trim().charAt(0).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="text-[11px] font-mono text-muted-foreground leading-tight">
                                  {lead.lead_code}
                                </div>
                                <div className="font-semibold text-foreground group-hover:text-primary transition-colors whitespace-nowrap">
                                  {lead.name}
                                </div>
                                {lead.business_name && (
                                  <div className="text-xs text-muted-foreground truncate">
                                    {lead.business_name}
                                  </div>
                                )}
                              </div>
                            </Link>
                            {stale && (
                              <Badge
                                variant="outline"
                                className="mt-1.5 text-[10px] border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                              >
                                <Clock className="h-3 w-3 mr-1" /> 7d+ Inactive
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-xs space-y-0.5">
                            {lead.contact_no && (
                              <div className="flex items-center gap-1">
                                <Phone className="h-3 w-3 text-muted-foreground" />
                                {lead.contact_no}
                              </div>
                            )}
                            {lead.email && (
                              <div className="flex items-center gap-1 truncate max-w-[200px]">
                                <Mail className="h-3 w-3 text-muted-foreground" />
                                {lead.email}
                              </div>
                            )}
                            <div className="flex items-center gap-1 text-muted-foreground">
                              <MapPin className="h-3 w-3" />
                              {lead.location}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-normal">
                            <div className="flex flex-wrap gap-1 max-w-[200px]">
                              {lead.requirements.slice(0, 2).map((req) => (
                                <Badge key={req} variant="outline" className="text-[10px]">
                                  {req}
                                </Badge>
                              ))}
                              {lead.requirements.length > 2 && (
                                <Badge variant="outline" className="text-[10px]">
                                  +{lead.requirements.length - 2}
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <SalesSourceBadge source={lead.source} />
                          </TableCell>
                          <TableCell>
                            <SalesStatusBadge status={lead.status} />
                          </TableCell>
                          <TableCell className="text-xs">
                            {lead.next_follow_up_date ? (
                              <span
                                className={
                                  overdue
                                    ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 font-medium'
                                    : 'text-foreground font-medium'
                                }
                              >
                                {overdue && <AlertCircle className="h-3 w-3" />}
                                {dayjs(lead.next_follow_up_date).format('DD MMM YYYY')}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right text-xs font-medium">
                            {lead.status === 'Won' && lead.final_deal_value != null && lead.final_deal_currency
                              ? formatCurrencyAmount(lead.final_deal_value, lead.final_deal_currency)
                              : lead.latest_quote_amount != null && lead.latest_quote_currency
                              ? formatCurrencyAmount(lead.latest_quote_amount, lead.latest_quote_currency)
                              : '—'}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400"
                              onClick={() => setLeadToDelete(lead)}
                              aria-label={`Delete ${lead.lead_code}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Stacked Cards (360px+) */}
              <div className="md:hidden divide-y divide-border/50">
                {paginatedLeads.map((lead) => {
                  const overdue = isFollowUpOverdue(lead, todayIST)
                  const stale = isLeadStale(lead)
                  return (
                    <div key={lead.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/sales/${lead.id}`} className="min-w-0">
                          <div className="text-xs font-mono text-muted-foreground">{lead.lead_code}</div>
                          <div className="font-semibold text-base truncate">{lead.name}</div>
                          {lead.business_name && (
                            <div className="text-xs text-muted-foreground truncate">{lead.business_name}</div>
                          )}
                        </Link>
                        <SalesStatusBadge status={lead.status} />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <SalesSourceBadge source={lead.source} />
                        <span>{lead.location}</span>
                        {stale && (
                          <Badge
                            variant="outline"
                            className="text-[10px] border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          >
                            7d+ Inactive
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="text-xs">
                          {lead.next_follow_up_date ? (
                            <span
                              className={
                                overdue
                                  ? 'px-2 py-0.5 rounded border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 font-medium'
                                  : ''
                              }
                            >
                              Follow-up: {dayjs(lead.next_follow_up_date).format('DD MMM YYYY')}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Closed</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400"
                            onClick={() => setLeadToDelete(lead)}
                            aria-label={`Delete ${lead.lead_code}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                          <Link href={`/sales/${lead.id}`}>
                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs">
                              Open <ArrowRight className="h-3 w-3 ml-1" />
                            </Button>
                          </Link>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              <Pagination
                total={filteredLeads.length}
                page={safePage}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize)
                  setCurrentPage(1)
                }}
                itemLabel="leads"
                className="px-4 py-3 border-t border-border/50"
              />
            </>
          )}
        </Card>
      ) : (
        /* Kanban Board View */
        <div className="flex gap-3 overflow-x-auto pb-4">
          {SALES_STATUSES.map((columnStatus) => {
            const columnLeads = filteredLeads.filter((l) => l.status === columnStatus)
            return (
              <div
                key={columnStatus}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (dragOverColumn !== columnStatus) setDragOverColumn(columnStatus)
                }}
                onDragLeave={() => {
                  if (dragOverColumn === columnStatus) setDragOverColumn(null)
                }}
                onDrop={() => handleDropOnColumn(columnStatus)}
                className={`w-72 shrink-0 rounded-xl border p-3 space-y-2.5 transition-colors ${
                  dragOverColumn === columnStatus
                    ? 'border-primary/60 bg-primary/5'
                    : 'border-border/60 bg-muted/20'
                }`}
              >
                <div className="flex items-center justify-between pb-2 border-b border-border/50">
                  <SalesStatusBadge status={columnStatus} />
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                    {columnLeads.length}
                  </span>
                </div>

                <div className="space-y-2.5 min-h-[220px]">
                  {columnLeads.length === 0 ? (
                    <div className="h-24 rounded-lg border border-dashed border-border/50 flex items-center justify-center text-xs text-muted-foreground">
                      No leads
                    </div>
                  ) : (
                    columnLeads.map((lead) => {
                      const overdue = isFollowUpOverdue(lead, todayIST)
                      const stale = isLeadStale(lead)
                      const displayValue =
                        lead.status === 'Won' && lead.final_deal_value != null && lead.final_deal_currency
                          ? formatCurrencyAmount(lead.final_deal_value, lead.final_deal_currency)
                          : lead.latest_quote_amount != null && lead.latest_quote_currency
                          ? formatCurrencyAmount(lead.latest_quote_amount, lead.latest_quote_currency)
                          : null
                      return (
                        <div
                          key={lead.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedLeadId(lead.id)
                            e.dataTransfer.effectAllowed = 'move'
                          }}
                          onDragEnd={() => {
                            setDraggedLeadId(null)
                            setDragOverColumn(null)
                          }}
                          className={`bg-card border rounded-xl p-3 space-y-2.5 cursor-grab active:cursor-grabbing transition-all shadow-xs ${
                            draggedLeadId === lead.id
                              ? 'opacity-50 border-primary/50'
                              : 'border-border/70 hover:border-primary/30'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <Link href={`/sales/${lead.id}`} className="min-w-0 hover:text-primary">
                              <div className="text-[11px] font-mono text-muted-foreground">
                                {lead.lead_code}
                              </div>
                              <div className="font-semibold text-sm truncate">{lead.name}</div>
                              {lead.business_name && (
                                <div className="text-xs text-muted-foreground truncate">
                                  {lead.business_name}
                                </div>
                              )}
                            </Link>
                            <div className="flex items-center gap-1 shrink-0">
                              {displayValue && (
                                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  {displayValue}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => setLeadToDelete(lead)}
                                className="p-1 rounded text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                aria-label={`Delete ${lead.lead_code}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <SalesSourceBadge source={lead.source} />
                            <span className="text-[11px] text-muted-foreground truncate max-w-[120px]">
                              {lead.location}
                            </span>
                            {stale && (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                              >
                                7d+ Idle
                              </Badge>
                            )}
                          </div>

                          {lead.next_follow_up_date && (
                            <div
                              className={`text-[11px] flex items-center gap-1 ${
                                overdue
                                  ? 'text-red-600 dark:text-red-400 font-semibold'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              <CalendarClock className="h-3 w-3 shrink-0" />
                              {overdue ? 'Overdue: ' : 'Next: '}
                              {dayjs(lead.next_follow_up_date).format('DD MMM YYYY')}
                            </div>
                          )}

                          {/* Mobile-friendly Move Status */}
                          <Select
                            value={lead.status}
                            onValueChange={(val) => {
                              if (val) requestStatusChange(lead, val as SalesStatus)
                            }}
                          >
                            <SelectTrigger
                              size="sm"
                              className="w-full h-7 text-[11px]"
                              aria-label={`Move ${lead.lead_code} status`}
                            >
                              <SelectValue>{`Move: ${lead.status}`}</SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {SALES_STATUSES.map((s) => (
                                <SelectItem key={s} value={s}>
                                  Move: {s}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <LeadFormModal
        open={addModalOpen}
        onOpenChange={setAddModalOpen}
        lead={editingLead}
        owners={owners}
        onSuccess={handleLeadSaved}
      />

      <StatusTransitionModal
        open={Boolean(transitionLead && transitionTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setTransitionLead(null)
            setTransitionTarget(null)
          }
        }}
        lead={transitionLead}
        targetStatus={transitionTarget}
        onSuccess={handleLeadSaved}
      />

      <ImportLeadsModal
        open={importModalOpen}
        onOpenChange={setImportModalOpen}
        onSuccess={refreshData}
      />

      <WebhookInfoModal open={webhookModalOpen} onOpenChange={setWebhookModalOpen} />

      <ConfirmModal
        open={Boolean(leadToDelete)}
        onOpenChange={(open) => {
          if (!open) setLeadToDelete(null)
        }}
        title={leadToDelete ? `Delete ${leadToDelete.lead_code} (${leadToDelete.name})?` : 'Delete Lead?'}
        description="This will permanently delete this lead along with all its quotes and activity timeline. This action cannot be undone."
        confirmText="Delete Lead"
        variant="destructive"
        isLoading={deletingLead}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
