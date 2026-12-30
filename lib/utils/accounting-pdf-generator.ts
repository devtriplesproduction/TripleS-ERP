/**
 * Accounting Document PDF Generator for TripleS ERP
 * Uses jsPDF to render crisp, pixel-perfect, branded A4 documents:
 *  - Tax Invoices (GST-compliant with CGST/SGST/IGST breakdown)
 *  - Quotations / Estimates
 *  - Payment Receipts / Money Receipts
 *  - Payment Vouchers (Expenses)
 *  - Credit Notes
 */

import { jsPDF, GState } from 'jspdf'
import {
  Invoice,
  Quotation,
  PaymentReceipt,
  PaymentVoucher,
  CreditNote,
  AccountingCompanySettings,
} from '@/types/accounting'
import { numberToWordsINR } from './gst-calculator'
import { TSP_LOGO_DATA_URL } from './tsp-logo-data'
import { CEO_SIGNATURE_DATA_URL } from './ceo-signature-data'
import { THANK_YOU_IMAGE_DATA_URL } from './thankyou-image-data'

const PRIMARY_COLOR: [number, number, number] = [17, 24, 39] // Zinc 900
const ACCENT_COLOR: [number, number, number] = [16, 185, 129] // Emerald 600
const MUTED_COLOR: [number, number, number] = [100, 116, 139] // Slate 500
const BORDER_COLOR: [number, number, number] = [226, 232, 240] // Slate 200
const BG_LIGHT: [number, number, number] = [248, 250, 252] // Slate 200 -> 50

export interface PDFClientMeta {
  address?: string
  phone?: string
  email?: string
  website?: string
}

function buildClientToLines(
  doc: jsPDF,
  address?: string | null,
  clientMeta?: PDFClientMeta,
  extraLines: string[] = []
): string[] {
  const addr = address || clientMeta?.address
  const lines: string[] = addr ? doc.splitTextToSize(addr, 78) : []
  if (clientMeta?.phone) lines.push(clientMeta.phone)
  if (clientMeta?.email) lines.push(clientMeta.email)
  if (clientMeta?.website) lines.push(clientMeta.website)
  for (const extra of extraLines) {
    if (extra) lines.push(extra)
  }
  return lines.slice(0, 6)
}

function resolveCompanyFromBlock(
  doc: jsPDF,
  company: Partial<AccountingCompanySettings>,
  rawName?: string | null,
  rawAddress?: string | null
): { companyName: string; fromLines: string[] } {
  const companyMeta = company as Partial<AccountingCompanySettings> & {
    address?: string
    phone?: string
  }
  const candidateName = (rawName || company.company_name || '').trim()
  const companyName =
    !candidateName || /erp\s*inc/i.test(candidateName)
      ? 'Triple S Production'
      : candidateName

  const candidateAddr = (rawAddress || company.company_address || companyMeta.address || '').trim()
  const isOldPlaceholderAddr =
    !candidateAddr ||
    /industrial\s+area\s+phase\s+ii|okhla|110020/i.test(candidateAddr)

  const fromLines = isOldPlaceholderAddr
    ? ['First Floor, Rajdhani Towers,', 'Satara, Maharashtra, India 415002']
    : doc.splitTextToSize(candidateAddr, 82)

  const rawPhone = companyMeta.phone || company.contact_phone || ''
  const phone = !rawPhone || /4567\s*8900/.test(rawPhone) ? '+91 8956183973' : rawPhone
  const rawEmail = company.email || ''
  const email =
    !rawEmail || rawEmail.toLowerCase() === 'accounts@triplesproduction.com'
      ? 'info@triplesproduction.com'
      : rawEmail

  fromLines.push(phone)
  fromLines.push(email)
  fromLines.push('www.triplesproduction.com')

  return { companyName, fromLines }
}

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
 * Draws the official Triple S Production brand logo (text + circular emblem)
 */
function drawBrandLogo(doc: jsPDF, darkColor: [number, number, number]) {
  const startX = 14
  const baselineY = 21

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.setTextColor(...darkColor)
  doc.text('Triple S', startX, baselineY)

  const logoSize = 9.2
  const tripleSWidth = doc.getTextWidth('Triple S')
  const logoX = startX + tripleSWidth + 2.2
  const logoY = baselineY - 6.8
  doc.addImage(TSP_LOGO_DATA_URL, 'PNG', logoX, logoY, logoSize, logoSize)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(13.5)
  doc.setTextColor(...darkColor)
  doc.text('Production', logoX + logoSize + 2.2, baselineY)
}

/**
 * 1. GENERATE INVOICE PDF
 * Follows the Triple S Production Invoice template.
 */
export function generateInvoicePDF(
  invoice: Invoice,
  company: Partial<AccountingCompanySettings>,
  clientMeta?: PDFClientMeta
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const DARK: [number, number, number] = [23, 23, 23]
  const MUTED: [number, number, number] = [64, 64, 64]
  const GRID: [number, number, number] = [100, 100, 100]

  // 0. Subtle centered company logo watermark
  doc.saveGraphicsState()
  doc.setGState(new GState({ opacity: 0.06 }))
  const wmSize = 95
  doc.addImage(TSP_LOGO_DATA_URL, 'PNG', (210 - wmSize) / 2, (297 - wmSize) / 2, wmSize, wmSize)
  doc.restoreGraphicsState()

  const companyMeta = company as Partial<AccountingCompanySettings> & {
    address?: string
    phone?: string
  }

  // 1. Top Header Row
  drawBrandLogo(doc, DARK)

  const titlePrefix =
    invoice.invoice_type === 'PROFORMA'
      ? 'Proforma Invoice'
      : invoice.invoice_type === 'BILL_OF_SUPPLY'
        ? 'Bill of Supply'
        : 'Invoice'
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.setTextColor(...DARK)
  doc.text(titlePrefix, 196, 21, { align: 'right' })

  doc.setDrawColor(...DARK)
  doc.setLineWidth(0.35)
  doc.line(14, 27, 196, 27)

  // 2. Dark Meta Box (top-right)
  doc.setFillColor(...DARK)
  doc.rect(114, 31, 82, 24, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.text('Invoice No:', 118, 37.5)
  doc.text(String(invoice.invoice_number || '—'), 192, 37.5, { align: 'right' })
  doc.text('Invoice Date:', 118, 44)
  doc.text(formatDateDDMMYYYY(invoice.invoice_date), 192, 44, { align: 'right' })
  doc.text('Due Date:', 118, 50.5)
  doc.text(formatDateDDMMYYYY(invoice.due_date), 192, 50.5, { align: 'right' })

  // 3. Invoice From / Bill To
  let y = 63
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...MUTED)
  doc.text('Invoice From:', 14, y)
  doc.text('Bill To:', 118, y)

  const { companyName, fromLines } = resolveCompanyFromBlock(
    doc,
    company,
    invoice.company_name,
    invoice.company_address
  )

  y += 8
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...DARK)
  doc.text(companyName, 14, y)
  doc.text(invoice.client_name || 'Client', 118, y)

  y += 5.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)

  fromLines.forEach((line: string, i: number) => {
    doc.text(line, 14, y + i * 5)
  })

  const toLines = buildClientToLines(doc, invoice.billing_address, clientMeta)
  toLines.forEach((line, i) => {
    doc.text(line, 118, y + i * 5)
  })

  // 4. Services Table
  y = 104
  const colX1 = 14
  const colX2 = 32
  const colX3 = 148
  const colX4 = 196
  const headerH = 10
  const rowH = 11

  doc.setFillColor(...DARK)
  doc.rect(colX1, y, colX4 - colX1, headerH, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(255, 255, 255)
  doc.text('Sr.No', (colX1 + colX2) / 2, y + 6.5, { align: 'center' })
  doc.text('Service', (colX2 + colX3) / 2, y + 6.5, { align: 'center' })
  doc.text('Amount', (colX3 + colX4) / 2, y + 6.5, { align: 'center' })

  y += headerH

  const items = invoice.items || []
  const totalRows = Math.max(5, items.length)
  doc.setDrawColor(...GRID)
  doc.setLineWidth(0.25)

  for (let i = 0; i < totalRows; i++) {
    const rowTop = y + i * rowH
    doc.rect(colX1, rowTop, colX2 - colX1, rowH, 'S')
    doc.rect(colX2, rowTop, colX3 - colX2, rowH, 'S')
    doc.rect(colX3, rowTop, colX4 - colX3, rowH, 'S')

    const item = items[i]
    if (item) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10)
      doc.setTextColor(...DARK)
      doc.text(`${i + 1}.`, (colX1 + colX2) / 2, rowTop + 7, { align: 'center' })
      const serviceLabel =
        item.quantity > 1
          ? `${item.description} (${item.quantity} ${item.unit || 'Nos'})`
          : item.description
      const clippedService = doc.splitTextToSize(serviceLabel, colX3 - colX2 - 8)[0] || serviceLabel
      doc.text(clippedService, colX2 + 5, rowTop + 7)
      doc.text(formatReceiptINR(item.line_total), (colX3 + colX4) / 2, rowTop + 7, {
        align: 'center',
      })
    }
  }

  y += totalRows * rowH

  // 5. Contact Note (left) & Subtotal / Amount to Pay Box (right)
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)
  doc.text('For questions concerning this Invoice', 14, y + 6)
  doc.text(`please contact ${companyMeta.phone || '+91 8956183973'}`, 14, y + 11.5)

  const totalGst = Number(invoice.cgst_amount || 0) + Number(invoice.sgst_amount || 0) + Number(invoice.igst_amount || 0)
  const summaryBoxH = totalGst > 0 ? 26 : 20

  doc.setFillColor(...DARK)
  doc.rect(112, y, 84, summaryBoxH, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text('Subtotal', 117, y + 7.5)
  doc.text(formatReceiptINR(invoice.taxable_value ?? invoice.subtotal), 190, y + 7.5, {
    align: 'right',
  })

  if (totalGst > 0) {
    doc.text('GST', 117, y + 14)
    doc.text(formatReceiptINR(totalGst), 190, y + 14, { align: 'right' })
  }

  const payRowY = totalGst > 0 ? y + 21 : y + 15
  doc.setFont('helvetica', 'bold')
  doc.text('Amount to Pay', 117, payRowY)
  doc.text(formatReceiptINR(invoice.grand_total), 190, payRowY, { align: 'right' })

  // 6. Bank Details (left) & Authorised Signature (right)
  const bankY = Math.max(y + summaryBoxH + 16, 206)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...MUTED)
  doc.text('Bank details-', 14, bankY)
  doc.setFontSize(9.5)
  doc.text('Name- TRIPLE S PRODUCTION', 14, bankY + 7)
  doc.text('Account No- 43997272573', 14, bankY + 12)
  doc.text('IFSC - SBIN0000473', 14, bankY + 17)
  doc.text('Branch - Satara', 14, bankY + 22)

  const sigY = bankY + 18
  doc.addImage(CEO_SIGNATURE_DATA_URL, 'PNG', 151, sigY - 29, 45, 30)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...MUTED)
  doc.text('Suansh Patukale (CEO)', 196, sigY, { align: 'right' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...DARK)
  doc.text('Authorised Signature', 196, sigY + 6, { align: 'right' })

  // 7. Thank You Footer
  const footerY = Math.max(sigY + 26, 266)
  doc.addImage(THANK_YOU_IMAGE_DATA_URL, 'PNG', 82.5, footerY - 10, 45, 12.1)

  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)
  doc.text('We look forward to building a great and long-term relationship.', 105, footerY + 7, {
    align: 'center',
  })

  return doc
}



/**
 * 2. GENERATE QUOTATION / ESTIMATE PDF
 * Follows the Triple S Production Quotation template.
 */
export function generateQuotationPDF(
  quotation: Quotation,
  company: Partial<AccountingCompanySettings>,
  clientMeta?: PDFClientMeta
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const DARK: [number, number, number] = [23, 23, 23]
  const MUTED: [number, number, number] = [64, 64, 64]
  const GRID: [number, number, number] = [100, 100, 100]

  // 0. Subtle centered company logo watermark
  doc.saveGraphicsState()
  doc.setGState(new GState({ opacity: 0.06 }))
  const wmSize = 95
  doc.addImage(TSP_LOGO_DATA_URL, 'PNG', (210 - wmSize) / 2, (297 - wmSize) / 2, wmSize, wmSize)
  doc.restoreGraphicsState()

  const companyMeta = company as Partial<AccountingCompanySettings> & {
    address?: string
    phone?: string
  }

  // 1. Top Header Row
  drawBrandLogo(doc, DARK)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.setTextColor(...DARK)
  doc.text('Quotation', 196, 21, { align: 'right' })

  doc.setDrawColor(...DARK)
  doc.setLineWidth(0.35)
  doc.line(14, 27, 196, 27)

  // 2. Dark Meta Box (top-right)
  doc.setFillColor(...DARK)
  doc.rect(114, 31, 82, 24, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.text('Quotation No:', 118, 37.5)
  doc.text(String(quotation.quotation_number || '—'), 192, 37.5, { align: 'right' })
  doc.text('Quotation Date:', 118, 44)
  doc.text(formatDateDDMMYYYY(quotation.issue_date), 192, 44, { align: 'right' })
  doc.text('Valid Until:', 118, 50.5)
  doc.text(formatDateDDMMYYYY(quotation.expiry_date), 192, 50.5, { align: 'right' })

  // 3. Quotation From / Prepared For
  let y = 63
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...MUTED)
  doc.text('Quotation From:', 14, y)
  doc.text('Prepared For:', 118, y)

  const { companyName, fromLines } = resolveCompanyFromBlock(doc, company)

  y += 8
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...DARK)
  doc.text(companyName, 14, y)
  doc.text(quotation.client_name || 'Client', 118, y)

  y += 5.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)

  fromLines.forEach((line: string, i: number) => {
    doc.text(line, 14, y + i * 5)
  })

  const toLines = buildClientToLines(
    doc,
    null,
    clientMeta,
    quotation.place_of_supply ? [`Place of Supply: ${quotation.place_of_supply}`] : []
  )
  toLines.forEach((line, i) => {
    doc.text(line, 118, y + i * 5)
  })

  // 4. Services Table
  y = 104
  const colX1 = 14
  const colX2 = 32
  const colX3 = 148
  const colX4 = 196
  const headerH = 10
  const rowH = 11

  doc.setFillColor(...DARK)
  doc.rect(colX1, y, colX4 - colX1, headerH, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(255, 255, 255)
  doc.text('Sr.No', (colX1 + colX2) / 2, y + 6.5, { align: 'center' })
  doc.text('Service', (colX2 + colX3) / 2, y + 6.5, { align: 'center' })
  doc.text('Amount', (colX3 + colX4) / 2, y + 6.5, { align: 'center' })

  y += headerH

  const items = quotation.items || []
  const totalRows = Math.max(5, items.length)
  doc.setDrawColor(...GRID)
  doc.setLineWidth(0.25)

  for (let i = 0; i < totalRows; i++) {
    const rowTop = y + i * rowH
    doc.rect(colX1, rowTop, colX2 - colX1, rowH, 'S')
    doc.rect(colX2, rowTop, colX3 - colX2, rowH, 'S')
    doc.rect(colX3, rowTop, colX4 - colX3, rowH, 'S')

    const item = items[i]
    if (item) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10)
      doc.setTextColor(...DARK)
      doc.text(`${i + 1}.`, (colX1 + colX2) / 2, rowTop + 7, { align: 'center' })
      const serviceLabel =
        item.quantity > 1
          ? `${item.description} (${item.quantity} ${item.unit || 'Nos'})`
          : item.description
      const clippedService = doc.splitTextToSize(serviceLabel, colX3 - colX2 - 8)[0] || serviceLabel
      doc.text(clippedService, colX2 + 5, rowTop + 7)
      doc.text(formatReceiptINR(item.line_total), (colX3 + colX4) / 2, rowTop + 7, {
        align: 'center',
      })
    }
  }

  y += totalRows * rowH

  // 5. Contact Note (left) & Subtotal / Estimated Total Box (right)
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)
  doc.text('For questions concerning this Quotation', 14, y + 6)
  doc.text(`please contact ${companyMeta.phone || '+91 8956183973'}`, 14, y + 11.5)

  const totalGst =
    Number(quotation.cgst_amount || 0) +
    Number(quotation.sgst_amount || 0) +
    Number(quotation.igst_amount || 0)
  const summaryBoxH = totalGst > 0 ? 26 : 20

  doc.setFillColor(...DARK)
  doc.rect(112, y, 84, summaryBoxH, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text('Subtotal', 117, y + 7.5)
  doc.text(formatReceiptINR(quotation.taxable_value ?? quotation.subtotal), 190, y + 7.5, {
    align: 'right',
  })

  if (totalGst > 0) {
    doc.text('GST', 117, y + 14)
    doc.text(formatReceiptINR(totalGst), 190, y + 14, { align: 'right' })
  }

  const payRowY = totalGst > 0 ? y + 21 : y + 15
  doc.setFont('helvetica', 'bold')
  doc.text('Estimated Total', 117, payRowY)
  doc.text(formatReceiptINR(quotation.grand_total), 190, payRowY, { align: 'right' })

  // 6. Bank Details (left) & Authorised Signature (right)
  const bankY = Math.max(y + summaryBoxH + 16, 206)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...MUTED)
  doc.text('Bank details-', 14, bankY)
  doc.setFontSize(9.5)
  doc.text('Name- TRIPLE S PRODUCTION', 14, bankY + 7)
  doc.text('Account No- 43997272573', 14, bankY + 12)
  doc.text('IFSC - SBIN0000473', 14, bankY + 17)
  doc.text('Branch - Satara', 14, bankY + 22)

  const sigY = bankY + 18
  doc.addImage(CEO_SIGNATURE_DATA_URL, 'PNG', 151, sigY - 29, 45, 30)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...MUTED)
  doc.text('Suansh Patukale (CEO)', 196, sigY, { align: 'right' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...DARK)
  doc.text('Authorised Signature', 196, sigY + 6, { align: 'right' })

  // 7. Thank You Footer
  const footerY = Math.max(sigY + 26, 266)
  doc.addImage(THANK_YOU_IMAGE_DATA_URL, 'PNG', 82.5, footerY - 10, 45, 12.1)

  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)
  doc.text('We look forward to building a great and long-term relationship.', 105, footerY + 7, {
    align: 'center',
  })

  return doc
}





function formatReceiptINR(val?: number): string {
  if (val === undefined || isNaN(val)) return 'Rs. 0/-'
  const hasDecimals = Math.abs(val % 1) > 0.001
  const formatted = val.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })
  return `Rs. ${formatted}/-`
}

function formatDateDDMMYYYY(dateStr?: string): string {
  if (!dateStr) return ''
  const parts = dateStr.split('-')
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`
  }
  return dateStr
}

/**
 * 3. GENERATE PAYMENT RECEIPT / MONEY RECEIPT PDF
 * Follows the Triple S Production Payment Receipt template.
 */
export function generatePaymentReceiptPDF(
  receipt: PaymentReceipt,
  company: Partial<AccountingCompanySettings>,
  clientMeta?: PDFClientMeta
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const DARK: [number, number, number] = [23, 23, 23]
  const MUTED: [number, number, number] = [64, 64, 64]
  const GRID: [number, number, number] = [100, 100, 100]

  // 0. Subtle centered company logo watermark
  doc.saveGraphicsState()
  doc.setGState(new GState({ opacity: 0.06 }))
  const wmSize = 95
  doc.addImage(TSP_LOGO_DATA_URL, 'PNG', (210 - wmSize) / 2, (297 - wmSize) / 2, wmSize, wmSize)
  doc.restoreGraphicsState()

  // 1. Top Header Row
  drawBrandLogo(doc, DARK)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.setTextColor(...DARK)
  doc.text('Payment Receipt', 196, 21, { align: 'right' })

  // Divider line
  doc.setDrawColor(...DARK)
  doc.setLineWidth(0.35)
  doc.line(14, 27, 196, 27)

  // 2. Dark Meta Box (top-right)
  doc.setFillColor(...DARK)
  doc.rect(114, 31, 82, 24, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.text('Receipt No:', 118, 37.5)
  doc.text(String(receipt.receipt_number || '—'), 192, 37.5, { align: 'right' })
  doc.text('Payment Date:', 118, 44)
  doc.text(formatDateDDMMYYYY(receipt.receipt_date), 192, 44, { align: 'right' })
  doc.text('Mode of Payment:', 118, 50.5)
  doc.text(String(receipt.payment_method || 'Online'), 192, 50.5, { align: 'right' })

  // 3. Receipt From / Receipt To
  let y = 63
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...MUTED)
  doc.text('Receipt From:', 14, y)
  doc.text('Receipt To:', 118, y)

  const { companyName, fromLines } = resolveCompanyFromBlock(doc, company)

  y += 8
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...DARK)
  doc.text(companyName, 14, y)
  doc.text(receipt.client_name || 'Client', 118, y)

  y += 5.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)

  const companyMeta = company as Partial<AccountingCompanySettings> & {
    address?: string
    phone?: string
  }

  fromLines.forEach((line: string, i: number) => {
    doc.text(line, 14, y + i * 5)
  })

  const extraReceiptLines: string[] = []
  if (receipt.payment_reference) {
    extraReceiptLines.push(`Ref: ${receipt.payment_reference}`)
  }
  if (receipt.bank_account_name) {
    extraReceiptLines.push(`Deposited In: ${receipt.bank_account_name}`)
  }
  if (receipt.tds_amount > 0) {
    extraReceiptLines.push(`TDS Deducted: ${formatReceiptINR(receipt.tds_amount)}`)
  }
  const toLines = buildClientToLines(doc, null, clientMeta, extraReceiptLines)
  toLines.forEach((line, i) => {
    doc.text(line, 118, y + i * 5)
  })

  // 4. Services Table
  y = 104
  const colX1 = 14
  const colX2 = 32
  const colX3 = 148
  const colX4 = 196
  const headerH = 10
  const rowH = 11

  doc.setFillColor(...DARK)
  doc.rect(colX1, y, colX4 - colX1, headerH, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(255, 255, 255)
  doc.text('Sr.No', (colX1 + colX2) / 2, y + 6.5, { align: 'center' })
  doc.text('Service', (colX2 + colX3) / 2, y + 6.5, { align: 'center' })
  doc.text('Amount', (colX3 + colX4) / 2, y + 6.5, { align: 'center' })

  y += headerH

  const rows: Array<{ service: string; amount: number }> = []
  const allocs = receipt.allocations || []
  allocs.forEach((a) => {
    rows.push({
      service: a.invoice_number ? `Invoice ${a.invoice_number}` : a.invoice_id,
      amount: Number(a.allocated_amount || 0),
    })
  })
  if (receipt.advance_amount > 0) {
    rows.push({
      service: receipt.notes?.trim() || 'Advance Payment (On Account)',
      amount: Number(receipt.advance_amount),
    })
  }
  if (rows.length === 0) {
    rows.push({
      service: receipt.notes?.trim() || 'Payment Received',
      amount: Number(receipt.amount_received || 0),
    })
  }

  const totalRows = Math.max(5, rows.length)
  doc.setDrawColor(...GRID)
  doc.setLineWidth(0.25)

  for (let i = 0; i < totalRows; i++) {
    const rowTop = y + i * rowH
    doc.rect(colX1, rowTop, colX2 - colX1, rowH, 'S')
    doc.rect(colX2, rowTop, colX3 - colX2, rowH, 'S')
    doc.rect(colX3, rowTop, colX4 - colX3, rowH, 'S')

    const item = rows[i]
    if (item) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10)
      doc.setTextColor(...DARK)
      doc.text(`${i + 1}.`, (colX1 + colX2) / 2, rowTop + 7, { align: 'center' })
      const clippedService = doc.splitTextToSize(item.service, colX3 - colX2 - 8)[0] || item.service
      doc.text(clippedService, colX2 + 5, rowTop + 7)
      doc.text(formatReceiptINR(item.amount), (colX3 + colX4) / 2, rowTop + 7, { align: 'center' })
    }
  }

  y += totalRows * rowH

  // 5. Contact Note (left) & Subtotal / Amount Paid Box (right)
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)
  doc.text('For questions concerning this Invoice', 14, y + 6)
  doc.text(`please contact ${companyMeta.phone || '+91 8956183973'}`, 14, y + 11.5)

  doc.setFillColor(...DARK)
  doc.rect(112, y, 84, 20, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text('Subtotal', 117, y + 7.5)
  doc.text(formatReceiptINR(receipt.amount_received), 190, y + 7.5, { align: 'right' })
  doc.setFont('helvetica', 'bold')
  doc.text('Amount Paid', 117, y + 15)
  doc.text(formatReceiptINR(receipt.amount_received), 190, y + 15, { align: 'right' })

  // 6. Authorised Signature
  const sigY = Math.max(y + 48, 228)
  doc.addImage(CEO_SIGNATURE_DATA_URL, 'PNG', 151, sigY - 29, 45, 30)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...MUTED)
  doc.text('Suansh Patukale (CEO)', 196, sigY, { align: 'right' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...DARK)
  doc.text('Authorised Signature', 196, sigY + 6, { align: 'right' })

  // 7. Thank You Footer
  const footerY = Math.max(sigY + 26, 266)
  doc.addImage(THANK_YOU_IMAGE_DATA_URL, 'PNG', 82.5, footerY - 10, 45, 12.1)

  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)
  doc.text('We look forward to building a great and long-term relationship.', 105, footerY + 7, {
    align: 'center',
  })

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

export interface MonthlyStatementRow {
  date: string
  label: string
  category: string
  status: string
  amount: number
}

/**
 * 6. GENERATE MONTHLY FINANCIAL STATEMENT PDF (P&L / Income / Expense)
 */
export function generateMonthlyStatementPDF(input: {
  type: 'pnl' | 'income' | 'expense'
  year: number
  monthLabel: string
  incomeRows: MonthlyStatementRow[]
  expenseRows: MonthlyStatementRow[]
}): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const DARK: [number, number, number] = [23, 23, 23]
  const MUTED: [number, number, number] = [100, 116, 139]

  const title =
    input.type === 'pnl'
      ? 'P&L Statement'
      : input.type === 'income'
        ? 'Income Report'
        : 'Expense Report'

  // Header
  drawBrandLogo(doc, DARK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(...DARK)
  doc.text(title, 196, 18, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)
  doc.text(`${input.monthLabel} ${input.year}`, 196, 23.5, { align: 'right' })

  doc.setDrawColor(...DARK)
  doc.setLineWidth(0.35)
  doc.line(14, 27, 196, 27)

  const totalIncome = input.incomeRows.reduce((s, r) => s + Number(r.amount || 0), 0)
  const totalExpense = input.expenseRows.reduce((s, r) => s + Number(r.amount || 0), 0)
  const netProfit = totalIncome - totalExpense
  const margin = totalIncome > 0 ? ((netProfit / totalIncome) * 100).toFixed(1) : '0.0'

  let y = 35
  const cards =
    input.type === 'pnl'
      ? [
          { label: 'Total Income', value: `INR ${formatINR(totalIncome)}` },
          { label: 'Total Expenses', value: `INR ${formatINR(totalExpense)}` },
          { label: `Net Profit (${margin}%)`, value: `INR ${formatINR(netProfit)}` },
        ]
      : input.type === 'income'
        ? [
            { label: 'Total Income', value: `INR ${formatINR(totalIncome)}` },
            { label: 'Transactions', value: `${input.incomeRows.length}` },
            { label: 'Period', value: `${input.monthLabel} ${input.year}` },
          ]
        : [
            { label: 'Total Expenses', value: `INR ${formatINR(totalExpense)}` },
            { label: 'Transactions', value: `${input.expenseRows.length}` },
            { label: 'Period', value: `${input.monthLabel} ${input.year}` },
          ]

  const cardW = 58
  cards.forEach((c, idx) => {
    const cx = 14 + idx * (cardW + 4)
    doc.setFillColor(...BG_LIGHT)
    doc.roundedRect(cx, y, cardW, 18, 2, 2, 'F')
    doc.setDrawColor(...BORDER_COLOR)
    doc.roundedRect(cx, y, cardW, 18, 2, 2, 'S')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...MUTED)
    doc.text(c.label.toUpperCase(), cx + 4, y + 6.5)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(...DARK)
    doc.text(c.value, cx + 4, y + 13.5)
  })

  y += 26

  const drawTableSection = (heading: string, rows: MonthlyStatementRow[]) => {
    if (y > 260) {
      doc.addPage()
      y = 18
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(...DARK)
    doc.text(heading, 14, y)
    y += 4

    doc.setFillColor(...DARK)
    doc.rect(14, y, 182, 8, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(255, 255, 255)
    doc.text('DATE', 17, y + 5.5)
    doc.text('NAME / DETAILS', 42, y + 5.5)
    doc.text('CATEGORY', 115, y + 5.5)
    doc.text('STATUS', 150, y + 5.5)
    doc.text('AMOUNT (INR)', 193, y + 5.5, { align: 'right' })
    y += 8

    if (rows.length === 0) {
      doc.setDrawColor(...BORDER_COLOR)
      doc.rect(14, y, 182, 10, 'S')
      doc.setFont('helvetica', 'italic')
      doc.setFontSize(8.5)
      doc.setTextColor(...MUTED)
      doc.text('No records found for this period.', 105, y + 6.5, { align: 'center' })
      y += 14
      return
    }

    rows.forEach((r, idx) => {
      if (y > 276) {
        doc.addPage()
        y = 18
      }
      if (idx % 2 === 1) {
        doc.setFillColor(...BG_LIGHT)
        doc.rect(14, y, 182, 7.5, 'F')
      }
      doc.setDrawColor(...BORDER_COLOR)
      doc.setLineWidth(0.15)
      doc.line(14, y + 7.5, 196, y + 7.5)

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.setTextColor(...DARK)
      doc.text(String(r.date || '').slice(0, 10), 17, y + 5.2)
      const labelClip = doc.splitTextToSize(r.label || '-', 70)[0] || '-'
      doc.text(labelClip, 42, y + 5.2)
      const catClip = doc.splitTextToSize(r.category || '-', 32)[0] || '-'
      doc.text(catClip, 115, y + 5.2)
      doc.text(String(r.status || '-').toUpperCase(), 150, y + 5.2)
      doc.text(formatINR(r.amount), 193, y + 5.2, { align: 'right' })
      y += 7.5
    })
    y += 8
  }

  if (input.type === 'pnl' || input.type === 'income') {
    drawTableSection('Income Transactions', input.incomeRows)
  }
  if (input.type === 'pnl' || input.type === 'expense') {
    drawTableSection('Expense Transactions', input.expenseRows)
  }

  doc.setFont('helvetica', 'italic')
  doc.setFontSize(8)
  doc.setTextColor(...MUTED)
  doc.text('Generated by TripleS ERP Accounting', 14, 287)

  return doc
}



