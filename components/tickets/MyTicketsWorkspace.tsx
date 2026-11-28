'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  ProjectTicket,
  TicketDashboardStats,
  TICKET_STATUSES,
  TICKET_PRIORITIES,
} from '@/types/tickets'
import { getMyTicketsAction } from '@/lib/actions/tickets'
import { TicketStatusBadge } from '@/components/projects/tickets/TicketStatusBadge'
import { TicketPriorityBadge } from '@/components/projects/tickets/TicketPriorityBadge'
import { TicketDetailsDrawer } from '@/components/projects/tickets/TicketDetailsDrawer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Ticket,
  Search,
  RotateCcw,
  Clock,
  PlayCircle,
  PauseCircle,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  UserCheck,
  SendHorizontal,
  FolderKanban,
  FileQuestion,
} from 'lucide-react'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import { createClient } from '@/lib/supabase/client'

dayjs.extend(relativeTime)

interface MyTicketsWorkspaceProps {
  currentUser: {
    id: string
    role?: string
    is_hod?: boolean
    first_name?: string
    last_name?: string
  }
}

export function MyTicketsWorkspace({ currentUser }: MyTicketsWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<'assigned' | 'raised'>('assigned')
  const [raisedTickets, setRaisedTickets] = useState<ProjectTicket[]>([])
  const [assignedTickets, setAssignedTickets] = useState<ProjectTicket[]>([])
  const [stats, setStats] = useState<TicketDashboardStats>({
    total: 0,
    open: 0,
    in_progress: 0,
    on_hold: 0,
    resolved: 0,
    urgent: 0,
  })
  const [isLoading, setIsLoading] = useState(true)

  // Drawer state
  const searchParams = useSearchParams()
  const ticketQueryParam = searchParams.get('ticket')
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(ticketQueryParam || null)
  const [isDetailsOpen, setIsDetailsOpen] = useState(Boolean(ticketQueryParam))

  // Auto-open ticket if ticket query param is in URL
  useEffect(() => {
    if (ticketQueryParam) {
      setSelectedTicketId(ticketQueryParam)
      setIsDetailsOpen(true)
    }
  }, [ticketQueryParam])

  // If the query ticket is in raised tickets, switch tab to raised
  useEffect(() => {
    if (ticketQueryParam && raisedTickets.length > 0) {
      if (raisedTickets.some((t) => t.id === ticketQueryParam)) {
        setActiveTab('raised')
      }
    }
  }, [ticketQueryParam, raisedTickets])

  // Filters
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [priorityFilter, setPriorityFilter] = useState('ALL')

  const loadMyTickets = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true)
      try {
        const res = await getMyTicketsAction({
          status: statusFilter !== 'ALL' ? statusFilter : undefined,
          priority: priorityFilter !== 'ALL' ? priorityFilter : undefined,
          search: search.trim() || undefined,
        })

        if (res.success && res.data) {
          setRaisedTickets(res.data.raisedTickets)
          setAssignedTickets(res.data.assignedTickets)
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
    [statusFilter, priorityFilter, search]
  )

  useEffect(() => {
    loadMyTickets()
  }, [loadMyTickets])

  // Realtime updates
  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel('my-tickets-workspace-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_tickets' },
        () => {
          loadMyTickets(true)
        }
      )
      .subscribe()

    let bc: BroadcastChannel | null = null
    try {
      bc = new BroadcastChannel('erp-notifications-channel')
      bc.onmessage = () => {
        loadMyTickets(true)
      }
    } catch {}

    return () => {
      supabase.removeChannel(channel)
      if (bc) bc.close()
    }
  }, [loadMyTickets])

  const displayedTickets = activeTab === 'assigned' ? assignedTickets : raisedTickets

  const handleOpenTicket = (ticketId: string) => {
    setSelectedTicketId(ticketId)
    setIsDetailsOpen(true)
  }

  const handleResetFilters = () => {
    setSearch('')
    setStatusFilter('ALL')
    setPriorityFilter('ALL')
  }

  const hasActiveFilters = Boolean(search) || statusFilter !== 'ALL' || priorityFilter !== 'ALL'

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground font-sans">
            My Tickets
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Support requests and assigned tickets
          </p>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Total */}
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

        {/* Open */}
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

      {/* Tabs & Controls */}
      <div className="p-4 rounded-xl glass-card space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Main View Switch (Assigned to Me vs Raised by Me) */}
          <div className="flex items-center p-1 rounded-lg glass shrink-0 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('assigned')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'assigned'
                  ? 'glass-active'
                  : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Assigned to Me</span>
              <span className="ml-1 text-[11px] opacity-75 font-mono">
                ({assignedTickets.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('raised')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'raised'
                  ? 'glass-active'
                  : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <SendHorizontal className="w-3.5 h-3.5" />
              <span>Tickets I Raised</span>
              <span className="ml-1 text-[11px] opacity-75 font-mono">
                ({raisedTickets.length})
              </span>
            </button>
          </div>

          {/* Search */}
          <div className="relative flex-1 min-w-0 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10 pointer-events-none" />
            <Input
              placeholder="Search tickets by number, title, project..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 text-xs sm:text-sm h-9"
            />
          </div>

          {/* Reset Filters */}
          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleResetFilters}
              className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </Button>
          )}
        </div>

        {/* Filters Row */}
        <div className="flex items-center gap-2 pt-2 border-t border-border/60 flex-wrap">
          <Select value={statusFilter} onValueChange={(val) => setStatusFilter(val || 'ALL')}>
            <SelectTrigger className="h-8 text-xs bg-background w-36">
              <SelectValue placeholder="Status: All" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">
                Status: All
              </SelectItem>
              {TICKET_STATUSES.map((s) => (
                <SelectItem key={s} value={s} className="text-xs">
                  {s.replace('_', ' ')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={priorityFilter} onValueChange={(val) => setPriorityFilter(val || 'ALL')}>
            <SelectTrigger className="h-8 text-xs bg-background w-36">
              <SelectValue placeholder="Priority: All" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">
                Priority: All
              </SelectItem>
              {TICKET_PRIORITIES.map((p) => (
                <SelectItem key={p} value={p} className="text-xs">
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Tickets Table */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center p-16 gap-3 rounded-xl border border-border/80 bg-card">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
          <p className="text-xs text-muted-foreground font-medium">Loading tickets...</p>
        </div>
      ) : displayedTickets.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-16 text-center rounded-xl border border-border/80 bg-card gap-3">
          <div className="p-3.5 rounded-full bg-secondary/50 text-muted-foreground">
            <FileQuestion className="w-8 h-8 opacity-60" />
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">
              {activeTab === 'assigned'
                ? 'No tickets assigned to you'
                : 'You have not raised any tickets'}
            </h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm">
              {hasActiveFilters
                ? 'No tickets match the selected filters. Try resetting your search.'
                : activeTab === 'assigned'
                ? 'When team members raise requests and assign them to you in their projects, they will appear here.'
                : 'Tickets you raise across your projects will be displayed here for real-time tracking.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-[13px]">
              <thead className="bg-secondary/40 border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted-foreground select-none">
                <tr>
                  <th className="py-3 px-4">Ticket</th>
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-4">Title</th>
                  <th className="py-3 px-4">
                    {activeTab === 'assigned' ? 'Requester' : 'Assignee'}
                  </th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Last Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {displayedTickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => handleOpenTicket(t.id)}
                    className="hover:bg-muted/40 transition-colors cursor-pointer group"
                  >
                    {/* Ticket Number & Category */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono font-bold text-xs text-foreground group-hover:text-primary transition-colors">
                        {t.ticket_number}
                      </span>
                      <p className="text-[10px] text-muted-foreground mt-0.5">{t.category}</p>
                    </td>

                    {/* Project */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <FolderKanban className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span className="font-medium text-foreground truncate max-w-[140px]">
                          {t.project_name || 'Project'}
                        </span>
                      </div>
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

                    {/* Requester or Assignee */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      {activeTab === 'assigned' ? (
                        <div className="flex items-center gap-2">
                          <Avatar className="h-6 w-6 border border-border shrink-0">
                            <AvatarImage src={t.requester_profile?.profile_photo || ''} />
                            <AvatarFallback className="text-[9px] bg-secondary font-bold">
                              {(t.requester_profile?.name || 'U').slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <span className="font-medium text-foreground text-xs truncate max-w-[120px]">
                            {t.requester_profile?.name}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Avatar className="h-6 w-6 border border-primary/30 shrink-0">
                            <AvatarImage src={t.assignee_profile?.profile_photo || ''} />
                            <AvatarFallback className="text-[9px] bg-primary/20 text-primary font-bold">
                              {(t.assignee_profile?.name || 'A').slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <span className="font-semibold text-foreground text-xs truncate max-w-[120px]">
                            {t.assignee_profile?.name}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Priority */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <TicketPriorityBadge priority={t.priority} />
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <TicketStatusBadge status={t.status} />
                    </td>

                    {/* Last Updated */}
                    <td className="py-3 px-4 text-right whitespace-nowrap text-muted-foreground text-xs">
                      {dayjs(t.updated_at).fromNow()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ticket Details & Realtime Chat Drawer */}
      <TicketDetailsDrawer
        isOpen={isDetailsOpen}
        onClose={() => {
          setIsDetailsOpen(false)
          setSelectedTicketId(null)
          if (typeof window !== 'undefined' && window.location.search.includes('ticket=')) {
            const url = new URL(window.location.href)
            url.searchParams.delete('ticket')
            window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''))
          }
        }}
        ticketId={selectedTicketId}
        currentUserId={currentUser.id}
        currentUserRole={currentUser.role}
        isCurrentUserHod={currentUser.is_hod}
        onTicketUpdated={() => loadMyTickets(true)}
      />
    </div>
  )
}
