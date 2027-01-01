'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AlertTriangle, ExternalLink, Loader2, ArrowRight, ArrowLeft, Check, ChevronDown, X, Search } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import {
  SALES_LOST_REASONS,
  SALES_SOURCES,
  SALES_STATUSES,
  type SalesDuplicateMatch,
  type SalesLead,
  type SalesLostReason,
  type SalesOwnerOption,
  type SalesRequirement,
  type SalesSource,
  type SalesStatus,
} from '@/types/sales'
import {
  CONTENT_SERVICES,
  DEVELOPMENT_SERVICE_GROUPS,
} from '@/lib/constants/project-services'
import {
  getTodayISTDateString,
  isOpenSalesStatus,
} from '@/lib/validations/sales'
import {
  checkSalesLeadDuplicatesAction,
  createSalesLeadAction,
  updateSalesLeadAction,
} from '@/lib/actions/sales'

const LEAD_DRAFT_STORAGE_KEY = 'triples_sales_lead_draft_v1'

interface LeadFormDraft {
  step: 1 | 2
  name: string
  businessName: string
  contactNo: string
  email: string
  whatsappSame: boolean
  whatsappNo: string
  linkedinUrl: string
  location: string
  requirements: SalesRequirement[]
  extraDetails: string
  source: SalesSource
  status: SalesStatus
  ownerId: string
  nextFollowUpDate: string
  finalDealValue: string
  lostReason: SalesLostReason | ''
  lostReasonNote: string
}

interface LeadFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lead?: SalesLead | null
  owners: SalesOwnerOption[]
  onSuccess?: (lead: SalesLead) => void
}

export function LeadFormModal({
  open,
  onOpenChange,
  lead,
  owners,
  onSuccess,
}: LeadFormModalProps) {
  const router = useRouter()
  const isEdit = Boolean(lead)
  const [submitting, setSubmitting] = useState(false)
  const [step, setStep] = useState<1 | 2>(1)

  const [name, setName] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [contactNo, setContactNo] = useState('')
  const [email, setEmail] = useState('')
  const [whatsappSame, setWhatsappSame] = useState(false)
  const [whatsappNo, setWhatsappNo] = useState('')
  const [linkedinUrl, setLinkedinUrl] = useState('')
  const [location, setLocation] = useState('')
  const [requirements, setRequirements] = useState<SalesRequirement[]>(['Website Development'])
  const [extraDetails, setExtraDetails] = useState('')
  const [source, setSource] = useState<SalesSource>('LinkedIn')
  const [status, setStatus] = useState<SalesStatus>('New')
  const [ownerId, setOwnerId] = useState('')
  const [nextFollowUpDate, setNextFollowUpDate] = useState(getTodayISTDateString())
  const [finalDealValue, setFinalDealValue] = useState('')
  const [lostReason, setLostReason] = useState<SalesLostReason | ''>('')
  const [lostReasonNote, setLostReasonNote] = useState('')

  const [duplicates, setDuplicates] = useState<SalesDuplicateMatch[]>([])
  const [confirmDuplicate, setConfirmDuplicate] = useState(false)
  const [servicesOpen, setServicesOpen] = useState(false)
  const [serviceSearch, setServiceSearch] = useState('')
  const [hasDraft, setHasDraft] = useState(false)

  const clearDraftStorage = () => {
    try {
      localStorage.removeItem(LEAD_DRAFT_STORAGE_KEY)
    } catch {
      // ignore storage errors
    }
    setHasDraft(false)
  }

  const resetCreateForm = () => {
    setStep(1)
    setName('')
    setBusinessName('')
    setContactNo('')
    setEmail('')
    setWhatsappSame(true)
    setWhatsappNo('')
    setLinkedinUrl('')
    setLocation('')
    setRequirements(['Website Development'])
    setExtraDetails('')
    setSource('LinkedIn')
    setStatus('New')
    setOwnerId(owners[0]?.id || '')
    setNextFollowUpDate(getTodayISTDateString())
    setFinalDealValue('')
    setLostReason('')
    setLostReasonNote('')
    setDuplicates([])
    setConfirmDuplicate(false)
  }

  const hasEnteredDraftData = () =>
    Boolean(
      name.trim() ||
        businessName.trim() ||
        contactNo.trim() ||
        email.trim() ||
        whatsappNo.trim() ||
        linkedinUrl.trim() ||
        location.trim() ||
        extraDetails.trim()
    )

  useEffect(() => {
    if (!open) return
    if (lead) {
      setStep(1)
      setName(lead.name)
      setBusinessName(lead.business_name || '')
      setContactNo(lead.contact_no || '')
      setEmail(lead.email || '')
      setWhatsappSame(lead.whatsapp_same_as_contact)
      setWhatsappNo(lead.whatsapp_no || '')
      setLinkedinUrl(lead.linkedin_url || '')
      setLocation(lead.location)
      setRequirements(lead.requirements?.length ? lead.requirements : ['Other'])
      setExtraDetails(lead.extra_details || '')
      setSource(lead.source)
      setStatus(lead.status)
      setOwnerId(lead.owner_id || '')
      setNextFollowUpDate(lead.next_follow_up_date || getTodayISTDateString())
      setFinalDealValue(lead.final_deal_value != null ? String(lead.final_deal_value) : '')
      setLostReason(lead.lost_reason || '')
      setLostReasonNote(lead.lost_reason_note || '')
      setDuplicates([])
      setConfirmDuplicate(false)
      setHasDraft(false)
    } else {
      let restored = false
      try {
        const raw = localStorage.getItem(LEAD_DRAFT_STORAGE_KEY)
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<LeadFormDraft>
          setStep(parsed.step === 2 ? 2 : 1)
          setName(parsed.name || '')
          setBusinessName(parsed.businessName || '')
          setContactNo(parsed.contactNo || '')
          setEmail(parsed.email || '')
          setWhatsappSame(parsed.whatsappSame ?? true)
          setWhatsappNo(parsed.whatsappNo || '')
          setLinkedinUrl(parsed.linkedinUrl || '')
          setLocation(parsed.location || '')
          setRequirements(
            Array.isArray(parsed.requirements) && parsed.requirements.length > 0
              ? parsed.requirements
              : ['Website Development']
          )
          setExtraDetails(parsed.extraDetails || '')
          setSource(parsed.source || 'LinkedIn')
          setStatus(parsed.status || 'New')
          setOwnerId(parsed.ownerId || owners[0]?.id || '')
          setNextFollowUpDate(parsed.nextFollowUpDate || getTodayISTDateString())
          setFinalDealValue(parsed.finalDealValue || '')
          setLostReason(parsed.lostReason || '')
          setLostReasonNote(parsed.lostReasonNote || '')
          setDuplicates([])
          setConfirmDuplicate(false)
          setHasDraft(true)
          restored = true
        }
      } catch {
        // ignore invalid draft
      }

      if (!restored) {
        resetCreateForm()
        setHasDraft(false)
      }
    }
  }, [open, lead, owners])

  // Auto-save draft while creating a new lead
  useEffect(() => {
    if (!open || isEdit) return
    const hasContent = Boolean(
      name.trim() ||
        businessName.trim() ||
        contactNo.trim() ||
        email.trim() ||
        whatsappNo.trim() ||
        linkedinUrl.trim() ||
        location.trim() ||
        extraDetails.trim()
    )
    try {
      if (!hasContent) {
        localStorage.removeItem(LEAD_DRAFT_STORAGE_KEY)
        return
      }
      const draft: LeadFormDraft = {
        step,
        name,
        businessName,
        contactNo,
        email,
        whatsappSame,
        whatsappNo,
        linkedinUrl,
        location,
        requirements,
        extraDetails,
        source,
        status,
        ownerId,
        nextFollowUpDate,
        finalDealValue,
        lostReason,
        lostReasonNote,
      }
      localStorage.setItem(LEAD_DRAFT_STORAGE_KEY, JSON.stringify(draft))
    } catch {
      // ignore storage errors
    }
  }, [
    open,
    isEdit,
    step,
    name,
    businessName,
    contactNo,
    email,
    whatsappSame,
    whatsappNo,
    linkedinUrl,
    location,
    requirements,
    extraDetails,
    source,
    status,
    ownerId,
    nextFollowUpDate,
    finalDealValue,
    lostReason,
    lostReasonNote,
  ])

  // Live debounced duplicate check
  useEffect(() => {
    if (!open) return
    const trimmedPhone = contactNo.trim()
    const trimmedEmail = email.trim()
    if (!trimmedPhone && !trimmedEmail) {
      setDuplicates([])
      return
    }

    const timer = setTimeout(async () => {
      const res = await checkSalesLeadDuplicatesAction({
        contactNo: trimmedPhone || null,
        email: trimmedEmail || null,
        excludeLeadId: lead?.id || null,
      })
      if (res.success) {
        setDuplicates(res.duplicates)
      }
    }, 350)

    return () => clearTimeout(timer)
  }, [open, contactNo, email, lead?.id])

  const toggleRequirement = (req: SalesRequirement) => {
    setRequirements((prev) =>
      prev.includes(req) ? prev.filter((r) => r !== req) : [...prev, req]
    )
  }

  const validateStep1 = (): boolean => {
    if (!name.trim()) {
      toast.error('Lead Name is required.')
      return false
    }
    if (!location.trim()) {
      toast.error('Location (City & Country) is required.')
      return false
    }
    if (requirements.length === 0) {
      toast.error('Please select at least one service requirement.')
      return false
    }
    if (duplicates.length > 0 && !isEdit && !confirmDuplicate) {
      toast.error('Duplicate lead detected. Confirm "Save Anyway" or open the existing lead.')
      return false
    }
    return true
  }

  const handleNextStep = () => {
    if (validateStep1()) {
      setStep(2)
    }
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (step === 1) {
      handleNextStep()
      return
    }

    if (!validateStep1()) {
      setStep(1)
      return
    }
    if (isOpenSalesStatus(status) && !nextFollowUpDate) {
      toast.error('Next follow-up date is mandatory for open leads.')
      return
    }

    const selectedOwner = owners.find((o) => o.id === ownerId)

    setSubmitting(true)
    try {
      const payload = {
        name,
        business_name: businessName || null,
        contact_no: contactNo || null,
        email: email || null,
        whatsapp_same_as_contact: whatsappSame,
        whatsapp_no: whatsappSame ? contactNo || null : whatsappNo || null,
        location,
        requirements,
        extra_details: extraDetails || null,
        linkedin_url: linkedinUrl.trim() || null,
        source,
        status,
        owner_id: ownerId || null,
        owner_name: selectedOwner?.name || null,
        next_follow_up_date: isOpenSalesStatus(status) ? nextFollowUpDate : null,
        final_deal_value: status === 'Won' && finalDealValue ? Number(finalDealValue) : null,
        final_deal_currency: status === 'Won' ? 'INR' : null,
        lost_reason: status === 'Lost' ? lostReason || null : null,
        lost_reason_note: status === 'Lost' ? lostReasonNote || null : null,
        confirm_duplicate: confirmDuplicate,
      }

      const res = isEdit && lead
        ? await updateSalesLeadAction(lead.id, payload)
        : await createSalesLeadAction(payload)

      if (!res.success || !res.data) {
        if ('duplicates' in res && Array.isArray(res.duplicates) && res.duplicates.length > 0) {
          setDuplicates(res.duplicates)
        }
        toast.error(res.error || 'Failed to save lead')
        return
      }

      if (res.clientCreated) {
        const verb = res.clientCreated.linkedExisting ? 'linked' : 'created'
        toast.success(
          `Deal marked Won & Client ${res.clientCreated.client_id_display} ${verb}`,
          {
            action: {
              label: 'View Client',
              onClick: () => router.push('/clients'),
            },
          }
        )
      } else if (res.warning) {
        toast.warning(
          `${isEdit ? 'Lead updated' : `Lead ${res.data.lead_code} created`}. ${res.warning}`
        )
      } else {
        toast.success(isEdit ? 'Lead updated' : `Lead ${res.data.lead_code} created`)
      }
      if (!isEdit) {
        clearDraftStorage()
      }
      onOpenChange(false)
      onSuccess?.(res.data)
    } finally {
      setSubmitting(false)
    }
  }

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !isEdit && hasEnteredDraftData()) {
      toast.info('Lead draft saved')
    }
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90dvh] p-0 sm:p-0 overflow-hidden flex flex-col gap-0">
        <DialogHeader className="static px-5 sm:px-6 pt-5 pb-3.5 border-b border-border/60 bg-popover shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-2 pr-8">
            <DialogTitle>{isEdit ? `Edit Lead ${lead?.lead_code}` : 'Add New Sales Lead'}</DialogTitle>
            {!isEdit && hasDraft && (
              <button
                type="button"
                onClick={() => {
                  clearDraftStorage()
                  resetCreateForm()
                  toast.info('Draft cleared')
                }}
                className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 cursor-pointer"
              >
                Discard Draft
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
                step === 1
                  ? 'bg-primary/10 text-primary border-primary/40'
                  : 'bg-muted/30 text-muted-foreground border-border/50 hover:text-foreground'
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                  step === 1
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-emerald-500/20 text-emerald-500'
                }`}
              >
                {step > 1 ? <Check className="h-3 w-3" /> : '1'}
              </span>
              <span className="truncate">Contact &amp; Requirements</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (isEdit || validateStep1()) setStep(2)
              }}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
                step === 2
                  ? 'bg-primary/10 text-primary border-primary/40'
                  : 'bg-muted/30 text-muted-foreground border-border/50 hover:text-foreground'
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                  step === 2
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                2
              </span>
              <span className="truncate">Pipeline &amp; Details</span>
            </button>
          </div>
        </DialogHeader>

        <form onSubmit={(e) => e.preventDefault()} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
          {step === 1 && (
            <>
          {duplicates.length > 0 && !isEdit && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2 text-sm">
              <div className="flex items-start gap-2 text-amber-800 dark:text-amber-200 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>Possible Duplicate Lead Detected ({duplicates.length})</span>
              </div>
              <div className="space-y-1.5 pl-6">
                {duplicates.map((dup) => (
                  <div
                    key={dup.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs bg-background/60 rounded px-2.5 py-1.5 border border-border/50"
                  >
                    <div>
                      <span className="font-semibold">{dup.lead_code}</span> — {dup.name}
                      {dup.business_name ? ` (${dup.business_name})` : ''} •{' '}
                      <span className="text-muted-foreground">Status: {dup.status}</span>
                    </div>
                    <Link
                      href={`/sales/${dup.id}`}
                      className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                      onClick={() => onOpenChange(false)}
                    >
                      Open Existing <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                ))}
                <label className="flex items-center gap-2 pt-1 cursor-pointer text-xs font-medium text-foreground">
                  <Checkbox
                    checked={confirmDuplicate}
                    onCheckedChange={(val) => setConfirmDuplicate(Boolean(val))}
                  />
                  <span>Confirm Save Anyway (create separate lead)</span>
                </label>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lead-name">Lead Name *</Label>
              <Input
                id="lead-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rohan Sharma"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-business">Business Name</Label>
              <Input
                id="lead-business"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Sharma Foods Pvt Ltd"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lead-phone">Contact No (Phone / Mobile)</Label>
              <Input
                id="lead-phone"
                value={contactNo}
                onChange={(e) => setContactNo(e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-email">Email Address</Label>
              <Input
                id="lead-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="rohan@company.com"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="lead-whatsapp">WhatsApp No</Label>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                  <Checkbox
                    checked={whatsappSame}
                    onCheckedChange={(val) => setWhatsappSame(Boolean(val))}
                  />
                  Same as Contact No
                </label>
              </div>
              <Input
                id="lead-whatsapp"
                value={whatsappSame ? contactNo : whatsappNo}
                onChange={(e) => setWhatsappNo(e.target.value)}
                disabled={whatsappSame}
                placeholder="+91 98765 43210"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-location">Location (City & Country) *</Label>
              <Input
                id="lead-location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Mumbai, India"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-linkedin">LinkedIn URL</Label>
            <Input
              id="lead-linkedin"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://linkedin.com/in/..."
            />
          </div>

          <div className="space-y-2 pt-1">
            <Label>Service Requirements *</Label>
            <Popover open={servicesOpen} onOpenChange={setServicesOpen}>
              <PopoverTrigger
                type="button"
                className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 text-sm transition-colors hover:border-ring/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer"
              >
                <span className={requirements.length === 0 ? 'text-muted-foreground' : 'truncate font-medium'}>
                  {requirements.length === 0
                    ? 'Select services...'
                    : `${requirements.length} service${requirements.length > 1 ? 's' : ''} selected`}
                </span>
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 ml-2" />
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-80 sm:w-[440px] p-0 z-[130] glass-popover overflow-hidden"
              >
                <div className="p-2 border-b border-border/60">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={serviceSearch}
                      onChange={(e) => setServiceSearch(e.target.value)}
                      placeholder="Search services..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto p-2 space-y-3">
                  {[
                    { label: 'Content & Marketing', options: [...CONTENT_SERVICES] },
                    ...DEVELOPMENT_SERVICE_GROUPS.map((g) => ({
                      label: g.label,
                      options: [...g.options],
                    })),
                    { label: 'Packages & Other', options: ['Full Service (One Roof)', 'Other'] },
                  ].map((group) => {
                    const q = serviceSearch.trim().toLowerCase()
                    const visible = q
                      ? group.options.filter((o) => o.toLowerCase().includes(q))
                      : group.options
                    if (visible.length === 0) return null
                    return (
                      <div key={group.label}>
                        <div className="px-2 pb-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                          {group.label}
                        </div>
                        <div className="space-y-0.5">
                          {visible.map((req) => {
                            const active = requirements.includes(req)
                            return (
                              <button
                                key={req}
                                type="button"
                                onClick={() => toggleRequirement(req)}
                                className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-md text-xs text-left hover:bg-muted/60 transition-colors cursor-pointer"
                              >
                                <Checkbox checked={active} />
                                <span className={active ? 'font-medium text-foreground' : 'text-muted-foreground'}>
                                  {req}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </PopoverContent>
            </Popover>

            {requirements.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {requirements.map((req) => (
                  <Badge
                    key={req}
                    variant="secondary"
                    className="text-xs font-medium pl-2.5 pr-1.5 py-0.5 gap-1"
                  >
                    <span>{req}</span>
                    <button
                      type="button"
                      onClick={() => toggleRequirement(req)}
                      className="rounded-full p-0.5 hover:bg-muted-foreground/20 cursor-pointer"
                      aria-label={`Remove ${req}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
            </>
          )}

          {step === 2 && (
            <>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Lead Source *</Label>
              <Select
                value={source}
                onValueChange={(val) => {
                  if (val) setSource(val as SalesSource)
                }}
              >
                <SelectTrigger className="w-full h-9">
                  <SelectValue placeholder="Select source" />
                </SelectTrigger>
                <SelectContent>
                  {SALES_SOURCES.map((src) => (
                    <SelectItem key={src} value={src}>
                      {src}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Status *</Label>
              <Select
                value={status}
                onValueChange={(val) => {
                  if (val) setStatus(val as SalesStatus)
                }}
              >
                <SelectTrigger className="w-full h-9">
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  {SALES_STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {isOpenSalesStatus(status) && (
            <div className="space-y-1.5">
              <Label>Next Follow-Up Date *</Label>
              <DatePicker
                value={nextFollowUpDate}
                onChange={(d) => setNextFollowUpDate(d)}
                displayFormat="DD MMM YYYY"
                placeholder="Pick follow-up date"
              />
            </div>
          )}

          {status === 'Won' && (
            <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
              <Label htmlFor="lead-deal-value">Final Deal Value (INR)</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                  ₹
                </span>
                <Input
                  id="lead-deal-value"
                  type="number"
                  min="0"
                  step="0.01"
                  value={finalDealValue}
                  onChange={(e) => setFinalDealValue(e.target.value)}
                  placeholder="e.g. 150000"
                  className="pl-7 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>
            </div>
          )}

          {status === 'Lost' && (
            <div className="space-y-3 rounded-lg border border-rose-500/30 bg-rose-500/5 p-3">
              <div className="space-y-1.5">
                <Label>Lost Reason *</Label>
                <Select
                  value={lostReason || '__none__'}
                  onValueChange={(val) =>
                    setLostReason(val === '__none__' || !val ? '' : (val as SalesLostReason))
                  }
                >
                  <SelectTrigger className="w-full h-9">
                    <SelectValue>{lostReason || 'Select reason...'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {SALES_LOST_REASONS.map((lr) => (
                      <SelectItem key={lr} value={lr}>
                        {lr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lead-lost-note">
                  Lost Reason Note {lostReason === 'Other' ? '*' : '(optional)'}
                </Label>
                <Textarea
                  id="lead-lost-note"
                  value={lostReasonNote}
                  onChange={(e) => setLostReasonNote(e.target.value)}
                  placeholder="Context on why this deal was lost..."
                  rows={2}
                  required={lostReason === 'Other'}
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="lead-details">Extra Details / Brief</Label>
            <Textarea
              id="lead-details"
              value={extraDetails}
              onChange={(e) => setExtraDetails(e.target.value)}
              placeholder="Project scope, budget range, timeline, or notes..."
              rows={4}
            />
          </div>
            </>
          )}
          </div>

          <DialogFooter className="static mx-0 sm:mx-0 mb-0 sm:mb-0 mt-0 sm:mt-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/30 flex-row justify-center sm:justify-center gap-3 shrink-0">
            {step === 1 ? (
              <>
                <Button
                  key="btn-cancel"
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (!isEdit) {
                      clearDraftStorage()
                      resetCreateForm()
                    }
                    onOpenChange(false)
                  }}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button key="btn-next" type="button" onClick={handleNextStep}>
                  Next
                  <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </>
            ) : (
              <>
                <Button
                  key="btn-back"
                  type="button"
                  variant="outline"
                  onClick={() => setStep(1)}
                  disabled={submitting}
                >
                  <ArrowLeft className="h-4 w-4 mr-1.5" />
                  Back
                </Button>
                <Button
                  key="btn-save"
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={submitting}
                >
                  {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  {isEdit ? 'Save Changes' : 'Create Lead'}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
