'use client'

import { useState, useEffect, Suspense, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { startOfMonth, endOfMonth, format } from 'date-fns'
import { Plus, Search, Pencil, Trash2, IndianRupee, BarChart3, ArrowDownLeft, Receipt, Download } from 'lucide-react'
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
import { Dropdown } from '@/components/ui/Dropdown'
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
import {
  getPaymentReceipts,
  ensureReceiptForIncomeAction,
} from '@/lib/actions/accounting-documents'
import type { LedgerlyServiceItem } from '@/lib/actions/ledgerly-accounting'
import { generatePaymentReceiptPDF } from '@/lib/utils/accounting-pdf-generator'
import type {
  IncomeRecord,
  PaymentMethod,
  PaymentReceipt,
  AccountingCompanySettings,
} from '@/types/accounting'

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
  bank_account_id?: string | null
  bank_name?: string | null
  isScheduled?: boolean
  contractId?: string
}

interface LedgerlyIncomeViewProps {
  initialIncome: IncomeRecord[]
  clients: Array<{ id: string; name: string }>
  initialReceipts?: PaymentReceipt[]
  companySettings?: Partial<AccountingCompanySettings>
  bankAccounts?: Array<{ id: string; bank_name?: string; account_name?: string }>
  services?: LedgerlyServiceItem[]
}

const DEFAULT_SERVICE = CONTENT_SERVICES[0] as string
const PAYMENT_VIA_DEFAULT_KEY = 'tsp_income_default_payment_method'
const VALID_PAYMENT_METHODS: PaymentMethod[] = ['Bank Transfer', 'UPI', 'Credit Card', 'Cash']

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
    status:
      item.status === 'Pending' || item.cheque_status === 'Pending' ? 'PENDING' : 'RECEIVED',
    payment_method: item.payment_method || 'Bank Transfer',
    bank_account_id: item.bank_account_id || null,
    bank_name: item.bank_account_name || item.bank_name || item.account_name || null,
  }
}

export function LedgerlyIncomeView({
  initialIncome,
  clients,
  initialReceipts = [],
  companySettings = { company_name: 'Triple S Production' },
  bankAccounts = [],
  services = [],
}: LedgerlyIncomeViewProps) {
  const router = useRouter()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isTrendsOpen, setIsTrendsOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [receipts, setReceipts] = useState<PaymentReceipt[]>(initialReceipts)
  const [receiptPreview, setReceiptPreview] = useState<{
    receipt: PaymentReceipt
    url: string
  } | null>(null)

  useEffect(() => {
    return () => {
      if (receiptPreview?.url) {
        URL.revokeObjectURL(receiptPreview.url)
      }
    }
  }, [receiptPreview])

  const resolveReceiptForIncome = useCallback(
    async (item: IncomeItem): Promise<PaymentReceipt> => {
      let currentReceipts = receipts
      if (currentReceipts.length === 0) {
        const res = await getPaymentReceipts().catch(() => ({ success: false, data: [] as PaymentReceipt[] }))
        if (res.success && res.data) {
          currentReceipts = res.data
          setReceipts(res.data)
        }
      }

      const byIncomeId = currentReceipts.find((r) => r.income_id && r.income_id === item.id)
      if (byIncomeId) return byIncomeId

      const recMatch = item.description?.match(/REC-[A-Z0-9-]+/i)
      if (recMatch) {
        const byNumber = currentReceipts.find(
          (r) => r.receipt_number.toLowerCase() === recMatch[0].toLowerCase()
        )
        if (byNumber) return byNumber
      }

      const fallbackDate = item.date || format(new Date(), 'yyyy-MM-dd')
      const ensured = await ensureReceiptForIncomeAction({
        income_id: item.id,
        receipt_date: fallbackDate,
        client_id: item.client_id,
        client_name: item.client || 'Client',
        amount: Number(item.amount || 0),
        payment_method: item.payment_method || 'Bank Transfer',
        bank_account_id: item.bank_account_id || null,
        bank_account_name: item.bank_name || null,
        notes: item.description ? `${item.category} — ${item.description}` : item.category,
      })

      if (ensured.success && ensured.data) {
        setReceipts((prev) => [ensured.data!, ...prev])
        return ensured.data
      }

      const fallbackNumber = `REC-${fallbackDate.slice(5, 7)}-${fallbackDate.slice(0, 4)}-1`

      return {
        id: item.id,
        receipt_number: fallbackNumber,
        receipt_type: 'MONEY_RECEIPT',
        receipt_date: fallbackDate,
        client_id: item.client_id,
        client_name: item.client || 'Client',
        amount_received: Number(item.amount || 0),
        tds_amount: 0,
        bank_charges: 0,
        total_credit_amount: Number(item.amount || 0),
        advance_amount: 0,
        gst_rate: 0,
        cgst_amount: 0,
        sgst_amount: 0,
        igst_amount: 0,
        payment_method: item.payment_method || 'Bank Transfer',
        notes: item.description ? `${item.category} — ${item.description}` : item.category,
        income_id: item.id,
        created_at: fallbackDate,
        updated_at: fallbackDate,
      }
    },
    [receipts]
  )

  const subCategoryParentMap = useMemo(() => {
    const byId = new Map(services.map((s) => [s.id, s]))
    const map = new Map<string, string>()
    for (const s of services) {
      if (s.parent_id) {
        const parent = byId.get(s.parent_id)
        if (parent) {
          map.set(s.name.trim().toLowerCase(), parent.name)
        }
      }
    }
    return map
  }, [services])

  const bankAccountNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const b of bankAccounts) {
      const label = b.bank_name || b.account_name
      if (b.id && label) {
        map.set(b.id, label)
      }
    }
    return map
  }, [bankAccounts])

  const resolveBankName = useCallback(
    (item: IncomeItem): string | null => {
      if (item.bank_name) return item.bank_name
      if (item.bank_account_id) {
        const mapped = bankAccountNameMap.get(item.bank_account_id)
        if (mapped) return mapped
      }
      const byIncomeId = receipts.find((r) => r.income_id && r.income_id === item.id)
      const recMatch = !byIncomeId ? item.description?.match(/REC-[A-Z0-9-]+/i) : null
      const matchedReceipt =
        byIncomeId ||
        (recMatch
          ? receipts.find((r) => r.receipt_number.toLowerCase() === recMatch[0].toLowerCase())
          : undefined)
      if (matchedReceipt) {
        if (matchedReceipt.bank_account_name) return matchedReceipt.bank_account_name
        if (matchedReceipt.bank_account_id) {
          return bankAccountNameMap.get(matchedReceipt.bank_account_id) || null
        }
      }
      return null
    },
    [bankAccountNameMap, receipts]
  )

  const handleShowReceipt = useCallback(
    async (item: IncomeItem) => {
      try {
        const receipt = await resolveReceiptForIncome(item)
        const doc = generatePaymentReceiptPDF(receipt, companySettings)
        const blob = doc.output('blob')
        const url = URL.createObjectURL(blob)
        setReceiptPreview((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url)
          return { receipt, url }
        })
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to generate receipt'
        toast.error(msg)
      }
    },
    [resolveReceiptForIncome, companySettings]
  )

  const handleDownloadPreviewReceipt = useCallback(() => {
    if (!receiptPreview) return
    try {
      const doc = generatePaymentReceiptPDF(receiptPreview.receipt, companySettings)
      doc.save(`${receiptPreview.receipt.receipt_number}.pdf`)
      toast.success(`Downloaded ${receiptPreview.receipt.receipt_number}.pdf`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'PDF download failed'
      toast.error(msg)
    }
  }, [receiptPreview, companySettings])

  const [formData, setFormData] = useState({
    client_id: '',
    client_name: '',
    category: DEFAULT_SERVICE,
    amount: '',
    description: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    status: 'RECEIVED',
    payment_method: 'Bank Transfer' as PaymentMethod,
    bank_account_id: bankAccounts[0]?.id || '',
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
            setDateRange((prev) => {
              if (
                newFrom.getTime() !== prev.from.getTime() ||
                newTo.getTime() !== prev.to.getTime()
              ) {
                setPage(1)
                return { from: newFrom, to: newTo }
              }
              return prev
            })
          }
        }
      }
    }
    updateDateRangeFromURL()
    window.addEventListener('popstate', updateDateRangeFromURL)
    return () => window.removeEventListener('popstate', updateDateRangeFromURL)
  }, [])

  const fetchIncome = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setIsLoading(true)
    }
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
                status: 'UPCOMING',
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
              status: 'UPCOMING',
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

  const getDefaultPaymentMethod = useCallback((): PaymentMethod => {
    if (typeof window === 'undefined') return 'Bank Transfer'
    const stored = localStorage.getItem(PAYMENT_VIA_DEFAULT_KEY) as PaymentMethod | null
    if (stored && VALID_PAYMENT_METHODS.includes(stored)) {
      return stored
    }
    return 'Bank Transfer'
  }, [])

  const openAddModal = useCallback(() => {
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
      payment_method: getDefaultPaymentMethod(),
      bank_account_id: '',
    })
    setIsModalOpen(true)
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      if (params.get('new') === '1') {
        openAddModal()
        router.replace('/accounting/income', { scroll: false })
      }
    }
  }, [openAddModal, router])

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
      bank_account_id: item.bank_account_id || '',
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
        setIncomeData((prev) => prev.filter((item) => item.id !== id))
        setConfirmDeleteOpen(false)
        setIsModalOpen(false)
        toast.success('Income record deleted')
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
          bank_account_id: formData.bank_account_id || null,
          status: formData.status === 'RECEIVED' ? 'Received' : 'Pending',
          cheque_status: formData.status === 'RECEIVED' ? 'Cleared' : 'Pending',
        })
        if (!res.success) {
          toast.error(res.error || 'Failed to update income')
          return
        }
        if (res.data) {
          const updatedItem = mapIncomeRecord(res.data)
          setIncomeData((prev) =>
            prev
              .map((item) => (item.id === updatedItem.id ? updatedItem : item))
              .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
          )
        } else {
          fetchIncome({ silent: true })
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
          bank_account_id: formData.bank_account_id || null,
          status: formData.status === 'RECEIVED' ? 'Received' : 'Pending',
          cheque_status: formData.status === 'RECEIVED' ? 'Cleared' : 'Pending',
          income_scope: formData.category === 'Retainer Services' ? 'RETAINER' : 'IN_HOUSE_OTHER',
        })
        if (!res.success) {
          toast.error(res.error || 'Failed to create income')
          return
        }
        if (res.data) {
          const createdItem = mapIncomeRecord(res.data)
          const fromStr = format(dateRange.from, 'yyyy-MM-dd')
          const toStr = format(dateRange.to, 'yyyy-MM-dd')
          if (createdItem.date >= fromStr && createdItem.date <= toStr) {
            setIncomeData((prev) =>
              [createdItem, ...prev].sort(
                (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
              )
            )
          }
        } else {
          fetchIncome({ silent: true })
        }
        toast.success('Income recorded')
      }
      setIsModalOpen(false)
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

  const selectedMonthIncome = filteredIncome
    .filter((item) => item.status === 'RECEIVED')
    .reduce((sum, item) => sum + Number(item.amount || 0), 0)

  const selectedPeriodLabel =
    format(dateRange.from, 'yyyy-MM') === format(dateRange.to, 'yyyy-MM')
      ? `${format(dateRange.from, 'MMM yyyy')} Income`
      : 'Period Income'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Income & Revenue"
        subtitle="Manage revenue streams and income entries."
        icon={ArrowDownLeft}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="h-9 px-3 rounded-lg border border-border bg-card flex items-center gap-2 shadow-xs">
              <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
                {selectedPeriodLabel}:
              </span>
              <span className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                ₹{selectedMonthIncome.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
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

      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 bg-card p-3 rounded-xl border border-border shadow-xs">
        <div className="relative w-full sm:w-auto">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search income..."
            className="pl-9 w-full sm:w-64 h-9"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setPage(1)
            }}
          />
        </div>

        <Suspense fallback={<div className="h-9 w-full sm:w-64 bg-muted rounded-lg animate-pulse" />}>
          <MonthFilter />
        </Suspense>
      </div>

      {/* Mobile Income Cards (< 768px) */}
      <div className="md:hidden rounded-xl border border-border bg-card divide-y divide-border shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            Loading...
          </div>
        ) : paginatedIncome.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No records found.
          </div>
        ) : (
          paginatedIncome.map((item) => {
            const parentCategory = subCategoryParentMap.get(item.category.trim().toLowerCase())
            const bankName = item.status === 'RECEIVED' ? resolveBankName(item) : null
            const formattedDate = isNaN(new Date(item.date).getTime())
              ? item.date
              : format(new Date(item.date), 'MMM dd')

            return (
              <div key={item.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-foreground truncate">
                      {item.client}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>{formattedDate}</span>
                      <span>•</span>
                      <span className="truncate">
                        {parentCategory ? `${parentCategory} / ${item.category}` : item.category}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-foreground font-mono">
                      ₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                    <span
                      className={
                        item.status === 'RECEIVED'
                          ? 'text-[10px] font-bold text-emerald-600 dark:text-emerald-400'
                          : 'text-[10px] font-bold text-amber-600 dark:text-amber-400'
                      }
                    >
                      {item.status}
                    </span>
                  </div>
                </div>

                {(item.description || bankName) && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground pt-0.5">
                    <span className="truncate">{item.description || '—'}</span>
                    {bankName && (
                      <span className="shrink-0 truncate max-w-[130px]" title={bankName}>
                        {bankName}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-border/60">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={item.isScheduled}
                    onClick={() => handleShowReceipt(item)}
                    className="h-7 px-2.5 text-[11px] gap-1"
                  >
                    <Receipt size={12} />
                    Receipt
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => openEditModal(item)}
                    className="h-7 px-2.5 text-[11px] gap-1"
                  >
                    <Pencil size={12} />
                    Edit
                  </Button>
                </div>
              </div>
            )
          })
        )}
      </div>

      <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto shadow-xs">
        <Table>
 <TableHeader>
            <TableRow className="border-border">
 <TableHead className="w-[120px] text-xs font-semibold text-muted-foreground whitespace-nowrap pl-4">
                Date
              </TableHead>
 <TableHead className="w-[20%] text-xs font-semibold text-muted-foreground">
                Client
              </TableHead>
 <TableHead className="w-[25%] text-xs font-semibold text-muted-foreground">
                Project Details
              </TableHead>
 <TableHead className="w-[15%] text-xs font-semibold text-muted-foreground">
                Category
              </TableHead>
 <TableHead className="text-right text-xs font-semibold text-muted-foreground">
                Amount
              </TableHead>
 <TableHead className="text-right text-xs font-semibold text-muted-foreground w-[120px]">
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
              paginatedIncome.map((item) => {
                const parentCategory = subCategoryParentMap.get(item.category.trim().toLowerCase())
                const bankName = item.status === 'RECEIVED' ? resolveBankName(item) : null
                return (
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
                    {parentCategory ? (
                      <div className="flex flex-col items-start gap-1">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-muted text-muted-foreground border border-border uppercase">
                          {parentCategory}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-primary/10 text-primary border border-primary/20 uppercase">
                          ↳ {item.category}
                        </span>
                      </div>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-muted text-muted-foreground border border-border uppercase">
                        {item.category}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-bold text-foreground font-mono">
                    ₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-col items-end gap-0.5">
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
                      {bankName && (
                        <span
                          className="text-[10px] text-muted-foreground truncate max-w-[140px]"
                          title={bankName}
                        >
                          {bankName}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        title={item.isScheduled ? 'Receipt available once received' : 'Show receipt'}
                        disabled={item.isScheduled}
                        onClick={() => handleShowReceipt(item)}
                      >
                        <Receipt size={14} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        title="Edit income"
                        onClick={() => openEditModal(item)}
                      >
                        <Pencil size={14} />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
                )
              })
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
                placeholder="e.g. Website Milestone 1"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Payment Via</Label>
                <Select
                  value={formData.payment_method}
                  onValueChange={(val) => {
                    if (!val) return
                    const nextMethod = val as PaymentMethod
                    setFormData({ ...formData, payment_method: nextMethod })
                    if (typeof window !== 'undefined') {
                      localStorage.setItem(PAYMENT_VIA_DEFAULT_KEY, nextMethod)
                    }
                  }}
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
            {bankAccounts.length > 0 && (
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Deposited In (Bank / Cash Account)</Label>
                <Dropdown
                  searchable
                  searchPlaceholder="Search bank account..."
                  value={formData.bank_account_id}
                  onChange={(val) => setFormData({ ...formData, bank_account_id: val })}
                  options={[
                    { value: '', label: 'Auto / Default Account' },
                    ...bankAccounts.map((b) => ({
                      value: b.id,
                      label: b.account_name || b.bank_name || b.id,
                    })),
                  ]}
                  contentClassName="z-[220]"
                />
              </div>
            )}
          </div>

          <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border grid grid-cols-2 gap-2.5 sm:flex sm:flex-row sm:justify-center">
            {isEditing && currentId && (
              <Button
                type="button"
                variant="destructive"
                className="col-span-2 sm:col-span-1 w-full sm:w-auto"
                onClick={() => setConfirmDeleteOpen(true)}
              >
                <Trash2 size={15} /> Delete
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setIsModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="w-full sm:w-auto"
              onClick={handleSave}
              disabled={isSubmitting}
            >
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

      <Dialog
        open={Boolean(receiptPreview)}
        onOpenChange={(open) => {
          if (!open) {
            setReceiptPreview((prev) => {
              if (prev?.url) URL.revokeObjectURL(prev.url)
              return null
            })
          }
        }}
      >
        <DialogContent className="sm:max-w-4xl h-[88dvh] flex flex-col gap-3 p-4 sm:p-6">
          <DialogHeader className="!static !pb-2 flex-row items-center justify-between gap-3">
            <DialogTitle className="text-base sm:text-lg">
              Payment Receipt {receiptPreview?.receipt.receipt_number ? `— ${receiptPreview.receipt.receipt_number}` : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 min-h-0 rounded-lg border border-border overflow-hidden bg-muted/20">
            {receiptPreview?.url && (
              <iframe
                src={receiptPreview.url}
                title={`Receipt ${receiptPreview.receipt.receipt_number}`}
                className="w-full h-full border-0"
              />
            )}
          </div>
          <DialogFooter className="!static !bg-transparent !backdrop-blur-none !mx-0 !mb-0 !px-0 !pb-0 !pt-3 !mt-0 border-t border-border sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setReceiptPreview((prev) => {
                  if (prev?.url) URL.revokeObjectURL(prev.url)
                  return null
                })
              }}
            >
              Close
            </Button>
            <Button type="button" onClick={handleDownloadPreviewReceipt}>
              <Download size={14} />
              Download PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
