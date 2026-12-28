'use client'

import React, { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  Eye, Download, MoreHorizontal, Edit2, MapPin,
  Mail, Phone, CalendarIcon, Briefcase,
  CalendarDays, FileText, User, Users,
  Key, Image as ImageIcon, Send, CheckCircle2, Plus, ArrowLeft, Camera,
  Droplet, Heart, Map, Hash, Contact, ShieldAlert,
  Building2, CreditCard, Banknote, CalendarCheck2, Activity,
  ChevronLeft, ChevronRight, Zap, UserX, Code2, Globe, Trash2,
  Clock, BarChart3, Bell, Calendar, UploadCloud,
  Sparkles, AlertCircle
} from 'lucide-react'
import { Employee } from '@/lib/supabase/types'
import { createClient } from '@/lib/supabase/client'
import { updateEmployeeData, uploadEmployeeFileAction, uploadEmployeeProfilePhotoAction } from '@/lib/actions/onboarding'
import { validateClientFile } from '@/lib/security/file-upload-constants'
import { sanitizePhoneInput, validateClientPhoneNumber, getPhoneDigitBadge } from '@/lib/validations/client'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { Loader2 } from 'lucide-react'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { DocumentUploadSection } from '@/components/documents/DocumentUploadSection'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DEPARTMENTS, DIVISIONS, DESIGNATIONS } from '@/config/roles'
import { DatePicker } from '@/components/ui/date-picker'
import { formatDateReadable } from '@/lib/utils/date'
import {
  calculateProbationEndDate,
  parseMonthsFromDuration,
  getDurationForDates,
  formatProbationDateDisplay,
  getProbationStatus,
} from '@/lib/utils/probation'
import { extractWorkLocation } from '@/lib/utils/work-location'
import { professionalEditSchema } from '@/lib/validations/onboard'


import { SalaryAndHikeTab } from '@/components/hr/payroll/salary-and-hike-tab'
import { HodAssignmentAction } from '@/components/hr/onboarding/hod-assignment-action'
import { ChangePasswordAction } from '@/components/hr/onboarding/change-password-action'
import { HodStatusBadge } from '@/components/hr/onboarding/hod-status-badge'
import { EmployeeAttendanceCalendar } from '@/components/hr/onboarding/employee-attendance-calendar'
import { EmployeeSecurityAuditTab } from '@/components/hr/onboarding/employee-security-audit-tab'
import { DeactivateEmployeeAction } from '@/components/hr/onboarding/deactivate-employee-action'
import { EmployeeIdCardModal } from '@/components/id-card/EmployeeIdCardModal'
import type { EmployeeIdCardData } from '@/components/id-card/EmployeeIdCard'
import { getCompOffSettlementSummaryAction } from '@/lib/actions/compoff'
import type { CompOffSettlementSummary } from '@/lib/utils/salary'

export function EmployeeDetailsClient({
  employee,
  currentUserRole
}: {
  employee: Employee
  currentUserRole?: string | null
}) {
  const router = useRouter()
  const supabase = createClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false)
  const [isUploadingDoc, setIsUploadingDoc] = useState(false)
  const [documentsList, setDocumentsList] = useState<any[]>(
    Array.isArray(employee.documents) ? employee.documents : []
  )
  const [localPhotoUrl, setLocalPhotoUrl] = useState<string | null>(null)
  const [isHod, setIsHod] = useState<boolean>(Boolean(employee.is_hod))
  const [employmentStatus, setEmploymentStatus] = useState<string>(employee.employment_status || 'Active')
  const [showIdCardModal, setShowIdCardModal] = useState(false)

  const resolvePhotoUrl = (photo?: string | null) => {
    if (!photo) return undefined
    if (photo.startsWith('http://') || photo.startsWith('https://') || photo.startsWith('data:') || photo.startsWith('/')) {
      return photo
    }
    return supabase.storage.from('employee-documents').getPublicUrl(photo).data.publicUrl
  }

  const idCardData: EmployeeIdCardData = {
    id: employee.id,
    firstName: employee.first_name,
    lastName: employee.last_name,
    fullName: `${employee.first_name || ''} ${employee.last_name || ''}`.trim(),
    employeeId: employee.employee_id_number || (employee as any).employee_id || 'EMP-001',
    designation: employee.designation || employee.job_title || 'Staff Member',
    department: employee.department || 'Operations',
    dob: employee.dob || undefined,
    joiningDate: employee.joining_date || undefined,
    bloodGroup: (employee as any).blood_group || 'O+',
    phone: employee.phone || undefined,
    email: employee.email || undefined,
    emergencyContact: employee.emergency_contact || undefined,
    profilePhoto: localPhotoUrl || resolvePhotoUrl(employee.profile_photo),
    status: employee.status || 'Active',
    workLocation: employee.work_location || undefined,
    role: employee.role || undefined,
  }
  const [role, setRole] = useState<string | null>(currentUserRole || null)

  useEffect(() => {
    if (currentUserRole) {
      setRole(currentUserRole)
      return
    }
    async function fetchUserRole() {
      try {
        const supabase = createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .maybeSingle()
          if (profile?.role) {
            setRole(profile.role)
          }
        }
      } catch { }
    }
    fetchUserRole()
  }, [currentUserRole])

  const isAdminOrHr = role === 'Admin' || role === 'HR'
  const isOffboardedEmployee =
    employmentStatus === 'Inactive' ||
    employmentStatus === 'Terminated' ||
    employmentStatus === 'Resigned' ||
    employee.deactivated_at != null ||
    (employee as any).is_active === false

  const [compOffSettlement, setCompOffSettlement] = useState<CompOffSettlementSummary | null>(null)
  const [compOffLoading, setCompOffLoading] = useState(false)

  useEffect(() => {
    if (!isAdminOrHr || !isOffboardedEmployee) {
      setCompOffSettlement(null)
      return
    }
    let cancelled = false
    setCompOffLoading(true)
    getCompOffSettlementSummaryAction(employee.id)
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setCompOffSettlement(res.data)
        }
      })
      .finally(() => {
        if (!cancelled) setCompOffLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [employee.id, isAdminOrHr, isOffboardedEmployee])

  useEffect(() => {
    setIsHod(Boolean(employee.is_hod))
  }, [employee.is_hod])

  useEffect(() => {
    setEmploymentStatus(employee.employment_status || 'Active')
  }, [employee.employment_status])

  const [isEditingPersonalAddress, setIsEditingPersonalAddress] = useState(false)
  const [isSavingPersonalAddress, setIsSavingPersonalAddress] = useState(false)

  const [isEditingContactEmergency, setIsEditingContactEmergency] = useState(false)
  const [isSavingContactEmergency, setIsSavingContactEmergency] = useState(false)
  const [phoneError, setPhoneError] = useState(false)
  const [emergencyPhoneError, setEmergencyPhoneError] = useState(false)

  const [isSavingAll, setIsSavingAll] = useState(false)
  const { toast } = useToast()

  let initialEc = { name: '', relationship: '', phone: '', address: '' };
  if (employee.emergency_contact) {
    try {
      const parsed = JSON.parse(employee.emergency_contact);
      if (parsed.name || parsed.relationship || parsed.phone) initialEc = parsed;
    } catch (e) { }
  }

  const [personalForm, setPersonalForm] = useState({
    first_name: employee.first_name || '',
    last_name: employee.last_name || '',
    dob: employee.dob || '',
    gender: employee.gender || '',
    phone: employee.phone || '',
    personal_email: employee.personal_email || '',
    address: employee.address || '',
    city: employee.city || '',
    pincode: employee.pincode || '',
    emergency_name: initialEc.name || '',
    emergency_relationship: initialEc.relationship || '',
    emergency_phone: initialEc.phone || ''
  })

  const [isEditingProfessional, setIsEditingProfessional] = useState(false)
  const [isSavingProfessional, setIsSavingProfessional] = useState(false)
  const [professionalForm, setProfessionalForm] = useState({
    employee_id_number: employee.employee_id_number || '',
    department: employee.department || '',
    division: employee.division || '',
    designation: employee.designation || employee.job_title || '',
    job_title: employee.job_title || '',
    employment_type: employee.employment_type || '',
    joining_date: employee.joining_date || '',
    email: employee.email || '',
    salary: employee.salary ? employee.salary.toString() : '',
    stipend: employee.stipend ? employee.stipend.toString() : '',
    work_location: (employee as any).work_location || 'Satara (Office)',
  })

  useEffect(() => {
    let ec = { name: '', relationship: '', phone: '', address: '' };
    if (employee.emergency_contact) {
      try {
        const parsed = JSON.parse(employee.emergency_contact);
        if (parsed.name || parsed.relationship || parsed.phone) ec = parsed;
      } catch (e) { }
    }
    setPersonalForm({
      first_name: employee.first_name || '',
      last_name: employee.last_name || '',
      dob: employee.dob || '',
      gender: employee.gender || '',
      phone: employee.phone || '',
      personal_email: employee.personal_email || '',
      address: employee.address || '',
      city: employee.city || '',
      pincode: employee.pincode || '',
      emergency_name: ec.name || '',
      emergency_relationship: ec.relationship || '',
      emergency_phone: ec.phone || ''
    })
    setProfessionalForm({
      employee_id_number: employee.employee_id_number || '',
      department: employee.department || '',
      division: employee.division || '',
      designation: employee.designation || employee.job_title || '',
      job_title: employee.job_title || '',
      employment_type: employee.employment_type || '',
      joining_date: employee.joining_date || '',
      email: employee.email || '',
      salary: employee.salary ? employee.salary.toString() : '',
      stipend: employee.stipend ? employee.stipend.toString() : '',
      work_location: (employee as any).work_location || 'Satara (Office)',
    })
  }, [employee])

  const handleCancelPersonalAddress = () => {
    setPersonalForm(prev => ({
      ...prev,
      first_name: employee.first_name || '',
      last_name: employee.last_name || '',
      dob: employee.dob || '',
      gender: employee.gender || '',
      address: employee.address || '',
      city: employee.city || '',
      pincode: employee.pincode || '',
    }))
    setIsEditingPersonalAddress(false)
  }

  const handleSavePersonalAddress = async () => {
    setIsSavingPersonalAddress(true)
    try {
      const dataToSave = {
        first_name: personalForm.first_name,
        last_name: personalForm.last_name,
        dob: personalForm.dob || null,
        gender: personalForm.gender || null,
        address: personalForm.address || null,
        city: personalForm.city || null,
        pincode: personalForm.pincode || null,
      }
      await updateEmployeeData(employee.id, dataToSave)
      setIsEditingPersonalAddress(false)
      toast({ title: 'Success', description: 'Personal & address information updated!' })
      router.refresh()
    } catch (e: any) {
      toast({ title: 'Error', description: e.message || 'Failed to update personal & address information', variant: 'destructive' })
    } finally {
      setIsSavingPersonalAddress(false)
    }
  }

  const handleCancelContactEmergency = () => {
    setPersonalForm(prev => ({
      ...prev,
      personal_email: employee.personal_email || '',
      phone: employee.phone || '',
      emergency_name: initialEc.name || '',
      emergency_relationship: initialEc.relationship || '',
      emergency_phone: initialEc.phone || '',
    }))
    setIsEditingContactEmergency(false)
  }

  const handleSaveContactEmergency = async () => {
    setPhoneError(false)
    setEmergencyPhoneError(false)

    const phoneVal = validateClientPhoneNumber(personalForm.phone, 'Phone number')
    if (!phoneVal.valid) {
      setPhoneError(true)
      toast({ title: 'Invalid Phone', description: phoneVal.message || 'Enter a valid 10-digit number', variant: 'destructive' })
      return
    }

    const emergencyVal = validateClientPhoneNumber(personalForm.emergency_phone, 'Emergency phone')
    if (!emergencyVal.valid) {
      setEmergencyPhoneError(true)
      toast({ title: 'Invalid Emergency Phone', description: emergencyVal.message || 'Enter a valid 10-digit number', variant: 'destructive' })
      return
    }

    setIsSavingContactEmergency(true)
    try {
      const dataToSave = {
        personal_email: personalForm.personal_email || null,
        phone: phoneVal.normalized || personalForm.phone || null,
        emergency_contact: JSON.stringify({
          name: personalForm.emergency_name,
          relationship: personalForm.emergency_relationship,
          phone: emergencyVal.normalized || personalForm.emergency_phone
        })
      }
      await updateEmployeeData(employee.id, dataToSave)
      setIsEditingContactEmergency(false)
      toast({ title: 'Success', description: 'Contact & emergency contact updated!' })
      router.refresh()
    } catch (e: any) {
      toast({ title: 'Error', description: e.message || 'Failed to update contact & emergency contact', variant: 'destructive' })
    } finally {
      setIsSavingContactEmergency(false)
    }
  }

  const handleCancelProfessional = () => {
    setProfessionalForm({
      employee_id_number: employee.employee_id_number || '',
      department: employee.department || '',
      division: employee.division || '',
      designation: employee.designation || employee.job_title || '',
      job_title: employee.job_title || '',
      employment_type: employee.employment_type || '',
      joining_date: employee.joining_date || '',
      email: employee.email || '',
      salary: employee.salary ? employee.salary.toString() : '',
      stipend: employee.stipend ? employee.stipend.toString() : '',
      work_location: (employee as any).work_location || 'Satara (Office)',
    })
    setIsEditingProfessional(false)
  }

  const handleSaveProfessional = async () => {
    if (!isAdminOrHr) {
      toast({
        title: 'Unauthorized',
        description: 'Only Admin and HR roles are permitted to update professional details.',
        variant: 'destructive',
      })
      return
    }

    const payloadToValidate = {
      ...professionalForm,
      employee_id_number: professionalForm.employee_id_number?.trim() || '',
      department: professionalForm.department?.trim() || '',
      division: professionalForm.division?.trim() || '',
      designation: professionalForm.designation?.trim() || '',
      job_title: professionalForm.designation?.trim() || professionalForm.job_title?.trim() || '',
      employment_type: professionalForm.employment_type?.trim() || '',
      joining_date: professionalForm.joining_date ? professionalForm.joining_date.split('T')[0] : '',
      email: professionalForm.email?.trim() || '',
      work_location: professionalForm.work_location?.trim() || 'Satara (Office)',
      salary: professionalForm.employment_type !== 'Intern'
        ? (professionalForm.salary ? Number(professionalForm.salary) : null)
        : null,
      stipend: professionalForm.employment_type === 'Intern'
        ? (professionalForm.stipend !== '' && professionalForm.stipend !== null && professionalForm.stipend !== undefined ? Number(professionalForm.stipend) : '')
        : null,
    }

    const validation = professionalEditSchema.safeParse(payloadToValidate)
    if (!validation.success) {
      const firstError = validation.error.issues[0]?.message || 'Please check the entered professional details.'
      toast({ title: 'Validation Error', description: firstError, variant: 'destructive' })
      return
    }

    setIsSavingProfessional(true)
    try {
      const dataToSave: Partial<Employee> = {
        employee_id_number: payloadToValidate.employee_id_number,
        department: payloadToValidate.department || undefined,
        division: payloadToValidate.division || undefined,
        designation: payloadToValidate.designation || undefined,
        job_title: payloadToValidate.designation || payloadToValidate.job_title || undefined,
        employment_type: payloadToValidate.employment_type || undefined,
        joining_date: payloadToValidate.joining_date || undefined,
        email: payloadToValidate.email,
        work_location: payloadToValidate.work_location,
        salary: payloadToValidate.salary,
        stipend: payloadToValidate.stipend === '' || payloadToValidate.stipend === null ? null : Number(payloadToValidate.stipend)
      }
      const res = await updateEmployeeData(employee.id, dataToSave)
      if (res && res.error) {
        throw new Error(res.error)
      }
      setIsEditingProfessional(false)
      toast({ title: 'Success', description: 'Professional details updated successfully!' })
      router.refresh()
    } catch (e: any) {
      toast({ title: 'Error', description: e.message || 'Failed to update professional details', variant: 'destructive' })
    } finally {
      setIsSavingProfessional(false)
    }
  }

  const handleSaveAll = async () => {
    setIsSavingAll(true)
    try {
      const dataToSave: any = {
        first_name: personalForm.first_name,
        last_name: personalForm.last_name,
        dob: personalForm.dob || null,
        gender: personalForm.gender || null,
        phone: personalForm.phone || null,
        personal_email: personalForm.personal_email || null,
        address: personalForm.address || null,
        city: personalForm.city || null,
        pincode: personalForm.pincode || null,
        emergency_contact: JSON.stringify({
          name: personalForm.emergency_name,
          relationship: personalForm.emergency_relationship,
          phone: personalForm.emergency_phone
        })
      }
      if (isEditingProfessional) {
        dataToSave.employee_id_number = professionalForm.employee_id_number || null
        dataToSave.department = professionalForm.department || null
        dataToSave.division = professionalForm.division || null
        dataToSave.designation = professionalForm.designation || null
        dataToSave.job_title = professionalForm.designation || professionalForm.job_title || null
        dataToSave.employment_type = professionalForm.employment_type || null
        dataToSave.joining_date = professionalForm.joining_date || null
        dataToSave.email = professionalForm.email || null
        dataToSave.work_location = professionalForm.work_location || null
        if (professionalForm.employment_type === 'Intern') {
          const cleanStipend = String(professionalForm.stipend || '').replace(/[^0-9.]/g, '')
          dataToSave.stipend = cleanStipend ? parseFloat(cleanStipend) : null
          dataToSave.salary = null
        } else {
          const cleanSalary = String(professionalForm.salary || '').replace(/[^0-9.]/g, '')
          dataToSave.salary = cleanSalary ? parseFloat(cleanSalary) : null
          dataToSave.stipend = null
        }
      }
      const res = await updateEmployeeData(employee.id, dataToSave)
      if (res && (res as any).error) {
        throw new Error((res as any).error)
      }
      setIsEditingPersonalAddress(false)
      setIsEditingContactEmergency(false)
      setIsEditingProfessional(false)
      toast({ title: 'Success', description: 'Employee information updated!' })
      router.refresh()
    } catch (e: any) {
      toast({ title: 'Error', description: e.message || 'Failed to update employee information', variant: 'destructive' })
    } finally {
      setIsSavingAll(false)
    }
  }

  // Backwards compatibility alias for other components if needed
  const isEditingPersonal = isEditingPersonalAddress || isEditingContactEmergency || isEditingProfessional
  const isSavingPersonal = isSavingPersonalAddress || isSavingContactEmergency || isSavingProfessional || isSavingAll
  const handleSavePersonal = handleSaveAll
  const handleCancelPersonal = () => {
    handleCancelPersonalAddress()
    handleCancelContactEmergency()
    handleCancelProfessional()
  }

  // --- Probation Period Management ---
  const [isEditingProbation, setIsEditingProbation] = useState(false)
  const [isSavingProbation, setIsSavingProbation] = useState(false)
  const [probationForm, setProbationForm] = useState({
    probation_period: employee.probation_period || '',
    probation_end_date: employee.probation_end_date ? employee.probation_end_date.split('T')[0] : '',
  })

  useEffect(() => {
    setProbationForm({
      probation_period: employee.probation_period || '',
      probation_end_date: employee.probation_end_date ? employee.probation_end_date.split('T')[0] : '',
    })
  }, [employee.probation_period, employee.probation_end_date])

  const handleDurationChange = (val: string | null) => {
    if (!val || val === 'none') {
      setProbationForm({
        probation_period: '',
        probation_end_date: '',
      })
      return
    }

    if (val === 'custom') {
      setProbationForm(prev => ({
        ...prev,
        probation_period: 'Custom',
      }))
      return
    }

    const months = parseMonthsFromDuration(val)
    if (months) {
      if (employee.joining_date) {
        const calculatedEnd = calculateProbationEndDate(employee.joining_date, months)
        setProbationForm({
          probation_period: val,
          probation_end_date: calculatedEnd || '',
        })
      } else {
        // When joining date is missing, show clear empty state instead of inventing a date
        setProbationForm(prev => ({
          ...prev,
          probation_period: val,
          probation_end_date: '',
        }))
      }
    }
  }

  const handleEndDateChange = (newDate: string) => {
    if (!newDate) {
      setProbationForm(prev => ({
        ...prev,
        probation_end_date: '',
        probation_period: prev.probation_period === 'Custom' ? '' : prev.probation_period,
      }))
      return
    }

    const matchedDuration = getDurationForDates(employee.joining_date, newDate)
    setProbationForm({
      probation_end_date: newDate,
      probation_period: matchedDuration !== 'none' ? matchedDuration : 'Custom',
    })
  }

  const handleCancelProbation = () => {
    setProbationForm({
      probation_period: employee.probation_period || '',
      probation_end_date: employee.probation_end_date ? employee.probation_end_date.split('T')[0] : '',
    })
    setIsEditingProbation(false)
  }

  const handleSaveProbation = async () => {
    if (!isAdminOrHr) {
      toast({
        title: 'Unauthorized',
        description: 'Only Admin and HR roles are permitted to update probation details.',
        variant: 'destructive',
      })
      return
    }

    setIsSavingProbation(true)
    try {
      const dataToSave: Partial<Employee> = {
        probation_period: probationForm.probation_period ? probationForm.probation_period.trim() : null,
        probation_end_date: probationForm.probation_end_date ? probationForm.probation_end_date.trim() : null,
        probation_start_date: employee.joining_date ? employee.joining_date.split('T')[0] : null,
      }

      await updateEmployeeData(employee.id, dataToSave)
      setIsEditingProbation(false)
      toast({ title: 'Success', description: 'Probation details updated successfully!' })
      router.refresh()
    } catch (e: any) {
      toast({
        title: 'Error',
        description: e.message || 'Failed to update probation details',
        variant: 'destructive',
      })
    } finally {
      setIsSavingProbation(false)
    }
  }

  const uploadFiles = async (files: File[]) => {
    if (!files || files.length === 0 || isUploadingDoc) return

    setIsUploadingDoc(true)
    try {
      const supabase = createClient()
      const newDocs: any[] = []

      for (const file of files) {
        if (file.size > 5 * 1024 * 1024) {
          throw new Error(`"${file.name}" exceeds the 5MB file size limit.`)
        }

        const formData = new FormData()
        formData.append('file', file)
        const res = await uploadEmployeeFileAction(formData)

        if (res && res.success && res.path) {
          const { data } = supabase.storage.from('employee-documents').getPublicUrl(res.path)
          newDocs.push({
            id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            name: file.name,
            url: data.publicUrl,
            size: file.size,
            type: file.type,
            path: res.path,
            created_at: new Date().toISOString()
          })
        } else {
          throw new Error(res?.error || `Failed to upload "${file.name}"`)
        }
      }

      if (newDocs.length > 0) {
        const currentDocs = Array.isArray(documentsList) ? documentsList : []
        const updatedDocs = [...currentDocs, ...newDocs]

        // Immediate optimistic UI update
        setDocumentsList(updatedDocs)

        const updateRes = await updateEmployeeData(employee.id, { documents: updatedDocs })
        if (updateRes && !updateRes.success) {
          // Rollback on failure
          setDocumentsList(currentDocs)
          throw new Error((updateRes as any)?.error || 'Failed to update employee documents metadata')
        }

        toast({
          title: newDocs.length > 1 ? `${newDocs.length} Documents Uploaded` : "Document Uploaded",
          description: newDocs.length > 1
            ? "All documents uploaded successfully."
            : "The document has been uploaded successfully.",
        })
        router.refresh()
      }
    } catch (error: any) {
      toast({
        title: "Upload Failed",
        description: error.message || 'Failed to upload document',
        variant: "destructive",
      })
    } finally {
      setIsUploadingDoc(false)
    }
  }

  const handleViewDocument = (e: React.MouseEvent | null | undefined, doc: any) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }

    let urlToOpen = '#'
    if (typeof doc === 'string') {
      if (doc.startsWith('http')) {
        urlToOpen = doc
      } else {
        const { data } = supabase.storage.from('employee-documents').getPublicUrl(doc)
        urlToOpen = data.publicUrl
      }
    } else if (doc?.url) {
      urlToOpen = doc.url
    } else if (doc?.path) {
      const { data } = supabase.storage.from('employee-documents').getPublicUrl(doc.path)
      urlToOpen = data.publicUrl
    }

    if (urlToOpen && urlToOpen !== '#') {
      window.open(urlToOpen, '_blank')
    } else {
      toast({ title: 'Error', description: 'Could not find document URL', variant: 'destructive' })
    }
  }

  const handleDeleteDocument = async (idx: number) => {
    const currentDocs = Array.isArray(documentsList) ? [...documentsList] : []
    const removedDoc = currentDocs[idx]
    currentDocs.splice(idx, 1)

    // Immediate optimistic UI update
    setDocumentsList(currentDocs)

    try {
      const updateRes = await updateEmployeeData(employee.id, { documents: currentDocs })
      if (updateRes && !updateRes.success) {
        // Rollback
        if (removedDoc) {
          currentDocs.splice(idx, 0, removedDoc)
          setDocumentsList([...currentDocs])
        }
        throw new Error((updateRes as any)?.error || 'Failed to delete document')
      }

      toast({
        title: "Document Deleted",
        description: "The document has been deleted successfully.",
      })
      router.refresh()
    } catch (error: any) {
      if (removedDoc) {
        setDocumentsList([...currentDocs.slice(0, idx), removedDoc, ...currentDocs.slice(idx)])
      }
      toast({
        title: "Delete Failed",
        description: error.message || 'Failed to delete document',
        variant: "destructive",
      })
    }
  }

  const handleSaveEditDocument = async (
    doc: any,
    idx: number,
    { name, file }: { name: string; file?: File }
  ) => {
    if (idx < 0 || !Array.isArray(documentsList) || !documentsList[idx]) return

    const currentDocs = [...documentsList]
    const targetDoc = currentDocs[idx]

    try {
      let updatedDocItem = typeof targetDoc === 'string'
        ? { id: crypto.randomUUID ? crypto.randomUUID() : String(idx), name: targetDoc, url: targetDoc }
        : { ...targetDoc }

      if (file) {
        if (file.size > 5 * 1024 * 1024) {
          throw new Error(`"${file.name}" exceeds the 5MB file size limit.`)
        }
        const formData = new FormData()
        formData.append('file', file)
        const res = await uploadEmployeeFileAction(formData)

        if (res && res.success && res.path) {
          const supabase = createClient()
          const { data } = supabase.storage.from('employee-documents').getPublicUrl(res.path)

          updatedDocItem = {
            ...updatedDocItem,
            name: name,
            url: data.publicUrl,
            path: res.path,
            size: file.size,
            type: file.type,
            updated_at: new Date().toISOString()
          }
        } else {
          throw new Error(res?.error || 'Failed to upload replacement file')
        }
      } else {
        updatedDocItem = {
          ...updatedDocItem,
          name: name,
          updated_at: new Date().toISOString()
        }
      }

      currentDocs[idx] = updatedDocItem
      setDocumentsList(currentDocs)

      const updateRes = await updateEmployeeData(employee.id, { documents: currentDocs })
      if (updateRes && !updateRes.success) {
        setDocumentsList(documentsList)
        throw new Error((updateRes as any)?.error || 'Failed to update employee document')
      }

      toast({
        title: 'Document Updated',
        description: 'Document details have been updated successfully.',
      })
      router.refresh()
    } catch (err: any) {
      setDocumentsList(documentsList)
      toast({
        title: 'Update Failed',
        description: err.message || 'Failed to update document',
        variant: 'destructive',
      })
      throw err
    }
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const check = validateClientFile(file, {
      profile: 'IMAGE_ONLY',
      maxSizeBytes: 5 * 1024 * 1024,
    })
    if (!check.valid) {
      toast({ title: 'Error', description: check.error, variant: 'destructive' })
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    setIsUploadingPhoto(true)
    try {
      const objectUrl = URL.createObjectURL(file)
      setLocalPhotoUrl(objectUrl)

      const formData = new FormData()
      formData.append('file', file)
      const uploadRes = await uploadEmployeeProfilePhotoAction(employee.id, formData)
      if (!uploadRes.success || !uploadRes.path) {
        throw new Error(uploadRes.error || 'Failed to upload photo')
      }

      if (employee.profile_photo) {
        const supabase = createClient()
        await supabase.storage.from('employee-documents').remove([employee.profile_photo])
      }

      await updateEmployeeData(employee.id, { profile_photo: uploadRes.path })

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('profile-photo-updated', { detail: { photoUrl: uploadRes.publicUrl } }))
      }

      toast({ title: 'Success', description: 'Profile photo updated!' })
      router.refresh()
    } catch (error: any) {
      toast({ title: 'Error', description: error.message || 'Failed to upload photo', variant: 'destructive' })
      setLocalPhotoUrl(null)
    } finally {
      setIsUploadingPhoto(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const photoUrl = resolvePhotoUrl(employee.profile_photo) || null

  const profileCompletion = 100
  const formattedJoined = employee.joining_date
    ? formatProbationDateDisplay(employee.joining_date, '-')
    : '-'

  // ec is now parsed at the top using initialEc, but we can reuse it here for any other purposes if needed, though it's already in personalForm.

  const formatDateDisplay = (dateStr: string | null | undefined) => {
    return formatDateReadable(dateStr, '-')
  }

  const formatGenderDisplay = (val: string | null | undefined) => {
    if (!val) return '-'
    return val.charAt(0).toUpperCase() + val.slice(1).toLowerCase()
  }

  // --- Field renderers ---
  const iconThemeMap: Record<string, string> = {
    blue: 'bg-blue-500/10 text-blue-500 dark:text-blue-400',
    emerald: 'bg-emerald-500/10 text-emerald-500 dark:text-emerald-400',
    amber: 'bg-amber-500/10 text-amber-500 dark:text-amber-400',
    purple: 'bg-purple-500/10 text-purple-500 dark:text-purple-400',
    rose: 'bg-rose-500/10 text-rose-500 dark:text-rose-400',
    indigo: 'bg-indigo-500/10 text-indigo-500 dark:text-indigo-400',
    orange: 'bg-orange-500/10 text-orange-500 dark:text-orange-400',
    cyan: 'bg-cyan-500/10 text-cyan-500 dark:text-cyan-400',
    muted: 'bg-muted/60 text-muted-foreground',
  }

  const renderInfoCard = (icon: React.ReactNode, label: string, value: string | null | undefined, theme: string = 'muted') => (
    <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-border/40 bg-card/60 hover:bg-card transition-colors">
      <div className={cn("w-7 h-7 rounded-md flex items-center justify-center shrink-0", iconThemeMap[theme] || iconThemeMap.muted)}>
        {React.isValidElement(icon) ? React.cloneElement(icon as any, { className: 'w-4 h-4' }) : icon}
      </div>
      <div className="flex flex-col min-w-0">
        <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider leading-none mb-0.5">{label}</span>
        <span className="text-[13px] font-semibold text-foreground break-all leading-tight">{value || '-'}</span>
      </div>
    </div>
  )

  const renderEditableCard = (icon: React.ReactNode, label: string, value: any, isEditing: boolean, fieldKey: string, formState: any, setFormState: any, type: string = 'text', theme: string = 'muted') => (
    <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-border/40 bg-card/60 hover:bg-card transition-colors">
      <div className={cn("w-7 h-7 rounded-md flex items-center justify-center shrink-0", iconThemeMap[theme] || iconThemeMap.muted)}>
        {React.isValidElement(icon) ? React.cloneElement(icon as any, { className: 'w-4 h-4' }) : icon}
      </div>
      <div className="flex flex-col min-w-0 flex-1">
        <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider leading-none mb-0.5">{label}</span>
        {isEditing ? (
          type === 'date' ? (
            <DatePicker
              value={formState[fieldKey]}
              onChange={val => setFormState((prev: any) => ({ ...prev, [fieldKey]: val }))}
              placeholder="dd/mm/yyyy"
              className="h-7 text-xs bg-transparent border-border"
            />
          ) : (
            <Input
              type={type}
              className="h-7 text-xs bg-transparent border-border"
              value={formState[fieldKey] ?? ''}
              onChange={e => setFormState((prev: any) => ({ ...prev, [fieldKey]: e.target.value }))}
            />
          )
        ) : (
          <span className="text-[13px] font-semibold text-foreground break-all leading-tight">
            {type === 'date' && value ? formatDateReadable(value, '-') : (value || '-')}
          </span>
        )}
      </div>
    </div>
  )

  // --- Section header with Edit button ---
  const renderSectionHeader = (icon: React.ReactNode, title: string, isEditing: boolean, onEdit: () => void, onCancel: () => void, onSave: () => void, isSaving: boolean, theme: string = 'muted') => (
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-center gap-2.5">
        <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center", iconThemeMap[theme] || iconThemeMap.muted)}>
          {React.isValidElement(icon) ? React.cloneElement(icon as any, { className: 'w-4 h-4' }) : icon}
        </div>
        <h3 className="font-bold text-base text-foreground">{title}</h3>
      </div>
    </div>
  )

  // --- Profile sidebar card (left column) ---
  const renderProfileCard = () => (
    <div className="w-full lg:w-[250px] shrink-0 space-y-4">
      {/* Profile Card */}
      <div className="bg-card border border-border/40 rounded-2xl p-4 shadow-sm">
        {/* Edit Profile button removed */}

        {/* Photo */}
        <div className="flex flex-col items-center">
          <div className="w-[108px] h-[108px] rounded-full overflow-hidden bg-muted border-[3px] border-border/30 shadow-lg mb-4 relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
            {localPhotoUrl || photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={localPhotoUrl || photoUrl!} alt={`${employee.first_name} ${employee.last_name}`} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-4xl font-bold text-muted-foreground bg-input">
                {employee.first_name[0]}{employee.last_name[0]}
              </div>
            )}
            <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-full">
              {isUploadingPhoto ? <Loader2 className="w-6 h-6 text-white animate-spin" /> : <Camera className="w-6 h-6 text-white" />}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoUpload}
              disabled={isUploadingPhoto}
            />
          </div>

          {/* Name + Status */}
          <div className="flex flex-col items-center gap-2 mb-4 w-full">
            <h2 className="text-xl font-bold text-foreground text-center leading-tight max-w-full break-words">
              {employee.first_name} {employee.last_name}
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground font-mono">{employee.employee_id_number || 'N/A'}</span>
              <Badge className={cn(
                "text-[10px] px-2 py-0 h-5 font-semibold",
                employmentStatus === 'Inactive' || employmentStatus === 'Terminated'
                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/25 hover:bg-rose-500/20"
                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/25 hover:bg-emerald-500/20"
              )}>
                {employmentStatus} <span className={cn(
                  "inline-block w-1.5 h-1.5 rounded-full ml-1",
                  employmentStatus === 'Inactive' || employmentStatus === 'Terminated'
                    ? "bg-rose-400"
                    : "bg-emerald-400"
                )} />
              </Badge>
              <HodStatusBadge employee={employee} isHod={isHod} />
            </div>
          </div>
        </div>

        {/* Department, Designation & Joined Date */}
        <div className="flex flex-col gap-3 mb-4 p-3 rounded-xl border border-border/40 bg-card/40">
          {/* Department */}
          <div className="flex items-center gap-2.5 w-full">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
              <Code2 className="w-3.5 h-3.5 text-indigo-700 dark:text-indigo-400" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-muted-foreground font-medium mb-0.5">Department</div>
              <div className="text-xs font-bold text-foreground leading-none truncate">{employee.department || '-'}</div>
            </div>
          </div>

          {/* Designation */}
          <div className="flex items-center gap-2.5 w-full">
            <div className="w-8 h-8 rounded-lg bg-muted/30 border border-border/40 flex items-center justify-center shrink-0">
              <Briefcase className="w-3.5 h-3.5 text-muted-foreground" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-muted-foreground font-medium mb-0.5">Designation</div>
              <div className="text-xs font-bold text-foreground leading-none truncate">{employee.job_title || employee.designation || '-'}</div>
            </div>
          </div>

          {/* Joining Date */}
          <div className="flex items-center gap-2.5 w-full">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <CalendarDays className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-muted-foreground font-medium mb-0.5">Joining Date</div>
              <div className="text-xs font-bold text-foreground leading-none truncate">{formattedJoined}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="bg-card border border-border/40 rounded-2xl p-4 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Zap className="w-4 h-4 text-foreground" />
          <h4 className="font-bold text-sm text-foreground">Quick Actions</h4>
        </div>
        <div className="flex flex-col gap-2">
          {(isEditingPersonalAddress || isEditingContactEmergency || isEditingProfessional) ? (
            <button
              className="flex items-center gap-2.5 w-full text-left px-3 py-2.5 rounded-xl text-sm bg-foreground text-background hover:bg-foreground/90 transition-colors cursor-pointer"
              onClick={handleSaveAll}
              disabled={isSavingAll || isSavingPersonalAddress || isSavingContactEmergency || isSavingProfessional}
            >
              {(isSavingAll || isSavingPersonalAddress || isSavingContactEmergency || isSavingProfessional) ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              {(isSavingAll || isSavingPersonalAddress || isSavingContactEmergency || isSavingProfessional) ? 'Saving...' : 'Save Employee'}
            </button>
          ) : (
            <button
              className="flex items-center gap-2.5 w-full text-left px-3 py-2.5 rounded-xl text-sm text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer"
              onClick={() => {
                setIsEditingPersonalAddress(true)
                setIsEditingContactEmergency(true)
                setIsEditingProfessional(true)
              }}
            >
              <Edit2 className="w-3.5 h-3.5" /> Edit Employee
            </button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowIdCardModal(true)}
            className="flex items-center justify-start gap-2.5 w-full text-left px-3 py-2.5 h-auto rounded-xl text-sm font-medium text-foreground hover:bg-muted/60 transition-colors cursor-pointer border-border"
          >
            <CreditCard className="w-4 h-4 text-primary" />
            <span>View Digital ID Card</span>
          </Button>
          <ChangePasswordAction employee={employee} />
          <HodAssignmentAction employee={employee} onHodChange={setIsHod} />
          <DeactivateEmployeeAction
            employee={employee}
            currentStatus={employmentStatus}
            onStatusChange={setEmploymentStatus}
          />
        </div>
      </div>

      {/* Comp-Off Final Settlement Summary (HR / Admin only, Offboarded Employees) */}
      {isAdminOrHr && isOffboardedEmployee && (
        <div className="bg-card border border-amber-500/25 rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <h4 className="font-bold text-xs text-foreground">Comp-Off Final Settlement</h4>
            </div>
            {compOffLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
            ) : compOffSettlement?.isAlreadySettled ? (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                Settled
              </Badge>
            ) : (compOffSettlement?.remainingCompHours ?? 0) > 0 ? (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400">
                Pending
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-border text-muted-foreground">
                0h Balance
              </Badge>
            )}
          </div>

          {compOffSettlement && (
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Remaining Hours</span>
                <span className="font-mono font-semibold text-foreground">{compOffSettlement.remainingCompHours}h</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Hourly Rate</span>
                <span className="font-mono font-semibold text-foreground">₹{compOffSettlement.currentHourlySalary.toFixed(2)}/hr</span>
              </div>
              <div className="flex items-center justify-between pt-1.5 border-t border-border/50">
                <span className="font-semibold text-foreground">Payable Amount</span>
                <span className="font-mono font-bold text-amber-700 dark:text-amber-400">₹{compOffSettlement.compHoursSalary.toFixed(2)}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )

  return (
    <div className="flex flex-col w-full min-w-0">
      {/* Tabs */}
      <Tabs defaultValue="personal-info" className="w-full max-w-full min-w-0" style={{ maxWidth: '100%' }}>
        <div className="mb-6 flex items-center gap-1.5 sm:gap-2 w-full flex-nowrap">
          {/* Back Button */}
          <button
            type="button"
            onClick={() => router.push('/employees')}
            className="shrink-0 inline-flex items-center gap-1.5 h-8 sm:h-9 px-[9px] sm:px-[11px] rounded-xl border border-border/50 dark:border-zinc-800/80 bg-card/40 dark:bg-zinc-950/60 text-xs font-medium text-foreground/80 hover:text-foreground hover:bg-muted/40 hover:border-border transition-all cursor-pointer select-none"
          >
            <ChevronLeft className="w-3.5 h-3.5 shrink-0 text-foreground/80" />
            <span>Back</span>
          </button>

          {/* Single Horizontal Line Tabs (Responsive, screen-size adaptive) */}
          <TabsList
            className="bg-card/40 dark:bg-zinc-950/60 h-8 sm:h-9 group-data-horizontal/tabs:h-8 sm:group-data-horizontal/tabs:h-9 p-0.5 sm:p-1 border border-border/50 dark:border-zinc-800/80 inline-flex items-center justify-start flex-nowrap rounded-xl w-auto max-w-full gap-1.5 shrink-0 overflow-x-auto no-scrollbar"
          >
            {[
              { value: 'personal-info', label: 'Personal', fullLabel: 'Personal Info', icon: User },
              { value: 'professional-info', label: 'Professional', fullLabel: 'Professional Info', icon: Briefcase },
              { value: 'documents', label: 'Documents', fullLabel: 'Documents', icon: FileText },
              { value: 'attendance', label: 'Attendance', fullLabel: 'Attendance', icon: Calendar },
              ...(isAdminOrHr
                ? [{ value: 'salary-and-hike', label: 'Salary Slip', fullLabel: 'Salary Slip', icon: CreditCard }]
                : []),
              { value: 'onboarding', label: 'Onboarding', fullLabel: 'Onboarding', icon: Users },
              { value: 'performance', label: 'Performance', fullLabel: 'Performance', icon: BarChart3 },
              { value: 'activity', label: 'Activity', fullLabel: 'Activity', icon: Bell },
            ].map(tab => {
              const Icon = tab.icon
              return (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="h-7 sm:h-7.5 px-[8px] sm:px-[10px] xl:px-[12px] 2xl:px-[13px] rounded-lg text-[11px] sm:text-[11.5px] 2xl:text-xs font-medium transition-all whitespace-nowrap inline-flex items-center gap-1.5 text-muted-foreground dark:text-zinc-400 hover:text-foreground hover:bg-transparent border border-transparent data-[state=active]:border-zinc-500/80 dark:data-[state=active]:border-zinc-600/90 data-[state=active]:bg-card dark:data-[state=active]:bg-zinc-900/90 data-[state=active]:text-foreground data-[state=active]:shadow-xs data-active:border-zinc-500/80 dark:data-active:border-zinc-600/90 data-active:bg-card dark:data-active:bg-zinc-900/90 data-active:text-foreground data-active:shadow-xs after:hidden shrink-0"
                >
                  <Icon className="w-3.5 h-3.5 shrink-0 opacity-80 data-[state=active]:opacity-100 data-active:opacity-100" />
                  <span>
                    {tab.label}
                    {tab.fullLabel !== tab.label && (
                      <span className="hidden 2xl:inline">
                        {tab.fullLabel.slice(tab.label.length)}
                      </span>
                    )}
                  </span>
                </TabsTrigger>
              )
            })}
          </TabsList>
        </div>

        {/* ============ PERSONAL INFO TAB ============ */}
        <TabsContent value="personal-info" className="m-0">
          <div className="flex flex-col lg:flex-row gap-5">
            {renderProfileCard()}

            {/* Right content */}
            <div className="flex-1 space-y-5 min-w-0">
              {/* 1. Personal & Address Information Card */}
              <div className="bg-card/40 dark:bg-zinc-950/40 border border-border/40 dark:border-zinc-800/80 rounded-2xl p-5 shadow-sm">
                {/* Header */}
                <div className="flex items-center justify-between mb-4 gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-500/10 dark:bg-blue-950/40 border border-blue-500/20 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                      <Contact className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-base md:text-lg text-foreground leading-tight truncate">
                        Personal & Address Information
                      </h3>
                    </div>
                  </div>
                  {isEditingPersonalAddress && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleCancelPersonalAddress}
                        disabled={isSavingPersonalAddress}
                        className="h-8 px-3 rounded-full text-xs hover:bg-muted/50 cursor-pointer"
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        onClick={handleSavePersonalAddress}
                        disabled={isSavingPersonalAddress}
                        className="h-8 px-3.5 rounded-full bg-foreground text-background hover:bg-foreground/90 text-xs font-medium cursor-pointer"
                      >
                        {isSavingPersonalAddress ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        Save
                      </Button>
                    </div>
                  )}
                </div>

                {/* Personal details row (4 columns) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {/* First Name */}
                  <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none mb-1">
                        FIRST NAME
                      </span>
                      {isEditingPersonalAddress ? (
                        <Input
                          value={personalForm.first_name}
                          onChange={e => setPersonalForm(prev => ({ ...prev, first_name: e.target.value }))}
                          className="h-7 text-xs bg-background/50 border-border/60"
                          placeholder="First Name"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground truncate leading-tight">
                          {personalForm.first_name || '-'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Last Name */}
                  <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none mb-1">
                        LAST NAME
                      </span>
                      {isEditingPersonalAddress ? (
                        <Input
                          value={personalForm.last_name}
                          onChange={e => setPersonalForm(prev => ({ ...prev, last_name: e.target.value }))}
                          className="h-7 text-xs bg-background/50 border-border/60"
                          placeholder="Last Name"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground truncate leading-tight">
                          {personalForm.last_name || '-'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Date of Birth */}
                  <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
                      <CalendarIcon className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none mb-1 whitespace-nowrap">
                        DATE OF BIRTH
                      </span>
                      {isEditingPersonalAddress ? (
                        <DatePicker
                          value={personalForm.dob}
                          onChange={val => setPersonalForm(prev => ({ ...prev, dob: val }))}
                          placeholder="dd/mm/yyyy"
                          formatStr="dd/MM/yyyy"
                          className="h-7 text-xs bg-background/50 border-border/60"
                          endMonth={new Date()}
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground whitespace-nowrap leading-tight">
                          {formatDateDisplay(personalForm.dob)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Gender */}
                  <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none mb-1">
                        GENDER
                      </span>
                      {isEditingPersonalAddress ? (
                        <Select
                          value={personalForm.gender?.toLowerCase() || ''}
                          onValueChange={val => setPersonalForm(prev => ({ ...prev, gender: val || '' }))}
                        >
                          <SelectTrigger className="h-7 text-xs bg-background/50 border-border/60 capitalize">
                            <SelectValue placeholder="Select gender" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="male">Male</SelectItem>
                            <SelectItem value="female">Female</SelectItem>
                            <SelectItem value="other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="text-sm font-semibold text-foreground truncate leading-tight">
                          {formatGenderDisplay(personalForm.gender)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Subtle Horizontal Divider */}
                <div className="border-t border-border/30 dark:border-zinc-800/80 my-3.5" />

                {/* Address details row (3 columns with wider address field) */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  {/* Full Address */}
                  <div className="md:col-span-6 flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none mb-1">
                        ADDRESS
                      </span>
                      {isEditingPersonalAddress ? (
                        <Input
                          value={personalForm.address}
                          onChange={e => setPersonalForm(prev => ({ ...prev, address: e.target.value }))}
                          className="h-7 text-xs bg-background/50 border-border/60"
                          placeholder="Address"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground break-words leading-tight" title={personalForm.address || ''}>
                          {personalForm.address || '-'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* City */}
                  <div className="md:col-span-3 flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none mb-1">
                        CITY
                      </span>
                      {isEditingPersonalAddress ? (
                        <Input
                          value={personalForm.city}
                          onChange={e => setPersonalForm(prev => ({ ...prev, city: e.target.value }))}
                          className="h-7 text-xs bg-background/50 border-border/60"
                          placeholder="City"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground truncate leading-tight">
                          {personalForm.city || '-'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* PIN Code */}
                  <div className="md:col-span-3 flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
                      <Hash className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none mb-1">
                        PIN CODE
                      </span>
                      {isEditingPersonalAddress ? (
                        <Input
                          value={personalForm.pincode}
                          onChange={e => setPersonalForm(prev => ({ ...prev, pincode: e.target.value }))}
                          className="h-7 text-xs bg-background/50 border-border/60"
                          placeholder="PIN Code"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground truncate leading-tight">
                          {personalForm.pincode || '-'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Contact & Emergency Contact Card */}
              <div className="bg-card/40 dark:bg-zinc-950/40 border border-border/40 dark:border-zinc-800/80 rounded-2xl p-5 shadow-sm">
                {/* Header */}
                <div className="flex items-center justify-between mb-4 gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 dark:bg-emerald-950/40 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Phone className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-base md:text-lg text-foreground leading-tight truncate">
                        Contact & Emergency Contact
                      </h3>
                    </div>
                  </div>
                  {isEditingContactEmergency && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleCancelContactEmergency}
                        disabled={isSavingContactEmergency}
                        className="h-8 px-3 rounded-full text-xs hover:bg-muted/50 cursor-pointer"
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        onClick={handleSaveContactEmergency}
                        disabled={isSavingContactEmergency}
                        className="h-8 px-3.5 rounded-full bg-foreground text-background hover:bg-foreground/90 text-xs font-medium cursor-pointer"
                      >
                        {isSavingContactEmergency ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        Save
                      </Button>
                    </div>
                  )}
                </div>

                {/* Primary contact row (2 columns) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Personal Email */}
                  <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                      <Mail className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none mb-1">
                        PERSONAL EMAIL
                      </span>
                      {isEditingContactEmergency ? (
                        <Input
                          type="email"
                          value={personalForm.personal_email}
                          onChange={e => setPersonalForm(prev => ({ ...prev, personal_email: e.target.value }))}
                          className="h-7 text-xs bg-background/50 border-border/60"
                          placeholder="Personal Email"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground truncate leading-tight">
                          {personalForm.personal_email || '-'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Phone Number */}
                  <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                      <Phone className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none">
                          PHONE NUMBER
                        </span>
                        {isEditingContactEmergency && (
                          <span className="text-[10px] text-muted-foreground font-normal leading-none">
                            {getPhoneDigitBadge(personalForm.phone)}
                          </span>
                        )}
                      </div>
                      {isEditingContactEmergency ? (
                        <Input
                          type="tel"
                          value={personalForm.phone}
                          onChange={e => {
                            setPhoneError(false)
                            setPersonalForm(prev => ({ ...prev, phone: sanitizePhoneInput(e.target.value) }))
                          }}
                          onPaste={e => {
                            e.preventDefault()
                            setPhoneError(false)
                            const pasted = e.clipboardData.getData('text')
                            setPersonalForm(prev => ({ ...prev, phone: sanitizePhoneInput(pasted) }))
                          }}
                          className={cn("h-7 text-xs bg-background/50 border-border/60", phoneError && "border-destructive focus-visible:border-destructive")}
                          placeholder="+91 1234567891 or 1234567891"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground truncate leading-tight">
                          {personalForm.phone || '-'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Subtle Horizontal Divider */}
                <div className="border-t border-border/30 dark:border-zinc-800/80 my-3.5" />

                {/* Emergency contact row (3 columns) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {/* Emergency Contact Name */}
                  <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none mb-1">
                        EMERGENCY CONTACT NAME
                      </span>
                      {isEditingContactEmergency ? (
                        <Input
                          value={personalForm.emergency_name}
                          onChange={e => setPersonalForm(prev => ({ ...prev, emergency_name: e.target.value }))}
                          className="h-7 text-xs bg-background/50 border-border/60"
                          placeholder="Contact Name"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground truncate leading-tight">
                          {personalForm.emergency_name || '-'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Relationship */}
                  <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20 flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none mb-1">
                        RELATIONSHIP
                      </span>
                      {isEditingContactEmergency ? (
                        <Input
                          value={personalForm.emergency_relationship}
                          onChange={e => setPersonalForm(prev => ({ ...prev, emergency_relationship: e.target.value }))}
                          className="h-7 text-xs bg-background/50 border-border/60"
                          placeholder="Relationship"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground truncate leading-tight">
                          {personalForm.emergency_relationship || '-'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Emergency Phone Number */}
                  <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-border/40 bg-card/60 dark:bg-zinc-900/40 hover:bg-card/80 transition-colors min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20 flex items-center justify-center shrink-0">
                      <Phone className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider leading-none">
                          EMERGENCY PHONE NUMBER
                        </span>
                        {isEditingContactEmergency && (
                          <span className="text-[10px] text-muted-foreground font-normal leading-none">
                            {getPhoneDigitBadge(personalForm.emergency_phone)}
                          </span>
                        )}
                      </div>
                      {isEditingContactEmergency ? (
                        <Input
                          type="tel"
                          value={personalForm.emergency_phone}
                          onChange={e => {
                            setEmergencyPhoneError(false)
                            setPersonalForm(prev => ({ ...prev, emergency_phone: sanitizePhoneInput(e.target.value) }))
                          }}
                          onPaste={e => {
                            e.preventDefault()
                            setEmergencyPhoneError(false)
                            const pasted = e.clipboardData.getData('text')
                            setPersonalForm(prev => ({ ...prev, emergency_phone: sanitizePhoneInput(pasted) }))
                          }}
                          className={cn("h-7 text-xs bg-background/50 border-border/60", emergencyPhoneError && "border-destructive focus-visible:border-destructive")}
                          placeholder="+91 1234567891 or 1234567891"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground truncate leading-tight">
                          {personalForm.emergency_phone || '-'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="professional-info" className="m-0 space-y-5">
          <div className="bg-card/40 dark:bg-zinc-950/40 border border-border/40 dark:border-zinc-800/80 rounded-2xl p-5 shadow-sm">
            {/* Header with Title and Edit/Save buttons */}
            <div className="flex items-center justify-between mb-5 pb-4 border-b border-border/40 gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 dark:bg-purple-950/40 border border-purple-500/20 text-purple-700 dark:text-purple-400 flex items-center justify-center shrink-0">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-base md:text-lg text-foreground leading-tight truncate">
                    Professional Information
                  </h3>
                  <p className="text-xs text-muted-foreground truncate">
                    Manage department, designation, employment details, and compensation.
                  </p>
                </div>
              </div>

              {isAdminOrHr && (
                isEditingProfessional ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleCancelProfessional}
                      disabled={isSavingProfessional}
                      className="h-8 px-3 rounded-full text-xs hover:bg-muted/50 cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={handleSaveProfessional}
                      disabled={isSavingProfessional}
                      className="h-8 px-3.5 rounded-full bg-foreground text-background hover:bg-foreground/90 text-xs font-medium cursor-pointer"
                    >
                      {isSavingProfessional ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                      )}
                      Save
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsEditingProfessional(true)}
                    className="h-8 px-3 rounded-full text-xs hover:bg-muted/50 cursor-pointer flex items-center gap-1.5 border-border/60 shrink-0"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    Edit Professional
                  </Button>
                )
              )}
            </div>
            <div className="space-y-6">
              {/* Employment Details */}
              <div className="space-y-3">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Briefcase className="w-4 h-4 text-purple-500 dark:text-purple-400" />
                    <h4 className="font-semibold text-sm">Employment Details</h4>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {renderEditableCard(<Hash className="w-4 h-4 text-muted-foreground" />, 'Employee ID', professionalForm.employee_id_number, isEditingProfessional, 'employee_id_number', professionalForm, setProfessionalForm, 'text', 'purple')}

                  {/* Department */}
                  <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-border/40 bg-card/60 hover:bg-card transition-colors">
                    <div className="w-7 h-7 rounded-md bg-purple-500/10 text-purple-500 dark:text-purple-400 flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider leading-none mb-0.5">Department</span>
                      {isEditingProfessional ? (
                        <Select
                          value={professionalForm.department || ''}
                          onValueChange={v => setProfessionalForm(p => ({ ...p, department: (v || '') as string, division: '', designation: '' }))}
                        >
                          <SelectTrigger className="h-8 bg-transparent border-border text-xs"><SelectValue placeholder="Select Department" /></SelectTrigger>
                          <SelectContent>
                            {DEPARTMENTS.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                            {professionalForm.department && !DEPARTMENTS.some(d => d.id === professionalForm.department) && (
                              <SelectItem value={professionalForm.department}>{professionalForm.department}</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      ) : <span className="text-sm font-semibold text-foreground">{professionalForm.department || '-'}</span>}
                    </div>
                  </div>

                  {/* Division */}
                  <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-border/40 bg-card/60 hover:bg-card transition-colors">
                    <div className="w-7 h-7 rounded-md bg-purple-500/10 text-purple-500 dark:text-purple-400 flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider leading-none mb-0.5">Division</span>
                      {isEditingProfessional ? (
                        <Select
                          value={professionalForm.division || ''}
                          onValueChange={v => setProfessionalForm(p => ({ ...p, division: (v || '') as string, designation: '' }))}
                          disabled={!professionalForm.department}
                        >
                          <SelectTrigger className="h-8 bg-transparent border-border text-xs"><SelectValue placeholder="Select Division" /></SelectTrigger>
                          <SelectContent>
                            {professionalForm.department && DIVISIONS[professionalForm.department]?.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                            {professionalForm.division && (!professionalForm.department || !DIVISIONS[professionalForm.department]?.some(d => d.id === professionalForm.division)) && (
                              <SelectItem value={professionalForm.division}>{professionalForm.division}</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      ) : <span className="text-sm font-semibold text-foreground">{professionalForm.division || '-'}</span>}
                    </div>
                  </div>

                  {/* Designation */}
                  <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-border/40 bg-card/60 hover:bg-card transition-colors">
                    <div className="w-7 h-7 rounded-md bg-purple-500/10 text-purple-500 dark:text-purple-400 flex items-center justify-center shrink-0">
                      <Briefcase className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider leading-none mb-0.5">Designation</span>
                      {isEditingProfessional ? (
                        <Select
                          value={professionalForm.designation || ''}
                          onValueChange={v => setProfessionalForm(p => ({ ...p, designation: (v || '') as string, job_title: (v || '') as string }))}
                          disabled={!professionalForm.division}
                        >
                          <SelectTrigger className="h-8 bg-transparent border-border text-xs"><SelectValue placeholder="Select Designation" /></SelectTrigger>
                          <SelectContent>
                            {professionalForm.division && DESIGNATIONS[professionalForm.division]?.map(d => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}
                            {professionalForm.designation && (!professionalForm.division || !DESIGNATIONS[professionalForm.division]?.some(d => d.name === professionalForm.designation)) && (
                              <SelectItem value={professionalForm.designation}>{professionalForm.designation}</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      ) : <span className="text-sm font-semibold text-foreground">{professionalForm.designation || '-'}</span>}
                    </div>
                  </div>
                  {/* Employment Type */}
                  <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-border/40 bg-card/60 hover:bg-card transition-colors">
                    <div className="w-7 h-7 rounded-md bg-purple-500/10 text-purple-500 dark:text-purple-400 flex items-center justify-center shrink-0">
                      <Briefcase className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider leading-none mb-0.5">Employment Type</span>
                      {isEditingProfessional ? (
                        <Select
                          value={professionalForm.employment_type || ''}
                          onValueChange={async v => {
                            const nextType = (v || '') as string
                            setProfessionalForm(p => ({
                              ...p,
                              employment_type: nextType,
                              ...(nextType === 'Intern' ? { salary: '' } : { stipend: '' })
                            }))
                            if (nextType === 'Part Time' && employee.employment_type !== 'Part Time' && employee.id) {
                              try {
                                const sb = createClient()
                                const { count } = await sb
                                  .from('leave_requests')
                                  .select('id', { count: 'exact', head: true })
                                  .eq('employee_id', employee.id)
                                  .eq('is_half_day', true)
                                  .in('status', ['Pending', 'Pending HR', 'Pending Admin'])
                                if ((count ?? 0) > 0) {
                                  toast({
                                    title: 'Pending Half-Day Requests Detected',
                                    description: `This employee has ${count} pending half-day leave/WFH request(s). Half-day requests are disabled for Part Time employees; please review or convert them to Full Day.`,
                                    variant: 'destructive',
                                  })
                                }
                              } catch {
                                // Non-blocking pre-check
                              }
                            }
                          }}
                        >
                          <SelectTrigger className="h-8 bg-transparent border-border text-xs">
                            <SelectValue placeholder="Select Type" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Full Time">Full Time</SelectItem>
                            <SelectItem value="Part Time">Part Time</SelectItem>
                            <SelectItem value="Contract">Contract</SelectItem>
                            <SelectItem value="Intern">Intern</SelectItem>
                            {professionalForm.employment_type && !['Full Time', 'Part Time', 'Contract', 'Intern'].includes(professionalForm.employment_type) && (
                              <SelectItem value={professionalForm.employment_type}>{professionalForm.employment_type}</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="text-sm font-semibold text-foreground">{professionalForm.employment_type || '-'}</span>
                      )}
                    </div>
                  </div>

                  {/* Date of Joining with project DatePicker */}
                  <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-border/40 bg-card/60 hover:bg-card transition-colors">
                    <div className="w-7 h-7 rounded-md bg-purple-500/10 text-purple-500 dark:text-purple-400 flex items-center justify-center shrink-0">
                      <CalendarIcon className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider leading-none mb-0.5">Date of Joining</span>
                      {isEditingProfessional ? (
                        <DatePicker
                          value={professionalForm.joining_date}
                          onChange={val => setProfessionalForm(prev => ({ ...prev, joining_date: val }))}
                          placeholder="dd/mm/yyyy"
                          formatStr="dd/MM/yyyy"
                          className="h-8 text-xs bg-transparent border-border"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-foreground">
                          {formatDateDisplay(professionalForm.joining_date)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Compensation: Stipend for Intern, Salary otherwise */}
                  {professionalForm.employment_type === 'Intern'
                    ? renderEditableCard(<Banknote className="w-4 h-4" />, 'Stipend', professionalForm.stipend ? ('₹' + professionalForm.stipend) : '-', isEditingProfessional, 'stipend', professionalForm, setProfessionalForm, 'text', 'emerald')
                    : renderEditableCard(<Banknote className="w-4 h-4" />, 'Salary', professionalForm.salary ? ('₹' + professionalForm.salary) : '-', isEditingProfessional, 'salary', professionalForm, setProfessionalForm, 'text', 'emerald')
                  }
                </div>
              </div>

              {/* Work Contact */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
                  <h4 className="font-semibold text-sm">Work Contact</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {renderEditableCard(<Mail className="w-4 h-4" />, 'Work Email', professionalForm.email, isEditingProfessional, 'email', professionalForm, setProfessionalForm, 'email', 'cyan')}
                  {renderEditableCard(<MapPin className="w-4 h-4" />, 'Work Location', professionalForm.work_location, isEditingProfessional, 'work_location', professionalForm, setProfessionalForm, 'text', 'amber')}
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ============ DOCUMENTS TAB ============ */}
        <TabsContent value="documents" className="m-0 space-y-5">
          <DocumentUploadSection
            title="Uploaded Documents"
            description="Files and documents related to the employee."
            documents={(documentsList || []).map((doc: any, idx: number) => ({
              id: doc.id || String(idx),
              name: typeof doc === 'string' ? doc : doc.name || 'Document',
              url: typeof doc === 'string' ? doc : doc.url,
              path: typeof doc === 'object' ? doc.path : undefined,
              size: typeof doc === 'object' ? doc.size : undefined,
              type: typeof doc === 'object' ? doc.type : undefined,
              created_at: typeof doc === 'object' ? doc.created_at : undefined,
              raw: doc,
            }))}
            onUpload={uploadFiles}
            onView={(doc, idx) => {
              const currentDocs = Array.isArray(documentsList) ? documentsList : []
              handleViewDocument(null, currentDocs[idx] || doc.raw || doc)
            }}
            onSaveEdit={handleSaveEditDocument}
            onDelete={(_, idx) => handleDeleteDocument(idx)}
            isUploading={isUploadingDoc}
            accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.zip"
            maxSizeBytes={5 * 1024 * 1024}
            maxSizeLabel="5MB"
            uploadButtonText="Upload"
          />
        </TabsContent>

        {/* ============ ONBOARDING TAB ============ */}
        <TabsContent value="onboarding" className="m-0 space-y-5">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-muted/60 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-foreground" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-foreground">Onboarding Status</h3>
              <p className="text-xs text-muted-foreground">Progress and important dates.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-card/30 border border-border/30 rounded-2xl p-6 flex flex-col items-center justify-center">
              <div className="font-semibold mb-6">Profile Completion</div>
              <div className="w-32 h-32 relative flex items-center justify-center mb-4">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="10" className="text-input" />
                  <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="10" strokeDasharray={`${profileCompletion * 2.827} 282.7`} className="text-foreground" strokeLinecap="round" />
                </svg>
                <div className="absolute font-bold text-3xl text-foreground">{profileCompletion}%</div>
              </div>
              <div className="text-center">
                <div className="font-bold text-foreground">Profile Complete</div>
                <div className="text-xs text-muted-foreground mt-1">All information has been provided.</div>
              </div>
            </div>

            <div className="bg-card/30 border border-border/30 rounded-2xl p-6">
              <div className="flex items-center justify-between mb-6 gap-2">
                <div className="font-semibold flex items-center gap-2 text-foreground">
                  <CalendarDays className="w-5 h-5 text-indigo-700 dark:text-indigo-400" />
                  Important Dates
                </div>
                {isAdminOrHr && !isEditingProbation && employee.employment_type === 'Full Time' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsEditingProbation(true)}
                    className="h-8 px-3 rounded-xl border-border/60 hover:bg-muted/60 text-xs font-medium gap-1.5 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    Edit Details
                  </Button>
                )}
                {isAdminOrHr && isEditingProbation && employee.employment_type === 'Full Time' && (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleCancelProbation}
                      disabled={isSavingProbation}
                      className="h-8 px-3 rounded-full text-xs hover:bg-muted/50 cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={handleSaveProbation}
                      disabled={isSavingProbation}
                      className="h-8 px-3.5 rounded-full bg-foreground text-background hover:bg-foreground/90 text-xs font-medium cursor-pointer"
                    >
                      {isSavingProbation ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                      )}
                      Save Changes
                    </Button>
                  </div>
                )}
              </div>

              {employee.employment_type && employee.employment_type !== 'Full Time' && (
                <div className="mb-4 flex items-center gap-2 p-2.5 rounded-xl bg-muted/40 border border-border/50 text-xs text-muted-foreground">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Probation tracking is only available for Full Time employees ({employee.employment_type} employees have Probation disabled).</span>
                </div>
              )}

              {isEditingProbation && !employee.joining_date && (
                <div className="mb-4 flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Date of Joining is missing</span>
                    <p className="text-[11px] text-amber-700 dark:text-amber-400/80 mt-0.5">
                      To auto-calculate the probation end date, please specify a joining date in the Professional tab. You can also manually select an end date below.
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {/* Date of Joining */}
                <div className="flex items-center justify-between p-3 rounded-xl border border-border/40 bg-card/60">
                  <div className="text-sm text-muted-foreground">Date of Joining</div>
                  <div className="text-sm font-semibold">
                    {employee.joining_date ? (
                      formattedJoined
                    ) : (
                      <span className="text-xs text-muted-foreground italic">Not set</span>
                    )}
                  </div>
                </div>

                {/* Probation Duration */}
                <div className="flex items-center justify-between p-3 rounded-xl border border-border/40 bg-card/60 gap-4">
                  <div className="min-w-0">
                    <div className="text-sm text-muted-foreground">Probation Duration</div>
                    {isEditingProbation && (
                      <div className="text-[11px] text-muted-foreground/70">e.g. 3, 6, or 12 months</div>
                    )}
                  </div>
                  {isEditingProbation ? (
                    <div className="shrink-0 w-44">
                      <Select
                        value={
                          probationForm.probation_period
                            ? ['1 Month', '2 Months', '3 Months', '6 Months', '9 Months', '12 Months'].includes(probationForm.probation_period)
                              ? probationForm.probation_period
                              : 'custom'
                            : 'none'
                        }
                        onValueChange={handleDurationChange}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background/50 border-border/60">
                          <SelectValue placeholder="Select duration" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None / No Probation</SelectItem>
                          <SelectItem value="1 Month">1 Month</SelectItem>
                          <SelectItem value="2 Months">2 Months</SelectItem>
                          <SelectItem value="3 Months">3 Months</SelectItem>
                          <SelectItem value="6 Months">6 Months</SelectItem>
                          <SelectItem value="9 Months">9 Months</SelectItem>
                          <SelectItem value="12 Months">12 Months (1 Year)</SelectItem>
                          <SelectItem value="custom">Custom</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <div>
                      {employee.probation_period ? (
                        <Badge variant="outline" className="text-xs font-semibold bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/20">
                          {employee.probation_period}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">Not set</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Probation End Date */}
                <div className="flex items-center justify-between p-3 rounded-xl border border-border/40 bg-card/60 gap-4">
                  <div className="min-w-0">
                    <div className="text-sm text-muted-foreground">Probation End Date</div>
                    {isEditingProbation && (
                      <div className="text-[11px] text-muted-foreground/70">Pick or adjust date</div>
                    )}
                  </div>
                  {isEditingProbation ? (
                    <div className="shrink-0 w-48">
                      <DatePicker
                        value={probationForm.probation_end_date}
                        onChange={handleEndDateChange}
                        placeholder="Pick end date"
                        className="h-8 text-xs bg-background/50 border-border/60"
                        isClearable={true}
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      {employee.probation_end_date ? (
                        <>
                          <span className="text-sm font-semibold">
                            {formatProbationDateDisplay(employee.probation_end_date)}
                          </span>
                          {(() => {
                            const status = getProbationStatus(employee.probation_end_date)
                            if (status.status === 'none') return null
                            return (
                              <Badge
                                className={cn(
                                  "text-[10px] px-2 py-0.5 h-5 font-semibold",
                                  status.status === 'active'
                                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/25"
                                    : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/25"
                                )}
                              >
                                {status.label}
                              </Badge>
                            )
                          })()}
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">Not set</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Helper hint when auto-calculated */}
                {isEditingProbation && employee.joining_date && probationForm.probation_period && probationForm.probation_period !== 'Custom' && probationForm.probation_end_date && (
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground px-1">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-700 dark:text-indigo-400 shrink-0" />
                    <span>Auto-calculated: {formattedJoined} + {probationForm.probation_period}. You can also adjust manually.</span>
                  </div>
                )}

                {/* Employment Type */}
                <div className="flex items-center justify-between p-3 rounded-xl border border-border/40 bg-card/60">
                  <div className="text-sm text-muted-foreground">Employment Type</div>
                  <div className="text-sm font-semibold">{employee.employment_type || '-'}</div>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ============ SALARY & HIKE TAB (Admin / HR only) ============ */}
        {isAdminOrHr && (
          <TabsContent value="salary-and-hike" className="m-0">
            <SalaryAndHikeTab employee={employee} />
          </TabsContent>
        )}

        {/* ============ ATTENDANCE TAB ============ */}
        <TabsContent value="attendance" className="m-0">
          <EmployeeAttendanceCalendar employee={employee} />
        </TabsContent>

        <TabsContent value="leave-and-time-off" className="m-0">
          <div className="p-12 text-center text-muted-foreground border border-dashed border-border/40 rounded-2xl bg-card/20">
            <CalendarIcon className="w-12 h-12 mx-auto mb-4 opacity-20 text-rose-500" />
            <p className="font-medium text-foreground">Leave & Time Off module pending</p>
            <p className="mt-1 text-xs text-muted-foreground">This section will show leave history.</p>
          </div>
        </TabsContent>

        <TabsContent value="performance" className="m-0">
          <div className="p-12 text-center text-muted-foreground border border-dashed border-border/40 rounded-2xl bg-card/20">
            <Activity className="w-12 h-12 mx-auto mb-4 opacity-20 text-amber-500" />
            <p className="font-medium text-foreground">Performance module pending</p>
            <p className="mt-1 text-xs text-muted-foreground">This section will show performance reviews.</p>
          </div>
        </TabsContent>

        {/* ============ ACTIVITY / SECURITY AUDIT TAB ============ */}
        <TabsContent value="activity" className="m-0">
          <EmployeeSecurityAuditTab employee={employee} />
        </TabsContent>

      </Tabs>

      {/* Staff ID Badge Modal */}
      {showIdCardModal && (
        <EmployeeIdCardModal
          isOpen={showIdCardModal}
          onClose={() => setShowIdCardModal(false)}
          employee={idCardData}
        />
      )}
    </div>
  )
}


