/**
 * Accounting Document PDF Generator for TripleS ERP
 * Uses jsPDF to render crisp, pixel-perfect, branded A4 documents:
 *  - Tax Invoices (GST-compliant with CGST/SGST/IGST breakdown)
 *  - Quotations / Estimates
 *  - Payment Receipts / Money Receipts
 *  - Payment Vouchers (Expenses)
 *  - Credit Notes
 */

import { jsPDF } from 'jspdf'
import {
  Invoice,
  Quotation,
  PaymentReceipt,
  PaymentVoucher,
  CreditNote,
  AccountingCompanySettings,
} from '@/types/accounting'
import { numberToWordsINR } from './gst-calculator'

const PRIMARY_COLOR: [number, number, number] = [17, 24, 39] // Zinc 900
const ACCENT_COLOR: [number, number, number] = [16, 185, 129] // Emerald 600
const MUTED_COLOR: [number, number, number] = [100, 116, 139] // Slate 500
const BORDER_COLOR: [number, number, number] = [226, 232, 240] // Slate 200
const BG_LIGHT: [number, number, number] = [248, 250, 252] // Slate 50

function formatINR(val?: number): string {
  if (val === undefined || isNaN(val)) return '0.00'
  return val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * Draws standard company header across all document types
 */
function drawDocumentHeader(
  doc: jsPDF,
  title: string,
  docNumber: string,
  docDate: string,
  company: Partial<AccountingCompanySettings>
) {
  // Top brand bar
  doc.setFillColor(...PRIMARY_COLOR)
  doc.rect(0, 0, 210, 30, 'F')

  // Accent bar
  doc.setFillColor(...ACCENT_COLOR)
  doc.rect(0, 30, 210, 1.5, 'F')

  // Company Name
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text((company.company_name || 'Triple S Production').toUpperCase(), 14, 14)

  // Document Type / Tagline
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(203, 213, 225)
  doc.text('MEDIA & CREATIVE PRODUCTION ERP', 14, 21)

  // Document Title & Number (Top-Right)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(255, 255, 255)
  doc.text(title.toUpperCase(), 196, 14, { align: 'right' })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(203, 213, 225)
  doc.text(`${docNumber}  |  ${docDate}`, 196, 22, { align: 'right' })
}

/**
 * 1. GENERATE GST TAX INVOICE PDF
 */
export function generateInvoicePDF(
  invoice: Invoice,
  company: Partial<AccountingCompanySettings>
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const isInterState = invoice.supply_type === 'INTER_STATE'
  const isTaxInvoice = invoice.invoice_type === 'TAX_INVOICE'
  const docTitle = isTaxInvoice ? 'TAX INVOICE' : invoice.invoice_type === 'PROFORMA' ? 'PROFORMA INVOICE' : 'BILL OF SUPPLY'

  drawDocumentHeader(doc, docTitle, invoice.invoice_number, invoice.invoice_date, company)

  let y = 38

  // Company and Client Detail Boxes
  // Box 1: Seller Details (Left)
  doc.setFillColor(...BG_LIGHT)
  doc.roundedRect(14, y, 88, 38, 1.5, 1.5, 'F')
  doc.setDrawColor(...BORDER_COLOR)
  doc.roundedRect(14, y, 88, 38, 1.5, 1.5, 'S')

  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('ISSUED BY (SUPPLIER)', 18, y + 6)

  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'bold')
  doc.text(invoice.company_name || company.company_name || 'Triple S Production', 18, y + 12)

  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text(doc.splitTextToSize(invoice.company_address || company.company_address || 'Industrial Area, Phase II, New Delhi', 80), 18, y + 17)
  doc.text(`GSTIN: ${invoice.company_gstin || company.gstin || company.tax_gst_number || '07AAAAA0000A1Z5'}`, 18, y + 29)
  doc.text(`PAN: ${invoice.company_pan || company.pan_number || 'AAAAA0000A'}`, 18, y + 34)

  // Box 2: Buyer Details (Right)
  doc.setFillColor(...BG_LIGHT)
  doc.roundedRect(108, y, 88, 38, 1.5, 1.5, 'F')
  doc.setDrawColor(...BORDER_COLOR)
  doc.roundedRect(108, y, 88, 38, 1.5, 1.5, 'S')

  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('BILLED TO (BUYER / RECIPIENT)', 112, y + 6)

  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'bold')
  doc.text(invoice.client_name, 112, y + 12)

  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  const clientAddr = invoice.billing_address || 'Registered Client Office'
  doc.text(doc.splitTextToSize(clientAddr, 80), 112, y + 17)
  doc.text(`GSTIN: ${invoice.client_gstin || 'Unregistered / Consumer'}`, 112, y + 29)
  doc.text(`Place of Supply: ${invoice.place_of_supply} (${invoice.supply_type})`, 112, y + 34)

  y += 42

  // Invoice Meta Information Bar
  doc.setFillColor(241, 245, 249)
  doc.rect(14, y, 182, 10, 'F')
  doc.setDrawColor(...BORDER_COLOR)
  doc.rect(14, y, 182, 10, 'S')

  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text(`Invoice Date: ${invoice.invoice_date}`, 18, y + 6.5)
  doc.text(`Due Date: ${invoice.due_date}`, 70, y + 6.5)
  doc.text(`Reverse Charge: ${invoice.is_reverse_charge ? 'YES' : 'NO'}`, 122, y + 6.5)
  doc.text(`Status: ${invoice.status}`, 168, y + 6.5)

  y += 14

  // Table Header
  doc.setFillColor(...PRIMARY_COLOR)
  doc.rect(14, y, 182, 7.5, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)

  doc.text('#', 16, y + 5)
  doc.text('Description of Service / Goods', 23, y + 5)
  doc.text('HSN/SAC', 90, y + 5)
  doc.text('Qty', 110, y + 5, { align: 'right' })
  doc.text('Rate', 128, y + 5, { align: 'right' })
  doc.text('Taxable', 148, y + 5, { align: 'right' })
  doc.text(isInterState ? 'IGST' : 'CGST+SGST', 170, y + 5, { align: 'right' })
  doc.text('Total', 194, y + 5, { align: 'right' })

  y += 7.5

  // Table Body Line Items
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...PRIMARY_COLOR)

  const items = invoice.items || []
  items.forEach((item, idx) => {
    // Check page overflow
    if (y > 240) {
      doc.addPage()
      drawDocumentHeader(doc, docTitle, invoice.invoice_number, invoice.invoice_date, company)
      y = 42
    }

    const rowBg = idx % 2 === 0 ? 255 : 249
    doc.setFillColor(rowBg, rowBg, rowBg)
    doc.rect(14, y, 182, 7, 'F')
    doc.setDrawColor(241, 245, 249)
    doc.line(14, y + 7, 196, y + 7)

    const taxDisplay = isInterState
      ? `${formatINR(item.igst_amount)} (${item.igst_rate}%)`
      : `${formatINR(item.cgst_amount + item.sgst_amount)} (${item.gst_rate}%)`

    doc.text(String(idx + 1), 16, y + 5)
    doc.text(doc.splitTextToSize(item.description, 65)[0] || '', 23, y + 5)
    doc.text(item.hsn_sac || '998311', 90, y + 5)
    doc.text(String(item.quantity), 110, y + 5, { align: 'right' })
    doc.text(formatINR(item.rate), 128, y + 5, { align: 'right' })
    doc.text(formatINR(item.taxable_amount), 148, y + 5, { align: 'right' })
    doc.text(taxDisplay, 170, y + 5, { align: 'right' })
    doc.text(formatINR(item.line_total), 194, y + 5, { align: 'right' })

    y += 7
  })

  // Summary and Totals Section
  y += 4
  if (y > 230) {
    doc.addPage()
    drawDocumentHeader(doc, docTitle, invoice.invoice_number, invoice.invoice_date, company)
    y = 42
  }

  // Left Box: Bank Details & Amount in Words
  doc.setFillColor(...BG_LIGHT)
  doc.roundedRect(14, y, 108, 48, 1.5, 1.5, 'F')
  doc.setDrawColor(...BORDER_COLOR)
  doc.roundedRect(14, y, 108, 48, 1.5, 1.5, 'S')

  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('BANK SETTLEMENT DETAILS', 18, y + 6)

  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  const bank = invoice.company_bank_details
  doc.text(`Bank Name: ${bank?.bank_name || 'HDFC Bank'}`, 18, y + 12)
  doc.text(`Account Name: ${bank?.account_name || invoice.company_name || 'Triple S Production'}`, 18, y + 17)
  doc.text(`Account Number: ${bank?.account_number || '50200012345678'}`, 18, y + 22)
  doc.text(`IFSC Code: ${bank?.ifsc_code || 'HDFC0001234'}`, 18, y + 27)

  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('Total Amount in Words:', 18, y + 34)
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(7)
  doc.setTextColor(...MUTED_COLOR)
  doc.text(doc.splitTextToSize(numberToWordsINR(invoice.grand_total), 100), 18, y + 39)

  // Right Box: Totals Breakdown Table
  const rx = 126
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...BORDER_COLOR)
  doc.roundedRect(rx, y, 70, 48, 1.5, 1.5, 'S')

  const drawTotalLine = (label: string, value: string, isBold = false, isAccent = false, rowY: number) => {
    doc.setFont('helvetica', isBold ? 'bold' : 'normal')
    doc.setFontSize(8)
    doc.setTextColor(isAccent ? ACCENT_COLOR[0] : isBold ? PRIMARY_COLOR[0] : MUTED_COLOR[0], isAccent ? ACCENT_COLOR[1] : isBold ? PRIMARY_COLOR[1] : MUTED_COLOR[1], isAccent ? ACCENT_COLOR[2] : isBold ? PRIMARY_COLOR[2] : MUTED_COLOR[2])
    doc.text(label, rx + 4, rowY)
    doc.text(value, rx + 66, rowY, { align: 'right' })
  }

  drawTotalLine('Subtotal (Gross):', `INR ${formatINR(invoice.subtotal)}`, false, false, y + 6)
  if (invoice.discount_total > 0) {
    drawTotalLine('Discount:', `- INR ${formatINR(invoice.discount_total)}`, false, false, y + 12)
  }
  drawTotalLine('Taxable Value:', `INR ${formatINR(invoice.taxable_value)}`, false, false, y + 17)

  if (isInterState) {
    drawTotalLine('IGST:', `INR ${formatINR(invoice.igst_amount)}`, false, false, y + 22)
  } else {
    drawTotalLine('CGST:', `INR ${formatINR(invoice.cgst_amount)}`, false, false, y + 22)
    drawTotalLine('SGST:', `INR ${formatINR(invoice.sgst_amount)}`, false, false, y + 27)
  }

  if (invoice.round_off !== 0) {
    drawTotalLine('Round Off:', `INR ${formatINR(invoice.round_off)}`, false, false, y + 33)
  }

  doc.setDrawColor(...BORDER_COLOR)
  doc.line(rx, y + 36, rx + 70, y + 36)
  drawTotalLine('GRAND TOTAL:', `INR ${formatINR(invoice.grand_total)}`, true, true, y + 42)

  // Footer: Terms & Authorized Signatory
  y += 54
  doc.setFontSize(7)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text('Terms: Payment is due strictly by the specified due date. Late interest @ 18% p.a. applicable post grace period.', 14, y)
  doc.text('This is a computer-generated tax invoice verified under the Indian Goods and Services Tax Act.', 14, y + 4)

  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('FOR TRIPLE S PRODUCTION', 196, y, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.text('Authorized Signatory', 196, y + 10, { align: 'right' })

  return doc
}

/**
 * 2. GENERATE QUOTATION / ESTIMATE PDF
 */
export function generateQuotationPDF(
  quotation: Quotation,
  company: Partial<AccountingCompanySettings>
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const isInterState = quotation.supply_type === 'INTER_STATE'

  drawDocumentHeader(doc, 'QUOTATION / PROPOSAL', quotation.quotation_number, quotation.issue_date, company)

  let y = 38

  // Details
  doc.setFillColor(...BG_LIGHT)
  doc.roundedRect(14, y, 88, 34, 1.5, 1.5, 'F')
  doc.setDrawColor(...BORDER_COLOR)
  doc.roundedRect(14, y, 88, 34, 1.5, 1.5, 'S')

  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('PROPOSED BY', 18, y + 6)
  doc.setFontSize(8.5)
  doc.text(company.company_name || 'Triple S Production', 18, y + 12)
  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text(doc.splitTextToSize(company.company_address || 'Industrial Area, Phase II, New Delhi', 80), 18, y + 17)
  doc.text(`GSTIN: ${company.gstin || company.tax_gst_number || '07AAAAA0000A1Z5'}`, 18, y + 29)

  doc.setFillColor(...BG_LIGHT)
  doc.roundedRect(108, y, 88, 34, 1.5, 1.5, 'F')
  doc.setDrawColor(...BORDER_COLOR)
  doc.roundedRect(108, y, 88, 34, 1.5, 1.5, 'S')

  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('PROPOSAL PREPARED FOR', 112, y + 6)
  doc.setFontSize(8.5)
  doc.text(quotation.client_name, 112, y + 12)
  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text(`Place of Supply: ${quotation.place_of_supply}`, 112, y + 18)
  doc.text(`Valid Until: ${quotation.expiry_date}`, 112, y + 24)
  doc.text(`Status: ${quotation.status} (v${quotation.version})`, 112, y + 29)

  y += 38

  // Items Table Header
  doc.setFillColor(...PRIMARY_COLOR)
  doc.rect(14, y, 182, 7.5, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)

  doc.text('#', 16, y + 5)
  doc.text('Deliverable / Scope Item', 23, y + 5)
  doc.text('Qty', 110, y + 5, { align: 'right' })
  doc.text('Rate', 130, y + 5, { align: 'right' })
  doc.text('Taxable', 150, y + 5, { align: 'right' })
  doc.text('GST Rate', 170, y + 5, { align: 'right' })
  doc.text('Estimated Total', 194, y + 5, { align: 'right' })

  y += 7.5

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...PRIMARY_COLOR)

  const items = quotation.items || []
  items.forEach((item, idx) => {
    const rowBg = idx % 2 === 0 ? 255 : 249
    doc.setFillColor(rowBg, rowBg, rowBg)
    doc.rect(14, y, 182, 7, 'F')
    doc.setDrawColor(241, 245, 249)
    doc.line(14, y + 7, 196, y + 7)

    doc.text(String(idx + 1), 16, y + 5)
    doc.text(doc.splitTextToSize(item.description, 75)[0] || '', 23, y + 5)
    doc.text(String(item.quantity), 110, y + 5, { align: 'right' })
    doc.text(formatINR(item.rate), 130, y + 5, { align: 'right' })
    doc.text(formatINR(item.taxable_amount), 150, y + 5, { align: 'right' })
    doc.text(`${item.gst_rate}%`, 170, y + 5, { align: 'right' })
    doc.text(formatINR(item.line_total), 194, y + 5, { align: 'right' })

    y += 7
  })

  // Quotation Totals
  y += 6
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...BORDER_COLOR)
  doc.roundedRect(126, y, 70, 36, 1.5, 1.5, 'S')

  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text('Taxable Subtotal:', 130, y + 6)
  doc.text(`INR ${formatINR(quotation.taxable_value)}`, 192, y + 6, { align: 'right' })

  if (isInterState) {
    doc.text('Integrated GST (IGST):', 130, y + 13)
    doc.text(`INR ${formatINR(quotation.igst_amount)}`, 192, y + 13, { align: 'right' })
  } else {
    doc.text('Central GST (CGST):', 130, y + 13)
    doc.text(`INR ${formatINR(quotation.cgst_amount)}`, 192, y + 13, { align: 'right' })
    doc.text('State GST (SGST):', 130, y + 19)
    doc.text(`INR ${formatINR(quotation.sgst_amount)}`, 192, y + 19, { align: 'right' })
  }

  doc.setDrawColor(...BORDER_COLOR)
  doc.line(126, y + 24, 196, y + 24)

  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('ESTIMATED TOTAL:', 130, y + 31)
  doc.setTextColor(...ACCENT_COLOR)
  doc.text(`INR ${formatINR(quotation.grand_total)}`, 192, y + 31, { align: 'right' })

  // Left terms
  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('Terms & Proposal Conditions:', 14, y + 6)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text(doc.splitTextToSize(quotation.terms_and_conditions || 'Quote valid for 30 days. Work begins on formal sign-off.', 105), 14, y + 12)

  return doc
}

/**
 * 3. GENERATE PAYMENT RECEIPT / MONEY RECEIPT PDF
 */
export function generatePaymentReceiptPDF(
  receipt: PaymentReceipt,
  company: Partial<AccountingCompanySettings>
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const isAdvance = receipt.receipt_type === 'ADVANCE_RECEIPT_VOUCHER'
  const title = isAdvance ? 'ADVANCE RECEIPT VOUCHER' : 'OFFICIAL PAYMENT RECEIPT'

  drawDocumentHeader(doc, title, receipt.receipt_number, receipt.receipt_date, company)

  let y = 38

  // Receipt Acknowledgement Card
  doc.setFillColor(...BG_LIGHT)
  doc.roundedRect(14, y, 182, 34, 2, 2, 'F')
  doc.setDrawColor(...BORDER_COLOR)
  doc.roundedRect(14, y, 182, 34, 2, 2, 'S')

  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text('Received with thanks from:', 18, y + 8)

  doc.setFontSize(13)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text(receipt.client_name, 18, y + 16)

  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text('The sum of INR:', 18, y + 24)

  doc.setFontSize(12)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...ACCENT_COLOR)
  doc.text(`INR ${formatINR(receipt.amount_received)}`, 52, y + 24)

  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'italic')
  doc.setTextColor(...MUTED_COLOR)
  doc.text(`(${numberToWordsINR(receipt.amount_received)})`, 18, y + 30)

  y += 40

  // Payment Details Grid
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(14, y, 182, 32, 1.5, 1.5, 'S')

  const drawCol = (label: string, val: string, xPos: number) => {
    doc.setFontSize(7.5)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...MUTED_COLOR)
    doc.text(label, xPos, y + 8)
    doc.setFontSize(8.5)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...PRIMARY_COLOR)
    doc.text(val, xPos, y + 16)
  }

  drawCol('PAYMENT INSTRUMENT', receipt.payment_method, 20)
  drawCol('TRANSACTION REF', receipt.payment_reference || 'DIRECT-BANK', 68)
  drawCol('DEPOSITED IN', receipt.bank_account_name || 'HDFC Bank', 120)
  drawCol('TDS DEDUCTED', `INR ${formatINR(receipt.tds_amount)}`, 164)

  y += 38

  // Allocations Section
  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('INVOICE ALLOCATIONS & SETTLEMENTS', 14, y)

  y += 4
  doc.setFillColor(...PRIMARY_COLOR)
  doc.rect(14, y, 182, 7, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(7.5)
  doc.text('Invoice Ref', 18, y + 5)
  doc.text('Settled Amount (INR)', 120, y + 5, { align: 'right' })
  doc.text('TDS Allocated (INR)', 160, y + 5, { align: 'right' })
  doc.text('Allocation Date', 192, y + 5, { align: 'right' })

  y += 7
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...PRIMARY_COLOR)

  const allocs = receipt.allocations || []
  if (allocs.length === 0) {
    doc.setFillColor(...BG_LIGHT)
    doc.rect(14, y, 182, 8, 'F')
    doc.text('Unadjusted Customer Advance (Held against future tax invoices)', 18, y + 5.5)
    y += 8
  } else {
    allocs.forEach((a, i) => {
      doc.setFillColor(i % 2 === 0 ? 255 : 249, i % 2 === 0 ? 255 : 249, i % 2 === 0 ? 255 : 249)
      doc.rect(14, y, 182, 7.5, 'F')
      doc.text(a.invoice_number || a.invoice_id, 18, y + 5)
      doc.text(formatINR(a.allocated_amount), 120, y + 5, { align: 'right' })
      doc.text(formatINR(a.tds_allocated), 160, y + 5, { align: 'right' })
      doc.text(receipt.receipt_date, 192, y + 5, { align: 'right' })
      y += 7.5
    })
  }

  if (receipt.advance_amount > 0) {
    doc.setFillColor(240, 253, 244)
    doc.rect(14, y, 182, 7.5, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...ACCENT_COLOR)
    doc.text('Retained as Customer Advance:', 18, y + 5)
    doc.text(`INR ${formatINR(receipt.advance_amount)}`, 120, y + 5, { align: 'right' })
    y += 7.5
  }

  // Signatory
  y += 18
  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text('Receipts are subject to realization of cheque / electronic clearance.', 14, y)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('FOR TRIPLE S PRODUCTION', 196, y, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.text('Accounts Dept. (Receipts Desk)', 196, y + 10, { align: 'right' })

  return doc
}

/**
 * 4. GENERATE PAYMENT VOUCHER (EXPENSE DISBURSEMENT) PDF
 */
export function generatePaymentVoucherPDF(
  voucher: PaymentVoucher,
  company: Partial<AccountingCompanySettings>
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  drawDocumentHeader(doc, 'PAYMENT DISBURSEMENT VOUCHER', voucher.voucher_number, voucher.voucher_date, company)

  let y = 42

  doc.setFillColor(...BG_LIGHT)
  doc.roundedRect(14, y, 182, 45, 2, 2, 'F')
  doc.setDrawColor(...BORDER_COLOR)
  doc.roundedRect(14, y, 182, 45, 2, 2, 'S')

  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...MUTED_COLOR)
  doc.text('PAID TO / VENDOR BENEFICIARY:', 20, y + 8)

  doc.setFontSize(12)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text(voucher.payee_name, 20, y + 16)

  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text(`Payment Instrument: ${voucher.payment_method}`, 20, y + 24)
  doc.text(`Transaction Reference: ${voucher.reference_number || 'N/A'}`, 20, y + 30)

  doc.setFontSize(14)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text(`INR ${formatINR(voucher.amount)}`, 190, y + 20, { align: 'right' })
  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'italic')
  doc.setTextColor(...MUTED_COLOR)
  doc.text(numberToWordsINR(voucher.amount), 190, y + 26, { align: 'right' })

  y += 60

  // Dual Approval Signatures
  doc.setDrawColor(...BORDER_COLOR)
  doc.line(20, y + 30, 70, y + 30)
  doc.line(80, y + 30, 130, y + 30)
  doc.line(140, y + 30, 190, y + 30)

  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text('Prepared By (Accounts)', 22, y + 35)
  doc.text('Verified By (HOD/Finance)', 82, y + 35)
  doc.text('Receiver Sign / Cashier', 142, y + 35)

  return doc
}

/**
 * 5. GENERATE CREDIT NOTE PDF
 */
export function generateCreditNotePDF(
  creditNote: CreditNote,
  company: Partial<AccountingCompanySettings>
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  drawDocumentHeader(doc, 'CREDIT NOTE', creditNote.credit_note_number, creditNote.credit_note_date, company)

  let y = 42

  doc.setFillColor(...BG_LIGHT)
  doc.roundedRect(14, y, 182, 40, 2, 2, 'F')
  doc.setDrawColor(...BORDER_COLOR)
  doc.roundedRect(14, y, 182, 40, 2, 2, 'S')

  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...MUTED_COLOR)
  doc.text('ISSUED AGAINST INVOICE:', 20, y + 8)

  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text(`Invoice #${creditNote.invoice_number || creditNote.invoice_id}`, 20, y + 16)

  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED_COLOR)
  doc.text(`Reason for Adjustment: ${creditNote.reason}`, 20, y + 24)

  doc.setFontSize(13)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY_COLOR)
  doc.text(`INR ${formatINR(creditNote.total_amount)}`, 190, y + 16, { align: 'right' })

  return doc
}

