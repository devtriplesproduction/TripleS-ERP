'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  CreditCard,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Wallet,
  Clock,
  TrendingDown,
  TrendingUp,
  AlertCircle,
  FileSpreadsheet,
  Lock
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { PageHeader } from '@/components/PageHeader'
import { MonthYearPicker } from '@/components/common/MonthYearPicker'
import {
  getMyMonthlyPayrollAction,
  getMySalaryHistoryAction,
  getEmployeeMonthlyPayrollAction,
  getSalaryHistoryAction,
} from '@/lib/actions/payroll'
import { PayrollResult } from '@/lib/services/payroll.service'
import { formatDate, formatDateReadable } from '@/lib/utils/date'
import { getStandardWorkingDaysInMonth } from '@/lib/utils/time'

interface EmployeePayrollClientPageProps {
  user?: {
    id?: string
    email?: string | null
    role?: string
    employee_id?: string | null
    employee_name?: string | null
    department?: string | null
    designation?: string | null
  }
  targetEmployeeId?: string
  embedded?: boolean
  refreshKey?: number
  month?: number
  year?: number
  onMonthYearChange?: (month: number, year: number) => void
  headerExtra?: React.ReactNode
}

interface EmployeeInfo {
  id: string
  employee_id_number: string | null
  name: string | null
  department: string | null
  designation: string | null
  joining_date: string | null
  employment_type?: string | null
  employment_status?: string | null
  annualPackage: number
  monthlyBasic: number
  stipend?: number | null
}

interface SalaryHistoryItem {
  id: string
  previous_salary: number | null
  new_salary: number | null
  increment_percentage: number | null
  effective_date: string | null
  created_at?: string
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

export function EmployeePayrollClientPage({
  user,
  targetEmployeeId,
  embedded = false,
  refreshKey = 0,
  month: controlledMonth,
  year: controlledYear,
  onMonthYearChange,
  headerExtra,
}: EmployeePayrollClientPageProps) {
  const currentDate = new Date()
  const [internalMonth, setInternalMonth] = useState(currentDate.getMonth() + 1)
  const [internalYear, setInternalYear] = useState(currentDate.getFullYear())
  const month = controlledMonth ?? internalMonth
  const year = controlledYear ?? internalYear
  const updateMonthYear = (newM: number, newY: number) => {
    if (onMonthYearChange) {
      onMonthYearChange(newM, newY)
    } else {
      setInternalMonth(newM)
      setInternalYear(newY)
    }
  }
  const [loading, setLoading] = useState(true)
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)
  const [isFinalized, setIsFinalized] = useState(false)

  const [payroll, setPayroll] = useState<PayrollResult | null>(null)
  const [employeeInfo, setEmployeeInfo] = useState<EmployeeInfo | null>(null)
  const [salaryHistory, setSalaryHistory] = useState<SalaryHistoryItem[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const dynamicDivisor = getStandardWorkingDaysInMonth(year, month)
  const resolvedEmploymentType = payroll?.employmentType || employeeInfo?.employment_type || 'Full Time'
  const isPartTime =
    resolvedEmploymentType.toLowerCase() === 'part time' ||
    payroll?.dailyStandardHours === 6
  const isIntern = resolvedEmploymentType.toLowerCase() === 'intern'
  const dailyBasisHours = payroll?.dailyStandardHours ?? (isPartTime ? 6 : 8)
  const standardExpectedHours = payroll?.standardHours || (dynamicDivisor * dailyBasisHours)

  const { toast } = useToast()

  const fetchPayroll = useCallback(async (targetYear: number, targetMonth: number) => {
    setLoading(true)
    setErrorMessage(null)
    try {
      const res = targetEmployeeId
        ? await getEmployeeMonthlyPayrollAction(targetEmployeeId, targetYear, targetMonth)
        : await getMyMonthlyPayrollAction(targetYear, targetMonth)
      if (res.success) {
        setPayroll(res.data ?? null)
        setIsFinalized(Boolean(res.isFinalized))
        if (res.employee) {
          setEmployeeInfo(res.employee)
        }
      } else {
        setErrorMessage(res.error || 'Failed to load payroll details')
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'An unexpected error occurred')
    } finally {
      setLoading(false)
    }
  }, [targetEmployeeId])

  const fetchHistory = useCallback(async () => {
    setHistoryLoading(true)
    try {
      const res = targetEmployeeId
        ? await getSalaryHistoryAction(targetEmployeeId)
        : await getMySalaryHistoryAction()
      if (res.success && res.data) {
        setSalaryHistory(res.data)
      }
    } catch (err: any) {
      console.error('Error loading salary history:', err)
    } finally {
      setHistoryLoading(false)
    }
  }, [targetEmployeeId])

  useEffect(() => {
    fetchPayroll(year, month)
  }, [fetchPayroll, year, month, refreshKey])

  useEffect(() => {
    fetchHistory()
  }, [fetchHistory, refreshKey])

  const handlePrevMonth = () => {
    let newM = month - 1
    let newY = year
    if (newM < 1) {
      newM = 12
      newY -= 1
    }
    updateMonthYear(newM, newY)
  }

  const handleNextMonth = () => {
    let newM = month + 1
    let newY = year
    if (newM > 12) {
      newM = 1
      newY += 1
    }
    updateMonthYear(newM, newY)
  }

  // Official PDF Payslip Generator (Vector-based, high-fidelity, crisp text)
  const handleDownloadPayslip = async () => {
    if (!payroll && !employeeInfo) {
      toast({ title: 'Error', description: 'No payroll data available to export.', variant: 'destructive' })
      return
    }

    setIsGeneratingPdf(true)
    try {
      const { jsPDF } = await import('jspdf')
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
      const primaryColor = [24, 24, 27] // Zinc 900
      const accentColor = [16, 185, 129] // Emerald 500
      const mutedColor = [113, 113, 122] // Zinc 500
      const cardBg = [248, 250, 252] // Slate 50

      // Load and prepare transparent low-opacity watermark from /payslip-watermark.png
      const loadWatermarkDataUrl = (): Promise<string | null> =>
        new Promise((resolve) => {
          try {
            const img = new Image()
            img.crossOrigin = 'anonymous'
            img.onload = () => {
              try {
                const canvas = document.createElement('canvas')
                canvas.width = img.naturalWidth || 512
                canvas.height = img.naturalHeight || 512
                const ctx = canvas.getContext('2d')
                if (!ctx) return resolve(null)

                ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
                const data = imageData.data
                for (let i = 0; i < data.length; i += 4) {
                  const r = data[i]
                  const g = data[i + 1]
                  const b = data[i + 2]
                  if (r > 235 && g > 235 && b > 235) {
                    data[i + 3] = 0
                  } else {
                    data[i + 3] = Math.round(data[i + 3] * 0.07)
                  }
                }
                ctx.putImageData(imageData, 0, 0)
                resolve(canvas.toDataURL('image/png'))
              } catch {
                resolve(null)
              }
            }
            img.onerror = () => resolve(null)
            img.src = '/payslip-watermark.png'
          } catch {
            resolve(null)
          }
        })

      const watermarkDataUrl = await loadWatermarkDataUrl()
      const drawWatermark = (yPos = 82) => {
        if (!watermarkDataUrl) return
        const wmSize = 84
        const wmX = (210 - wmSize) / 2
        doc.addImage(watermarkDataUrl, 'PNG', wmX, yPos, wmSize, wmSize)
      }

      const loadHeaderLogo = (): Promise<{ dataUrl: string; ratio: number } | null> =>
        new Promise((resolve) => {
          try {
            const img = new Image()
            img.crossOrigin = 'anonymous'
            img.onload = () => {
              try {
                const w = img.naturalWidth || 800
                const h = img.naturalHeight || 200
                const canvas = document.createElement('canvas')
                canvas.width = w
                canvas.height = h
                const ctx = canvas.getContext('2d')
                if (!ctx) return resolve(null)
                ctx.drawImage(img, 0, 0, w, h)
                resolve({ dataUrl: canvas.toDataURL('image/png'), ratio: w / h })
              } catch {
                resolve(null)
              }
            }
            img.onerror = () => resolve(null)
            img.src = '/payslip-header-logo.png'
          } catch {
            resolve(null)
          }
        })

      const headerLogo = await loadHeaderLogo()

      const empName = employeeInfo?.name || (!targetEmployeeId ? user?.employee_name : null) || 'Employee'
      const empId = employeeInfo?.employee_id_number || (!targetEmployeeId ? user?.employee_id : null) || 'N/A'
      const dept = employeeInfo?.department || (!targetEmployeeId ? user?.department : null) || 'N/A'
      const designation = employeeInfo?.designation || (!targetEmployeeId ? user?.designation : null) || 'N/A'
      const monthName = MONTHS[month - 1]

      // Header Banner (Black background with 3-column Salary Slip structure)
      doc.setFillColor(0, 0, 0)
      doc.rect(0, 0, 210, 32, 'F')

      const hdrX = 14
      const hdrY = 4
      const hdrW = 182
      const hdrH = 24
      const hdrCol1End = hdrX + 60 // 74
      const hdrCol2End = hdrCol1End + 72 // 146
      const hdrMidY = hdrY + 15 // 19

      doc.setDrawColor(63, 63, 70) // Zinc 700
      doc.setLineWidth(0.3)
      doc.rect(hdrX, hdrY, hdrW, hdrH, 'S')
      doc.line(hdrCol1End, hdrY, hdrCol1End, hdrY + hdrH)
      doc.line(hdrCol2End, hdrY, hdrCol2End, hdrY + hdrH)
      doc.line(hdrCol1End, hdrMidY, hdrCol2End, hdrMidY)

      // Left cell: Company Logo
      if (headerLogo) {
        const maxLogoW = 54
        const maxLogoH = 18
        let drawW = maxLogoW
        let drawH = drawW / headerLogo.ratio
        if (drawH > maxLogoH) {
          drawH = maxLogoH
          drawW = drawH * headerLogo.ratio
        }
        const logoX = hdrX + (60 - drawW) / 2
        const logoY = hdrY + (hdrH - drawH) / 2
        doc.addImage(headerLogo.dataUrl, 'PNG', logoX, logoY, drawW, drawH)
      } else {
        doc.setTextColor(255, 255, 255)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(10)
        doc.text('TRIPLE S PRODUCTION', hdrX + 30, hdrY + 13.5, { align: 'center' })
      }

      // Middle cell: SALARY SLIP / Month Year
      doc.setTextColor(255, 255, 255)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(13)
      doc.text('SALARY SLIP', (hdrCol1End + hdrCol2End) / 2, hdrY + 10, { align: 'center' })

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9)
      doc.setTextColor(212, 212, 216) // Zinc 300
      doc.text(`${monthName} ${year}`, (hdrCol1End + hdrCol2End) / 2, hdrMidY + 6, { align: 'center' })

      // Right cell: CONFIDENTIAL
      doc.setTextColor(255, 255, 255)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.text('CONFIDENTIAL', (hdrCol2End + hdrX + hdrW) / 2, hdrY + 13.5, { align: 'center' })

      const formatPdfAmount = (amount: number) =>
        Number(amount || 0).toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })

      const lastDay = new Date(year, month, 0).getDate()
      const borderColor: [number, number, number] = [51, 65, 85] // Slate 700
      const darkBarColor: [number, number, number] = [39, 39, 42] // Zinc 800

      const boxX = 14
      const boxW = 182
      const boxTopY = 38
      const midX = 105
      const col1W = 95 // ~52% Description
      const col2W = 43.5 // ~24% Earnings
      const col3W = 43.5 // ~24% Deductions
      const col1End = boxX + col1W // 109
      const col2End = col1End + col2W // 152.5
      const boxRight = boxX + boxW // 196

      // 1. Company Info Box (above Employee Details box)
      const companyBoxY = boxTopY // 38
      const companyBoxH = 16
      const companyMidX = 126
      doc.setFillColor(248, 250, 252)
      doc.rect(boxX, companyBoxY, boxW, companyBoxH, 'F')

      doc.setDrawColor(...borderColor)
      doc.setLineWidth(0.25)
      doc.line(companyMidX, companyBoxY, companyMidX, companyBoxY + companyBoxH)
      doc.line(boxX, companyBoxY + companyBoxH, boxRight, companyBoxY + companyBoxH)

      doc.setFontSize(8)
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
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(mutedColor[0], mutedColor[1], mutedColor[2])
        doc.text(lbl, boxX + 4, ry)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2])
        doc.text(`: ${val}`, boxX + 21, ry, { maxWidth: companyMidX - (boxX + 23) })
      })

      companyRightRows.forEach(([lbl, val], idx) => {
        const ry = companyBoxY + 6 + idx * 6.5
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(mutedColor[0], mutedColor[1], mutedColor[2])
        doc.text(lbl, companyMidX + 4, ry)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2])
        doc.text(`: ${val}`, companyMidX + 18, ry, { maxWidth: boxRight - (companyMidX + 20) })
      })

      // 2. Employee Details 2-Column Bordered Box
      const empBoxY = companyBoxY + companyBoxH // 54
      const empBoxH = 24
      const tableHeaderY = empBoxY + empBoxH // 78

      doc.setDrawColor(...borderColor)
      doc.setLineWidth(0.25)
      doc.line(midX, empBoxY, midX, tableHeaderY)

      doc.setFontSize(8.5)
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
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(mutedColor[0], mutedColor[1], mutedColor[2])
        doc.text(lbl, boxX + 4, ry)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2])
        doc.text(`: ${val}`, boxX + 28, ry, { maxWidth: midX - (boxX + 30) })
      })

      rightRows.forEach(([lbl, val], idx) => {
        const ry = empBoxY + 6.5 + idx * 7
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(mutedColor[0], mutedColor[1], mutedColor[2])
        doc.text(lbl, midX + 4, ry)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2])
        doc.text(`: ${val}`, midX + 27, ry, { maxWidth: boxRight - (midX + 29) })
      })

      // 3. 3-Column Table Header Bar
      const drawTableHeader = (y: number) => {
        doc.setFillColor(...darkBarColor)
        doc.rect(boxX, y, boxW, 8, 'F')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(9.5)
        doc.setTextColor(255, 255, 255)
        doc.text('Description', boxX + 4, y + 5.5)
        doc.text('Earnings', col2End - 4, y + 5.5, { align: 'right' })
        doc.text('Deductions', boxRight - 4, y + 5.5, { align: 'right' })
      }

      drawTableHeader(tableHeaderY)
      drawWatermark(tableHeaderY + 2)

      // 4. Build 3-Column Table Rows (Real ERP Payroll Data Only)
      const baseAmount = payroll?.salary || employeeInfo?.monthlyBasic || 0
      const attendanceDeduct = payroll?.attendanceDeduction ?? payroll?.unpaidLeaveDeduction ?? 0
      const activeCustomDeductions = (payroll?.deductionsList || []).filter(
        (d: any) => !d.status || d.status === 'ACTIVE'
      )

      const tableRows: Array<{ description: string; earnings?: string; deductions?: string }> = [
        {
          description: isIntern ? 'Monthly Stipend' : 'Monthly Base Salary',
          earnings: `Rs. ${formatPdfAmount(baseAmount)}`,
        },
      ]

      if ((payroll?.overtimePay || 0) > 0) {
        tableRows.push({
          description: 'Overtime Earnings',
          earnings: `Rs. ${formatPdfAmount(payroll!.overtimePay)}`,
        })
      }

      tableRows.push({
        description: 'Attendance Deductions',
        deductions: `Rs. ${formatPdfAmount(Number(attendanceDeduct))}`,
      })

      if (activeCustomDeductions.length > 0) {
        activeCustomDeductions.forEach((d: any) => {
          const typeLabel = String(d.deduction_type || 'Deduction')
          const rawReason = d.reason ? String(d.reason).trim() : ''
          const shortReason = rawReason.length > 28 ? `${rawReason.slice(0, 28)}...` : rawReason
          const desc = shortReason ? `${typeLabel} (${shortReason})` : typeLabel
          tableRows.push({
            description: desc,
            deductions: `Rs. ${formatPdfAmount(Number(d.amount || 0))}`,
          })
        })
      } else if ((payroll?.manualDeductions || 0) > 0) {
        tableRows.push({
          description: 'Custom / Manual Deductions',
          deductions: `Rs. ${formatPdfAmount(Number(payroll?.manualDeductions || 0))}`,
        })
      } else {
        tableRows.push({
          description: 'Other Deductions',
          deductions: 'Rs. 0.00',
        })
      }

      const rowHeight = 7.5
      const minBodyHeight = 58
      let bodyStartY = tableHeaderY + 8 // 77
      let curY = bodyStartY + 6.5
      const pageBottomLimit = 205 // Leaves room for Totals + NET PAY + Attendance Strip + Footer

      doc.setFontSize(9)
      tableRows.forEach((row) => {
        if (curY + rowHeight > pageBottomLimit) {
          // Close vertical column lines and outer border on current page
          doc.setDrawColor(...borderColor)
          doc.setLineWidth(0.25)
          doc.line(col1End, bodyStartY, col1End, curY)
          doc.line(col2End, bodyStartY, col2End, curY)
          doc.rect(boxX, boxTopY, boxW, curY - boxTopY, 'S')

          doc.addPage()
          const nextHeaderY = 18
          drawTableHeader(nextHeaderY)
          drawWatermark(90)
          bodyStartY = nextHeaderY + 8
          curY = bodyStartY + 6.5
        }

        doc.setFont('helvetica', 'normal')
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2])
        doc.text(row.description, boxX + 4, curY, { maxWidth: col1W - 8 })
        if (row.earnings) {
          doc.text(row.earnings, col2End - 4, curY, { align: 'right' })
        }
        if (row.deductions) {
          doc.text(row.deductions, boxRight - 4, curY, { align: 'right' })
        }
        curY += rowHeight
      })

      const bodyEndY = Math.max(curY + 2, bodyStartY + minBodyHeight)

      // 5. Totals Row
      const totalsY = bodyEndY
      const totalsH = 8
      doc.setDrawColor(...borderColor)
      doc.setLineWidth(0.25)
      doc.line(boxX, totalsY, boxRight, totalsY)
      doc.line(boxX, totalsY + totalsH, boxRight, totalsY + totalsH)

      // Continuous vertical column dividers from table header down through Totals row
      doc.line(col1End, bodyStartY, col1End, totalsY + totalsH)
      doc.line(col2End, bodyStartY, col2End, totalsY + totalsH)

      const grossVal = formatPdfAmount(payroll?.grossPay || payroll?.salary || employeeInfo?.monthlyBasic || 0)
      const dedVal = formatPdfAmount(payroll?.totalDeductions || 0)

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9.5)
      doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2])
      doc.text('Total', boxX + 4, totalsY + 5.5)
      doc.text(`Rs. ${grossVal}`, col2End - 4, totalsY + 5.5, { align: 'right' })
      doc.text(`Rs. ${dedVal}`, boxRight - 4, totalsY + 5.5, { align: 'right' })

      // 6. Bottom Payment Info + Dark NET PAY Row
      const netRowY = totalsY + totalsH
      const netRowH = 9
      const netVal = formatPdfAmount(payroll?.netPayable ?? (employeeInfo?.monthlyBasic || 0))

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8.5)
      doc.setTextColor(mutedColor[0], mutedColor[1], mutedColor[2])
      doc.text('Pay Date / Status', boxX + 4, netRowY + 5.8)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2])
      doc.text(`${isFinalized ? 'Finalized' : 'Draft'} • ${monthName} ${year}`, boxX + 35, netRowY + 5.8)

      doc.setFillColor(...darkBarColor)
      doc.rect(col1End, netRowY, col2W + col3W, netRowH, 'F')
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9.5)
      doc.setTextColor(255, 255, 255)
      doc.text('NET PAY', col1End + 4, netRowY + 6)
      doc.text(`INR ${netVal}`, boxRight - 4, netRowY + 6, { align: 'right' })

      // Outer rectangular border for the entire slip box
      const currentPageTop = bodyStartY === tableHeaderY + 8 ? boxTopY : 18
      doc.setDrawColor(...borderColor)
      doc.setLineWidth(0.35)
      doc.rect(boxX, currentPageTop, boxW, netRowY + netRowH - currentPageTop, 'S')
      doc.setLineWidth(0.2)

      // 7. Compact Time & Attendance Summary Strip (above footerY = 265)
      let attY = netRowY + netRowH + 7
      if (attY + 34 > 260) {
        doc.addPage()
        attY = 20
      }

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9)
      doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2])
      doc.text('TIME & ATTENDANCE SUMMARY', boxX, attY)

      doc.setFillColor(255, 255, 255)
      doc.setDrawColor(203, 213, 225)
      doc.roundedRect(boxX, attY + 3, boxW, 28, 1.5, 1.5, 'S')

      const attCols = [
        ['Standard Hrs', `${standardExpectedHours} hrs${isPartTime ? ' (6h/d)' : ''}`],
        ['Worked Hrs', `${payroll?.actualWorkedHours || 0} hrs`],
        ['Paid Leaves', `${payroll?.creditedLeaveHours || 0} hrs`],
        ['Paid Holidays', `${payroll?.paidHolidayHours || 0} hrs`],
        ['Half Days', isPartTime ? 'N/A' : `${payroll?.daysHalfDay || 0}`],
        ['Unpaid Days (<4h)', `${payroll?.daysUnpaidLeaveEod || 0}`],
        ['Absent Days', `${payroll?.daysAbsent || 0}`],
        ['Comp-Off Earned', `${((payroll?.compOffMinutesEarned || 0) / 60).toFixed(1)} hrs`],
      ]

      doc.setFontSize(8)
      let ax = boxX + 5
      let ay = attY + 10
      attCols.forEach(([lbl, val], idx) => {
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(mutedColor[0], mutedColor[1], mutedColor[2])
        doc.text(lbl, ax, ay)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2])
        doc.text(val, ax, ay + 5)
        ax += 44.5
        if (idx === 3) {
          ax = boxX + 5
          ay += 12.5
        }
      })

      // Footer Notes
      const footerY = 265
      doc.setFontSize(8)
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(mutedColor[0], mutedColor[1], mutedColor[2])
      doc.text('Note: This is a system-generated document from Triple S Production ERP.', 14, footerY)
      doc.text('No signature is required. For discrepancies, contact HR Department.', 14, footerY + 5)
      doc.text(`Generated on: ${new Date().toLocaleString('en-IN')}`, 196, footerY + 5, { align: 'right' })

      doc.save(`Payslip-${empId}-${monthName}-${year}.pdf`)
      toast({ title: 'Payslip Downloaded', description: `Saved Payslip-${empId}-${monthName}-${year}.pdf` })
    } catch (err: any) {
      toast({ title: 'Download Failed', description: err.message || 'Could not generate PDF', variant: 'destructive' })
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  const basePackage = employeeInfo?.annualPackage || (payroll ? payroll.salary * 12 : 0)
  const monthlySalary = payroll ? payroll.salary : (employeeInfo?.monthlyBasic || 0)
  const netPayable = payroll?.hasPayrollData ? payroll.netPayable : monthlySalary
  const totalDeductions = payroll?.hasPayrollData ? payroll.totalDeductions : 0
  const grossPay = payroll?.hasPayrollData ? payroll.grossPay : monthlySalary

  const actionControls = (
    <div className="flex items-center gap-2 flex-wrap">
      {isFinalized && (
        <Badge variant="outline" className="h-9 px-3 text-xs rounded-lg border-emerald-500 text-emerald-600 dark:text-emerald-400 gap-1 font-semibold flex items-center">
          <Lock className="h-3 w-3" />
          Finalized Payslip
        </Badge>
      )}
      <MonthYearPicker
        value={{ month, year }}
        onChange={({ month: m, year: y }) => updateMonthYear(m, y)}
      />

      {!embedded && (
        <Button
          onClick={handleDownloadPayslip}
          disabled={loading || isGeneratingPdf}
          variant="outline"
          size="sm"
          className="h-9 px-3 gap-1.5 text-xs font-medium rounded-lg cursor-pointer shadow-xs"
        >
          {isGeneratingPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">Download</span> Payslip
        </Button>
      )}
      {headerExtra}
    </div>
  )

  return (
    <div className="space-y-6 w-full min-w-0">
      {/* Header: Compact toolbar when embedded inside Employee Details, full PageHeader otherwise */}
      {embedded ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card/50 border border-border/60 rounded-2xl p-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-secondary flex items-center justify-center text-foreground shrink-0">
              <CreditCard className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-foreground">
                  {targetEmployeeId ? 'Salary Slip' : 'My Payroll'}
                </h3>
                {resolvedEmploymentType && (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 rounded-sm border-border/80">
                    {resolvedEmploymentType}{isPartTime ? ' • 6h/day' : ''}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground truncate mt-0.5">
                {employeeInfo?.name
                  ? `${employeeInfo.name} • Monthly compensation, deductions, and payslips`
                  : 'Monthly compensation, deductions, and payslips'}
              </p>
            </div>
          </div>
          {actionControls}
        </div>
      ) : (
        <PageHeader
          title={targetEmployeeId ? 'Salary Slip' : 'My Payroll'}
          subtitle={
            targetEmployeeId && employeeInfo?.name
              ? `${employeeInfo.name} • Monthly compensation, deductions, and payslips`
              : 'Monthly compensation, deductions, and payslips'
          }
          icon={CreditCard}
          actions={actionControls}
        />
      )}

      {/* Error Alert */}
      {errorMessage && (
        <div className="p-4 rounded-xl border border-destructive/20 bg-destructive/10 text-destructive flex items-center gap-3 text-sm">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Net Payable */}
        <Card className="bg-card border-border/70 shadow-xs relative overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Net Payable
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <Wallet className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="h-8 w-28 bg-muted animate-pulse rounded-md" />
            ) : (
              <div>
                <div className="text-2xl font-bold tracking-tight text-foreground">
                  ₹{netPayable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="flex items-center gap-1.5 mt-1 text-xs text-muted-foreground">
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-emerald-500/30 text-emerald-500 bg-emerald-500/5">
                    {payroll?.hasPayrollData ? 'Calculated' : 'Standard Base'}
                  </Badge>
                  <span>for {MONTHS[month - 1]}</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Monthly Base */}
        <Card className="bg-card border-border/70 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {isIntern ? 'Monthly Stipend' : 'Monthly Base'}
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-blue-500/10 text-blue-500 flex items-center justify-center">
              <CreditCard className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="h-8 w-24 bg-muted animate-pulse rounded-md" />
            ) : (
              <div>
                <div className="text-2xl font-bold tracking-tight text-foreground">
                  ₹{monthlySalary.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {isIntern
                    ? 'Fixed monthly stipend'
                    : `CTC: ₹${Number(basePackage).toLocaleString('en-IN')}/yr`}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Deductions */}
        <Card className="bg-card border-border/70 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Deductions
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center">
              <TrendingDown className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="h-8 w-24 bg-muted animate-pulse rounded-md" />
            ) : (
              <div>
                <div className={`text-2xl font-bold tracking-tight ${totalDeductions > 0 ? 'text-rose-500' : 'text-foreground'}`}>
                  {totalDeductions > 0 ? `-₹${totalDeductions.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '₹0.00'}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {payroll?.daysUnpaidLeaveEod || 0} unpaid day(s)
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Worked Hours */}
        <Card className="bg-card border-border/70 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Work Hours
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <Clock className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="h-8 w-24 bg-muted animate-pulse rounded-md" />
            ) : (
              <div>
                <div className="text-2xl font-bold tracking-tight text-foreground">
                  {payroll?.actualWorkedHours || 0} <span className="text-sm font-normal text-muted-foreground">/ {standardExpectedHours} hrs</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {isPartTime
                    ? `${payroll?.daysFullDay ?? 0} full day(s) logged (${dailyBasisHours}h/day basis)`
                    : `${payroll?.daysHalfDay || 0} half-day(s) logged`}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Tabbed Content */}
      <Tabs defaultValue="breakdown" className="w-full">
        <TabsList className="bg-card border border-border/60 p-1 rounded-xl">
          <TabsTrigger value="breakdown" className="gap-2 text-xs font-medium cursor-pointer">
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Monthly Breakdown</span>
          </TabsTrigger>
          <TabsTrigger value="attendance" className="gap-2 text-xs font-medium cursor-pointer">
            <Clock className="w-3.5 h-3.5" />
            <span>Attendance & Time</span>
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-2 text-xs font-medium cursor-pointer">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Salary & Hike History</span>
          </TabsTrigger>
        </TabsList>

        {/* ============ TAB 1: BREAKDOWN & PAYSLIP ============ */}
        <TabsContent value="breakdown" className="space-y-6 pt-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Earnings Card */}
            <Card className="bg-card border-border/70 shadow-xs">
              <CardHeader className="pb-3 border-b border-border/40">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-bold flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-500" />
                    Earnings Breakdown
                  </CardTitle>
                  <Badge variant="outline" className="text-xs font-normal">
                    Credited
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="pt-4 space-y-3">
                <div className="flex justify-between items-center py-1.5 border-b border-border/30 text-sm">
                  <span className="text-muted-foreground">{isIntern ? 'Monthly Stipend' : 'Monthly Base Salary'}</span>
                  <span className="font-semibold text-foreground">
                    ₹{monthlySalary.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1.5 border-b border-border/30 text-sm">
                  <span className="text-muted-foreground">Overtime Compensation</span>
                  <span className="font-semibold text-emerald-500">
                    ₹{(payroll?.overtimePay || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2 text-sm font-bold">
                  <span className="text-foreground">Total Gross Pay</span>
                  <span className="text-foreground">
                    ₹{grossPay.toFixed(2)}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Deductions Card */}
            <Card className="bg-card border-border/70 shadow-xs">
              <CardHeader className="pb-3 border-b border-border/40">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-bold flex items-center gap-2">
                    <TrendingDown className="w-4 h-4 text-rose-500" />
                    Deductions Breakdown
                  </CardTitle>
                  <Badge variant="outline" className="text-xs font-normal">
                    Subtracted
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="pt-4 space-y-3">
                <div className="flex justify-between items-center py-1.5 border-b border-border/30 text-sm">
                  <span className="text-muted-foreground">Unpaid Leaves / Days (&lt;4h)</span>
                  <span className={`font-semibold ${(payroll?.unpaidLeaveDeduction || 0) > 0 ? 'text-rose-500' : 'text-foreground'}`}>
                    ₹{(payroll?.unpaidLeaveDeduction || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1.5 border-b border-border/30 text-sm">
                  <span className="text-muted-foreground">Short Hours Deduction</span>
                  <span className="font-semibold text-foreground">
                    ₹{(payroll?.shortHoursDeduction || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2 text-sm font-bold">
                  <span className="text-foreground">Total Deductions</span>
                  <span className={`${totalDeductions > 0 ? 'text-rose-500' : 'text-foreground'}`}>
                    ₹{totalDeductions.toFixed(2)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Net Pay Callout */}
          <div className="p-5 rounded-2xl border border-border/70 bg-card/60 dark:bg-zinc-950/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
            <div>
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Summary Calculation
              </div>
              <div className="text-sm text-foreground mt-0.5">
                Gross Pay (₹{grossPay.toFixed(2)}) − Deductions (₹{totalDeductions.toFixed(2)}) =
                <span className="font-bold text-emerald-500 ml-1.5">
                  ₹{netPayable.toFixed(2)} Net Disbursable
                </span>
              </div>
            </div>
            <Button
              onClick={handleDownloadPayslip}
              disabled={loading || isGeneratingPdf}
              className="bg-foreground text-background hover:bg-foreground/90 font-medium text-xs rounded-xl h-9 px-4 gap-2 cursor-pointer shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Download Official Payslip (PDF)
            </Button>
          </div>
        </TabsContent>

        {/* ============ TAB 2: TIME & ATTENDANCE ============ */}
        <TabsContent value="attendance" className="space-y-6 pt-4">
          <Card className="bg-card border-border/70 shadow-xs">
            <CardHeader className="pb-3 border-b border-border/40">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-500" />
                Time & Attendance Accounting for {MONTHS[month - 1]} {year}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                  <div className="text-xs text-muted-foreground">Standard Expected Hours</div>
                  <div className="text-lg font-bold text-foreground mt-1">{standardExpectedHours} hrs</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{payroll?.reconciliation?.divisorDays || dynamicDivisor} days × {dailyBasisHours} hours basis</div>
                </div>

                <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                  <div className="text-xs text-muted-foreground">Actual Worked Hours</div>
                  <div className="text-lg font-bold text-foreground mt-1">{payroll?.actualWorkedHours || 0} hrs</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">From approved EOD reports</div>
                </div>

                <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                  <div className="text-xs text-muted-foreground">Comp-Off Hours Earned</div>
                  <div className="text-lg font-bold text-emerald-500 mt-1">
                    {((payroll?.compOffMinutesEarned || 0) / 60).toFixed(1)} hrs
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Sunday / Holiday / Extra work</div>
                </div>

                <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                  <div className="text-xs text-muted-foreground">Paid Leaves Credited</div>
                  <div className="text-lg font-bold text-foreground mt-1">{payroll?.creditedLeaveHours || 0} hrs</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Approved paid leave quota</div>
                </div>

                <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                  <div className="text-xs text-muted-foreground">Paid Company Holidays</div>
                  <div className="text-lg font-bold text-foreground mt-1">{payroll?.paidHolidayHours || 0} hrs</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Official declared holidays</div>
                </div>

                <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                  <div className="text-xs text-muted-foreground">WFH Approved Hours</div>
                  <div className="text-lg font-bold text-foreground mt-1">{payroll?.wfhHours || 0} hrs</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Remote work hours logged</div>
                </div>

                <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                  <div className="text-xs text-muted-foreground">{isPartTime ? 'Full Days (4h–6h+)' : 'Full Days (8h+)'}</div>
                  <div className="text-lg font-bold text-emerald-500 mt-1">{payroll?.daysFullDay ?? 0} days</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">100% daily pay credited</div>
                </div>

                {!isPartTime && (
                  <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                    <div className="text-xs text-muted-foreground">Half Days (4h – 7h59m)</div>
                    <div className="text-lg font-bold text-amber-500 mt-1">{payroll?.daysHalfDay || 0} days</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">50% daily pay proration</div>
                  </div>
                )}

                <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                  <div className="text-xs text-muted-foreground">Unpaid Leaves / Days (&lt;4h)</div>
                  <div className="text-lg font-bold text-rose-500 mt-1">{payroll?.daysUnpaidLeaveEod || 0} days</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Subtracted from payroll</div>
                </div>

                <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                  <div className="text-xs text-muted-foreground">Absent Days (Unexcused)</div>
                  <div className="text-lg font-bold text-rose-500 mt-1">{payroll?.daysAbsent ?? 0} days</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Missed working days deducted</div>
                </div>

                <div className="p-3.5 rounded-xl border border-border/40 bg-card/40">
                  <div className="text-xs text-muted-foreground">Unpaid Leave Hours</div>
                  <div className="text-lg font-bold text-rose-500 mt-1">{payroll?.unpaidLeaveHours || 0} hrs</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Non-payable time</div>
                </div>
              </div>

              {/* Date-wise Breakdown Table */}
              {payroll?.dailyBreakdown && payroll.dailyBreakdown.length > 0 && (
                <div className="mt-6 space-y-3">
                  <div className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center justify-between">
                    <span>Date-Wise Attendance & Salary Accounting</span>
                    <span className="text-[11px] text-muted-foreground font-normal">
                      {payroll.dailyBreakdown.length} Days Evaluated
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-[360px] overflow-y-auto border border-border/60 rounded-xl bg-card">
                    <table className="w-full min-w-[760px] text-xs border-collapse">
                      <thead className="bg-muted sticky top-0 z-10 border-b border-border text-muted-foreground font-semibold shadow-xs">
                        <tr>
                          <th className="py-2.5 px-3 text-left whitespace-nowrap">Date</th>
                          <th className="py-2.5 px-2 text-left whitespace-nowrap">Day</th>
                          <th className="py-2.5 px-3 text-left whitespace-nowrap">Activity / Classification</th>
                          <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Logged</th>
                          <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Payable</th>
                          <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Pay Frac</th>
                          <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Credit (₹)</th>
                          <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Deduct (₹)</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Comp-Off</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {payroll.dailyBreakdown.map(d => (
                          <tr key={d.date} className="hover:bg-muted/20">
                            <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">{formatDate(d.date)}</td>
                            <td className="py-2 px-2 text-muted-foreground whitespace-nowrap">{d.dayOfWeek}</td>
                            <td className="py-2 px-3 max-w-[260px]">
                              <span className="font-medium text-foreground block truncate">{d.activity}</span>
                              {d.notes && <span className="text-[10px] text-muted-foreground block truncate" title={d.notes}>{d.notes}</span>}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono whitespace-nowrap">{d.officeHoursLogged > 0 ? `${d.officeHoursLogged}h` : '-'}</td>
                            <td className="py-2 px-2.5 text-right font-mono whitespace-nowrap">{d.payableWorkedHours > 0 ? `${d.payableWorkedHours}h` : '-'}</td>
                            <td className="py-2 px-2.5 text-right font-mono font-medium whitespace-nowrap">
                              {d.payableFraction > 0 ? (
                                <span className="text-emerald-500">{d.payableFraction}</span>
                              ) : (
                                <span className="text-muted-foreground">0</span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono text-emerald-500 font-medium whitespace-nowrap">
                              {d.salaryCredit > 0 ? `₹${d.salaryCredit.toFixed(2)}` : '-'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono text-rose-500 font-medium whitespace-nowrap">
                              {d.deductionAmount > 0 ? `-₹${d.deductionAmount.toFixed(2)}` : '-'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono whitespace-nowrap">
                              {d.compOffMinutesEarned > 0 ? `${d.compOffMinutesEarned}m` : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ============ TAB 3: SALARY & HIKE HISTORY ============ */}
        <TabsContent value="history" className="space-y-6 pt-4">
          <Card className="bg-card border-border/70 shadow-xs">
            <CardHeader className="pb-3 border-b border-border/40">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-bold flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-foreground" />
                    Salary Structure & Revisions Timeline
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Read-only record of compensation history and salary increments
                  </p>
                </div>
                <Badge variant="outline" className="text-xs font-normal">
                  Read Only
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-5 space-y-6">
              {/* Current Package Overview */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl border border-border/40 bg-card/50">
                <div>
                  <div className="text-xs text-muted-foreground">Current Annual Package (CTC)</div>
                  <div className="text-xl font-bold text-foreground mt-1">
                    ₹{Number(basePackage).toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{isIntern ? 'Monthly Stipend' : 'Monthly Basic Compensation'}</div>
                  <div className="text-xl font-bold text-foreground mt-1">
                    ₹{Number(monthlySalary).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Date of Joining</div>
                  <div className="text-xl font-bold text-foreground mt-1">
                    {formatDateReadable(employeeInfo?.joining_date, '—')}
                  </div>
                </div>
              </div>

              {/* History Table */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                  Historical Increment Log
                </h4>
                {historyLoading ? (
                  <div className="py-8 flex justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                  </div>
                ) : salaryHistory.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground border border-dashed border-border/50 rounded-xl bg-card/20">
                    No past salary increments recorded yet. Initial joining package is active.
                  </div>
                ) : (
                  <div className="rounded-xl border border-border overflow-hidden">
                    <table className="w-full text-sm text-left">
                      <thead className="text-xs bg-muted/60 text-muted-foreground">
                        <tr>
                          <th className="px-4 py-3">Effective Date</th>
                          <th className="px-4 py-3 text-right">Previous Monthly (₹)</th>
                          <th className="px-4 py-3 text-right">New Monthly (₹)</th>
                          <th className="px-4 py-3 text-right">Hike (%)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {salaryHistory.map((item: any) => (
                          <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                            <td className="px-4 py-3 font-medium text-foreground">
                              {formatDateReadable(item.effective_date, '—')}
                            </td>
                            <td className="px-4 py-3 text-right text-muted-foreground">
                              ₹{Number(item.previous_salary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-foreground">
                              ₹{Number(item.new_salary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-emerald-500">
                              +{Number(item.increment_percentage || 0).toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
