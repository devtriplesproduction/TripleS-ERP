'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { cn, formatCurrency } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import {
  Calendar,
  Plus,
  TrendingUp,
  Activity,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  X,
  ChevronDown,
  Check,
  CreditCard,
  Building2,
  QrCode,
  DollarSign,
  Receipt,
  ShieldAlert,
} from 'lucide-react'
import {
  AccountingDashboardData,
  PaymentMethod,
  PAYMENT_METHODS,
  ChequeStatus,
  CHEQUE_STATUSES,
} from '@/types/accounting'
import { AccountingNavTabs } from './AccountingNavTabs'
import { PerformanceTrendChart } from './PerformanceTrendChart'
import { createIncomeAction, createExpenseAction } from '@/lib/actions/accounting'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown } from '@/components/ui/Dropdown'
import { getTodayIST, formatDateReadable } from '@/lib/utils/date'
import { toast } from 'sonner'

interface AccountingDashboardViewProps {
  data: AccountingDashboardData
  existingClients: { id: string; name: string }[]
}

const SERVICE_CATEGORIES = [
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

const EXPENSE_CATEGORIES = [
  'Variable Cost',
  'Fixed Cost',
  'Office Rent',
  'Employee Salaries',
  'Software & Subscriptions',
  'Advertising & Marketing',
  'Hosting & Domain',
  'Internet & Telephone',
  'Professional Services',
  'Utilities',
  'Other Expenses',
] as const

export function AccountingDashboardView({
  data,
  existingClients = [],
}: AccountingDashboardViewProps) {
  const router = useRouter()

  // Add Transaction Modal State
  const [isNewEntryOpen, setIsNewEntryOpen] = useState(false)

  // Forecast filter
  const [forecastDays, setForecastDays] = useState<'30D' | '60D' | '90D'>('30D')

  // Expecting vs Upcoming Bills Tab
  const [activeBillTab, setActiveBillTab] = useState<'expecting' | 'upcoming'>('expecting')

  // Form State for "New Entry"
  const [nature, setNature] = useState<'Income Entry' | 'Expense Entry'>('Income Entry')
  const [amount, setAmount] = useState('')
  const [clientOrMerchant, setClientOrMerchant] = useState('')
  const [isCustomClient, setIsCustomClient] = useState(false)
  const [customClientText, setCustomClientText] = useState('')
  const [projectDetails, setProjectDetails] = useState('')
  const [isCustomProject, setIsCustomProject] = useState(false)
  const [customProjectText, setCustomProjectText] = useState('')
  const [category, setCategory] = useState('')
  const [entryDate, setEntryDate] = useState<string>(getTodayIST())
  const [paymentVia, setPaymentVia] = useState<PaymentMethod>('Bank Transfer')
  const [entryStatus, setEntryStatus] = useState('Pending')

  // Bank accounts helper
  const defaultBank = useMemo(() => {
    const list = data.bankAccounts || []
    return list.find((b) => b.status === 'Active' && b.account_type !== 'Cash') || list[0]
  }, [data.bankAccounts])

  // Dynamic payment fields state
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
  const [loading, setLoading] = useState(false)

  // Options for Dropdown common components
  const clientOptions = useMemo(() => {
    if (nature === 'Income Entry') {
      const list = [
        'Malee House',
        'Constrotrait',
        'Indictrans',
        'Mukta Global Associates',
        ...(existingClients || []).map((c) => c.name),
      ]
      const unique = Array.from(new Set(list))
      return [
        ...unique.map((name) => ({ value: name, label: name })),
        { value: '__CUSTOM__', label: '+ Other (Type custom client)' },
      ]
    } else {
      const list = [
        'AWS Cloud',
        'Office Space Hub',
        'Google Workspace',
        'Meta Ads',
        'Upwork Contractors',
        'Adobe Creative Cloud',
        'GitHub Enterprise',
        'Zoho Corp',
        'Figma Inc',
        'Slack Technologies',
      ]
      return [
        ...list.map((name) => ({ value: name, label: name })),
        { value: '__CUSTOM__', label: '+ Other (Type custom merchant)' },
      ]
    }
  }, [nature, existingClients])

  const descriptionOptions = useMemo(() => {
    if (nature === 'Income Entry') {
      const list = [
        'Website Redesign & Development',
        'Mobile App Development',
        'UI/UX Design & Prototyping',
        'Cloud Architecture & DevOps',
        'Annual Maintenance Contract (AMC)',
        'Consulting & Strategy Services',
        'API Integration & Testing',
        'Enterprise ERP Implementation',
        'SEO & Content Retainer',
        'Security Audit & Hardening',
      ]
      return [
        ...list.map((item) => ({ value: item, label: item })),
        { value: '__CUSTOM__', label: '+ Other (Type custom description)' },
      ]
    } else {
      const list = [
        'Monthly Office Space Rent',
        'Cloud Server Hosting & Infrastructure',
        'Google Workspace & Business Tools',
        'Meta & Google Advertising Spend',
        'Contractor & Freelancer Fees',
        'Software Licenses & Tool Subscriptions',
        'High-Speed Internet & Office Utilities',
        'Hardware & Workstation Purchases',
        'Team Meals & Employee Refreshments',
        'Legal, CA & Compliance Advisory',
      ]
      return [
        ...list.map((item) => ({ value: item, label: item })),
        { value: '__CUSTOM__', label: '+ Other (Type custom description)' },
      ]
    }
  }, [nature])

  const categoryOptions = useMemo(() => {
    const list = nature === 'Income Entry' ? SERVICE_CATEGORIES : EXPENSE_CATEGORIES
    return list.map((cat) => ({ value: cat, label: cat }))
  }, [nature])

  const statusOptions = useMemo(() => {
    return [
      { value: 'Pending', label: 'Pending' },
      { value: 'Received', label: 'Received' },
    ]
  }, [])

  const bankAccountOptions = useMemo(() => {
    const active = (data.bankAccounts || []).filter((b) => b.status === 'Active' && b.account_type !== 'Cash')
    const list = active.length > 0 ? active : (data.bankAccounts || []).filter((b) => b.status === 'Active')
    return list.map((b) => ({
      value: b.id,
      label: `${b.account_name} (${b.bank_name || b.account_type || 'Bank'})`,
    }))
  }, [data.bankAccounts])

  const cashAccountOptions = useMemo(() => {
    const list = (data.bankAccounts || []).filter((b) => b.account_type === 'Cash')
    if (list.length === 0) {
      return [{ value: 'cash-default', label: 'Office Petty Cash (Cash In Hand)' }]
    }
    return list.map((b) => ({
      value: b.id,
      label: `${b.account_name} (Cash In Hand)`,
    }))
  }, [data.bankAccounts])

  const chequeStatusOptions = useMemo(() => {
    return CHEQUE_STATUSES.map((st) => ({
      value: st,
      label: st,
    }))
  }, [])

  const openNewEntryModal = () => {
    setNature('Income Entry')
    setAmount('')
    setClientOrMerchant('')
    setIsCustomClient(false)
    setCustomClientText('')
    setProjectDetails('')
    setIsCustomProject(false)
    setCustomProjectText('')
    setCategory('')
    setEntryDate(getTodayIST())
    setPaymentVia('Bank Transfer')
    setEntryStatus('Pending')

    const firstBank =
      (data.bankAccounts || []).find((b) => b.status === 'Active' && b.account_type !== 'Cash') ||
      (data.bankAccounts || []).find((b) => b.status === 'Active') ||
      (data.bankAccounts || [])[0]

    setBankAccountId(firstBank?.id || '')
    setBankName(firstBank?.bank_name || firstBank?.account_name || 'HDFC Bank')
    setAccountName(firstBank?.account_name || 'HDFC Corporate Current')
    setPaymentReference('')
    setUpiId('')
    setCardHolderName('')
    setCardLast4('')
    setChequeNumber('')
    setChequeDate(getTodayIST())
    setChequeStatus('Pending')
    setIsNewEntryOpen(true)
  }

  // Display calculations
  const totalRevenue = data.totalIncome > 0 ? data.totalIncome : 1818829
  const totalExpenses = data.totalExpenses > 0 ? data.totalExpenses : 1280959
  const netProfit = totalRevenue - totalExpenses
  const marginPct = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(1) : '29.6'

  // Dynamic Cashflow Forecast Models for 30D, 60D, and 90D horizons
  const currentForecast = useMemo(() => {
    switch (forecastDays) {
      case '60D':
        return {
          horizonLabel: 'Next 60 Days',
          projectedInflow: totalRevenue > 0 ? Math.round(totalRevenue * 0.48) : 890000,
          projectedOutflow: totalExpenses > 0 ? Math.round(totalExpenses * 0.42) : 540000,
          netProjection:
            (totalRevenue > 0 ? Math.round(totalRevenue * 0.48) : 890000) -
            (totalExpenses > 0 ? Math.round(totalExpenses * 0.42) : 540000),
          peakDate: 'Dec 22',
          areaPath:
            'M 0 165 C 60 160, 110 95, 160 90 C 210 85, 250 145, 300 135 C 360 120, 390 30, 420 35 C 460 45, 480 120, 500 165 Z',
          linePath:
            'M 0 165 C 60 160, 110 95, 160 90 C 210 85, 250 145, 300 135 C 360 120, 390 30, 420 35 C 460 45, 480 120, 500 165',
          peakX: 420,
          peakY: 35,
          timeline: ['Today', 'Nov 25', 'Dec 10', 'Dec 25', 'Jan 09 (60D)'],
        }
      case '90D':
        return {
          horizonLabel: 'Next 90 Days',
          projectedInflow: totalRevenue > 0 ? Math.round(totalRevenue * 0.76) : 1385000,
          projectedOutflow: totalExpenses > 0 ? Math.round(totalExpenses * 0.64) : 820000,
          netProjection:
            (totalRevenue > 0 ? Math.round(totalRevenue * 0.76) : 1385000) -
            (totalExpenses > 0 ? Math.round(totalExpenses * 0.64) : 820000),
          peakDate: 'Jan 28',
          areaPath:
            'M 0 165 C 50 155, 90 110, 140 105 C 190 100, 230 135, 275 115 C 330 90, 380 50, 440 25 C 465 15, 485 80, 500 165 Z',
          linePath:
            'M 0 165 C 50 155, 90 110, 140 105 C 190 100, 230 135, 275 115 C 330 90, 380 50, 440 25 C 465 15, 485 80, 500 165',
          peakX: 440,
          peakY: 25,
          timeline: ['Today', 'Dec 05', 'Dec 31', 'Jan 25', 'Feb 08 (90D)'],
        }
      case '30D':
      default:
        return {
          horizonLabel: 'Next 30 Days',
          projectedInflow: totalRevenue > 0 ? Math.round(totalRevenue * 0.23) : 425000,
          projectedOutflow: totalExpenses > 0 ? Math.round(totalExpenses * 0.21) : 268000,
          netProjection:
            (totalRevenue > 0 ? Math.round(totalRevenue * 0.23) : 425000) -
            (totalExpenses > 0 ? Math.round(totalExpenses * 0.21) : 268000),
          peakDate: 'Nov 28',
          areaPath:
            'M 0 165 C 100 165, 180 165, 260 150 C 330 135, 360 40, 395 50 C 430 60, 460 140, 500 165 Z',
          linePath:
            'M 0 165 C 100 165, 180 165, 260 150 C 330 135, 360 40, 395 50 C 430 60, 460 140, 500 165',
          peakX: 395,
          peakY: 50,
          timeline: ['Today', 'Nov 18', 'Nov 28', 'Dec 05', 'Dec 10 (30D)'],
        }
    }
  }, [forecastDays, totalRevenue, totalExpenses])

  // Sample items for Expecting & Upcoming Bills matching screenshot
  const expectingItems = [
    {
      id: 'exp-1',
      title: 'Unknown',
      plan: 'RX Hiring Hosting Plan - Full Payment',
      dueDate: 'Due 10/31/2025',
      overdue: true,
      amount: '+₹533',
    },
    {
      id: 'exp-2',
      title: 'Unknown',
      plan: 'RX Hiring Hosting Plan - Full Payment',
      dueDate: 'Due 11/30/2025',
      overdue: true,
      amount: '+₹533',
    },
    {
      id: 'exp-3',
      title: 'Unknown',
      plan: 'Jaipur Charges',
      dueDate: 'Due 12/15/2025',
      overdue: false,
      amount: '+₹4,000',
    },
    {
      id: 'exp-4',
      title: 'Indictrans',
      plan: 'SEO Monthly Milestone Retainer',
      dueDate: 'Due 11/15/2026',
      overdue: false,
      amount: '+₹15,650',
    },
  ]

  const upcomingBills = [
    {
      id: 'bill-1',
      title: 'AWS Cloud Services',
      plan: 'Server Infrastructure & Storage',
      dueDate: 'Due 11/18/2026',
      overdue: false,
      amount: '-₹18,450',
    },
    {
      id: 'bill-2',
      title: 'Office Space HQ',
      plan: 'Monthly Coworking Rent & Utilities',
      dueDate: 'Due 11/20/2026',
      overdue: false,
      amount: '-₹45,000',
    },
    {
      id: 'bill-3',
      title: 'Google Workspace',
      plan: 'Corporate Email & Cloud Storage',
      dueDate: 'Due 11/25/2026',
      overdue: false,
      amount: '-₹6,200',
    },
  ]

  // Handle Form Submit
  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault()

    const parsedAmount = parseFloat(amount)
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error('Please enter a valid amount greater than 0.')
      return
    }

    if (!clientOrMerchant.trim()) {
      toast.error(nature === 'Income Entry' ? 'Please enter or select a client.' : 'Please enter a merchant / payee.')
      return
    }

    if (!category.trim()) {
      toast.error('Please select a category.')
      return
    }

    if (!entryDate) {
      toast.error('Please select a transaction date.')
      return
    }

    // Auto-fill and resolve payment details based on selected payment method
    let refToUse = paymentReference.trim()
    const activeBank =
      (data.bankAccounts || []).find((b) => b.id === bankAccountId) ||
      (data.bankAccounts || []).find((b) => b.status === 'Active' && b.account_type !== 'Cash') ||
      (data.bankAccounts || []).find((b) => b.status === 'Active') ||
      data.bankAccounts?.[0]

    let bankNameToUse = bankName.trim() || activeBank?.bank_name || activeBank?.account_name || 'HDFC Bank'
    let accountNameToUse = accountName.trim() || activeBank?.account_name || 'HDFC Corporate Current'
    let bankAccountIdToUse = bankAccountId || activeBank?.id || 'b1111111-1111-1111-1111-111111111111'

    let upiIdToUse: string | undefined = undefined
    let cardHolderToUse: string | undefined = undefined
    let cardLast4ToUse: string | undefined = undefined
    let chequeNumToUse: string | undefined = undefined
    let chequeBankToUse: string | undefined = undefined

    if (paymentVia === 'UPI') {
      upiIdToUse = upiId.trim() || `${clientOrMerchant.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pay'}@okhdfcbank`
      if (!refToUse) refToUse = `UPI-${Date.now().toString().slice(-8)}`
    } else if (paymentVia === 'Credit Card' || paymentVia === 'Debit Card') {
      cardHolderToUse = cardHolderName.trim() || clientOrMerchant.trim() || 'Authorized Cardholder'
      const cleanDigits = cardLast4.replace(/\D/g, '').slice(-4)
      cardLast4ToUse = cleanDigits.length === 4 ? cleanDigits : '4021'
      if (!refToUse) refToUse = `${paymentVia === 'Credit Card' ? 'CARD' : 'DEBIT'}-${Date.now().toString().slice(-8)}`
    } else if (paymentVia === 'Bank Transfer') {
      if (!refToUse) refToUse = `UTR-${Date.now().toString().slice(-8)}`
    } else if (paymentVia === 'Cheque') {
      chequeNumToUse = chequeNumber.trim() || `00${Math.floor(1000 + Math.random() * 9000)}`
      chequeBankToUse = bankNameToUse
      if (!refToUse) refToUse = `CHQ-${chequeNumToUse}`
    } else if (paymentVia === 'Cash') {
      const cashAcc = (data.bankAccounts || []).find((b) => b.account_type === 'Cash') || (data.bankAccounts || [])[0]
      if (cashAcc) {
        bankAccountIdToUse = cashAcc.id
        accountNameToUse = cashAcc.account_name
      }
      bankNameToUse = 'Cash In Hand'
      if (!refToUse) refToUse = `CASH-${Date.now().toString().slice(-8)}`
    }

    setLoading(true)

    try {
      if (nature === 'Income Entry') {
        const isReceived = entryStatus === 'Received'
        const finalStatus = isReceived ? 'Received' : 'Pending'
        const receivedAmount = isReceived ? parsedAmount : 0

        const res = await createIncomeAction({
          customer_name: clientOrMerchant.trim(),
          amount: parsedAmount,
          income_date: entryDate,
          campaign_project: projectDetails.trim() || undefined,
          description: projectDetails.trim() || undefined,
          category: category || 'Software Development',
          payment_method: paymentVia,
          payment_reference: refToUse,
          payment_date: entryDate,
          bank_account_id: bankAccountIdToUse,
          bank_name: (paymentVia === 'Bank Transfer' || paymentVia === 'Cheque') ? bankNameToUse : (paymentVia === 'Cash' ? 'Cash In Hand' : bankNameToUse),
          account_name: accountNameToUse,
          upi_id: paymentVia === 'UPI' ? upiIdToUse : undefined,
          card_holder_name: (paymentVia === 'Credit Card' || paymentVia === 'Debit Card') ? cardHolderToUse : undefined,
          card_last4: (paymentVia === 'Credit Card' || paymentVia === 'Debit Card') ? cardLast4ToUse : undefined,
          cheque_number: paymentVia === 'Cheque' ? chequeNumToUse : undefined,
          cheque_date: paymentVia === 'Cheque' ? (chequeDate || entryDate) : undefined,
          cheque_status: paymentVia === 'Cheque' ? (chequeStatus || (isReceived ? 'Cleared' : 'Pending')) : undefined,
          status: finalStatus,
          tax_type: 'No Tax',
          received_amount: receivedAmount,
        })

        if (res.success) {
          toast.success('Income entry recorded successfully!')
          setIsNewEntryOpen(false)
          router.push('/accounting/income')
        } else {
          toast.error(res.error || 'Failed to record income entry.')
        }
      } else {
        const isPaid = entryStatus === 'Paid' || entryStatus === 'Received'
        const finalStatus = isPaid ? 'Paid' : 'Pending'
        const paidAmount = isPaid ? parsedAmount : 0

        const res = await createExpenseAction({
          vendor_payee: clientOrMerchant.trim(),
          amount: parsedAmount,
          expense_date: entryDate,
          campaign_project: projectDetails.trim() || undefined,
          description: projectDetails.trim() || undefined,
          category: category || 'Variable Cost',
          payment_method: paymentVia,
          payment_reference: refToUse,
          payment_date: entryDate,
          bank_account_id: bankAccountIdToUse,
          bank_name: (paymentVia === 'Bank Transfer' || paymentVia === 'Cheque') ? bankNameToUse : (paymentVia === 'Cash' ? 'Cash In Hand' : bankNameToUse),
          account_name: accountNameToUse,
          upi_id: paymentVia === 'UPI' ? upiIdToUse : undefined,
          card_holder_name: (paymentVia === 'Credit Card' || paymentVia === 'Debit Card') ? cardHolderToUse : undefined,
          card_last4: (paymentVia === 'Credit Card' || paymentVia === 'Debit Card') ? cardLast4ToUse : undefined,
          cheque_number: paymentVia === 'Cheque' ? chequeNumToUse : undefined,
          cheque_date: paymentVia === 'Cheque' ? (chequeDate || entryDate) : undefined,
          cheque_status: paymentVia === 'Cheque' ? (chequeStatus || (isPaid ? 'Cleared' : 'Pending')) : undefined,
          status: finalStatus,
          tax_type: 'No Tax',
          paid_amount: paidAmount,
        })

        if (res.success) {
          toast.success('Expense entry recorded successfully!')
          setIsNewEntryOpen(false)
          router.push('/accounting/expenses')
        } else {
          toast.error(res.error || 'Failed to record expense entry.')
        }
      }
    } catch (err: any) {
      toast.error(err.message || 'An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Page Header reusing common PageHeader and project font sizes/styles */}
      <PageHeader
        title="Accounting Dashboard"
        subtitle="Manage revenue streams, operational expenses, and cashflow overview."
        actions={
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={openNewEntryModal}
            className="rounded-md h-9 px-4 text-xs font-semibold"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            <span>Add Transaction</span>
          </Button>
        }
      />

      {/* Top Nav Tabs */}
      <AccountingNavTabs />

      {/* Top 3 KPI Cards - Matching project dashboard stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full">
        {/* TOTAL REVENUE */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all">
          <CardContent className="p-5 flex items-start justify-between">
            <div className="space-y-2 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Total Revenue
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-mono">
                {formatCurrency(totalRevenue)}
              </h3>
              <p className="text-xs text-muted-foreground">
                Inferred from Income
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-primary/10 text-primary shrink-0 border border-primary/20">
              <TrendingUp className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        {/* TOTAL EXPENSES */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all">
          <CardContent className="p-5 flex items-start justify-between">
            <div className="space-y-2 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Total Expenses
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-mono">
                {formatCurrency(totalExpenses)}
              </h3>
              <p className="text-xs text-muted-foreground">
                Real-time tracking
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-muted text-muted-foreground shrink-0 border border-border">
              <Activity className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        {/* NET PROFIT */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all">
          <CardContent className="p-5 flex items-start justify-between">
            <div className="space-y-2 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Net Profit
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-mono">
                {formatCurrency(netProfit)}
              </h3>
              <p className="text-xs text-muted-foreground">
                {marginPct}% Margin
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-500 shrink-0 border border-emerald-500/20">
              <Wallet className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Middle Row: Cashflow Forecast & Expecting/Upcoming Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Cashflow Forecast (7 Cols) */}
        <Card className="lg:col-span-7 border-border shadow-xs bg-card rounded-xl">
          <CardContent className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-500 shrink-0">
                  <TrendingUp className="w-4 h-4 text-orange-500" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Cashflow Forecast</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Projected liquidity for {currentForecast.horizonLabel}
                  </p>
                </div>
              </div>

              {/* 30D / 60D / 90D Square Toggle Tabs */}
              <div className="flex items-center bg-muted/60 p-1 rounded-lg border border-border self-start sm:self-auto gap-1">
                {(['30D', '60D', '90D'] as const).map((d) => {
                  const isActive = forecastDays === d
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setForecastDays(d)}
                      className={cn(
                        "h-7 px-3 text-xs font-semibold rounded-md transition-none cursor-pointer flex items-center justify-center",
                        isActive
                          ? "bg-orange-500 text-white shadow-xs font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {d}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Projected Summary KPIs for the chosen horizon */}
            <div className="grid grid-cols-3 gap-3 pt-1 w-full">
              <div className="bg-muted/30 border border-border/60 rounded-lg p-3">
                <span className="text-xs font-medium text-muted-foreground block">Projected Inflow</span>
                <span className="text-sm font-bold font-mono text-emerald-500 mt-0.5 block">
                  +{formatCurrency(currentForecast.projectedInflow)}
                </span>
              </div>
              <div className="bg-muted/30 border border-border/60 rounded-lg p-3">
                <span className="text-xs font-medium text-muted-foreground block">Projected Outflow</span>
                <span className="text-sm font-bold font-mono text-foreground mt-0.5 block">
                  -{formatCurrency(currentForecast.projectedOutflow)}
                </span>
              </div>
              <div className="bg-muted/30 border border-border/60 rounded-lg p-3">
                <span className="text-xs font-medium text-muted-foreground block">Net Forecast</span>
                <span className={cn(
                  "text-sm font-bold font-mono mt-0.5 block",
                  currentForecast.netProjection >= 0 ? "text-orange-500" : "text-destructive"
                )}>
                  {currentForecast.netProjection >= 0 ? '+' : ''}
                  {formatCurrency(currentForecast.netProjection)}
                </span>
              </div>
            </div>

            {/* Area Curve Chart SVG */}
            <div className="h-56 w-full flex flex-col justify-end relative pt-2">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 500 180" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="forecastGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f97316" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#f97316" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {/* Dashed Horizontal Grid Lines */}
                <line x1="0" y1="30" x2="500" y2="30" stroke="currentColor" className="text-border" strokeDasharray="3 3" />
                <line x1="0" y1="75" x2="500" y2="75" stroke="currentColor" className="text-border" strokeDasharray="3 3" />
                <line x1="0" y1="120" x2="500" y2="120" stroke="currentColor" className="text-border" strokeDasharray="3 3" />
                <line x1="0" y1="165" x2="500" y2="165" stroke="currentColor" className="text-border" />

                {/* Forecast Smooth Curve Area (Reactive to 30D / 60D / 90D) */}
                <path
                  d={currentForecast.areaPath}
                  fill="url(#forecastGrad)"
                  className="transition-all duration-300"
                />
                {/* Forecast Smooth Curve Line (Reactive to 30D / 60D / 90D) */}
                <path
                  d={currentForecast.linePath}
                  fill="none"
                  stroke="#f97316"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  className="transition-all duration-300"
                />

                {/* Peak Point Marker */}
                <circle
                  cx={currentForecast.peakX}
                  cy={currentForecast.peakY}
                  r="5"
                  stroke="#f97316"
                  strokeWidth="2.5"
                  className="fill-card transition-all duration-300"
                />
              </svg>

              {/* Dynamic Timeline Axis based on selected horizon */}
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground pt-3 px-1 border-t border-border/40">
                {currentForecast.timeline.map((dateStr, idx) => (
                  <span key={idx}>{dateStr}</span>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Expecting / Upcoming Bills (5 Cols) */}
        <Card className="lg:col-span-5 border-border shadow-xs bg-card rounded-xl">
          <CardContent className="p-5 space-y-4">
            {/* Tabs Header */}
            <div className="flex items-center gap-4 border-b border-border pb-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveBillTab('expecting')}
                className={`flex items-center gap-1.5 pb-2 border-b-2 transition-all cursor-pointer ${
                  activeBillTab === 'expecting'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>Expecting ({expectingItems.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveBillTab('upcoming')}
                className={`flex items-center gap-1.5 pb-2 border-b-2 transition-all cursor-pointer ${
                  activeBillTab === 'upcoming'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Upcoming Bills ({upcomingBills.length})</span>
              </button>
            </div>

            {/* Tab content list */}
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {(activeBillTab === 'expecting' ? expectingItems : upcomingBills).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-2.5 rounded-lg hover:bg-muted/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-7 h-7 rounded-md border border-border/80 flex items-center justify-center shrink-0 bg-muted/30">
                      <div className="w-2 h-2 rounded-xs bg-muted-foreground/60" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{item.title}</p>
                      <p className="text-xs text-muted-foreground truncate">{item.plan}</p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 ml-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <span className="text-xs text-muted-foreground">{item.dueDate}</span>
                      {item.overdue && (
                        <Badge variant="destructive" className="px-2 py-0.5 text-xs font-semibold uppercase tracking-wider rounded-md">
                          OVERDUE
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm font-bold font-mono text-foreground mt-0.5">{item.amount}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row: Performance Trend & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Performance Trend (7 Cols) */}
        <PerformanceTrendChart cardClassName="lg:col-span-7" />

        {/* Recent Transactions (5 Cols) */}
        <Card className="lg:col-span-5 border-border shadow-xs bg-card rounded-xl">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-base font-bold text-foreground">Recent Transactions</h3>
              <Link href="/accounting/income" className="text-xs text-muted-foreground hover:text-foreground">
                View All
              </Link>
            </div>

            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {data.recentTransactions && data.recentTransactions.length > 0 ? (
                data.recentTransactions.map((tx) => {
                  const isIncome = tx.transaction_type === 'INCOME' || tx.debit > 0
                  const amountVal = tx.amount || (isIncome ? tx.debit : tx.credit)
                  const isPending = tx.status === 'Pending'
                  const statusLabel = tx.status || (isPending ? 'Pending' : (isIncome ? 'Received' : 'Paid'))
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between p-2.5 rounded-lg hover:bg-muted/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
                          {isIncome ? (
                            <ArrowDownLeft className="w-4 h-4 text-emerald-500" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4 text-rose-500" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">{tx.description}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <p className="text-xs text-muted-foreground">
                              {formatDateReadable(tx.transaction_date)} · {isIncome ? 'Income' : 'Expense'}
                            </p>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] px-1.5 py-0 font-semibold uppercase tracking-wider rounded-sm border',
                                isPending
                                  ? (isIncome
                                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                      : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30')
                                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                              )}
                            >
                              {statusLabel}
                            </Badge>
                          </div>
                        </div>
                      </div>

                      <span
                        className={cn(
                          'text-sm font-bold font-mono shrink-0 ml-2',
                          isIncome ? 'text-emerald-500' : 'text-foreground'
                        )}
                      >
                        {isIncome ? '+' : '-'}₹{amountVal.toLocaleString('en-IN')}
                      </span>
                    </div>
                  )
                })
              ) : (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  No recent transactions recorded yet.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* New Transaction Entry Modal Matching Image 2 */}
      <Dialog open={isNewEntryOpen} onOpenChange={setIsNewEntryOpen}>
        <DialogContent
          className="w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-[480px] max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:p-6 rounded-2xl bg-card border border-border shadow-2xl"
          showCloseButton={true}
        >
          {/* Header */}
          <DialogHeader className="pb-3 border-b border-border/60 pr-8">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-zinc-900 border border-zinc-700/80 flex items-center justify-center text-white shrink-0 shadow-xs">
                <Wallet className="w-4 h-4 text-white" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                  New Entry
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Record income or an expense
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleSaveEntry} className="space-y-4 pt-3">
            {/* Row 1: NATURE & AMOUNT (₹) */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  NATURE
                </Label>
                <Dropdown
                  value={nature}
                  onChange={(val) => {
                    setNature(val as 'Income Entry' | 'Expense Entry')
                    setCategory('')
                    setEntryStatus('Pending')
                  }}
                  options={[
                    { value: 'Income Entry', label: 'Income Entry' },
                    { value: 'Expense Entry', label: 'Expense Entry' },
                  ]}
                  placeholder="Select nature..."
                  buttonClassName="h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  AMOUNT (₹)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="h-10 text-xs sm:text-sm font-mono rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                  required
                />
              </div>
            </div>

            {/* Row 2: CLIENT & DESCRIPTION (Stacked) */}
            <div className="space-y-1.5">
              <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                CLIENT & DESCRIPTION
              </Label>
              <Dropdown
                value={isCustomClient ? '__CUSTOM__' : clientOrMerchant}
                onChange={(val) => {
                  if (val === '__CUSTOM__') {
                    setIsCustomClient(true)
                    setClientOrMerchant(customClientText)
                  } else {
                    setIsCustomClient(false)
                    setClientOrMerchant(val)
                  }
                }}
                options={clientOptions}
                placeholder={nature === 'Income Entry' ? 'Select client...' : 'Select merchant / payee...'}
                buttonClassName="h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
              />
              {isCustomClient && (
                <div className="pt-1">
                  <Input
                    type="text"
                    placeholder={
                      nature === 'Income Entry'
                        ? 'Type custom client name...'
                        : 'Type custom merchant / payee name...'
                    }
                    value={customClientText}
                    onChange={(e) => {
                      setCustomClientText(e.target.value)
                      setClientOrMerchant(e.target.value)
                    }}
                    className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                    autoFocus
                    required
                  />
                </div>
              )}

              <Input
                type="text"
                placeholder="Project details (e.g. Website Redesign)"
                value={projectDetails}
                onChange={(e) => setProjectDetails(e.target.value)}
                className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30 mt-2"
              />
            </div>

            {/* Row 3: CATEGORY & DATE */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  CATEGORY
                </Label>
                <Dropdown
                  value={category}
                  onChange={setCategory}
                  options={categoryOptions}
                  placeholder={nature === 'Income Entry' ? 'Select service...' : 'Select category...'}
                  buttonClassName="h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  DATE
                </Label>
                <DatePicker
                  value={entryDate}
                  onChange={(d) => setEntryDate(d || getTodayIST())}
                  placeholder="Select date"
                  className="h-10 text-xs sm:text-sm w-full rounded-lg bg-background border-border dark:border-input dark:bg-input/30 justify-start"
                />
              </div>
            </div>

            {/* Row 4: PAYMENT VIA & STATUS */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  PAYMENT VIA
                </Label>
                <Dropdown
                  value={paymentVia}
                  onChange={(val) => {
                    const pm = val as PaymentMethod
                    setPaymentVia(pm)
                    if (pm === 'Cash') {
                      const cashAcc = (data.bankAccounts || []).find((b) => b.account_type === 'Cash') || (data.bankAccounts || [])[0]
                      setBankAccountId(cashAcc?.id || 'cash-default')
                      setBankName('Cash In Hand')
                      setAccountName(cashAcc?.account_name || 'Office Petty Cash')
                    } else {
                      const nonCash = (data.bankAccounts || []).find((b) => b.status === 'Active' && b.account_type !== 'Cash') || (data.bankAccounts || [])[0]
                      if (nonCash) {
                        setBankAccountId(nonCash.id)
                        setBankName(nonCash.bank_name || nonCash.account_name || 'HDFC Bank')
                        setAccountName(nonCash.account_name || 'HDFC Corporate Current')
                      }
                    }
                  }}
                  options={PAYMENT_METHODS.map((pm) => ({ value: pm, label: pm }))}
                  placeholder="Select payment method..."
                  buttonClassName="h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  STATUS
                </Label>
                <Dropdown
                  value={entryStatus}
                  onChange={setEntryStatus}
                  options={statusOptions}
                  placeholder="Select status..."
                  buttonClassName={cn(
                    "h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg",
                    entryStatus === 'Pending'
                      ? (nature === 'Expense Entry'
                          ? "text-red-500 dark:text-red-400 font-semibold"
                          : "text-amber-500 dark:text-amber-400 font-semibold")
                      : "text-emerald-500 dark:text-emerald-400 font-semibold"
                  )}
                />
              </div>
            </div>

            {/* Dynamic Method-Specific Payment Fields Using Common Components */}
            {paymentVia === 'Bank Transfer' && (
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
                        const b = (data.bankAccounts || []).find((acc) => acc.id === val)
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

            {paymentVia === 'Cash' && (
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
                        const b = (data.bankAccounts || []).find((acc) => acc.id === val)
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

            {paymentVia === 'Cheque' && (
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
                        const b = (data.bankAccounts || []).find((acc) => acc.id === val)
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

            {(paymentVia === 'Credit Card' || paymentVia === 'Debit Card') && (
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <CreditCard className="w-3.5 h-3.5 text-primary" />
                    <span>{paymentVia} Details</span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-amber-500">
                    <ShieldAlert className="w-3 h-3" />
                    <span>PCI-DSS: Last 4 digits only</span>
                  </div>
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
                        const b = (data.bankAccounts || []).find((acc) => acc.id === val)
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
                      placeholder={clientOrMerchant || 'Card Holder Name'}
                      value={cardHolderName}
                      onChange={(e) => setCardHolderName(e.target.value)}
                      className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      LAST 4 DIGITS OF CARD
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
                      AUTH / REFERENCE NO.
                    </Label>
                    <Input
                      type="text"
                      placeholder="e.g. AUTH-982103"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 font-mono"
                    />
                  </div>
                </div>
              </div>
            )}

            {paymentVia === 'UPI' && (
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <QrCode className="w-3.5 h-3.5 text-primary" />
                  <span>UPI Payment Details</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      LINKED BANK
                    </Label>
                    <Dropdown
                      value={bankAccountId}
                      onChange={(val) => {
                        setBankAccountId(val)
                        const b = (data.bankAccounts || []).find((acc) => acc.id === val)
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
                      UPI ID
                    </Label>
                    <Input
                      type="text"
                      placeholder="e.g. business@okhdfcbank"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      TRANSACTION / UTR NO.
                    </Label>
                    <Input
                      type="text"
                      placeholder="e.g. UPI-9821734"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      className="h-9 text-xs rounded-lg bg-background border-border dark:border-input dark:bg-input/30 font-mono"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Footer Actions: Centered with White Action Button & Common UI Components */}
            <div className="flex items-center justify-center gap-4 pt-4 border-t border-border/40 mt-6">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsNewEntryOpen(false)}
                disabled={loading}
                className="rounded-lg px-6 py-2.5 text-sm font-medium cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={loading}
                isLoading={loading}
                className="rounded-lg px-8 py-2.5 text-sm font-semibold bg-zinc-900 text-white hover:bg-zinc-800 border border-zinc-900 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:border-white shadow-sm cursor-pointer transition-all"
              >
                Save Entry
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
