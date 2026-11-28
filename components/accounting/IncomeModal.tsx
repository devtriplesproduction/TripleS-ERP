'use client'

import { useState, useEffect, useMemo } from 'react'
import {
  X,
  Building2,
  DollarSign,
  Receipt,
  CreditCard,
  Smartphone,
  ArrowDownLeft,
  Briefcase,
  Layers,
  Sparkles,
  AlertCircle,
} from 'lucide-react'
import {
  IncomeRecord,
  BankAccount,
  PaymentMethod,
  PAYMENT_METHODS,
  ChequeStatus,
  CHEQUE_STATUSES,
  IncomeScope,
  IncomeNature,
  IN_HOUSE_INCOME_CATEGORIES,
} from '@/types/accounting'
import { createIncomeAction, updateIncomeAction } from '@/lib/actions/accounting'
import { getInvoices } from '@/lib/actions/accounting-documents'
import { getProjects } from '@/lib/actions/projects'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Dropdown } from '@/components/ui/Dropdown'
import { DatePicker } from '@/components/ui/date-picker'
import { cn } from '@/lib/utils'
import { getTodayIST } from '@/lib/utils/date'
import { toast } from 'sonner'

export const SERVICE_CATEGORIES = [
  'Software Development',
  'Digital Marketing',
  'Hosting & Website Maintaince',
  'SEO Services',
  'Social Media Marketing',
  'Google Ads / PPC',
  'Meta Ads Management',
  'Content Marketing',
  'Graphic Design',
  'Video / Creative Services',
  'Consulting',
  'Retainer Services',
  'Other Income',
] as const

const FALLBACK_BANK_ACCOUNTS: BankAccount[] = []

interface IncomeModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (updated?: IncomeRecord) => void
  incomeToEdit?: IncomeRecord | null
  bankAccounts?: BankAccount[]
  existingClients?: { id: string; name: string }[]
  initialProjectId?: string
}

export function IncomeModal({
  isOpen,
  onClose,
  onSuccess,
  incomeToEdit,
  bankAccounts = [],
  existingClients = [],
  initialProjectId,
}: IncomeModalProps) {
  const isEditing = !!incomeToEdit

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
  const [incomeScope, setIncomeScope] = useState<IncomeScope>('PROJECT_SERVICE')
  const [incomeNature, setIncomeNature] = useState<IncomeNature>('OPERATING')
  const [projectId, setProjectId] = useState<string>('')
  const [projectName, setProjectName] = useState<string>('')

  // Form State
  const [clientName, setClientName] = useState('')
  const [clientId, setClientId] = useState<string | null>(null)
  const [isCustomClient, setIsCustomClient] = useState(true)
  const [customClientInput, setCustomClientInput] = useState('')
  const [isCustomCategory, setIsCustomCategory] = useState(false)
  const [customCategoryInput, setCustomCategoryInput] = useState('')
  const [amount, setAmount] = useState('')
  const [incomeDate, setIncomeDate] = useState('')
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [projectDetails, setProjectDetails] = useState('')
  const [serviceCategory, setServiceCategory] = useState('')
  const [status, setStatus] = useState<'Pending' | 'Received'>('Pending')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer')
  const [outstandingInvoices, setOutstandingInvoices] = useState<Array<{ id: string; invoice_number: string; amount_due: number }>>([])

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
  const [projectsList, setProjectsList] = useState<Array<{ id: string; name: string; clientId?: string; clientName?: string; status: string }>>([])

  // UI State
  const [loading, setLoading] = useState(false)

  const mergedClients = useMemo(() => {
    return existingClients
  }, [existingClients])

  const clientOptions = useMemo(() => {
    return [
      ...mergedClients.map((c) => ({ value: c.name, label: c.name })),
      { value: '__CUSTOM__', label: '+ Type custom client / source...' },
    ]
  }, [mergedClients])

  const getTodayISO = () => getTodayIST()

  // Fetch projects on mount / open
  useEffect(() => {
    if (!isOpen) return
    async function loadProjects() {
      try {
        const res = await getProjects()
        if (res.success && res.data) {
          const mapped = res.data.map((p) => {
            const cObj = (p as any).clients
            return {
              id: p.id,
              name: p.name,
              clientId: cObj?.id || (p as any).client_id || undefined,
              clientName: cObj?.name || (p as any).client_name || undefined,
              status: p.status,
            }
          })
          setProjectsList(mapped)
        }
      } catch (err) {
        console.error('[IncomeModal] Error loading projects:', err)
      }
    }
    loadProjects()
  }, [isOpen])

  // Check for outstanding client invoices whenever client or isOpen changes
  useEffect(() => {
    if (!isOpen) return
    const activeClient = isCustomClient ? customClientInput : clientName
    if (!activeClient) {
      setOutstandingInvoices([])
      return
    }

    async function checkInvoices() {
      try {
        const res = await getInvoices()
        if (res.success && res.data) {
          const matching = res.data.filter((inv) => {
            const matchesClient = (inv.client_name || '').toLowerCase() === activeClient.toLowerCase()
            const hasDue = (inv.amount_due || 0) > 0
            const isLive = inv.status !== 'CANCELLED' && inv.status !== 'DRAFT' && inv.status !== 'PAID'
            return matchesClient && hasDue && isLive
          })
          setOutstandingInvoices(
            matching.map((inv) => ({
              id: inv.id,
              invoice_number: inv.invoice_number,
              amount_due: inv.amount_due,
            }))
          )
        }
      } catch (err) {
        console.warn('[IncomeModal] Could not check client invoices:', err)
      }
    }

    checkInvoices()
  }, [isOpen, clientName, customClientInput, isCustomClient])

  // Populate or reset form
  useEffect(() => {
    if (incomeToEdit) {
      const scope = incomeToEdit.income_scope || (incomeToEdit.project_id ? 'PROJECT_SERVICE' : 'RETAINER')
      setIncomeScope(scope)
      setIncomeNature(incomeToEdit.income_nature || (scope === 'IN_HOUSE_OTHER' ? 'NON_OPERATING' : 'OPERATING'))
      setProjectId(incomeToEdit.project_id || '')
      setProjectName(incomeToEdit.project_name || '')

      const cName = incomeToEdit.customer_name || ''
      setClientName(cName)
      setClientId(incomeToEdit.client_id || null)
      const matched = mergedClients.some((c) => c.name.toLowerCase() === cName.toLowerCase())
      setIsCustomClient(!matched && !!cName)
      setCustomClientInput(cName)
      setAmount(incomeToEdit.amount ? String(incomeToEdit.amount) : '')
      setIncomeDate(incomeToEdit.income_date ? incomeToEdit.income_date.substring(0, 10) : getTodayISO())
      setInvoiceNumber(incomeToEdit.invoice_number || '')
      setProjectDetails(incomeToEdit.campaign_project || incomeToEdit.description || '')

      const catName = incomeToEdit.category || (scope === 'IN_HOUSE_OTHER' ? 'Interest Income' : 'Software Development')
      const isKnown = (SERVICE_CATEGORIES as readonly string[]).includes(catName) || (IN_HOUSE_INCOME_CATEGORIES as readonly string[]).includes(catName)
      setIsCustomCategory(!isKnown && !!catName)
      setCustomCategoryInput(catName)
      setServiceCategory(catName)
      setStatus(incomeToEdit.status === 'Received' ? 'Received' : 'Pending')
      setPaymentMethod(incomeToEdit.payment_method || 'Bank Transfer')

      setBankAccountId(incomeToEdit.bank_account_id || defaultBank?.id || '')
      setBankName(incomeToEdit.bank_name || defaultBank?.bank_name || '')
      setAccountName(incomeToEdit.account_name || defaultBank?.account_name || '')
      setPaymentReference(incomeToEdit.payment_reference || '')
      setUpiId(incomeToEdit.upi_id || '')
      setCardHolderName(incomeToEdit.card_holder_name || '')
      setCardLast4(incomeToEdit.card_last4 || '')
      setChequeNumber(incomeToEdit.cheque_number || '')
      setChequeDate(incomeToEdit.cheque_date ? incomeToEdit.cheque_date.substring(0, 10) : getTodayISO())
      setChequeStatus(incomeToEdit.cheque_status || 'Pending')
    } else {
      const scope = initialProjectId ? 'PROJECT_SERVICE' : 'PROJECT_SERVICE'
      setIncomeScope(scope)
      setIncomeNature('OPERATING')
      setProjectId(initialProjectId || '')
      setProjectName('')
      setClientName('')
      setClientId(null)
      setIsCustomClient(true)
      setCustomClientInput('')
      setIsCustomCategory(false)
      setCustomCategoryInput('')
      setAmount('')
      setIncomeDate(getTodayISO())
      setInvoiceNumber('')
      setProjectDetails('')
      setServiceCategory('Software Development')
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
  }, [incomeToEdit, isOpen, defaultBank, mergedClients, initialProjectId])

  // When initialProjectId is passed, preselect project and autofill client
  useEffect(() => {
    if (initialProjectId && projectsList.length > 0) {
      const found = projectsList.find((p) => p.id === initialProjectId)
      if (found) {
        setProjectId(found.id)
        setProjectName(found.name)
        if (found.clientName) {
          setClientName(found.clientName)
          setCustomClientInput(found.clientName)
          setClientId(found.clientId || null)
          setIsCustomClient(false)
        }
      }
    }
  }, [initialProjectId, projectsList])

  const projectDropdownOptions = useMemo(() => {
    return [
      { value: '', label: 'Select Project...' },
      ...projectsList.map((p) => ({
        value: p.id,
        label: `${p.name}${p.clientName ? ' (' + p.clientName + ')' : ''}`,
      })),
    ]
  }, [projectsList])

  const categoryOptions = useMemo(() => {
    if (incomeScope === 'IN_HOUSE_OTHER') {
      return [
        ...IN_HOUSE_INCOME_CATEGORIES.map((cat) => ({ value: cat, label: cat })),
        { value: '__CUSTOM_CAT__', label: '+ Other (Type custom in-house income)' },
      ]
    }
    return [
      ...SERVICE_CATEGORIES.map((cat) => ({ value: cat, label: cat })),
      { value: '__CUSTOM_CAT__', label: '+ Other (Type custom category)' },
    ]
  }, [incomeScope])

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

  const handleScopeChange = (newScope: IncomeScope) => {
    setIncomeScope(newScope)
    if (newScope === 'IN_HOUSE_OTHER') {
      setIncomeNature('NON_OPERATING')
      setProjectId('')
      setProjectName('')
      if (!clientName) {
        setClientName('In-House / Non-Client')
        setCustomClientInput('In-House / Non-Client')
      }
      setServiceCategory('Interest Income')
    } else {
      setIncomeNature('OPERATING')
      if (clientName === 'In-House / Non-Client') {
        setClientName('')
        setCustomClientInput('')
      }
      setServiceCategory('Software Development')
    }
  }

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

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const rawClient = isCustomClient ? customClientInput.trim() : clientName.trim()
    const finalClient = incomeScope === 'IN_HOUSE_OTHER' ? (rawClient || 'In-House / Non-Client') : rawClient

    if (incomeScope !== 'IN_HOUSE_OTHER' && !finalClient) {
      toast.error('Client Name is required for project service and retainer income.')
      return
    }

    if (incomeScope === 'PROJECT_SERVICE' && !projectId) {
      toast.error('Project is required for project service income.')
      return
    }

    const numAmount = parseFloat(amount)
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error('Please enter a valid amount greater than 0.')
      return
    }

    const finalCategory = isCustomCategory ? customCategoryInput.trim() : serviceCategory.trim()
    if (!finalCategory) {
      toast.error('Please select or enter an income category.')
      return
    }

    if (!incomeDate) {
      toast.error('Please select an income date.')
      return
    }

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
      upiIdToUse = upiId.trim() || `${finalClient.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pay'}@okhdfcbank`
      if (!refToUse) refToUse = `UPI-${Date.now().toString().slice(-8)}`
    } else if (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') {
      cardHolderToUse = cardHolderName.trim() || finalClient || 'Authorized Cardholder'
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

      if (isEditing && incomeToEdit) {
        const res = await updateIncomeAction({
          id: incomeToEdit.id,
          customer_name: finalClient,
          client_id: clientId || undefined,
          income_scope: incomeScope,
          income_nature: incomeNature,
          project_id: incomeScope === 'IN_HOUSE_OTHER' ? null : (projectId || null),
          project_name: incomeScope === 'IN_HOUSE_OTHER' ? null : resolvedProjectName,
          amount: numAmount,
          income_date: incomeDate,
          category: finalCategory,
          invoice_number: invoiceNumber.trim() || undefined,
          campaign_project: resolvedProjectName || projectDetails.trim() || undefined,
          description: projectDetails.trim() || undefined,
          status,
          received_amount: status === 'Received' ? numAmount : 0,
          payment_method: paymentMethod,
          payment_reference: refToUse,
          payment_date: incomeDate,
          bank_account_id: bankAccountIdToUse,
          bank_name: (paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque') ? bankNameToUse : (paymentMethod === 'Cash' ? 'Cash In Hand' : bankNameToUse),
          account_name: accountNameToUse,
          upi_id: paymentMethod === 'UPI' ? upiIdToUse : undefined,
          card_holder_name: (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? cardHolderToUse : undefined,
          card_last4: (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? cardLast4ToUse : undefined,
          cheque_number: paymentMethod === 'Cheque' ? chequeNumToUse : undefined,
          cheque_date: paymentMethod === 'Cheque' ? (chequeDate || incomeDate) : undefined,
          cheque_status: paymentMethod === 'Cheque' ? (chequeStatus || (status === 'Received' ? 'Cleared' : 'Pending')) : undefined,
        })

        if (res.success) {
          toast.success('Income entry updated successfully!')
          onSuccess(res.data)
          onClose()
        } else {
          toast.error(res.error || 'Failed to update income entry.')
        }
      } else {
        const res = await createIncomeAction({
          customer_name: finalClient,
          client_id: clientId || undefined,
          income_scope: incomeScope,
          income_nature: incomeNature,
          project_id: incomeScope === 'IN_HOUSE_OTHER' ? undefined : (projectId || undefined),
          project_name: incomeScope === 'IN_HOUSE_OTHER' ? undefined : resolvedProjectName,
          amount: numAmount,
          income_date: incomeDate,
          category: finalCategory,
          invoice_number: invoiceNumber.trim() || undefined,
          campaign_project: resolvedProjectName || projectDetails.trim() || undefined,
          description: projectDetails.trim() || undefined,
          status,
          payment_method: paymentMethod,
          payment_reference: refToUse,
          payment_date: incomeDate,
          bank_account_id: bankAccountIdToUse,
          bank_name: (paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque') ? bankNameToUse : (paymentMethod === 'Cash' ? 'Cash In Hand' : bankNameToUse),
          account_name: accountNameToUse,
          upi_id: paymentMethod === 'UPI' ? upiIdToUse : undefined,
          card_holder_name: (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? cardHolderToUse : undefined,
          card_last4: (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') ? cardLast4ToUse : undefined,
          cheque_number: paymentMethod === 'Cheque' ? chequeNumToUse : undefined,
          cheque_date: paymentMethod === 'Cheque' ? (chequeDate || incomeDate) : undefined,
          cheque_status: paymentMethod === 'Cheque' ? (chequeStatus || (status === 'Received' ? 'Cleared' : 'Pending')) : undefined,
          tax_type: 'No Tax',
          received_amount: status === 'Received' ? numAmount : 0,
        })

        if (res.success) {
          toast.success('Income entry recorded successfully!')
          onSuccess(res.data)
          onClose()
        } else {
          toast.error(res.error || 'Failed to record income entry.')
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
              <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                {isEditing ? 'Edit Income Entry' : 'Record Income Entry'}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {isEditing ? 'Modify client payment or non-operating revenue inflow' : 'Record client billing, project revenue, or in-house non-operating income'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className={cn(
                'text-xs font-semibold px-2.5 py-0.5 rounded-full border',
                status === 'Pending'
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              )}
            >
              {status === 'Pending' ? '● Pending' : '● Received'}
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
            Income Nature & Attribution Scope <span className="text-destructive">*</span>
          </Label>
          <div className="grid grid-cols-3 gap-2 p-1 bg-muted/40 border border-border rounded-xl">
            <button
              type="button"
              onClick={() => handleScopeChange('PROJECT_SERVICE')}
              className={cn(
                'py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
                incomeScope === 'PROJECT_SERVICE'
                  ? 'bg-background text-foreground shadow-xs border border-border'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Briefcase className="w-3.5 h-3.5 text-blue-500" />
              <span>Project Service Income</span>
            </button>
            <button
              type="button"
              onClick={() => handleScopeChange('RETAINER')}
              className={cn(
                'py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
                incomeScope === 'RETAINER'
                  ? 'bg-background text-foreground shadow-xs border border-border'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Receipt className="w-3.5 h-3.5 text-indigo-500" />
              <span>Client Retainer Income</span>
            </button>
            <button
              type="button"
              onClick={() => handleScopeChange('IN_HOUSE_OTHER')}
              className={cn(
                'py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
                incomeScope === 'IN_HOUSE_OTHER'
                  ? 'bg-background text-foreground shadow-xs border border-border'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>In-House / Non-Operating</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 pt-3">
          {/* Row 1: Core Transaction Fields */}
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

            {/* Client Name / Revenue Source */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {incomeScope === 'IN_HOUSE_OTHER' ? 'Revenue Source' : 'Client Name'}{' '}
                  {incomeScope !== 'IN_HOUSE_OTHER' && <span className="text-destructive">*</span>}
                </Label>
                {incomeScope !== 'IN_HOUSE_OTHER' && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isCustomClient
                      setIsCustomClient(next)
                      if (next) {
                        setCustomClientInput(clientName)
                      } else {
                        const found = mergedClients.find((c) => c.name.toLowerCase() === customClientInput.toLowerCase().trim())
                        setClientName(found ? found.name : '')
                        setClientId(found?.id && !found.id.startsWith('c') ? found.id : null)
                      }
                    }}
                    className="text-[11px] font-medium text-emerald-500 hover:text-emerald-400 hover:underline cursor-pointer transition-colors"
                  >
                    {isCustomClient ? 'Select client →' : '+ Custom Entry'}
                  </button>
                )}
              </div>

              {incomeScope === 'IN_HOUSE_OTHER' ? (
                <Input
                  type="text"
                  placeholder="e.g. Bank Interest, Income Tax Refund, Asset Scrap"
                  value={customClientInput}
                  onChange={(e) => {
                    setCustomClientInput(e.target.value)
                    setClientName(e.target.value)
                  }}
                  className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                />
              ) : isCustomClient ? (
                <Input
                  type="text"
                  list="existing-clients-datalist"
                  placeholder="e.g. Acme Corp, Mobile App Client..."
                  value={customClientInput}
                  onChange={(e) => {
                    setCustomClientInput(e.target.value)
                    setClientName(e.target.value)
                    const match = mergedClients.find((c) => c.name.toLowerCase() === e.target.value.toLowerCase().trim())
                    setClientId(match && !match.id.startsWith('c') ? match.id : null)
                  }}
                  className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                  required
                />
              ) : (
                <Dropdown
                  value={clientName}
                  onChange={(val) => {
                    if (val === '__CUSTOM__') {
                      setIsCustomClient(true)
                      setCustomClientInput('')
                      setClientName('')
                      setClientId(null)
                    } else {
                      setIsCustomClient(false)
                      setClientName(val)
                      setCustomClientInput(val)
                      const found = mergedClients.find((c) => c.name === val)
                      setClientId(found?.id && !found.id.startsWith('c') ? found.id : null)
                    }
                  }}
                  options={clientOptions}
                  placeholder="Select client..."
                  buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg"
                />
              )}
            </div>

            {/* Outstanding Invoices Nudge */}
            {outstandingInvoices.length > 0 && (
              <div className="sm:col-span-2 p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-700 dark:text-amber-400 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <div className="flex-1">
                  <span className="font-semibold">Notice: This client has outstanding unpaid invoices ({outstandingInvoices.length}): </span>
                  {outstandingInvoices.slice(0, 3).map((inv) => `${inv.invoice_number} (₹${inv.amount_due})`).join(', ')}
                  {outstandingInvoices.length > 3 ? ` and ${outstandingInvoices.length - 3} more` : ''}.
                  <div className="mt-1">
                    To eliminate double-counting and auto-reduce Accounts Receivable, record this payment in{' '}
                    <a href="/accounting/receipts" className="font-bold underline text-amber-800 dark:text-amber-300 hover:opacity-80">
                      Receipts & Settlements →
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* Income Category */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Category <span className="text-destructive">*</span>
                </Label>
                <button
                  type="button"
                  onClick={() => {
                    const next = !isCustomCategory
                    setIsCustomCategory(next)
                    if (next) setCustomCategoryInput(serviceCategory)
                  }}
                  className="text-[11px] font-medium text-emerald-500 hover:text-emerald-400 hover:underline cursor-pointer transition-colors"
                >
                  {isCustomCategory ? 'Select from list →' : '+ Custom'}
                </button>
              </div>

              {isCustomCategory ? (
                <Input
                  type="text"
                  placeholder="Type custom category..."
                  value={customCategoryInput}
                  onChange={(e) => {
                    setCustomCategoryInput(e.target.value)
                    setServiceCategory(e.target.value)
                  }}
                  className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                  required
                />
              ) : (
                <Dropdown
                  value={serviceCategory}
                  onChange={(val) => {
                    if (val === '__CUSTOM_CAT__') {
                      setIsCustomCategory(true)
                      setCustomCategoryInput('')
                      setServiceCategory('')
                    } else {
                      setIsCustomCategory(false)
                      setServiceCategory(val)
                      setCustomCategoryInput(val)
                    }
                  }}
                  options={categoryOptions}
                  placeholder="Select category..."
                  buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg"
                />
              )}
            </div>

            {/* Outstanding Invoices Nudge */}
            {outstandingInvoices.length > 0 && (
              <div className="sm:col-span-2 p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-700 dark:text-amber-400 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <div className="flex-1">
                  <span className="font-semibold">Notice: This client has outstanding unpaid invoices ({outstandingInvoices.length}): </span>
                  {outstandingInvoices.slice(0, 3).map((inv) => `${inv.invoice_number} (₹${inv.amount_due})`).join(', ')}
                  {outstandingInvoices.length > 3 ? ` and ${outstandingInvoices.length - 3} more` : ''}.
                  <div className="mt-1">
                    To eliminate double-counting and auto-reduce Accounts Receivable, record this payment in{' '}
                    <a href="/accounting/receipts" className="font-bold underline text-amber-800 dark:text-amber-300 hover:opacity-80">
                      Receipts & Settlements →
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* Income Date */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Income Date <span className="text-destructive">*</span>
              </Label>
              <DatePicker
                value={incomeDate}
                onChange={(d) => setIncomeDate(d || getTodayISO())}
                placeholder="Select date"
                className="w-full h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30 justify-start"
              />
            </div>
          </div>

          {/* Row 2: Scope-Driven Project Selector & Reference */}
          {incomeScope === 'PROJECT_SERVICE' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 p-3.5 bg-muted/20 border border-border rounded-xl">
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Associated Project <span className="text-destructive">*</span>
                </Label>
                <Dropdown
                  value={projectId}
                  onChange={(val) => {
                    setProjectId(val)
                    const p = projectsList.find((prj) => prj.id === val)
                    setProjectName(p?.name || '')
                    // Auto-fill client if present on project
                    if (p?.clientName) {
                      setClientName(p.clientName)
                      setCustomClientInput(p.clientName)
                      setClientId(p.clientId || null)
                      setIsCustomClient(false)
                    }
                  }}
                  options={projectDropdownOptions}
                  placeholder="Select project..."
                  buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg font-medium"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Milestone / Scope Notes
                </Label>
                <Input
                  type="text"
                  placeholder="e.g. Milestone 1 - Kickoff"
                  value={projectDetails}
                  onChange={(e) => setProjectDetails(e.target.value)}
                  className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Invoice # (Optional)
                </Label>
                <Input
                  type="text"
                  placeholder="e.g. INV-2026-27-0001"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Reference Details
                </Label>
                <Input
                  type="text"
                  placeholder="e.g. Monthly Retainer - SEO & Content"
                  value={projectDetails}
                  onChange={(e) => setProjectDetails(e.target.value)}
                  className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Invoice # (Optional)
                </Label>
                <Input
                  type="text"
                  placeholder="e.g. INV-2026-27-0001"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                />
              </div>
            </div>
          )}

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
                onChange={(val) => setStatus(val as 'Received' | 'Pending')}
                options={[
                  { value: 'Received', label: 'Received' },
                  { value: 'Pending', label: 'Pending' },
                ]}
                placeholder="Select status..."
                buttonClassName={cn(
                  'w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg font-semibold',
                  status === 'Pending' ? 'text-rose-500' : 'text-emerald-500'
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
                    CLIENT UPI VPA / ID
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. client@okhdfcbank"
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
                    placeholder="e.g. Authorized Payer"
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
              {loading ? 'Saving...' : isEditing ? 'Update Income' : 'Save Income'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
