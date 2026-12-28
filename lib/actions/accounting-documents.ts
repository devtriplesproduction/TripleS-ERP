'use server'

import { createClient, createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import fs from 'fs'
import path from 'path'
import { getTodayIST } from '@/lib/utils/date'
import {
  determineSupplyType,
  calculateLineItemTaxes,
  calculateDocumentTotals,
  roundPaise,
} from '@/lib/utils/gst-calculator'
import {
  ACCOUNTING_STORE_PATH,
  readAccountingStoreRaw,
  writeAccountingStoreRaw,
} from '@/lib/utils/accounting-store'
import type {
  AccountingDocumentType,
  Quotation,
  QuotationItem,
  CreateQuotationInput,
  UpdateQuotationInput,
  QuotationStatus,
  Invoice,
  InvoiceItem,
  CreateInvoiceInput,
  UpdateInvoiceInput,
  InvoiceStatus,
  InvoiceType,
  SupplyType,
  PaymentReceipt,
  ReceiptAllocation,
  RecordReceiptInput,
  ReceiptType,
  PaymentVoucher,
  CreatePaymentVoucherInput,
  CreditNote,
  CreateCreditNoteInput,
  AccountingActionResponse,
  JournalEntry,
} from '@/types/accounting'
import {
  getCompanySettings,
  createJournalEntryAction,
  getBankAccounts,
} from '@/lib/actions/accounting'
import {
  sendAccountingEmail,
  type EmailDispatchResult,
  type SendDocumentEmailOptions,
} from '@/lib/services/accounting-email-service'
import type { ProjectMilestoneConfig } from '@/types/project-management'
import { createProjectAction } from '@/lib/actions/projects'
import { requireAccountingAdmin } from '@/lib/permissions/accounting';

const STORE_PATH = ACCOUNTING_STORE_PATH

function readStoreFile(): any {
  const parsed = readAccountingStoreRaw<any>(STORE_PATH)
  return parsed ?? {}
}

function writeStoreFile(store: any): void {
  writeAccountingStoreRaw(store, STORE_PATH, true)
}

/**
 * Computes Indian Financial Year format for date (e.g., 2026-10-15 -> '2026-27')
 */
export function getIndianFinancialYear(dateStr?: string): string {
  const d = dateStr ? new Date(dateStr) : new Date()
  const year = d.getFullYear()
  const month = d.getMonth() + 1 // 1-12
  if (month >= 4) {
    const nextYearShort = String((year + 1) % 100).padStart(2, '0')
    return `${year}-${nextYearShort}`
  } else {
    const currentYearShort = String(year % 100).padStart(2, '0')
    return `${year - 1}-${currentYearShort}`
  }
}

function createAsyncMutex() {
  let queue: Promise<void> = Promise.resolve()
  return function withLock<T>(fn: () => Promise<T>): Promise<T> {
    const next = queue.then(fn, fn)
    queue = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }
}

const withDocNumberLock = createAsyncMutex()
const withReceiptLock = createAsyncMutex()
const withInvoiceLock = createAsyncMutex()
const withQuotationLock = createAsyncMutex()

const CALENDAR_YEAR_DOC_CONFIG: Record<
  string,
  { prefix: string; storeKey: 'receipts' | 'invoices' | 'quotations'; numberField: string }
> = {
  RECEIPT: { prefix: 'REC', storeKey: 'receipts', numberField: 'receipt_number' },
  INVOICE: { prefix: 'INV', storeKey: 'invoices', numberField: 'invoice_number' },
  QUOTATION: { prefix: 'QTN', storeKey: 'quotations', numberField: 'quotation_number' },
}

function getCalendarMonthYear(dateStr: string): { month: string; year: string } {
  const match = String(dateStr || '')
    .trim()
    .match(/^(\d{4})-(\d{2})/)
  if (match) {
    return { year: match[1], month: match[2] }
  }
  const d = new Date(dateStr || Date.now())
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d
  return {
    year: String(safeDate.getFullYear()),
    month: String(safeDate.getMonth() + 1).padStart(2, '0'),
  }
}

/**
 * Sequential, gap-free document number generator
 */
export async function generateDocumentNumber(
  docType: AccountingDocumentType,
  docDate: string = getTodayIST()
): Promise<string> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      throw new Error(__accountingAuth.response.error);
  }

  return withDocNumberLock(async () => {
    const fy = getIndianFinancialYear(docDate)
    let prefix = 'DOC'
    switch (docType) {
      case 'QUOTATION': prefix = 'QTN'; break
      case 'INVOICE': prefix = 'INV'; break
      case 'PROFORMA': prefix = 'PI'; break
      case 'RECEIPT': prefix = 'REC'; break
      case 'ADVANCE_RECEIPT': prefix = 'ARV'; break
      case 'PAYMENT_VOUCHER': prefix = 'PV'; break
      case 'CREDIT_NOTE': prefix = 'CN'; break
    }

    // 1. Try Supabase function first
    try {
      const admin = await createAdminClient()
      if (admin) {
        const { data, error } = await admin.rpc('next_accounting_document_number', {
          p_doc_type: docType,
          p_date: docDate,
        })
        if (!error && data) {
          return data as string
        }
      }
    } catch {
      // Fall back to local store
    }

    // 2. Fallback to local store with atomic sequential increment
    const store = readStoreFile()
    if (!store.documentSeries) store.documentSeries = []

    const calConfig = CALENDAR_YEAR_DOC_CONFIG[docType]
    if (calConfig) {
      const { month, year } = getCalendarMonthYear(docDate)
      const { prefix: targetPrefix, storeKey, numberField } = calConfig
      let seriesItem = store.documentSeries.find(
        (s: any) => s.document_type === docType && s.financial_year === year
      )

      if (!seriesItem) {
        const sourceRows = store[storeKey] || []
        const pattern = new RegExp(`^${targetPrefix}-\\d{2}-${year}-(\\d+)$`)
        const existingMax = sourceRows.reduce((max: number, row: any) => {
          const m = String(row?.[numberField] || '').match(pattern)
          if (!m) return max
          const num = parseInt(m[1], 10)
          return Number.isFinite(num) && num > max ? num : max
        }, 0)

        seriesItem = {
          id: `ds-${docType}_${year}`,
          document_type: docType,
          prefix: targetPrefix,
          financial_year: year,
          current_number: existingMax + 1,
          padding_digits: 1,
        }
        store.documentSeries.push(seriesItem)
      } else {
        seriesItem.current_number += 1
      }

      writeStoreFile(store)
      return `${targetPrefix}-${month}-${year}-${seriesItem.current_number}`
    }

    const key = `${docType}_${fy}`
    let seriesItem = store.documentSeries.find((s: any) => s.document_type === docType && s.financial_year === fy)

    if (!seriesItem) {
      seriesItem = {
        id: `ds-${key}`,
        document_type: docType,
        prefix,
        financial_year: fy,
        current_number: 1,
        padding_digits: 4,
      }
      store.documentSeries.push(seriesItem)
    } else {
      seriesItem.current_number += 1
    }

    writeStoreFile(store)
    const padded = String(seriesItem.current_number).padStart(seriesItem.padding_digits || 4, '0')
    return `${prefix}-${fy}-${padded}`
  })
}

function safeRevalidatePaths() {
  try {
    revalidatePath('/accounting/quotations')
    revalidatePath('/accounting/invoices')
    revalidatePath('/accounting/receipts')
    revalidatePath('/accounting/dashboard')
    revalidatePath('/accounting/receivables')
    revalidatePath('/accounting/reports')
    revalidatePath('/accounting/journal-entries')
  } catch { }
}

// ==============================================================================
// 1. QUOTATIONS MANAGEMENT
// ==============================================================================

export async function getQuotations(filters?: {
  status?: QuotationStatus
  clientId?: string
  projectId?: string
  search?: string
}): Promise<AccountingActionResponse<Quotation[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    // 1. Try Supabase only when fallback store is explicitly disabled
    if (process.env.USE_ACCOUNTING_FALLBACK_STORE === 'false') {
      try {
        const admin = await createAdminClient()
        if (admin) {
          let query = admin
            .from('accounting_quotations')
            .select('*, items:accounting_quotation_items(*)')
            .order('created_at', { ascending: false })

          if (filters?.status) query = query.eq('status', filters.status)
          if (filters?.clientId) query = query.eq('client_id', filters.clientId)
          if (filters?.projectId) query = query.eq('project_id', filters.projectId)

          const { data, error } = await query
          if (!error && data) {
            let list = data as unknown as Quotation[]
            if (filters?.search) {
              const q = filters.search.toLowerCase()
              list = list.filter((item) =>
                item.quotation_number.toLowerCase().includes(q) ||
                item.client_name.toLowerCase().includes(q)
              )
            }
            return { success: true, data: list }
          }
        }
      } catch { }
    }

    // 2. Fallback to local store
    const store = readStoreFile()
    let list: Quotation[] = store.quotations || []

    if (filters?.status) list = list.filter((q) => q.status === filters.status)
    if (filters?.clientId) list = list.filter((q) => q.client_id === filters.clientId)
    if (filters?.projectId) list = list.filter((q) => q.project_id === filters.projectId)
    if (filters?.search) {
      const s = filters.search.toLowerCase()
      list = list.filter((q) =>
        q.quotation_number.toLowerCase().includes(s) ||
        q.client_name.toLowerCase().includes(s)
      )
    }

    return { success: true, data: list }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch quotations' }
  }
}

export async function getQuotationById(id: string): Promise<AccountingActionResponse<Quotation | null>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    const found = (store.quotations || []).find((q: Quotation) => q.id === id) || null
    return { success: true, data: found }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch quotation' }
  }
}

export async function createQuotationAction(input: CreateQuotationInput): Promise<AccountingActionResponse<Quotation>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  return withQuotationLock(async () => {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (!input.client_name?.trim()) return { success: false, error: 'Client name is required' }
    if (!input.items || input.items.length === 0) return { success: false, error: 'At least one line item is required' }

    const compSettingsRes = await getCompanySettings()
    const compState = compSettingsRes.data?.state || '07-Delhi'
    const supplyType = input.supply_type || determineSupplyType(input.place_of_supply, compState)

    // Calculate line items with pure GST engine
    const calculatedItems: QuotationItem[] = input.items.map((item, idx) => {
      const calc = calculateLineItemTaxes(
        {
          quantity: item.quantity,
          rate: item.rate,
          discount_rate: item.discount_rate,
          discount_amount: item.discount_amount,
          gst_rate: item.gst_rate,
        },
        supplyType
      )
      return {
        id: `qti-${Date.now()}-${idx}`,
        quotation_id: '',
        item_order: idx + 1,
        description: item.description,
        hsn_sac: item.hsn_sac || null,
        quantity: calc.quantity,
        unit: item.unit || 'Units',
        rate: calc.rate,
        discount_rate: calc.discount_rate,
        discount_amount: calc.discount_amount,
        taxable_amount: calc.taxable_amount,
        gst_rate: calc.gst_rate,
        cgst_rate: calc.cgst_rate,
        cgst_amount: calc.cgst_amount,
        sgst_rate: calc.sgst_rate,
        sgst_amount: calc.sgst_amount,
        igst_rate: calc.igst_rate,
        igst_amount: calc.igst_amount,
        line_total: calc.line_total,
      }
    })

    const totals = calculateDocumentTotals(
      calculatedItems.map((ci) => ({
        quantity: ci.quantity,
        rate: ci.rate,
        gross_amount: roundPaise(ci.quantity * ci.rate),
        discount_rate: ci.discount_rate,
        discount_amount: ci.discount_amount,
        taxable_amount: ci.taxable_amount,
        gst_rate: ci.gst_rate,
        supply_type: supplyType,
        cgst_rate: ci.cgst_rate,
        cgst_amount: ci.cgst_amount,
        sgst_rate: ci.sgst_rate,
        sgst_amount: ci.sgst_amount,
        igst_rate: ci.igst_rate,
        igst_amount: ci.igst_amount,
        total_tax: roundPaise(ci.cgst_amount + ci.sgst_amount + ci.igst_amount),
        line_total: ci.line_total,
      })),
      false // Quotations keep exact paise
    )

    const issueDate = input.issue_date || getTodayIST()
    const qtnNumber = await generateDocumentNumber('QUOTATION', issueDate)
    const qtnId = `qtn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const now = new Date().toISOString()

    calculatedItems.forEach((ci) => { ci.quotation_id = qtnId })

    const quotation: Quotation = {
      id: qtnId,
      quotation_number: qtnNumber,
      version: 1,
      parent_quotation_id: null,
      client_id: input.client_id || null,
      client_name: input.client_name.trim(),
      project_id: input.project_id || null,
      issue_date: issueDate,
      expiry_date: input.expiry_date,
      place_of_supply: input.place_of_supply,
      supply_type: supplyType,
      subtotal: totals.subtotal,
      discount_total: totals.discount_total,
      taxable_value: totals.taxable_value,
      cgst_amount: totals.cgst_amount,
      sgst_amount: totals.sgst_amount,
      igst_amount: totals.igst_amount,
      grand_total: totals.grand_total,
      terms_and_conditions: input.terms_and_conditions || null,
      notes: input.notes || null,
      status: input.status || 'DRAFT',
      created_by: user.id,
      created_at: now,
      updated_at: now,
      items: calculatedItems,
    }

    const store = readStoreFile()
    if (!store.quotations) store.quotations = []
    store.quotations.unshift(quotation)
    writeStoreFile(store)

    safeRevalidatePaths()
    return { success: true, data: quotation }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create quotation' }
  }
  })
}

export async function updateQuotationAction(input: UpdateQuotationInput): Promise<AccountingActionResponse<Quotation>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    if (!store.quotations) return { success: false, error: 'Quotation not found' }

    const idx = store.quotations.findIndex((q: Quotation) => q.id === input.id)
    if (idx === -1) return { success: false, error: 'Quotation not found' }

    const existing = store.quotations[idx]
    if (existing.status === 'CONVERTED') {
      return { success: false, error: 'Cannot modify a converted quotation' }
    }

    const compSettingsRes = await getCompanySettings()
    const compState = compSettingsRes.data?.state || '07-Delhi'
    const supplyType = input.supply_type || determineSupplyType(input.place_of_supply || existing.place_of_supply, compState)

    let items = existing.items || []
    if (input.items && input.items.length > 0) {
      items = input.items.map((item, i) => {
        const calc = calculateLineItemTaxes(
          {
            quantity: item.quantity,
            rate: item.rate,
            discount_rate: item.discount_rate,
            discount_amount: item.discount_amount,
            gst_rate: item.gst_rate,
          },
          supplyType
        )
        return {
          id: `qti-${Date.now()}-${i}`,
          quotation_id: existing.id,
          item_order: i + 1,
          description: item.description,
          hsn_sac: item.hsn_sac || null,
          quantity: calc.quantity,
          unit: item.unit || 'Units',
          rate: calc.rate,
          discount_rate: calc.discount_rate,
          discount_amount: calc.discount_amount,
          taxable_amount: calc.taxable_amount,
          gst_rate: calc.gst_rate,
          cgst_rate: calc.cgst_rate,
          cgst_amount: calc.cgst_amount,
          sgst_rate: calc.sgst_rate,
          sgst_amount: calc.sgst_amount,
          igst_rate: calc.igst_rate,
          igst_amount: calc.igst_amount,
          line_total: calc.line_total,
        }
      })
    }

    const totals = calculateDocumentTotals(
      items.map((ci: QuotationItem) => ({
        quantity: ci.quantity,
        rate: ci.rate,
        gross_amount: roundPaise(ci.quantity * ci.rate),
        discount_rate: ci.discount_rate,
        discount_amount: ci.discount_amount,
        taxable_amount: ci.taxable_amount,
        gst_rate: ci.gst_rate,
        supply_type: supplyType,
        cgst_rate: ci.cgst_rate,
        cgst_amount: ci.cgst_amount,
        sgst_rate: ci.sgst_rate,
        sgst_amount: ci.sgst_amount,
        igst_rate: ci.igst_rate,
        igst_amount: ci.igst_amount,
        total_tax: roundPaise(ci.cgst_amount + ci.sgst_amount + ci.igst_amount),
        line_total: ci.line_total,
      })),
      false
    )

    const updated: Quotation = {
      ...existing,
      client_id: input.client_id !== undefined ? input.client_id : existing.client_id,
      client_name: input.client_name ? input.client_name.trim() : existing.client_name,
      project_id: input.project_id !== undefined ? input.project_id : existing.project_id,
      expiry_date: input.expiry_date || existing.expiry_date,
      place_of_supply: input.place_of_supply || existing.place_of_supply,
      supply_type: supplyType,
      subtotal: totals.subtotal,
      discount_total: totals.discount_total,
      taxable_value: totals.taxable_value,
      cgst_amount: totals.cgst_amount,
      sgst_amount: totals.sgst_amount,
      igst_amount: totals.igst_amount,
      grand_total: totals.grand_total,
      terms_and_conditions: input.terms_and_conditions !== undefined ? input.terms_and_conditions : existing.terms_and_conditions,
      notes: input.notes !== undefined ? input.notes : existing.notes,
      status: input.status || existing.status,
      updated_at: new Date().toISOString(),
      items,
    }

    store.quotations[idx] = updated
    writeStoreFile(store)

    safeRevalidatePaths()
    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update quotation' }
  }
}

export async function updateQuotationStatusAction(
  id: string,
  status: QuotationStatus
): Promise<AccountingActionResponse<Quotation>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    if (!store.quotations) return { success: false, error: 'Quotation not found' }

    const idx = store.quotations.findIndex((q: Quotation) => q.id === id)
    if (idx === -1) return { success: false, error: 'Quotation not found' }

    store.quotations[idx].status = status
    store.quotations[idx].updated_at = new Date().toISOString()
    writeStoreFile(store)

    safeRevalidatePaths()
    return { success: true, data: store.quotations[idx] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update status' }
  }
}

export async function createQuotationVersionAction(id: string): Promise<AccountingActionResponse<Quotation>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    if (!store.quotations) return { success: false, error: 'Quotation not found' }

    const original = store.quotations.find((q: Quotation) => q.id === id)
    if (!original) return { success: false, error: 'Original quotation not found' }

    const nextVer = (original.version || 1) + 1
    const baseNumber = original.quotation_number.replace(/-v\d+$/, '')
    const versionNumber = `${baseNumber}-v${nextVer}`
    const now = new Date().toISOString()
    const newId = `qtn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

    const clonedItems: QuotationItem[] = (original.items || []).map((it: QuotationItem, i: number) => ({
      ...it,
      id: `qti-${Date.now()}-${i}`,
      quotation_id: newId,
    }))

    const newQuotation: Quotation = {
      ...original,
      id: newId,
      quotation_number: versionNumber,
      version: nextVer,
      parent_quotation_id: original.id,
      status: 'DRAFT',
      converted_invoice_id: null,
      created_by: user.id,
      created_at: now,
      updated_at: now,
      items: clonedItems,
    }

    store.quotations.unshift(newQuotation)
    writeStoreFile(store)

    safeRevalidatePaths()
    return { success: true, data: newQuotation }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create new quotation version' }
  }
}

export interface QuotationConversionMilestoneInput {
  title: string
  percentage: number
  amount: number
  due_date: string
}

export async function convertQuotationToInvoiceAction(
  quotationId: string,
  invoiceDueDate?: string,
  milestones?: QuotationConversionMilestoneInput[],
  options?: {
    projectName?: string
    projectDepartment?: 'Content' | 'Development'
    issueImmediately?: boolean
  }
): Promise<AccountingActionResponse<Invoice>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    if (!store.quotations) return { success: false, error: 'Quotation not found' }

    const qtnIdx = store.quotations.findIndex((q: Quotation) => q.id === quotationId)
    if (qtnIdx === -1) return { success: false, error: 'Quotation not found' }

    const qtn = store.quotations[qtnIdx]

    // Idempotent check
    if (qtn.status === 'CONVERTED' && qtn.converted_invoice_id) {
      const existingInv = (store.invoices || []).find((inv: Invoice) => inv.id === qtn.converted_invoice_id)
      if (existingInv) {
        return { success: true, data: existingInv }
      }
    }

    // Default due date: 15 days from today (or first/last milestone due date)
    const issueDate = getTodayIST()
    const validMilestones = (milestones || []).filter(
      (m) => m.title?.trim() && Number(m.amount) > 0 && m.due_date
    )
    if (milestones !== undefined && validMilestones.length === 0) {
      return { success: false, error: 'At least one valid payment milestone is required before converting.' }
    }

    const dueDate =
      invoiceDueDate ||
      validMilestones[validMilestones.length - 1]?.due_date ||
      new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0]

    const milestoneSummary =
      validMilestones.length > 0
        ? `\nMilestones: ${validMilestones
            .map((m) => `${m.title} (${m.percentage}% · ₹${Number(m.amount).toLocaleString('en-IN')} · Due ${m.due_date})`)
            .join(' | ')}`
        : ''

    const invoiceItems: CreateInvoiceInput['items'] = (qtn.items || []).map((qi: QuotationItem) => ({
      description: qi.description,
      hsn_sac: qi.hsn_sac,
      quantity: qi.quantity,
      unit: qi.unit,
      rate: qi.rate,
      discount_rate: qi.discount_rate,
      discount_amount: qi.discount_amount,
      taxable_amount: qi.taxable_amount,
      gst_rate: qi.gst_rate,
      cgst_rate: qi.cgst_rate,
      cgst_amount: qi.cgst_amount,
      sgst_rate: qi.sgst_rate,
      sgst_amount: qi.sgst_amount,
      igst_rate: qi.igst_rate,
      igst_amount: qi.igst_amount,
      line_total: qi.line_total,
    }))

    // Optional: Convert Quotation to Project first if projectName is provided and not yet linked
    let resolvedProjectId = qtn.project_id || undefined
    let resolvedProjectName = qtn.project_name || undefined
    if (!resolvedProjectId && options?.projectName?.trim() && qtn.client_id) {
      const milestoneConfig: ProjectMilestoneConfig[] = validMilestones.map((m, idx) => ({
        title: m.title.trim(),
        amount: Math.round(Number(m.amount) * 100) / 100,
        percentage: Number(m.percentage || 0),
        type: 'fixed',
        due_date: m.due_date,
        order: idx + 1,
      })) as any
      const projRes = await createProjectAction({
        name: options.projectName.trim(),
        client_id: qtn.client_id,
        department: options.projectDepartment || 'Content',
        status: 'Active',
        allocated_budget: Number(qtn.grand_total || 0),
        milestone_config: milestoneConfig.length > 0 ? milestoneConfig : undefined,
      } as any)
      if (projRes.success && projRes.data) {
        resolvedProjectId = projRes.data.id
        resolvedProjectName = projRes.data.name
      }
    }

    const createRes = await createInvoiceAction({
      invoice_type: 'TAX_INVOICE',
      client_id: qtn.client_id,
      client_name: qtn.client_name,
      project_id: resolvedProjectId,
      project_name: resolvedProjectName,
      quotation_id: qtn.id,
      invoice_date: issueDate,
      due_date: dueDate,
      supply_type: qtn.supply_type,
      place_of_supply: qtn.place_of_supply,
      terms_and_conditions: qtn.terms_and_conditions,
      notes: `Converted from Quotation #${qtn.quotation_number}${milestoneSummary}`,
      items: invoiceItems,
    })

    if (!createRes.success || !createRes.data) {
      return { success: false, error: createRes.error || 'Failed to create invoice from quotation' }
    }

    let finalInvoice = createRes.data
    if (options?.issueImmediately) {
      const issueRes = await issueInvoiceAction(createRes.data.id)
      if (issueRes.success && issueRes.data) {
        finalInvoice = issueRes.data
      }
    }

    // Mark quotation as CONVERTED in fresh store to avoid overwriting newly created invoice
    const freshStore = readStoreFile()
    const freshQtn = (freshStore.quotations || []).find((q: Quotation) => q.id === quotationId)
    if (freshQtn) {
      freshQtn.status = 'CONVERTED'
      freshQtn.converted_invoice_id = finalInvoice.id
      if (resolvedProjectId) freshQtn.project_id = resolvedProjectId
      if (resolvedProjectName) freshQtn.project_name = resolvedProjectName
      freshQtn.updated_at = new Date().toISOString()

      // Record configured milestones in receivables so they appear in Receivables & Dashboard schedule
      if (validMilestones.length > 0) {
        if (!freshStore.receivables) freshStore.receivables = []
        const nowIso = new Date().toISOString()
        validMilestones.forEach((ms, idx) => {
          freshStore.receivables.unshift({
            id: `rec-qtn-${finalInvoice.id}-${idx + 1}`,
            client_id: qtn.client_id || null,
            client_name: qtn.client_name,
            project_plan: `${finalInvoice.invoice_number} • ${ms.title.trim()}`,
            expected_date: ms.due_date,
            overdue_days: 0,
            total_amount: Math.round(Number(ms.amount) * 100) / 100,
            amount_paid: 0,
            status: ms.due_date < issueDate ? 'Overdue' : 'On Hold',
            notes: `Milestone ${idx + 1}/${validMilestones.length} (${ms.percentage}%) from ${qtn.quotation_number}`,
            created_at: nowIso,
            updated_at: nowIso,
          })
        })
      }

      writeStoreFile(freshStore)
    }

    safeRevalidatePaths()
    return { success: true, data: finalInvoice }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to convert quotation' }
  }
}

export async function deleteQuotationAction(id: string): Promise<AccountingActionResponse<boolean>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    let deletedFromSupabase = false
    try {
      const admin = await createAdminClient()
      if (admin) {
        await admin.from('accounting_quotation_items').delete().eq('quotation_id', id)
        const { error } = await admin.from('accounting_quotations').delete().eq('id', id)
        if (!error) deletedFromSupabase = true
      }
    } catch { }

    const store = readStoreFile()
    const list: Quotation[] = store.quotations || []
    const existsInStore = list.some((q) => q.id === id)

    if (!existsInStore && !deletedFromSupabase) {
      return { success: false, error: 'Quotation not found' }
    }

    if (existsInStore) {
      store.quotations = list.filter((q) => q.id !== id)
      if (store.invoices) {
        store.invoices = store.invoices.map((inv: Invoice) =>
          inv.quotation_id === id ? { ...inv, quotation_id: null } : inv
        )
      }
      writeStoreFile(store)
    }

    safeRevalidatePaths()
    return { success: true, data: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete quotation' }
  }
}

// ==============================================================================
// 2. INVOICES MANAGEMENT
// ==============================================================================

export async function getInvoices(filters?: {
  status?: InvoiceStatus
  clientId?: string
  projectId?: string
  search?: string
  type?: InvoiceType
  overdueOnly?: boolean
}): Promise<AccountingActionResponse<Invoice[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    // Read store
    const store = readStoreFile()
    let list: Invoice[] = store.invoices || []

    const today = getTodayIST()

    // Update overdue status dynamically for issued/partially paid past due date
    let stateMutated = false
    list = list.map((inv) => {
      if ((inv.status === 'ISSUED' || inv.status === 'PARTIALLY_PAID') && inv.due_date < today && inv.amount_due > 0) {
        stateMutated = true
        return { ...inv, status: 'OVERDUE' as InvoiceStatus }
      }
      return inv
    })
    if (stateMutated) {
      store.invoices = list
      writeStoreFile(store)
    }

    if (filters?.status) list = list.filter((inv) => inv.status === filters.status)
    if (filters?.clientId) list = list.filter((inv) => inv.client_id === filters.clientId)
    if (filters?.projectId) list = list.filter((inv) => inv.project_id === filters.projectId)
    if (filters?.type) list = list.filter((inv) => inv.invoice_type === filters.type)
    if (filters?.overdueOnly) list = list.filter((inv) => inv.status === 'OVERDUE')
    if (filters?.search) {
      const s = filters.search.toLowerCase()
      list = list.filter((inv) =>
        inv.invoice_number.toLowerCase().includes(s) ||
        inv.client_name.toLowerCase().includes(s) ||
        (inv.project_name && inv.project_name.toLowerCase().includes(s))
      )
    }

    // Resolve missing project_name for project-linked invoices
    const missingProjectIds = Array.from(
      new Set(
        list
          .filter((inv) => inv.project_id && !inv.project_name)
          .map((inv) => inv.project_id as string)
      )
    )
    if (missingProjectIds.length > 0) {
      try {
        const admin = await createAdminClient()
        if (admin) {
          const { data: projRows } = await admin
            .from('projects')
            .select('id, name')
            .in('id', missingProjectIds)
          if (projRows && projRows.length > 0) {
            const projMap = new Map(projRows.map((p: any) => [p.id, p.name]))
            list = list.map((inv) =>
              inv.project_id && !inv.project_name && projMap.has(inv.project_id)
                ? { ...inv, project_name: projMap.get(inv.project_id) }
                : inv
            )
          }
        }
      } catch {
        // Non-blocking fallback
      }
    }

    return { success: true, data: list }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch invoices' }
  }
}

export async function getInvoiceById(id: string): Promise<AccountingActionResponse<Invoice | null>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    const found = (store.invoices || []).find((inv: Invoice) => inv.id === id) || null
    return { success: true, data: found }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch invoice' }
  }
}

export async function createInvoiceAction(input: CreateInvoiceInput): Promise<AccountingActionResponse<Invoice>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  return withInvoiceLock(async () => {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (!input.client_name?.trim()) return { success: false, error: 'Client name is required' }
    if (!input.due_date) return { success: false, error: 'Due date is required' }
    if (!input.items || input.items.length === 0) return { success: false, error: 'At least one line item is required' }

    const compSettingsRes = await getCompanySettings()
    const compSettings = compSettingsRes.data
    const compState = compSettings?.state || '07-Delhi'
    const supplyType = input.supply_type || determineSupplyType(input.place_of_supply, compState)

    // Calculate line items
    const calculatedItems: InvoiceItem[] = input.items.map((item, idx) => {
      const calc = calculateLineItemTaxes(
        {
          quantity: item.quantity,
          rate: item.rate,
          discount_rate: item.discount_rate,
          discount_amount: item.discount_amount,
          gst_rate: item.gst_rate,
        },
        supplyType,
        input.is_reverse_charge || false
      )
      return {
        id: `ivi-${Date.now()}-${idx}`,
        invoice_id: '',
        item_order: idx + 1,
        description: item.description,
        hsn_sac: item.hsn_sac || null,
        quantity: calc.quantity,
        unit: item.unit || 'Units',
        rate: calc.rate,
        discount_rate: calc.discount_rate,
        discount_amount: calc.discount_amount,
        taxable_amount: calc.taxable_amount,
        gst_rate: calc.gst_rate,
        cgst_rate: calc.cgst_rate,
        cgst_amount: calc.cgst_amount,
        sgst_rate: calc.sgst_rate,
        sgst_amount: calc.sgst_amount,
        igst_rate: calc.igst_rate,
        igst_amount: calc.igst_amount,
        line_total: calc.line_total,
      }
    })

    const totals = calculateDocumentTotals(
      calculatedItems.map((ci) => ({
        quantity: ci.quantity,
        rate: ci.rate,
        gross_amount: roundPaise(ci.quantity * ci.rate),
        discount_rate: ci.discount_rate,
        discount_amount: ci.discount_amount,
        taxable_amount: ci.taxable_amount,
        gst_rate: ci.gst_rate,
        supply_type: supplyType,
        cgst_rate: ci.cgst_rate,
        cgst_amount: ci.cgst_amount,
        sgst_rate: ci.sgst_rate,
        sgst_amount: ci.sgst_amount,
        igst_rate: ci.igst_rate,
        igst_amount: ci.igst_amount,
        total_tax: roundPaise(ci.cgst_amount + ci.sgst_amount + ci.igst_amount),
        line_total: ci.line_total,
      })),
      true // Standard invoices reconcile round off to the rupee
    )

    const invoiceDate = input.invoice_date || getTodayIST()
    const invoiceId = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const now = new Date().toISOString()

    calculatedItems.forEach((ci) => { ci.invoice_id = invoiceId })

    // Find default bank for snapshot
    const bankRes = await getBankAccounts()
    const defaultBank = (bankRes.data || []).find((b) => b.account_type !== 'Cash' && b.status === 'Active') || bankRes.data?.[0]

    const newInvoice: Invoice = {
      id: invoiceId,
      invoice_number: 'DRAFT', // number assigned upon issue
      invoice_type: input.invoice_type || 'TAX_INVOICE',
      client_id: input.client_id || null,
      client_name: input.client_name.trim(),
      project_id: input.project_id || null,
      project_name: input.project_name || null,
      milestone_id: input.milestone_id || null,
      retainer_id: input.retainer_id || null,
      quotation_id: input.quotation_id || null,
      invoice_date: invoiceDate,
      due_date: input.due_date,
      supply_type: supplyType,
      place_of_supply: input.place_of_supply,
      is_reverse_charge: input.is_reverse_charge || false,
      billing_address: input.billing_address || null,
      shipping_address: input.shipping_address || null,
      client_gstin: input.client_gstin || null,
      client_pan: input.client_pan || null,
      company_name: compSettings?.company_name || 'Triple S Production',
      company_gstin: compSettings?.gstin || compSettings?.tax_gst_number || '07AAAAA0000A1Z5',
      company_pan: compSettings?.pan_number || 'AAAAA0000A',
      company_address: compSettings?.company_address || 'Industrial Area, Phase II, New Delhi, India',
      company_bank_details: defaultBank ? {
        bank_name: defaultBank.bank_name,
        account_name: defaultBank.account_name,
        account_number: defaultBank.account_number,
        ifsc_code: defaultBank.ifsc_code || undefined,
        branch: defaultBank.branch || undefined,
      } : null,
      subtotal: totals.subtotal,
      discount_total: totals.discount_total,
      taxable_value: totals.taxable_value,
      cgst_amount: totals.cgst_amount,
      sgst_amount: totals.sgst_amount,
      igst_amount: totals.igst_amount,
      total_tax: totals.total_tax,
      round_off: totals.round_off,
      grand_total: totals.grand_total,
      amount_paid: 0.00,
      amount_due: totals.grand_total,
      tds_deducted: 0.00,
      status: 'DRAFT',
      journal_entry_id: null,
      terms_and_conditions: input.terms_and_conditions || null,
      notes: input.notes || null,
      created_by: user.id,
      created_at: now,
      updated_at: now,
      items: calculatedItems,
      allocations: [],
    }

    const store = readStoreFile()
    if (!store.invoices) store.invoices = []
    store.invoices.unshift(newInvoice)
    writeStoreFile(store)

    safeRevalidatePaths()
    return { success: true, data: newInvoice }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create invoice' }
  }
  })
}

/**
 * Issues an invoice: assigns gap-free sequential number, locks snapshot,
 * and posts the balanced General Ledger Journal Entry!
 *
 * CRITICAL RULE: NO DOUBLE-COUNTING REVENUE
 *  Dr Accounts Receivable (Asset - 1040): invoice.grand_total
 *  Cr Service Revenue (Income - 4010): invoice.taxable_value
 *  Cr Output CGST (Liability - 2021): invoice.cgst_amount (if > 0)
 *  Cr Output SGST (Liability - 2022): invoice.sgst_amount (if > 0)
 *  Cr Output IGST (Liability - 2023): invoice.igst_amount (if > 0)
 *  Dr/Cr Round-off Account (Expense - 5990): invoice.round_off (if != 0)
 */
export async function issueInvoiceAction(id: string): Promise<AccountingActionResponse<Invoice>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  return withInvoiceLock(async () => {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    if (!store.invoices) return { success: false, error: 'Invoice not found' }

    const idx = store.invoices.findIndex((inv: Invoice) => inv.id === id)
    if (idx === -1) return { success: false, error: 'Invoice not found' }

    const invoice = store.invoices[idx]
    if (invoice.status !== 'DRAFT') {
      return { success: false, error: `Invoice is already in ${invoice.status} status` }
    }

    // Preserve pre-assigned sequential number if already set, otherwise generate gap-free invoice number
    const invoiceNumber =
      invoice.invoice_number && invoice.invoice_number !== 'DRAFT'
        ? invoice.invoice_number
        : await generateDocumentNumber('INVOICE', invoice.invoice_date)

    // Build balanced double-entry journal entry lines
    const journalLines: Array<{
      account_id: string
      account_name?: string
      account_code?: string
      description: string
      debit: number
      credit: number
      project_id?: string | null
    }> = []

    // 1. Dr Accounts Receivable (Total amount to collect from client)
    journalLines.push({
      account_id: 'la-1040',
      account_name: 'Accounts Receivable',
      account_code: '1040',
      description: `Trade receivable for Invoice #${invoiceNumber} - ${invoice.client_name}`,
      debit: invoice.grand_total,
      credit: 0,
      project_id: invoice.project_id || null,
    })

    // 2. Cr Service Revenue (Earned gross income)
    journalLines.push({
      account_id: 'la-4010',
      account_name: 'Service Revenue',
      account_code: '4010',
      description: `Service Revenue recognized for Invoice #${invoiceNumber}`,
      debit: 0,
      credit: invoice.taxable_value,
      project_id: invoice.project_id || null,
    })

    // 3. Cr GST Output Tax Liabilities
    if (invoice.cgst_amount > 0) {
      journalLines.push({
        account_id: 'la-2021',
        account_name: 'Output CGST',
        account_code: '2021',
        description: `Central GST collected on Invoice #${invoiceNumber}`,
        debit: 0,
        credit: invoice.cgst_amount,
        project_id: invoice.project_id || null,
      })
    }

    if (invoice.sgst_amount > 0) {
      journalLines.push({
        account_id: 'la-2022',
        account_name: 'Output SGST',
        account_code: '2022',
        description: `State GST collected on Invoice #${invoiceNumber}`,
        debit: 0,
        credit: invoice.sgst_amount,
        project_id: invoice.project_id || null,
      })
    }

    if (invoice.igst_amount > 0) {
      journalLines.push({
        account_id: 'la-2023',
        account_name: 'Output IGST',
        account_code: '2023',
        description: `Integrated GST collected on Invoice #${invoiceNumber}`,
        debit: 0,
        credit: invoice.igst_amount,
        project_id: invoice.project_id || null,
      })
    }

    // 4. Round-off Account reconciliation
    if (invoice.round_off !== 0) {
      if (invoice.round_off > 0) {
        // Grand total increased: Credit round-off income
        journalLines.push({
          account_id: 'la-5990',
          account_name: 'Round-off Account',
          account_code: '5990',
          description: `Paise round-off adjustment on Invoice #${invoiceNumber}`,
          debit: 0,
          credit: Math.abs(invoice.round_off),
          project_id: invoice.project_id || null,
        })
      } else {
        // Grand total reduced: Debit round-off expense
        journalLines.push({
          account_id: 'la-5990',
          account_name: 'Round-off Account',
          account_code: '5990',
          description: `Paise round-off adjustment on Invoice #${invoiceNumber}`,
          debit: Math.abs(invoice.round_off),
          credit: 0,
          project_id: invoice.project_id || null,
        })
      }
    }

    // Post Journal Entry
    const jeRes = await createJournalEntryAction({
      entry_date: invoice.invoice_date,
      reference_number: invoiceNumber,
      description: `Sales Invoice Issued: ${invoiceNumber} to ${invoice.client_name}`,
      status: 'Posted',
      project_id: invoice.project_id || null,
      lines: journalLines,
    })

    const journalEntryId = jeRes.success && jeRes.data ? jeRes.data.id : null

    // Re-read fresh store so documentSeries & journalEntries written above are preserved
    const freshStore = readStoreFile()
    const freshInvoice = (freshStore.invoices || []).find((inv: Invoice) => inv.id === id)
    if (!freshInvoice) {
      return { success: false, error: 'Invoice not found' }
    }

    freshInvoice.invoice_number = invoiceNumber
    freshInvoice.status = 'ISSUED'
    freshInvoice.journal_entry_id = journalEntryId
    freshInvoice.updated_at = new Date().toISOString()

    writeStoreFile(freshStore)
    safeRevalidatePaths()

    return { success: true, data: freshInvoice }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to issue invoice' }
  }
  })
}

export async function cancelInvoiceAction(
  id: string,
  reason: string
): Promise<AccountingActionResponse<Invoice>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }
    if (!reason?.trim()) return { success: false, error: 'Cancellation reason is required' }

    const store = readStoreFile()
    if (!store.invoices) return { success: false, error: 'Invoice not found' }

    const idx = store.invoices.findIndex((inv: Invoice) => inv.id === id)
    if (idx === -1) return { success: false, error: 'Invoice not found' }

    const invoice = store.invoices[idx]

    // Block if payments are allocated
    if (invoice.amount_paid > 0 || (invoice.allocations && invoice.allocations.length > 0)) {
      return {
        success: false,
        error: 'Cannot cancel invoice with allocated payments. Issue a Credit Note or unallocate payments first.',
      }
    }

    // If an issued journal entry exists, create a balanced reversing journal entry
    if (invoice.journal_entry_id && invoice.status !== 'DRAFT') {
      const jeList: JournalEntry[] = store.journalEntries || []
      const originalJE = jeList.find((j) => j.id === invoice.journal_entry_id)
      if (originalJE) {
        const reversingLines = originalJE.lines.map((l) => ({
          account_id: l.account_id,
          account_name: l.account_name,
          account_code: l.account_code,
          description: `Reversal of ${originalJE.entry_number}: ${reason}`,
          debit: l.credit, // swap debit and credit
          credit: l.debit,
          project_id: l.project_id || null,
        }))

        await createJournalEntryAction({
          entry_date: getTodayIST(),
          reference_number: `REV-${invoice.invoice_number}`,
          description: `Reversal of Cancelled Invoice #${invoice.invoice_number}: ${reason}`,
          status: 'Posted',
          project_id: invoice.project_id || null,
          lines: reversingLines,
        })
      }
    }

    // Re-read fresh store so reversing journal entry written above is preserved
    const freshStore = readStoreFile()
    const freshInvoice = (freshStore.invoices || []).find((inv: Invoice) => inv.id === id)
    if (!freshInvoice) {
      return { success: false, error: 'Invoice not found' }
    }

    freshInvoice.status = 'CANCELLED'
    freshInvoice.notes = freshInvoice.notes ? `${freshInvoice.notes}\nCancelled: ${reason}` : `Cancelled: ${reason}`
    freshInvoice.updated_at = new Date().toISOString()

    writeStoreFile(freshStore)
    safeRevalidatePaths()

    return { success: true, data: freshInvoice }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to cancel invoice' }
  }
}

export async function deleteInvoiceAction(id: string): Promise<AccountingActionResponse<boolean>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    const list: Invoice[] = store.invoices || []
    const invoice = list.find((inv) => inv.id === id)

    if (!invoice) {
      return { success: false, error: 'Invoice not found' }
    }

    if (invoice.amount_paid > 0 || (invoice.allocations && invoice.allocations.length > 0)) {
      return {
        success: false,
        error: 'Cannot delete an invoice with recorded payments.',
      }
    }

    // Reverse and remove any associated journal entries (original or cancellation reversal)
    if (store.journalEntries && store.journalEntries.length > 0) {
      const jeIdsToRemove = new Set<string>()
      for (const je of store.journalEntries as JournalEntry[]) {
        const isOriginalJE = invoice.journal_entry_id && je.id === invoice.journal_entry_id
        const isReversalJE = je.reference_number === `REV-${invoice.invoice_number}`
        if (isOriginalJE || isReversalJE) {
          if (je.status === 'Posted') {
            for (const line of je.lines) {
              const acc = (store.ledgerAccounts || []).find((a: any) => a.id === line.account_id)
              if (acc) {
                if (acc.account_type === 'Asset' || acc.account_type === 'Expense') {
                  acc.current_balance -= line.debit - line.credit
                } else {
                  acc.current_balance -= line.credit - line.debit
                }
                acc.updated_at = new Date().toISOString()
              }
            }
          }
          jeIdsToRemove.add(je.id)
        }
      }
      if (jeIdsToRemove.size > 0) {
        store.journalEntries = store.journalEntries.filter((je: JournalEntry) => !jeIdsToRemove.has(je.id))
      }
    }

    // Unlink any quotation that was converted to this invoice
    if (store.quotations) {
      store.quotations = store.quotations.map((q: Quotation) =>
        q.converted_invoice_id === id
          ? { ...q, converted_invoice_id: null, status: q.status === 'CONVERTED' ? 'APPROVED' : q.status }
          : q
      )
    }

    store.invoices = list.filter((inv) => inv.id !== id)
    writeStoreFile(store)

    try {
      const admin = await createAdminClient()
      if (admin) {
        await admin.from('accounting_invoice_items').delete().eq('invoice_id', id)
        await admin.from('accounting_invoices').delete().eq('id', id)
      }
    } catch { }

    safeRevalidatePaths()
    return { success: true, data: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete invoice' }
  }
}

// ==============================================================================
// 3. PAYMENT RECEIPTS & MULTI-INVOICE ALLOCATIONS
// ==============================================================================

export async function getPaymentReceipts(filters?: {
  clientId?: string
  search?: string
  type?: ReceiptType
}): Promise<AccountingActionResponse<PaymentReceipt[]>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    let list: PaymentReceipt[] = store.receipts || []

    if (filters?.clientId) list = list.filter((r) => r.client_id === filters.clientId)
    if (filters?.type) list = list.filter((r) => r.receipt_type === filters.type)
    if (filters?.search) {
      const s = filters.search.toLowerCase()
      list = list.filter((r) =>
        r.receipt_number.toLowerCase().includes(s) ||
        r.client_name.toLowerCase().includes(s) ||
        (r.payment_reference && r.payment_reference.toLowerCase().includes(s))
      )
    }

    return { success: true, data: list }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch receipts' }
  }
}

export async function getPaymentReceiptById(id: string): Promise<AccountingActionResponse<PaymentReceipt | null>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    const found = (store.receipts || []).find((r: PaymentReceipt) => r.id === id) || null
    return { success: true, data: found }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch receipt' }
  }
}

/**
 * Records a client payment receipt with multi-invoice allocation.
 *
 * CRITICAL RULE: NO DOUBLE-COUNTING REVENUE
 *  Receipt against invoice(s):
 *    Dr Bank/Cash (Asset - 1010/1020): amount_received
 *    Dr TDS Receivable (Asset - 1050): tds_amount (if > 0)
 *    Dr Bank Charges (Expense - 5090): bank_charges (if > 0)
 *    Cr Accounts Receivable (Asset - 1040): total_allocated_to_invoices
 *    Cr Advance from Customers (Liability - 2030): advance_amount (unallocated remainder)
 *
 *  IT MUST NOT CREDIT INCOME!
 *  Also creates an accounting_income record linked with invoice_id so bank reconciliation matches seamlessly.
 */
export async function recordReceiptAction(input: RecordReceiptInput): Promise<AccountingActionResponse<PaymentReceipt>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  return withReceiptLock(async () => {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (!input.client_name?.trim()) return { success: false, error: 'Client name is required' }
    if (!input.amount_received || input.amount_received <= 0) {
      return { success: false, error: 'Amount received must be greater than 0' }
    }

    const store = readStoreFile()
    if (!store.invoices) store.invoices = []
    if (!store.receipts) store.receipts = []
    if (!store.income) store.income = []

    const receiptDate = input.receipt_date || getTodayIST()
    const receiptType = input.receipt_type || 'MONEY_RECEIPT'
    const receiptNumber = await generateDocumentNumber(
      receiptType === 'ADVANCE_RECEIPT_VOUCHER' ? 'ADVANCE_RECEIPT' : 'RECEIPT',
      receiptDate
    )

    const amountReceived = roundPaise(input.amount_received)
    const tdsAmount = roundPaise(input.tds_amount || 0)
    const bankCharges = roundPaise(input.bank_charges || 0)
    const totalCreditAmount = roundPaise(amountReceived + tdsAmount)

    let allocations: ReceiptAllocation[] = []
    let totalAllocated = 0

    // Auto-allocate oldest invoices first if requested and no explicit allocations provided
    let rawAllocations = input.allocations || []
    if (rawAllocations.length === 0 && input.auto_allocate_oldest) {
      const openInvoices = (store.invoices as Invoice[])
        .filter((inv) =>
          inv.client_name.toLowerCase() === input.client_name.trim().toLowerCase() &&
          inv.status !== 'PAID' &&
          inv.status !== 'CANCELLED' &&
          inv.status !== 'DRAFT' &&
          inv.amount_due > 0
        )
        .sort((a, b) => a.invoice_date.localeCompare(b.invoice_date))

      let pool = totalCreditAmount
      for (const inv of openInvoices) {
        if (pool <= 0) break
        const alloc = Math.min(pool, inv.amount_due)
        rawAllocations.push({
          invoice_id: inv.id,
          allocated_amount: alloc,
          tds_allocated: 0,
        })
        pool -= alloc
      }
    }

    // Process and validate allocations
    const receiptId = `rec-${Date.now()}`

    for (const allocInput of rawAllocations) {
      const invIdx = store.invoices.findIndex((inv: Invoice) => inv.id === allocInput.invoice_id)
      if (invIdx === -1) continue

      const inv: Invoice = store.invoices[invIdx]
      const allocAmt = roundPaise(allocInput.allocated_amount)
      const tdsAlloc = roundPaise(allocInput.tds_allocated || 0)

      if (allocAmt <= 0) continue

      // Verify not exceeding invoice amount_due
      const allowedMax = roundPaise(inv.amount_due)
      const actualAlloc = Math.min(allocAmt, allowedMax)

      allocations.push({
        id: `alloc-${Date.now()}-${inv.id.slice(-4)}`,
        receipt_id: receiptId,
        invoice_id: inv.id,
        invoice_number: inv.invoice_number,
        allocated_amount: actualAlloc,
        tds_allocated: tdsAlloc,
        created_at: new Date().toISOString(),
      })

      totalAllocated += actualAlloc

      // Update invoice settled amounts and status
      inv.amount_paid = roundPaise(inv.amount_paid + actualAlloc)
      inv.tds_deducted = roundPaise(inv.tds_deducted + tdsAlloc)
      inv.amount_due = roundPaise(Math.max(0, inv.grand_total - inv.amount_paid - inv.tds_deducted))
      inv.status = inv.amount_due <= 0 ? 'PAID' : 'PARTIALLY_PAID'
      inv.updated_at = new Date().toISOString()
    }

    totalAllocated = roundPaise(totalAllocated)
    const advanceAmount = roundPaise(Math.max(0, totalCreditAmount - totalAllocated))

    // Determine target Bank Account
    const bankRes = await getBankAccounts()
    const targetBank = input.bank_account_id
      ? (bankRes.data || []).find((b) => b.id === input.bank_account_id)
      : (bankRes.data || []).find((b) => b.account_type !== 'Cash' && b.status === 'Active') || bankRes.data?.[0]

    const bankAccountId = targetBank?.id || 'b1111111-1111-1111-1111-111111111111'
    const bankAccountName = targetBank?.account_name || 'HDFC Corporate Current'

    // =========================================================================
    // POST BALANCED DOUBLE-ENTRY JOURNAL ENTRY (NO DOUBLE COUNTING!)
    // =========================================================================
    const journalLines: Array<{
      account_id: string
      account_name?: string
      account_code?: string
      description: string
      debit: number
      credit: number
    }> = []

    // 1. Dr Bank Account (Liquid asset inflow)
    journalLines.push({
      account_id: targetBank?.account_type === 'Cash' ? 'la-1010' : 'la-1020',
      account_name: bankAccountName,
      account_code: targetBank?.account_type === 'Cash' ? '1010' : '1020',
      description: `Payment Receipt #${receiptNumber} from ${input.client_name}`,
      debit: amountReceived,
      credit: 0,
    })

    // 2. Dr TDS Receivable (Asset under Income Tax Act)
    if (tdsAmount > 0) {
      journalLines.push({
        account_id: 'la-1050',
        account_name: 'TDS Receivable',
        account_code: '1050',
        description: `TDS deducted at source by ${input.client_name} on Receipt #${receiptNumber}`,
        debit: tdsAmount,
        credit: 0,
      })
    }

    // 3. Dr Bank Charges (if gateway or wire fee deducted)
    if (bankCharges > 0) {
      journalLines.push({
        account_id: 'la-5090',
        account_name: 'Bank Charges',
        account_code: '5090',
        description: `Bank transaction charges on Receipt #${receiptNumber}`,
        debit: bankCharges,
        credit: 0,
      })
    }

    // 4. Cr Accounts Receivable (Reduces outstanding trade receivable)
    if (totalAllocated > 0) {
      journalLines.push({
        account_id: 'la-1040',
        account_name: 'Accounts Receivable',
        account_code: '1040',
        description: `Receipt applied against Invoices (${allocations.map((a) => a.invoice_number).join(', ')})`,
        debit: 0,
        credit: totalAllocated,
      })
    }

    // 5. Cr Advance from Customers (Unallocated remainder)
    if (advanceAmount > 0) {
      journalLines.push({
        account_id: 'la-2030',
        account_name: 'Advance from Customers',
        account_code: '2030',
        description: `Unadjusted customer advance on Receipt #${receiptNumber}`,
        debit: 0,
        credit: advanceAmount,
      })
    }

    // Post journal entry
    const jeRes = await createJournalEntryAction({
      entry_date: receiptDate,
      reference_number: receiptNumber,
      description: `Payment Receipt: ${receiptNumber} from ${input.client_name}`,
      status: 'Posted',
      lines: journalLines,
    })

    const journalEntryId = jeRes.success && jeRes.data ? jeRes.data.id : null

    // Re-read fresh store so documentSeries & journalEntries written above are preserved
    const freshStore = readStoreFile()
    if (!freshStore.invoices) freshStore.invoices = []
    if (!freshStore.receipts) freshStore.receipts = []
    if (!freshStore.income) freshStore.income = []

    // Apply invoice allocation updates to freshStore
    for (const alloc of allocations) {
      const freshInv = freshStore.invoices.find((inv: Invoice) => inv.id === alloc.invoice_id)
      if (freshInv) {
        freshInv.amount_paid = roundPaise(freshInv.amount_paid + alloc.allocated_amount)
        freshInv.tds_deducted = roundPaise(freshInv.tds_deducted + alloc.tds_allocated)
        freshInv.amount_due = roundPaise(Math.max(0, freshInv.grand_total - freshInv.amount_paid - freshInv.tds_deducted))
        freshInv.status = freshInv.amount_due <= 0 ? 'PAID' : 'PARTIALLY_PAID'
        freshInv.updated_at = new Date().toISOString()
      }
    }

    // Create linked accounting_income record so bank reconciliation catches this inflow
    const primaryInvoiceId = allocations[0]?.invoice_id || null
    const primaryInvoice = primaryInvoiceId ? freshStore.invoices.find((i: Invoice) => i.id === primaryInvoiceId) : null
    const incomeId = `inc-rcp-${Date.now()}`

    freshStore.income.unshift({
      id: incomeId,
      income_number: `INC-${receiptNumber}`,
      income_date: receiptDate,
      client_id: input.client_id || null,
      customer_name: input.client_name,
      campaign_project: primaryInvoice?.project_name || null,
      project_id: primaryInvoice?.project_id || null,
      income_scope: primaryInvoice?.project_id ? 'PROJECT_SERVICE' : 'RETAINER',
      income_nature: 'OPERATING',
      needs_project_review: false,
      invoice_id: primaryInvoiceId, // Linked to invoice!
      invoice_number: allocations.map((a) => a.invoice_number).join(', ') || null,
      description: `Client Receipt: ${receiptNumber} (${allocations.map((a) => a.invoice_number).join(', ') || 'Advance'})`,
      category: 'Receipt against Invoice',
      amount: amountReceived,
      tax_type: 'No Tax',
      tax_rate: 0,
      tax_amount: 0,
      total_amount: amountReceived,
      payment_method: input.payment_method,
      payment_reference: input.payment_reference || receiptNumber,
      payment_date: receiptDate,
      bank_account_id: bankAccountId,
      bank_account_name: bankAccountName,
      status: 'Received',
      received_amount: amountReceived,
      pending_amount: 0,
      notes: input.notes || null,
      attachment_url: input.attachment_url || null,
      created_by: user.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })

    const receipt: PaymentReceipt = {
      id: receiptId,
      receipt_number: receiptNumber,
      receipt_type: receiptType,
      receipt_date: receiptDate,
      client_id: input.client_id || null,
      client_name: input.client_name.trim(),
      amount_received: amountReceived,
      tds_amount: tdsAmount,
      bank_charges: bankCharges,
      total_credit_amount: totalCreditAmount,
      advance_amount: advanceAmount,
      gst_rate: 0,
      cgst_amount: 0,
      sgst_amount: 0,
      igst_amount: 0,
      payment_method: input.payment_method,
      payment_reference: input.payment_reference || null,
      bank_account_id: bankAccountId,
      bank_account_name: bankAccountName,
      notes: input.notes || null,
      attachment_url: input.attachment_url || null,
      income_id: incomeId,
      journal_entry_id: journalEntryId,
      created_by: user.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      allocations,
    }

    freshStore.receipts.unshift(receipt)
    if (bankAccountId && amountReceived > 0 && Array.isArray(freshStore.bankAccounts)) {
      const bIdx = freshStore.bankAccounts.findIndex((b: any) => b.id === bankAccountId)
      if (bIdx !== -1) {
        freshStore.bankAccounts[bIdx].current_balance = roundPaise(
          Number(freshStore.bankAccounts[bIdx].current_balance || 0) + amountReceived
        )
        freshStore.bankAccounts[bIdx].updated_at = new Date().toISOString()
      }
    }
    writeStoreFile(freshStore)
    safeRevalidatePaths()

    return { success: true, data: receipt }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to record receipt' }
  }
  })
}

/**
 * Ensures an income record has a persisted PaymentReceipt with a sequential
 * REC-MM-YYYY-N receipt number (without creating a duplicate income entry).
 */
export async function ensureReceiptForIncomeAction(input: {
  income_id: string
  receipt_date: string
  client_id?: string | null
  client_name: string
  amount: number
  payment_method?: string
  bank_account_id?: string | null
  bank_account_name?: string | null
  notes?: string | null
}): Promise<AccountingActionResponse<PaymentReceipt>> {
  const __accountingAuth = await requireAccountingAdmin()
  if (!__accountingAuth.authorized) {
    return __accountingAuth.response
  }

  return withReceiptLock(async () => {
    try {
      const user = await getCurrentUser()
      if (!user) return { success: false, error: 'Authentication required' }

      const store = readStoreFile()
      if (!store.receipts) store.receipts = []

      const existing = store.receipts.find(
        (r: PaymentReceipt) => r.income_id && r.income_id === input.income_id
      )
      if (existing) {
        return { success: true, data: existing }
      }

      const receiptDate = input.receipt_date || getTodayIST()
      const receiptNumber = await generateDocumentNumber('RECEIPT', receiptDate)

      const freshStore = readStoreFile()
      if (!freshStore.receipts) freshStore.receipts = []

      const now = new Date().toISOString()
      const amount = roundPaise(Number(input.amount || 0))
      const receipt: PaymentReceipt = {
        id: `rcp-inc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        receipt_number: receiptNumber,
        receipt_type: 'MONEY_RECEIPT',
        receipt_date: receiptDate,
        client_id: input.client_id || null,
        client_name: (input.client_name || 'Client').trim(),
        amount_received: amount,
        tds_amount: 0,
        bank_charges: 0,
        total_credit_amount: amount,
        advance_amount: 0,
        gst_rate: 0,
        cgst_amount: 0,
        sgst_amount: 0,
        igst_amount: 0,
        payment_method: (input.payment_method as PaymentReceipt['payment_method']) || 'BANK_TRANSFER',
        payment_reference: null,
        bank_account_id: input.bank_account_id || null,
        bank_account_name: input.bank_account_name || null,
        notes: input.notes || null,
        attachment_url: null,
        income_id: input.income_id,
        journal_entry_id: null,
        created_by: user.id,
        created_at: now,
        updated_at: now,
        allocations: [],
      }

      freshStore.receipts.unshift(receipt)
      writeStoreFile(freshStore)
      safeRevalidatePaths()

      return { success: true, data: receipt }
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to generate income receipt' }
    }
  })
}

// ==============================================================================
// 4. PAYMENT VOUCHERS (EXPENSE DISBURSEMENTS) & CREDIT NOTES
// ==============================================================================

export async function createPaymentVoucherAction(input: CreatePaymentVoucherInput): Promise<AccountingActionResponse<PaymentVoucher>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    if (!input.payee_name?.trim()) return { success: false, error: 'Payee name is required' }
    if (!input.amount || input.amount <= 0) return { success: false, error: 'Amount must be greater than 0' }

    const voucherDate = input.voucher_date || getTodayIST()
    const voucherNumber = await generateDocumentNumber('PAYMENT_VOUCHER', voucherDate)

    const voucher: PaymentVoucher = {
      id: `pv-${Date.now()}`,
      voucher_number: voucherNumber,
      voucher_date: voucherDate,
      expense_id: input.expense_id || null,
      vendor_id: input.vendor_id || null,
      payee_name: input.payee_name.trim(),
      amount: roundPaise(input.amount),
      payment_method: input.payment_method,
      bank_account_id: input.bank_account_id || null,
      reference_number: input.reference_number || null,
      notes: input.notes || null,
      created_by: user.id,
      created_at: new Date().toISOString(),
    }

    const store = readStoreFile()
    if (!store.paymentVouchers) store.paymentVouchers = []
    store.paymentVouchers.unshift(voucher)
    writeStoreFile(store)

    safeRevalidatePaths()
    return { success: true, data: voucher }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create payment voucher' }
  }
}

export async function createCreditNoteAction(input: CreateCreditNoteInput): Promise<AccountingActionResponse<CreditNote>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }
    if (!input.reason?.trim()) return { success: false, error: 'Credit note reason is required' }

    const store = readStoreFile()
    if (!store.invoices) return { success: false, error: 'Invoice not found' }

    const inv = store.invoices.find((i: Invoice) => i.id === input.invoice_id)
    if (!inv) return { success: false, error: 'Target invoice not found' }

    const cnDate = input.credit_note_date || getTodayIST()
    const cnNumber = await generateDocumentNumber('CREDIT_NOTE', cnDate)

    const taxableValue = roundPaise(input.taxable_value)
    const cgst = roundPaise(input.cgst_amount || 0)
    const sgst = roundPaise(input.sgst_amount || 0)
    const igst = roundPaise(input.igst_amount || 0)
    const totalAmount = roundPaise(taxableValue + cgst + sgst + igst)

    // Post reversing entry
    const journalLines: Array<{
      account_id: string
      account_name?: string
      account_code?: string
      description: string
      debit: number
      credit: number
    }> = [
      {
        account_id: 'la-4010',
        account_name: 'Service Revenue',
        account_code: '4010',
        description: `Revenue reversal via Credit Note #${cnNumber}`,
        debit: taxableValue,
        credit: 0,
      },
    ]

    if (cgst > 0) {
      journalLines.push({
        account_id: 'la-2021',
        account_name: 'Output CGST',
        account_code: '2021',
        description: `CGST reversal via Credit Note #${cnNumber}`,
        debit: cgst,
        credit: 0,
      })
    }

    if (sgst > 0) {
      journalLines.push({
        account_id: 'la-2022',
        account_name: 'Output SGST',
        account_code: '2022',
        description: `SGST reversal via Credit Note #${cnNumber}`,
        debit: sgst,
        credit: 0,
      })
    }

    if (igst > 0) {
      journalLines.push({
        account_id: 'la-2023',
        account_name: 'Output IGST',
        account_code: '2023',
        description: `IGST reversal via Credit Note #${cnNumber}`,
        debit: igst,
        credit: 0,
      })
    }

    journalLines.push({
      account_id: 'la-1040',
      account_name: 'Accounts Receivable',
      account_code: '1040',
      description: `Accounts Receivable credit adjustment for Invoice #${inv.invoice_number}`,
      debit: 0,
      credit: totalAmount,
    })

    const jeRes = await createJournalEntryAction({
      entry_date: cnDate,
      reference_number: cnNumber,
      description: `Credit Note Issued: ${cnNumber} for Invoice #${inv.invoice_number}`,
      status: 'Posted',
      project_id: inv.project_id || null,
      lines: journalLines,
    })

    const creditNote: CreditNote = {
      id: `cn-${Date.now()}`,
      credit_note_number: cnNumber,
      invoice_id: inv.id,
      invoice_number: inv.invoice_number,
      credit_note_date: cnDate,
      reason: input.reason.trim(),
      taxable_value: taxableValue,
      cgst_amount: cgst,
      sgst_amount: sgst,
      igst_amount: igst,
      total_amount: totalAmount,
      status: 'ISSUED',
      journal_entry_id: jeRes.success && jeRes.data ? jeRes.data.id : null,
      created_by: user.id,
      created_at: new Date().toISOString(),
    }

    // Re-read fresh store so documentSeries & journalEntries written above are preserved
    const freshStore = readStoreFile()
    if (!freshStore.creditNotes) freshStore.creditNotes = []
    freshStore.creditNotes.unshift(creditNote)

    const freshInv = (freshStore.invoices || []).find((i: Invoice) => i.id === inv.id)
    if (freshInv) {
      // Mark invoice as CREDIT_NOTED if full reversal
      if (totalAmount >= freshInv.amount_due) {
        freshInv.status = 'CREDIT_NOTED'
        freshInv.amount_due = 0
      } else {
        freshInv.amount_due = roundPaise(freshInv.amount_due - totalAmount)
      }
    }

    writeStoreFile(freshStore)
    safeRevalidatePaths()

    return { success: true, data: creditNote }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create credit note' }
  }
}

// ==============================================================================
// 5. ONE-TIME SAFE LINKING: LINK EXISTING INCOME TO INVOICE (NO DOUBLE COUNTING)
// ==============================================================================

export async function linkIncomeToInvoiceAction(
  incomeId: string,
  invoiceId: string
): Promise<AccountingActionResponse<{ linked: boolean }>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    if (!store.income || !store.invoices) return { success: false, error: 'Records not found' }

    const incIdx = store.income.findIndex((i: any) => i.id === incomeId)
    if (incIdx === -1) return { success: false, error: 'Income record not found' }

    const invIdx = store.invoices.findIndex((inv: any) => inv.id === invoiceId)
    if (invIdx === -1) return { success: false, error: 'Invoice record not found' }

    // Safe one-time link: NEVER re-post old entries!
    store.income[incIdx].invoice_id = invoiceId
    store.income[incIdx].updated_at = new Date().toISOString()

    writeStoreFile(store)
    safeRevalidatePaths()

    return { success: true, data: { linked: true } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to link income to invoice' }
  }
}

// ==============================================================================
// 6. DOCUMENT EMAIL DISPATCH ACTION (NON-BLOCKING, AUDIT-LOGGED)
// ==============================================================================

export async function sendDocumentEmailAction(
  documentType: 'QUOTATION' | 'INVOICE' | 'RECEIPT' | 'PAYMENT_VOUCHER' | 'CREDIT_NOTE',
  documentId: string,
  recipientEmail: string,
  customMessage?: string
): Promise<AccountingActionResponse<EmailDispatchResult>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const store = readStoreFile()
    const settings = await getCompanySettings()
    let documentNumber = ''
    let recipientName = 'Valued Client'
    let amount = 0
    let dueDateOrValidUntil: string | undefined

    if (documentType === 'QUOTATION') {
      const q = (store.quotations || []).find((item: Quotation) => item.id === documentId)
      if (!q) return { success: false, error: 'Quotation not found' }
      documentNumber = q.quotation_number
      recipientName = q.client_name || 'Valued Client'
      amount = q.grand_total
      dueDateOrValidUntil = q.valid_until

      // Mark as SENT if it was DRAFT
      if (q.status === 'DRAFT') {
        q.status = 'SENT'
        q.updated_at = new Date().toISOString()
        writeStoreFile(store)
      }
    } else if (documentType === 'INVOICE') {
      const inv = (store.invoices || []).find((item: Invoice) => item.id === documentId)
      if (!inv) return { success: false, error: 'Invoice not found' }
      documentNumber = inv.invoice_number
      recipientName = inv.client_name || 'Valued Client'
      amount = inv.grand_total
      dueDateOrValidUntil = inv.due_date
    } else if (documentType === 'RECEIPT') {
      const rec = (store.payment_receipts || []).find((item: PaymentReceipt) => item.id === documentId)
      if (!rec) return { success: false, error: 'Receipt not found' }
      documentNumber = rec.receipt_number
      recipientName = rec.client_name || 'Valued Client'
      amount = rec.amount
    } else if (documentType === 'CREDIT_NOTE') {
      const cn = (store.credit_notes || []).find((item: CreditNote) => item.id === documentId)
      if (!cn) return { success: false, error: 'Credit note not found' }
      documentNumber = cn.credit_note_number
      amount = cn.total_amount
    } else if (documentType === 'PAYMENT_VOUCHER') {
      const pv = (store.payment_vouchers || []).find((item: PaymentVoucher) => item.id === documentId)
      if (!pv) return { success: false, error: 'Payment voucher not found' }
      documentNumber = pv.voucher_number
      recipientName = pv.paid_to || 'Payee'
      amount = pv.amount
    }

    const emailResult = await sendAccountingEmail({
      documentType,
      documentId,
      documentNumber,
      recipientEmail,
      recipientName,
      amount,
      dueDateOrValidUntil,
      customMessage,
      companyName: settings.data?.company_name || 'Triple S Production',
    })

    safeRevalidatePaths()
    return { success: true, data: emailResult }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to dispatch document email' }
  }
}

function computeProjectMilestoneAmounts(
  budget: number | null,
  milestones: ProjectMilestoneConfig[]
): number[] {
  if (milestones.length === 0) return []
  const b = budget && budget > 0 ? budget : 0
  let sumNonRemainder = 0
  let remainderCount = 0

  const amounts = milestones.map((m) => {
    if (m.type === 'fixed') {
      const val = roundPaise(Number(m.value) || 0)
      sumNonRemainder += val
      return val
    }
    if (m.type === 'percent') {
      const val = b > 0 ? roundPaise((b * (Number(m.value) || 0)) / 100) : 0
      sumNonRemainder += val
      return val
    }
    remainderCount += 1
    return -1
  })

  if (remainderCount > 0) {
    const remaining = b > 0 ? Math.max(0, roundPaise(b - sumNonRemainder)) : 0
    const perRemainder = roundPaise(remaining / remainderCount)
    return amounts.map((a) => (a === -1 ? perRemainder : a))
  }
  return amounts
}

function resolveMilestoneDueDate(
  m: ProjectMilestoneConfig,
  startDate?: string | null,
  deadline?: string | null,
  fallbackDate?: string
): string {
  if (m.due_date && String(m.due_date).trim()) {
    return String(m.due_date).slice(0, 10)
  }
  if (m.day_offset !== undefined && m.day_offset !== null && startDate) {
    const d = new Date(startDate)
    if (!isNaN(d.getTime())) {
      d.setDate(d.getDate() + Number(m.day_offset))
      return d.toISOString().slice(0, 10)
    }
  }
  if (deadline && String(deadline).trim()) {
    return String(deadline).slice(0, 10)
  }
  return fallbackDate || getTodayIST()
}

export async function syncProjectInvoices(params: {
  projectId: string
  projectName: string
  clientId: string
  clientName: string
  allocatedBudget: number | null
  milestones: ProjectMilestoneConfig[]
  startDate?: string | null
  deadline?: string | null
  userId: string
}): Promise<AccountingActionResponse<{ createdInvoiceIds: string[]; warnings: string[] }>> {
  const __accountingAuth = await requireAccountingAdmin();
  if (!__accountingAuth.authorized) {
      return __accountingAuth.response;
  }
  try {
    const {
      projectId,
      projectName,
      clientId,
      clientName,
      allocatedBudget,
      milestones,
      startDate,
      deadline,
      userId,
    } = params

    const invoiceDate = getTodayIST()
    const now = new Date().toISOString()

    const compSettingsRes = await getCompanySettings()
    const compSettings = compSettingsRes.data
    const compState = compSettings?.state || '07-Delhi'
    const bankRes = await getBankAccounts()
    const defaultBank =
      (bankRes.data || []).find((b) => b.account_type !== 'Cash' && b.status === 'Active') ||
      bankRes.data?.[0]

    const makeDraftInvoice = (
      invoiceNumber: string,
      amount: number,
      dueDate: string,
      description: string,
      milestoneId: string | null
    ): Invoice => {
      const invId = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      const cleanAmount = roundPaise(amount)
      const item: InvoiceItem = {
        id: `ivi-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        invoice_id: invId,
        item_order: 1,
        description,
        hsn_sac: null,
        quantity: 1,
        unit: milestoneId ? 'Milestone' : 'Project',
        rate: cleanAmount,
        discount_rate: 0,
        discount_amount: 0,
        taxable_amount: cleanAmount,
        gst_rate: 0,
        cgst_rate: 0,
        cgst_amount: 0,
        sgst_rate: 0,
        sgst_amount: 0,
        igst_rate: 0,
        igst_amount: 0,
        line_total: cleanAmount,
      }

      return {
        id: invId,
        invoice_number: invoiceNumber,
        invoice_type: 'TAX_INVOICE',
        client_id: clientId,
        client_name: clientName,
        project_id: projectId,
        project_name: projectName,
        milestone_id: milestoneId,
        milestoneId: milestoneId,
        retainer_id: null,
        quotation_id: null,
        invoice_date: invoiceDate,
        due_date: dueDate,
        supply_type: determineSupplyType(compState, compState),
        place_of_supply: compState,
        is_reverse_charge: false,
        billing_address: null,
        shipping_address: null,
        client_gstin: null,
        client_pan: null,
        company_name: compSettings?.company_name || 'Triple S Production',
        company_gstin: compSettings?.gstin || compSettings?.tax_gst_number || '07AAAAA0000A1Z5',
        company_pan: compSettings?.pan_number || 'AAAAA0000A',
        company_address: compSettings?.company_address || 'Industrial Area, Phase II, New Delhi, India',
        company_bank_details: defaultBank
          ? {
              bank_name: defaultBank.bank_name,
              account_name: defaultBank.account_name,
              account_number: defaultBank.account_number,
              ifsc_code: defaultBank.ifsc_code || undefined,
              branch: defaultBank.branch || undefined,
            }
          : null,
        subtotal: cleanAmount,
        discount_total: 0,
        taxable_value: cleanAmount,
        cgst_amount: 0,
        sgst_amount: 0,
        igst_amount: 0,
        total_tax: 0,
        round_off: 0,
        grand_total: cleanAmount,
        amount_paid: 0,
        amount_due: cleanAmount,
        tds_deducted: 0,
        status: 'DRAFT',
        journal_entry_id: null,
        terms_and_conditions: null,
        notes: milestoneId ? `Auto-generated for project milestone` : `Auto-generated for project budget`,
        created_by: userId,
        created_at: now,
        updated_at: now,
        items: [item],
        allocations: [],
      }
    }

    const updateDraftInvoice = (
      existing: Invoice,
      amount: number,
      dueDate: string,
      description: string
    ) => {
      const cleanAmount = roundPaise(amount)
      existing.client_id = clientId
      existing.client_name = clientName
      existing.project_name = projectName
      existing.due_date = dueDate
      existing.subtotal = cleanAmount
      existing.taxable_value = cleanAmount
      existing.cgst_amount = 0
      existing.sgst_amount = 0
      existing.igst_amount = 0
      existing.total_tax = 0
      existing.round_off = 0
      existing.grand_total = cleanAmount
      existing.amount_due = cleanAmount
      existing.updated_at = now
      if (existing.items && existing.items.length > 0) {
        existing.items[0].description = description
        existing.items[0].rate = cleanAmount
        existing.items[0].taxable_amount = cleanAmount
        existing.items[0].line_total = cleanAmount
      }
    }

    // Determine desired invoices to create, update, or remove (keyed uniquely by milestoneId)
    const initialStore = readStoreFile()
    const existingProjectInvoices: Invoice[] = (initialStore.invoices || []).filter(
      (inv: Invoice) => inv.project_id === projectId && inv.status !== 'CANCELLED'
    )

    const toCreate: Array<{
      amount: number
      dueDate: string
      description: string
      milestoneId: string
    }> = []
    const toUpdate: Array<{
      invoiceId: string
      amount: number
      dueDate: string
      description: string
      milestoneId: string
    }> = []
    const toDeleteIds = new Set<string>()
    const warnings: string[] = []
    const seenMilestoneIds = new Set<string>()

    if (milestones.length > 0) {
      const amounts = computeProjectMilestoneAmounts(allocatedBudget, milestones)
      milestones.forEach((m, idx) => {
        const amount = amounts[idx]
        const dueDate = resolveMilestoneDueDate(m, startDate, deadline, invoiceDate)
        const description = `${projectName} - ${m.name}`
        const mId = m.id || `ms-${projectId}-${idx}`
        if (seenMilestoneIds.has(mId)) return
        seenMilestoneIds.add(mId)

        const existing = existingProjectInvoices.find(
          (inv) => (inv.milestoneId || inv.milestone_id) === mId
        )

        if (existing) {
          // Never modify Issued, Paid, or non-draft invoices
          if (existing.status === 'DRAFT' && existing.amount_paid === 0) {
            toUpdate.push({ invoiceId: existing.id, amount, dueDate, description, milestoneId: mId })
          } else {
            const existingDesc = existing.items?.[0]?.description || ''
            const hasChanged =
              Math.abs(roundPaise(existing.grand_total) - roundPaise(amount)) > 0.01 ||
              existing.due_date !== dueDate ||
              (existingDesc && existingDesc !== description)
            if (hasChanged) {
              warnings.push(
                `Milestone "${m.name}" is linked to ${existing.status} invoice ${existing.invoice_number}, which was not modified.`
              )
            }
          }
        } else if (amount > 0) {
          toCreate.push({ amount, dueDate, description, milestoneId: mId })
        }
      })

      // Handle invoices for deleted milestones (never create budget-only invoices)
      for (const existing of existingProjectInvoices) {
        const invMilestoneId = existing.milestoneId || existing.milestone_id
        if (!invMilestoneId || !seenMilestoneIds.has(invMilestoneId)) {
          if (existing.status === 'DRAFT' && existing.amount_paid === 0) {
            toDeleteIds.add(existing.id)
          } else {
            warnings.push(
              `Deleted milestone was linked to ${existing.status} invoice ${existing.invoice_number}, which was kept unchanged.`
            )
          }
        }
      }
    }

    // Generate unique sequential numbers BEFORE reading/writing store.invoices
    // so documentSeries updates are not overwritten
    const generatedNumbers: string[] = []
    for (let i = 0; i < toCreate.length; i++) {
      const num = await generateDocumentNumber('INVOICE', invoiceDate)
      generatedNumbers.push(num)
    }

    const store = readStoreFile()
    if (!store.invoices) store.invoices = []

    if (toDeleteIds.size > 0) {
      store.invoices = store.invoices.filter((item: Invoice) => !toDeleteIds.has(item.id))
    }

    for (const upd of toUpdate) {
      const inv = store.invoices.find((item: Invoice) => item.id === upd.invoiceId)
      if (inv && inv.status === 'DRAFT' && inv.amount_paid === 0) {
        inv.milestone_id = upd.milestoneId
        inv.milestoneId = upd.milestoneId
        updateDraftInvoice(inv, upd.amount, upd.dueDate, upd.description)
      }
    }

    const createdInvoiceIds: string[] = []
    for (let i = 0; i < toCreate.length; i++) {
      const spec = toCreate[i]
      // Extra guard: ensure no duplicate non-cancelled invoice exists for this milestoneId
      const duplicate = store.invoices.some(
        (inv: Invoice) =>
          inv.project_id === projectId &&
          inv.status !== 'CANCELLED' &&
          (inv.milestoneId || inv.milestone_id) === spec.milestoneId
      )
      if (duplicate) continue

      const newInv = makeDraftInvoice(
        generatedNumbers[i],
        spec.amount,
        spec.dueDate,
        spec.description,
        spec.milestoneId
      )
      store.invoices.unshift(newInv)
      createdInvoiceIds.push(newInv.id)
    }

    if (toDeleteIds.size > 0 || toUpdate.length > 0 || createdInvoiceIds.length > 0) {
      writeStoreFile(store)
      safeRevalidatePaths()
    }

    return { success: true, data: { createdInvoiceIds, warnings } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to sync project invoices' }
  }
}

