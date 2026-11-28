'use client'

import { useState, useEffect, useMemo } from 'react'
import {
  X,
  ChevronDown,
  Building2,
  DollarSign,
  Receipt,
  CreditCard,
  Smartphone,
  ArrowUpRight,
  AlertTriangle,
  Plus,
  Briefcase,
  Layers,
} from 'lucide-react'
import {
  ExpenseRecord,
  BankAccount,
  PaymentMethod,
  PAYMENT_METHODS,
  ChequeStatus,
  CHEQUE_STATUSES,
  ExpenseScope,
  Vendor,
  CostCenter,
  ProjectFinancialSummary,
} from '@/types/accounting'
import {
  createExpenseAction,
  updateExpenseAction,
  getVendors,
  createVendorAction,
  getCostCenters,
  getProjectFinancialSummaryAction,
} from '@/lib/actions/accounting'
import { getProjects } from '@/lib/actions/projects'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Dropdown } from '@/components/ui/Dropdown'
import { DatePicker } from '@/components/ui/date-picker'
import { cn, formatCurrency } from '@/lib/utils'
import { getTodayIST } from '@/lib/utils/date'
import { toast } from 'sonner'

export const EXPENSE_CATEGORIES_LIST = [
  'Variable Cost',
  'Fixed Cost',
  'Office Rent',
  'Employee Salaries',
  'Software & Subscriptions',
  'Advertising & Marketing',
  'Google Ads',
  'Meta Ads',
  'Hosting & Domain',
  'Internet & Telephone',
  'Travel & Transportation',
  'Office Supplies',
  'Professional Services',
  'Equipment',
  'Utilities',
  'Other Expenses',
] as const

const FALLBACK_BANK_ACCOUNTS: BankAccount[] = []

interface ExpenseModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (updated?: ExpenseRecord) => void
  expenseToEdit?: ExpenseRecord | null
  bankAccounts?: BankAccount[]
  initialProjectId?: string
}

export function ExpenseModal({
  isOpen,
  onClose,
  onSuccess,
  expenseToEdit,
  bankAccounts = [],
  initialProjectId,
}: ExpenseModalProps) {
  const isEditing = !!expenseToEdit

  const availableBanks = useMemo(() => {
    return bankAccounts && bankAccounts.length > 0 ? bankAccounts : FALLBACK_BANK_ACCOUNTS
  }, [bankAccounts])

  const defaultBank = useMemo(() => {
    return (
      availableBanks.find((b) => b.status === 'Active' && b.account_type !== 'Cash') ||
      availableBanks.find((b) => b.status === 'Active') ||
      availableBanks[0]
    )
  }, [availableBanks])

  // Scope & Attribution State
  const [expenseScope, setExpenseScope] = useState<ExpenseScope>('IN_HOUSE_OVERHEAD')
  const [projectId, setProjectId] = useState<string>('')
  const [projectName, setProjectName] = useState<string>('')
  const [vendorId, setVendorId] = useState<string>('')
  const [costCenterId, setCostCenterId] = useState<string>('')

  // Form State
  const [category, setCategory] = useState<string>('')
  const [amount, setAmount] = useState('')
  const [expenseDate, setExpenseDate] = useState('')
  const [merchant, setMerchant] = useState('')
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [projectDetails, setProjectDetails] = useState('')
  const [status, setStatus] = useState<'Pending' | 'Paid'>('Pending')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer')

  // Dynamic Payment Method State
  const [bankAccountId, setBankAccountId] = useState(defaultBank?.id || '')
  const [bankName, setBankName] = useState(defaultBank?.bank_name || defaultBank?.account_name || '')
  const [accountName, setAccountName] = useState(defaultBank?.account_name || '')
  const [paymentReference, setPaymentReference] = useState('')
  const [upiId, setUpiId] = useState('')
  const [cardHolderName, setCardHolderName] = useState('')
  const [cardLast4, setCardLast4] = useState('')
  const [chequeNumber, setChequeNumber] = useState('')
  const [chequeDate, setChequeDate] = useState<string>(getTodayIST())
  const [chequeStatus, setChequeStatus] = useState<ChequeStatus>('Pending')

  // External Reference Data
  const [projectsList, setProjectsList] = useState<Array<{ id: string; name: string; clientName?: string; status: string }>>([])
  const [vendorsList, setVendorsList] = useState<Vendor[]>([])
  const [costCentersList, setCostCentersList] = useState<CostCenter[]>([])
  const [projectSummary, setProjectSummary] = useState<ProjectFinancialSummary | null>(null)

  // Quick Add Vendor state
  const [isQuickAddVendorOpen, setIsQuickAddVendorOpen] = useState(false)
  const [quickVendorName, setQuickVendorName] = useState('')
  const [quickVendorGstin, setQuickVendorGstin] = useState('')
  const [quickVendorPan, setQuickVendorPan] = useState('')
  const [isAddingVendor, setIsAddingVendor] = useState(false)

  // UI State
  const [loading, setLoading] = useState(false)

  const getTodayISO = () => getTodayIST()

  // Fetch projects, vendors, cost centers
  useEffect(() => {
    if (!isOpen) return

    async function loadData() {
      try {
        const [projRes, vendRes, ccRes] = await Promise.all([
          getProjects(),
          getVendors(),
          getCostCenters(),
        ])

        if (projRes.success && projRes.data) {
          const mapped = projRes.data.map((p) => ({
            id: p.id,
            name: p.name,
            clientName: (p as any).clients?.name || (p as any).client_name || undefined,
            status: p.status,
          }))
          setProjectsList(mapped)
        }

        if (vendRes.success && vendRes.data) {
          setVendorsList(vendRes.data)
        }

        if (ccRes.success && ccRes.data) {
          setCostCentersList(ccRes.data)
        }
      } catch (err) {
        console.error('[ExpenseModal] Error loading reference lists:', err)
      }
    }

    loadData()
  }, [isOpen])

  // Populate or reset form
  useEffect(() => {
    if (expenseToEdit) {
      setExpenseScope(expenseToEdit.expense_scope || (expenseToEdit.project_id ? 'PROJECT_DIRECT' : 'IN_HOUSE_OVERHEAD'))
      setProjectId(expenseToEdit.project_id || '')
      setProjectName(expenseToEdit.project_name || '')
      setVendorId(expenseToEdit.vendor_id || '')
      setCostCenterId(expenseToEdit.cost_center_id || '')
      setCategory(expenseToEdit.category || '')
      setAmount(expenseToEdit.amount ? String(expenseToEdit.amount) : '')
      setExpenseDate(expenseToEdit.expense_date ? expenseToEdit.expense_date.substring(0, 10) : getTodayISO())
      setMerchant(expenseToEdit.vendor_payee || '')
      setInvoiceNumber(expenseToEdit.invoice_number || '')
      setProjectDetails(expenseToEdit.campaign_project || expenseToEdit.description || '')
      setStatus(expenseToEdit.status === 'Paid' ? 'Paid' : 'Pending')
      setPaymentMethod(expenseToEdit.payment_method || 'Bank Transfer')

      setBankAccountId(expenseToEdit.bank_account_id || defaultBank?.id || '')
      setBankName(expenseToEdit.bank_name || defaultBank?.bank_name || '')
      setAccountName(expenseToEdit.account_name || defaultBank?.account_name || '')
      setPaymentReference(expenseToEdit.payment_reference || '')
      setUpiId(expenseToEdit.upi_id || '')
      setCardHolderName(expenseToEdit.card_holder_name || '')
      setCardLast4(expenseToEdit.card_last4 || '')
      setChequeNumber(expenseToEdit.cheque_number || '')
      setChequeDate(expenseToEdit.cheque_date ? expenseToEdit.cheque_date.substring(0, 10) : getTodayISO())
      setChequeStatus(expenseToEdit.cheque_status || 'Pending')
    } else {
      const initialScope = initialProjectId ? 'PROJECT_DIRECT' : 'IN_HOUSE_OVERHEAD'
      setExpenseScope(initialScope)
      setProjectId(initialProjectId || '')
      setProjectName('')
      setVendorId('')
      setCostCenterId('')
      setCategory('')
      setAmount('')
      setExpenseDate(getTodayISO())
      setMerchant('')
      setInvoiceNumber('')
      setProjectDetails('')
      setStatus('Pending')
      setPaymentMethod('Bank Transfer')

      setBankAccountId(defaultBank?.id || '')
      setBankName(defaultBank?.bank_name || defaultBank?.account_name || '')
      setAccountName(defaultBank?.account_name || '')
      setPaymentReference('')
      setUpiId('')
      setCardHolderName('')
      setCardLast4('')
      setChequeNumber('')
      setChequeDate(getTodayISO())
      setChequeStatus('Pending')
    }
  }, [expenseToEdit, isOpen, defaultBank, initialProjectId])

  // Track financial summary for project to show budget alert
  useEffect(() => {
    if (!projectId) {
      setProjectSummary(null)
      return
    }
    async function loadSummary() {
      const res = await getProjectFinancialSummaryAction(projectId)
      if (res.success && res.data) {
        setProjectSummary(res.data)
      } else {
        setProjectSummary(null)
      }
    }
    loadSummary()
  }, [projectId])

  // Over-budget non-blocking calculation
  const budgetAlert = useMemo(() => {
    if (!projectSummary || !projectSummary.allocated_budget || projectSummary.allocated_budget <= 0) return null
    const enteredAmount = parseFloat(amount) || 0
    const projectedSpent = projectSummary.total_expenses + enteredAmount
    const allocated = projectSummary.allocated_budget
    const projectedPct = Math.round((projectedSpent / allocated) * 1000) / 10

    if (projectedSpent > allocated) {
      const overBy = projectedSpent - allocated
      return {
        level: 'critical' as const,
        message: `This expense will push project spend (₹${projectedSpent.toLocaleString('en-IN')}) over the allocated budget (₹${allocated.toLocaleString('en-IN')}) by ₹${overBy.toLocaleString('en-IN')} (${projectedPct}% utilization).`,
      }
    } else if (projectedPct >= 80) {
      return {
        level: 'warning' as const,
        message: `Budget Warning: Project utilization will reach ${projectedPct}% (₹${projectedSpent.toLocaleString('en-IN')} of ₹${allocated.toLocaleString('en-IN')}).`,
      }
    }
    return null
  }, [projectSummary, amount])

  const bankAccountOptions = useMemo(() => {
    const list = availableBanks.filter((b) => b.status === 'Active' && b.account_type !== 'Cash')
    const source = list.length > 0 ? list : availableBanks
    return source.map((b) => ({
      value: b.id,
      label: `${b.bank_name || b.account_name} (${b.account_number ? '...' + b.account_number.slice(-4) : b.account_type})`,
    }))
  }, [availableBanks])

  const cashAccountOptions = useMemo(() => {
    const list = availableBanks.filter((b) => b.account_type === 'Cash')
    if (list.length === 0) {
      return [{ value: 'b3333333-3333-3333-3333-333333333333', label: 'Office Petty Cash (Cash In Hand)' }]
    }
    return list.map((b) => ({
      value: b.id,
      label: `${b.account_name} (Cash In Hand)`,
    }))
  }, [availableBanks])

  const projectDropdownOptions = useMemo(() => {
    return [
      { value: '', label: 'Select Project...' },
      ...projectsList.map((p) => ({
        value: p.id,
        label: `${p.name}${p.clientName ? ' (' + p.clientName + ')' : ''}`,
      })),
    ]
  }, [projectsList])

  const vendorDropdownOptions = useMemo(() => {
    return [
      { value: '', label: 'Select or type vendor payee...' },
      ...vendorsList.map((v) => ({
        value: v.id,
        label: `${v.name}${v.gstin ? ' (GST: ' + v.gstin + ')' : ''}`,
      })),
      { value: '__ADD_NEW__', label: '+ Add New Registered Vendor...' },
    ]
  }, [vendorsList])

  const costCenterDropdownOptions = useMemo(() => {
    return [
      { value: '', label: 'General Overhead (None)' },
      ...costCentersList.map((cc) => ({
        value: cc.id,
        label: `${cc.name} (${cc.department})`,
      })),
    ]
  }, [costCentersList])

  const handleSelectPaymentMethod = (method: PaymentMethod) => {
    setPaymentMethod(method)
    if (method === 'Cash') {
      const cashAcc = availableBanks.find((b) => b.account_type === 'Cash') || availableBanks[0]
      setBankAccountId(cashAcc?.id || 'b3333333-3333-3333-3333-333333333333')
      setBankName('Cash In Hand')
      setAccountName(cashAcc?.account_name || 'Office Petty Cash')
    } else {
      const nonCash =
        availableBanks.find((b) => b.status === 'Active' && b.account_type !== 'Cash') ||
        availableBanks.find((b) => b.status === 'Active') ||
        availableBanks[0]
      if (nonCash) {
        setBankAccountId(nonCash.id)
        setBankName(nonCash.bank_name || nonCash.account_name || '')
        setAccountName(nonCash.account_name || '')
      }
    }
  }

  const handleQuickAddVendor = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!quickVendorName.trim()) {
      toast.error('Vendor Name is required')
      return
    }

    setIsAddingVendor(true)
    try {
      const res = await createVendorAction({
        name: quickVendorName.trim(),
        gstin: quickVendorGstin.trim() || undefined,
        pan: quickVendorPan.trim() || undefined,
      })
      if (res.success && res.data) {
        toast.success(`Vendor "${res.data.name}" added successfully!`)
        setVendorsList((prev) => [res.data!, ...prev])
        setVendorId(res.data.id)
        setMerchant(res.data.name)
        setIsQuickAddVendorOpen(false)
        setQuickVendorName('')
        setQuickVendorGstin('')
        setQuickVendorPan('')
      } else {
        toast.error(res.error || 'Failed to add vendor')
      }
    } catch {
      toast.error('An unexpected error occurred while adding vendor.')
    } finally {
      setIsAddingVendor(false)
    }
  }

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const numAmount = parseFloat(amount)
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error('Please enter a valid amount greater than 0.')
      return
    }

    if (!merchant.trim()) {
      toast.error('Please enter or select a vendor / payee name.')
      return
    }

    if (!expenseDate) {
      toast.error('Please select an expense date.')
      return
    }

    if (expenseScope !== 'IN_HOUSE_OVERHEAD' && !projectId) {
      toast.error('Project is required for Project Direct or Client Billable expenses.')
      return
    }

    // Auto-fill and resolve payment details based on selected payment method
    let refToUse = paymentReference.trim()
    const activeBank =
      availableBanks.find((b) => b.id === bankAccountId) ||
      availableBanks.find((b) => b.status === 'Active' && b.account_type !== 'Cash') ||
      availableBanks.find((b) => b.status === 'Active') ||
      availableBanks[0]

    let bankNameToUse = bankName.trim() || activeBank?.bank_name || activeBank?.account_name || ''
    let accountNameToUse = accountName.trim() || activeBank?.account_name || ''
    let bankAccountIdToUse = bankAccountId || activeBank?.id || ''

    let upiIdToUse: string | undefined = undefined
    let cardHolderToUse: string | undefined = undefined
    let cardLast4ToUse: string | undefined = undefined
    let chequeNumToUse: string | undefined = undefined

    if (paymentMethod === 'UPI') {
      upiIdToUse = upiId.trim() || `${merchant.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pay'}@okhdfcbank`
      if (!refToUse) refToUse = `UPI-${Date.now().toString().slice(-8)}`
    } else if (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') {
      cardHolderToUse = cardHolderName.trim() || merchant.trim() || 'Authorized Cardholder'
      const cleanDigits = cardLast4.replace(/\D/g, '').slice(-4)
      cardLast4ToUse = cleanDigits.length === 4 ? cleanDigits : '4021'
      if (!refToUse) refToUse = `${paymentMethod === 'Credit Card' ? 'CARD' : 'DEBIT'}-${Date.now().toString().slice(-8)}`
    } else if (paymentMethod === 'Bank Transfer') {
      if (!refToUse) refToUse = `UTR-${Date.now().toString().slice(-8)}`
    } else if (paymentMethod === 'Cheque') {
      chequeNumToUse = chequeNumber.trim() || `00${Math.floor(1000 + Math.random() * 9000)}`
      if (!refToUse) refToUse = `CHQ-${chequeNumToUse}`
    } else if (paymentMethod === 'Cash') {
      const cashAcc = availableBanks.find((b) => b.account_type === 'Cash') || availableBanks[0]
      if (cashAcc) {
        bankAccountIdToUse = cashAcc.id
        accountNameToUse = cashAcc.account_name
      }
      bankNameToUse = 'Cash In Hand'
      if (!refToUse) refToUse = `CASH-${Date.now().toString().slice(-8)}`
    }

    setLoading(true)

    try {
      const selectedProj = projectsList.find((p) => p.id === projectId)
      const resolvedProjectName = selectedProj?.name || projectName || undefined

      if (isEditing && expenseToEdit) {
        const res = await updateExpenseAction({
          id: expenseToEdit.id,
          vendor_payee: merchant.trim(),
          vendor_id: vendorId || undefined,
          cost_center_id: costCenterId || undefined,
          expense_scope: expenseScope,
          project_id: expenseScope === 'IN_HOUSE_OVERHEAD' ? null : (projectId || null),
          project_name: expenseScope === 'IN_HOUSE_OVERHEAD' ? null : resolvedProjectName,
          amount: numAmount,
          expense_date: expenseDate,
          category,
          invoice_number: invoiceNumber.trim() || undefined,
          campaign_project: resolvedProjectName || projectDetails.trim() || undefined,
          description: projectDetails.trim() || undefined,
          status,
          paid_amount: status === 'Paid' ? numAmount : 0,
          payment_method: paymentMethod,
          payment_reference: refToUse,
          payment_date: expenseDate,
          bank_account_id: bankAccountIdToUse,
          bank_name: (paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque') ? bankNameToUse : (paymentMethod === 'Cash' ? 'Cash In Hand' : bankNameToUse),
          account_name: accountNameToUse,
          upi_id: paymentMethod === 'UPI' ? upiIdToUse : undefined,
          card_holder_name: (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? cardHolderToUse : undefined,
          card_last4: (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? cardLast4ToUse : undefined,
          cheque_number: paymentMethod === 'Cheque' ? chequeNumToUse : undefined,
          cheque_date: paymentMethod === 'Cheque' ? (chequeDate || expenseDate) : undefined,
          cheque_status: paymentMethod === 'Cheque' ? (chequeStatus || (status === 'Paid' ? 'Cleared' : 'Pending')) : undefined,
        })

        if (res.success) {
          toast.success('Expense entry updated successfully!')
          onSuccess(res.data)
          onClose()
        } else {
          toast.error(res.error || 'Failed to update expense entry.')
        }
      } else {
        const res = await createExpenseAction({
          vendor_payee: merchant.trim(),
          vendor_id: vendorId || undefined,
          cost_center_id: costCenterId || undefined,
          expense_scope: expenseScope,
          project_id: expenseScope === 'IN_HOUSE_OVERHEAD' ? undefined : (projectId || undefined),
          project_name: expenseScope === 'IN_HOUSE_OVERHEAD' ? undefined : resolvedProjectName,
          amount: numAmount,
          expense_date: expenseDate,
          category,
          invoice_number: invoiceNumber.trim() || undefined,
          campaign_project: resolvedProjectName || projectDetails.trim() || undefined,
          description: projectDetails.trim() || undefined,
          status,
          payment_method: paymentMethod,
          payment_reference: refToUse,
          payment_date: expenseDate,
          bank_account_id: bankAccountIdToUse,
          bank_name: (paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque') ? bankNameToUse : (paymentMethod === 'Cash' ? 'Cash In Hand' : bankNameToUse),
          account_name: accountNameToUse,
          upi_id: paymentMethod === 'UPI' ? upiIdToUse : undefined,
          card_holder_name: (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? cardHolderToUse : undefined,
          card_last4: (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? cardLast4ToUse : undefined,
          cheque_number: paymentMethod === 'Cheque' ? chequeNumToUse : undefined,
          cheque_date: paymentMethod === 'Cheque' ? (chequeDate || expenseDate) : undefined,
          cheque_status: paymentMethod === 'Cheque' ? (chequeStatus || (status === 'Paid' ? 'Cleared' : 'Pending')) : undefined,
          tax_type: 'No Tax',
          paid_amount: status === 'Paid' ? numAmount : 0,
        })

        if (res.success) {
          toast.success('Expense entry saved successfully!')
          onSuccess(res.data)
          onClose()
        } else {
          toast.error(res.error || 'Failed to record expense.')
        }
      }
    } catch (err: any) {
      toast.error(err.message || 'An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-4xl lg:max-w-5xl max-h-[calc(100dvh-2rem)] overflow-y-auto bg-card border border-border text-card-foreground rounded-2xl shadow-2xl p-5 sm:p-7 relative animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-700/80 flex items-center justify-center text-white shrink-0 shadow-xs">
              <ArrowUpRight className="w-4 h-4 text-red-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                {isEditing ? 'Edit Expense Entry' : 'Record Expense Entry'}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {isEditing ? 'Modify expense entry details, project attribution, and settlement' : 'Record business expenditure, project cost, or internal operating overhead'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className={cn(
                'text-xs font-semibold px-2.5 py-0.5 rounded-full border',
                status === 'Pending'
                  ? 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              )}
            >
              {status === 'Pending' ? '● Pending' : '● Paid'}
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              className="rounded-md text-muted-foreground hover:text-foreground"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Scope Selector Ribbon */}
        <div className="pt-3 pb-1">
          <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
            Expense Allocation Scope <span className="text-destructive">*</span>
          </Label>
          <div className="grid grid-cols-3 gap-2 p-1 bg-muted/40 border border-border rounded-xl">
            <button
              type="button"
              onClick={() => {
                setExpenseScope('IN_HOUSE_OVERHEAD')
                setProjectId('')
              }}
              className={cn(
                'py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
                expenseScope === 'IN_HOUSE_OVERHEAD'
                  ? 'bg-background text-foreground shadow-xs border border-border'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Building2 className="w-3.5 h-3.5 text-purple-500" />
              <span>In-House Overhead</span>
            </button>
            <button
              type="button"
              onClick={() => setExpenseScope('PROJECT_DIRECT')}
              className={cn(
                'py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
                expenseScope === 'PROJECT_DIRECT'
                  ? 'bg-background text-foreground shadow-xs border border-border'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Briefcase className="w-3.5 h-3.5 text-blue-500" />
              <span>Project Direct Cost</span>
            </button>
            <button
              type="button"
              onClick={() => setExpenseScope('CLIENT_BILLABLE')}
              className={cn(
                'py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
                expenseScope === 'CLIENT_BILLABLE'
                  ? 'bg-background text-foreground shadow-xs border border-border'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Receipt className="w-3.5 h-3.5 text-emerald-500" />
              <span>Client Billable (Pass-Through)</span>
            </button>
          </div>
        </div>

        {/* Budget Alert Banner */}
        {budgetAlert && (
          <div
            className={cn(
              'mt-2 p-3 rounded-xl border flex items-start gap-2.5 text-xs',
              budgetAlert.level === 'critical'
                ? 'bg-destructive/10 border-destructive/30 text-destructive'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
            )}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">
                {budgetAlert.level === 'critical' ? 'Critical Over-Budget Alert: ' : 'Budget Utilization Warning: '}
              </span>
              <span>{budgetAlert.message}</span>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 pt-3">
          {/* Row 1: Core Transaction Fields (4-column horizontal grid) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* Amount */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Amount (₹) <span className="text-destructive">*</span>
              </Label>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-muted-foreground font-medium text-xs select-none">
                  ₹
                </span>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="pl-7 font-mono h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                  required
                />
              </div>
            </div>

            {/* Vendor / Payee Selection */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Vendor / Payee <span className="text-destructive">*</span>
                </Label>
                <button
                  type="button"
                  onClick={() => setIsQuickAddVendorOpen(true)}
                  className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-0.5 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Quick Add
                </button>
              </div>
              <Dropdown
                value={vendorId || '__CUSTOM__'}
                onChange={(val) => {
                  if (val === '__ADD_NEW__') {
                    setIsQuickAddVendorOpen(true)
                  } else if (val && val !== '__CUSTOM__') {
                    setVendorId(val)
                    const v = vendorsList.find((vnd) => vnd.id === val)
                    if (v) setMerchant(v.name)
                  } else {
                    setVendorId('')
                  }
                }}
                options={vendorDropdownOptions}
                placeholder="Select registered vendor..."
                buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg"
              />
              <Input
                type="text"
                placeholder="Or type custom payee name..."
                value={merchant}
                onChange={(e) => {
                  setMerchant(e.target.value)
                  const matched = vendorsList.find((v) => v.name.toLowerCase() === e.target.value.toLowerCase().trim())
                  if (matched) setVendorId(matched.id)
                  else setVendorId('')
                }}
                className="h-8 text-xs rounded-md bg-background border-border dark:border-input dark:bg-input/30 mt-1"
                required
              />
            </div>

            {/* Expense Category */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Category
              </Label>
              <Dropdown
                value={category}
                onChange={(val) => setCategory(val === 'None' ? '' : val)}
                options={[
                  { value: 'None', label: 'None (Optional)' },
                  ...EXPENSE_CATEGORIES_LIST.map((cat) => ({ value: cat, label: cat })),
                ]}
                placeholder="Select category (optional)..."
                buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg"
              />
            </div>

            {/* Expense Date */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Expense Date <span className="text-destructive">*</span>
              </Label>
              <DatePicker
                value={expenseDate}
                onChange={(d) => setExpenseDate(d || getTodayISO())}
                placeholder="Select date"
                className="w-full h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30 justify-start"
              />
            </div>
          </div>

          {/* Row 2: Scope-Driven Attribution (Project vs Cost Center) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 p-3.5 bg-muted/20 border border-border rounded-xl">
            {/* Conditional Project Selector */}
            {expenseScope !== 'IN_HOUSE_OVERHEAD' ? (
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Target Project <span className="text-destructive">*</span>
                </Label>
                <Dropdown
                  value={projectId}
                  onChange={(val) => {
                    setProjectId(val)
                    const p = projectsList.find((prj) => prj.id === val)
                    setProjectName(p?.name || '')
                  }}
                  options={projectDropdownOptions}
                  placeholder="Select associated project..."
                  buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg font-medium"
                />
                {projectSummary && projectSummary.allocated_budget > 0 && (
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-0.5">
                    <span>Allocated: {formatCurrency(projectSummary.allocated_budget, 0)}</span>
                    <span>Actual Spent: {formatCurrency(projectSummary.total_expenses, 0)}</span>
                    <span className="font-semibold text-foreground">Rem: {formatCurrency(projectSummary.budget_remaining, 0)}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Internal Department / Cost Center
                </Label>
                <Dropdown
                  value={costCenterId}
                  onChange={(val) => setCostCenterId(val)}
                  options={costCenterDropdownOptions}
                  placeholder="Select cost center..."
                  buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg"
                />
              </div>
            )}

            {/* Vendor Invoice / Bill # & Memo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Vendor Bill / Invoice #
                </Label>
                <Input
                  type="text"
                  placeholder="e.g. INV-88492 / BILL-102"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Memo / Reference Details
                </Label>
                <Input
                  type="text"
                  placeholder="e.g. AWS Production EC2 Cluster"
                  value={projectDetails}
                  onChange={(e) => setProjectDetails(e.target.value)}
                  className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                />
              </div>
            </div>
          </div>

          {/* Row 3: Settlement Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* Payment Method */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Payment Via
              </Label>
              <Dropdown
                value={paymentMethod}
                onChange={(val) => handleSelectPaymentMethod(val as PaymentMethod)}
                options={PAYMENT_METHODS.map((method) => ({ value: method, label: method }))}
                placeholder="Select payment method..."
                buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg"
              />
            </div>

            {/* Account / Ledger */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Account / Ledger
              </Label>
              <Dropdown
                value={bankAccountId}
                onChange={(val) => {
                  setBankAccountId(val)
                  const b = availableBanks.find((acc) => acc.id === val)
                  if (b) {
                    setBankName(b.bank_name || b.account_name)
                    setAccountName(b.account_name)
                  }
                }}
                options={paymentMethod === 'Cash' ? cashAccountOptions : bankAccountOptions}
                placeholder="Select bank account..."
                buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg"
              />
            </div>

            {/* Settlement Status */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Payment Status
              </Label>
              <Dropdown
                value={status}
                onChange={(val) => setStatus(val as 'Paid' | 'Pending')}
                options={[
                  { value: 'Paid', label: 'Paid' },
                  { value: 'Pending', label: 'Pending' },
                ]}
                placeholder="Select status..."
                buttonClassName={cn(
                  'w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg font-semibold',
                  status === 'Pending' ? 'text-red-500' : 'text-emerald-500'
                )}
              />
            </div>
          </div>

          {/* Dynamic Method-Specific Payment Fields */}
          {paymentMethod === 'Bank Transfer' && (
            <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Building2 className="w-3.5 h-3.5 text-primary" />
                <span>Bank Transfer Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    BANK ACCOUNT
                  </Label>
                  <Dropdown
                    value={bankAccountId}
                    onChange={(val) => {
                      setBankAccountId(val)
                      const b = availableBanks.find((acc) => acc.id === val)
                      if (b) {
                        setBankName(b.bank_name || b.account_name)
                        setAccountName(b.account_name)
                      }
                    }}
                    options={bankAccountOptions}
                    placeholder="Select bank account..."
                    buttonClassName="h-9 text-xs bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    TRANSACTION / UTR NO.
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. UTR-HDFC9821734"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {paymentMethod === 'UPI' && (
            <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Smartphone className="w-3.5 h-3.5 text-primary" />
                <span>UPI Payment Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    UPI VPA / ID
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. merchant@okhdfcbank"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    UPI TRANSACTION REF
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. UPI-9923849182"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {(paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') && (
            <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <CreditCard className="w-3.5 h-3.5 text-primary" />
                <span>Card Transaction Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    CARDHOLDER NAME
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. TripleS Operations"
                    value={cardHolderName}
                    onChange={(e) => setCardHolderName(e.target.value)}
                    className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    LAST 4 DIGITS
                  </Label>
                  <Input
                    type="text"
                    maxLength={4}
                    placeholder="e.g. 4021"
                    value={cardLast4}
                    onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {paymentMethod === 'Cheque' && (
            <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Receipt className="w-3.5 h-3.5 text-primary" />
                <span>Cheque Clearing Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    CHEQUE NUMBER
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. 004921"
                    value={chequeNumber}
                    onChange={(e) => setChequeNumber(e.target.value)}
                    className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    CHEQUE DATE
                  </Label>
                  <DatePicker
                    value={chequeDate}
                    onChange={(d) => setChequeDate(d || getTodayISO())}
                    placeholder="Cheque date"
                    className="w-full h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 justify-start"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    STATUS
                  </Label>
                  <Dropdown
                    value={chequeStatus}
                    onChange={(val) => setChequeStatus(val as ChequeStatus)}
                    options={CHEQUE_STATUSES.map((st) => ({ value: st, label: st }))}
                    placeholder="Status"
                    buttonClassName="h-9 text-xs bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={loading}
              className="h-10 px-4 text-xs font-semibold rounded-lg"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={loading}
              className="h-10 px-6 text-xs font-bold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {loading ? 'Saving...' : isEditing ? 'Update Expense' : 'Save Expense'}
            </Button>
          </div>
        </form>

        {/* Quick Add Vendor Modal */}
        {isQuickAddVendorOpen && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <div className="w-full max-w-md bg-card border border-border p-5 rounded-2xl shadow-xl space-y-4 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between pb-2 border-b border-border/60">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-primary" />
                  <h3 className="text-sm font-bold text-foreground">Add New Vendor</h3>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setIsQuickAddVendorOpen(false)}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>

              <form onSubmit={handleQuickAddVendor} className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-foreground">
                    Vendor Business Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. DigitalOcean India Ltd"
                    value={quickVendorName}
                    onChange={(e) => setQuickVendorName(e.target.value)}
                    required
                    className="h-9 text-xs"
                    autoFocus
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-foreground">GSTIN (Optional)</Label>
                  <Input
                    type="text"
                    placeholder="e.g. 07AAAAA0000A1Z5"
                    value={quickVendorGstin}
                    onChange={(e) => setQuickVendorGstin(e.target.value.toUpperCase())}
                    className="h-9 text-xs font-mono uppercase"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-foreground">PAN (Optional)</Label>
                  <Input
                    type="text"
                    placeholder="e.g. AAAAA0000A"
                    value={quickVendorPan}
                    onChange={(e) => setQuickVendorPan(e.target.value.toUpperCase())}
                    className="h-9 text-xs font-mono uppercase"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsQuickAddVendorOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={isAddingVendor}>
                    {isAddingVendor ? 'Saving...' : 'Add Vendor'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
