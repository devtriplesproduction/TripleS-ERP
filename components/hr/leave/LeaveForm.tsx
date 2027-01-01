"use client"

import React, { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Calendar, Clock, FileText, UploadCloud, Info } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DatePicker } from "@/components/ui/date-picker"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { createClient } from "@/lib/supabase/client"
import { toast } from "sonner"
import { formatHoursMinutes, getWorkPolicy } from "@/lib/utils/time"
import { getTodayIST } from "@/lib/utils/date"
import { cn } from "@/lib/utils"

import { submitLeaveAction } from "@/actions/leave.actions"
import { uploadLeaveCertificateAction } from "@/lib/actions/secure-uploads"
import { validateClientFile } from "@/lib/security/file-upload-constants"

export function LeaveForm({ 
  onCancel, 
  currentEmployeeId, 
  employmentType = null,
  onSuccess, 
  initialStatus = "Pending HR", 
  compOffBalance = 0,
  initialRequestType = "LEAVE",
  initialLeaveType = "Casual Leave"
}: { 
  onCancel: () => void, 
  currentEmployeeId: string, 
  employmentType?: string | null,
  onSuccess: (leave: any) => void, 
  initialStatus?: string, 
  compOffBalance?: number,
  initialRequestType?: string,
  initialLeaveType?: string
}) {
  const workPolicy = getWorkPolicy(employmentType)
  const halfDayCompOffHours = workPolicy.compOffDayHours / 2
  const minCompOffRequired = workPolicy.halfDaySupported ? halfDayCompOffHours : workPolicy.compOffDayHours
  const canUseCompOff = compOffBalance >= minCompOffRequired
  const hasFullDayCompOff = compOffBalance >= workPolicy.compOffDayHours
  const [requestType, setRequestType] = useState(initialRequestType)
  const [leaveType, setLeaveType] = useState(initialLeaveType)
  const [duration, setDuration] = useState("Full Day")
  const [startDate, setStartDate] = useState<string>(() => getTodayIST())
  const [endDate, setEndDate] = useState<string>("")
  const [reason, setReason] = useState<string>("")
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const supabase = createClient()

  const compOffHalfDayOnly =
    requestType === 'LEAVE' &&
    leaveType === 'Compensatory Off' &&
    workPolicy.halfDaySupported &&
    !hasFullDayCompOff

  // Enforce Full Day duration for employment types without half-day support (e.g., Part Time)
  useEffect(() => {
    if (!workPolicy.halfDaySupported && duration !== "Full Day") {
      setDuration("Full Day")
    } else if (compOffHalfDayOnly && duration !== "Half Day") {
      setDuration("Half Day")
    }
  }, [workPolicy.halfDaySupported, compOffHalfDayOnly, duration])

  // Clear unsaved file if switching away from Sick Leave or if switching to WFH
  useEffect(() => {
    if (requestType !== 'LEAVE' || leaveType !== 'Sick Leave') {
      setFile(null)
    }
  }, [requestType, leaveType])

  const handleRequestTypeChange = (val: string | null) => {
    if (!val) return
    setRequestType(val)
    if (val !== 'LEAVE' || leaveType !== 'Sick Leave') {
      setFile(null)
    }
  }

  const handleLeaveTypeChange = (val: string | null) => {
    if (!val) return
    setLeaveType(val)
    if (val !== 'Sick Leave') {
      setFile(null)
    }
    if (val === 'Compensatory Off' && workPolicy.halfDaySupported && !hasFullDayCompOff) {
      setDuration('Half Day')
      if (startDate && !endDate) {
        setEndDate(startDate)
      }
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0] || null
    if (!selectedFile) {
      setFile(null)
      return
    }

    const check = validateClientFile(selectedFile, {
      profile: 'DOCUMENT',
      allowedExtensions: ['.pdf', '.jpg', '.jpeg', '.png'],
      maxSizeBytes: 3 * 1024 * 1024,
    })
    if (!check.valid) {
      toast.error(check.error)
      e.target.value = ""
      setFile(null)
      return
    }

    setFile(selectedFile)
  }

  const handleSubmit = async () => {
    if (!startDate || !endDate || !reason) {
      toast.error("Please fill all required fields")
      return
    }
    if (!currentEmployeeId) {
      toast.error("User context missing")
      return
    }

    if (requestType === 'LEAVE' && leaveType === 'Compensatory Off') {
      if (duration === 'Half Day' && startDate !== endDate) {
        toast.error("Half Day Compensatory Off must be for a single date (Start Date and End Date must match).");
        return;
      }

      const sDate = new Date(startDate);
      const eDate = new Date(endDate);
      const diffTime = Math.abs(eDate.getTime() - sDate.getTime());
      let diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      
      if (workPolicy.halfDaySupported && duration === 'Half Day') {
        diffDays = 0.5;
      }
      
      const requiredHours = diffDays * workPolicy.compOffDayHours;
      if (compOffBalance < requiredHours) {
        toast.error(`Insufficient Comp Off balance. Required: ${requiredHours}h (${diffDays} day${diffDays > 1 ? 's' : ''}), Available: ${formatHoursMinutes(compOffBalance)}.`);
        return;
      }
    }

    setLoading(true)
    let fileUrl = null

    // Only upload medical certificate when request is Sick Leave and a file was provided
    if (requestType === 'LEAVE' && leaveType === 'Sick Leave' && file) {
      const certFd = new FormData()
      certFd.append('file', file)
      certFd.append('employee_id', currentEmployeeId)
      const uploadRes = await uploadLeaveCertificateAction(certFd)

      if (!uploadRes.success) {
        toast.error(uploadRes.error || "Document upload failed. Proceeding without it.")
      } else {
        fileUrl = uploadRes.url || null
      }
    }

    const newLeave = {
      employee_id: currentEmployeeId,
      request_type: requestType,
      leave_type: requestType === 'WFH' ? null : leaveType,
      start_date: startDate,
      end_date: endDate,
      is_half_day: duration === "Half Day",
      reason,
      status: initialStatus,
      medical_certificate_url: (requestType === 'LEAVE' && leaveType === 'Sick Leave') ? fileUrl : null
    }

    const res = await submitLeaveAction(newLeave)
    setLoading(false)

    if (!res.success) {
      toast.error(res.error || "Failed to submit leave application")
    } else {
      toast.success(requestType === 'WFH' ? "WFH request submitted successfully" : "Leave application submitted successfully")
      onSuccess(res.data)
    }
  }
  
  return (
    <div className="bg-card border border-border p-4 sm:p-6 rounded-xl flex flex-col gap-5 sm:gap-6 animate-in fade-in zoom-in-95 duration-200 w-full min-w-0">
      <div className="flex items-center gap-3 sm:gap-4">
        <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-background border border-border flex items-center justify-center shrink-0">
          <Calendar className="w-5 h-5 sm:w-6 sm:h-6 text-foreground" />
        </div>
        <div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">New Request</h2>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">Submit a leave or work from home request.</p>
        </div>
      </div>

      <div className="space-y-4 sm:space-y-5">
        {/* Request Type and Leave Type in one horizontal row */}
        <div className={cn("grid gap-2.5 sm:gap-5", requestType === 'LEAVE' ? "grid-cols-2" : "grid-cols-1")}>
          <div className="space-y-2 min-w-0">
            <Label className="flex items-center gap-2 text-xs sm:text-sm font-medium text-foreground">
              <FileText className="w-4 h-4 text-muted-foreground shrink-0" /> Request Type
            </Label>
            <Select value={requestType} onValueChange={handleRequestTypeChange}>
              <SelectTrigger className="w-full bg-background border-border h-10 text-xs sm:text-sm">
                <SelectValue placeholder="Select Request Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="LEAVE">Leave Request</SelectItem>
                <SelectItem value="WFH">Work From Home (WFH)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {requestType === 'LEAVE' && (
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-xs sm:text-sm font-medium text-foreground">
                <FileText className="w-4 h-4 text-muted-foreground shrink-0" /> Leave Type
              </Label>
              <Select value={leaveType} onValueChange={handleLeaveTypeChange}>
                <SelectTrigger className="w-full bg-background border-border h-10 text-xs sm:text-sm">
                  <SelectValue placeholder="Select Leave Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Casual Leave">Casual Leave</SelectItem>
                  <SelectItem value="Sick Leave">Sick Leave</SelectItem>
                  {canUseCompOff && (
                    <SelectItem value="Compensatory Off">
                      Compensatory Off ({formatHoursMinutes(compOffBalance)} •{' '}
                      {hasFullDayCompOff
                        ? `${Math.floor(compOffBalance / workPolicy.compOffDayHours)} ${Math.floor(compOffBalance / workPolicy.compOffDayHours) === 1 ? 'day' : 'days'} available`
                        : 'Half Day available'})
                    </SelectItem>
                  )}
                  <SelectItem value="Unpaid Leave">Unpaid Leave</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Dynamic Duration Label Based on Request Type */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2 text-xs sm:text-sm font-medium text-foreground">
            <Clock className="w-4 h-4 text-muted-foreground shrink-0" /> {requestType === 'WFH' ? 'WFH Duration' : 'Leave Duration'}
          </Label>
          <Select
            value={workPolicy.halfDaySupported ? (compOffHalfDayOnly ? "Half Day" : duration) : "Full Day"}
            onValueChange={(val) => val && setDuration(val)}
          >
            <SelectTrigger className="w-full bg-background border-border h-10 text-xs sm:text-sm">
              <SelectValue placeholder="Select Duration" />
            </SelectTrigger>
            <SelectContent>
              {!compOffHalfDayOnly && (
                <SelectItem value="Full Day">Full Day{workPolicy.isPartTime ? ` (${workPolicy.standardHours}h)` : ''}</SelectItem>
              )}
              {workPolicy.halfDaySupported && (
                <SelectItem value="Half Day">Half Day{requestType === 'LEAVE' && leaveType === 'Compensatory Off' ? ` (${halfDayCompOffHours}h)` : ''}</SelectItem>
              )}
            </SelectContent>
          </Select>
          {compOffHalfDayOnly && (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 text-amber-500" />
              Your current Comp-Off balance ({formatHoursMinutes(compOffBalance)}) covers Half Day ({halfDayCompOffHours}h required; {workPolicy.compOffDayHours}h needed for Full Day).
            </p>
          )}
          {!workPolicy.halfDaySupported && (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 text-violet-500" />
              Half-day leave/WFH is disabled for Part Time employees (Full Day = {workPolicy.standardHours}h).
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
          <div className="space-y-2 min-w-0">
            <Label className="flex items-center gap-2 text-xs sm:text-sm font-medium text-foreground">
              <Calendar className="w-4 h-4 text-muted-foreground shrink-0" /> Start Date
            </Label>
            <DatePicker 
              value={startDate}
              onChange={setStartDate}
              displayFormat="DD MMM YYYY"
              placeholder="Select Date" 
              iconLeft 
              showChevron 
              className="h-10 bg-background" 
            />
          </div>
          <div className="space-y-2 min-w-0">
            <Label className="flex items-center gap-2 text-xs sm:text-sm font-medium text-foreground">
              <Calendar className="w-4 h-4 text-muted-foreground shrink-0" /> End Date
            </Label>
            <DatePicker 
              value={endDate}
              onChange={setEndDate}
              placeholder="Select Date" 
              iconLeft 
              showChevron 
              className="h-10 bg-background" 
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label className="flex items-center gap-2 text-xs sm:text-sm font-medium text-foreground">
            <FileText className="w-4 h-4 text-muted-foreground shrink-0" /> Reason
          </Label>
          <Textarea 
            className="w-full min-h-[84px] sm:min-h-[90px] p-3 text-xs sm:text-sm rounded-lg bg-background border border-border text-foreground resize-y"
            placeholder={requestType === 'WFH' ? 'Reason for WFH...' : 'Reason for leave...'}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        {/* Show Medical Certificate ONLY for Sick Leave */}
        {requestType === "LEAVE" && leaveType === "Sick Leave" && (
          <div className="space-y-2 border border-border rounded-xl p-3 sm:p-4">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-foreground mb-3">
              <span className="flex items-center justify-center w-5 h-5 rounded-full border border-muted-foreground/50 text-[10px]">!</span>
              Medical Certificate <span className="text-muted-foreground font-normal text-xs">(Optional at time of application)</span>
            </div>
            
            <div className="relative border border-dashed border-border/60 rounded-lg p-6 sm:p-8 flex flex-col items-center justify-center text-center hover:bg-muted/20 transition-colors cursor-pointer group">
              <input 
                type="file" 
                accept=".pdf,.jpg,.png" 
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" 
                onChange={handleFileChange} 
              />
              <UploadCloud className="w-7 h-7 sm:w-8 sm:h-8 text-muted-foreground mb-2 group-hover:text-foreground transition-colors" />
              <p className="text-xs sm:text-sm font-medium text-foreground">
                {file ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="text-emerald-500 font-medium">{file.name}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setFile(null)
                      }}
                      className="text-xs text-muted-foreground hover:text-rose-500 underline ml-1 cursor-pointer"
                    >
                      Remove
                    </button>
                  </span>
                ) : (
                  <>Click to upload <span className="text-muted-foreground font-normal">or drag and drop</span></>
                )}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">PDF, JPG, PNG up to 3MB</p>
            </div>
            
            <div className="flex items-center gap-1.5 mt-2 text-[11px] text-muted-foreground">
              <Info className="w-3.5 h-3.5 shrink-0" />
              Sick leave is unpaid until a certificate is verified
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-border mt-2">
        <Button variant="outline" className="w-full sm:w-auto h-10 text-xs sm:text-sm bg-transparent border-border text-foreground hover:bg-muted" onClick={onCancel} disabled={loading}>
          Cancel
        </Button>
        <Button className="w-full sm:w-auto h-10 text-xs sm:text-sm bg-foreground text-background hover:bg-foreground/90 font-semibold" onClick={handleSubmit} disabled={loading} isLoading={loading}>
          <span className="sm:hidden">Submit</span>
          <span className="hidden sm:inline">Submit Application</span>
        </Button>
      </div>
    </div>
  )
}
