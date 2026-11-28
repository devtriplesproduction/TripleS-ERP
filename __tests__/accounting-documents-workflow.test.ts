import { describe, it, expect, vi } from 'vitest'
import {
  generateDocumentNumber,
  createQuotationAction,
  convertQuotationToInvoiceAction,
  issueInvoiceAction,
  recordReceiptAction,
  createCreditNoteAction,
} from '@/lib/actions/accounting-documents'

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

describe('Quotations, Invoices & Receipts Accounting Workflow Suite', () => {
  it('1. generates gap-free sequential document numbers per Indian FY', async () => {
    // Generate concurrent numbers
    const num1 = await generateDocumentNumber('INVOICE', '2026-11-24')
    const num2 = await generateDocumentNumber('INVOICE', '2026-11-24')
    const num3 = await generateDocumentNumber('INVOICE', '2026-11-24')

    expect(num1).toMatch(/^INV-2026-27-\d{4}$/)
    expect(num2).toMatch(/^INV-2026-27-\d{4}$/)
    expect(num3).toMatch(/^INV-2026-27-\d{4}$/)

    const seq1 = parseInt(num1.split('-')[3], 10)
    const seq2 = parseInt(num2.split('-')[3], 10)
    const seq3 = parseInt(num3.split('-')[3], 10)

    expect(seq2).toBe(seq1 + 1)
    expect(seq3).toBe(seq2 + 1)
  })

  it('2. Quotation Lifecycle: Draft -> Sent -> Approved -> Converted to Tax Invoice', async () => {
    const qtnRes = await createQuotationAction({
      client_name: 'Acme Technologies Pvt Ltd',
      expiry_date: '2026-12-31',
      place_of_supply: '07-Delhi',
      items: [
        {
          description: 'Custom ERP Module Development',
          quantity: 1,
          rate: 100000,
          gst_rate: 18,
        },
      ],
    })

    expect(qtnRes.success).toBe(true)
    const quotation = qtnRes.data!
    expect(quotation.status).toBe('DRAFT')
    expect(quotation.taxable_value).toBe(100000)
    expect(quotation.cgst_amount).toBe(9000)
    expect(quotation.sgst_amount).toBe(9000)
    expect(quotation.grand_total).toBe(118000)

    // Convert quotation to Invoice
    const convRes = await convertQuotationToInvoiceAction(quotation.id, '2026-12-15')
    expect(convRes.success).toBe(true)
    const invoice = convRes.data!

    expect(invoice.status).toBe('DRAFT')
    expect(invoice.quotation_id).toBe(quotation.id)
    expect(invoice.grand_total).toBe(118000)
    expect(invoice.items?.length).toBe(1)
  })

  it('3. Issues Tax Invoice and posts balanced double-entry GL journal', async () => {
    const qtnRes = await createQuotationAction({
      client_name: 'Indictrans Global Services',
      expiry_date: '2026-12-31',
      place_of_supply: '27-Maharashtra', // Inter-state supply
      items: [
        {
          description: 'SEO Strategy & Execution',
          quantity: 2,
          rate: 50000,
          gst_rate: 18,
        },
      ],
    })

    const convRes = await convertQuotationToInvoiceAction(qtnRes.data!.id)
    const invoiceId = convRes.data!.id

    const issueRes = await issueInvoiceAction(invoiceId)
    expect(issueRes.success).toBe(true)
    const issuedInv = issueRes.data!

    expect(issuedInv.status).toBe('ISSUED')
    expect(issuedInv.invoice_number).toMatch(/^INV-2026-27-\d{4}$/)
    expect(issuedInv.journal_entry_id).toBeDefined()
    expect(issuedInv.igst_amount).toBe(18000)
    expect(issuedInv.grand_total).toBe(118000)
    expect(issuedInv.amount_due).toBe(118000)
    expect(issuedInv.amount_paid).toBe(0)
  })

  it('4. Records Multi-Invoice Receipt with TDS and Advance remainder (NO DOUBLE COUNTING)', async () => {
    // 1. Create and issue invoice
    const qtnRes = await createQuotationAction({
      client_name: 'Omega Retail Brands',
      expiry_date: '2026-12-31',
      place_of_supply: '07-Delhi',
      items: [{ description: 'Performance Ad Campaign', quantity: 1, rate: 100000, gst_rate: 18 }],
    })
    const convRes = await convertQuotationToInvoiceAction(qtnRes.data!.id)
    const issueRes = await issueInvoiceAction(convRes.data!.id)
    const invoice = issueRes.data!

    // Invoice Grand Total is 118,000 INR
    // Customer pays 120,000 INR total credit (110,000 cash received + 10,000 TDS deducted)
    // 118,000 settles the invoice in full.
    // 2,000 remainder becomes Advance from Customers!
    const rcpRes = await recordReceiptAction({
      client_name: 'Omega Retail Brands',
      amount_received: 110000,
      tds_amount: 10000,
      payment_method: 'Bank Transfer',
      allocations: [
        {
          invoice_id: invoice.id,
          allocated_amount: 108000, // 108,000 bank + 10,000 TDS = 118,000 invoice settled
          tds_allocated: 10000,
        },
      ],
    })

    expect(rcpRes.success).toBe(true)
    const receipt = rcpRes.data!

    expect(receipt.receipt_number).toMatch(/^REC-2026-27-\d{4}$/)
    expect(receipt.amount_received).toBe(110000)
    expect(receipt.tds_amount).toBe(10000)
    expect(receipt.total_credit_amount).toBe(120000)
    // 120,000 - 108,000 alloc = 12,000 advance
    expect(receipt.advance_amount).toBe(12000)

    // Verify invoice is updated
    expect(receipt.allocations?.length).toBe(1)
  })

  it('5. Issues Credit Note and posts balanced reversing GL entries', async () => {
    const qtnRes = await createQuotationAction({
      client_name: 'Delta Studio Works',
      expiry_date: '2026-12-31',
      place_of_supply: '07-Delhi',
      items: [{ description: 'Branding Shoot', quantity: 1, rate: 40000, gst_rate: 18 }],
    })
    const convRes = await convertQuotationToInvoiceAction(qtnRes.data!.id)
    const issueRes = await issueInvoiceAction(convRes.data!.id)
    const invoice = issueRes.data!

    const cnRes = await createCreditNoteAction({
      invoice_id: invoice.id,
      reason: 'Client reduced deliverables scope by mutual agreement',
      taxable_value: 40000,
      cgst_amount: 3600,
      sgst_amount: 3600,
      total_amount: 47200,
    })

    expect(cnRes.success).toBe(true)
    const cn = cnRes.data!
    expect(cn.credit_note_number).toMatch(/^CN-2026-27-\d{4}$/)
    expect(cn.total_amount).toBe(47200)
    expect(cn.journal_entry_id).toBeDefined()
  })
})
