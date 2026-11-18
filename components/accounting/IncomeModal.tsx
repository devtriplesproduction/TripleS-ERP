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
} from 'lucide-react'
import {
  IncomeRecord,
  BankAccount,
  PaymentMethod,
  PAYMENT_METHODS,
  ChequeStatus,
  CHEQUE_STATUSES,
} from '@/types/accounting'
import { createIncomeAction, updateIncomeAction } from '@/lib/actions/accounting'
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

const FALLBACK_BANK_ACCOUNTS: BankAccount[] = [
  {
    id: 'b1111111-1111-1111-1111-111111111111',
    account_name: 'HDFC Corporate Current',
    bank_name: 'HDFC Bank',
    account_number: '50200012345678',
    account_type: 'Current',
    status: 'Active',
    current_balance: 1420500,
    opening_balance: 500000,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'b2222222-2222-2222-2222-222222222222',
    account_name: 'Axis Bank Current Account',
    bank_name: 'Axis Bank',
    account_number: '918020045678901',
    account_type: 'Current',
    status: 'Active',
    current_balance: 875400,
    opening_balance: 250000,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'b3333333-3333-3333-3333-333333333333',
    account_name: 'Office Petty Cash',
    bank_name: 'Cash In Hand',
    account_number: 'CASH-MAIN-01',
    account_type: 'Cash',
    status: 'Active',
    current_balance: 45000,
    opening_balance: 50000,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
]

interface IncomeModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (updated?: IncomeRecord) => void
  incomeToEdit?: IncomeRecord | null
  bankAccounts?: BankAccount[]
  existingClients?: { id: string; name: string }[]
}

export function IncomeModal({
  isOpen,
  onClose,
  onSuccess,
  incomeToEdit,
  bankAccounts = [],
  existingClients = [],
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

  // Form State
  const [clientName, setClientName] = useState('')
  const [clientId, setClientId] = useState<string | null>(null)
  const [isCustomClient, setIsCustomClient] = useState(false)
  const [customClientInput, setCustomClientInput] = useState('')
  const [amount, setAmount] = useState('')
  const [incomeDate, setIncomeDate] = useState('')
  const [projectDetails, setProjectDetails] = useState('')
  const [serviceCategory, setServiceCategory] = useState('')
  const [status, setStatus] = useState<'Pending' | 'Received'>('Pending')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer')

  // Dynamic Payment Method State
  const [bankAccountId, setBankAccountId] = useState(defaultBank?.id || '')
  const [bankName, setBankName] = useState(defaultBank?.bank_name || defaultBank?.account_name || 'HDFC Bank')
  const [accountName, setAccountName] = useState(defaultBank?.account_name || 'HDFC Corporate Current')
  const [paymentReference, setPaymentReference] = useState('')
  const [upiId, setUpiId] = useState('')
  const [cardHolderName, setCardHolderName] = useState('')
  const [cardLast4, setCardLast4] = useState('')
  const [chequeNumber, setChequeNumber] = useState('')
  const [chequeDate, setChequeDate] = useState<string>(getTodayIST())
  const [chequeStatus, setChequeStatus] = useState<ChequeStatus>('Pending')

  // UI State
  const [loading, setLoading] = useState(false)

  const defaultClients = useMemo(() => [
    { id: 'c1', name: 'Malee House' },
    { id: 'c2', name: 'Constrotrait' },
    { id: 'c3', name: 'Indictrans' },
    { id: 'c4', name: 'Mukta Global Associates' },
  ], [])

  const mergedClients = useMemo(() => {
    return [
      ...defaultClients,
      ...existingClients.filter((ec) => !defaultClients.some((dc) => dc.name.toLowerCase() === ec.name.toLowerCase())),
    ]
  }, [defaultClients, existingClients])

  const clientOptions = useMemo(() => {
    return [
      ...mergedClients.map((c) => ({ value: c.name, label: c.name })),
      { value: '__CUSTOM__', label: '+ Other (Type custom client)' },
    ]
  }, [mergedClients])

  const serviceCategoryOptions = useMemo(() => {
    return SERVICE_CATEGORIES.map((cat) => ({ value: cat, label: cat }))
  }, [])

  // Default date to today formatted as YYYY-MM-DD
  const getTodayISO = () => {
    return getTodayIST()
  }

  // Populate or reset form
  useEffect(() => {
    if (incomeToEdit) {
      const cName = incomeToEdit.customer_name || ''
      setClientName(cName)
      setClientId(incomeToEdit.client_id || null)
      const matched = mergedClients.some((c) => c.name.toLowerCase() === cName.toLowerCase())
      setIsCustomClient(!matched && !!cName)
      setCustomClientInput(!matched ? cName : '')
      setAmount(incomeToEdit.amount ? String(incomeToEdit.amount) : '')
      setIncomeDate(incomeToEdit.income_date ? incomeToEdit.income_date.substring(0, 10) : getTodayISO())
      setProjectDetails(incomeToEdit.campaign_project || incomeToEdit.description || '')
      setServiceCategory(incomeToEdit.category || 'Software Development')
      setStatus(incomeToEdit.status === 'Received' ? 'Received' : 'Pending')
      setPaymentMethod(incomeToEdit.payment_method || 'Bank Transfer')

      setBankAccountId(incomeToEdit.bank_account_id || defaultBank?.id || '')
      setBankName(incomeToEdit.bank_name || defaultBank?.bank_name || 'HDFC Bank')
      setAccountName(incomeToEdit.account_name || defaultBank?.account_name || 'HDFC Corporate Current')
      setPaymentReference(incomeToEdit.payment_reference || '')
      setUpiId(incomeToEdit.upi_id || '')
      setCardHolderName(incomeToEdit.card_holder_name || '')
      setCardLast4(incomeToEdit.card_last4 || '')
      setChequeNumber(incomeToEdit.cheque_number || '')
      setChequeDate(incomeToEdit.cheque_date ? incomeToEdit.cheque_date.substring(0, 10) : getTodayISO())
      setChequeStatus(incomeToEdit.cheque_status || 'Pending')
    } else {
      setClientName('')
      setClientId(null)
      setIsCustomClient(false)
      setCustomClientInput('')
      setAmount('')
      setIncomeDate(getTodayISO())
      setProjectDetails('')
      setServiceCategory('')
      setStatus('Pending')
      setPaymentMethod('Bank Transfer')

      setBankAccountId(defaultBank?.id || '')
      setBankName(defaultBank?.bank_name || defaultBank?.account_name || 'HDFC Bank')
      setAccountName(defaultBank?.account_name || 'HDFC Corporate Current')
      setPaymentReference('')
      setUpiId('')
      setCardHolderName('')
      setCardLast4('')
      setChequeNumber('')
      setChequeDate(getTodayISO())
      setChequeStatus('Pending')
    }
  }, [incomeToEdit, isOpen, defaultBank, mergedClients])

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

  const chequeStatusOptions = useMemo(() => {
    return CHEQUE_STATUSES.map((st) => ({
      value: st,
      label: st,
    }))
  }, [])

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
        setBankName(nonCash.bank_name || nonCash.account_name || 'HDFC Bank')
        setAccountName(nonCash.account_name || 'HDFC Corporate Current')
      }
    }
  }

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const finalClient = isCustomClient ? customClientInput.trim() : clientName.trim()
    if (!finalClient) {
      toast.error('Please enter or select a client name.')
      return
    }

    const numAmount = parseFloat(amount)
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error('Please enter a valid amount greater than 0.')
      return
    }

    if (!serviceCategory.trim()) {
      toast.error('Please select a service category.')
      return
    }

    if (!incomeDate) {
      toast.error('Please select an income date.')
      return
    }

    // Auto-fill and resolve payment details based on selected payment method
    let refToUse = paymentReference.trim()
    const activeBank =
      availableBanks.find((b) => b.id === bankAccountId) ||
      availableBanks.find((b) => b.status === 'Active' && b.account_type !== 'Cash') ||
      availableBanks.find((b) => b.status === 'Active') ||
      availableBanks[0]

    let bankNameToUse = bankName.trim() || activeBank?.bank_name || activeBank?.account_name || 'HDFC Bank'
    let accountNameToUse = accountName.trim() || activeBank?.account_name || 'HDFC Corporate Current'
    let bankAccountIdToUse = bankAccountId || activeBank?.id || 'b1111111-1111-1111-1111-111111111111'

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
      if (isEditing && incomeToEdit) {
        const res = await updateIncomeAction({
          id: incomeToEdit.id,
          customer_name: finalClient,
          client_id: clientId || undefined,
          amount: numAmount,
          income_date: incomeDate,
          campaign_project: projectDetails.trim() || undefined,
          description: projectDetails.trim() || undefined,
          category: serviceCategory,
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
          amount: numAmount,
          income_date: incomeDate,
          campaign_project: projectDetails.trim() || undefined,
          description: projectDetails.trim() || undefined,
          category: serviceCategory,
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
          toast.success('Income entry saved successfully!')
          onSuccess(res.data)
          onClose()
        } else {
          toast.error(res.error || 'Failed to record income.')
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
                {isEditing ? 'Edit Income Entry' : 'Add Income Entry'}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {isEditing ? 'Modify recorded customer income details and settlement info' : 'Record incoming client revenue or billing transaction'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Badge
              variant="outline"
              className={cn(
                'text-[11px] px-2.5 py-0.5 font-semibold uppercase tracking-wider rounded-md border',
                status === 'Pending'
                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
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

            {/* Client Name */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Client Name <span className="text-destructive">*</span>
              </Label>
              <Dropdown
                value={isCustomClient ? '__CUSTOM__' : clientName}
                onChange={(val) => {
                  if (val === '__CUSTOM__') {
                    setIsCustomClient(true)
                    setClientId(null)
                  } else {
                    setIsCustomClient(false)
                    setClientName(val)
                    const found = mergedClients.find((c) => c.name === val)
                    setClientId(found?.id && !found.id.startsWith('c') ? found.id : null)
                  }
                }}
                options={clientOptions}
                placeholder="Select client..."
                buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg"
              />
            </div>

            {/* Service Category */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Service Category <span className="text-destructive">*</span>
              </Label>
              <Dropdown
                value={serviceCategory}
                onChange={setServiceCategory}
                options={serviceCategoryOptions}
                placeholder="Select service..."
                buttonClassName="w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg"
              />
            </div>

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

          {/* Custom Client Input when selected */}
          {isCustomClient && (
            <div className="p-3 rounded-xl border border-dashed border-border bg-muted/20 space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Custom Client Name
              </Label>
              <Input
                type="text"
                placeholder="Type custom client name..."
                value={customClientInput}
                onChange={(e) => {
                  setCustomClientInput(e.target.value)
                  setClientName(e.target.value)
                }}
                className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                autoFocus
                required
              />
            </div>
          )}

          {/* Row 2: Settlement Details (4-column horizontal grid) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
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
                Settlement Status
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
                  "w-full h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-between rounded-lg font-semibold",
                  status === 'Pending' ? "text-amber-500" : "text-emerald-500"
                )}
              />
            </div>

            {/* Project Details / Memo */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Project Details / Memo
              </Label>
              <Input
                type="text"
                placeholder="e.g. Website Redesign Q3"
                value={projectDetails}
                onChange={(e) => setProjectDetails(e.target.value)}
                className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
              />
            </div>
          </div>

          {/* Dynamic Method-Specific Payment Fields Using Common Components */}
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

          {paymentMethod === 'Cash' && (
            <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
                <span>Cash Payment Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    CASH ACCOUNT
                  </Label>
                  <Dropdown
                    value={bankAccountId}
                    onChange={(val) => {
                      setBankAccountId(val)
                      const b = availableBanks.find((acc) => acc.id === val)
                      if (b) {
                        setAccountName(b.account_name)
                      }
                    }}
                    options={cashAccountOptions}
                    placeholder="Select cash account..."
                    buttonClassName="h-9 text-xs bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    RECEIPT / VOUCHER NO.
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. CASH-SLIP-049"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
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
                <span>Cheque Payment Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    BANK ACCOUNT / BANK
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
                    CHEQUE NUMBER
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. 004819"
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
                    onChange={(val) => setChequeDate(val || getTodayIST())}
                    placeholder="Select cheque date"
                    className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 w-full justify-start"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    CHEQUE STATUS
                  </Label>
                  <Dropdown
                    value={chequeStatus}
                    onChange={(val) => setChequeStatus(val as ChequeStatus)}
                    options={chequeStatusOptions}
                    placeholder="Select cheque status..."
                    buttonClassName="h-9 text-xs bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {(paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') && (
            <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <CreditCard className="w-3.5 h-3.5 text-primary" />
                <span>{paymentMethod} Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    SETTLEMENT BANK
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
                    CARD HOLDER NAME
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. Rahul Sharma"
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

                <div className="space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    AUTH / REF NO.
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. TXN-894120"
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
                    LINKED BANK ACCOUNT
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
                    UPI ID / VPA
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. business@okhdfcbank"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 font-mono"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    UPI TRANSACTION / UTR NO.
                  </Label>
                  <Input
                    type="text"
                    placeholder="e.g. UPI-9281034"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Modal Footer Actions - Aligned Bottom Right with Common UI Components */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border mt-6">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={loading}
              className="rounded-lg px-5 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={loading}
              isLoading={loading}
              className="rounded-lg px-7 py-2 text-xs sm:text-sm font-semibold shadow-sm cursor-pointer transition-all"
            >
              Save Entry
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
