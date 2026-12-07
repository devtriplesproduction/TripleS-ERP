'use client'

import { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import {
  AlertCircle,
  PauseCircle,
  Search,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  Receipt,
  CreditCard,
  DollarSign,
  ArrowRight,
  ShieldAlert,
  Calendar,
} from 'lucide-react'
import { ReceivableRecord, Invoice } from '@/types/accounting'
import { CreateReceivableModal } from './CreateReceivableModal'
import { ExtendReceivableModal } from './ExtendReceivableModal'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { PageHeader } from '@/components/PageHeader'
import { Pagination } from '@/components/ui/pagination'
import { AccountingNavTabs } from './AccountingNavTabs'
import {
  markReceivablePaidAction,
  toggleReceivableHoldAction,
  deleteReceivableAction,
} from '@/lib/actions/accounting'
import { formatCurrency, formatDateReadable, cn } from '@/lib/utils'
import { getTodayIST } from '@/lib/utils/date'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Dropdown } from '@/components/ui/Dropdown'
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
  initialInvoices?: Invoice[]
}

export function ReceivablesView({
  initialReceivables,
  initialInvoices = [],
}: ReceivablesViewProps) {
  const [receivables, setReceivables] = useState<ReceivableRecord[]>(initialReceivables)
  const [invoices, setInvoices] = useState<Invoice[]>(initialInvoices)
  const [viewMode, setViewMode] = useState<'INVOICES' | 'LEGACY'>('INVOICES')

  const [activeTab, setActiveTab] = useState<'Overdue' | 'On Hold' | 'All'>('Overdue')
  const [invoiceAgingFilter, setInvoiceAgingFilter] = useState<'ALL' | 'CURRENT' | '1-30' | '31-60' | '60+'>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [clientFilter, setClientFilter] = useState('ALL')
  const [projectFilter, setProjectFilter] = useState('ALL')

  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [selectedReceivableForExtend, setSelectedReceivableForExtend] = useState<ReceivableRecord | null>(null)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [itemToDelete, setItemToDelete] = useState<ReceivableRecord | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const todayStr = getTodayIST()
  const todayTime = new Date(todayStr).getTime()

  // Compute Aging Brackets for Invoices
  const invoiceAgingMetrics = useMemo(() => {
    let totalAR = 0
    let currentAR = 0
    let overdue1to30 = 0
    let overdue31to60 = 0
    let overdue60Plus = 0

    const unpaidInvoices = invoices.filter(
      (inv) => inv.amount_due > 0 && inv.status !== 'CANCELLED' && inv.status !== 'DRAFT'
    )

    for (const inv of unpaidInvoices) {
      const due = inv.amount_due
      totalAR += due
      const invDueDate = new Date(inv.due_date).getTime()
      const diffDays = Math.floor((todayTime - invDueDate) / (1000 * 60 * 60 * 24))

      if (diffDays <= 0) {
        currentAR += due
      } else if (diffDays <= 30) {
        overdue1to30 += due
      } else if (diffDays <= 60) {
        overdue31to60 += due
      } else {
        overdue60Plus += due
      }
    }

    return {
      totalAR,
      currentAR,
      overdue1to30,
      overdue31to60,
      overdue60Plus,
      unpaidCount: unpaidInvoices.length,
    }
  }, [invoices, todayTime])

  // Filtered Invoices
  const filteredInvoices = useMemo(() => {
    const unpaid = invoices.filter(
      (inv) => inv.amount_due > 0 && inv.status !== 'CANCELLED' && inv.status !== 'DRAFT'
    )

    return unpaid.filter((inv) => {
      const invDueDate = new Date(inv.due_date).getTime()
      const diffDays = Math.floor((todayTime - invDueDate) / (1000 * 60 * 60 * 24))

      if (invoiceAgingFilter === 'CURRENT' && diffDays > 0) return false
      if (invoiceAgingFilter === '1-30' && (diffDays <= 0 || diffDays > 30)) return false
      if (invoiceAgingFilter === '31-60' && (diffDays <= 30 || diffDays > 60)) return false
      if (invoiceAgingFilter === '60+' && diffDays <= 60) return false

      if (clientFilter !== 'ALL' && inv.client_name !== clientFilter) return false
      if (projectFilter !== 'ALL' && inv.project_name !== projectFilter) return false

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const matchClient = inv.client_name.toLowerCase().includes(q)
        const matchNumber = inv.invoice_number.toLowerCase().includes(q)
        const matchProject = (inv.project_name || '').toLowerCase().includes(q)
        return matchClient || matchNumber || matchProject
      }
      return true
    })
  }, [invoices, todayTime, invoiceAgingFilter, clientFilter, projectFilter, searchQuery])

  // Filtered Legacy Receivables
  const overdueCount = receivables.filter((r) => r.status === 'Overdue').length
  const onHoldCount = receivables.filter((r) => r.status === 'On Hold').length

  const filteredReceivables = receivables.filter((r) => {
    if (activeTab === 'Overdue' && r.status !== 'Overdue') return false
    if (activeTab === 'On Hold' && r.status !== 'On Hold') return false

    if (clientFilter !== 'ALL' && r.client_name !== clientFilter) return false
    if (projectFilter !== 'ALL' && r.project_plan !== projectFilter) return false

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      const matchClient = r.client_name.toLowerCase().includes(q)
      const matchPlan = r.project_plan.toLowerCase().includes(q)
      const matchAmount = r.amount.toString().includes(q)
      return matchClient || matchPlan || matchAmount
    }
    return true
  })

  // Dropdown options
  const clientOptions = useMemo(() => {
    const set = new Set<string>()
    if (viewMode === 'INVOICES') {
      invoices.forEach((i) => i.client_name && set.add(i.client_name))
    } else {
      receivables.forEach((r) => r.client_name && set.add(r.client_name))
    }
    return [
      { value: 'ALL', label: 'All Clients' },
      ...Array.from(set).map((c) => ({ value: c, label: c })),
    ]
  }, [viewMode, invoices, receivables])

  const projectOptions = useMemo(() => {
    const set = new Set<string>()
    if (viewMode === 'INVOICES') {
      invoices.forEach((i) => i.project_name && set.add(i.project_name))
    } else {
      receivables.forEach((r) => r.project_plan && set.add(r.project_plan))
    }
    return [
      { value: 'ALL', label: 'All Projects' },
      ...Array.from(set).map((p) => ({ value: p, label: p })),
    ]
  }, [viewMode, invoices, receivables])

  // Legacy actions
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

  return (
    <div className="space-y-6">
      {/* Navigation Tabs */}
      <AccountingNavTabs />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <Receipt className="w-6 h-6 text-emerald-500" />
            Accounts Receivable & Aging
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Track outstanding receivables and aging brackets
          </p>
        </div>

        {/* View Mode Switcher */}
        <div className="flex items-center gap-2 glass p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode('INVOICES')}
            className={cn(
              'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
              viewMode === 'INVOICES'
                ? 'glass-active'
                : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
            )}
          >
            Invoice Receivables ({invoiceAgingMetrics.unpaidCount})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('LEGACY')}
            className={cn(
              'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
              viewMode === 'LEGACY'
                ? 'glass-active'
                : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
            )}
          >
            Legacy Records ({receivables.length})
          </button>
        </div>
      </div>

      {/* Aging Metric Cards (For Invoice AR) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="glass-card rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Total Outstanding
          </div>
          <div className="mt-2 text-xl font-extrabold text-foreground">
            ₹{invoiceAgingMetrics.totalAR.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[10px] text-muted-foreground mt-1">Total pending AR</p>
        </div>

        <div className="glass-card rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Current (Not Due)
          </div>
          <div className="mt-2 text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
            ₹{invoiceAgingMetrics.currentAR.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[10px] text-muted-foreground mt-1">Within due date</p>
        </div>

        <div className="glass-card rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            1 - 30 Days Overdue
          </div>
          <div className="mt-2 text-xl font-extrabold text-amber-600 dark:text-amber-400">
            ₹{invoiceAgingMetrics.overdue1to30.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[10px] text-muted-foreground mt-1">Grace period</p>
        </div>

        <div className="glass-card rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400">
            31 - 60 Days Overdue
          </div>
          <div className="mt-2 text-xl font-extrabold text-orange-600 dark:text-orange-400">
            ₹{invoiceAgingMetrics.overdue31to60.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[10px] text-muted-foreground mt-1">Follow-up needed</p>
        </div>

        <div className="glass-card rounded-xl p-4 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            60+ Days Overdue
          </div>
          <div className="mt-2 text-xl font-extrabold text-rose-600 dark:text-rose-400">
            ₹{invoiceAgingMetrics.overdue60Plus.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[10px] text-muted-foreground mt-1">Escalation required</p>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        {viewMode === 'INVOICES' ? (
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 sm:pb-0">
            {[
              { key: 'ALL', label: 'All Unpaid' },
              { key: 'CURRENT', label: 'Current' },
              { key: '1-30', label: '1-30 Days' },
              { key: '31-60', label: '31-60 Days' },
              { key: '60+', label: '60+ Days' },
            ].map((f) => (
              <button
                key={f.key}
                onClick={() => setInvoiceAgingFilter(f.key as any)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer',
                  invoiceAgingFilter === f.key
                    ? 'glass-active'
                    : 'glass text-muted-foreground hover:text-foreground'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={activeTab === 'Overdue' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('Overdue')}
              className="rounded-md h-9 px-3.5 text-xs font-semibold"
            >
              <AlertCircle className="w-3.5 h-3.5 mr-1.5" />
              Overdue ({overdueCount})
            </Button>
            <Button
              type="button"
              variant={activeTab === 'On Hold' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('On Hold')}
              className="rounded-md h-9 px-3.5 text-xs font-semibold"
            >
              <PauseCircle className="w-3.5 h-3.5 mr-1.5" />
              On Hold ({onHoldCount})
            </Button>
            <Button
              type="button"
              variant={activeTab === 'All' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('All')}
              className="rounded-md h-9 px-3.5 text-xs font-semibold"
            >
              All ({receivables.length})
            </Button>
          </div>
        )}

        {/* Drilldown Dropdowns & Search */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          {clientOptions.length > 2 && (
            <Dropdown
              value={clientFilter}
              onChange={(val) => setClientFilter(val)}
              options={clientOptions}
              className="w-36 shrink-0"
              buttonClassName="h-9 text-xs rounded-md justify-between"
            />
          )}

          {projectOptions.length > 2 && (
            <Dropdown
              value={projectFilter}
              onChange={(val) => setProjectFilter(val)}
              options={projectOptions}
              className="w-36 shrink-0"
              buttonClassName="h-9 text-xs rounded-md justify-between"
            />
          )}

          <div className="relative w-full sm:w-60">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search receivables..."
              className="rounded-md h-9 text-xs pl-8 bg-background border-border dark:border-input dark:bg-input/30"
            />
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground pointer-events-none" />
          </div>
        </div>
      </div>

      {/* TABLE SECTION */}
      {viewMode === 'INVOICES' ? (
        /* Invoice-Driven AR Table */
        <Card className="border-border bg-card shadow-xs rounded-xl overflow-hidden">
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                  <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Invoice #
                  </TableHead>
                  <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Client / Project
                  </TableHead>
                  <TableHead className="py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Due Date
                  </TableHead>
                  <TableHead className="py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-center">
                    Aging Bracket
                  </TableHead>
                  <TableHead className="py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                    Invoice Total
                  </TableHead>
                  <TableHead className="py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                    Amount Due
                  </TableHead>
                  <TableHead className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInvoices.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                      <Receipt className="w-10 h-10 mx-auto opacity-30 mb-2" />
                      <p className="text-sm font-semibold">No unpaid invoices in this bracket</p>
                      <p className="text-xs mt-0.5">All customer billings are up to date.</p>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredInvoices.map((inv) => {
                    const invDueDate = new Date(inv.due_date).getTime()
                    const diffDays = Math.floor((todayTime - invDueDate) / (1000 * 60 * 60 * 24))

                    let agingBadge = (
                      <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30">
                        Current
                      </Badge>
                    )
                    if (diffDays > 60) {
                      agingBadge = (
                        <Badge variant="outline" className="bg-rose-500/10 text-rose-600 border-rose-500/30 font-bold">
                          {diffDays}d Overdue
                        </Badge>
                      )
                    } else if (diffDays > 30) {
                      agingBadge = (
                        <Badge variant="outline" className="bg-orange-500/10 text-orange-600 border-orange-500/30 font-semibold">
                          {diffDays}d Overdue
                        </Badge>
                      )
                    } else if (diffDays > 0) {
                      agingBadge = (
                        <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/30 font-semibold">
                          {diffDays}d Overdue
                        </Badge>
                      )
                    }

                    return (
                      <TableRow key={inv.id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-foreground">
                          {inv.invoice_number}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{inv.client_name}</div>
                          <div className="text-[11px] text-muted-foreground">{inv.project_name || 'Direct Billing'}</div>
                        </td>
                        <td className="py-3 px-3 text-muted-foreground text-xs">
                          {inv.due_date}
                        </td>
                        <td className="py-3 px-3 text-center">
                          {agingBadge}
                        </td>
                        <td className="py-3 px-3 text-right font-medium text-foreground">
                          ₹{inv.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-rose-600 dark:text-rose-400">
                          ₹{inv.amount_due.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Link href={`/accounting/invoices`}>
                            <Button size="sm" className="h-8 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5">
                              <CreditCard className="w-3.5 h-3.5" />
                              Record Payment
                            </Button>
                          </Link>
                        </td>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        /* Legacy Manual Receivables Table */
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
                      <p className="text-sm font-medium">No legacy receivable records found.</p>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredReceivables.map((item) => {
                    const isLoading = actionLoadingId === item.id
                    return (
                      <TableRow key={item.id} className="hover:bg-muted/20 transition-colors">
                        <TableCell className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground text-xs">{item.client_name}</span>
                            <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-600 border-amber-500/30">
                              Legacy Manual
                            </Badge>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">{item.project_plan}</div>
                        </TableCell>
                        <TableCell className="py-3 px-4 text-xs text-muted-foreground">
                          {formatDateReadable(item.expected_date)}
                        </TableCell>
                        <TableCell className="py-3 px-4 text-xs">
                          {item.status === 'Overdue' ? (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              {item.overdue_days} days
                            </span>
                          ) : (
                            <Badge variant="outline" className="text-amber-500 border-amber-500/30">
                              On Hold
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="py-3 px-4 font-bold text-foreground text-xs">
                          {formatCurrency(item.amount)}
                        </TableCell>
                        <TableCell className="py-3 px-4 text-right space-x-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleMarkReceived(item)}
                            disabled={isLoading}
                            className="h-8 px-2 text-xs text-emerald-600 hover:text-emerald-700"
                          >
                            Mark Paid
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleToggleHold(item)}
                            disabled={isLoading}
                            className="h-8 px-2 text-xs text-muted-foreground"
                          >
                            {item.status === 'On Hold' ? 'Resume' : 'Hold'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setItemToDelete(item)}
                            disabled={isLoading}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Add Legacy Modal */}
      <CreateReceivableModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSuccess={() => {
          setIsAddModalOpen(false)
        }}
      />

      {/* Delete Confirmation */}
      <ConfirmModal
        isOpen={!!itemToDelete}
        onClose={() => setItemToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete Legacy Receivable"
        description="Are you sure you want to delete this legacy receivable record?"
        confirmText="Delete"
        variant="destructive"
        isLoading={isDeleting}
      />
    </div>
  )
}
