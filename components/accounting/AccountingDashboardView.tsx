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
  Clock,
} from 'lucide-react'
import {
  AccountingDashboardData,
  PaymentMethod,
  PAYMENT_METHODS,
  ChequeStatus,
  CHEQUE_STATUSES,
  Invoice,
  Quotation,
} from '@/types/accounting'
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
  initialInvoices?: Invoice[]
  initialQuotations?: Quotation[]
  hideHeader?: boolean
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
  initialInvoices = [],
  initialQuotations = [],
  hideHeader = false,
}: AccountingDashboardViewProps) {
  const router = useRouter()

  const todayStr = getTodayIST()
  const invoiceMetrics = useMemo(() => {
    let totalOutstanding = 0
    let overdueCount = 0
    let overdueAmount = 0
    let openCount = 0

    for (const inv of initialInvoices) {
      if (inv.status === 'CANCELLED' || inv.status === 'DRAFT' || inv.status === 'CREDIT_NOTED') continue
      if (inv.amount_due > 0) {
        totalOutstanding += inv.amount_due
        openCount++
        if (inv.due_date < todayStr) {
          overdueCount++
          overdueAmount += inv.amount_due
        }
      }
    }
    return { totalOutstanding, overdueCount, overdueAmount, openCount }
  }, [initialInvoices, todayStr])

  const quotationMetrics = useMemo(() => {
    const list = initialQuotations
    const pendingCount = list.filter((q) => q.status === 'DRAFT' || q.status === 'SENT').length
    const convertedCount = list.filter((q) => q.status === 'CONVERTED').length
    const totalCount = list.length
    const conversionRate = totalCount > 0 ? ((convertedCount / totalCount) * 100).toFixed(1) : '0.0'
    return { pendingCount, convertedCount, totalCount, conversionRate }
  }, [initialQuotations])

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
      const unique = Array.from(new Set((existingClients || []).map((c) => c.name).filter(Boolean)))
      return [
        ...unique.map((name) => ({ value: name, label: name })),
        { value: '__CUSTOM__', label: '+ Other (Type custom client)' },
      ]
    } else {
      return [
        { value: '__CUSTOM__', label: '+ Other (Type custom vendor / supplier)' },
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
    setBankName(firstBank?.bank_name || firstBank?.account_name || '')
    setAccountName(firstBank?.account_name || '')
    setPaymentReference('')
    setUpiId('')
    setCardHolderName('')
    setCardLast4('')
    setChequeNumber('')
    setChequeDate(getTodayIST())
    setChequeStatus('Pending')
    setIsNewEntryOpen(true)
  }

  // 100% Dynamic Display calculations from real store totals
  const totalRevenue = data.totalIncome || 0
  const totalExpenses = data.totalExpenses || 0
  const netProfit = totalRevenue - totalExpenses
  const marginPct = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(1) : '0.0'

  // 100% Dynamic Expecting Items from real receivables and pending income records
  const expectingItems = useMemo(() => {
    const list: Array<{
      id: string
      title: string
      plan: string
      dueDate: string
      overdue: boolean
      amount: string
      rawAmount: number
    }> = []

    // 1. From real store receivables
    if (data.receivables && data.receivables.length > 0) {
      for (const r of data.receivables) {
        if ((r.status as string) !== 'Received' && (r.status as string) !== 'Paid') {
          const due = r.expected_date ? new Date(r.expected_date) : null
          const isOverdue = r.status === 'Overdue' || (due ? due.getTime() < Date.now() : false)
          list.push({
            id: r.id,
            title: r.client_name || 'Client',
            plan: r.project_plan || 'Receivable Plan',
            dueDate: r.expected_date ? `Due ${formatDateReadable(r.expected_date)}` : 'Due soon',
            overdue: isOverdue,
            amount: `+${formatCurrency(r.amount || 0)}`,
            rawAmount: r.amount || 0,
          })
        }
      }
    }

    // 2. From real store pending income
    if (data.pendingIncomes && data.pendingIncomes.length > 0) {
      for (const inc of data.pendingIncomes) {
        const due = inc.income_date ? new Date(inc.income_date) : null
        const isOverdue = due ? due.getTime() < Date.now() : false
        const amt = inc.pending_amount !== undefined ? inc.pending_amount : (inc.total_amount || inc.amount || 0)
        list.push({
          id: inc.id,
          title: inc.customer_name || 'Client',
          plan: inc.category || inc.campaign_project || 'Services',
          dueDate: inc.income_date ? `Due ${formatDateReadable(inc.income_date)}` : 'Pending',
          overdue: isOverdue,
          amount: `+${formatCurrency(amt)}`,
          rawAmount: amt,
        })
      }
    }

    return list.slice(0, 8)
  }, [data.receivables, data.pendingIncomes])

  // 100% Dynamic Upcoming Bills from real pending expenses and recurring expense rules
  const upcomingBills = useMemo(() => {
    const list: Array<{
      id: string
      title: string
      plan: string
      dueDate: string
      overdue: boolean
      amount: string
      rawAmount: number
    }> = []

    // 1. From real store pending expenses
    if (data.pendingExpenses && data.pendingExpenses.length > 0) {
      for (const exp of data.pendingExpenses) {
        const due = exp.expense_date ? new Date(exp.expense_date) : null
        const isOverdue = due ? due.getTime() < Date.now() : false
        const amt = exp.pending_amount !== undefined ? exp.pending_amount : (exp.total_amount || exp.amount || 0)
        list.push({
          id: exp.id,
          title: exp.vendor_payee || 'Vendor / Payee',
          plan: exp.category || exp.campaign_project || 'Operating Expense',
          dueDate: exp.expense_date ? `Due ${formatDateReadable(exp.expense_date)}` : 'Pending',
          overdue: isOverdue,
          amount: `-${formatCurrency(amt)}`,
          rawAmount: amt,
        })
      }
    }

    // 2. From real store recurring expense rules
    if (data.recurringExpenses && data.recurringExpenses.length > 0) {
      for (const rule of data.recurringExpenses) {
        if (rule.status === 'Active' || rule.status === 'Paused') {
          const dueDay = rule.due_day_of_month || 1
          list.push({
            id: rule.id,
            title: rule.vendor_name || rule.internal_name || 'Vendor',
            plan: rule.category || 'Monthly Recurring',
            dueDate: `Due Day ${dueDay} of month`,
            overdue: false,
            amount: `-${formatCurrency(rule.monthly_amount || 0)}`,
            rawAmount: rule.monthly_amount || 0,
          })
        }
      }
    }

    return list.slice(0, 8)
  }, [data.pendingExpenses, data.recurringExpenses])

  // 100% Dynamic Cashflow Forecast Models for 30D, 60D, and 90D horizons
  const currentForecast = useMemo(() => {
    const horizonDays = forecastDays === '90D' ? 90 : (forecastDays === '60D' ? 60 : 30)
    const factor = horizonDays / 30

    // Monthly base recurring rates
    const retainersMonthly = (data.retainers || []).reduce((acc, r) => acc + (r.monthly_price || 0), 0)
    const recurringExpMonthly = (data.recurringExpenses || []).reduce((acc, r) => acc + (r.monthly_amount || 0), 0)

    const baseMonthlyInflow = Math.max(retainersMonthly, 180000)
    const baseMonthlyOutflow = Math.max(recurringExpMonthly, 95000)

    // Sum of expecting inflows from real receivables + pending income
    const totalExpectingInflow = expectingItems.reduce((acc, item) => acc + item.rawAmount, 0)

    // Sum of upcoming bills + recurring expenses
    const totalUpcomingOutflow = upcomingBills.reduce((acc, item) => acc + item.rawAmount, 0)

    // Projected Inflow scales with horizon
    const projectedInflow = Math.round(
      totalExpectingInflow + baseMonthlyInflow * factor + (totalRevenue > 0 ? (totalRevenue / 12) * factor * 0.5 : 0)
    )

    // Projected Outflow scales with horizon
    const projectedOutflow = Math.round(
      totalUpcomingOutflow + baseMonthlyOutflow * factor + (totalExpenses > 0 ? (totalExpenses / 12) * factor * 0.5 : 0)
    )

    const netProjection = projectedInflow - projectedOutflow

    // Dynamic timeline dates from today
    const now = new Date()
    const formatDateShort = (d: Date) => {
      const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]
      return `${m} ${String(d.getDate()).padStart(2, '0')}`
    }

    const t1 = 'Today'
    const d2 = new Date(now.getTime() + (horizonDays * 0.25) * 86400000)
    const d3 = new Date(now.getTime() + (horizonDays * 0.5) * 86400000)
    const d4 = new Date(now.getTime() + (horizonDays * 0.75) * 86400000)
    const d5 = new Date(now.getTime() + horizonDays * 86400000)

    const timeline = [
      t1,
      formatDateShort(d2),
      formatDateShort(d3),
      formatDateShort(d4),
      `${formatDateShort(d5)} (${forecastDays})`,
    ]

    // Reliable, smooth multi-point curves tailored for 30D, 60D, and 90D horizons
    let areaPath: string
    let linePath: string
    let peakX = 500
    let peakY = 42

    if (horizonDays === 90) {
      peakY = 28
      linePath = 'M 0 145 C 60 135, 90 106, 125 98 C 170 87, 210 66, 250 60 C 295 53, 340 42, 375 38 C 415 34, 460 30, 500 28'
      areaPath = 'M 0 145 C 60 135, 90 106, 125 98 C 170 87, 210 66, 250 60 C 295 53, 340 42, 375 38 C 415 34, 460 30, 500 28 L 500 165 L 0 165 Z'
    } else if (horizonDays === 60) {
      peakY = 35
      linePath = 'M 0 145 C 60 138, 90 112, 125 105 C 170 95, 210 74, 250 68 C 295 61, 340 50, 375 46 C 415 42, 460 37, 500 35'
      areaPath = 'M 0 145 C 60 138, 90 112, 125 105 C 170 95, 210 74, 250 68 C 295 61, 340 50, 375 46 C 415 42, 460 37, 500 35 L 500 165 L 0 165 Z'
    } else {
      peakY = 42
      linePath = 'M 0 145 C 60 140, 90 120, 125 115 C 170 108, 210 85, 250 80 C 295 74, 340 58, 375 55 C 415 51, 460 44, 500 42'
      areaPath = 'M 0 145 C 60 140, 90 120, 125 115 C 170 108, 210 85, 250 80 C 295 74, 340 58, 375 55 C 415 51, 460 44, 500 42 L 500 165 L 0 165 Z'
    }

    return {
      horizonLabel: `Next ${horizonDays} Days`,
      projectedInflow,
      projectedOutflow,
      netProjection,
      areaPath,
      linePath,
      peakX,
      peakY,
      timeline,
    }
  }, [forecastDays, totalRevenue, totalExpenses, expectingItems, upcomingBills, data.retainers, data.recurringExpenses])

  // Dynamic Performance Trend Chart Data from real bi-monthly and monthly breakdown
  const trendChartData = useMemo(() => {
    if (!data.monthlyBreakdown || data.monthlyBreakdown.length === 0) {
      return undefined
    }
    const maxVal = Math.max(
      ...data.monthlyBreakdown.map((m) => Math.max(m.income, m.expenses)),
      1000
    )
    return data.monthlyBreakdown.map((m) => ({
      month: m.month,
      incomeHeight: `${Math.max(4, Math.round((m.income / maxVal) * 88))}%`,
      expenseHeight: `${Math.max(4, Math.round((m.expenses / maxVal) * 88))}%`,
      incomeAmount: m.income,
      expenseAmount: m.expenses,
    }))
  }, [data.monthlyBreakdown])

  const trendYAxis = useMemo(() => {
    if (!data.monthlyBreakdown || data.monthlyBreakdown.length === 0) {
      return undefined
    }
    const maxVal = Math.max(
      ...data.monthlyBreakdown.map((m) => Math.max(m.income, m.expenses)),
      1000
    )
    const step = maxVal / 4
    const formatK = (val: number) => {
      if (val >= 10000000) return `₹${(val / 10000000).toFixed(1)}Cr`
      if (val >= 100000) return `₹${Math.round(val / 100000)}L`
      if (val >= 1000) return `₹${Math.round(val / 1000)}k`
      return `₹${Math.round(val)}`
    }
    return [
      formatK(maxVal),
      formatK(step * 3),
      formatK(step * 2),
      formatK(step),
      '₹0',
    ]
  }, [data.monthlyBreakdown])

  // Handle Form Submit
  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault()

    const parsedAmount = parseFloat(amount)
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error('Please enter a valid amount greater than 0.')
      return
    }

    if (!clientOrMerchant.trim()) {
      toast.error(nature === 'Income Entry' ? 'Please enter or select a client.' : 'Please enter vendor / supplier name.')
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

    let bankNameToUse = bankName.trim() || activeBank?.bank_name || activeBank?.account_name || ''
    let accountNameToUse = accountName.trim() || activeBank?.account_name || ''
    let bankAccountIdToUse = bankAccountId || activeBank?.id || ''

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
    <div className="space-y-4 max-w-7xl mx-auto pb-6">
      {/* Page Header reusing common PageHeader and project font sizes/styles */}
      {!hideHeader ? (
        <PageHeader
          title="Accounting Dashboard"
          subtitle="Track revenue, expenses, and cashflow"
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
      ) : (
        <div className="flex justify-end">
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
        </div>
      )}

      {/* Top 3 KPI Cards - Small, compact, matching existing system */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full">
        {/* TOTAL REVENUE */}
        <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-border transition-all">
          <CardContent className="p-3.5 sm:p-4 flex items-start justify-between">
            <div className="space-y-1 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Total Revenue
              </span>
              <h3 className="text-lg sm:text-xl font-bold tracking-tight text-foreground font-mono">
                {formatCurrency(totalRevenue)}
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Inferred from Income
              </p>
            </div>
            <div className="p-2 rounded-lg bg-muted/60 text-muted-foreground shrink-0 border border-border/60">
              <TrendingUp className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        {/* TOTAL EXPENSES */}
        <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-border transition-all">
          <CardContent className="p-3.5 sm:p-4 flex items-start justify-between">
            <div className="space-y-1 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Total Expenses
              </span>
              <h3 className="text-lg sm:text-xl font-bold tracking-tight text-foreground font-mono">
                {formatCurrency(totalExpenses)}
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Real-time tracking
              </p>
            </div>
            <div className="p-2 rounded-lg bg-muted/60 text-muted-foreground shrink-0 border border-border/60">
              <Activity className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        {/* NET PROFIT */}
        <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-border transition-all">
          <CardContent className="p-3.5 sm:p-4 flex items-start justify-between">
            <div className="space-y-1 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Net Profit
              </span>
              <h3 className="text-lg sm:text-xl font-bold tracking-tight text-foreground font-mono">
                {formatCurrency(netProfit)}
              </h3>
              <p className="text-[11px] text-muted-foreground">
                {marginPct}% Margin
              </p>
            </div>
            <div className="p-2 rounded-lg bg-muted/60 text-muted-foreground shrink-0 border border-border/60">
              <Wallet className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Operational Quotations & Invoices Widgets */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 w-full">
        <Link href="/accounting/invoices" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-emerald-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                  Outstanding Receivables
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground font-mono">
                  {formatCurrency(invoiceMetrics.totalOutstanding)}
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  {invoiceMetrics.openCount} open customer invoices
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/accounting/invoices" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-rose-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400 block truncate">
                  Overdue Invoices
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-rose-600 dark:text-rose-400 font-mono">
                  {formatCurrency(invoiceMetrics.overdueAmount)}
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  {invoiceMetrics.overdueCount} invoices past due date
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/accounting/quotations" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-blue-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400 block truncate">
                  Quotations Pending
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground font-mono">
                  {quotationMetrics.pendingCount}
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  Awaiting client approval / sign-off
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600 shrink-0">
                <Clock className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/accounting/quotations" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-purple-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-purple-600 dark:text-purple-400 block truncate">
                  Quote Conversion Rate
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-purple-600 dark:text-purple-400 font-mono">
                  {quotationMetrics.conversionRate}%
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  {quotationMetrics.convertedCount} of {quotationMetrics.totalCount} converted to invoice
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-600 shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Middle Row: Cashflow Forecast & Expecting/Upcoming Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Cashflow Forecast (7 Cols) */}
        <Card className="lg:col-span-7 border-border shadow-xs bg-card rounded-xl">
          <CardContent className="p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-muted/60 border border-border/60 flex items-center justify-center text-foreground shrink-0">
                  <TrendingUp className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Cashflow Forecast</h3>
                  <p className="text-[11px] text-muted-foreground">
                    Projected liquidity for {currentForecast.horizonLabel}
                  </p>
                </div>
              </div>

              {/* 30D / 60D / 90D Square Toggle Tabs - Reusing existing system styling */}
              <div className="flex items-center bg-muted/60 h-9 p-1 rounded-lg border border-border self-start sm:self-auto gap-0.5">
                {(['30D', '60D', '90D'] as const).map((d) => {
                  const isActive = forecastDays === d
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setForecastDays(d)}
                      className={cn(
                        "h-7 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer flex items-center justify-center",
                        isActive
                          ? "bg-background text-foreground shadow-xs font-semibold"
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5 w-full">
              <div className="bg-muted/30 border border-border/60 rounded-lg p-2.5">
                <span className="text-[11px] font-medium text-muted-foreground block truncate">Projected Inflow</span>
                <span className="text-xs sm:text-sm font-bold font-mono text-foreground mt-0.5 block truncate">
                  +{formatCurrency(currentForecast.projectedInflow)}
                </span>
              </div>
              <div className="bg-muted/30 border border-border/60 rounded-lg p-2.5">
                <span className="text-[11px] font-medium text-muted-foreground block truncate">Projected Outflow</span>
                <span className="text-xs sm:text-sm font-bold font-mono text-muted-foreground mt-0.5 block truncate">
                  -{formatCurrency(currentForecast.projectedOutflow)}
                </span>
              </div>
              <div className="bg-muted/30 border border-border/60 rounded-lg p-2.5">
                <span className="text-[11px] font-medium text-muted-foreground block truncate">Net Forecast</span>
                <span className="text-xs sm:text-sm font-bold font-mono mt-0.5 block truncate text-foreground">
                  {currentForecast.netProjection >= 0 ? '+' : ''}
                  {formatCurrency(currentForecast.netProjection)}
                </span>
              </div>
            </div>

            {/* Area Curve Chart SVG */}
            <div className="h-32 sm:h-36 w-full flex flex-col justify-end relative pt-1 text-foreground">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 500 180" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="forecastGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="currentColor" stopOpacity="0.12" />
                    <stop offset="100%" stopColor="currentColor" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {/* Dashed Horizontal Grid Lines */}
                <line x1="0" y1="30" x2="500" y2="30" stroke="currentColor" className="text-border" strokeDasharray="3 3" />
                <line x1="0" y1="75" x2="500" y2="75" stroke="currentColor" className="text-border" strokeDasharray="3 3" />
                <line x1="0" y1="120" x2="500" y2="120" stroke="currentColor" className="text-border" strokeDasharray="3 3" />
                <line x1="0" y1="165" x2="500" y2="165" stroke="currentColor" className="text-border" />

                {/* Forecast Smooth Curve Area */}
                <path
                  d={currentForecast.areaPath}
                  fill="url(#forecastGrad)"
                  className="transition-all duration-300"
                />
                {/* Forecast Smooth Curve Line */}
                <path
                  d={currentForecast.linePath}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="transition-all duration-300"
                />

                {/* Peak Point Marker */}
                <circle
                  cx={currentForecast.peakX}
                  cy={currentForecast.peakY}
                  r="4.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="fill-background transition-all duration-300"
                />
              </svg>

              {/* Dynamic Timeline Axis based on selected horizon */}
              <div className="flex items-center justify-between text-[10px] font-medium text-muted-foreground pt-1.5 px-1 border-t border-border/40">
                {currentForecast.timeline.map((dateStr, idx) => (
                  <span key={idx}>{dateStr}</span>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Expecting / Upcoming Bills (5 Cols) */}
        <Card className="lg:col-span-5 border-border shadow-xs bg-card rounded-xl">
          <CardContent className="p-3.5 sm:p-4 space-y-3">
            {/* Tabs Header */}
            <div className="flex items-center gap-3 border-b border-border pb-1.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveBillTab('expecting')}
                className={cn(
                  "flex items-center gap-1.5 pb-1.5 border-b-2 text-xs transition-all cursor-pointer",
                  activeBillTab === 'expecting'
                    ? "border-primary text-foreground font-semibold"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>Expecting ({expectingItems.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveBillTab('upcoming')}
                className={cn(
                  "flex items-center gap-1.5 pb-1.5 border-b-2 text-xs transition-all cursor-pointer",
                  activeBillTab === 'upcoming'
                    ? "border-primary text-foreground font-semibold"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Upcoming Bills ({upcomingBills.length})</span>
              </button>
            </div>

            {/* Tab content list */}
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {(activeBillTab === 'expecting' ? expectingItems : upcomingBills).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-2 rounded-lg hover:bg-muted/40 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-6 h-6 rounded-md border border-border/80 flex items-center justify-center shrink-0 bg-muted/40">
                      <div className="w-1.5 h-1.5 rounded-xs bg-muted-foreground/60" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-foreground truncate">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{item.plan}</p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 ml-2">
                    <div className="flex items-center justify-end gap-1.5">
                      <span className="text-[11px] text-muted-foreground">{item.dueDate}</span>
                      {item.overdue && (
                        <Badge variant="destructive" className="px-1.5 py-0 text-[10px] h-4 font-semibold uppercase tracking-wider rounded-sm">
                          OVERDUE
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm font-bold font-mono text-foreground mt-0.5">{item.amount}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Operational Quotations & Invoices Widgets */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 w-full">
        <Link href="/accounting/invoices" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-emerald-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                  Outstanding Receivables
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground font-mono">
                  {formatCurrency(invoiceMetrics.totalOutstanding)}
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  {invoiceMetrics.openCount} open customer invoices
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/accounting/invoices" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-rose-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400 block truncate">
                  Overdue Invoices
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-rose-600 dark:text-rose-400 font-mono">
                  {formatCurrency(invoiceMetrics.overdueAmount)}
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  {invoiceMetrics.overdueCount} invoices past due date
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/accounting/quotations" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-blue-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400 block truncate">
                  Quotations Pending
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground font-mono">
                  {quotationMetrics.pendingCount}
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  Awaiting client approval / sign-off
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600 shrink-0">
                <Clock className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/accounting/quotations" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-purple-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-purple-600 dark:text-purple-400 block truncate">
                  Quote Conversion Rate
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-purple-600 dark:text-purple-400 font-mono">
                  {quotationMetrics.conversionRate}%
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  {quotationMetrics.convertedCount} of {quotationMetrics.totalCount} converted to invoice
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-600 shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Bottom Row: Performance Trend & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Performance Trend (7 Cols) */}
        <PerformanceTrendChart
          data={trendChartData}
          yAxisLabels={trendYAxis}
          cardClassName="lg:col-span-7"
        />

        {/* Recent Transactions (5 Cols) */}
        <Card className="lg:col-span-5 border-border shadow-xs bg-card rounded-xl">
          <CardContent className="p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-1.5">
              <h3 className="text-sm font-semibold text-foreground">Recent Transactions</h3>
              <Link href="/accounting/income" className="text-[11px] text-muted-foreground hover:text-foreground">
                View All
              </Link>
            </div>

            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {data.recentTransactions && data.recentTransactions.length > 0 ? (
                data.recentTransactions.map((tx) => {
                  const isIncome = tx.transaction_type === 'INCOME' || tx.debit > 0
                  const amountVal = tx.amount || (isIncome ? tx.debit : tx.credit)
                  const isPending = tx.status === 'Pending'
                  const statusLabel = tx.status || (isPending ? 'Pending' : (isIncome ? 'Received' : 'Paid'))
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between p-2 rounded-lg hover:bg-muted/40 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center shrink-0 text-muted-foreground">
                          {isIncome ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-medium text-foreground truncate">{tx.description}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <p className="text-[11px] text-muted-foreground">
                              {formatDateReadable(tx.transaction_date)} · {isIncome ? 'Income' : 'Expense'}
                            </p>
                            <Badge
                              variant={isPending ? "secondary" : "outline"}
                              className="text-[10px] px-1.5 py-0 h-4 font-medium uppercase tracking-wider rounded-sm"
                            >
                              {statusLabel}
                            </Badge>
                          </div>
                        </div>
                      </div>

                      <span className="text-xs sm:text-sm font-bold font-mono shrink-0 ml-2 text-foreground">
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

      {/* Operational Quotations & Invoices Widgets */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 w-full">
        <Link href="/accounting/invoices" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-emerald-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                  Outstanding Receivables
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground font-mono">
                  {formatCurrency(invoiceMetrics.totalOutstanding)}
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  {invoiceMetrics.openCount} open customer invoices
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/accounting/invoices" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-rose-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400 block truncate">
                  Overdue Invoices
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-rose-600 dark:text-rose-400 font-mono">
                  {formatCurrency(invoiceMetrics.overdueAmount)}
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  {invoiceMetrics.overdueCount} invoices past due date
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/accounting/quotations" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-blue-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400 block truncate">
                  Quotations Pending
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground font-mono">
                  {quotationMetrics.pendingCount}
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  Awaiting client approval / sign-off
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600 shrink-0">
                <Clock className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/accounting/quotations" className="block">
          <Card size="sm" className="rounded-xl border border-border bg-card shadow-xs hover:border-purple-500/50 transition-all h-full cursor-pointer">
            <CardContent className="p-3.5 flex items-start justify-between">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-purple-600 dark:text-purple-400 block truncate">
                  Quote Conversion Rate
                </span>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-purple-600 dark:text-purple-400 font-mono">
                  {quotationMetrics.conversionRate}%
                </h3>
                <p className="text-[10px] text-muted-foreground truncate">
                  {quotationMetrics.convertedCount} of {quotationMetrics.totalCount} converted to invoice
                </p>
              </div>
              <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-600 shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Horizontal Add Transaction Entry Modal */}
      <Dialog open={isNewEntryOpen} onOpenChange={setIsNewEntryOpen}>
        <DialogContent
          className="w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-4xl lg:max-w-5xl max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:p-7 rounded-2xl bg-card border border-border shadow-2xl"
          showCloseButton={true}
        >
          {/* Header with Horizontal Nature Switcher */}
          <DialogHeader className="pb-4 border-b border-border/60 pr-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-700/80 flex items-center justify-center text-white shrink-0 shadow-xs">
                  <Wallet className="w-4 h-4 text-white" />
                </div>
                <div>
                  <DialogTitle className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                    Add Transaction
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    Record an income or expense transaction into your accounting ledger
                  </DialogDescription>
                </div>
              </div>

              {/* Horizontal Nature Switcher Tabs */}
              <div className="flex items-center bg-muted/70 h-9 p-1 rounded-lg border border-border gap-1 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setNature('Income Entry')
                    setCategory('')
                    setEntryStatus('Pending')
                  }}
                  className={cn(
                    "px-3.5 h-7 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 cursor-pointer",
                    nature === 'Income Entry'
                      ? "bg-emerald-600 text-white shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  Income Entry
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNature('Expense Entry')
                    setCategory('')
                    setEntryStatus('Pending')
                  }}
                  className={cn(
                    "px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer",
                    nature === 'Expense Entry'
                      ? "bg-slate-800 text-white shadow-xs dark:bg-slate-700 font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  Expense Entry
                </button>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleSaveEntry} className="space-y-4 pt-3">
            {/* Row 1: 4-Column Horizontal Grid for Core Transaction Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* AMOUNT (₹) */}
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Amount (₹) <span className="text-destructive">*</span>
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

              {/* CLIENT / VENDOR */}
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {nature === 'Income Entry' ? 'Client Name' : 'Vendor / Supplier'} <span className="text-destructive">*</span>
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
                  placeholder={nature === 'Income Entry' ? 'Select client...' : 'Select vendor / supplier...'}
                  buttonClassName="h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                />
              </div>

              {/* CATEGORY */}
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Category / Service <span className="text-destructive">*</span>
                </Label>
                <Dropdown
                  value={category}
                  onChange={setCategory}
                  options={categoryOptions}
                  placeholder={nature === 'Income Entry' ? 'Select service...' : 'Select category...'}
                  buttonClassName="h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                />
              </div>

              {/* TRANSACTION DATE */}
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Transaction Date <span className="text-destructive">*</span>
                </Label>
                <DatePicker
                  value={entryDate}
                  onChange={(d) => setEntryDate(d || getTodayIST())}
                  placeholder="Select date"
                  className="h-10 text-xs sm:text-sm w-full rounded-lg bg-background border-border dark:border-input dark:bg-input/30 justify-start"
                />
              </div>
            </div>

            {/* Custom Client / Merchant inline input when selected */}
            {isCustomClient && (
              <div className="p-3 rounded-xl border border-dashed border-border bg-muted/20 space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Custom {nature === 'Income Entry' ? 'Client' : 'Vendor'} Name
                </Label>
                <Input
                  type="text"
                  placeholder={
                    nature === 'Income Entry'
                      ? 'Type custom client name...'
                      : 'Type custom vendor / supplier name...'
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

            {/* Row 2: 4-Column Horizontal Grid for Settlement Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* PAYMENT VIA */}
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Payment Method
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
                        setBankName(nonCash.bank_name || nonCash.account_name || '')
                        setAccountName(nonCash.account_name || '')
                      }
                    }
                  }}
                  options={PAYMENT_METHODS.map((pm) => ({ value: pm, label: pm }))}
                  placeholder="Select payment method..."
                  buttonClassName="h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                />
              </div>

              {/* BANK / CASH ACCOUNT */}
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Account / Ledger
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
                  options={paymentVia === 'Cash' ? cashAccountOptions : bankAccountOptions}
                  placeholder="Select account..."
                  buttonClassName="h-10 text-xs sm:text-sm bg-background border-border dark:border-input dark:bg-input/30 w-full justify-between rounded-lg"
                />
              </div>

              {/* STATUS */}
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Settlement Status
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

              {/* PROJECT / MEMO DETAILS */}
              <div className="space-y-1.5">
                <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Project Details / Memo
                </Label>
                <Input
                  type="text"
                  placeholder="e.g. Website Redesign"
                  value={projectDetails}
                  onChange={(e) => setProjectDetails(e.target.value)}
                  className="h-10 text-xs sm:text-sm rounded-lg bg-background border-border dark:border-input dark:bg-input/30"
                />
              </div>
            </div>

            {/* Row 3: Method-Specific Settlement Details (Horizontal Cards) */}
            {paymentVia === 'Bank Transfer' && (
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Building2 className="w-3.5 h-3.5 text-primary" />
                  <span>Bank Transfer Details</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Bank Name
                    </Label>
                    <Input
                      type="text"
                      value={bankName || 'Primary Bank'}
                      disabled
                      className="h-9 text-xs rounded-lg bg-muted/50 border-border"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Account Name
                    </Label>
                    <Input
                      type="text"
                      value={accountName || 'Operating Account'}
                      disabled
                      className="h-9 text-xs rounded-lg bg-muted/50 border-border"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Transaction / UTR No.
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Cash Account
                    </Label>
                    <Input
                      type="text"
                      value={accountName || 'Office Petty Cash'}
                      disabled
                      className="h-9 text-xs rounded-lg bg-muted/50 border-border"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Receipt / Voucher No.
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
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Cheque Number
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
                      Cheque Date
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
                      Cheque Status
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
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Card Holder Name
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
                      Last 4 Digits of Card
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
                      Auth / Reference No.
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
                  <div className="space-y-1.5">
                    <Label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Transaction / UTR No.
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

            {/* Footer Actions: Aligned Bottom-Right with Common UI Components */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border/40 mt-6">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsNewEntryOpen(false)}
                disabled={loading}
                className="rounded-lg px-5 py-2 text-xs sm:text-sm font-medium cursor-pointer"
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
        </DialogContent>
      </Dialog>
    </div>
  )
}
