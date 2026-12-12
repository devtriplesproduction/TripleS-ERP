'use client'

import { useState, useMemo, useCallback } from 'react'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import {
  Bug,
  Sparkles,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  Ticket,
  UserCheck,
  RotateCcw,
  Wrench,
  Lock,
} from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { getErpTicketsAction } from '@/lib/actions/support-tickets'
import {
  ERP_TICKET_APPROVAL_STATUSES,
  ERP_TICKET_PRIORITIES,
  ERP_TICKET_STATUSES,
  type ErpTicket,
  type ErpTicketApprovalStatus,
  type ErpTicketPriority,
  type ErpTicketStats,
  type ErpTicketStatus,
  type ErpTicketType,
  type ErpTicketViewerContext,
} from '@/types/support-tickets'
import {
  TicketApprovalBadge,
  TicketWorkStatusBadge,
  formatTicketStatusLabel,
} from './ticket-badges'
import { RaiseTicketModal } from './RaiseTicketModal'
import { TicketDetailDialog } from './TicketDetailDialog'

dayjs.extend(relativeTime)

type TicketTab = 'all' | 'features' | 'bugs' | 'my_submissions' | 'assigned_to_me'

interface SupportTicketsClientProps {
  initialTickets: ErpTicket[]
  initialStats: ErpTicketStats
  viewer: ErpTicketViewerContext
}

export function SupportTicketsClient({
  initialTickets,
  initialStats,
  viewer,
}: SupportTicketsClientProps) {
  const defaultTab: TicketTab = viewer.canViewAll ? 'all' : 'my_submissions'

  const [tickets, setTickets] = useState<ErpTicket[]>(initialTickets)
  const [stats, setStats] = useState<ErpTicketStats>(initialStats)
  const [activeTab, setActiveTab] = useState<TicketTab>(defaultTab)
  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<'ALL' | ErpTicketType>('ALL')
  const [approvalFilter, setApprovalFilter] = useState<'ALL' | ErpTicketApprovalStatus>('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | ErpTicketStatus>('ALL')
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | ErpTicketPriority>('ALL')
  const [isRefreshing, setIsRefreshing] = useState(false)

  const [isRaiseOpen, setIsRaiseOpen] = useState(false)
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)

  const refreshTickets = useCallback(async () => {
    setIsRefreshing(true)
    try {
      const res = await getErpTicketsAction()
      if (res.success && res.data) {
        setTickets(res.data.tickets)
        setStats(res.data.stats)
      }
    } finally {
      setIsRefreshing(false)
    }
  }, [])

  const filteredTickets = useMemo(() => {
    let list = tickets

    switch (activeTab) {
      case 'features':
        list = list.filter((t) => t.type === 'FEATURE_REQUEST')
        break
      case 'bugs':
        list = list.filter((t) => t.type === 'BUG_REPORT')
        break
      case 'my_submissions':
        list = list.filter((t) => t.submitted_by === viewer.userId)
        break
      case 'assigned_to_me':
        list = list.filter((t) => t.assigned_to === viewer.userId)
        break
      default:
        break
    }

    if (typeFilter !== 'ALL') {
      list = list.filter((t) => t.type === typeFilter)
    }
    if (approvalFilter !== 'ALL') {
      list = list.filter((t) => t.approval_status === approvalFilter)
    }
    if (statusFilter !== 'ALL') {
      list = list.filter((t) => t.status === statusFilter)
    }
    if (priorityFilter !== 'ALL') {
      list = list.filter((t) => t.priority === priorityFilter)
    }

    const q = searchQuery.trim().toLowerCase()
    if (q) {
      list = list.filter(
        (t) =>
          t.ticket_code.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.submitter_name.toLowerCase().includes(q) ||
          t.module_area.toLowerCase().includes(q)
      )
    }

    return list
  }, [
    tickets,
    activeTab,
    typeFilter,
    approvalFilter,
    statusFilter,
    priorityFilter,
    searchQuery,
    viewer.userId,
  ])

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    typeFilter !== 'ALL' ||
    approvalFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    priorityFilter !== 'ALL'

  const resetFilters = () => {
    setSearchQuery('')
    setTypeFilter('ALL')
    setApprovalFilter('ALL')
    setStatusFilter('ALL')
    setPriorityFilter('ALL')
  }

  const handleOpenTicket = (id: string) => {
    setSelectedTicketId(id)
    setIsDetailOpen(true)
  }

  const handleCreated = async () => {
    await refreshTickets()
  }

  const handleTicketUpdated = async () => {
    await refreshTickets()
  }

  const handleTicketDeleted = async () => {
    setSelectedTicketId(null)
    await refreshTickets()
  }

  const mySubmissionsCount = useMemo(
    () => tickets.filter((t) => t.submitted_by === viewer.userId).length,
    [tickets, viewer.userId]
  )
  const assignedToMeCount = useMemo(
    () => tickets.filter((t) => t.assigned_to === viewer.userId).length,
    [tickets, viewer.userId]
  )

  return (
    <div className="max-w-7xl mx-auto space-y-5 px-2 sm:px-0 py-2 sm:py-4 pb-24 sm:pb-8 min-w-0">
      <PageHeader
        title="Feature & Bug Tickets"
        subtitle={
          viewer.canViewAll
            ? 'Manage ERP feature requests and bug reports.'
            : 'Submit and track ERP feature requests and bug reports.'
        }
        icon={Ticket}
        actions={
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as TicketTab)}
              className="w-auto max-w-full"
            >
              <TabsList className="justify-start w-auto">
                {viewer.canViewAll && (
                  <>
                    <TabsTrigger
                      value="all"
                      className="gap-1.5 data-active:border-primary/40"
                    >
                      All Tickets
                      <span className="text-[11px] font-semibold text-primary tabular-nums">
                        {tickets.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="features"
                      className="gap-1.5 data-active:border-primary/40"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                      Features
                    </TabsTrigger>
                    <TabsTrigger
                      value="bugs"
                      className="gap-1.5 data-active:border-primary/40"
                    >
                      <Bug className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                      Bugs
                    </TabsTrigger>
                  </>
                )}
                <TabsTrigger
                  value="my_submissions"
                  className="gap-1.5 data-active:border-primary/40"
                >
                  My Submissions
                  <span className="text-[11px] font-semibold text-primary tabular-nums">
                    {mySubmissionsCount}
                  </span>
                </TabsTrigger>
                {(viewer.isDevMember || assignedToMeCount > 0) && (
                  <TabsTrigger
                    value="assigned_to_me"
                    className="gap-1.5 data-active:border-primary/40"
                  >
                    Assigned to Me
                    <span className="text-[11px] font-semibold text-primary tabular-nums">
                      {assignedToMeCount}
                    </span>
                  </TabsTrigger>
                )}
              </TabsList>
            </Tabs>

            <Button
              onClick={() => setIsRaiseOpen(true)}
              className="gap-2 w-full sm:w-auto bg-primary text-primary-foreground hover:bg-primary/90 shrink-0"
            >
              <Plus className="h-4 w-4" />
              Raise Ticket
            </Button>
          </div>
        }
      />

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card size="sm" className="glass-card border-border/60 shadow-sm px-4 py-3.5 gap-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Open Bugs</span>
            <Bug className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-foreground">{stats.openBugs}</p>
        </Card>

        <Card size="sm" className="glass-card border-border/60 shadow-sm px-4 py-3.5 gap-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Pending Approvals</span>
            <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-foreground">
            {stats.pendingFeatureApprovals}
          </p>
        </Card>

        <Card size="sm" className="glass-card border-border/60 shadow-sm px-4 py-3.5 gap-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Active Dev Work</span>
            <Wrench className="h-4 w-4 text-primary" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-foreground">{stats.activeDevWork}</p>
        </Card>

        <Card size="sm" className="glass-card border-border/60 shadow-sm px-4 py-3.5 gap-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Resolved</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-foreground">{stats.resolved}</p>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 min-w-0">
        {/* Sub-filter shortcut for Pending Admin Approval when on Feature Requests */}
        {activeTab === 'features' && viewer.canViewAll && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={approvalFilter === 'PENDING_APPROVAL' ? 'default' : 'outline'}
              onClick={() =>
                setApprovalFilter(
                  approvalFilter === 'PENDING_APPROVAL' ? 'ALL' : 'PENDING_APPROVAL'
                )
              }
              className="gap-1.5 h-8 text-xs"
            >
              <Lock className="h-3 w-3" />
              Pending Approval ({stats.pendingFeatureApprovals})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={approvalFilter === 'APPROVED' ? 'default' : 'outline'}
              onClick={() =>
                setApprovalFilter(approvalFilter === 'APPROVED' ? 'ALL' : 'APPROVED')
              }
              className="gap-1.5 h-8 text-xs"
            >
              Approved
            </Button>
            <Button
              type="button"
              size="sm"
              variant={approvalFilter === 'REJECTED' ? 'default' : 'outline'}
              onClick={() =>
                setApprovalFilter(approvalFilter === 'REJECTED' ? 'ALL' : 'REJECTED')
              }
              className="gap-1.5 h-8 text-xs"
            >
              Rejected
            </Button>
          </div>
        )}

        {/* Filter Bar */}
        <Card size="sm" className="glass-card border-border/60 shadow-sm px-3 py-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative sm:col-span-2 lg:col-span-1 min-w-0">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ERP-xxxx, title, reporter..."
                className="pl-9 bg-input-bg border-input focus-visible:ring-ring"
              />
            </div>

            <Select value={typeFilter} onValueChange={(v) => v && setTypeFilter(v as 'ALL' | ErpTicketType)}>
              <SelectTrigger className="w-full bg-input-bg border-input focus-visible:ring-ring">
                <SelectValue>
                  {typeFilter === 'ALL'
                    ? 'All Types'
                    : typeFilter === 'FEATURE_REQUEST'
                      ? 'Feature Request'
                      : 'Bug Report'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Types</SelectItem>
                <SelectItem value="FEATURE_REQUEST">Feature Request</SelectItem>
                <SelectItem value="BUG_REPORT">Bug Report</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={approvalFilter}
              onValueChange={(v) => v && setApprovalFilter(v as 'ALL' | ErpTicketApprovalStatus)}
            >
              <SelectTrigger className="w-full bg-input-bg border-input focus-visible:ring-ring">
                <SelectValue>
                  {approvalFilter === 'ALL'
                    ? 'All Approvals'
                    : approvalFilter.replace(/_/g, ' ')}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Approvals</SelectItem>
                {ERP_TICKET_APPROVAL_STATUSES.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a.replace(/_/g, ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={(v) => v && setStatusFilter(v as 'ALL' | ErpTicketStatus)}>
              <SelectTrigger className="w-full bg-input-bg border-input focus-visible:ring-ring">
                <SelectValue>
                  {statusFilter === 'ALL'
                    ? 'All Statuses'
                    : formatTicketStatusLabel(statusFilter)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                {ERP_TICKET_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {formatTicketStatusLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex gap-2 min-w-0">
              <Select
                value={priorityFilter}
                onValueChange={(v) => v && setPriorityFilter(v as 'ALL' | ErpTicketPriority)}
              >
                <SelectTrigger className="w-full bg-input-bg border-input focus-visible:ring-ring">
                  <SelectValue>
                    {priorityFilter === 'ALL'
                      ? 'All Priorities'
                      : priorityFilter.charAt(0) + priorityFilter.slice(1).toLowerCase()}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Priorities</SelectItem>
                  {ERP_TICKET_PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p.charAt(0) + p.slice(1).toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={resetFilters}
                  title="Reset filters"
                  className="shrink-0"
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* Ticket Cards List */}
      {filteredTickets.length === 0 ? (
        <Card className="glass-card border-border/60 shadow-sm px-6 py-10 sm:py-12 text-center items-center gap-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Ticket className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-foreground">No tickets found</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              {hasActiveFilters
                ? 'Try clearing your search or filters to see more tickets.'
                : 'Raise a feature request or bug report to get started.'}
            </p>
          </div>
          <div className="pt-1">
            {hasActiveFilters ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Clear Filters
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => setIsRaiseOpen(true)}
                className="gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" />
                Raise Ticket
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <div
          className={cn(
            'rounded-xl border border-border/60 bg-card/80 dark:bg-card/70 divide-y divide-border/50 overflow-hidden shadow-sm',
            isRefreshing && 'opacity-70 transition-opacity'
          )}
        >
          {filteredTickets.map((ticket) => {
            const isLockedFeature =
              ticket.type === 'FEATURE_REQUEST' && ticket.approval_status !== 'APPROVED'
            const isBug = ticket.type === 'BUG_REPORT'

            return (
              <button
                key={ticket.id}
                type="button"
                onClick={() => handleOpenTicket(ticket.id)}
                className="group w-full min-w-0 text-left px-4 py-3 hover:bg-muted/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring flex flex-col gap-1.5"
              >
                {/* Row 1: Code + Title | Primary Status Pill */}
                <div className="flex items-center justify-between gap-3 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-xs text-muted-foreground shrink-0">
                      {ticket.ticket_code}
                    </span>
                    <h3 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                      {ticket.title}
                    </h3>
                  </div>

                  <div className="shrink-0">
                    {isLockedFeature ? (
                      <TicketApprovalBadge approvalStatus={ticket.approval_status} />
                    ) : (
                      <TicketWorkStatusBadge status={ticket.status} />
                    )}
                  </div>
                </div>

                {/* Row 2: Subtle inline metadata | Time */}
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 font-medium',
                        isBug ? 'text-rose-600 dark:text-rose-400' : 'text-primary'
                      )}
                    >
                      {isBug ? <Bug className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                      {isBug ? 'Bug' : 'Feature'}
                    </span>
                    <span>·</span>
                    <span>{ticket.module_area}</span>
                    <span>·</span>
                    <span>{ticket.submitter_name}</span>
                    <span>·</span>
                    <span>
                      {ticket.priority.charAt(0) + ticket.priority.slice(1).toLowerCase()}
                    </span>
                    {ticket.assignee_name && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-foreground">
                          <UserCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                          {ticket.assignee_name}
                        </span>
                      </>
                    )}
                  </div>

                  <span className="inline-flex items-center gap-1 shrink-0 text-[11px]">
                    <Clock className="h-3 w-3" />
                    {dayjs(ticket.created_at).fromNow()}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {/* Raise Ticket Modal */}
      <RaiseTicketModal
        open={isRaiseOpen}
        onOpenChange={setIsRaiseOpen}
        onCreated={handleCreated}
      />

      {/* Ticket Detail Dialog */}
      <TicketDetailDialog
        ticketId={selectedTicketId}
        open={isDetailOpen}
        onOpenChange={setIsDetailOpen}
        viewer={viewer}
        onTicketUpdated={handleTicketUpdated}
        onTicketDeleted={handleTicketDeleted}
      />
    </div>
  )
}
