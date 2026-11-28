'use client'

import React, { useState, useEffect, useRef } from "react"
import { useForm, Controller, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  User, UserPlus, Loader2, Camera, FileText, Trash2, CalendarIcon, CheckCircle2, Circle, Eye,
  Save, X, MapPin, Phone, Mail, Lock, Copy, Edit2, UploadCloud
} from "lucide-react"
import { cn } from "@/lib/utils"

import { useToast } from "@/hooks/use-toast"
import { onboardSchema, type OnboardFormData, STEP_1_FIELDS, STEP_2_FIELDS, validatePhone } from "@/lib/validations/onboard"
import { sanitizePhoneInput, getPhoneDigitBadge } from "@/lib/validations/client"
import { DEPARTMENTS, DIVISIONS, DESIGNATIONS, ROLES, HOD_STATUS } from "@/config/roles"
import Image from "next/image"
import { onboardEmployeeAction, uploadEmployeeFileAction } from "@/lib/actions/onboarding"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DatePicker } from "@/components/ui/date-picker"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { PageHeader } from "@/components/PageHeader"
import { format } from "date-fns"
import { useRouter } from "next/navigation"
import { jsPDF } from "jspdf"
import html2canvas from "html2canvas"
import { PDFDocument } from "pdf-lib"
import { calculateMonthlyBasicSalary } from "@/lib/utils/salary"

const formatExperience = (type?: string, years?: string | number, months?: string | number) => {
  if (type === 'Fresher' || !type) return 'Fresher';
  const y = parseInt(String(years)) || 0;
  const m = parseInt(String(months)) || 0;
  if (y === 0 && m === 0) return 'Fresher';
  const parts = [];
  if (y > 0) parts.push(`${y} Year${y > 1 ? 's' : ''}`);
  if (m > 0) parts.push(`${m} Month${m > 1 ? 's' : ''}`);
  return parts.join(' ');
}

const DB_NAME = 'triples-erp-draft-db'
const STORE_NAME = 'onboarding-draft-files'

const saveFilesToIDB = (avatarDataURL: string, avatarFile: File | null, files: any[]) => {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = (e: any) => {
      const db = e.target.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = (e: any) => {
      const db = e.target.result
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)

      const fileData = files.map(f => ({
        id: f.id,
        name: f.name,
        size: f.size,
        type: f.file?.type,
        file: f.file
      }))

      store.put({ avatarDataURL, avatarFile, fileData }, 'draft-data')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    }
    request.onerror = () => reject(request.error)
  })
}

const loadFilesFromIDB = () => {
  return new Promise<any>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = (e: any) => {
      const db = e.target.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = (e: any) => {
      const db = e.target.result
      if (!db.objectStoreNames.contains(STORE_NAME)) return resolve(null)
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const getReq = store.get('draft-data')
      getReq.onsuccess = () => resolve(getReq.result)
      getReq.onerror = () => reject(getReq.error)
    }
    request.onerror = () => reject(request.error)
  })
}

const clearFilesFromIDB = () => {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onsuccess = (e: any) => {
      const db = e.target.result
      if (db.objectStoreNames.contains(STORE_NAME)) {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).delete('draft-data')
        tx.oncomplete = () => resolve()
      } else {
        resolve()
      }
    }
  })
}

interface OnboardFormProps {
  onSuccess?: () => void
  onClose?: () => void
}

interface UploadedFile {
  id: string
  name: string
  label: string
  size: number
  uploaded_at: string
  url: string
  file?: File
  blobUrl?: string
}

// Constants imported from @/config/roles

const STEPS = [
  { id: 1, title: 'Personal', subtitle: 'Basic information' },
  { id: 2, title: 'Professional', subtitle: 'Job details' },
  { id: 3, title: 'Documents', subtitle: 'Upload documents' },
  { id: 4, title: 'Review', subtitle: 'Review & create' }
]

function EditableFileItem({ 
  f, 
  onDelete, 
  onRename 
}: { 
  f: UploadedFile, 
  onDelete: () => void, 
  onRename: (newName: string) => void 
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editValue, setEditValue] = useState("")
  const { toast } = useToast()

  const extension = f.name.includes('.') ? f.name.substring(f.name.lastIndexOf('.')) : ''
  const nameWithoutExt = f.name.includes('.') ? f.name.substring(0, f.name.lastIndexOf('.')) : f.name

  useEffect(() => {
    if (isEditing) {
      setEditValue(nameWithoutExt)
    }
  }, [isEditing, nameWithoutExt])

  const handleSave = () => {
    const trimmed = editValue.trim()
    if (!trimmed) {
      toast({ title: "Invalid Filename", description: "Filename cannot be empty.", variant: "destructive" })
      return // keep edit mode active
    }
    onRename(trimmed + extension)
    setIsEditing(false)
    toast({ title: "Filename Updated", description: "The document has been renamed successfully." })
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSave()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setIsEditing(false)
      setEditValue(nameWithoutExt)
    }
  }

  return (
    <div className="p-3 border border-border rounded-lg flex justify-between items-center bg-card">
      <div className="flex items-center gap-3 overflow-hidden flex-1">
        <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
        <div className="min-w-0 flex-1">
          {isEditing ? (
            <input 
              autoFocus
              type="text" 
              value={editValue} 
              onChange={e => setEditValue(e.target.value)}
              onKeyDown={handleKeyDown}
              className="h-7 text-sm px-2 w-full font-medium rounded-md border border-border bg-background text-foreground outline-none focus:outline-none focus:border-border transition-colors"
            />
          ) : (
            <p className="text-sm font-medium text-foreground truncate">{nameWithoutExt}</p>
          )}
          <p className="text-xs text-muted-foreground mt-0.5">{(f.size / 1024).toFixed(1)} KB</p>
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0 ml-3">
        {isEditing ? (
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-primary hover:text-primary hover:bg-primary/10" onClick={handleSave} title="Save">
            <Save className="w-4 h-4" />
          </Button>
        ) : (
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => setIsEditing(true)} title="Edit">
            <Edit2 className="w-4 h-4" />
          </Button>
        )}
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={onDelete} title="Delete">
          <Trash2 className="w-4 h-4" />
        </Button>
      </div>
    </div>
  )
}

export function OnboardWizard({ onSuccess, onClose }: OnboardFormProps) {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [step, setStep] = useState(1)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)
  const [highestStep, setHighestStep] = useState(1)
  const [generatedCredentials, setGeneratedCredentials] = useState<{ employee_id: string; temp_password: string; work_email: string } | null>(null)

  const [selectedAvatar, setSelectedAvatar] = useState<string>("")
  const [selectedAvatarFile, setSelectedAvatarFile] = useState<File | null>(null)
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([])
  const [isDraggingDocs, setIsDraggingDocs] = useState(false)
  const dragDocsCounter = useRef(0)

  const { toast } = useToast()

  const {
    register, handleSubmit, setValue, trigger, control, getValues, reset, setFocus, watch,
    formState: { errors }
  } = useForm<OnboardFormData>({
    resolver: zodResolver(onboardSchema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      first_name: "", last_name: "", dob: "", phone_number: "+91 ", personal_email: "", address: "",
      emergency_name: "", emergency_relationship: "", emergency_phone: "",
      department: "", division: "", designation: "", employment_type: "Full Time", employment_status: "Active", reporting_manager: "",
      role: "Employee", is_hod: false,
      salary: undefined, basic_salary: undefined, stipend: undefined, experience_type: "Fresher", experience_years: "0", experience_months: "0", joining_date: new Date().toISOString().split('T')[0],
      email: "", employee_id_number: "", password: "", confirm_password: ""
    }
  })

  const draftLoaded = useRef(false)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true)
    if (!draftLoaded.current) {
      const savedDraft = localStorage.getItem('onboarding_draft')
      if (savedDraft) {
        try {
          const parsed = JSON.parse(savedDraft)
          reset(parsed)

          // Load files from IDB
          loadFilesFromIDB().then((res) => {
            if (res) {
              if (res.avatarDataURL) setSelectedAvatar(res.avatarDataURL)
              if (res.avatarFile) setSelectedAvatarFile(res.avatarFile)
              if (res.fileData && res.fileData.length > 0) {
                setUploadedFiles(res.fileData.map((f: any) => ({
                  id: f.id,
                  name: f.name,
                  label: f.name,
                  size: f.size,
                  uploaded_at: new Date().toISOString(),
                  url: '',
                  file: f.file
                })))
              }
            }
          })

          toast({ title: "Draft Loaded", description: "Your unsaved progress and files have been restored." })
        } catch {
          // Ignore error
        }
      }
      draftLoaded.current = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const saveAsDraft = async () => {
    const data = getValues()
    localStorage.setItem('onboarding_draft', JSON.stringify(data))
    try {
      await saveFilesToIDB(selectedAvatar, selectedAvatarFile, uploadedFiles)
      toast({ title: "Draft Saved", description: "Your progress and files have been saved locally." })
    } catch (e) {
      console.error(e)
      toast({ title: "Draft Saved Partially", description: "Progress saved, but files could not be cached locally.", variant: "destructive" })
    }
  }

  const firstName = useWatch({ control, name: "first_name" })
  const lastName = useWatch({ control, name: "last_name" })
  const watchedDepartment = useWatch({ control, name: "department" })
  const watchedDivision = useWatch({ control, name: "division" })
  const watchedEmployeeId = useWatch({ control, name: "employee_id_number" })
  const watchedEmail = useWatch({ control, name: "email" })
  const watchedPassword = useWatch({ control, name: "password" })
  const watchedEmploymentType = useWatch({ control, name: "employment_type" })
  const watchedEmploymentStatus = useWatch({ control, name: "employment_status" })
  const watchedJoiningDate = useWatch({ control, name: "joining_date" })
  const watchedProbationEndDate = useWatch({ control, name: "probation_end_date" })
  const watchedExperienceType = useWatch({ control, name: "experience_type" })

  useEffect(() => {
    if (firstName && lastName) {
      const email = `${firstName.toLowerCase().trim()}.${lastName.toLowerCase().trim()}@tsp.com`
      setValue("email", email, { shouldValidate: true })
    }
  }, [firstName, lastName, setValue])

  // Employee ID and password are now auto-generated server-side
  // No need for client-side generation

  useEffect(() => {
    if (watchedEmploymentType !== 'Full Time' && watchedEmploymentStatus === 'Probation') {
      setValue('employment_status', 'Active', { shouldValidate: true })
      toast({ title: 'Status Reset', description: 'Probation is only available for Full Time employees.', variant: 'destructive' })
    }

    if (watchedEmploymentStatus === 'Probation') {
      setValue('probation_period', '3 Months', { shouldValidate: true })
      if (watchedJoiningDate) {
        setValue('probation_start_date', watchedJoiningDate, { shouldValidate: true })
        const end = new Date(watchedJoiningDate)
        end.setMonth(end.getMonth() + 3)
        setValue('probation_end_date', end.toISOString().split('T')[0], { shouldValidate: true })
      }
    } else {
      setValue('probation_period', '')
      setValue('probation_start_date', '')
      setValue('probation_end_date', '')
    }
  }, [watchedEmploymentType, watchedEmploymentStatus, watchedJoiningDate, setValue, toast])

  const nextStep = async () => {
    let fields: (keyof OnboardFormData)[] = []
    if (step === 1) {
      fields = STEP_1_FIELDS
    }
    else if (step === 2) {
      fields = STEP_2_FIELDS
    }
    else if (step === 3) {
      setStep(4)
      setHighestStep(prev => Math.max(prev, 4))
      return
    }

    const isValid = await trigger(fields, { shouldFocus: true })
    if (isValid) {
      setStep(step + 1)
      setHighestStep(prev => Math.max(prev, step + 1))
    }
    else {
      const firstInvalid = fields.find(f => errors[f])
      if (firstInvalid) {
        setFocus(firstInvalid)
        const el = document.getElementById(`field-${firstInvalid}`) || document.querySelector(`[name="${firstInvalid}"]`)
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
      toast({
        title: "Validation Error",
        description: "Please fill in all required fields correctly to continue.",
        variant: "destructive"
      })
    }
  }

  const prevStep = () => setStep(step - 1)

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onloadend = () => { setSelectedAvatar(reader.result as string); setSelectedAvatarFile(file) }
      reader.readAsDataURL(file)
    }
  }

  const addFiles = (files: File[]) => {
    if (!files || files.length === 0) return
    files.forEach((file: File, index: number) => {
      if (file.size > 10 * 1024 * 1024) {
        toast({ title: "File too large", description: `"${file.name}" exceeds 10MB limit.`, variant: "destructive" })
        return
      }
      const fileId = `file-${Date.now()}-${index}`
      setUploadedFiles(prev => [...prev, { id: fileId, name: file.name, label: file.name, size: file.size, uploaded_at: new Date().toISOString(), url: '', file }])
      toast({ title: "Document Added", description: `${file.name} staged.` })
    })
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return
    addFiles(Array.from(files))
    if (e.target) e.target.value = ''
  }

  const handleDocsDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragDocsCounter.current += 1
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDraggingDocs(true)
    }
  }

  const handleDocsDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragDocsCounter.current -= 1
    if (dragDocsCounter.current <= 0) {
      setIsDraggingDocs(false)
      dragDocsCounter.current = 0
    }
  }

  const handleDocsDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleDocsDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingDocs(false)
    dragDocsCounter.current = 0
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFiles(Array.from(e.dataTransfer.files))
      e.dataTransfer.clearData()
    }
  }

  const onSubmit = async (data: OnboardFormData) => {
    setIsSubmitting(true)
    const uploadedDocs: { id: string; name: string; path: string }[] = []
    let uploadedAvatarPath = ""

    try {
      if (selectedAvatarFile) {
        const formData = new FormData(); formData.append("file", selectedAvatarFile)
        const uploadRes = await uploadEmployeeFileAction(formData)
        if (uploadRes.success) {
          uploadedAvatarPath = uploadRes.path as string
        } else {
          toast({ title: "Photo Upload Failed", description: uploadRes.error as string, variant: "destructive" })
          setIsSubmitting(false)
          return
        }
      }

      for (const f of uploadedFiles) {
        if (f.file) {
          const formData = new FormData(); formData.append("file", f.file)
          const uploadRes = await uploadEmployeeFileAction(formData)
          if (uploadRes.success && uploadRes.path) {
            uploadedDocs.push({ id: f.id, name: f.name, path: uploadRes.path })
          }
        }
      }

      const phoneValidation = validatePhone(data.phone_number)
      const formattedPhone = phoneValidation.valid ? `+91 ${phoneValidation.national}` : data.phone_number

      const onboardData = {
        ...data,
        phone_number: formattedPhone,
        profile_photo: uploadedAvatarPath || undefined,
        documents: uploadedDocs,
      }

      const result = await onboardEmployeeAction(onboardData)
      if (result.success && result.data) {
        localStorage.removeItem('onboarding_draft')
        await clearFilesFromIDB()

        // Show generated credentials
        setGeneratedCredentials({
          employee_id: result.data.employee_id,
          temp_password: result.data.temp_password,
          work_email: result.data.work_email,
        })

        toast({ title: "Employee Created Successfully", description: `Employee ${result.data.employee_id} has been onboarded.` })
        if (onSuccess) onSuccess()
      } else {
        toast({ title: "Error", description: result.error as string, variant: "destructive" })
      }
    } catch (err) {
      toast({ title: "Transaction Failure", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" })
    } finally {
      setIsSubmitting(false)
    }
  }

  const generatePdf = async () => {
    const element = document.getElementById('review-section')
    if (!element) return
    setIsGeneratingPdf(true)
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

      pdf.setFontSize(16)
      pdf.setFont("helvetica", "bold")
      pdf.text("Employee Onboarding Report", 14, 20)

      let y = 30
      const checkPageBreak = (needed = 10) => {
        if (y + needed > 280) {
          pdf.addPage()
          y = 20
        }
      }

      const addSection = (title: string, data: [string, any][]) => {
        checkPageBreak(15)
        pdf.setFontSize(12)
        pdf.setFont("helvetica", "bold")
        pdf.text(title, 14, y)
        y += 8

        pdf.setFontSize(10)
        pdf.setFont("helvetica", "normal")
        data.forEach(([label, value]) => {
          checkPageBreak(6)
          pdf.setFont("helvetica", "bold")
          pdf.text(`${label}:`, 14, y)
          pdf.setFont("helvetica", "normal")
          const textVal = String(value || "-")
          const lines = pdf.splitTextToSize(textVal, 130)
          pdf.text(lines, 60, y)
          y += (lines.length * 5) + 1
        })
        y += 5
      }

      const vals = getValues()

      addSection("Generated Account Information", [
        ["Employee ID", watchedEmployeeId],
        ["Work Email", watchedEmail],
        ["Password", watchedPassword]
      ])

      addSection("Personal Information", [
        ["First Name", vals.first_name],
        ["Last Name", vals.last_name],
        ["Date of Birth", vals.dob ? format(new Date(vals.dob as string), "dd MMM yyyy") : "-"],
        ["Gender", vals.gender],
        ["Phone", vals.phone_number],
        ["Personal Email", vals.personal_email],
        ["City", vals.city],
        ["Pincode", vals.pincode],
        ["Address", vals.address],
        ["Emergency Name", vals.emergency_name],
        ["Emergency Rel.", vals.emergency_relationship],
        ["Emergency Phone", vals.emergency_phone],
      ])

      addSection("Professional Information", [
        ["Department", DEPARTMENTS.find(d => d.id === vals.department)?.name || vals.department],
        ["Division", vals.division],
        ["Designation", vals.designation],
        ["Employment Type", vals.employment_type],
        ["Status", vals.employment_status],
        ...(vals.employment_type !== 'Intern' ? [
        ] : []),
        ["Joining Date", vals.joining_date ? format(new Date(vals.joining_date as string), "dd MMM yyyy") : "-"],
        ...(vals.employment_type !== 'Intern' ? [
          ["Experience", formatExperience(vals.experience_type, vals.experience_years, vals.experience_months)] as [string, any],
        ] : []),
        ["Reporting Manager", vals.reporting_manager],
        ...(vals.employment_type === 'Intern' ? [
          ["Stipend", vals.stipend ? `Rs ${vals.stipend}` : "-"] as [string, any]
        ] : [
          ["Annual CTC", vals.salary ? `Rs ${vals.salary}` : "-"] as [string, any],
          ["Basic Salary", vals.basic_salary ? `Rs ${vals.basic_salary}` : "-"] as [string, any]
        ]),
        ...(vals.employment_status === 'Probation' ? [
          ["Probation Period", vals.probation_period] as [string, any],
          ["Probation Start", vals.probation_start_date ? format(new Date(vals.probation_start_date as string), "dd MMM yyyy") : "-"] as [string, any],
          ["Probation End", vals.probation_end_date ? format(new Date(vals.probation_end_date as string), "dd MMM yyyy") : "-"] as [string, any],
        ] : [])
      ])

      if (uploadedFiles.length > 0) {
        addSection("Uploaded Documents", uploadedFiles.map(f => [f.name, `${(f.size / 1024).toFixed(1)} KB`]))
      }

      const basePdfBytes = pdf.output('arraybuffer')
      const mergedPdf = await PDFDocument.load(basePdfBytes)

      for (const f of uploadedFiles) {
        if (!f.file) continue

        if (f.file.type === 'application/pdf') {
          try {
            const fileBuffer = await f.file.arrayBuffer()
            const uploadedPdf = await PDFDocument.load(fileBuffer)
            const copiedPages = await mergedPdf.copyPages(uploadedPdf, uploadedPdf.getPageIndices())
            copiedPages.forEach((page) => mergedPdf.addPage(page))
          } catch (e) {
            console.error('Failed to merge PDF:', e)
            toast({ title: "PDF Merge Error", description: `Could not embed ${f.name}`, variant: "destructive" })
          }
        } else if (f.file.type.startsWith('image/')) {
          try {
            const imageBuffer = await f.file.arrayBuffer()
            let image
            if (f.file.type === 'image/jpeg' || f.file.type === 'image/jpg') {
              image = await mergedPdf.embedJpg(imageBuffer)
            } else if (f.file.type === 'image/png') {
              image = await mergedPdf.embedPng(imageBuffer)
            }

            if (image) {
              const page = mergedPdf.addPage()
              const { width, height } = page.getSize()
              const imgDims = image.scaleToFit(width - 40, height - 40)
              page.drawImage(image, {
                x: 20,
                y: height - imgDims.height - 20,
                width: imgDims.width,
                height: imgDims.height,
              })
            }
          } catch (e) {
            console.error('Failed to embed image:', e)
            toast({ title: "Image Merge Error", description: `Could not embed ${f.name}`, variant: "destructive" })
          }
        }
      }

      const mergedPdfBytes = await mergedPdf.save()
      const blob = new Blob([mergedPdfBytes as any], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `Employee_Onboarding_${watchedEmployeeId || 'Report'}.pdf`
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error(err)
      toast({ title: "PDF Error", description: "Failed to generate PDF.", variant: "destructive" })
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  if (!mounted) return null

  return (
    <div className="w-full h-full flex flex-col overflow-hidden">

      {/* Top Header */}
      <PageHeader
        title="Create Employee Profile"
        subtitle="Add a new employee profile"
        icon={UserPlus}
        actions={
          <>
            <Button onClick={saveAsDraft} className="bg-foreground text-background hover:bg-foreground/90 h-8 text-xs">
              <Save className="w-4 h-4 mr-2" /> Save as Draft
            </Button>
            <Button variant="ghost" size="icon" onClick={() => onClose ? onClose() : router.push('/employees')} className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full">
              <X className="w-5 h-5" />
            </Button>
          </>
        }
      />

      {/* Step Indicator */}
      <div className="flex items-center justify-between shrink-0 mt-8">
        {STEPS.map((s, i) => (
          <React.Fragment key={s.id}>
            <div className="flex items-center gap-3">
              <div className={cn(
                "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border border-border transition-colors",
                step >= s.id
                  ? "bg-foreground text-background"
                  : "bg-transparent text-muted-foreground"
              )}>
                {step > s.id ? <CheckCircle2 className="w-4 h-4" /> : s.id}
              </div>
              <div className="hidden md:block">
                <p className={cn("text-sm font-bold", step >= s.id ? "text-foreground" : "text-muted-foreground")}>{s.title}</p>
              </div>
            </div>
            {i < STEPS.length - 1 && (
              <div className="flex-1 mx-4 lg:mx-8 h-[1px] bg-border min-w-[20px]"></div>
            )}
          </React.Fragment>
        ))}
      </div>

      <div className="flex-1 min-h-0 flex flex-col mt-6 overflow-hidden">
        {/* Left Column - Form */}
        <div className="flex-1 min-h-0 w-full flex flex-col">

          {/* Form Container */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <form onSubmit={handleSubmit(onSubmit)} className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 overflow-y-auto pr-2 pb-8 custom-scrollbar space-y-5">

                {/* Step 1: Personal */}
                {step === 1 && (
                  <>
                    <div className="flex flex-col">
                      {/* Section Header */}
                      <div className="flex items-center gap-2 mb-6">
                        <User className="w-4 h-4 text-foreground" />
                        <h3 className="text-base font-bold text-foreground">Personal Information</h3>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-4 sm:items-center">
                        {/* Photo Upload */}
                        <div className="flex-shrink-0 self-center">
                          <input type="file" id="photo" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                          <div
                            onClick={() => document.getElementById("photo")?.click()}
                            className="w-32 h-32 rounded-xl border border-dashed border-border bg-transparent flex flex-col items-center justify-center cursor-pointer hover:border-foreground transition-colors overflow-hidden group"
                          >
                            {selectedAvatar ? (
                              <Image width={160} height={160} src={selectedAvatar} alt="Avatar" className="w-full h-full object-cover" />
                            ) : (
                              <div className="flex flex-col items-center text-muted-foreground">
                                <Camera className="w-6 h-6 mb-3" />
                                <span className="text-sm font-bold text-foreground mb-1">Upload Photo</span>
                                <span className="text-[10px]">JPG, PNG (Max 5MB)</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Fields */}
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-x-2 gap-y-4">
                          <div className="flex flex-col gap-1.5" id="field-first_name">
                            <Label className="text-sm font-medium text-secondary-foreground">First Name <span className="text-destructive">*</span></Label>
                            <Input
                              {...register("first_name")}
                              placeholder="Enter first name"
                              className={cn(errors.first_name && "border-destructive focus-visible:ring-destructive")}
                            />
                            {errors.first_name && (
                              <p className="text-xs font-medium text-destructive mt-0.5">{errors.first_name.message}</p>
                            )}
                          </div>

                          <div className="flex flex-col gap-1.5" id="field-last_name">
                            <Label className="text-sm font-medium text-secondary-foreground">Last Name <span className="text-destructive">*</span></Label>
                            <Input
                              {...register("last_name")}
                              placeholder="Enter last name"
                              className={cn(errors.last_name && "border-destructive focus-visible:ring-destructive")}
                            />
                            {errors.last_name && (
                              <p className="text-xs font-medium text-destructive mt-0.5">{errors.last_name.message}</p>
                            )}
                          </div>

                          <div className="flex flex-col gap-1.5" id="field-dob">
                            <Label className="text-sm font-medium text-secondary-foreground">Date of Birth <span className="text-destructive">*</span></Label>
                            <Controller name="dob" control={control} render={({ field }) => (
                              <DatePicker
                                value={field.value}
                                onChange={(val) => {
                                  field.onChange(val)
                                  if (errors.dob) trigger("dob")
                                }}
                                placeholder="DD/MM/YYYY"
                                className={cn("h-10 w-full rounded-lg px-3 py-2 text-sm", errors.dob && "border-destructive focus-visible:ring-destructive")}
                                endMonth={new Date()}
                              />
                            )} />
                            {errors.dob && (
                              <p className="text-xs font-medium text-destructive mt-0.5">{errors.dob.message}</p>
                            )}
                          </div>

                          <div className="flex flex-col gap-1.5" id="field-gender">
                            <Label className="text-sm font-medium text-secondary-foreground">Gender <span className="text-destructive">*</span></Label>
                            <Controller name="gender" control={control} render={({ field }) => (
                              <Select
                                onValueChange={(val) => {
                                  field.onChange(val)
                                  if (errors.gender) trigger("gender")
                                }}
                                value={field.value || ""}
                              >
                                <SelectTrigger className={cn("w-full capitalize", errors.gender && "border-destructive focus:ring-destructive")}>
                                  <SelectValue placeholder="Select gender" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="male">Male</SelectItem>
                                  <SelectItem value="female">Female</SelectItem>
                                  <SelectItem value="other">Other</SelectItem>
                                </SelectContent>
                              </Select>
                            )} />
                            {errors.gender && (
                              <p className="text-xs font-medium text-destructive mt-0.5">{errors.gender.message}</p>
                            )}
                          </div>

                          <div className="flex flex-col gap-1.5" id="field-personal_email">
                            <Label className="text-sm font-medium text-secondary-foreground">Personal Email</Label>
                            <div className="relative">
                              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                              <Input
                                type="email"
                                {...register("personal_email")}
                                placeholder="example@company.com"
                                className={cn("pl-9", errors.personal_email && "border-destructive focus-visible:ring-destructive")}
                              />
                            </div>
                            {errors.personal_email && (
                              <p className="text-xs font-medium text-destructive mt-0.5">{errors.personal_email.message}</p>
                            )}
                          </div>

                          <div className="flex flex-col gap-1.5" id="field-phone_number">
                            <div className="flex items-center justify-between">
                              <Label className="text-sm font-medium text-secondary-foreground">Phone Number <span className="text-destructive">*</span></Label>
                              <span className="text-[11px] text-muted-foreground font-normal">
                                {getPhoneDigitBadge(watch("phone_number") || "")}
                              </span>
                            </div>
                            <div className="relative">
                              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                              <Input
                                value={watch("phone_number") || ""}
                                onChange={(e) => setValue("phone_number", sanitizePhoneInput(e.target.value), { shouldValidate: true })}
                                onPaste={(e) => {
                                  e.preventDefault()
                                  const pasted = e.clipboardData.getData('text')
                                  setValue("phone_number", sanitizePhoneInput(pasted), { shouldValidate: true })
                                }}
                                type="tel"
                                placeholder="+91 1234567891 or 1234567891"
                                className={cn("pl-9", errors.phone_number && "border-destructive focus-visible:ring-destructive")}
                              />
                            </div>
                            {errors.phone_number && (
                              <p className="text-xs font-medium text-destructive mt-0.5">{errors.phone_number.message}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-6 mt-6 border-t border-border">
                      <div className="flex items-center gap-2 mb-6">
                        <MapPin className="w-4 h-4 text-foreground" />
                        <h3 className="text-base font-bold text-foreground">Address Information</h3>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-[2fr_1fr_1fr] gap-3 w-full">
                        {/* Address Line 1 (50% / 2fr) */}
                        <div className="flex flex-col gap-1.5 min-w-0" id="field-address">
                          <Label className="text-sm font-medium text-secondary-foreground leading-none">
                            Address Line 1
                          </Label>
                          <div className="relative w-full">
                            <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                            <Input
                              {...register("address")}
                              placeholder="Flat No, 302, Sunshine Apartment"
                              className={cn(
                                "h-11 pl-10 pr-3.5 rounded-lg w-full text-sm",
                                errors.address && "border-destructive focus-visible:ring-destructive"
                              )}
                            />
                          </div>
                          {errors.address && (
                            <p className="text-xs font-medium text-destructive mt-0.5">{errors.address.message}</p>
                          )}
                        </div>

                        {/* City (25% / 1fr) */}
                        <div className="flex flex-col gap-1.5 min-w-0" id="field-city">
                          <Label className="text-sm font-medium text-secondary-foreground leading-none">
                            City
                          </Label>
                          <Input
                            {...register("city")}
                            placeholder="Pune"
                            className={cn(
                              "h-11 px-3.5 rounded-lg w-full text-sm",
                              errors.city && "border-destructive focus-visible:ring-destructive"
                            )}
                          />
                          {errors.city && (
                            <p className="text-xs font-medium text-destructive mt-0.5">{errors.city.message}</p>
                          )}
                        </div>

                        {/* PIN Code (25% / 1fr) */}
                        <div className="flex flex-col gap-1.5 min-w-0" id="field-pincode">
                          <Label className="text-sm font-medium text-secondary-foreground leading-none">
                            PIN Code
                          </Label>
                          <Input
                            {...register("pincode")}
                            placeholder="411057"
                            className={cn(
                              "h-11 px-3.5 rounded-lg w-full text-sm",
                              errors.pincode && "border-destructive focus-visible:ring-destructive"
                            )}
                          />
                          {errors.pincode && (
                            <p className="text-xs font-medium text-destructive mt-0.5">{errors.pincode.message}</p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="pt-6 mt-4 border-t border-border">
                      <div className="flex items-center gap-2 mb-6">
                        <Phone className="w-4 h-4 text-foreground" />
                        <h3 className="text-base font-bold text-foreground">Emergency Contact</h3>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-2 gap-y-4">
                        <div className="flex flex-col gap-2">
                          <Label className="text-sm font-medium text-secondary-foreground">Contact Name</Label>
                          <Input {...register("emergency_name")} placeholder="Enter contact name" />
                        </div>

                        <div className="flex flex-col gap-2">
                          <Label className="text-sm font-medium text-secondary-foreground">Relation</Label>
                          <Input {...register("emergency_relationship")} placeholder="e.g. Father, Spouse" />
                        </div>

                        <div className="flex flex-col gap-2">
                          <div className="flex items-center justify-between">
                            <Label className="text-sm font-medium text-secondary-foreground">Phone Number</Label>
                            <span className="text-[11px] text-muted-foreground font-normal">
                              {getPhoneDigitBadge(watch("emergency_phone") || "")}
                            </span>
                          </div>
                          <Input
                            type="tel"
                            value={watch("emergency_phone") || ""}
                            onChange={(e) => setValue("emergency_phone", sanitizePhoneInput(e.target.value), { shouldValidate: true })}
                            onPaste={(e) => {
                              e.preventDefault()
                              const pasted = e.clipboardData.getData('text')
                              setValue("emergency_phone", sanitizePhoneInput(pasted), { shouldValidate: true })
                            }}
                            placeholder="+91 1234567891 or 1234567891"
                            className={cn(errors.emergency_phone && "border-destructive focus-visible:ring-destructive")}
                          />
                          {errors.emergency_phone && (
                            <p className="text-xs font-medium text-destructive mt-0.5">{errors.emergency_phone.message}</p>
                          )}
                        </div>
                      </div>
                    </div>

                  </>
                )}

                {/* Step 2: Professional */}
                {step === 2 && (
                  <div className="space-y-3 pb-6">
                    <div className="flex items-start gap-2 mb-6">
                      <User className="w-4 h-4 text-foreground" />
                      <div>
                        <h3 className="text-base font-bold text-foreground">Professional Information</h3>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-2 gap-y-4">
                      <div className="flex flex-col gap-1.5" id="field-department">
                        <Label className="text-sm font-medium text-secondary-foreground">Department <span className="text-destructive">*</span></Label>
                        <Controller name="department" control={control} render={({ field }) => (
                          <Select onValueChange={(v) => { field.onChange(v); setValue("division", ""); setValue("designation", ""); if (errors.department) trigger("department"); }} value={field.value}>
                            <SelectTrigger className={cn("w-full", errors.department && "border-destructive focus:ring-destructive")}><SelectValue placeholder="Select Department" /></SelectTrigger>
                            <SelectContent>{DEPARTMENTS.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
                          </Select>
                        )} />
                        {errors.department && (
                          <p className="text-xs font-medium text-destructive mt-0.5">{errors.department.message}</p>
                        )}
                      </div>

                      <div className="flex flex-col gap-1.5" id="field-division">
                        <Label className="text-sm font-medium text-secondary-foreground">Division / Team <span className="text-destructive">*</span></Label>
                        <Controller name="division" control={control} render={({ field }) => (
                          <Select onValueChange={(v) => { field.onChange(v); setValue("designation", ""); if (errors.division) trigger("division"); }} value={field.value} disabled={!watchedDepartment}>
                            <SelectTrigger className={cn("w-full", errors.division && "border-destructive focus:ring-destructive")}><SelectValue placeholder="Select Division" /></SelectTrigger>
                            <SelectContent className="max-h-40">
                              {watchedDepartment && DIVISIONS[watchedDepartment]?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        )} />
                        {errors.division && (
                          <p className="text-xs font-medium text-destructive mt-0.5">{errors.division.message}</p>
                        )}
                      </div>

                      <div className="flex flex-col gap-1.5" id="field-designation">
                        <Label className="text-sm font-medium text-secondary-foreground">Designation <span className="text-destructive">*</span></Label>
                        <Controller name="designation" control={control} render={({ field }) => (
                          <Select onValueChange={(v) => { field.onChange(v); if (errors.designation) trigger("designation"); }} value={field.value} disabled={!watchedDivision}>
                            <SelectTrigger className={cn("w-full", errors.designation && "border-destructive focus:ring-destructive")}><SelectValue placeholder="Select Designation" /></SelectTrigger>
                            <SelectContent className="max-h-40">
                              {watchedDivision && DESIGNATIONS[watchedDivision]?.map((d) => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        )} />
                        {errors.designation && (
                          <p className="text-xs font-medium text-destructive mt-0.5">{errors.designation.message}</p>
                        )}
                      </div>

                      <div className="flex flex-col gap-1.5" id="field-employment_type">
                        <Label className="text-sm font-medium text-secondary-foreground">Employment Type <span className="text-destructive">*</span></Label>
                        <Controller name="employment_type" control={control} render={({ field }) => (
                          <Select onValueChange={(val) => {
                            field.onChange(val);
                            if (val === 'Intern') {
                              setValue('salary', '', { shouldValidate: true });
                              setValue('basic_salary', '', { shouldValidate: true });
                              setValue('is_hod', false, { shouldValidate: true });
                              setValue('experience_type', '', { shouldValidate: true });
                              setValue('experience_years', '', { shouldValidate: true });
                              setValue('experience_months', '', { shouldValidate: true });
                            } else {
                              setValue('stipend', '', { shouldValidate: true });
                            }
                            if (errors.employment_type) trigger("employment_type");
                          }} value={field.value}>
                            <SelectTrigger className={cn("w-full", errors.employment_type && "border-destructive focus:ring-destructive")}><SelectValue placeholder="Select Type" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Full Time">Full Time</SelectItem>
                              <SelectItem value="Part Time">Part Time</SelectItem>
                              <SelectItem value="Contract">Contract</SelectItem>
                              <SelectItem value="Intern">Intern</SelectItem>
                            </SelectContent>
                          </Select>
                        )} />
                        {errors.employment_type && (
                          <p className="text-xs font-medium text-destructive mt-0.5">{errors.employment_type.message}</p>
                        )}
                      </div>

                      <div className="flex flex-col gap-1.5" id="field-joining_date">
                        <Label className="text-sm font-medium text-secondary-foreground">Joining Date <span className="text-destructive">*</span></Label>
                        <Controller name="joining_date" control={control} render={({ field }) => (
                          <DatePicker
                            value={field.value}
                            onChange={(val) => { field.onChange(val); if (errors.joining_date) trigger("joining_date"); }}
                            placeholder="Pick a date"
                            className={cn("h-10 w-full rounded-md px-3 py-2 text-sm", errors.joining_date && "border-destructive focus-visible:ring-destructive")}
                          />
                        )} />
                        {errors.joining_date && (
                          <p className="text-xs font-medium text-destructive mt-0.5">{errors.joining_date.message}</p>
                        )}
                      </div>

                      {watchedEmploymentType !== 'Intern' && (
                        <div className="flex flex-col gap-1.5" id="field-experience_type">
                          <Label className="text-sm font-medium text-secondary-foreground">Experience Type <span className="text-destructive">*</span></Label>
                          <Controller name="experience_type" control={control} render={({ field }) => (
                            <Select onValueChange={(val) => {
                              field.onChange(val);
                              if (val === 'Fresher') {
                                setValue('experience_years', '0', { shouldValidate: true });
                                setValue('experience_months', '0', { shouldValidate: true });
                              } else {
                                setValue('experience_years', '', { shouldValidate: true });
                                setValue('experience_months', '', { shouldValidate: true });
                              }
                              if (errors.experience_type) trigger("experience_type");
                            }} value={field.value}>
                              <SelectTrigger className={cn("w-full", errors.experience_type && "border-destructive focus:ring-destructive")}><SelectValue placeholder="Select Experience" /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Fresher">Fresher</SelectItem>
                                <SelectItem value="Experienced">Experienced</SelectItem>
                              </SelectContent>
                            </Select>
                          )} />
                          {errors.experience_type && (
                            <p className="text-xs font-medium text-destructive mt-0.5">{errors.experience_type.message}</p>
                          )}
                        </div>
                      )}

                      {watchedEmploymentType === 'Intern' ? (
                        <div className="flex flex-col gap-1.5 pb-2" id="field-stipend">
                          <Label className="text-sm font-medium text-secondary-foreground">Stipend (INR/Month) <span className="text-destructive">*</span></Label>
                          <Input
                            type="number"
                            {...register("stipend")}
                            placeholder="₹ 15000"
                            className={cn(
                              "h-10 px-3.5 py-2",
                              errors.stipend && "border-destructive focus-visible:ring-destructive"
                            )}
                          />
                          {errors.stipend && (
                            <p className="text-xs font-medium text-destructive mt-0.5">{errors.stipend.message}</p>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5 pb-2" id="field-salary">
                          <Label className="text-sm font-medium text-secondary-foreground">Annual CTC (INR) <span className="text-destructive">*</span></Label>
                          <Input
                            type="number"
                            {...register("salary", {
                              onChange: (e) => {
                                const val = parseFloat(e.target.value);
                                if (!isNaN(val)) {
                                  setValue("basic_salary", calculateMonthlyBasicSalary(val).toString(), { shouldValidate: true });
                                } else {
                                  setValue("basic_salary", "", { shouldValidate: true });
                                }
                              }
                            })}
                            placeholder="₹ 1200000"
                            className={cn(
                              "h-10 px-3.5 py-2",
                              errors.salary && "border-destructive focus-visible:ring-destructive"
                            )}
                          />
                          {errors.salary && (
                            <p className="text-xs font-medium text-destructive mt-0.5">{errors.salary.message}</p>
                          )}
                        </div>
                      )}

                      {watchedExperienceType === 'Experienced' && (
                        <div className="space-y-2 col-span-1 sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-5 p-4 rounded-md bg-muted border border-border">
                          <div className="flex flex-col gap-1.5" id="field-experience_years">
                            <Label className="text-sm font-medium text-secondary-foreground">Years <span className="text-destructive">*</span></Label>
                            <Input
                              type="number"
                              min="0"
                              max="50"
                              {...register("experience_years")}
                              placeholder="e.g. 5"
                              className={cn("bg-background", errors.experience_years && "border-destructive focus-visible:ring-destructive")}
                            />
                            {errors.experience_years && (
                              <p className="text-xs font-medium text-destructive mt-0.5">{errors.experience_years.message}</p>
                            )}
                          </div>
                          <div className="flex flex-col gap-1.5" id="field-experience_months">
                            <Label className="text-sm font-medium text-secondary-foreground">Months</Label>
                            <Input
                              type="number"
                              min="0"
                              max="11"
                              {...register("experience_months")}
                              placeholder="e.g. 2"
                              className={cn("bg-background", errors.experience_months && "border-destructive focus-visible:ring-destructive")}
                            />
                            {errors.experience_months && (
                              <p className="text-xs font-medium text-destructive mt-0.5">{errors.experience_months.message}</p>
                            )}
                          </div>
                        </div>
                      )}

                      <input type="hidden" {...register("basic_salary")} />
                    </div>
                  </div>
                )}

                {/* Step 3: Documents */}
                {step === 3 && (
                  <div className="space-y-6">
                    <div
                      onClick={() => document.getElementById('docs')?.click()}
                      onDragEnter={handleDocsDragEnter}
                      onDragLeave={handleDocsDragLeave}
                      onDragOver={handleDocsDragOver}
                      onDrop={handleDocsDrop}
                      className={cn(
                        "border-2 border-dashed p-10 flex flex-col items-center justify-center cursor-pointer rounded-xl transition-all duration-200 group select-none relative",
                        isDraggingDocs
                          ? "border-foreground/80 dark:border-zinc-300 bg-muted/40 dark:bg-zinc-900/60 ring-2 ring-foreground/20"
                          : "border-border/60 hover:border-foreground/60 bg-muted/10 dark:bg-zinc-950/40"
                      )}
                    >
                      <input
                        type="file"
                        id="docs"
                        multiple
                        className="hidden"
                        onChange={handleFileUpload}
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.zip"
                      />
                      <div className={cn("mb-2 transition-transform duration-200", isDraggingDocs ? "scale-110 text-foreground" : "text-muted-foreground group-hover:scale-105")}>
                        <UploadCloud className="w-8 h-8" />
                      </div>
                      <p className="text-sm font-medium text-foreground">
                        {isDraggingDocs ? "Drop documents here to upload" : "Click to upload or drag & drop documents"}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">PDF, DOCX, PNG, JPG, ZIP up to 10MB</p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-2 gap-y-4">
                      {uploadedFiles.map(f => (
                        <EditableFileItem 
                          key={f.id} 
                          f={f} 
                          onDelete={() => setUploadedFiles(prev => prev.filter(x => x.id !== f.id))}
                          onRename={(newName) => {
                            setUploadedFiles(prev => prev.map(x => x.id === f.id ? { ...x, name: newName } : x));
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Step 4: Review */}
                {step === 4 && (
                  <div id="review-section" className="space-y-4 flex-1 min-h-0 overflow-y-auto pr-2 custom-scrollbar">
                    {/* Show generated credentials after successful creation */}
                    {generatedCredentials && (
                      <Dialog open={true}>
                        <DialogContent showCloseButton={false} className="sm:max-w-[360px] p-0 overflow-hidden border-none bg-transparent shadow-none">
                          <div className="flex flex-col items-center justify-center p-6 bg-card border border-border rounded-xl w-full shadow-2xl relative overflow-hidden">
                            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-foreground/20 via-foreground to-foreground/20"></div>

                            <div className="w-24 flex items-center justify-center -mt-2 -mb-2">
                              <Image src="/logo.png" alt="Logo" width={96} height={96} className="w-full h-auto object-contain scale-110" />
                            </div>

                            <h2 className="text-xl font-black text-foreground mb-1 tracking-tight">TripleS ERP</h2>
                            <p className="text-xs text-muted-foreground mb-6 text-center leading-tight">Employee account created<br />successfully</p>

                            <div className="w-full space-y-4 text-left">
                              <div className="flex flex-col gap-2">
                                <Label className="text-sm font-medium text-secondary-foreground">Work Email</Label>
                                <div className="relative group">
                                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
                                  <Input readOnly value={generatedCredentials.work_email} className="pl-9 bg-muted/30 font-medium h-9 text-xs border-border/60 hover:border-border transition-colors cursor-default focus-visible:ring-0" />
                                </div>
                              </div>

                              <div className="flex flex-col gap-2">
                                <Label className="text-sm font-medium text-secondary-foreground">Password</Label>
                                <div className="relative group">
                                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
                                  <Input readOnly value={generatedCredentials.temp_password} className="pl-9 pr-10 bg-muted/30 font-mono h-9 text-xs border-border/60 hover:border-border transition-colors cursor-default focus-visible:ring-0" type="text" />
                                  <div className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer p-1.5 rounded-md hover:bg-muted" onClick={() => {
                                    navigator.clipboard.writeText(generatedCredentials.temp_password);
                                    toast({ title: "Password Copied", description: "Temporary password copied to clipboard." });
                                  }}>
                                    <Copy className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground transition-colors" />
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-col gap-2">
                                <Label className="text-sm font-medium text-secondary-foreground">Employee ID</Label>
                                <div className="relative group">
                                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
                                  <Input readOnly value={generatedCredentials.employee_id} className="pl-9 bg-muted/30 font-mono h-9 text-xs border-border/60 hover:border-border transition-colors cursor-default focus-visible:ring-0" />
                                </div>
                              </div>

                              <div className="pt-2 flex flex-col gap-2">
                                <Button type="button" onClick={() => {
                                  navigator.clipboard.writeText(`Email: ${generatedCredentials.work_email}\nPassword: ${generatedCredentials.temp_password}\nEmployee ID: ${generatedCredentials.employee_id}`);
                                  toast({ title: "Credentials Copied!", description: "All login details copied to clipboard." });
                                }} className="w-full bg-foreground text-background hover:bg-foreground/90 font-bold h-9 text-xs shadow-md transition-all active:scale-[0.98]">
                                  <Copy className="w-3.5 h-3.5 mr-2" /> Copy Login Details
                                </Button>

                                <Button type="button" onClick={() => {
                                  if (onClose) onClose()
                                  else router.push('/employees')
                                }} className="w-full bg-muted text-foreground hover:bg-muted/80 font-bold h-9 text-xs transition-all active:scale-[0.98]">
                                  Finish & Close
                                </Button>
                              </div>
                            </div>
                          </div>
                        </DialogContent>
                      </Dialog>
                    )}

                    <div className="bg-muted/50 rounded-lg p-3 space-y-3 border border-border">
                      <div className="flex items-center gap-2 mb-1">
                        <User className="w-5 h-5 text-foreground" />
                        <h4 className="text-lg font-bold text-foreground">Account Information</h4>
                      </div>
                      <p className="text-xs text-muted-foreground">Employee ID and password will be auto-generated upon creation.</p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Employee ID</Label><div className="text-sm font-medium text-muted-foreground break-words">Auto-generated</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Work Email</Label><div className="text-sm font-medium break-words">{watchedEmail}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Password</Label><div className="text-sm font-medium text-muted-foreground break-words">Auto-generated</div></div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between border-b border-border pb-2 pt-2">
                        <h3 className="text-lg font-bold text-foreground">Personal Information</h3>
                        {!generatedCredentials && <Button variant="outline" size="sm" onClick={() => setStep(1)} className="h-8 text-xs font-semibold px-3 rounded-md shadow-sm"><Edit2 className="w-3.5 h-3.5 mr-1.5" /> Edit</Button>}
                      </div>

                      {selectedAvatar && (
                        <div className="flex items-center gap-4 mb-4">
                          <div className="w-16 h-16 rounded-full border border-border overflow-hidden">
                            <Image src={selectedAvatar} alt="Avatar Preview" width={64} height={64} className="w-full h-full object-cover" />
                          </div>
                          <div className="text-sm font-medium">Profile Photo Uploaded</div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">First Name</Label><div className="text-sm font-medium break-words">{getValues("first_name")}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Last Name</Label><div className="text-sm font-medium break-words">{getValues("last_name")}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Date of Birth</Label><div className="text-sm font-medium break-words">{getValues("dob") ? format(new Date(getValues("dob") as string), "dd MMM yyyy") : "-"}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Gender</Label><div className="text-sm font-medium capitalize break-words">{getValues("gender") || "-"}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Phone</Label><div className="text-sm font-medium break-words">{getValues("phone_number") || "-"}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Personal Email</Label><div className="text-sm font-medium break-words">{getValues("personal_email") || "-"}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">City</Label><div className="text-sm font-medium break-words">{getValues("city") || "-"}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Pincode</Label><div className="text-sm font-medium break-words">{getValues("pincode") || "-"}</div></div>
                        <div className="space-y-1 min-w-0 col-span-2 sm:col-span-4"><Label className="text-xs uppercase font-bold text-muted-foreground">Address</Label><div className="text-sm font-medium break-words">{getValues("address") || "-"}</div></div>
                      </div>

                      {(getValues("emergency_name") || getValues("emergency_relationship") || getValues("emergency_phone")) && (
                        <div className="mt-4 bg-muted/30 p-3 rounded-lg border border-border">
                          <h4 className="text-sm font-bold mb-3">Emergency Contact</h4>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Name</Label><div className="text-sm font-medium break-words">{getValues("emergency_name") || "-"}</div></div>
                            <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Relationship</Label><div className="text-sm font-medium break-words">{getValues("emergency_relationship") || "-"}</div></div>
                            <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Phone</Label><div className="text-sm font-medium break-words">{getValues("emergency_phone") || "-"}</div></div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between border-b border-border pb-2 pt-2">
                        <h3 className="text-lg font-bold text-foreground">Professional Information</h3>
                        {!generatedCredentials && <Button variant="outline" size="sm" onClick={() => setStep(2)} className="h-8 text-xs font-semibold px-3 rounded-md shadow-sm"><Edit2 className="w-3.5 h-3.5 mr-1.5" /> Edit</Button>}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Department</Label><div className="text-sm font-medium break-words">{DEPARTMENTS.find(d => d.id === getValues("department"))?.name || getValues("department")}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Division</Label><div className="text-sm font-medium break-words">{getValues("division") || "-"}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Designation</Label><div className="text-sm font-medium break-words">{getValues("designation") || "-"}</div></div>
                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Employment Type</Label><div className="text-sm font-medium break-words">{getValues("employment_type") || "-"}</div></div>
                        

                        <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Joining Date</Label><div className="text-sm font-medium break-words">{getValues("joining_date") ? format(new Date(getValues("joining_date") as string), "dd MMM yyyy") : "-"}</div></div>
                        {getValues("employment_type") !== 'Intern' && (
                          <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Experience</Label><div className="text-sm font-medium break-words">{formatExperience(getValues("experience_type"), getValues("experience_years"), getValues("experience_months"))}</div></div>
                        )}
                        {getValues("employment_type") === 'Intern' ? (
                          <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Stipend</Label><div className="text-sm font-medium break-words">₹ {getValues("stipend")?.toLocaleString() || "-"}</div></div>
                        ) : (
                          <>
                            <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Annual CTC</Label><div className="text-sm font-medium break-words">₹ {getValues("salary")?.toLocaleString() || "-"}</div></div>
                            <div className="space-y-1 min-w-0"><Label className="text-xs uppercase font-bold text-muted-foreground">Basic Salary</Label><div className="text-sm font-medium break-words">₹ {getValues("basic_salary")?.toLocaleString() || "-"}</div></div>
                          </>
                        )}
                      </div>
                    </div>

                    {uploadedFiles.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between border-b border-border pb-2 pt-2">
                          <h3 className="text-lg font-bold text-foreground">Documents ({uploadedFiles.length})</h3>
                          {!generatedCredentials && <Button variant="outline" size="sm" onClick={() => setStep(3)} className="h-8 text-xs font-semibold px-3 rounded-md shadow-sm"><Edit2 className="w-3.5 h-3.5 mr-1.5" /> Edit</Button>}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {uploadedFiles.map(f => (
                            <div key={f.id} className="flex items-center justify-between p-3 border border-border rounded-lg bg-card group">
                              <div className="flex items-center gap-3 overflow-hidden">
                                <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
                                <div className="min-w-0 flex flex-col">
                                  <span className="text-sm font-medium truncate text-foreground">{f.name.includes('.') ? f.name.substring(0, f.name.lastIndexOf('.')) : f.name}</span>
                                  <span className="text-xs text-muted-foreground uppercase">{f.file?.type.split('/')[1] || 'Document'} • {(f.size / 1024).toFixed(1)} KB • Ready</span>
                                </div>
                              </div>
                              {f.file && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="shrink-0 text-xs h-7 ml-2"
                                  onClick={(e) => { e.preventDefault(); window.open(URL.createObjectURL(f.file as File), '_blank'); }}
                                >
                                  View
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

              </div>

              {/* Navigation Buttons */}
              <div className="mt-auto flex justify-center items-center pt-6 border-t border-border shrink-0">
                <div className="flex gap-3">
                  {step > 1 && !generatedCredentials && <Button key="back-btn" type="button" variant="outline" onClick={prevStep} className="rounded-md bg-transparent border-border h-9 w-28 text-foreground text-xs">Back</Button>}
                  {step === 4 && (
                    <Button key="pdf-btn" type="button" variant="outline" onClick={generatePdf} disabled={isGeneratingPdf} className="rounded-md bg-transparent border-border h-9 text-foreground text-xs font-bold px-4 hover:bg-accent hover:text-accent-foreground">
                      {isGeneratingPdf ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <FileText className="w-4 h-4 mr-2" />}
                      Download PDF
                    </Button>
                  )}
                  {generatedCredentials ? null : step < 4 ? (
                    <>
                      {highestStep === 4 && (
                        <Button key="jump-btn" type="button" onClick={async () => {
                          let fields: (keyof OnboardFormData)[] = []
                          if (step === 1) fields = STEP_1_FIELDS
                          else if (step === 2) fields = STEP_2_FIELDS
                          const isValid = step === 3 || await trigger(fields, { shouldFocus: true })
                          if (isValid) {
                            setStep(4)
                          } else {
                            const firstInvalid = fields.find(f => errors[f])
                            if (firstInvalid) {
                              setFocus(firstInvalid)
                              const el = document.getElementById(`field-${firstInvalid}`) || document.querySelector(`[name="${firstInvalid}"]`)
                              el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                            }
                            toast({ title: "Incomplete Fields", description: "Please complete all required fields.", variant: "destructive" })
                          }
                        }} className="rounded-md bg-secondary text-secondary-foreground hover:bg-secondary/80 h-9 w-32 font-bold text-xs">Jump to Review</Button>
                      )}
                      <Button key="next-btn" type="button" onClick={nextStep} className="rounded-md bg-foreground text-background hover:bg-foreground/90 h-9 w-28 font-bold text-xs">Next &rarr;</Button>
                    </>
                  ) : (
                    <Button key="submit-btn" type="submit" disabled={isSubmitting} className="rounded-md bg-foreground text-background hover:bg-foreground/90 h-9 w-40 font-bold text-xs">
                      {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating...</> : 'Create Profile'}
                    </Button>
                  )}
                </div>
              </div>

            </form>
          </div>
        </div>
      </div>
    </div>
  )
}


