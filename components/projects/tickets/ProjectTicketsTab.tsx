'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  ProjectTicket,
  TicketDashboardStats,
  TicketFilters,
  TicketUserProfile,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from '@/types/tickets'
import {
  getProjectTicketsAction,
  getProjectTeamMembersForTicketAction,
} from '@/lib/actions/tickets'
import { TicketStatusBadge } from './TicketStatusBadge'
import { TicketPriorityBadge } from './TicketPriorityBadge'
import { RaiseTicketModal } from './RaiseTicketModal'
import { TicketDetailsDrawer } from './TicketDetailsDrawer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dropdown } from '@/components/ui/Dropdown'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Plus,
  Search,
  Filter,
  ArrowUpDown,
  Ticket,
  Clock,
  PlayCircle,
  PauseCircle,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Loader2,
  Table as TableIcon,
  LayoutGrid,
  FileQuestion,
} from 'lucide-react'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import { createClient } from '@/lib/supabase/client'

dayjs.extend(relativeTime)

interface ProjectTicketsTabProps {
  projectId: string
  projectName: string
  currentUser: {
    id: string
    role?: string
    is_hod?: boolean
    first_name?: string
    last_name?: string
  }
  initialTicketId?: string | null
}

export function ProjectTicketsTab({
  projectId,
  projectName,
  currentUser,
  initialTicketId = null,
}: ProjectTicketsTabProps) {
  const [tickets, setTickets] = useState<ProjectTicket[]>([])
  const [stats, setStats] = useState<TicketDashboardStats>({
    total: 0,
    open: 0,
    in_progress: 0,
    on_hold: 0,
    resolved: 0,
    urgent: 0,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table')

  // Modals state
  const [isRaiseModalOpen, setIsRaiseModalOpen] = useState(false)
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId)
  const [isDetailsOpen, setIsDetailsOpen] = useState(Boolean(initialTicketId))

  // Team members for filter dropdowns
  const [teamMembers, setTeamMembers] = useState<TicketUserProfile[]>([])

  // Filters state
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [priorityFilter, setPriorityFilter] = useState('ALL')
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [assigneeFilter, setAssigneeFilter] = useState('ALL')
  const [requesterFilter, setRequesterFilter] = useState('ALL')
  const [sortBy, setSortBy] = useState<'newest' | 'oldest'>('newest')

  // Memoized filter dropdown options with proper names
  const statusOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Status: All' },
      ...TICKET_STATUSES.map((s) => ({
        value: s,
        label: `Status: ${s.replace('_', ' ')}`,
      })),
    ],
    []
  )

  const priorityOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Priority: All' },
      ...TICKET_PRIORITIES.map((p) => ({
        value: p,
        label: `Priority: ${p}`,
      })),
    ],
    []
  )

  const categoryOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Category: All' },
      ...TICKET_CATEGORIES.map((c) => ({
        value: c,
        label: `Category: ${c}`,
      })),
    ],
    []
  )

  const assigneeOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Assignee: All' },
      ...teamMembers.map((m) => ({
        value: m.id,
        label: `Assignee: ${m.name}`,
      })),
    ],
    [teamMembers]
  )

  const requesterOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Requester: All' },
      ...teamMembers.map((m) => ({
        value: m.id,
        label: `Requester: ${m.name}`,
      })),
    ],
    [teamMembers]
  )

  const sortOptions = useMemo(
    () => [
      { value: 'newest', label: 'Sort: Newest' },
      { value: 'oldest', label: 'Sort: Oldest' },
    ],
    []
  )

  // Load tickets data
  const loadTickets = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true)
      try {
        const filters: TicketFilters = {
          search: search.trim() || undefined,
          status: statusFilter !== 'ALL' ? statusFilter : undefined,
          priority: priorityFilter !== 'ALL' ? priorityFilter : undefined,
          category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
          assigned_to: assigneeFilter !== 'ALL' ? assigneeFilter : undefined,
          raised_by: requesterFilter !== 'ALL' ? requesterFilter : undefined,
          sort: sortBy,
        }

        const res = await getProjectTicketsAction(projectId, filters)
        if (res.success && res.data) {
          setTickets(res.data.tickets)
          setStats(res.data.stats)
        } else if (!silent) {
          toast.error(res.error || 'Failed to load tickets')
        }
      } catch (err: any) {
        if (!silent) toast.error(err.message || 'Error fetching tickets')
      } finally {
        if (!silent) setIsLoading(false)
      }
    },
    [projectId, search, statusFilter, priorityFilter, categoryFilter, assigneeFilter, requesterFilter, sortBy]
  )

  useEffect(() => {
    loadTickets()
  }, [loadTickets])

  // Fetch project team members for filter dropdowns
  useEffect(() => {
    getProjectTeamMembersForTicketAction(projectId).then((res) => {
      if (res.success && res.data) {
        setTeamMembers(res.data)
      }
    })
  }, [projectId])

  // Supabase Realtime listener on project_tickets
  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel(`project-tickets-tab-${projectId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_tickets', filter: `project_id=eq.${projectId}` },
        () => {
          loadTickets(true)
        }
      )
      .subscribe()

    // Cross-tab broadcast listener
    let bc: BroadcastChannel | null = null
    try {
      bc = new BroadcastChannel('erp-notifications-channel')
      bc.onmessage = () => {
        loadTickets(true)
      }
    } catch {}

    return () => {
      supabase.removeChannel(channel)
      if (bc) bc.close()
    }
  }, [projectId, loadTickets])

  const handleOpenTicket = (ticketId: string) => {
    setSelectedTicketId(ticketId)
    setIsDetailsOpen(true)
  }

  const handleResetFilters = () => {
    setSearch('')
    setStatusFilter('ALL')
    setPriorityFilter('ALL')
    setCategoryFilter('ALL')
    setAssigneeFilter('ALL')
    setRequesterFilter('ALL')
    setSortBy('newest')
  }

  const hasActiveFilters =
    Boolean(search) ||
    statusFilter !== 'ALL' ||
    priorityFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    assigneeFilter !== 'ALL' ||
    requesterFilter !== 'ALL' ||
    sortBy !== 'newest'

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h3 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <span>Project Tickets</span>
          {stats.total > 0 && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border/60">
              {stats.total}
            </span>
          )}
        </h3>
      </div>

      {/* 1. Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Total Tickets */}
        <div
          onClick={() => setStatusFilter('ALL')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            statusFilter === 'ALL'
              ? 'border-primary bg-primary/10 shadow-xs'
              : 'border-border/80 bg-card hover:bg-secondary/40'
          }`}
        >
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Total</span>
            <Ticket className="w-4 h-4 text-foreground/70" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-1.5">{stats.total}</p>
        </div>

        {/* Open Tickets */}
        <div
          onClick={() => setStatusFilter('OPEN')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            statusFilter === 'OPEN'
              ? 'border-blue-500 bg-blue-500/10 shadow-xs'
              : 'border-border/80 bg-card hover:bg-secondary/40'
          }`}
        >
          <div className="flex items-center justify-between text-blue-600 dark:text-blue-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Open</span>
            <Clock className="w-4 h-4" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-1.5">{stats.open}</p>
        </div>

        {/* In Progress */}
        <div
          onClick={() => setStatusFilter('IN_PROGRESS')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            statusFilter === 'IN_PROGRESS'
              ? 'border-amber-500 bg-amber-500/10 shadow-xs'
              : 'border-border/80 bg-card hover:bg-secondary/40'
          }`}
        >
          <div className="flex items-center justify-between text-amber-600 dark:text-amber-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">In Progress</span>
            <PlayCircle className="w-4 h-4" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-1.5">{stats.in_progress}</p>
        </div>

        {/* On Hold */}
        <div
          onClick={() => setStatusFilter('ON_HOLD')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            statusFilter === 'ON_HOLD'
              ? 'border-orange-500 bg-orange-500/10 shadow-xs'
              : 'border-border/80 bg-card hover:bg-secondary/40'
          }`}
        >
          <div className="flex items-center justify-between text-orange-600 dark:text-orange-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">On Hold</span>
            <PauseCircle className="w-4 h-4" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-1.5">{stats.on_hold}</p>
        </div>

        {/* Resolved */}
        <div
          onClick={() => setStatusFilter('RESOLVED')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            statusFilter === 'RESOLVED'
              ? 'border-emerald-500 bg-emerald-500/10 shadow-xs'
              : 'border-border/80 bg-card hover:bg-secondary/40'
          }`}
        >
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Resolved</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-1.5">{stats.resolved}</p>
        </div>

        {/* Urgent */}
        <div
          onClick={() => setPriorityFilter(priorityFilter === 'URGENT' ? 'ALL' : 'URGENT')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            priorityFilter === 'URGENT'
              ? 'border-rose-500 bg-rose-500/15 shadow-xs'
              : 'border-border/80 bg-card hover:bg-secondary/40'
          }`}
        >
          <div className="flex items-center justify-between text-rose-600 dark:text-rose-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Urgent</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-1.5">{stats.urgent}</p>
        </div>
      </div>

      {/* 2. Control Bar: Search, Filters, View Switch, Raise Ticket Button */}
      <div className="p-4 rounded-xl border border-border/80 bg-card shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search */}
          <div className="relative flex-1 min-w-0 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by ticket #, title, requester, assignee..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 bg-background text-xs sm:text-sm h-9"
            />
          </div>

          {/* Action buttons & view toggle */}
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <div className="flex items-center border border-border rounded-lg p-0.5 bg-background">
              <Button
                variant={viewMode === 'table' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setViewMode('table')}
                className="h-7 w-7 p-0"
                title="Table view"
              >
                <TableIcon className="w-3.5 h-3.5" />
              </Button>
              <Button
                variant={viewMode === 'cards' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setViewMode('cards')}
                className="h-7 w-7 p-0"
                title="Cards view"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </Button>
            </div>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleResetFilters}
                className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </Button>
            )}

            <Button
              onClick={() => setIsRaiseModalOpen(true)}
              className="h-9 sm:h-10 px-3.5 sm:px-4 rounded-lg font-bold bg-foreground text-background hover:bg-foreground/90 gap-1.5 shadow-xs tracking-wide text-xs sm:text-[13px] shrink-0 cursor-pointer"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={3} />
              <span>Raise Ticket</span>
            </Button>
          </div>
        </div>

        {/* Filter Dropdowns Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-border/60">
          {/* Status Filter */}
          <Dropdown
            value={statusFilter}
            onChange={(val) => setStatusFilter(val || 'ALL')}
            options={statusOptions}
            className="w-full space-y-0"
            buttonClassName="!h-8 !text-xs bg-background border-border/80 font-normal shadow-2xs hover:border-foreground/30 transition-colors"
          />

          {/* Priority Filter */}
          <Dropdown
            value={priorityFilter}
            onChange={(val) => setPriorityFilter(val || 'ALL')}
            options={priorityOptions}
            className="w-full space-y-0"
            buttonClassName="!h-8 !text-xs bg-background border-border/80 font-normal shadow-2xs hover:border-foreground/30 transition-colors"
          />

          {/* Category Filter */}
          <Dropdown
            value={categoryFilter}
            onChange={(val) => setCategoryFilter(val || 'ALL')}
            options={categoryOptions}
            className="w-full space-y-0"
            buttonClassName="!h-8 !text-xs bg-background border-border/80 font-normal shadow-2xs hover:border-foreground/30 transition-colors"
            contentClassName="max-h-56"
          />

          {/* Assignee Filter */}
          <Dropdown
            value={assigneeFilter}
            onChange={(val) => setAssigneeFilter(val || 'ALL')}
            options={assigneeOptions}
            className="w-full space-y-0"
            buttonClassName="!h-8 !text-xs bg-background border-border/80 font-normal shadow-2xs hover:border-foreground/30 transition-colors"
            contentClassName="max-h-56"
          />

          {/* Requester Filter */}
          <Dropdown
            value={requesterFilter}
            onChange={(val) => setRequesterFilter(val || 'ALL')}
            options={requesterOptions}
            className="w-full space-y-0"
            buttonClassName="!h-8 !text-xs bg-background border-border/80 font-normal shadow-2xs hover:border-foreground/30 transition-colors"
            contentClassName="max-h-56"
          />

          {/* Sort By */}
          <Dropdown
            value={sortBy}
            onChange={(val) => setSortBy((val as 'newest' | 'oldest') || 'newest')}
            options={sortOptions}
            className="w-full space-y-0"
            buttonClassName="!h-8 !text-xs bg-background border-border/80 font-normal shadow-2xs hover:border-foreground/30 transition-colors"
          />
        </div>
      </div>

      {/* 3. Tickets Content (Table or Cards) */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center p-16 gap-3 rounded-xl border border-border/80 bg-card">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
          <p className="text-xs text-muted-foreground font-medium">Loading project tickets...</p>
        </div>
      ) : tickets.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-16 text-center rounded-xl border border-border/80 bg-card gap-3">
          <div className="p-3.5 rounded-full bg-secondary/50 text-muted-foreground">
            <FileQuestion className="w-8 h-8 opacity-60" />
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">No tickets found</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm">
              {hasActiveFilters
                ? 'No tickets match the selected filters. Try resetting your search or filter options.'
                : 'No requests have been raised in this project yet. Raise a ticket to assign a task to a team member.'}
            </p>
          </div>
          {!hasActiveFilters && (
            <Button
              size="sm"
              onClick={() => setIsRaiseModalOpen(true)}
              className="mt-2 font-semibold bg-foreground text-background"
            >
              <Plus className="w-4 h-4 mr-1.5" /> Raise First Ticket
            </Button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW */
        <div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-[13px]">
              <thead className="bg-secondary/40 border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted-foreground select-none">
                <tr>
                  <th className="py-3 px-4">Ticket</th>
                  <th className="py-3 px-4">Title</th>
                  <th className="py-3 px-4">Requester</th>
                  <th className="py-3 px-4">Assignee</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {tickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => handleOpenTicket(t.id)}
                    className="hover:bg-muted/40 transition-colors cursor-pointer group"
                  >
                    {/* Ticket Number & Category */}
                    <td className="py-3 px-4 shrink-0 whitespace-nowrap">
                      <span className="font-mono font-bold text-xs text-foreground group-hover:text-primary transition-colors">
                        {t.ticket_number}
                      </span>
                      <p className="text-[10px] text-muted-foreground mt-0.5">{t.category}</p>
                    </td>

                    {/* Title */}
                    <td className="py-3 px-4 max-w-xs sm:max-w-md">
                      <p className="font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                        {t.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate line-clamp-1 mt-0.5">
                        {t.description}
                      </p>
                    </td>

                    {/* Requester */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <Avatar className="h-6 w-6 border border-border shrink-0">
                          <AvatarImage src={t.requester_profile?.profile_photo || ''} />
                          <AvatarFallback className="text-[9px] bg-secondary font-bold">
                            {(t.requester_profile?.name || 'U').slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium text-foreground text-xs truncate max-w-[110px]">
                          {t.requester_profile?.name}
                        </span>
                      </div>
                    </td>

                    {/* Assignee */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <Avatar className="h-6 w-6 border border-primary/30 shrink-0">
                          <AvatarImage src={t.assignee_profile?.profile_photo || ''} />
                          <AvatarFallback className="text-[9px] bg-primary/20 text-primary font-bold">
                            {(t.assignee_profile?.name || 'A').slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-semibold text-foreground text-xs truncate max-w-[110px]">
                          {t.assignee_profile?.name}
                        </span>
                      </div>
                    </td>

                    {/* Priority */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <TicketPriorityBadge priority={t.priority} />
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <TicketStatusBadge status={t.status} />
                    </td>

                    {/* Created Date */}
                    <td className="py-3 px-4 text-right whitespace-nowrap text-muted-foreground text-xs">
                      {dayjs(t.created_at).fromNow()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* CARDS GRID VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {tickets.map((t) => (
            <div
              key={t.id}
              onClick={() => handleOpenTicket(t.id)}
              className="p-4 rounded-xl border border-border/80 bg-card hover:border-primary/50 transition-all cursor-pointer shadow-xs hover:shadow-md flex flex-col justify-between space-y-3 group"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-secondary border border-border text-foreground">
                    {t.ticket_number}
                  </span>
                  <TicketStatusBadge status={t.status} />
                </div>

                <h4 className="text-sm font-bold text-foreground group-hover:text-primary transition-colors line-clamp-2">
                  {t.title}
                </h4>

                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                  {t.description}
                </p>
              </div>

              <div className="pt-3 border-t border-border/60 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[11px] text-muted-foreground">{t.category}</span>
                  <TicketPriorityBadge priority={t.priority} />
                </div>

                <div className="flex items-center justify-between pt-1">
                  {/* Assignee Avatar */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Avatar className="h-6 w-6 border border-border shrink-0">
                      <AvatarImage src={t.assignee_profile?.profile_photo || ''} />
                      <AvatarFallback className="text-[9px] bg-primary/20 text-primary font-bold">
                        {(t.assignee_profile?.name || 'A').slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-xs font-medium text-foreground truncate max-w-[120px]">
                      {t.assignee_profile?.name}
                    </span>
                  </div>

                  <span className="text-[10px] text-muted-foreground shrink-0">
                    {dayjs(t.created_at).fromNow()}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Raise Ticket Modal */}
      <RaiseTicketModal
        isOpen={isRaiseModalOpen}
        onClose={() => setIsRaiseModalOpen(false)}
        projectId={projectId}
        projectName={projectName}
        onSuccess={() => {
          loadTickets(true)
        }}
      />

      {/* Ticket Details & Realtime Chat Drawer */}
      <TicketDetailsDrawer
        isOpen={isDetailsOpen}
        onClose={() => {
          setIsDetailsOpen(false)
          setSelectedTicketId(null)
        }}
        ticketId={selectedTicketId}
        currentUserId={currentUser.id}
        currentUserRole={currentUser.role}
        isCurrentUserHod={currentUser.is_hod}
        onTicketUpdated={() => loadTickets(true)}
      />
    </div>
  )
}
