import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  ACCOUNTING_STORE_PATH,
  readAccountingStoreRaw,
  writeAccountingStoreRaw,
} from '@/lib/utils/accounting-store'
import {
  createInvoiceAction,
  issueInvoiceAction,
  recordReceiptAction,
  getInvoices,
} from '@/lib/actions/accounting-documents'
import {
  createExpenseAction,
  getJournalEntries,
} from '@/lib/actions/accounting'

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({
    id: 'emp-user-456',
    email: 'employee@triplesproduction.com',
    role: 'Admin',
    employee_id: 'EMP-001',
    employee_name: 'Admin User',
  }),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

describe('Accounting Data Loss Prevention Regression Tests', () => {
  let originalStoreRaw: string | null = null

  beforeEach(() => {
    originalStoreRaw = fs.existsSync(ACCOUNTING_STORE_PATH)
      ? fs.readFileSync(ACCOUNTING_STORE_PATH, 'utf-8')
      : null
  })

  afterEach(() => {
    if (originalStoreRaw !== null) {
      fs.writeFileSync(ACCOUNTING_STORE_PATH, originalStoreRaw, 'utf-8')
    }
  })

  it('preserves journal entries and documentSeries when issuing an invoice and recording a receipt', async () => {
    const invRes = await createInvoiceAction({
      client_name: 'Regression Test Client',
      due_date: '2026-12-31',
      place_of_supply: '07-Delhi',
      items: [
        {
          description: 'Consulting Retainer',
          quantity: 1,
          rate: 10000,
          gst_rate: 18,
        },
      ],
    })
    expect(invRes.success).toBe(true)
    const draftInv = invRes.data!

    const issuedRes = await issueInvoiceAction(draftInv.id)
    expect(issuedRes.success).toBe(true)
    const issuedInv = issuedRes.data!
    expect(issuedInv.journal_entry_id).toBeTruthy()

    // Verify journal entry persisted on disk (was previously wiped by stale writeStoreFile)
    const storeAfterIssue = readAccountingStoreRaw<any>()
    const jeAfterIssue = (storeAfterIssue?.journalEntries || []).find(
      (j: any) => j.id === issuedInv.journal_entry_id
    )
    expect(jeAfterIssue).toBeDefined()
    expect(jeAfterIssue.reference_number).toBe(issuedInv.invoice_number)

    // Record a receipt against the issued invoice
    const recRes = await recordReceiptAction({
      client_name: 'Regression Test Client',
      amount_received: issuedInv.grand_total,
      payment_method: 'Bank Transfer',
      allocations: [
        {
          invoice_id: issuedInv.id,
          allocated_amount: issuedInv.grand_total,
        },
      ],
    })
    expect(recRes.success).toBe(true)
    const receipt = recRes.data!
    expect(receipt.journal_entry_id).toBeTruthy()

    const storeAfterReceipt = readAccountingStoreRaw<any>()
    const jeAfterReceipt = (storeAfterReceipt?.journalEntries || []).find(
      (j: any) => j.id === receipt.journal_entry_id
    )
    expect(jeAfterReceipt).toBeDefined()

    const jeRes = await getJournalEntries()
    expect(jeRes.success).toBe(true)
    expect(jeRes.data?.some((j) => j.id === issuedInv.journal_entry_id)).toBe(true)
    expect(jeRes.data?.some((j) => j.id === receipt.journal_entry_id)).toBe(true)
  })

  it('invalidates accounting.ts cachedStore when accounting-documents.ts writes an invoice', async () => {
    // Warm up accounting.ts cachedStore first
    const jeBefore = await getJournalEntries()
    expect(jeBefore.success).toBe(true)

    // Create invoice via accounting-documents.ts (writes directly to disk)
    const invRes = await createInvoiceAction({
      client_name: 'Cache Sync Client',
      due_date: '2026-12-31',
      place_of_supply: '07-Delhi',
      items: [{ description: 'Design Sprint', quantity: 1, rate: 5000, gst_rate: 18 }],
    })
    expect(invRes.success).toBe(true)
    const createdInvId = invRes.data!.id

    // Now trigger a write via accounting.ts (previously overwrote disk with stale cachedStore)
    const expRes = await createExpenseAction({
      expense_date: '2026-12-04',
      vendor_payee: 'Test Vendor',
      description: 'Cloud Hosting',
      category: 'Software & Subscriptions',
      amount: 1000,
      tax_type: 'No Tax',
      payment_method: 'Bank Transfer',
      status: 'Pending',
      expense_scope: 'IN_HOUSE_OVERHEAD',
    })
    expect(expRes.error).toBeUndefined()
    expect(expRes.success).toBe(true)

    // Verify the invoice created in accounting-documents.ts is still present
    const invoicesRes = await getInvoices()
    expect(invoicesRes.success).toBe(true)
    expect(invoicesRes.data?.some((i) => i.id === createdInvId)).toBe(true)
  })

  it('throws on corrupted JSON instead of silently returning empty object or wiping data', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-store-test-'))
    const corruptPath = path.join(tmpDir, 'corrupt.json')
    fs.writeFileSync(corruptPath, '{"invoices": [', 'utf-8')

    expect(() => readAccountingStoreRaw(corruptPath)).toThrow()

    const validPath = path.join(tmpDir, 'atomic.json')
    writeAccountingStoreRaw({ ok: true }, validPath, true)
    expect(readAccountingStoreRaw<{ ok: boolean }>(validPath)).toEqual({ ok: true })

    fs.rmSync(tmpDir, { recursive: true, force: true })
  })
})
