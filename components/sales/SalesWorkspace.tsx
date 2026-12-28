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
  LayoutList,
  Kanban,
  AlertCircle,
  Clock,
  CalendarClock,
  TrendingUp,
  ArrowRight,
  Phone,
  Mail,
  Trophy,
  Coins,
  RotateCcw,
  X,
  Trash2,
  ChevronDown,
} from 'lucide-react'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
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
import { KpiCard } from '@/components/common/KpiCard'
import { LeadFormModal } from './LeadFormModal'
import { StatusTransitionModal } from './StatusTransitionModal'
import { ImportLeadsModal } from './ImportLeadsModal'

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
  initialView = 'board',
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
  const [quickFilter, setQuickFilter] = useState<'all' | 'overdue' | 'due_today' | 'stale'>(
    initialQuickFilter
  )
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [editingLead, setEditingLead] = useState<SalesLead | null>(null)
  const [importModalOpen, setImportModalOpen] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      if (params.get('new') === '1') {
        setAddModalOpen(true)
        router.replace('/sales', { scroll: false })
      }
    }
  }, [router])

  // Status transition modal (for drag-drop & quick move)
  const [transitionLead, setTransitionLead] = useState<SalesLead | null>(null)
  const [transitionTarget, setTransitionTarget] = useState<SalesStatus | null>(null)
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null)
  const [dragOverColumn, setDragOverColumn] = useState<SalesStatus | null>(null)
  const [leadToDelete, setLeadToDelete] = useState<SalesLead | null>(null)
  const [deletingLead, setDeletingLead] = useState(false)

  const todayIST = getTodayISTDateString()

  const summary = useMemo(() => computeSalesReport(leads), [leads])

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

      if (quickFilter === 'overdue' && !isFollowUpOverdue(lead, todayIST)) return false
      if (quickFilter === 'due_today' && !isFollowUpDueToday(lead, todayIST)) return false
      if (quickFilter === 'stale' && !isLeadStale(lead)) return false

      return true
    })
  }, [leads, searchQuery, statusFilter, sourceFilter, quickFilter, todayIST])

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
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto justify-center"
              onClick={() => setImportModalOpen(true)}
            >
              <Upload className="h-4 w-4 mr-1.5" />
              Import Sheet
            </Button>
            <Button
              type="button"
              size="sm"
              className="w-full sm:w-auto justify-center"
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
            <KpiCard
              label="Today's & Overdue"
              value={summary.followUpHealth.dueTodayCount}
              icon={CalendarClock}
              iconClassName="text-primary"
              iconContainerClassName="bg-primary/10 border-primary/20"
              active={quickFilter === 'due_today'}
              onClick={() =>
                setQuickFilter(quickFilter === 'due_today' ? 'all' : 'due_today')
              }
            />

            <KpiCard
              label="7-Day Inactive"
              value={summary.followUpHealth.staleCount}
              icon={Clock}
              iconClassName="text-amber-500"
              iconContainerClassName="bg-amber-500/10 border-amber-500/20"
              active={quickFilter === 'stale'}
              onClick={() => setQuickFilter(quickFilter === 'stale' ? 'all' : 'stale')}
            />

            <KpiCard
              label="Open Pipeline"
              value={
                summary.dealsByCurrency.INR.pipelineValue > 0
                  ? formatCurrencyAmount(summary.dealsByCurrency.INR.pipelineValue, 'INR')
                  : '—'
              }
              icon={Coins}
              iconClassName="text-sky-500"
              iconContainerClassName="bg-sky-500/10 border-sky-500/20"
            />

            <KpiCard
              label="Win Rate"
              value={`${summary.winRate}%`}
              icon={Trophy}
              iconClassName="text-emerald-500"
              iconContainerClassName="bg-emerald-500/10 border-emerald-500/20"
            />
          </div>
        </>
      )}

      {/* Search, Filters & View Switcher */}
      <Card className="border-border/60 bg-card rounded-xl shadow-xs py-0">
        <CardContent className="p-3 sm:p-3.5 space-y-2.5">
          <div className="flex flex-col lg:flex-row lg:items-center gap-2 justify-between">
            <div className="relative flex-1 min-w-0">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search leads, phone, email..."
                className="pl-9 pr-8 h-9 text-xs"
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

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:items-center gap-2 shrink-0">
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v || 'all')}>
                <SelectTrigger className="w-full lg:w-40 !h-9 text-xs" aria-label="Filter by Status">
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
                <SelectTrigger className="w-full lg:w-40 !h-9 text-xs" aria-label="Filter by Source">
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

              <Select
                value={quickFilter}
                onValueChange={(v) =>
                  setQuickFilter((v as 'all' | 'overdue' | 'due_today' | 'stale') || 'all')
                }
              >
                <SelectTrigger className="col-span-2 sm:col-span-1 w-full lg:w-40 !h-9 text-xs" aria-label="Filter by Follow-Up">
                  <SelectValue>
                    {quickFilter === 'all'
                      ? `All Follow-Ups (${leads.length})`
                      : quickFilter === 'overdue'
                      ? `Overdue (${summary.followUpHealth.overdueCount})`
                      : quickFilter === 'due_today'
                      ? `Due Today (${summary.followUpHealth.dueTodayCount})`
                      : `Inactive 7d+ (${summary.followUpHealth.staleCount})`}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Follow-Ups ({leads.length})</SelectItem>
                  <SelectItem value="overdue">
                    Overdue ({summary.followUpHealth.overdueCount})
                  </SelectItem>
                  <SelectItem value="due_today">
                    Due Today ({summary.followUpHealth.dueTodayCount})
                  </SelectItem>
                  <SelectItem value="stale">
                    Inactive 7d+ ({summary.followUpHealth.staleCount})
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="inline-flex items-center h-9 p-1 gap-0.5 rounded-lg bg-muted/50 border border-border/60 shrink-0 self-start lg:self-auto">
              <Button
                type="button"
                size="icon"
                variant={viewMode === 'list' ? 'default' : 'ghost'}
                className="h-full w-8"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                title="List view"
              >
                <LayoutList className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant={viewMode === 'board' ? 'default' : 'ghost'}
                className="h-full w-8"
                onClick={() => setViewMode('board')}
                aria-label="Board view"
                title="Board view"
              >
                <Kanban className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {(searchQuery ||
            statusFilter !== 'all' ||
            sourceFilter !== 'all' ||
            quickFilter !== 'all') && (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setSearchQuery('')
                  setStatusFilter('all')
                  setSourceFilter('all')
                  setQuickFilter('all')
                }}
              >
                <RotateCcw className="h-3 w-3 mr-1" />
                Reset Filters
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Main Content: List View or Kanban Board View */}
      {viewMode === 'list' ? (
        <Card className="border-border/60 bg-card rounded-xl shadow-xs py-0 overflow-hidden">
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
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="text-xs font-medium text-muted-foreground">Lead</TableHead>
                      <TableHead className="text-xs font-medium text-muted-foreground">Contact</TableHead>
                      <TableHead className="text-xs font-medium text-muted-foreground">Status</TableHead>
                      <TableHead className="text-xs font-medium text-muted-foreground">Follow-Up</TableHead>
                      <TableHead className="text-xs font-medium text-muted-foreground">Quote / Deal</TableHead>
                      <TableHead className="w-10 text-right"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedLeads.map((lead) => {
                      const overdue = isFollowUpOverdue(lead, todayIST)
                      const stale = isLeadStale(lead)
                      return (
                        <TableRow
                          key={lead.id}
                          onClick={() => router.push(`/sales/${lead.id}`)}
                          className="cursor-pointer"
                        >
                          <TableCell className="min-w-[180px]">
                            <div className="group flex items-center gap-2.5">
                              <div className="h-8 w-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold text-xs shrink-0">
                                {lead.name.trim().charAt(0).toUpperCase()}
                              </div>
                              <span className="font-semibold text-foreground group-hover:text-primary transition-colors whitespace-nowrap">
                                {lead.name}
                              </span>
                            </div>
                            {stale && (
                              <Badge
                                variant="outline"
                                className="mt-1.5 text-[10px] border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                              >
                                <Clock className="h-3 w-3 mr-1" /> 7d+ Inactive
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            {lead.contact_no ? (
                              <div className="flex items-center gap-1.5 whitespace-nowrap">
                                <Phone className="h-3 w-3 text-muted-foreground shrink-0" />
                                <span>{lead.contact_no}</span>
                              </div>
                            ) : lead.email ? (
                              <div className="flex items-center gap-1.5 truncate max-w-[190px]">
                                <Mail className="h-3 w-3 text-muted-foreground shrink-0" />
                                <span className="truncate">{lead.email}</span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <SalesStatusBadge status={lead.status} />
                              {lead.status === 'Won' && lead.converted_client_id && (
                                <Link
                                  href="/clients"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex"
                                >
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 font-mono"
                                  >
                                    {lead.converted_client_display
                                      ? `Client: ${lead.converted_client_display}`
                                      : 'View Client'}
                                  </Badge>
                                </Link>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            {lead.next_follow_up_date ? (
                              <span
                                className={
                                  overdue
                                    ? 'inline-flex items-center gap-1 text-red-600/85 dark:text-red-400/80 font-medium'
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
                          <TableCell className="text-xs font-medium tabular-nums">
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
                              onClick={(e) => {
                                e.stopPropagation()
                                setLeadToDelete(lead)
                              }}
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
                    <div
                      key={lead.id}
                      onClick={() => router.push(`/sales/${lead.id}`)}
                      className="p-4 space-y-2.5 cursor-pointer hover:bg-muted/30 transition-colors"
                    >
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
                            onClick={(e) => {
                              e.stopPropagation()
                              setLeadToDelete(lead)
                            }}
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
                            {lead.status === 'Won' && lead.converted_client_id && (
                              <Link href="/clients" className="inline-flex">
                                <Badge
                                  variant="outline"
                                  className="text-[10px] border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 font-mono"
                                >
                                  {lead.converted_client_display
                                    ? `Client: ${lead.converted_client_display}`
                                    : 'View Client'}
                                </Badge>
                              </Link>
                            )}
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
