"use client"

import { useState } from "react"
import { Download, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { MonthYearPicker, getCurrentMonthYearIST, type MonthYearValue } from "@/components/common/MonthYearPicker"
import { getEmployeeAttendance } from "@/lib/actions/attendance"
import {
  buildMonthlyEodReportData,
  generateMonthlyEodPdf,
  type AttendancePdfEmployee,
} from "@/lib/utils/attendance-eod-pdf"

interface EodMonthlyPdfDownloadProps {
  employeeId: string
  employee: AttendancePdfEmployee
}

export function EodMonthlyPdfDownload({ employeeId, employee }: EodMonthlyPdfDownloadProps) {
  const [selectedPeriod, setSelectedPeriod] = useState<MonthYearValue>(() => getCurrentMonthYearIST())
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)

  const handleDownloadMonthlyPdf = async () => {
    if (!employeeId) {
      toast.error("Employee details are unavailable.")
      return
    }

    setIsGeneratingPdf(true)
    try {
      const attendance = await getEmployeeAttendance(
        employeeId,
        selectedPeriod.month,
        selectedPeriod.year
      )
      const reportData = buildMonthlyEodReportData({
        employee,
        attendance,
        month: selectedPeriod.month,
        year: selectedPeriod.year,
      })
      const fileName = await generateMonthlyEodPdf(reportData)
      toast.success(`Downloaded ${fileName}`)
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate monthly EOD PDF.")
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  return (
    <div className="flex items-center gap-2 shrink-0">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleDownloadMonthlyPdf}
        disabled={isGeneratingPdf}
        aria-label="Download Monthly EOD & Worked Hours PDF"
        title="Download Monthly EOD & Worked Hours PDF"
        className="h-10 px-3 gap-1.5 text-xs font-medium rounded-xl border-border/80 bg-muted/40 dark:bg-[#141416] hover:bg-muted/60 dark:hover:bg-[#1a1a1d] text-foreground cursor-pointer shadow-xs shrink-0"
      >
        {isGeneratingPdf ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Download className="h-3.5 w-3.5" />
        )}
        <span className="hidden sm:inline">Download PDF</span>
      </Button>
      <MonthYearPicker
        value={selectedPeriod}
        onChange={setSelectedPeriod}
      />
    </div>
  )
}
