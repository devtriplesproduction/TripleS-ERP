'use client'

import { useState, useMemo } from 'react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import {
  Building2,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  IndianRupee,
  Pencil,
  ArrowUpRight,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown } from '@/components/ui/Dropdown'
import { Pagination } from '@/components/ui/pagination'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { ExpenseCategorySelect } from './ExpenseCategorySelect'
import { EditExpenseDialog, type LedgerlyExpenseRow } from './EditExpenseDialog'
import {
  getVendors,
  createVendorAction,
  getExpenseRecords,
  createExpenseAction,
  updateExpenseAction,
} from '@/lib/actions/accounting'
import {
  validateClientPhoneNumber,
  sanitizePhoneInput,
  getPhoneDigitBadge,
} from '@/lib/validations/client'
import type { BankAccount, ExpenseRecord, PaymentMethod, Vendor } from '@/types/accounting'

interface LedgerlyVendorPaymentsViewProps {
  initialVendors: Vendor[]
  initialExpenses: ExpenseRecord[]
  bankAccounts?: BankAccount[]
}

const ITEMS_PER_PAGE = 10

export function LedgerlyVendorPaymentsView({
  initialVendors,
  initialExpenses,
  bankAccounts = [],
}: LedgerlyVendorPaymentsViewProps) {
  const [activeTab, setActiveTab] = useState<'payments' | 'vendors'>('payments')
  const [vendors, setVendors] = useState<Vendor[]>(initialVendors)
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(initialExpenses)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'PAID' | 'PENDING'>('all')
  const [vendorFilter, setVendorFilter] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [markingPaidId, setMarkingPaidId] = useState<string | null>(null)

  // Edit expense dialog
  const [editingPayment, setEditingPayment] = useState<LedgerlyExpenseRow | null>(null)

  // Record Vendor Payment dialog
  const [isPayOpen, setIsPayOpen] = useState(false)
  const [isSavingPayment, setIsSavingPayment] = useState(false)
  const [payForm, setPayForm] = useState({
    vendor_id: '',
    vendor_name: '',
    description: '',
    category: 'Variable Cost',
    amount: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    paymentMethod: 'Bank Transfer' as PaymentMethod,
    status: 'PAID' as 'PAID' | 'PENDING',
    bank_account_id: '',
  })

  // Add Vendor dialog
  const [isAddVendorOpen, setIsAddVendorOpen] = useState(false)
  const [isSavingVendor, setIsSavingVendor] = useState(false)
  const [phoneError, setPhoneError] = useState(false)
  const [vendorForm, setVendorForm] = useState({
    name: '',
    contact_phone: '',
    amount: '',
    payment_method: 'Bank Transfer' as PaymentMethod,
    bank_account_id: '',
  })

  const refreshAll = async () => {
    const [vRes, eRes] = await Promise.all([getVendors(), getExpenseRecords()])
    if (vRes.success && vRes.data) setVendors(vRes.data)
    if (eRes.success && eRes.data) setExpenses(eRes.data)
  }

  const normalizedPayments = useMemo(() => {
    return expenses
      .filter((e) => e.status !== 'Cancelled')
      .map((e) => {
        const isPaid =
          !e.cheque_status ||
          e.cheque_status === 'Cleared' ||
          e.payment_method !== 'Cheque'
        return {
          raw: e,
          id: e.id,
          date: e.expense_date,
          vendor: e.vendor_payee || e.description || 'General Vendor',
          vendor_id: e.vendor_id || null,
          description: e.description || e.vendor_payee || '',
          category: e.category || 'General',
          amount: Number(e.total_amount ?? e.amount ?? 0),
          payment_method: e.payment_method || 'Bank Transfer',
          status: (isPaid ? 'PAID' : 'PENDING') as 'PAID' | 'PENDING',
        }
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  }, [expenses])

  const kpis = useMemo(() => {
    let totalPaid = 0
    let totalPending = 0
    const uniqueVendors = new Set<string>(vendors.map((v) => v.name.trim().toLowerCase()))

    for (const p of normalizedPayments) {
      if (p.status === 'PAID') totalPaid += p.amount
      else totalPending += p.amount
      if (p.vendor) uniqueVendors.add(p.vendor.trim().toLowerCase())
    }

    return {
      totalPaid,
      totalPending,
      vendorCount: vendors.length || uniqueVendors.size,
      paymentCount: normalizedPayments.length,
    }
  }, [normalizedPayments, vendors])

  const vendorStatsMap = useMemo(() => {
    const map = new Map<string, { paid: number; pending: number; count: number }>()
    for (const p of normalizedPayments) {
      const key = (p.vendor_id || p.vendor).trim().toLowerCase()
      const cur = map.get(key) || { paid: 0, pending: 0, count: 0 }
      if (p.status === 'PAID') cur.paid += p.amount
      else cur.pending += p.amount
      cur.count += 1
      map.set(key, cur)
      // Also index by lowercase vendor name for name-matched lookups
      const nameKey = p.vendor.trim().toLowerCase()
      if (nameKey !== key) {
        const nameCur = map.get(nameKey) || { paid: 0, pending: 0, count: 0 }
        if (p.status === 'PAID') nameCur.paid += p.amount
        else nameCur.pending += p.amount
        nameCur.count += 1
        map.set(nameKey, nameCur)
      }
    }
    return map
  }, [normalizedPayments])

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase()
    return normalizedPayments.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false
      if (vendorFilter && p.vendor.toLowerCase() !== vendorFilter.toLowerCase()) return false
      if (!q) return true
      return (
        p.vendor.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.payment_method.toLowerCase().includes(q)
      )
    })
  }, [normalizedPayments, search, statusFilter, vendorFilter])

  const paginatedPayments = useMemo(() => {
    const start = (page - 1) * ITEMS_PER_PAGE
    return filteredPayments.slice(start, start + ITEMS_PER_PAGE)
  }, [filteredPayments, page])

  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return vendors
    return vendors.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        (v.contact_email || '').toLowerCase().includes(q) ||
        (v.gstin || '').toLowerCase().includes(q) ||
        (v.pan || '').toLowerCase().includes(q)
    )
  }, [vendors, search])

  const openRecordPayment = (presetVendor?: Vendor) => {
    setPayForm({
      vendor_id: presetVendor?.id || '',
      vendor_name: presetVendor?.name || '',
      description: '',
      category: 'Variable Cost',
      amount: '',
      date: format(new Date(), 'yyyy-MM-dd'),
      paymentMethod: 'Bank Transfer',
      status: 'PAID',
      bank_account_id: '',
    })
    setIsPayOpen(true)
  }

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault()
    const amountVal = parseFloat(payForm.amount.replace(/[^0-9.]/g, ''))
    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error('Please enter a valid amount')
      return
    }
    if (!payForm.vendor_name.trim()) {
      toast.error('Please select or enter a vendor name')
      return
    }

    setIsSavingPayment(true)
    try {
      const res = await createExpenseAction({
        expense_date: payForm.date,
        vendor_id: payForm.vendor_id || null,
        vendor_payee: payForm.vendor_name.trim(),
        description: payForm.description.trim() || payForm.vendor_name.trim(),
        category: payForm.category,
        amount: amountVal,
        payment_method: payForm.paymentMethod,
        cheque_status: payForm.status === 'PAID' ? 'Cleared' : 'Pending',
        expense_scope: 'IN_HOUSE_OVERHEAD',
        bank_account_id: payForm.bank_account_id || null,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to record vendor payment')
        return
      }
      toast.success('Vendor payment recorded')
      setIsPayOpen(false)
      await refreshAll()
    } finally {
      setIsSavingPayment(false)
    }
  }

  const handleMarkPaid = async (id: string) => {
    setMarkingPaidId(id)
    try {
      const res = await updateExpenseAction({ id, cheque_status: 'Cleared' })
      if (!res.success) {
        toast.error(res.error || 'Failed to update payment status')
        return
      }
      toast.success('Payment marked as Paid')
      await refreshAll()
    } finally {
      setMarkingPaidId(null)
    }
  }

  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!vendorForm.name.trim()) {
      toast.error('Vendor name is required')
      return
    }
    const phoneCheck = validateClientPhoneNumber(vendorForm.contact_phone, 'Phone')
    if (!phoneCheck.valid) {
      setPhoneError(true)
      toast.error(phoneCheck.message || 'Enter a valid 10-digit number')
      return
    }
    const amountNum = Number(vendorForm.amount || 0)
    if (vendorForm.amount.trim() && (Number.isNaN(amountNum) || amountNum < 0)) {
      toast.error('Enter a valid amount')
      return
    }
    setIsSavingVendor(true)
    try {
      const res = await createVendorAction({
        name: vendorForm.name.trim(),
        contact_phone: phoneCheck.normalized || undefined,
      })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to create vendor')
        return
      }
      if (amountNum > 0) {
        const expRes = await createExpenseAction({
          expense_date: format(new Date(), 'yyyy-MM-dd'),
          vendor_id: res.data.id,
          vendor_payee: res.data.name,
          description: res.data.name,
          category: 'Vendor Payment',
          amount: amountNum,
          payment_method: vendorForm.payment_method,
          cheque_status: 'Cleared',
          expense_scope: 'IN_HOUSE_OVERHEAD',
          bank_account_id: vendorForm.bank_account_id || null,
        })
        if (!expRes.success) {
          toast.error(expRes.error || 'Vendor created, but failed to record initial amount')
        }
      }
      toast.success(`Vendor "${vendorForm.name.trim()}" added`)
      setVendorForm({
        name: '',
        contact_phone: '',
        amount: '',
        payment_method: 'Bank Transfer',
        bank_account_id: '',
      })
      setIsAddVendorOpen(false)
      await refreshAll()
    } finally {
      setIsSavingVendor(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendor Payments"
        subtitle="Manage vendor directory, track payables, and record vendor payouts"
        icon={Building2}
        actions={
          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setIsAddVendorOpen(true)}
            >
              <Plus className="h-4 w-4" />
              Add Vendor
            </Button>
            <Button
              type="button"
              className="w-full sm:w-auto"
              onClick={() => openRecordPayment()}
            >
              <Plus className="h-4 w-4" />
              Record Payment
            </Button>
          </div>
        }
      />

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4">
        <Card className="bg-card border border-border rounded-xl shadow-xs py-0">
          <CardContent className="p-3 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-2">
            <div className="flex items-center justify-between text-[10px] sm:text-xs text-muted-foreground font-semibold uppercase tracking-wider gap-1">
              <span className="truncate">Total Paid</span>
              <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-500 shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 truncate">
              ₹{kpis.totalPaid.toLocaleString('en-IN')}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border border-border rounded-xl shadow-xs py-0">
          <CardContent className="p-3 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-2">
            <div className="flex items-center justify-between text-[10px] sm:text-xs text-muted-foreground font-semibold uppercase tracking-wider gap-1">
              <span className="truncate">Pending Payables</span>
              <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-amber-500 shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-extrabold font-mono text-amber-600 dark:text-amber-400 truncate">
              ₹{kpis.totalPending.toLocaleString('en-IN')}
            </div>
          </CardContent>
        </Card>

        <Card className="col-span-2 sm:col-span-1 bg-card border border-border rounded-xl shadow-xs py-0">
          <CardContent className="p-3 sm:p-4 flex items-center justify-between sm:flex-col sm:items-stretch sm:justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:justify-between text-[10px] sm:text-xs text-muted-foreground font-semibold uppercase tracking-wider">
              <span>Vendors &amp; Payouts</span>
              <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary shrink-0" />
            </div>
            <div className="text-lg sm:text-2xl font-extrabold font-mono text-foreground">
              {kpis.vendorCount}{' '}
              <span className="text-[11px] sm:text-xs font-medium text-muted-foreground font-sans">
                vendors ({kpis.paymentCount} entries)
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Header + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">
          Vendors Directory ({filteredVendors.length})
        </h2>

        <div className="relative w-full sm:w-64 sm:ml-auto">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search vendors..."
            className="pl-9 h-9 text-xs"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
          />
        </div>
      </div>

      {/* Mobile Vendors Directory Cards (< 768px) */}
      <div className="md:hidden rounded-xl border border-border bg-card divide-y divide-border shadow-xs overflow-hidden">
        {filteredVendors.length === 0 ? (
          <div className="py-8 px-4 text-center text-xs text-muted-foreground leading-relaxed">
            No vendors added yet. Click &quot;+ Add Vendor&quot; to create one.
          </div>
        ) : (
          filteredVendors.map((v) => {
            const stats =
              vendorStatsMap.get(v.id.toLowerCase()) ||
              vendorStatsMap.get(v.name.trim().toLowerCase()) || {
                paid: 0,
                pending: 0,
                count: 0,
              }

            return (
              <div key={v.id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-foreground truncate">{v.name}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                      {v.contact_phone || v.contact_email || 'No contact'}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-muted text-muted-foreground border border-border shrink-0">
                    {v.payment_terms || 'Net 30'}
                  </span>
                </div>

                {(v.gstin || v.pan) && (
                  <div className="text-[11px] text-muted-foreground font-mono truncate">
                    GSTIN/PAN: {v.gstin || v.pan}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/60">
                  <div className="flex items-center gap-3 text-xs">
                    <div>
                      <span className="text-[10px] text-muted-foreground block">Paid</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ₹{stats.paid.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-muted-foreground block">Pending</span>
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                        ₹{stats.pending.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openRecordPayment(v)}
                    className="h-7 px-3 text-xs font-semibold shrink-0"
                  >
                    Pay
                  </Button>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Vendors Directory Table (Desktop >= 768px) */}
      <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto shadow-xs">
        <Table>
          <TableHeader>
            <TableRow className="border-border">
              <TableHead className="pl-6 text-xs font-semibold text-muted-foreground">
                Vendor Name
              </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                  Terms
                </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                  Contact
                </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                  GSTIN / PAN
                </TableHead>
 <TableHead className="text-right text-xs font-semibold text-muted-foreground">
                  Total Paid
                </TableHead>
 <TableHead className="text-right text-xs font-semibold text-muted-foreground">
                  Pending
                </TableHead>
 <TableHead className="w-[120px] text-right pr-6 text-xs font-semibold text-muted-foreground">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredVendors.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                    No vendors added yet. Click &quot;+ Add Vendor&quot; to create one.
                  </TableCell>
                </TableRow>
              ) : (
                filteredVendors.map((v) => {
                  const stats =
                    vendorStatsMap.get(v.id.toLowerCase()) ||
                    vendorStatsMap.get(v.name.trim().toLowerCase()) || {
                      paid: 0,
                      pending: 0,
                      count: 0,
                    }

                  return (
                    <TableRow key={v.id} className="border-border hover:bg-muted/30 transition-colors">
                      <TableCell className="pl-6">
                        <span className="font-semibold text-foreground">{v.name}</span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {v.payment_terms || 'Net 30'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <div>{v.contact_email || '-'}</div>
                        {v.contact_phone && <div className="text-[11px]">{v.contact_phone}</div>}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground font-mono">
                        {v.gstin || v.pan || '-'}
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ₹{stats.paid.toLocaleString('en-IN')}
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold text-amber-600 dark:text-amber-400">
                        ₹{stats.pending.toLocaleString('en-IN')}
                      </TableCell>
                      <TableCell className="text-right pr-6">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openRecordPayment(v)}
                          className="h-7 px-2.5 text-xs font-semibold"
                        >
                          Pay
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
        </Table>
      </div>

      {/* Record Vendor Payment Dialog */}
      <Dialog open={isPayOpen} onOpenChange={setIsPayOpen}>
        <DialogContent className="sm:max-w-[460px] gap-2">
          <DialogHeader className="pb-2">
            <DialogTitle>Record Vendor Payment</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSavePayment} className="space-y-3.5">
            {vendors.length > 0 && (
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Select Saved Vendor (optional)</Label>
                <Select
                  value={payForm.vendor_id || '__custom__'}
                  onValueChange={(val) => {
                    if (!val || val === '__custom__') {
                      setPayForm({ ...payForm, vendor_id: '' })
                      return
                    }
                    const found = vendors.find((v) => v.id === val)
                    setPayForm({
                      ...payForm,
                      vendor_id: val,
                      vendor_name: found ? found.name : payForm.vendor_name,
                    })
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose vendor or type below..." />
                  </SelectTrigger>
                  <SelectContent className="z-[220]">
                    <SelectItem value="__custom__">Custom / Enter Name Below</SelectItem>
                    {vendors.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Vendor / Payee *</Label>
              <Input
                placeholder="e.g. AWS, Electricity Board, Freelancer"
                value={payForm.vendor_name}
                onChange={(e) => setPayForm({ ...payForm, vendor_name: e.target.value })}
                required
              />
            </div>

            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Category</Label>
              <ExpenseCategorySelect
                value={payForm.category}
                onChange={(val) => setPayForm({ ...payForm, category: val })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Amount (₹) *</Label>
                <div className="relative">
                  <IndianRupee size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="number"
                    step="0.01"
                    className="pl-9 font-mono"
                    placeholder="0.00"
                    value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Payment Date</Label>
                <DatePicker
                  value={payForm.date}
                  onChange={(d) => d && setPayForm({ ...payForm, date: d })}
                  className="h-10"
                  contentClassName="z-[220]"
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Bill Reference / Description</Label>
              <Input
                placeholder="e.g. Light Bill - Dec 2026"
                value={payForm.description}
                onChange={(e) => setPayForm({ ...payForm, description: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Payment Via</Label>
                <Select
                  value={payForm.paymentMethod}
                  onValueChange={(val) => val && setPayForm({ ...payForm, paymentMethod: val as PaymentMethod })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[220]">
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Credit Card">Credit Card</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Status</Label>
                <Select
                  value={payForm.status}
                  onValueChange={(val) => val && setPayForm({ ...payForm, status: val as 'PAID' | 'PENDING' })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[220]">
                    <SelectItem value="PAID">Paid</SelectItem>
                    <SelectItem value="PENDING">Pending</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {bankAccounts.length > 0 && (
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Paid From Bank Account</Label>
                <Dropdown
                  searchable
                  searchPlaceholder="Search bank / cash account..."
                  value={payForm.bank_account_id || 'NONE'}
                  onChange={(val) =>
                    setPayForm({ ...payForm, bank_account_id: val === 'NONE' ? '' : val })
                  }
                  options={[
                    { value: 'NONE', label: 'Unspecified / Default' },
                    ...bankAccounts.map((b) => ({
                      value: b.id,
                      label: `${b.account_name}${b.bank_name ? ` (${b.bank_name})` : ''}`,
                    })),
                  ]}
                  placeholder="Select bank / cash account"
                />
              </div>
            )}

            <div className="flex items-center justify-center gap-2.5 pt-4 mt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setIsPayOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingPayment}>
                {isSavingPayment ? 'Saving...' : 'Save Payment'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Vendor Dialog */}
      <Dialog open={isAddVendorOpen} onOpenChange={setIsAddVendorOpen}>
        <DialogContent className="sm:max-w-[440px] gap-2">
          <DialogHeader className="pb-2">
            <DialogTitle>Add Vendor</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateVendor} className="space-y-3.5">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Vendor Name *</Label>
              <Input
                placeholder="e.g. MSEDCL, Amazon Web Services"
                value={vendorForm.name}
                onChange={(e) => setVendorForm({ ...vendorForm, name: e.target.value })}
                required
              />
            </div>

            <div className="grid gap-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Contact Number</Label>
                <span className="text-[11px] text-muted-foreground font-normal">
                  {getPhoneDigitBadge(vendorForm.contact_phone)}
                </span>
              </div>
              <Input
                type="tel"
                placeholder="+91 1234567891 or 1234567891"
                value={vendorForm.contact_phone}
                onChange={(e) => {
                  setPhoneError(false)
                  setVendorForm({ ...vendorForm, contact_phone: sanitizePhoneInput(e.target.value) })
                }}
                onPaste={(e) => {
                  e.preventDefault()
                  setPhoneError(false)
                  const pasted = e.clipboardData.getData('text')
                  setVendorForm({ ...vendorForm, contact_phone: sanitizePhoneInput(pasted) })
                }}
                className={phoneError ? 'border-destructive focus-visible:border-destructive' : ''}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Amount (₹)</Label>
                <div className="relative">
                  <IndianRupee
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    className="pl-8"
                    placeholder="0.00"
                    value={vendorForm.amount}
                    onChange={(e) => setVendorForm({ ...vendorForm, amount: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Payment Option</Label>
                <Select
                  value={vendorForm.payment_method}
                  onValueChange={(val) =>
                    val && setVendorForm({ ...vendorForm, payment_method: val as PaymentMethod })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                    <SelectItem value="Card">Card</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {bankAccounts.length > 0 && Number(vendorForm.amount || 0) > 0 && (
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Paid From Bank Account</Label>
                <Dropdown
                  searchable
                  searchPlaceholder="Search bank / cash account..."
                  value={vendorForm.bank_account_id || 'NONE'}
                  onChange={(val) =>
                    setVendorForm({ ...vendorForm, bank_account_id: val === 'NONE' ? '' : val })
                  }
                  options={[
                    { value: 'NONE', label: 'Unspecified / Default' },
                    ...bankAccounts.map((b) => ({
                      value: b.id,
                      label: `${b.account_name}${b.bank_name ? ` (${b.bank_name})` : ''}`,
                    })),
                  ]}
                  placeholder="Select bank / cash account"
                />
              </div>
            )}

            <div className="flex items-center justify-center gap-2.5 pt-4 mt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setIsAddVendorOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingVendor}>
                {isSavingVendor ? 'Saving...' : 'Create Vendor'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <EditExpenseDialog
        open={!!editingPayment}
        onOpenChange={(open) => !open && setEditingPayment(null)}
        expense={editingPayment}
        bankAccounts={bankAccounts}
        onSuccess={refreshAll}
      />
    </div>
  )
}
