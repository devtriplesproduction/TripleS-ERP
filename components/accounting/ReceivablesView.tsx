'use client'

import { useState, useMemo, useEffect } from 'react'
import {
  AlertCircle,
  PauseCircle,
  Search,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react'
import { ReceivableRecord } from '@/types/accounting'
import { AccountingNavTabs } from './AccountingNavTabs'
import { CreateReceivableModal } from './CreateReceivableModal'
import { ExtendReceivableModal } from './ExtendReceivableModal'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { PageHeader } from '@/components/PageHeader'
import { Pagination } from '@/components/ui/pagination'
import {
  markReceivablePaidAction,
  toggleReceivableHoldAction,
  deleteReceivableAction,
} from '@/lib/actions/accounting'
import { formatCurrency, formatDateReadable } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'

interface ReceivablesViewProps {
  initialReceivables: ReceivableRecord[]
}

export function ReceivablesView({ initialReceivables }: ReceivablesViewProps) {
  const [receivables, setReceivables] = useState<ReceivableRecord[]>(initialReceivables)
  const [activeTab, setActiveTab] = useState<'Overdue' | 'On Hold' | 'All'>('Overdue')
  const [searchQuery, setSearchQuery] = useState('')
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [selectedReceivableForExtend, setSelectedReceivableForExtend] = useState<ReceivableRecord | null>(null)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [itemToDelete, setItemToDelete] = useState<ReceivableRecord | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Counts
  const overdueCount = receivables.filter((r) => r.status === 'Overdue').length
  const onHoldCount = receivables.filter((r) => r.status === 'On Hold').length

  // Filtered list
  const filteredReceivables = receivables.filter((r) => {
    if (activeTab === 'Overdue' && r.status !== 'Overdue') return false
    if (activeTab === 'On Hold' && r.status !== 'On Hold') return false

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      const matchClient = r.client_name.toLowerCase().includes(q)
      const matchPlan = r.project_plan.toLowerCase().includes(q)
      const matchAmount = r.amount.toString().includes(q)
      return matchClient || matchPlan || matchAmount
    }
    return true
  })

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 10
  const totalPages = Math.max(1, Math.ceil(filteredReceivables.length / pageSize))

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1)
    }
  }, [totalPages, currentPage])

  const paginatedReceivables = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredReceivables.slice(start, start + pageSize)
  }, [filteredReceivables, currentPage, pageSize])

  // Actions
  const handleMarkReceived = async (item: ReceivableRecord) => {
    setActionLoadingId(item.id)
    try {
      const res = await markReceivablePaidAction(item.id)
      if (res.success) {
        toast.success(`Marked ${formatCurrency(item.amount)} as received from ${item.client_name}`)
        setReceivables((prev) =>
          prev.map((r) => (r.id === item.id ? { ...r, status: 'Received' } : r))
        )
      } else {
        toast.error(res.error || 'Failed to mark as received')
      }
    } catch {
      toast.error('An unexpected error occurred')
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleToggleHold = async (item: ReceivableRecord) => {
    setActionLoadingId(item.id)
    try {
      const res = await toggleReceivableHoldAction(item.id)
      if (res.success && res.data) {
        const nextStatus = res.data.status
        toast.success(
          nextStatus === 'On Hold'
            ? `Paused collection for ${item.client_name}`
            : `Resumed collection for ${item.client_name}`
        )
        setReceivables((prev) =>
          prev.map((r) => (r.id === item.id ? { ...r, status: nextStatus } : r))
        )
      } else {
        toast.error(res.error || 'Failed to toggle status')
      }
    } catch {
      toast.error('An unexpected error occurred')
    } finally {
      setActionLoadingId(null)
    }
  }

  const confirmDelete = async () => {
    if (!itemToDelete) return
    setIsDeleting(true)
    try {
      const res = await deleteReceivableAction(itemToDelete.id)
      if (res.success) {
        toast.success('Receivable deleted')
        setReceivables((prev) => prev.filter((r) => r.id !== itemToDelete.id))
        setItemToDelete(null)
      } else {
        toast.error(res.error || 'Failed to delete receivable')
      }
    } catch {
      toast.error('An unexpected error occurred')
    } finally {
      setIsDeleting(false)
    }
  }

  const refreshData = async () => {
    const { getReceivables } = await import('@/lib/actions/accounting')
    const res = await getReceivables()
    if (res.success && res.data) {
      setReceivables(res.data)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Receivables"
        subtitle="Manage overdue payments and paused collections."
        icon={AlertCircle}
        actions={
          <Button
            onClick={() => setIsAddModalOpen(true)}
            className="rounded-md h-9 px-4 text-xs font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Add Receivable
          </Button>
        }
      />

      <AccountingNavTabs />

      {/* Tabs and Search Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Status Filter Tabs (Square buttons) */}
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={activeTab === 'Overdue' ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setActiveTab('Overdue')
              setCurrentPage(1)
            }}
            className="rounded-md h-9 px-3.5 text-xs font-semibold"
          >
            <AlertCircle className="w-3.5 h-3.5 mr-1.5" />
            Overdue ({overdueCount})
          </Button>

          <Button
            type="button"
            variant={activeTab === 'On Hold' ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setActiveTab('On Hold')
              setCurrentPage(1)
            }}
            className="rounded-md h-9 px-3.5 text-xs font-semibold"
          >
            <PauseCircle className="w-3.5 h-3.5 mr-1.5" />
            On Hold ({onHoldCount})
          </Button>

          <Button
            type="button"
            variant={activeTab === 'All' ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setActiveTab('All')
              setCurrentPage(1)
            }}
            className="rounded-md h-9 px-3.5 text-xs font-semibold"
          >
            All ({receivables.length})
          </Button>
        </div>

        {/* Search Bar */}
        <div className="relative w-full sm:w-72">
          <Input
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setCurrentPage(1)
            }}
            placeholder="Search receivables..."
            className="rounded-md h-9 text-xs pl-8 bg-background border-border dark:border-input dark:bg-input/30"
          />
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground pointer-events-none" />
        </div>
      </div>

      {/* Receivables Table Card */}
      <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Client / Project
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-40">
                  Expected Date
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-36">
                  Overdue By
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-36">
                  Amount
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-36 text-right">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredReceivables.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                    <p className="text-sm font-medium">No receivable records found.</p>
                  </TableCell>
                </TableRow>
              ) : (
                paginatedReceivables.map((item) => {
                  const isLoading = actionLoadingId === item.id
                  return (
                    <TableRow
                      key={item.id}
                      className="hover:bg-muted/40 transition-colors group"
                    >
                      {/* CLIENT / PROJECT */}
                      <TableCell className="py-3 px-4">
                        <div className="font-semibold text-foreground text-sm truncate">
                          {item.client_name}
                        </div>
                        <div className="text-xs text-muted-foreground font-normal truncate mt-0.5">
                          {item.project_plan}
                        </div>
                      </TableCell>

                      {/* EXPECTED DATE */}
                      <TableCell className="py-3 px-4 text-muted-foreground text-xs whitespace-nowrap w-40">
                        {formatDateReadable(item.expected_date)}
                      </TableCell>

                      {/* OVERDUE BY */}
                      <TableCell className="py-3 px-4 whitespace-nowrap w-36">
                        {item.status === 'Overdue' ? (
                          <Badge
                            variant="destructive"
                            className="bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30 text-xs font-medium px-2.5 py-0.5 rounded-md"
                          >
                            {item.overdue_days} Days
                          </Badge>
                        ) : item.status === 'On Hold' ? (
                          <Badge
                            variant="outline"
                            className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-xs font-medium px-2.5 py-0.5 rounded-md"
                          >
                            Paused
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-medium px-2.5 py-0.5 rounded-md"
                          >
                            Collected
                          </Badge>
                        )}
                      </TableCell>

                      {/* AMOUNT */}
                      <TableCell className="py-3 px-4 font-mono font-bold text-foreground text-sm whitespace-nowrap w-36">
                        {formatCurrency(item.amount)}
                      </TableCell>

                      {/* ACTIONS */}
                      <TableCell className="py-3 px-4 text-right whitespace-nowrap w-36">
                        <div className="inline-flex items-center gap-1">
                          {/* Mark Paid (Green Checkmark Button) */}
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            disabled={isLoading || item.status === 'Received'}
                            onClick={() => handleMarkReceived(item)}
                            title="Mark Received"
                            className="rounded-md h-8 w-8 border-border text-emerald-500 hover:text-emerald-600 hover:bg-emerald-500/10"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </Button>

                          {/* Reschedule Date (Clock Button) */}
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            disabled={isLoading}
                            onClick={() => setSelectedReceivableForExtend(item)}
                            title="Extend / Reschedule Date"
                            className="rounded-md h-8 w-8 border-border text-sky-400 hover:text-sky-500 hover:bg-sky-500/10"
                          >
                            <Clock className="w-4 h-4" />
                          </Button>

                          {/* Pause / Hold Button */}
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            disabled={isLoading}
                            onClick={() => handleToggleHold(item)}
                            title={item.status === 'On Hold' ? 'Resume Collection' : 'Put on Hold'}
                            className="rounded-md h-8 w-8 border-border text-amber-400 hover:text-amber-500 hover:bg-amber-500/10"
                          >
                            {item.status === 'On Hold' ? (
                              <Play className="w-4 h-4" />
                            ) : (
                              <Pause className="w-4 h-4" />
                            )}
                          </Button>

                          {/* Delete Button */}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            disabled={isLoading}
                            onClick={() => setItemToDelete(item)}
                            title="Delete Record"
                            className="rounded-md h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>

        {/* Reusable common Pagination component */}
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredReceivables.length}
          itemsPerPage={pageSize}
          onPageChange={setCurrentPage}
          itemLabel="receivables"
        />
      </Card>

      {/* Add Receivable Modal */}
      <CreateReceivableModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSuccess={refreshData}
      />

      {/* Extend Date Modal */}
      <ExtendReceivableModal
        isOpen={!!selectedReceivableForExtend}
        receivable={selectedReceivableForExtend}
        onClose={() => setSelectedReceivableForExtend(null)}
        onSuccess={refreshData}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!itemToDelete}
        onCancel={() => setItemToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete Receivable"
        description={`Are you sure you want to remove the receivable for ${itemToDelete?.client_name}? This action cannot be undone.`}
        confirmText={isDeleting ? 'Deleting...' : 'Delete'}
        variant="destructive"
      />
    </div>
  )
}

