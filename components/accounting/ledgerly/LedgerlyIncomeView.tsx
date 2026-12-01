'use client'

import { useState, useEffect, Fragment as Blank, Suspense, useCallback } from 'react'
import { startOfMonth, endOfMonth, format } from 'date-fns'
import { Plus, Search, Pencil, Trash2, IndianRupee, BarChart3 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { CONTENT_SERVICES } from '@/lib/constants/project-services'
import { ServiceCategorySelector } from './ServiceCategorySelector'
import { DatePicker } from '@/components/ui/date-picker'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Pagination } from '@/components/ui/pagination'
import { MonthFilter } from './MonthFilter'
import { RevenueTrendsDialog } from './RevenueTrendsDialog'
import {
  getIncomeRecords,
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
        className="w-auto max-w-[300px] p-2 text-xs bg-popover border-border text-popover-foreground pointer-events-none shadow-xl z-50"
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
      const res = await getIncomeRecords({ startDate: fromStr, endDate: toStr })
      if (res.success && res.data) {
        setIncomeData(res.data.map(mapIncomeRecord))
      }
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
      status: item.status,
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
      if (isEditing && currentId) {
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
  const paginatedIncome = filteredIncome.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE)

  return (
    <div className="space-y-6">
      <div className="min-h-screen bg-transparent text-foreground font-sans">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Income</h1>
            <p className="text-muted-foreground mt-1">Manage revenue streams and invoices.</p>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsTrendsOpen(true)}
              className="rounded-lg border-border hover:bg-muted text-muted-foreground hover:text-foreground px-5 font-medium flex items-center gap-2"
            >
              <BarChart3 size={16} />
              View Revenue Trends
            </Button>
            <Button
              type="button"
              onClick={openAddModal}
              className="rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm px-5 font-semibold"
            >
              <Plus size={18} className="mr-2" /> Add Income
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 mb-6 bg-card p-3 rounded-2xl border border-border w-full shadow-sm dark:shadow-lg">
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search income..."
                className="pl-9 bg-muted/40 border-border w-64 focus-visible:ring-1 focus-visible:ring-ring/30 h-10 rounded-xl"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value)
                  setPage(1)
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="h-4 w-px bg-border hidden md:block" />
            <Suspense fallback={<div className="h-10 w-64 bg-muted rounded-xl animate-pulse" />}>
              <MonthFilter />
            </Suspense>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm dark:shadow-2xl">
          <Table>
            <TableHeader>
              <TableRow className="border-border">
                <TableHead className="w-[120px] text-xs font-bold uppercase tracking-wider text-muted-foreground whitespace-nowrap pl-4">
                  Date
                </TableHead>
                <TableHead className="w-[20%] text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Client
                </TableHead>
                <TableHead className="w-[25%] text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Project Details
                </TableHead>
                <TableHead className="w-[15%] text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Category
                </TableHead>
                <TableHead className="text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Amount
                </TableHead>
                <TableHead className="text-right text-xs font-bold uppercase tracking-wider text-muted-foreground w-[120px]">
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
                    <TableRow className="bg-muted/30 border-border pointer-events-none">
                      <TableCell colSpan={7} className="py-3 pl-4">
                        <div className="flex items-center gap-3">
                          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-foreground bg-muted px-2 py-0.5 rounded-md border border-border">
                            {month}
                          </span>
                          <div className="h-px flex-1 bg-gradient-to-r from-border to-transparent" />
                        </div>
                      </TableCell>
                    </TableRow>
                    {items.map((item) => (
                      <TableRow key={item.id} className="border-border hover:bg-muted/40 group transition-colors">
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
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-[10px] font-bold bg-muted text-muted-foreground border border-border uppercase">
                            {item.category}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-bold text-foreground">
                          ₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell className="text-right">
                          <span
                            className={`text-[10px] font-bold ${
                              item.status === 'RECEIVED' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {item.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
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
          page={page}
          pageSize={ITEMS_PER_PAGE}
          onPageChange={setPage}
          itemLabel="income records"
          className="mt-4"
        />

        {/* Add / Edit Income Modal */}
        <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
          <DialogContent className="bg-card border-border text-foreground sm:max-w-[460px] p-0 sm:p-0 gap-0 outline-none">
            <DialogHeader className="p-6 pb-2 sm:pb-2 space-y-1 bg-transparent">
              <DialogTitle>{isEditing ? 'Edit Income' : 'Record Income'}</DialogTitle>
            </DialogHeader>

            <div className="grid gap-4 px-6 py-3">
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">Client</Label>
                <Select
                  value={formData.client_id || ''}
                  onValueChange={(val) => {
                    if (!val) return
                    const found = clients.find((c) => c.id === val)
                    setFormData({
                      ...formData,
                      client_id: val,
                      client_name: found?.name || '',
                    })
                  }}
                >
                  <SelectTrigger className="bg-muted/40 border-border h-11 text-foreground w-full">
                    <SelectValue placeholder="Select client">
                      {clients.find((c) => c.id === formData.client_id)?.name || 'Select client'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-popover border-border text-popover-foreground z-[200]">
                    {clients.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-muted-foreground">No clients found</div>
                    ) : (
                      clients.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              <ServiceCategorySelector
                value={formData.category}
                onChange={(val) => setFormData({ ...formData, category: val })}
                showLabels
                className="gap-4"
              />

              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <Label className="text-xs text-muted-foreground">Amount</Label>
                  <div className="relative">
                    <IndianRupee size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type="number"
                      className="bg-muted/40 border-border pl-9 h-11 text-foreground"
                      value={formData.amount}
                      onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                      placeholder="0.00"
                    />
                  </div>
                </div>
                <div className="grid gap-2">
                  <Label className="text-xs text-muted-foreground">Date</Label>
                  <DatePicker
                    value={formData.date}
                    onChange={(d) => d && setFormData({ ...formData, date: d })}
                    className="bg-muted/40 border-border h-11 text-foreground"
                    contentClassName="z-[220]"
                  />
                </div>
              </div>

              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">Project Details / Description</Label>
                <Input
                  className="bg-muted/40 border-border h-11 text-foreground"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="e.g. Website Redesign Milestone 1"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <Label className="text-xs text-muted-foreground">Payment Via</Label>
                  <Select
                    value={formData.payment_method}
                    onValueChange={(val) =>
                      val && setFormData({ ...formData, payment_method: val as PaymentMethod })
                    }
                  >
                    <SelectTrigger className="bg-muted/40 border-border h-11 text-foreground w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border text-popover-foreground z-[200]">
                      <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                      <SelectItem value="UPI">UPI</SelectItem>
                      <SelectItem value="Credit Card">Credit Card</SelectItem>
                      <SelectItem value="Cash">Cash</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label className="text-xs text-muted-foreground">Status</Label>
                  <Select
                    value={formData.status}
                    onValueChange={(val) => val && setFormData({ ...formData, status: val })}
                  >
                    <SelectTrigger className="bg-muted/40 border-border h-11 text-foreground w-full">
                      <SelectValue>
                        {formData.status === 'RECEIVED' ? 'Received' : 'Pending'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border text-popover-foreground z-[200]">
                      <SelectItem value="RECEIVED">Received</SelectItem>
                      <SelectItem value="PENDING">Pending</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 px-6 py-5 border-t border-border mt-2">
              {isEditing && currentId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="h-10 px-5 rounded-lg border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 font-medium"
                >
                  <Trash2 size={15} className="mr-1.5" /> Delete
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
                className="h-10 px-6 rounded-lg border-border bg-muted/40 text-foreground hover:bg-muted font-medium"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleSave}
                disabled={isSubmitting}
                className="h-10 px-7 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-sm"
              >
                {isSubmitting ? 'Saving...' : 'Save'}
              </Button>
            </div>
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
    </div>
  )
}
