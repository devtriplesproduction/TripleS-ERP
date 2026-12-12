'use client'

import { useState, useEffect, Fragment as Blank, Suspense, useCallback } from 'react'
import { startOfMonth, endOfMonth, format } from 'date-fns'
import { Plus, Search, Pencil, Trash2, IndianRupee, BarChart3, ArrowDownLeft } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { DatePicker } from '@/components/ui/date-picker'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Pagination } from '@/components/ui/pagination'
import { CONTENT_SERVICES } from '@/lib/constants/project-services'
import { ServiceCategorySelector } from './ServiceCategorySelector'
import { ClientDropdownSelector } from './ClientDropdownSelector'
import { MonthFilter } from './MonthFilter'
import { RevenueTrendsDialog } from './RevenueTrendsDialog'
import {
  getIncomeRecords,
  getRetainerContracts,
  createIncomeAction,
  updateIncomeAction,
  deleteIncomeAction,
} from '@/lib/actions/accounting'
import type { IncomeRecord, PaymentMethod } from '@/types/accounting'

interface IncomeItem {
  id: string
  date: string
  client: string
  client_id: string | null
  category: string
  amount: number
  description: string
  status: string
  payment_method: PaymentMethod
  isScheduled?: boolean
  contractId?: string
}

interface LedgerlyIncomeViewProps {
  initialIncome: IncomeRecord[]
  clients: Array<{ id: string; name: string }>
}

const DEFAULT_SERVICE = CONTENT_SERVICES[0] as string

function ProjectDetailPopover({ description }: { description: string }) {
  const [open, setOpen] = useState(false)

  if (!description) return <span className="text-muted-foreground">-</span>

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        nativeButton={false}
        render={
          <div
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => setOpen(false)}
            className="cursor-help w-full"
          >
            <span className="text-xs text-muted-foreground truncate max-w-[200px] block">
              {description}
            </span>
          </div>
        }
      />
      <PopoverContent
        className="w-auto max-w-[300px] p-2 text-xs pointer-events-none shadow-lg z-50"
        side="top"
        align="start"
      >
        {description}
      </PopoverContent>
    </Popover>
  )
}

function mapIncomeRecord(item: IncomeRecord): IncomeItem {
  let clientName = item.customer_name || 'General Client'
  if (!item.customer_name && item.description && item.description.includes(':')) {
    clientName = item.description.split(':')[0].trim()
  }
  return {
    id: item.id,
    date: item.income_date,
    client: clientName,
    client_id: item.client_id || null,
    category: item.category || 'General',
    amount: Number(item.total_amount ?? item.amount ?? 0),
    description: item.description || '',
    status: item.cheque_status === 'Pending' ? 'PENDING' : 'RECEIVED',
    payment_method: item.payment_method || 'Bank Transfer',
  }
}

export function LedgerlyIncomeView({ initialIncome, clients }: LedgerlyIncomeViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isTrendsOpen, setIsTrendsOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const [formData, setFormData] = useState({
    client_id: '',
    client_name: '',
    category: DEFAULT_SERVICE,
    amount: '',
    description: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    status: 'RECEIVED',
    payment_method: 'Bank Transfer' as PaymentMethod,
  })

  const [incomeData, setIncomeData] = useState<IncomeItem[]>(() => initialIncome.map(mapIncomeRecord))
  const [isLoading, setIsLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [page, setPage] = useState(1)
  const ITEMS_PER_PAGE = 15

  const [dateRange, setDateRange] = useState<{ from: Date; to: Date }>(() => {
    const now = new Date()
    return { from: startOfMonth(now), to: endOfMonth(now) }
  })

  useEffect(() => {
    const updateDateRangeFromURL = () => {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search)
        const fromParam = params.get('from')
        const toParam = params.get('to')
        if (fromParam && toParam) {
          const newFrom = new Date(fromParam)
          const newTo = new Date(toParam)
          if (!isNaN(newFrom.getTime()) && !isNaN(newTo.getTime())) {
            if (
              newFrom.getTime() !== dateRange.from.getTime() ||
              newTo.getTime() !== dateRange.to.getTime()
            ) {
              setDateRange({ from: newFrom, to: newTo })
              setPage(1)
            }
          }
        }
      }
    }
    const interval = setInterval(updateDateRangeFromURL, 300)
    return () => clearInterval(interval)
  }, [dateRange])

  const fetchIncome = useCallback(async () => {
    setIsLoading(true)
    try {
      const fromStr = format(dateRange.from, 'yyyy-MM-dd')
      const toStr = format(dateRange.to, 'yyyy-MM-dd')
      const [res, retainersRes] = await Promise.all([
        getIncomeRecords({ startDate: fromStr, endDate: toStr }),
        getRetainerContracts().catch(() => ({ success: false, data: [] })),
      ])

      const recorded: IncomeItem[] = res.success && res.data ? res.data.map(mapIncomeRecord) : []

      // Append recurring income entries (both paid and upcoming/scheduled) within the selected date range
      const scheduled: IncomeItem[] = []
      const contracts = retainersRes.success && retainersRes.data ? retainersRes.data : []
      const recordedDescSet = new Set(
        recorded.map((r) => `${(r.client || '').toLowerCase()}|${(r.description || '').toLowerCase()}|${r.date}`)
      )

      for (const contract of contracts) {
        if (contract.status !== 'Active') continue
        for (const bill of contract.billing_history || []) {
          if (bill.status === 'Paid') {
            const billDate = bill.period_start || bill.paid_date || bill.period_end
            if (!billDate || billDate < fromStr || billDate > toStr) continue
            const desc = `${contract.contract_name} — ${bill.month_label}${bill.notes ? ` (${bill.notes})` : ''}`
            const dedupeKey = `${(contract.client_name || '').toLowerCase()}|${desc.toLowerCase()}|${billDate}`
            // Avoid duplicating if an exact individual record for this same month date already exists
            if (recordedDescSet.has(dedupeKey)) continue
            const hasExactBillRecord = recorded.some(
              (r) =>
                r.id === `inc-ret-bill-${bill.id}` ||
                (r.description || '').includes(`${contract.contract_name} — ${bill.month_label}`)
            )
            if (hasExactBillRecord) continue
            scheduled.push({
              id: `ret-paid-${contract.id}-${bill.id}`,
              date: billDate,
              client: contract.client_name || 'Client',
              client_id: contract.client_id || null,
              category: contract.service || 'Retainer',
              amount: Number(bill.amount || contract.monthly_price || 0),
              description: desc,
              status: 'RECEIVED',
              payment_method: 'Bank Transfer',
              isScheduled: true,
              contractId: contract.id,
            })
            continue
          }
          const unpaidMilestones = (bill.milestones || []).filter((ms) => ms.status !== 'PAID')
          if (unpaidMilestones.length > 0) {
            for (const ms of unpaidMilestones) {
              const msDate = ms.expected_date || ms.date || bill.period_start
              if (!msDate || msDate < fromStr || msDate > toStr) continue
              scheduled.push({
                id: `sched-${contract.id}-${ms.id}`,
                date: msDate,
                client: contract.client_name || 'Client',
                client_id: contract.client_id || null,
                category: contract.service || 'Retainer',
                amount: Number(ms.amount || 0),
                description: `${contract.contract_name} - ${ms.milestone_label}`,
                status: 'UPCOMING / SCHEDULED',
                payment_method: 'Bank Transfer',
                isScheduled: true,
                contractId: contract.id,
              })
            }
          } else {
            const billDate = bill.period_start || bill.period_end
            if (!billDate || billDate < fromStr || billDate > toStr) continue
            scheduled.push({
              id: `sched-${contract.id}-${bill.id}`,
              date: billDate,
              client: contract.client_name || 'Client',
              client_id: contract.client_id || null,
              category: contract.service || 'Retainer',
              amount: Number(bill.amount || contract.monthly_price || 0),
              description: `${contract.contract_name} - ${bill.month_label}`,
              status: 'UPCOMING / SCHEDULED',
              payment_method: 'Bank Transfer',
              isScheduled: true,
              contractId: contract.id,
            })
          }
        }
      }

      const merged = [...recorded, ...scheduled].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      )
      setIncomeData(merged)
    } finally {
      setIsLoading(false)
    }
  }, [dateRange])

  useEffect(() => {
    fetchIncome()
  }, [fetchIncome])

  const openAddModal = () => {
    setIsEditing(false)
    setCurrentId(null)
    setFormData({
      client_id: '',
      client_name: '',
      category: DEFAULT_SERVICE,
      amount: '',
      description: '',
      date: format(new Date(), 'yyyy-MM-dd'),
      status: 'RECEIVED',
      payment_method: 'Bank Transfer',
    })
    setIsModalOpen(true)
  }

  const openEditModal = (item: IncomeItem) => {
    setIsEditing(true)
    setCurrentId(item.id)
    setFormData({
      client_id: item.client_id || '',
      client_name: item.client,
      category: item.category,
      amount: item.amount.toString(),
      description: item.description || '',
      date: item.date.slice(0, 10),
      status: item.status === 'RECEIVED' ? 'RECEIVED' : 'PENDING',
      payment_method: item.payment_method || 'Bank Transfer',
    })
    setIsModalOpen(true)
  }

  const handleDelete = async (id: string) => {
    setIsSubmitting(true)
    try {
      const res = await deleteIncomeAction(id)
      if (!res.success) {
        toast.error(res.error || 'Error deleting income')
      } else {
        toast.success('Income record deleted')
        setConfirmDeleteOpen(false)
        setIsModalOpen(false)
        fetchIncome()
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSave = async () => {
    const cleanAmount = formData.amount.replace(/[^0-9.]/g, '')
    const amountVal = parseFloat(cleanAmount)

    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error('Please enter a valid amount')
      return
    }

    setIsSubmitting(true)
    try {
      const isSyntheticRecurring =
        Boolean(currentId && (currentId.startsWith('sched-') || currentId.startsWith('ret-paid-')))
      if (isEditing && currentId && !isSyntheticRecurring) {
        const res = await updateIncomeAction({
          id: currentId,
          income_date: formData.date,
          customer_name: formData.client_name.trim() || undefined,
          client_id: formData.client_id || null,
          description: formData.description.trim() || undefined,
          category: formData.category || 'General',
          amount: amountVal,
          payment_method: formData.payment_method,
          cheque_status: formData.status === 'RECEIVED' ? 'Cleared' : 'Pending',
        })
        if (!res.success) {
          toast.error(res.error || 'Failed to update income')
          return
        }
        toast.success('Income updated')
      } else {
        const res = await createIncomeAction({
          income_date: formData.date,
          customer_name: formData.client_name.trim() || undefined,
          client_id: formData.client_id || null,
          description: formData.description.trim() || undefined,
          category: formData.category || 'General',
          amount: amountVal,
          payment_method: formData.payment_method,
          cheque_status: formData.status === 'RECEIVED' ? 'Cleared' : 'Pending',
          income_scope: formData.category === 'Retainer Services' ? 'RETAINER' : 'IN_HOUSE_OTHER',
        })
        if (!res.success) {
          toast.error(res.error || 'Failed to create income')
          return
        }
        toast.success('Income recorded')
      }
      setIsModalOpen(false)
      fetchIncome()
    } finally {
      setIsSubmitting(false)
    }
  }

  const filteredIncome = incomeData.filter(
    (item) =>
      item.client.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.description.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const totalPages = Math.max(1, Math.ceil(filteredIncome.length / ITEMS_PER_PAGE))
  const safePage = Math.min(page, totalPages)
  const paginatedIncome = filteredIncome.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Income"
        subtitle="Manage revenue streams and income entries."
        icon={ArrowDownLeft}
        actions={
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={() => setIsTrendsOpen(true)}>
              <BarChart3 className="h-4 w-4" />
              View Revenue Trends
            </Button>
            <Button type="button" onClick={openAddModal}>
              <Plus className="h-4 w-4" />
              Add Income
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-4 bg-card p-3 rounded-xl border border-border shadow-xs">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search income..."
            className="pl-9 w-64 h-9"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setPage(1)
            }}
          />
        </div>

        <Suspense fallback={<div className="h-9 w-64 bg-muted rounded-lg animate-pulse" />}>
          <MonthFilter />
        </Suspense>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <Table>
          <TableHeader>
            <TableRow className="border-border">
              <TableHead className="w-[120px] text-xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap pl-4">
                Date
              </TableHead>
              <TableHead className="w-[20%] text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Client
              </TableHead>
              <TableHead className="w-[25%] text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Project Details
              </TableHead>
              <TableHead className="w-[15%] text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Category
              </TableHead>
              <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Amount
              </TableHead>
              <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground w-[120px]">
                Status
              </TableHead>
              <TableHead className="w-[50px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  Loading...
                </TableCell>
              </TableRow>
            ) : paginatedIncome.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  No records found.
                </TableCell>
              </TableRow>
            ) : (
              Object.entries(
                paginatedIncome.reduce((acc: Record<string, IncomeItem[]>, item) => {
                  const d = new Date(item.date)
                  const monthKey = isNaN(d.getTime()) ? 'Other' : format(d, 'MMMM')
                  if (!acc[monthKey]) acc[monthKey] = []
                  acc[monthKey].push(item)
                  return acc
                }, {})
              ).map(([month, items]) => (
                <Blank key={month}>
                  <TableRow className="border-border pointer-events-none">
                    <TableCell colSpan={7} className="py-2.5 pl-4">
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-2 py-0.5 rounded-md border border-primary/20">
                          {month}
                        </span>
                        <div className="h-px flex-1 bg-border" />
                      </div>
                    </TableCell>
                  </TableRow>
                  {items.map((item) => (
                    <TableRow key={item.id} className="border-border hover:bg-muted/30 transition-colors">
                      <TableCell className="font-medium text-muted-foreground pl-4">
                        {isNaN(new Date(item.date).getTime())
                          ? item.date
                          : format(new Date(item.date), 'MMM dd')}
                      </TableCell>
                      <TableCell className="font-semibold text-foreground">{item.client}</TableCell>
                      <TableCell>
                        <ProjectDetailPopover description={item.description} />
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-muted text-muted-foreground border border-border uppercase">
                          {item.category}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-bold text-foreground font-mono">
                        ₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell className="text-right">
                        <span
                          className={
                            item.status === 'RECEIVED'
                              ? 'text-[10px] font-bold text-emerald-600 dark:text-emerald-400'
                              : item.isScheduled
                                ? 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 whitespace-nowrap'
                                : 'text-[10px] font-bold text-amber-600 dark:text-amber-400'
                          }
                        >
                          {item.status}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          title="Edit income"
                          onClick={() => openEditModal(item)}
                        >
                          <Pencil size={14} />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </Blank>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Pagination
        total={filteredIncome.length}
        page={safePage}
        pageSize={ITEMS_PER_PAGE}
        onPageChange={setPage}
        itemLabel="income records"
      />

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-[460px] gap-2.5">
          <DialogHeader>
            <DialogTitle>{isEditing ? 'Edit Income' : 'Record Income'}</DialogTitle>
          </DialogHeader>

          <div className="grid gap-3.5 py-0">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Client</Label>
              <ClientDropdownSelector
                clients={clients}
                value={formData.client_id}
                onChange={(id, name) =>
                  setFormData({ ...formData, client_id: id, client_name: name })
                }
              />
            </div>

            <ServiceCategorySelector
              value={formData.category}
              onChange={(val) => setFormData({ ...formData, category: val })}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Amount</Label>
                <div className="relative">
                  <IndianRupee size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="number"
                    className="pl-9"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Date</Label>
                <DatePicker
                  value={formData.date}
                  onChange={(d) => d && setFormData({ ...formData, date: d })}
                  className="h-10"
                  contentClassName="z-[220]"
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Project Details / Description</Label>
              <Input
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="e.g. Website Redesign Milestone 1"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Payment Via</Label>
                <Select
                  value={formData.payment_method}
                  onValueChange={(val) =>
                    val && setFormData({ ...formData, payment_method: val as PaymentMethod })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Credit Card">Credit Card</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Status</Label>
                <Select
                  value={formData.status}
                  onValueChange={(val) => val && setFormData({ ...formData, status: val })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{formData.status === 'RECEIVED' ? 'Received' : 'Pending'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="RECEIVED">Received</SelectItem>
                    <SelectItem value="PENDING">Pending</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
            {isEditing && currentId && (
              <Button
                type="button"
                variant="destructive"
                onClick={() => setConfirmDeleteOpen(true)}
              >
                <Trash2 size={15} /> Delete
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleSave} disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmModal
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete Income Record"
        description="Are you sure you want to delete this income record? This action cannot be undone."
        confirmText="Delete"
        onConfirm={() => {
          if (currentId) return handleDelete(currentId)
        }}
        isLoading={isSubmitting}
      />

      <RevenueTrendsDialog
        open={isTrendsOpen}
        onOpenChange={setIsTrendsOpen}
        dateRange={dateRange}
      />
    </div>
  )
}
