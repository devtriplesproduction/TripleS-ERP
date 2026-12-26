import { describe, it, expect, beforeEach, vi } from 'vitest'

let mockStore: Record<string, any> = {}

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({
    id: 'admin-user-001',
    email: 'admin@triplesproduction.com',
    role: 'Admin',
  }),
}))

vi.mock('@/lib/permissions/accounting', () => ({
  requireAccountingAdmin: vi.fn().mockResolvedValue({
    authorized: true,
    user: { id: 'admin-user-001', role: 'Admin' },
  }),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue(null),
  createAdminClient: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/lib/utils/accounting-store', () => ({
  ACCOUNTING_STORE_PATH: 'mock-accounting-store.json',
  readAccountingStoreRaw: vi.fn(() => JSON.parse(JSON.stringify(mockStore))),
  writeAccountingStoreRaw: vi.fn((data: any) => {
    mockStore = JSON.parse(JSON.stringify(data))
  }),
}))

vi.mock('@/lib/actions/accounting', () => ({
  getCompanySettings: vi.fn().mockResolvedValue({ success: true, data: {} }),
  createJournalEntryAction: vi.fn().mockResolvedValue({ success: true, data: { id: 'je-1' } }),
  getBankAccounts: vi.fn().mockResolvedValue({
    success: true,
    data: [
      {
        id: 'bank-1',
        account_name: 'HDFC Corporate Current',
        account_type: 'Bank',
        status: 'Active',
      },
    ],
  }),
}))

import {
  generateDocumentNumber,
  recordReceiptAction,
  createInvoiceAction,
  issueInvoiceAction,
  createQuotationAction,
} from '@/lib/actions/accounting-documents'

describe('Payment Receipt Numbering (REC-MM-YYYY-N)', () => {
  beforeEach(() => {
    mockStore = {
      documentSeries: [],
      receipts: [],
      invoices: [],
      income: [],
    }
  })

  it('continues from existing yearly series count (152 -> REC-04-2026-153)', async () => {
    mockStore.documentSeries.push({
      id: 'ds-RECEIPT_2026',
      document_type: 'RECEIPT',
      prefix: 'REC',
      financial_year: '2026',
      current_number: 152,
      padding_digits: 1,
    })

    const num = await generateDocumentNumber('RECEIPT', '2026-04-15')
    expect(num).toBe('REC-04-2026-153')
  })

  it('continues yearly sequence across different months in the same year (153 -> REC-12-2026-154)', async () => {
    mockStore.documentSeries.push({
      id: 'ds-RECEIPT_2026',
      document_type: 'RECEIPT',
      prefix: 'REC',
      financial_year: '2026',
      current_number: 152,
      padding_digits: 1,
    })

    const first = await generateDocumentNumber('RECEIPT', '2026-04-15')
    const second = await generateDocumentNumber('RECEIPT', '2026-12-26')

    expect(first).toBe('REC-04-2026-153')
    expect(second).toBe('REC-12-2026-154')
  })

  it('resets cleanly to 1 when a new calendar year starts (2026@300 -> REC-01-2027-1)', async () => {
    mockStore.documentSeries.push({
      id: 'ds-RECEIPT_2026',
      document_type: 'RECEIPT',
      prefix: 'REC',
      financial_year: '2026',
      current_number: 300,
      padding_digits: 1,
    })

    const first2027 = await generateDocumentNumber('RECEIPT', '2027-01-01')
    expect(first2027).toBe('REC-01-2027-1')

    // Ensure 2026 counter was not overwritten
    const series2026 = mockStore.documentSeries.find(
      (s: any) => s.document_type === 'RECEIPT' && s.financial_year === '2026'
    )
    expect(series2026.current_number).toBe(300)
  })

  it('seeds from existing saved receipts when no series row exists yet for that year', async () => {
    mockStore.receipts.push(
      { id: 'r1', receipt_number: 'REC-02-2026-41' },
      { id: 'r2', receipt_number: 'REC-03-2026-42' }
    )

    const nextNum = await generateDocumentNumber('RECEIPT', '2026-05-10')
    expect(nextNum).toBe('REC-05-2026-43')
  })

  it('serializes concurrent Promise.all receipt creations first-come, first-serve with zero duplicates', async () => {
    const inputs = Array.from({ length: 5 }, (_, idx) => ({
      receipt_date: '2026-06-15',
      client_name: `Client ${idx + 1}`,
      amount_received: 1000 * (idx + 1),
      payment_method: 'BANK_TRANSFER' as const,
      allocations: [],
    }))

    const results = await Promise.all(inputs.map((inp) => recordReceiptAction(inp)))
    expect(results.every((r) => r.success)).toBe(true)

    const numbers = results.map((r) => r.data?.receipt_number)
    expect(numbers).toEqual([
      'REC-06-2026-1',
      'REC-06-2026-2',
      'REC-06-2026-3',
      'REC-06-2026-4',
      'REC-06-2026-5',
    ])
    expect(new Set(numbers).size).toBe(5)
    expect(mockStore.receipts).toHaveLength(5)
  })

  it('keeps PROFORMA financial-year numbering unchanged', async () => {
    const pi = await generateDocumentNumber('PROFORMA', '2026-04-15')
    expect(pi).toBe('PI-2026-27-0001')
  })
})

describe('Quotation Numbering (QTN-MM-YYYY-N)', () => {
  beforeEach(() => {
    mockStore = {
      documentSeries: [],
      receipts: [],
      invoices: [],
      quotations: [],
      income: [],
    }
  })

  it('continues from existing yearly series count (152 -> QTN-04-2026-153)', async () => {
    mockStore.documentSeries.push({
      id: 'ds-QUOTATION_2026',
      document_type: 'QUOTATION',
      prefix: 'QTN',
      financial_year: '2026',
      current_number: 152,
      padding_digits: 1,
    })

    const num = await generateDocumentNumber('QUOTATION', '2026-04-15')
    expect(num).toBe('QTN-04-2026-153')
  })

  it('continues yearly sequence across different months in the same year (153 -> QTN-12-2026-154)', async () => {
    mockStore.documentSeries.push({
      id: 'ds-QUOTATION_2026',
      document_type: 'QUOTATION',
      prefix: 'QTN',
      financial_year: '2026',
      current_number: 152,
      padding_digits: 1,
    })

    const first = await generateDocumentNumber('QUOTATION', '2026-04-15')
    const second = await generateDocumentNumber('QUOTATION', '2026-12-26')

    expect(first).toBe('QTN-04-2026-153')
    expect(second).toBe('QTN-12-2026-154')
  })

  it('resets cleanly to 1 when a new calendar year starts (2026@300 -> QTN-01-2027-1)', async () => {
    mockStore.documentSeries.push({
      id: 'ds-QUOTATION_2026',
      document_type: 'QUOTATION',
      prefix: 'QTN',
      financial_year: '2026',
      current_number: 300,
      padding_digits: 1,
    })

    const first2027 = await generateDocumentNumber('QUOTATION', '2027-01-01')
    expect(first2027).toBe('QTN-01-2027-1')

    const series2026 = mockStore.documentSeries.find(
      (s: any) => s.document_type === 'QUOTATION' && s.financial_year === '2026'
    )
    expect(series2026.current_number).toBe(300)
  })

  it('seeds from existing saved quotations when no series row exists yet for that year', async () => {
    mockStore.quotations.push(
      { id: 'q1', quotation_number: 'QTN-02-2026-41' },
      { id: 'q2', quotation_number: 'QTN-03-2026-42' }
    )

    const nextNum = await generateDocumentNumber('QUOTATION', '2026-05-10')
    expect(nextNum).toBe('QTN-05-2026-43')
  })

  it('serializes concurrent Promise.all quotation creations first-come, first-serve with zero duplicates', async () => {
    const results = await Promise.all(
      Array.from({ length: 4 }, (_, idx) =>
        createQuotationAction({
          client_name: `Client ${idx + 1}`,
          issue_date: '2026-08-15',
          expiry_date: '2026-09-14',
          place_of_supply: '07-Delhi',
          items: [
            {
              description: `Estimate Item ${idx + 1}`,
              quantity: 1,
              rate: 5000 * (idx + 1),
              gst_rate: 18,
            },
          ],
        })
      )
    )

    expect(results.every((r) => r.success && r.data)).toBe(true)
    const numbers = results.map((r) => r.data?.quotation_number)
    expect(numbers).toEqual([
      'QTN-08-2026-1',
      'QTN-08-2026-2',
      'QTN-08-2026-3',
      'QTN-08-2026-4',
    ])
    expect(new Set(numbers).size).toBe(4)
  })
})

describe('Invoice Numbering (INV-MM-YYYY-N)', () => {
  beforeEach(() => {
    mockStore = {
      documentSeries: [],
      receipts: [],
      invoices: [],
      income: [],
    }
  })

  it('continues from existing yearly series count (152 -> INV-04-2026-153)', async () => {
    mockStore.documentSeries.push({
      id: 'ds-INVOICE_2026',
      document_type: 'INVOICE',
      prefix: 'INV',
      financial_year: '2026',
      current_number: 152,
      padding_digits: 1,
    })

    const num = await generateDocumentNumber('INVOICE', '2026-04-15')
    expect(num).toBe('INV-04-2026-153')
  })

  it('continues yearly sequence across different months in the same year (153 -> INV-12-2026-154)', async () => {
    mockStore.documentSeries.push({
      id: 'ds-INVOICE_2026',
      document_type: 'INVOICE',
      prefix: 'INV',
      financial_year: '2026',
      current_number: 152,
      padding_digits: 1,
    })

    const first = await generateDocumentNumber('INVOICE', '2026-04-15')
    const second = await generateDocumentNumber('INVOICE', '2026-12-26')

    expect(first).toBe('INV-04-2026-153')
    expect(second).toBe('INV-12-2026-154')
  })

  it('resets cleanly to 1 when a new calendar year starts (2026@300 -> INV-01-2027-1)', async () => {
    mockStore.documentSeries.push({
      id: 'ds-INVOICE_2026',
      document_type: 'INVOICE',
      prefix: 'INV',
      financial_year: '2026',
      current_number: 300,
      padding_digits: 1,
    })

    const first2027 = await generateDocumentNumber('INVOICE', '2027-01-01')
    expect(first2027).toBe('INV-01-2027-1')

    const series2026 = mockStore.documentSeries.find(
      (s: any) => s.document_type === 'INVOICE' && s.financial_year === '2026'
    )
    expect(series2026.current_number).toBe(300)
  })

  it('seeds from existing saved invoices when no series row exists yet for that year', async () => {
    mockStore.invoices.push(
      { id: 'i1', invoice_number: 'INV-02-2026-41' },
      { id: 'i2', invoice_number: 'INV-03-2026-42' }
    )

    const nextNum = await generateDocumentNumber('INVOICE', '2026-05-10')
    expect(nextNum).toBe('INV-05-2026-43')
  })

  it('serializes concurrent Promise.all invoice creations and issuances with zero duplicates', async () => {
    const draftResults = await Promise.all(
      Array.from({ length: 4 }, (_, idx) =>
        createInvoiceAction({
          client_name: `Client ${idx + 1}`,
          invoice_date: '2026-07-15',
          due_date: '2026-07-30',
          place_of_supply: '07-Delhi',
          items: [
            {
              description: `Service ${idx + 1}`,
              quantity: 1,
              rate: 1000 * (idx + 1),
              gst_rate: 18,
            },
          ],
        })
      )
    )

    expect(draftResults.every((r) => r.success && r.data)).toBe(true)

    const issuedResults = await Promise.all(
      draftResults.map((r) => issueInvoiceAction(r.data!.id))
    )

    expect(issuedResults.every((r) => r.success && r.data)).toBe(true)
    const numbers = issuedResults.map((r) => r.data?.invoice_number)
    expect(numbers).toEqual([
      'INV-07-2026-1',
      'INV-07-2026-2',
      'INV-07-2026-3',
      'INV-07-2026-4',
    ])
    expect(new Set(numbers).size).toBe(4)
  })
})
