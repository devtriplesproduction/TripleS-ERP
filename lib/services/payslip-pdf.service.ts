import fs from 'fs'
import path from 'path'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import { getStandardWorkingDaysInMonth } from '@/lib/utils/time'
import type { PayrollResult } from '@/types/payroll'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

// A4 dimensions in mm & points
const MM_TO_PT = 72 / 25.4
const A4_W_MM = 210
const A4_H_MM = 297
const A4_W = A4_W_MM * MM_TO_PT
const A4_H = A4_H_MM * MM_TO_PT

// Helper converters from top-left mm (jsPDF coordinate system) to bottom-left pt (pdf-lib)
const mm = (val: number) => val * MM_TO_PT
const topY = (yMm: number) => A4_H - yMm * MM_TO_PT

let cachedLogoBytes: Buffer | null | undefined
let cachedWatermarkBytes: Buffer | null | undefined

function loadPublicAsset(filename: string, cacheSlot: 'logo' | 'watermark'): Buffer | null {
  if (cacheSlot === 'logo' && cachedLogoBytes !== undefined) return cachedLogoBytes
  if (cacheSlot === 'watermark' && cachedWatermarkBytes !== undefined) return cachedWatermarkBytes

  let result: Buffer | null = null
  try {
    const filePath = path.join(process.cwd(), 'public', filename)
    if (fs.existsSync(filePath)) {
      result = fs.readFileSync(filePath)
    }
  } catch {
    result = null
  }

  if (cacheSlot === 'logo') cachedLogoBytes = result
  else cachedWatermarkBytes = result
  return result
}

/**
 * Strip or replace characters unsupported by WinAnsi (StandardFonts.Helvetica)
 * so pdf-lib never throws an encoding error on names or reasons.
 */
function sanitizePdfText(input: unknown): string {
  const raw = String(input ?? '')
  return raw
    .replace(/\u20B9/g, 'Rs. ') // Indian Rupee sign
    .replace(/\u2022/g, '-') // Bullet
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .trim()
}

function formatPdfAmount(amount: number): string {
  return Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function safeFileSegment(value: string): string {
  return String(value || 'EMP')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'EMP'
}

export function getPayslipFilename(employeeId: string, month: number, year: number): string {
  const monthName = MONTHS[(Math.max(1, Math.min(12, month)) - 1)] || String(month)
  return `TripleS_Payslip_${safeFileSegment(employeeId)}_${monthName}_${year}.pdf`
}

export interface PayslipPdfInput {
  payroll: Partial<PayrollResult> & {
    salary?: number
    grossPay?: number
    totalDeductions?: number
    netPayable?: number
    attendanceDeduction?: number
    unpaidLeaveDeduction?: number
    manualDeductions?: number
    overtimePay?: number
    deductionsList?: Array<{
      deduction_type?: string
      reason?: string
      amount?: number
      status?: string
    }>
    standardHours?: number
    actualWorkedHours?: number
    creditedLeaveHours?: number
    paidHolidayHours?: number
    daysHalfDay?: number
    daysUnpaidLeaveEod?: number
    daysAbsent?: number
    compOffMinutesEarned?: number
    employmentType?: string
    dailyStandardHours?: number
  }
  employee: {
    id?: string
    employee_id_number?: string | null
    name?: string | null
    department?: string | null
    designation?: string | null
    monthlyBasic?: number
    employment_type?: string | null
  }
  year: number
  month: number
  isFinalized?: boolean
}

function drawTextAligned(
  page: PDFPage,
  text: string,
  xMm: number,
  baselineYMm: number,
  size: number,
  font: PDFFont,
  color: ReturnType<typeof rgb>,
  align: 'left' | 'center' | 'right' = 'left',
  maxWidthMm?: number
) {
  let clean = sanitizePdfText(text)
  if (maxWidthMm !== undefined) {
    const maxPt = mm(maxWidthMm)
    while (clean.length > 3 && font.widthOfTextAtSize(clean, size) > maxPt) {
      clean = `${clean.slice(0, -4)}...`
    }
  }
  const textWidth = font.widthOfTextAtSize(clean, size)
  let xPt = mm(xMm)
  if (align === 'center') xPt -= textWidth / 2
  else if (align === 'right') xPt -= textWidth

  page.drawText(clean, {
    x: xPt,
    y: topY(baselineYMm),
    size,
    font,
    color,
  })
}

function drawRectMm(
  page: PDFPage,
  xMm: number,
  topYMm: number,
  wMm: number,
  hMm: number,
  options: {
    fill?: ReturnType<typeof rgb>
    border?: ReturnType<typeof rgb>
    borderWidthPt?: number
  }
) {
  page.drawRectangle({
    x: mm(xMm),
    y: topY(topYMm + hMm),
    width: mm(wMm),
    height: mm(hMm),
    color: options.fill,
    borderColor: options.border,
    borderWidth: options.borderWidthPt ?? 0,
  })
}

function drawLineMm(
  page: PDFPage,
  x1Mm: number,
  y1Mm: number,
  x2Mm: number,
  y2Mm: number,
  color: ReturnType<typeof rgb>,
  thicknessPt = 0.7
) {
  page.drawLine({
    start: { x: mm(x1Mm), y: topY(y1Mm) },
    end: { x: mm(x2Mm), y: topY(y2Mm) },
    color,
    thickness: thicknessPt,
  })
}

/**
 * Generates a vector-based digital Salary Slip PDF matching EmployeePayrollClientPage layout.
 */
export async function generatePayslipPdfBytes(input: PayslipPdfInput): Promise<Uint8Array> {
  const { payroll, employee, year, month, isFinalized = true } = input
  const safeMonth = Math.max(1, Math.min(12, Number(month) || 1))
  const monthName = MONTHS[safeMonth - 1]
  const lastDay = new Date(year, safeMonth, 0).getDate()

  const empName = employee.name || payroll.name || 'Employee'
  const empId = employee.employee_id_number || employee.id || payroll.employeeId || 'N/A'
  const dept = employee.department || payroll.department || 'N/A'
  const designation = employee.designation || 'N/A'

  const dynamicDivisor = getStandardWorkingDaysInMonth(year, safeMonth)
  const resolvedEmploymentType = payroll.employmentType || employee.employment_type || 'Full Time'
  const isPartTime =
    resolvedEmploymentType.toLowerCase() === 'part time' || payroll.dailyStandardHours === 6
  const isIntern = resolvedEmploymentType.toLowerCase() === 'intern'
  const dailyBasisHours = payroll.dailyStandardHours ?? (isPartTime ? 6 : 8)
  const standardExpectedHours = payroll.standardHours || dynamicDivisor * dailyBasisHours

  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(`Salary Slip - ${sanitizePdfText(empName)} - ${monthName} ${year}`)
  pdfDoc.setAuthor('Triple S Production HR')
  pdfDoc.setSubject(`Monthly Salary Slip for ${monthName} ${year}`)
  pdfDoc.setCreator('TripleS-ERP Payroll System')

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  let logoImage: PDFImage | null = null
  const logoBytes = loadPublicAsset('payslip-header-logo.png', 'logo')
  if (logoBytes) {
    try {
      logoImage = await pdfDoc.embedPng(logoBytes)
    } catch {
      logoImage = null
    }
  }

  let watermarkImage: PDFImage | null = null
  const wmBytes = loadPublicAsset('payslip-watermark.png', 'watermark')
  if (wmBytes) {
    try {
      watermarkImage = await pdfDoc.embedPng(wmBytes)
    } catch {
      watermarkImage = null
    }
  }

  const primaryColor = rgb(24 / 255, 24 / 255, 27 / 255) // Zinc 900
  const mutedColor = rgb(113 / 255, 113 / 255, 122 / 255) // Zinc 500
  const borderColor = rgb(51 / 255, 65 / 255, 85 / 255) // Slate 700
  const lightBorderColor = rgb(203 / 255, 213 / 255, 225 / 255) // Slate 300
  const darkBarColor = rgb(39 / 255, 39 / 255, 42 / 255) // Zinc 800
  const companyBg = rgb(248 / 255, 250 / 255, 252 / 255) // Slate 50
  const white = rgb(1, 1, 1)
  const black = rgb(0, 0, 0)
  const zinc300 = rgb(212 / 255, 212 / 255, 216 / 255)
  const zinc700 = rgb(63 / 255, 63 / 255, 70 / 255)

  let page = pdfDoc.addPage([A4_W, A4_H])

  // ── 0. Black Header Banner (3-column Salary Slip structure) ──
  drawRectMm(page, 0, 0, A4_W_MM, 32, { fill: black })

  const hdrX = 14
  const hdrY = 4
  const hdrW = 182
  const hdrH = 24
  const hdrCol1End = hdrX + 60
  const hdrCol2End = hdrCol1End + 72
  const hdrMidY = hdrY + 15

  drawRectMm(page, hdrX, hdrY, hdrW, hdrH, { border: zinc700, borderWidthPt: 0.85 })
  drawLineMm(page, hdrCol1End, hdrY, hdrCol1End, hdrY + hdrH, zinc700, 0.85)
  drawLineMm(page, hdrCol2End, hdrY, hdrCol2End, hdrY + hdrH, zinc700, 0.85)
  drawLineMm(page, hdrCol1End, hdrMidY, hdrCol2End, hdrMidY, zinc700, 0.85)

  // Left cell: Logo or fallback text
  if (logoImage) {
    const ratio = logoImage.width / Math.max(1, logoImage.height)
    const maxLogoW = 54
    const maxLogoH = 18
    let drawW = maxLogoW
    let drawH = drawW / ratio
    if (drawH > maxLogoH) {
      drawH = maxLogoH
      drawW = drawH * ratio
    }
    const logoX = hdrX + (60 - drawW) / 2
    const logoTopY = hdrY + (hdrH - drawH) / 2
    page.drawImage(logoImage, {
      x: mm(logoX),
      y: topY(logoTopY + drawH),
      width: mm(drawW),
      height: mm(drawH),
    })
  } else {
    drawTextAligned(page, 'TRIPLE S PRODUCTION', hdrX + 30, hdrY + 13.5, 10, fontBold, white, 'center')
  }

  // Middle cell: SALARY SLIP / Month Year
  drawTextAligned(page, 'SALARY SLIP', (hdrCol1End + hdrCol2End) / 2, hdrY + 10, 13, fontBold, white, 'center')
  drawTextAligned(page, `${monthName} ${year}`, (hdrCol1End + hdrCol2End) / 2, hdrMidY + 6, 9, fontBold, zinc300, 'center')

  // Right cell: CONFIDENTIAL
  drawTextAligned(page, 'CONFIDENTIAL', (hdrCol2End + hdrX + hdrW) / 2, hdrY + 13.5, 11, fontBold, white, 'center')

  // ── Layout Constants ──
  const boxX = 14
  const boxW = 182
  const boxTopY = 38
  const midX = 105
  const col1W = 95
  const col2W = 43.5
  const col3W = 43.5
  const col1End = boxX + col1W
  const col2End = col1End + col2W
  const boxRight = boxX + boxW

  // ── 1. Company Info Box ──
  const companyBoxY = boxTopY
  const companyBoxH = 16
  const companyMidX = 126

  drawRectMm(page, boxX, companyBoxY, boxW, companyBoxH, { fill: companyBg })
  drawLineMm(page, companyMidX, companyBoxY, companyMidX, companyBoxY + companyBoxH, borderColor, 0.7)
  drawLineMm(page, boxX, companyBoxY + companyBoxH, boxRight, companyBoxY + companyBoxH, borderColor, 0.7)

  const companyLeftRows: Array<[string, string]> = [
    ['Name', 'Triple S Production'],
    ['Address', '1st Floor Rajdhani Towers, Rajwada, Satara 415002'],
  ]
  const companyRightRows: Array<[string, string]> = [
    ['Branch', 'Satara'],
    ['Mail', 'hr@triplesproduction.com'],
  ]

  companyLeftRows.forEach(([lbl, val], idx) => {
    const ry = companyBoxY + 6 + idx * 6.5
    drawTextAligned(page, lbl, boxX + 4, ry, 8, fontRegular, mutedColor, 'left')
    drawTextAligned(page, `: ${val}`, boxX + 21, ry, 8, fontBold, primaryColor, 'left', companyMidX - (boxX + 23))
  })
  companyRightRows.forEach(([lbl, val], idx) => {
    const ry = companyBoxY + 6 + idx * 6.5
    drawTextAligned(page, lbl, companyMidX + 4, ry, 8, fontRegular, mutedColor, 'left')
    drawTextAligned(page, `: ${val}`, companyMidX + 18, ry, 8, fontBold, primaryColor, 'left', boxRight - (companyMidX + 20))
  })

  // ── 2. Employee Details Box ──
  const empBoxY = companyBoxY + companyBoxH
  const empBoxH = 24
  const tableHeaderY = empBoxY + empBoxH

  drawLineMm(page, midX, empBoxY, midX, tableHeaderY, borderColor, 0.7)

  const leftRows: Array<[string, string]> = [
    ['Name', empName],
    ['Employee ID', empId],
    ['Pay Period', `${monthName} 1 - ${lastDay}, ${year}`],
  ]
  const rightRows: Array<[string, string]> = [
    ['Designation', designation],
    ['Department', dept],
    ['Status', isFinalized ? 'Finalized (Locked)' : 'Draft Preview'],
  ]

  leftRows.forEach(([lbl, val], idx) => {
    const ry = empBoxY + 6.5 + idx * 7
    drawTextAligned(page, lbl, boxX + 4, ry, 8.5, fontRegular, mutedColor, 'left')
    drawTextAligned(page, `: ${val}`, boxX + 28, ry, 8.5, fontBold, primaryColor, 'left', midX - (boxX + 30))
  })
  rightRows.forEach(([lbl, val], idx) => {
    const ry = empBoxY + 6.5 + idx * 7
    drawTextAligned(page, lbl, midX + 4, ry, 8.5, fontRegular, mutedColor, 'left')
    drawTextAligned(page, `: ${val}`, midX + 27, ry, 8.5, fontBold, primaryColor, 'left', boxRight - (midX + 29))
  })

  const drawWatermark = (targetPage: PDFPage, yPosMm = 82) => {
    if (!watermarkImage) return
    const wmSize = 84
    const wmX = (A4_W_MM - wmSize) / 2
    targetPage.drawImage(watermarkImage, {
      x: mm(wmX),
      y: topY(yPosMm + wmSize),
      width: mm(wmSize),
      height: mm(wmSize),
      opacity: 0.07,
    })
  }

  const drawTableHeader = (targetPage: PDFPage, yMm: number) => {
    drawRectMm(targetPage, boxX, yMm, boxW, 8, { fill: darkBarColor })
    drawTextAligned(targetPage, 'Description', boxX + 4, yMm + 5.5, 9.5, fontBold, white, 'left')
    drawTextAligned(targetPage, 'Earnings', col2End - 4, yMm + 5.5, 9.5, fontBold, white, 'right')
    drawTextAligned(targetPage, 'Deductions', boxRight - 4, yMm + 5.5, 9.5, fontBold, white, 'right')
  }

  // ── 3. Table Header & Watermark ──
  drawTableHeader(page, tableHeaderY)
  drawWatermark(page, tableHeaderY + 2)

  // ── 4. Table Rows ──
  const baseAmount = Number(payroll.salary ?? employee.monthlyBasic ?? 0)
  const attendanceDeduct = Number(payroll.attendanceDeduction ?? payroll.unpaidLeaveDeduction ?? 0)
  const activeCustomDeductions = (payroll.deductionsList || []).filter(
    (d) => !d.status || d.status === 'ACTIVE'
  )

  const tableRows: Array<{ description: string; earnings?: string; deductions?: string }> = [
    {
      description: isIntern ? 'Monthly Stipend' : 'Monthly Base Salary',
      earnings: `Rs. ${formatPdfAmount(baseAmount)}`,
    },
  ]

  if (Number(payroll.overtimePay || 0) > 0) {
    tableRows.push({
      description: 'Overtime Earnings',
      earnings: `Rs. ${formatPdfAmount(Number(payroll.overtimePay || 0))}`,
    })
  }

  tableRows.push({
    description: 'Attendance Deductions',
    deductions: `Rs. ${formatPdfAmount(attendanceDeduct)}`,
  })

  if (activeCustomDeductions.length > 0) {
    activeCustomDeductions.forEach((d) => {
      const typeLabel = String(d.deduction_type || 'Deduction')
      const rawReason = d.reason ? String(d.reason).trim() : ''
      const shortReason = rawReason.length > 28 ? `${rawReason.slice(0, 28)}...` : rawReason
      const desc = shortReason ? `${typeLabel} (${shortReason})` : typeLabel
      tableRows.push({
        description: desc,
        deductions: `Rs. ${formatPdfAmount(Number(d.amount || 0))}`,
      })
    })
  } else if (Number(payroll.manualDeductions || 0) > 0) {
    tableRows.push({
      description: 'Custom / Manual Deductions',
      deductions: `Rs. ${formatPdfAmount(Number(payroll.manualDeductions || 0))}`,
    })
  } else {
    tableRows.push({
      description: 'Other Deductions',
      deductions: 'Rs. 0.00',
    })
  }

  const rowHeight = 7.5
  const minBodyHeight = 58
  let bodyStartY = tableHeaderY + 8
  let curY = bodyStartY + 6.5
  const pageBottomLimit = 205

  for (const row of tableRows) {
    if (curY + rowHeight > pageBottomLimit) {
      drawLineMm(page, col1End, bodyStartY, col1End, curY, borderColor, 0.7)
      drawLineMm(page, col2End, bodyStartY, col2End, curY, borderColor, 0.7)
      drawRectMm(page, boxX, boxTopY, boxW, curY - boxTopY, { border: borderColor, borderWidthPt: 0.9 })

      page = pdfDoc.addPage([A4_W, A4_H])
      const nextHeaderY = 18
      drawTableHeader(page, nextHeaderY)
      drawWatermark(page, 90)
      bodyStartY = nextHeaderY + 8
      curY = bodyStartY + 6.5
    }

    drawTextAligned(page, row.description, boxX + 4, curY, 9, fontRegular, primaryColor, 'left', col1W - 8)
    if (row.earnings) {
      drawTextAligned(page, row.earnings, col2End - 4, curY, 9, fontRegular, primaryColor, 'right')
    }
    if (row.deductions) {
      drawTextAligned(page, row.deductions, boxRight - 4, curY, 9, fontRegular, primaryColor, 'right')
    }
    curY += rowHeight
  }

  const bodyEndY = Math.max(curY + 2, bodyStartY + minBodyHeight)

  // ── 5. Totals Row ──
  const totalsY = bodyEndY
  const totalsH = 8
  drawLineMm(page, boxX, totalsY, boxRight, totalsY, borderColor, 0.7)
  drawLineMm(page, boxX, totalsY + totalsH, boxRight, totalsY + totalsH, borderColor, 0.7)
  drawLineMm(page, col1End, bodyStartY, col1End, totalsY + totalsH, borderColor, 0.7)
  drawLineMm(page, col2End, bodyStartY, col2End, totalsY + totalsH, borderColor, 0.7)

  const grossVal = formatPdfAmount(Number(payroll.grossPay ?? payroll.salary ?? employee.monthlyBasic ?? 0))
  const dedVal = formatPdfAmount(Number(payroll.totalDeductions ?? 0))

  drawTextAligned(page, 'Total', boxX + 4, totalsY + 5.5, 9.5, fontBold, primaryColor, 'left')
  drawTextAligned(page, `Rs. ${grossVal}`, col2End - 4, totalsY + 5.5, 9.5, fontBold, primaryColor, 'right')
  drawTextAligned(page, `Rs. ${dedVal}`, boxRight - 4, totalsY + 5.5, 9.5, fontBold, primaryColor, 'right')

  // ── 6. Bottom Payment Info + Dark NET PAY Row ──
  const netRowY = totalsY + totalsH
  const netRowH = 9
  const netVal = formatPdfAmount(Number(payroll.netPayable ?? employee.monthlyBasic ?? 0))

  drawTextAligned(page, 'Pay Date / Status', boxX + 4, netRowY + 5.8, 8.5, fontRegular, mutedColor, 'left')
  drawTextAligned(
    page,
    `${isFinalized ? 'Finalized' : 'Draft'} - ${monthName} ${year}`,
    boxX + 35,
    netRowY + 5.8,
    8.5,
    fontBold,
    primaryColor,
    'left'
  )

  drawRectMm(page, col1End, netRowY, col2W + col3W, netRowH, { fill: darkBarColor })
  drawTextAligned(page, 'NET PAY', col1End + 4, netRowY + 6, 9.5, fontBold, white, 'left')
  drawTextAligned(page, `INR ${netVal}`, boxRight - 4, netRowY + 6, 9.5, fontBold, white, 'right')

  const currentPageTop = bodyStartY === tableHeaderY + 8 ? boxTopY : 18
  drawRectMm(page, boxX, currentPageTop, boxW, netRowY + netRowH - currentPageTop, {
    border: borderColor,
    borderWidthPt: 0.95,
  })

  // ── 7. Compact Time & Attendance Summary Strip ──
  let attY = netRowY + netRowH + 7
  if (attY + 34 > 260) {
    page = pdfDoc.addPage([A4_W, A4_H])
    attY = 20
  }

  drawTextAligned(page, 'TIME & ATTENDANCE SUMMARY', boxX, attY, 9, fontBold, primaryColor, 'left')
  drawRectMm(page, boxX, attY + 3, boxW, 28, {
    fill: white,
    border: lightBorderColor,
    borderWidthPt: 0.7,
  })

  const attCols: Array<[string, string]> = [
    ['Standard Hrs', `${standardExpectedHours} hrs${isPartTime ? ' (6h/d)' : ''}`],
    ['Worked Hrs', `${payroll.actualWorkedHours || 0} hrs`],
    ['Paid Leaves', `${payroll.creditedLeaveHours || 0} hrs`],
    ['Paid Holidays', `${payroll.paidHolidayHours || 0} hrs`],
    ['Half Days', isPartTime ? 'N/A' : `${payroll.daysHalfDay || 0}`],
    ['Unpaid Days (<4h)', `${payroll.daysUnpaidLeaveEod || 0}`],
    ['Absent Days', `${payroll.daysAbsent || 0}`],
    ['Comp-Off Earned', `${((payroll.compOffMinutesEarned || 0) / 60).toFixed(1)} hrs`],
  ]

  let ax = boxX + 5
  let ay = attY + 10
  attCols.forEach(([lbl, val], idx) => {
    drawTextAligned(page, lbl, ax, ay, 8, fontRegular, mutedColor, 'left')
    drawTextAligned(page, val, ax, ay + 5, 8, fontBold, primaryColor, 'left')
    ax += 44.5
    if (idx === 3) {
      ax = boxX + 5
      ay += 12.5
    }
  })

  // ── 8. Footer Notes ──
  const footerY = 265
  drawTextAligned(
    page,
    'Note: This is a system-generated digital salary slip from Triple S Production ERP.',
    14,
    footerY,
    8,
    fontRegular,
    mutedColor,
    'left'
  )
  drawTextAligned(
    page,
    'No signature is required. For discrepancies, contact hr@triplesproduction.com.',
    14,
    footerY + 5,
    8,
    fontRegular,
    mutedColor,
    'left'
  )
  drawTextAligned(
    page,
    `Generated on: ${new Date().toLocaleString('en-IN')}`,
    196,
    footerY + 5,
    8,
    fontRegular,
    mutedColor,
    'right'
  )

  return pdfDoc.save()
}

export async function generatePayslipPdfBuffer(input: PayslipPdfInput): Promise<Buffer> {
  const bytes = await generatePayslipPdfBytes(input)
  return Buffer.from(bytes)
}

export async function generatePayslipPdfBase64(input: PayslipPdfInput): Promise<{
  filename: string
  buffer: Buffer
  base64: string
}> {
  const buffer = await generatePayslipPdfBuffer(input)
  const empIdForFile =
    input.employee.employee_id_number || input.employee.id || input.payroll.employeeId || 'EMP'
  return {
    filename: getPayslipFilename(empIdForFile, input.month, input.year),
    buffer,
    base64: buffer.toString('base64'),
  }
}
