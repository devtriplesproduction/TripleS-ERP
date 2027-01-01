'use server'

import { addDays, eachDayOfInterval, eachMonthOfInterval, endOfMonth, format, startOfDay, startOfMonth, subMonths } from 'date-fns'
import fs from 'fs'
import path from 'path'
import { revalidatePath } from 'next/cache'
import {
  ACCOUNTING_STORE_PATH,
  readAccountingStoreRaw,
  writeAccountingStoreRaw,
  syncAccountingStoreFromCloud,
} from '@/lib/utils/accounting-store'
import { requireAccountingAdmin } from '@/lib/permissions/accounting'
import {
  ALL_CONTENT_SERVICES,
  ALL_DEVELOPMENT_SERVICES,
  ALL_PROJECT_SERVICES,
} from '@/lib/constants/project-services'
import {
  getIncomeRecords,
  getExpenseRecords,
  getReceivables,
  getRetainerContracts,
  getRecurringExpenses,
  getBankAccounts,
  createIncomeAction,
  markReceivablePaidAction,
  toggleReceivableHoldAction,
  extendReceivableDateAction,
  updateExpenseAction,
} from '@/lib/actions/accounting'
import { getInvoices, getQuotations } from '@/lib/actions/accounting-documents'
import { getClients } from '@/lib/actions/clients'
import { createAdminClient } from '@/lib/supabase/server'

export interface LedgerlyForecastPoint {
  name: string
  income: number
  expense: number
}

export interface LedgerlyBarPoint {
  name: string
  income: number
  expense: number
}

export interface LedgerlyScheduleItem {
  id: string
  title: string
  subtitle: string
  amount: number
  due: string
  rawDate: string
  status: string
  type: 'receivable' | 'payable'
  source: 'receivable' | 'invoice' | 'expense'
}

export interface LedgerlyRecentTx {
  id: string
  name: string
  type: string
  amount: number
  date: string
  direction: 'inbound' | 'outbound'
}

export interface LedgerlyDashboardPayload {
  financials: {
    revenue: number
    expenses: number
    netProfit: number
    margin: number
  }
  monthlyFinancials?: {
    revenue: number
    expenses: number
    netProfit: number
    margin: number
  }
  performanceTrend: LedgerlyBarPoint[]
  receivables: LedgerlyScheduleItem[]
  payables: LedgerlyScheduleItem[]
  recentTransactions: LedgerlyRecentTx[]
  clients: Array<{ id: string; name: string }>
  bankAccounts?: Array<{
    id: string
    account_name: string
    bank_name: string | null
    account_type: string
    current_balance: number
    status: string
  }>
}

function toSafeDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null
  const d = new Date(dateStr)
  return isNaN(d.getTime()) ? null : d
}

export async function getLedgerlyDashboardPayloadAction(): Promise<{
  success: boolean
  data?: LedgerlyDashboardPayload
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  try {
    const [incomeRes, expensesRes, invoicesRes, receivablesRes, retainersRes, recurringExpRes, clientsRes, banksRes] = await Promise.all([
      getIncomeRecords(),
      getExpenseRecords(),
      getInvoices(),
      getReceivables(),
      getRetainerContracts(),
      getRecurringExpenses(),
      getClients().catch(() => ({ success: false, data: [] })),
      getBankAccounts().catch(() => ({ success: false, data: [] })),
    ])

    const incomeList = incomeRes.data || []
    const expenseList = expensesRes.data || []
    const invoiceList = invoicesRes.data || []
    const receivableList = receivablesRes.data || []
    const retainerList = retainersRes.data || []
    const recurringExpenseList = recurringExpRes.data || []

    // 1. KPI Financials (Cash Basis: all received income vs paid expenses)
    const receivedIncomeList = incomeList.filter(
      (item) => item.status !== 'Pending' && item.cheque_status !== 'Pending'
    )
    const revenue = receivedIncomeList.reduce((sum, item) => sum + Number(item.total_amount ?? item.amount ?? 0), 0)
    const expenses = expenseList
      .filter((e) => !e.cheque_status || e.cheque_status === 'Cleared' || e.payment_method !== 'Cheque')
      .reduce((sum, item) => sum + Number(item.total_amount ?? item.amount ?? 0), 0)
    const netProfit = revenue - expenses
    const margin = revenue > 0 ? (netProfit / revenue) * 100 : 0

    // 1b. Current Month Financials
    const currentMonthPrefix = format(new Date(), 'yyyy-MM')
    const monthRevenue = receivedIncomeList
      .filter((item) => (item.income_date || '').startsWith(currentMonthPrefix))
      .reduce((sum, item) => sum + Number(item.total_amount ?? item.amount ?? 0), 0)
    const monthExpenses = expenseList
      .filter(
        (e) =>
          (e.expense_date || '').startsWith(currentMonthPrefix) &&
          (!e.cheque_status || e.cheque_status === 'Cleared' || e.payment_method !== 'Cheque')
      )
      .reduce((sum, item) => sum + Number(item.total_amount ?? item.amount ?? 0), 0)
    const monthNetProfit = monthRevenue - monthExpenses
    const monthMargin = monthRevenue > 0 ? (monthNetProfit / monthRevenue) * 100 : 0

    // 2. Performance Trend (Last 12 Months)
    const today = new Date()
    const start12 = startOfMonth(subMonths(today, 11))
    const end12 = endOfMonth(today)
    const monthlyMap = new Map<string, { income: number; expense: number }>()

    const months = eachMonthOfInterval({ start: start12, end: end12 })
    months.forEach((m) => {
      monthlyMap.set(format(m, 'MMM yyyy'), { income: 0, expense: 0 })
    })

    incomeList.forEach((item) => {
      const d = toSafeDate(item.income_date)
      if (!d) return
      const key = format(d, 'MMM yyyy')
      if (monthlyMap.has(key)) {
        const cur = monthlyMap.get(key)!
        monthlyMap.set(key, { ...cur, income: cur.income + Number(item.total_amount ?? item.amount ?? 0) })
      }
    })

    expenseList.forEach((item) => {
      const d = toSafeDate(item.expense_date)
      if (!d) return
      const key = format(d, 'MMM yyyy')
      if (monthlyMap.has(key)) {
        const cur = monthlyMap.get(key)!
        monthlyMap.set(key, { ...cur, expense: cur.expense + Number(item.total_amount ?? item.amount ?? 0) })
      }
    })

    const performanceTrend: LedgerlyBarPoint[] = Array.from(monthlyMap.entries()).map(([name, values]) => ({
      name,
      income: values.income,
      expense: values.expense,
    }))

    // 3. Financial Schedule (Receivables & Payables)
    const todayStr = format(today, 'yyyy-MM-dd')

    const scheduleReceivables: LedgerlyScheduleItem[] = []
    receivableList
      .filter((r) => r.status !== 'Received')
      .forEach((r) => {
        const rawDate = r.expected_date || todayStr
        scheduleReceivables.push({
          id: r.id,
          title: r.client_name || 'Client',
          subtitle: r.project_plan || r.notes || 'Receivable',
          amount: Number(r.amount || 0),
          due: toSafeDate(rawDate)?.toLocaleDateString() || rawDate,
          rawDate,
          status: r.status || 'PENDING',
          type: 'receivable',
          source: 'receivable',
        })
      })

    invoiceList
      .filter((inv) => inv.status !== 'PAID' && inv.status !== 'CANCELLED' && Number(inv.amount_due) > 0)
      .forEach((inv) => {
        const rawDate = inv.due_date || inv.invoice_date || todayStr
        scheduleReceivables.push({
          id: inv.id,
          title: inv.client_name || 'Client',
          subtitle: `${inv.invoice_number} • ${inv.project_name || 'Invoice'}`,
          amount: Number(inv.amount_due || inv.grand_total || 0),
          due: toSafeDate(rawDate)?.toLocaleDateString() || rawDate,
          rawDate,
          status: inv.status === 'OVERDUE' ? 'OVERDUE' : 'EXPECTED',
          type: 'receivable',
          source: 'invoice',
        })
      })

    // Include pending/expected milestones & billing cycles from Active Recurring Income contracts
    retainerList
      .filter((c) => c.status === 'Active')
      .forEach((contract) => {
        ;(contract.billing_history || []).forEach((bill) => {
          if (bill.status === 'Paid') return
          const unpaidMilestones = (bill.milestones || []).filter((ms) => ms.status !== 'PAID')
          if (unpaidMilestones.length > 0) {
            unpaidMilestones.forEach((ms) => {
              const rawDate = ms.expected_date || ms.date || bill.period_start || todayStr
              scheduleReceivables.push({
                id: ms.id,
                title: contract.client_name || 'Client',
                subtitle: `${contract.contract_name} • ${ms.milestone_label}`,
                amount: Number(ms.amount || 0),
                due: toSafeDate(rawDate)?.toLocaleDateString() || rawDate,
                rawDate,
                status: rawDate < todayStr ? 'OVERDUE' : 'EXPECTED',
                type: 'receivable',
                source: 'receivable',
              })
            })
          } else {
            const rawDate = bill.period_end || bill.period_start || todayStr
            scheduleReceivables.push({
              id: bill.id,
              title: contract.client_name || 'Client',
              subtitle: `${contract.contract_name} • ${bill.month_label}`,
              amount: Number(bill.amount || contract.monthly_price || 0),
              due: toSafeDate(rawDate)?.toLocaleDateString() || rawDate,
              rawDate,
              status: rawDate < todayStr ? 'OVERDUE' : 'EXPECTED',
              type: 'receivable',
              source: 'receivable',
            })
          }
        })
      })

    const future45Str = format(addDays(today, 45), 'yyyy-MM-dd')
    const upcomingReceivables = scheduleReceivables
      .filter((item) => item.rawDate >= todayStr && item.rawDate <= future45Str)
      .sort((a, b) => a.rawDate.localeCompare(b.rawDate))

    const schedulePayables: LedgerlyScheduleItem[] = expenseList
      .filter((e) => (e.due_date && e.due_date >= todayStr) || e.expense_date > todayStr || e.cheque_status === 'Pending')
      .map((e) => {
        const rawDate = e.due_date || e.expense_date
        return {
          id: e.id,
          title: e.vendor_payee || e.description || 'Unknown Vendor',
          subtitle: e.category || 'Expense',
          amount: Number(e.total_amount ?? e.amount ?? 0),
          due: toSafeDate(rawDate)?.toLocaleDateString() || rawDate,
          rawDate,
          status: e.cheque_status === 'Pending' ? 'PENDING' : 'SCHEDULED',
          type: 'payable' as const,
          source: 'expense' as const,
        }
      })

    // Include active Recurring Expense rules in Dashboard Payables widget
    recurringExpenseList
      .filter((r) => r.status === 'Active' && Number(r.monthly_amount) > 0)
      .forEach((rule) => {
        const dueDay = Math.min(Math.max(1, Number(rule.due_day_of_month) || 1), 28)
        const baseNow = new Date()
        let dueDate = new Date(baseNow.getFullYear(), baseNow.getMonth(), dueDay)
        let rawDate = format(dueDate, 'yyyy-MM-dd')

        if (rule.first_payment_date && rule.first_payment_date > rawDate) {
          rawDate = rule.first_payment_date
        } else if (rawDate < todayStr && rule.payment_mode === 'autopay') {
          dueDate = new Date(baseNow.getFullYear(), baseNow.getMonth() + 1, dueDay)
          rawDate = format(dueDate, 'yyyy-MM-dd')
        }

        schedulePayables.push({
          id: rule.id,
          title: rule.internal_name || rule.vendor_name || 'Recurring Expense',
          subtitle: `${rule.category || 'Expense'} • ${rule.payment_mode === 'autopay' ? 'Auto Pay' : 'Manual Pay'}`,
          amount: Number(rule.monthly_amount || 0),
          due: toSafeDate(rawDate)?.toLocaleDateString() || rawDate,
          rawDate,
          status:
            rule.payment_mode === 'autopay'
              ? 'AUTOPAY'
              : rawDate < todayStr
                ? 'PENDING'
                : 'SCHEDULED',
          type: 'payable',
          source: 'expense',
        })
      })

    schedulePayables.sort((a, b) => a.rawDate.localeCompare(b.rawDate))
    const topPayables = schedulePayables.slice(0, 50)

    // 4. Recent Transactions (Past 45 days Received Income + Paid Expenses)
    const past45Str = format(addDays(today, -45), 'yyyy-MM-dd')
    const formattedIncome: LedgerlyRecentTx[] = incomeList
      .filter((i) => i.income_date >= past45Str && i.income_date <= todayStr)
      .slice(0, 25)
      .map((i) => ({
        id: i.id,
        name: i.customer_name || i.description || i.category || 'Income',
        type: 'Income',
        amount: Number(i.total_amount ?? i.amount ?? 0),
        date: i.income_date,
        direction: 'inbound',
      }))

    const formattedExpenses: LedgerlyRecentTx[] = expenseList
      .filter((e) => e.expense_date >= past45Str && e.expense_date <= todayStr)
      .slice(0, 25)
      .map((e) => ({
        id: e.id,
        name: e.vendor_payee || e.description || e.category || 'Expense',
        type: 'Expense',
        amount: Number(e.total_amount ?? e.amount ?? 0),
        date: e.expense_date,
        direction: 'outbound',
      }))

    const recentTransactions = [...formattedIncome, ...formattedExpenses]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 50)

    const clients = (clientsRes.data || []).map((c: any) => ({
      id: c.id,
      name: c.name,
    }))

    const bankAccounts = (banksRes.data || [])
      .filter((b) => b.status === 'Active')
      .map((b) => ({
        id: b.id,
        account_name: b.account_name,
        bank_name: b.bank_name,
        account_type: b.account_type,
        current_balance: Number(b.current_balance || 0),
        status: b.status,
      }))

    return {
      success: true,
      data: {
        financials: { revenue, expenses, netProfit, margin },
        monthlyFinancials: {
          revenue: monthRevenue,
          expenses: monthExpenses,
          netProfit: monthNetProfit,
          margin: monthMargin,
        },
        performanceTrend,
        receivables: upcomingReceivables.slice(0, 50),
        payables: topPayables,
        recentTransactions,
        clients,
        bankAccounts,
      },
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load dashboard data' }
  }
}

export async function getLedgerlyForecastAction(daysInput = 30): Promise<{
  success: boolean
  data?: LedgerlyForecastPoint[]
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  try {
    const days = [30, 60, 90].includes(daysInput) ? daysInput : 30
    const today = startOfDay(new Date())
    const horizon = addDays(today, days)
    const startStr = format(today, 'yyyy-MM-dd')
    const endStr = format(horizon, 'yyyy-MM-dd')

    const [receivablesRes, invoicesRes, expensesRes, retainersRes, recurringExpRes] = await Promise.all([
      getReceivables(),
      getInvoices(),
      getExpenseRecords({ startDate: startStr, endDate: endStr }),
      getRetainerContracts(),
      getRecurringExpenses(),
    ])

    const expectedInItems: Array<{ date: string; amount: number }> = []

      ; (receivablesRes.data || [])
        .filter((r) => r.status !== 'Received')
        .forEach((r) => {
          const d = r.expected_date
          if (d && d >= startStr && d <= endStr) {
            expectedInItems.push({ date: d, amount: Number(r.amount || 0) })
          }
        })

      ; (invoicesRes.data || [])
        .filter((inv) => inv.status !== 'PAID' && inv.status !== 'CANCELLED' && Number(inv.amount_due) > 0)
        .forEach((inv) => {
          const d = inv.due_date || inv.invoice_date
          if (d && d >= startStr && d <= endStr) {
            expectedInItems.push({ date: d, amount: Number(inv.amount_due || inv.grand_total || 0) })
          }
        })

      // Include active Retainer Contracts expected monthly billing in forecast horizon
      ; (retainersRes.data || [])
        .filter((c) => c.status === 'Active' && Number(c.monthly_price) > 0)
        .forEach((c) => {
          const start = toSafeDate(c.start_date) || today
          const billingDay = start.getDate()
          for (let mOffset = 0; mOffset <= Math.ceil(days / 28); mOffset++) {
            const candidate = new Date(today.getFullYear(), today.getMonth() + mOffset, billingDay)
            const candStr = format(candidate, 'yyyy-MM-dd')
            if (candStr >= startStr && candStr <= endStr && candStr >= c.start_date) {
              expectedInItems.push({ date: candStr, amount: Number(c.monthly_price) })
            }
          }
        })

    const expectedOutItems: Array<{ date: string; amount: number }> = (expensesRes.data || []).map((e) => ({
      date: e.due_date || e.expense_date,
      amount: Number(e.total_amount ?? e.amount ?? 0),
    }))

      // Include active Recurring Expense Rules in forecast horizon
      ; (recurringExpRes.data || [])
        .filter((r) => r.status === 'Active' && Number(r.monthly_amount) > 0)
        .forEach((r) => {
          const dueDay = Math.min(Math.max(1, Number(r.due_day_of_month) || 1), 28)
          for (let mOffset = 0; mOffset <= Math.ceil(days / 28); mOffset++) {
            const candidate = new Date(today.getFullYear(), today.getMonth() + mOffset, dueDay)
            const candStr = format(candidate, 'yyyy-MM-dd')
            if (candStr >= startStr && candStr <= endStr && candStr >= (r.first_payment_date || startStr)) {
              expectedOutItems.push({ date: candStr, amount: Number(r.monthly_amount) })
            }
          }
        })

    const NUM_POINTS = 10
    const intervalDays = Math.ceil(days / NUM_POINTS)
    const chartData: LedgerlyForecastPoint[] = []

    for (let i = 0; i < NUM_POINTS; i++) {
      const intervalStart = addDays(today, i * intervalDays)
      const intervalEnd = addDays(today, Math.min((i + 1) * intervalDays, days))
      const label =
        i === 0
          ? 'Today'
          : i === NUM_POINTS - 1
            ? format(intervalEnd, 'MMM dd')
            : format(intervalStart, 'MMM dd')

      const intervalIncome = expectedInItems
        .filter((item) => {
          const d = toSafeDate(item.date)
          return d && d >= intervalStart && d <= intervalEnd
        })
        .reduce((sum, item) => sum + item.amount, 0)

      const intervalExpense = expectedOutItems
        .filter((item) => {
          const d = toSafeDate(item.date)
          return d && d >= intervalStart && d <= intervalEnd
        })
        .reduce((sum, item) => sum + item.amount, 0)

      chartData.push({
        name: label,
        income: intervalIncome,
        expense: intervalExpense,
      })
    }

    return { success: true, data: chartData }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to compute forecast' }
  }
}

export async function getLedgerlyPerformanceTrendAction(fromStr?: string, toStr?: string): Promise<{
  success: boolean
  data?: LedgerlyBarPoint[]
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  try {
    const today = new Date()
    const startDate = fromStr ? toSafeDate(fromStr) || startOfMonth(subMonths(today, 11)) : startOfMonth(subMonths(today, 11))
    const endDate = toStr ? toSafeDate(toStr) || endOfMonth(today) : endOfMonth(today)

    const sStr = format(startDate, 'yyyy-MM-dd')
    const eStr = format(endDate, 'yyyy-MM-dd')

    const [incomeRes, expensesRes] = await Promise.all([
      getIncomeRecords({ startDate: sStr, endDate: eStr }),
      getExpenseRecords({ startDate: sStr, endDate: eStr }),
    ])

    const isSingleMonth = format(startDate, 'yyyy-MM') === format(endDate, 'yyyy-MM')
    const bucketFormat = isSingleMonth ? 'dd MMM' : 'MMM yyyy'
    const bucketMap = new Map<string, { income: number; expense: number }>()
    try {
      const buckets = isSingleMonth
        ? eachDayOfInterval({ start: startDate, end: endDate })
        : eachMonthOfInterval({ start: startDate, end: endDate })
      buckets.forEach((b) => {
        bucketMap.set(format(b, bucketFormat), { income: 0, expense: 0 })
      })
    } catch {
      bucketMap.set(format(startDate, bucketFormat), { income: 0, expense: 0 })
    }

    ; (incomeRes.data || []).forEach((item) => {
      const d = toSafeDate(item.income_date)
      if (!d) return
      const key = format(d, bucketFormat)
      if (bucketMap.has(key)) {
        const cur = bucketMap.get(key)!
        bucketMap.set(key, { ...cur, income: cur.income + Number(item.total_amount ?? item.amount ?? 0) })
      }
    })

      ; (expensesRes.data || []).forEach((item) => {
        const d = toSafeDate(item.expense_date)
        if (!d) return
        const key = format(d, bucketFormat)
        if (bucketMap.has(key)) {
          const cur = bucketMap.get(key)!
          bucketMap.set(key, { ...cur, expense: cur.expense + Number(item.total_amount ?? item.amount ?? 0) })
        }
      })

    const data: LedgerlyBarPoint[] = Array.from(bucketMap.entries()).map(([name, values]) => ({
      name,
      income: values.income,
      expense: values.expense,
    }))

    return { success: true, data }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load performance trend' }
  }
}

export async function markScheduleItemDoneAction(item: {
  id: string
  type: 'receivable' | 'payable'
  source: 'receivable' | 'invoice' | 'expense'
}): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  if (item.type === 'receivable' && item.source === 'receivable') {
    const res = await markReceivablePaidAction(item.id)
    return { success: res.success, error: res.error }
  }

  if (item.type === 'payable' && item.source === 'expense') {
    const res = await updateExpenseAction({
      id: item.id,
      cheque_status: 'Cleared',
      payment_date: format(new Date(), 'yyyy-MM-dd'),
    })
    return { success: res.success, error: res.error }
  }

  return { success: false, error: 'Please record invoice payments from the Invoices tab.' }
}


export type LedgerlyServiceStatus = 'Active' | 'Inactive' | 'Archived'

export interface LedgerlyServiceItem {
  id: string
  name: string
  department?: string
  parent_id?: string | null
  status: LedgerlyServiceStatus
  created_at: string
  updated_at: string
}

export interface LedgerlyServiceStats {
  income: number
  clients: number
  yearIncome?: number
  yearClients?: number
  directIncome?: number
  directClients?: number
}

const SERVICES_STORE_PATH = path.join(process.cwd(), 'scratch', 'accounting-services.json')
const CONTENT_SERVICE_SET = new Set(ALL_CONTENT_SERVICES.map((s) => s.toLowerCase()))
const DEV_SERVICE_SET = new Set(ALL_DEVELOPMENT_SERVICES.map((s) => s.toLowerCase()))

function inferServiceDepartment(name: string): string {
  const lower = (name || '').trim().toLowerCase()
  if (CONTENT_SERVICE_SET.has(lower)) return 'Content'
  if (DEV_SERVICE_SET.has(lower)) return 'Development'
  return ''
}

let servicesTableMissing = false

function normalizeServicesList(items: LedgerlyServiceItem[]): LedgerlyServiceItem[] {
  return items
    .map((item) => ({
      ...item,
      department: item.department || inferServiceDepartment(item.name),
      parent_id: item.parent_id ?? null,
    }))
    .filter((item) => item.department === 'Content' || item.department === 'Development')
}

function buildSeededServices(): LedgerlyServiceItem[] {
  const now = new Date().toISOString()
  return ALL_PROJECT_SERVICES.map((name, idx) => ({
    id: `svc-${idx + 1}`,
    name,
    department: inferServiceDepartment(name),
    parent_id: null,
    status: 'Active',
    created_at: now,
    updated_at: now,
  }))
}

function readServicesStore(): LedgerlyServiceItem[] {
  const store = readAccountingStoreRaw<Record<string, any>>(ACCOUNTING_STORE_PATH) || {}
  if (Array.isArray(store.services) && store.services.length > 0) {
    return normalizeServicesList(store.services as LedgerlyServiceItem[])
  }

  // One-time migration from legacy scratch/accounting-services.json if present
  const legacyParsed = readAccountingStoreRaw<LedgerlyServiceItem[]>(SERVICES_STORE_PATH)
  const initial =
    Array.isArray(legacyParsed) && legacyParsed.length > 0
      ? normalizeServicesList(legacyParsed)
      : buildSeededServices()

  writeServicesStore(initial)
  return initial
}

function writeServicesStore(items: LedgerlyServiceItem[]) {
  const store = readAccountingStoreRaw<Record<string, any>>(ACCOUNTING_STORE_PATH) || {}
  store.services = items
  writeAccountingStoreRaw(store, ACCOUNTING_STORE_PATH, false)
  try {
    writeAccountingStoreRaw(items, SERVICES_STORE_PATH, true)
  } catch {
    // ignore if legacy local scratch path is read-only
  }
}

async function readServicesPersistent(): Promise<LedgerlyServiceItem[]> {
  if (!servicesTableMissing) {
    try {
      const admin = await createAdminClient()
      const { data, error } = await admin
        .from('accounting_services')
        .select('id, name, department, parent_id, status, created_at, updated_at')
        .order('name', { ascending: true })

      if (!error && data) {
        if (data.length > 0) {
          const normalized = normalizeServicesList(data as LedgerlyServiceItem[])
          writeServicesStore(normalized)
          return normalized
        }
        // Seed Supabase table from cloud/local store on first access
        await syncAccountingStoreFromCloud().catch(() => false)
        const seedItems = readServicesStore()
        if (seedItems.length > 0) {
          await admin.from('accounting_services').upsert(seedItems, { onConflict: 'id' })
        }
        return seedItems
      }
      if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
        servicesTableMissing = true
      }
    } catch {
      // Fallback to cloud-synced accounting_store.json
    }
  }

  await syncAccountingStoreFromCloud().catch(() => false)
  return readServicesStore()
}

async function writeServicesPersistent(
  allItems: LedgerlyServiceItem[],
  upsertedItems?: LedgerlyServiceItem[],
  deletedId?: string
): Promise<void> {
  writeServicesStore(allItems)

  if (!servicesTableMissing) {
    try {
      const admin = await createAdminClient()
      if (deletedId) {
        const { error } = await admin.from('accounting_services').delete().eq('id', deletedId)
        if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
          servicesTableMissing = true
        }
      } else if (upsertedItems && upsertedItems.length > 0) {
        const { error } = await admin
          .from('accounting_services')
          .upsert(upsertedItems, { onConflict: 'id' })
        if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
          servicesTableMissing = true
        }
      }
    } catch {
      // Cloud-synced store already persisted
    }
  }
}

export async function getLedgerlyServicesAction(): Promise<{
  success: boolean
  data?: {
    services: LedgerlyServiceItem[]
    stats: Record<string, LedgerlyServiceStats>
  }
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  try {
    const services = (await readServicesPersistent()).sort((a, b) => a.name.localeCompare(b.name))
    const incomeRes = await getIncomeRecords()
    const incomeList = incomeRes.data || []

    const currentYear = new Date().getFullYear()
    const agg: Record<
      string,
      { income: number; clients: Set<string>; yearIncome: number; yearClients: Set<string> }
    > = {}
    services.forEach((s) => {
      agg[s.name.toLowerCase()] = {
        income: 0,
        clients: new Set(),
        yearIncome: 0,
        yearClients: new Set(),
      }
    })

    incomeList.forEach((item) => {
      const key = (item.category || '').trim().toLowerCase()
      if (!key) return
      if (!agg[key]) {
        agg[key] = {
          income: 0,
          clients: new Set(),
          yearIncome: 0,
          yearClients: new Set(),
        }
      }
      const amt = Number(item.total_amount ?? item.amount ?? 0)
      const clientKey = (item.client_id || item.customer_name || '').trim().toLowerCase()
      const hasClient = Boolean(clientKey && clientKey !== 'unknown')

      agg[key].income += amt
      if (hasClient) agg[key].clients.add(clientKey)

      const itemDateStr = String(item.payment_date || item.income_date || item.created_at || '')
      const parsedYear = itemDateStr ? new Date(itemDateStr).getFullYear() : NaN
      if (parsedYear === currentYear) {
        agg[key].yearIncome += amt
        if (hasClient) agg[key].yearClients.add(clientKey)
      }
    })

    const stats: Record<string, LedgerlyServiceStats> = {}
    // First compute direct stats for every service & sub-service
    services.forEach((s) => {
      const entry = agg[s.name.toLowerCase()]
      stats[s.id] = {
        income: entry?.income || 0,
        clients: entry?.clients.size || 0,
        yearIncome: entry?.yearIncome || 0,
        yearClients: entry?.yearClients.size || 0,
        directIncome: entry?.income || 0,
        directClients: entry?.clients.size || 0,
      }
    })

    // Roll up sub-service totals into top-level parent services without double-counting clients
    services
      .filter((s) => !s.parent_id)
      .forEach((parent) => {
        const children = services.filter((c) => c.parent_id === parent.id)
        if (children.length === 0) return

        const parentEntry = agg[parent.name.toLowerCase()]
        const mergedClients = new Set<string>(parentEntry?.clients || [])
        const mergedYearClients = new Set<string>(parentEntry?.yearClients || [])
        let rolledIncome = parentEntry?.income || 0
        let rolledYearIncome = parentEntry?.yearIncome || 0

        children.forEach((child) => {
          const childEntry = agg[child.name.toLowerCase()]
          if (childEntry) {
            rolledIncome += childEntry.income
            rolledYearIncome += childEntry.yearIncome
            childEntry.clients.forEach((cl) => mergedClients.add(cl))
            childEntry.yearClients.forEach((cl) => mergedYearClients.add(cl))
          }
        })

        stats[parent.id] = {
          ...stats[parent.id],
          income: rolledIncome,
          clients: mergedClients.size,
          yearIncome: rolledYearIncome,
          yearClients: mergedYearClients.size,
        }
      })

    return { success: true, data: { services, stats } }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load services' }
  }
}

export async function upsertLedgerlyServiceAction(input: {
  id?: string | null
  name: string
  department?: string
  parent_id?: string | null
  status: LedgerlyServiceStatus
}): Promise<{ success: boolean; data?: LedgerlyServiceItem; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  const trimmedName = (input.name || '').trim()
  if (!trimmedName) {
    return { success: false, error: 'Service name is required' }
  }

  const services = await readServicesPersistent()
  const resolvedParentId = input.parent_id ? String(input.parent_id).trim() || null : null
  let resolvedDepartment =
    input.department === 'Content' || input.department === 'Development'
      ? input.department
      : inferServiceDepartment(trimmedName) || 'Content'

  if (resolvedParentId) {
    if (input.id && resolvedParentId === input.id) {
      return { success: false, error: 'A service cannot be its own parent.' }
    }
    const parent = services.find((s) => s.id === resolvedParentId)
    if (!parent) {
      return { success: false, error: 'Selected parent service was not found.' }
    }
    if (parent.parent_id) {
      return { success: false, error: 'Sub-services can only be nested under a top-level service.' }
    }
    // Align sub-service department with parent service department
    if (parent.department === 'Content' || parent.department === 'Development') {
      resolvedDepartment = parent.department
    }
  }

  if (input.id && resolvedParentId) {
    const hasChildren = services.some((s) => s.parent_id === input.id)
    if (hasChildren) {
      return {
        success: false,
        error: 'Cannot convert a parent service with existing sub-services into a sub-service.',
      }
    }
  }

  const duplicate = services.find(
    (s) =>
      s.name.toLowerCase() === trimmedName.toLowerCase() &&
      (s.parent_id || null) === resolvedParentId &&
      s.department === resolvedDepartment &&
      s.id !== input.id
  )
  if (duplicate) {
    return { success: false, error: `Service "${duplicate.name}" already exists` }
  }

  const now = new Date().toISOString()
  let saved: LedgerlyServiceItem
  const changedItems: LedgerlyServiceItem[] = []

  if (input.id) {
    const idx = services.findIndex((s) => s.id === input.id)
    if (idx === -1) {
      return { success: false, error: 'Service not found' }
    }
    saved = {
      ...services[idx],
      name: trimmedName,
      department: resolvedDepartment,
      parent_id: resolvedParentId,
      status: input.status || 'Active',
      updated_at: now,
    }
    services[idx] = saved
    changedItems.push(saved)

    // Keep child sub-services aligned if parent's department changed
    if (!resolvedParentId) {
      for (let i = 0; i < services.length; i++) {
        if (services[i].parent_id === saved.id && services[i].department !== resolvedDepartment) {
          services[i] = { ...services[i], department: resolvedDepartment, updated_at: now }
          changedItems.push(services[i])
        }
      }
    }
  } else {
    saved = {
      id: `svc-${Date.now()}`,
      name: trimmedName,
      department: resolvedDepartment,
      parent_id: resolvedParentId,
      status: input.status || 'Active',
      created_at: now,
      updated_at: now,
    }
    services.push(saved)
    changedItems.push(saved)
  }

  await writeServicesPersistent(services, changedItems)
  revalidatePath('/accounting/services')
  revalidatePath('/accounting/dashboard')
  revalidatePath('/accounting/income')
  return { success: true, data: saved }
}

export async function deleteLedgerlyServiceAction(id: string): Promise<{
  success: boolean
  linkedCount?: number
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  const services = await readServicesPersistent()
  const target = services.find((s) => s.id === id)
  if (!target) {
    return { success: false, error: 'Service not found' }
  }

  const targetNameLower = target.name.trim().toLowerCase()
  const matchesService = (val?: string | null) =>
    Boolean(val && val.trim().toLowerCase() === targetNameLower)

  const reasons: string[] = []
  let linkedCount = 0

  // 1. Child sub-services
  const childCount = services.filter((s) => s.parent_id === id).length
  if (childCount > 0) {
    linkedCount += childCount
    reasons.push('Sub-services')
  }

  // 2. Accounting records (Income, Expenses, Recurring Income, Invoices, Quotations, Receivables)
  const [incomeRes, expensesRes, retainersRes, invoicesRes, quotationsRes, receivablesRes] =
    await Promise.all([
      getIncomeRecords().catch(() => ({ success: false, data: [] })),
      getExpenseRecords().catch(() => ({ success: false, data: [] })),
      getRetainerContracts().catch(() => ({ success: false, data: [] })),
      getInvoices().catch(() => ({ success: false, data: [] })),
      getQuotations().catch(() => ({ success: false, data: [] })),
      getReceivables().catch(() => ({ success: false, data: [] })),
    ])

  const incMatches = (incomeRes.data || []).filter(
    (i: any) => matchesService(i.category) || i.service_id === id
  ).length
  if (incMatches > 0) {
    linkedCount += incMatches
    reasons.push('Income')
  }

  const expMatches = (expensesRes.data || []).filter(
    (e: any) => matchesService(e.category) || e.service_id === id
  ).length
  if (expMatches > 0) {
    linkedCount += expMatches
    reasons.push('Expenses')
  }

  const retMatches = (retainersRes.data || []).filter(
    (r: any) => matchesService(r.service) || r.service_id === id
  ).length
  if (retMatches > 0) {
    linkedCount += retMatches
    reasons.push('Recurring Income')
  }

  const invMatches = (invoicesRes.data || []).filter((inv: any) =>
    (inv.items || []).some(
      (it: any) => matchesService(it.description) || matchesService(it.category) || it.service_id === id
    )
  ).length
  if (invMatches > 0) {
    linkedCount += invMatches
    reasons.push('Invoices')
  }

  const qtnMatches = (quotationsRes.data || []).filter((q: any) =>
    (q.items || []).some(
      (it: any) => matchesService(it.description) || matchesService(it.category) || it.service_id === id
    )
  ).length
  if (qtnMatches > 0) {
    linkedCount += qtnMatches
    reasons.push('Quotations')
  }

  const recMatches = (receivablesRes.data || []).filter(
    (r: any) => matchesService(r.service) || matchesService(r.project_plan)
  ).length
  if (recMatches > 0) {
    linkedCount += recMatches
    reasons.push('Receivables')
  }

  // 3. Projects (Supabase projects.services array)
  try {
    const admin = await createAdminClient()
    const { data: projData } = await admin.from('projects').select('id, services')
    const projMatches = (projData || []).filter(
      (p: any) => Array.isArray(p.services) && p.services.some((s: string) => matchesService(s))
    ).length
    if (projMatches > 0) {
      linkedCount += projMatches
      reasons.push('Projects')
    }
  } catch {
    // Ignore if Supabase client is unavailable in isolated test environments
  }

  if (linkedCount > 0) {
    return {
      success: false,
      linkedCount,
      error: `Cannot delete '${target.name}' because it is linked to ${linkedCount} existing record(s) (${reasons.join(' / ')}). You can set its status to Inactive or Archived instead.`,
    }
  }

  const remaining = services.filter((s) => s.id !== id)
  await writeServicesPersistent(remaining, undefined, id)
  revalidatePath('/accounting/services')
  revalidatePath('/accounting/dashboard')
  revalidatePath('/accounting/income')
  return { success: true }
}


export interface LedgerlyReportPayload {
  expenseData: Array<{ name: string; value: number; color: string }>
  profitData: Array<{ name: string; profit: number }>
  rawIncome: Array<{
    id: string
    amount: number
    date: string
    status: 'RECEIVED' | 'PENDING' | 'OVERDUE'
    category: string
    client_name: string
    department?: string
  }>
  rawExpenses: Array<{
    id: string
    amount: number
    category: string
    date: string
    status: 'PAID' | 'PENDING'
  }>
  totalLiquidity: number
}

export async function getLedgerlyReportsDataAction(
  range: '12m' | '6m' | '3m' | 'ytd' = '12m'
): Promise<{ success: boolean; data?: LedgerlyReportPayload; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  try {
    const today = new Date()
    let reportStart = format(startOfMonth(subMonths(today, 11)), 'yyyy-MM-dd')
    const reportEnd = format(endOfMonth(today), 'yyyy-MM-dd')

    if (range === '6m') {
      reportStart = format(startOfMonth(subMonths(today, 5)), 'yyyy-MM-dd')
    } else if (range === '3m') {
      reportStart = format(startOfMonth(subMonths(today, 2)), 'yyyy-MM-dd')
    } else if (range === 'ytd') {
      reportStart = format(startOfMonth(new Date(today.getFullYear(), 0, 1)), 'yyyy-MM-dd')
    }

    const [allIncomeRes, allExpensesRes, receivablesRes, invoicesRes] = await Promise.all([
      getIncomeRecords(),
      getExpenseRecords(),
      getReceivables(),
      getInvoices(),
    ])

    const allIncome = allIncomeRes.data || []
    const allExpenses = allExpensesRes.data || []
    const receivables = receivablesRes.data || []
    const invoices = invoicesRes.data || []

    // All-time liquidity (Received Income - Paid Expenses)
    const totalInc = allIncome
      .filter((i) => i.cheque_status !== 'Pending')
      .reduce((sum, i) => sum + Number(i.total_amount ?? i.amount ?? 0), 0)
    const totalExp = allExpenses
      .filter((e) => e.cheque_status !== 'Pending')
      .reduce((sum, e) => sum + Number(e.total_amount ?? e.amount ?? 0), 0)
    const totalLiquidity = totalInc - totalExp

    // Filter to selected period
    const periodExpenses = allExpenses
      .filter((e) => e.expense_date >= reportStart && e.expense_date <= reportEnd)
      .map((e) => ({
        id: e.id,
        amount: Number(e.total_amount ?? e.amount ?? 0),
        category: e.category || 'Uncategorized',
        date: e.expense_date,
        status: (e.cheque_status === 'Pending' ? 'PENDING' : 'PAID') as 'PAID' | 'PENDING',
      }))

    const serviceDeptMap = new Map<string, string>()
    readServicesStore().forEach((svc) => {
      const dept = (svc.department || '').trim()
      if (dept) {
        const formatted = dept.charAt(0).toUpperCase() + dept.slice(1).toLowerCase()
        serviceDeptMap.set(svc.name.trim().toLowerCase(), formatted)
      }
    })

    const resolveDept = (cat: string): string => {
      const key = (cat || '').trim().toLowerCase()
      if (!key) return 'General'
      const mapped = serviceDeptMap.get(key)
      if (mapped) return mapped
      const inferred = inferServiceDepartment(cat)
      if (inferred) return inferred
      if (
        /\b(web|website|app|pwa|software|erp|crm|dev|development|hosting|domain|api|portal|ecommerce|e-commerce|wordpress|shopify|next|react|maintenance|tech)\b/i.test(
          key
        )
      ) {
        return 'Development'
      }
      if (
        /\b(content|video|reel|photo|photoshoot|shoot|graphic|design|seo|ads|meta|social|marketing|creative|copy|media|campaign|branding|youtube|instagram|edit|editing|podcast)\b/i.test(
          key
        )
      ) {
        return 'Content'
      }
      return 'Other'
    }

    const periodIncome: LedgerlyReportPayload['rawIncome'] = allIncome
      .filter((i) => i.income_date >= reportStart && i.income_date <= reportEnd)
      .map((i) => {
        const category = i.category || 'General'
        return {
          id: i.id,
          amount: Number(i.total_amount ?? i.amount ?? 0),
          date: i.income_date,
          status: (i.status === 'Pending' || i.cheque_status === 'Pending' ? 'PENDING' : 'RECEIVED') as 'RECEIVED' | 'PENDING' | 'OVERDUE',
          category,
          client_name: i.customer_name || 'General',
          department: resolveDept(category),
        }
      })

    // Include outstanding/overdue receivables and open invoices for Collection Status chart
    receivables
      .filter((r) => r.status !== 'Received' && r.expected_date >= reportStart && r.expected_date <= reportEnd)
      .forEach((r) => {
        periodIncome.push({
          id: `rec-${r.id}`,
          amount: Number(r.amount || 0),
          date: r.expected_date,
          status: r.status === 'Overdue' ? 'OVERDUE' : 'PENDING',
          category: 'Receivable',
          client_name: r.client_name || 'General',
        })
      })

    invoices
      .filter(
        (inv) =>
          inv.status !== 'PAID' &&
          inv.status !== 'CANCELLED' &&
          Number(inv.amount_due) > 0 &&
          (inv.due_date || inv.invoice_date) >= reportStart &&
          (inv.due_date || inv.invoice_date) <= reportEnd
      )
      .forEach((inv) => {
        periodIncome.push({
          id: `inv-${inv.id}`,
          amount: Number(inv.amount_due || inv.grand_total || 0),
          date: inv.due_date || inv.invoice_date,
          status: inv.status === 'OVERDUE' ? 'OVERDUE' : 'PENDING',
          category: 'Invoice',
          client_name: inv.client_name || 'General',
        })
      })

    // Expense Pie Chart
    const categoryMap: Record<string, number> = {}
    periodExpenses.forEach((exp) => {
      categoryMap[exp.category] = (categoryMap[exp.category] || 0) + exp.amount
    })
    const COLORS = ['var(--foreground)', '#71717a', '#a1a1aa', '#52525b', '#d4d4d8', '#3f3f46']
    const expenseData = Object.entries(categoryMap)
      .map(([name, value], index) => ({
        name,
        value,
        color: COLORS[index % COLORS.length],
      }))
      .sort((a, b) => b.value - a.value)

    // Net Profit Line Chart (Monthly realized profit)
    const monthlyStats: Record<string, { income: number; expense: number }> = {}
    const monthsOrder = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

    periodIncome.forEach((inc) => {
      if (inc.status !== 'RECEIVED') return
      const d = toSafeDate(inc.date)
      if (!d) return
      const m = format(d, 'MMM')
      if (!monthlyStats[m]) monthlyStats[m] = { income: 0, expense: 0 }
      monthlyStats[m].income += inc.amount
    })

    periodExpenses.forEach((exp) => {
      if (exp.status !== 'PAID') return
      const d = toSafeDate(exp.date)
      if (!d) return
      const m = format(d, 'MMM')
      if (!monthlyStats[m]) monthlyStats[m] = { income: 0, expense: 0 }
      monthlyStats[m].expense += exp.amount
    })

    const profitData = monthsOrder
      .filter((m) => monthlyStats[m] !== undefined)
      .map((m) => ({
        name: m,
        profit: (monthlyStats[m]?.income || 0) - (monthlyStats[m]?.expense || 0),
      }))

    return {
      success: true,
      data: {
        expenseData,
        profitData,
        rawIncome: periodIncome,
        rawExpenses: periodExpenses,
        totalLiquidity,
      },
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load reports data' }
  }
}

export async function resolveLedgerlyReceivableAction(input: {
  id: string
  action: 'received' | 'new_date'
  newDate?: string
  clientId?: string | null
  clientName?: string
  amount?: number
  description?: string
}): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  if (input.action === 'received') {
    const paidRes = await markReceivablePaidAction(input.id)
    if (!paidRes.success) return { success: false, error: paidRes.error }

    if (input.amount && input.amount > 0) {
      await createIncomeAction({
        income_date: format(new Date(), 'yyyy-MM-dd'),
        client_id: input.clientId || null,
        customer_name: input.clientName || 'Client',
        description: input.description || 'Receivable realized',
        category: 'Retainer Services',
        amount: input.amount,
        payment_method: 'Bank Transfer',
        cheque_status: 'Cleared',
      })
    }

    revalidatePath('/accounting/receivables')
    revalidatePath('/accounting/income')
    revalidatePath('/accounting/dashboard')
    return { success: true }
  }

  if (input.action === 'new_date' && input.newDate) {
    const extRes = await extendReceivableDateAction(input.id, input.newDate)
    if (!extRes.success) return { success: false, error: extRes.error }
    const holdRes = await toggleReceivableHoldAction(input.id)
    if (!holdRes.success) return { success: false, error: holdRes.error }
    revalidatePath('/accounting/receivables')
    return { success: true }
  }

  return { success: false, error: 'Invalid resolve action' }
}

export async function putLedgerlyReceivableOnHoldAction(input: {
  id: string
  reason: string
  note?: string
  holdWith?: string
}): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  const res = await toggleReceivableHoldAction(input.id)
  revalidatePath('/accounting/receivables')
  return { success: res.success, error: res.error }
}

// ==========================================
// Income & Expense Category Dropdown Settings
// ==========================================

export interface AccountingCategorySettings {
  income: string[]
  expense: string[]
}

const DEFAULT_INCOME_CATEGORIES: string[] = [
  'Retainer Services',
  'Project Milestone',
  'Consulting',
  'Maintenance & Support',
  'Other Income',
]

const DEFAULT_EXPENSE_CATEGORIES: string[] = [
  'Fixed Cost',
  'Variable Cost',
  'Recurring',
  'Subscriptions',
  'Software & Tools',
  'Rent & Utilities',
  'Electricity / Light Bill',
  'Marketing & Ads',
  'Payroll & Freelancers',
  'Travel & Meals',
  'Office Supplies',
  'General',
]

function normalizeCategoryList(list: unknown, fallback: string[]): string[] {
  if (!Array.isArray(list)) return [...fallback]
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of list) {
    const trimmed = typeof item === 'string' ? item.trim() : ''
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(trimmed)
  }
  return result
}

function readCategorySettingsFromStore(): { store: Record<string, any>; categories: AccountingCategorySettings } {
  const store = readAccountingStoreRaw<Record<string, any>>(ACCOUNTING_STORE_PATH) || {}
  const rawCats = store.accountingCategories || {}
  const categories: AccountingCategorySettings = {
    income: normalizeCategoryList(rawCats.income, DEFAULT_INCOME_CATEGORIES),
    expense: normalizeCategoryList(rawCats.expense, DEFAULT_EXPENSE_CATEGORIES),
  }
  return { store, categories }
}

function revalidateCategoryPaths() {
  revalidatePath('/accounting/settings')
  revalidatePath('/accounting/dashboard')
  revalidatePath('/accounting/income')
  revalidatePath('/accounting/expenses')
  revalidatePath('/accounting/recurring-expenses')
}

export async function getAccountingCategorySettingsAction(): Promise<{
  success: boolean
  data?: AccountingCategorySettings
  error?: string
}> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  try {
    const { categories } = readCategorySettingsFromStore()
    return { success: true, data: categories }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load category settings' }
  }
}

export async function addAccountingCategoryAction(input: {
  type: 'income' | 'expense'
  name: string
}): Promise<{ success: boolean; data?: AccountingCategorySettings; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  const trimmed = (input.name || '').trim()
  if (!trimmed) {
    return { success: false, error: 'Category name is required' }
  }

  try {
    const { store, categories } = readCategorySettingsFromStore()
    const list = categories[input.type]
    if (list.some((item) => item.toLowerCase() === trimmed.toLowerCase())) {
      return { success: false, error: `"${trimmed}" already exists` }
    }

    const updated: AccountingCategorySettings = {
      ...categories,
      [input.type]: [...list, trimmed],
    }
    store.accountingCategories = updated
    writeAccountingStoreRaw(store, ACCOUNTING_STORE_PATH)
    revalidateCategoryPaths()
    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to add category' }
  }
}

export async function deleteAccountingCategoryAction(input: {
  type: 'income' | 'expense'
  name: string
}): Promise<{ success: boolean; data?: AccountingCategorySettings; error?: string }> {
  const auth = await requireAccountingAdmin()
  if (!auth.authorized) {
    return { success: false, error: auth.response.error || 'Forbidden' }
  }

  try {
    const { store, categories } = readCategorySettingsFromStore()
    const targetLower = (input.name || '').trim().toLowerCase()
    const updatedList = categories[input.type].filter((item) => item.toLowerCase() !== targetLower)
    if (updatedList.length === 0) {
      return { success: false, error: 'At least one category is required' }
    }

    const updated: AccountingCategorySettings = {
      ...categories,
      [input.type]: updatedList,
    }
    store.accountingCategories = updated
    writeAccountingStoreRaw(store, ACCOUNTING_STORE_PATH)
    revalidateCategoryPaths()
    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to remove category' }
  }
}
