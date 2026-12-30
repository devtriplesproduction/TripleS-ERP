'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  ArrowLeft,
  Edit,
  MessageCircle,
  Mail,
  Globe,
  Video,
  FileText,
  PhoneCall,
  CalendarClock,
  Clock,
  CheckCircle2,
  Building2,
  RefreshCw,
  Send,
  ExternalLink,
  RotateCcw,
  Loader2,
  AlertCircle,
  Phone,
  MapPin,
  User,
  Briefcase,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { toast } from 'sonner'
import {
  SALES_STATUSES,
  type SalesGmailMessage,
  type SalesLead,
  type SalesLeadActivity,
  type SalesLeadQuote,
  type SalesOwnerOption,
  type SalesStatus,
} from '@/types/sales'
import {
  buildWhatsAppUrl,
  formatCurrencyAmount,
  getTodayISTDateString,
  isFollowUpOverdue,
  isLeadStale,
  isOpenSalesStatus,
} from '@/lib/validations/sales'
import {
  addSalesLeadQuoteAction,
  convertWonLeadToClientAction,
  deleteSalesLeadAction,
  logSalesLeadActivityAction,
  scheduleSalesLeadMeetingAction,
  sendLeadEmailAction,
  syncLeadGmailAction,
  updateSalesLeadStatusAction,
  updateWonChecklistAction,
} from '@/lib/actions/sales'
import { SalesSourceBadge, SalesStatusBadge } from './sales-badges'
import { LeadFormModal } from './LeadFormModal'
import { StatusTransitionModal } from './StatusTransitionModal'

dayjs.extend(utc)
dayjs.extend(timezone)

interface SalesLeadDetailViewProps {
  initialLead: SalesLead
  initialQuotes: SalesLeadQuote[]
  initialActivities: SalesLeadActivity[]
  owners: SalesOwnerOption[]
  googleStatus: {
    configured: boolean
    connected: boolean
    hasGmail: boolean
    googleEmail: string | null
  }
  smtpFromEmail?: string | null
}

type TimelineFilter = 'all' | 'calls_chats' | 'emails' | 'meetings' | 'quotes' | 'status'

export function SalesLeadDetailView({
  initialLead,
  initialQuotes,
  initialActivities,
  owners,
  googleStatus: initialGoogleStatus,
  smtpFromEmail,
}: SalesLeadDetailViewProps) {
  const canSendEmail = Boolean(smtpFromEmail || initialGoogleStatus.hasGmail)
  const router = useRouter()
  const [lead, setLead] = useState<SalesLead>(initialLead)
  const [quotes, setQuotes] = useState<SalesLeadQuote[]>(initialQuotes)
  const [activities, setActivities] = useState<SalesLeadActivity[]>(initialActivities)
  const [googleStatus] = useState(initialGoogleStatus)

  // Modals
  const [editOpen, setEditOpen] = useState(false)
  const [transitionTarget, setTransitionTarget] = useState<SalesStatus | null>(null)

  // Activity Log Modal
  const [activityModalOpen, setActivityModalOpen] = useState(false)
  const [activityType, setActivityType] = useState<
    'NOTE' | 'CALL' | 'WHATSAPP' | 'LINKEDIN' | 'EMAIL_SENT' | 'EMAIL_RECEIVED' | 'MEETING_NOTES'
  >('CALL')
  const [activityTitle, setActivityTitle] = useState('')
  const [activityDesc, setActivityDesc] = useState('')
  const [activityFollowUp, setActivityFollowUp] = useState(lead.next_follow_up_date || '')
  const [savingActivity, setSavingActivity] = useState(false)

  // Quote Modal
  const [quoteModalOpen, setQuoteModalOpen] = useState(false)
  const [quoteAmount, setQuoteAmount] = useState('')
  const [quoteLink, setQuoteLink] = useState('')
  const [quoteNotes, setQuoteNotes] = useState('')
  const [savingQuote, setSavingQuote] = useState(false)

  // Meeting Modal
  const [meetingModalOpen, setMeetingModalOpen] = useState(false)
  const [meetingTitle, setMeetingTitle] = useState(`Discovery Call — ${lead.name}`)
  const [meetingDate, setMeetingDate] = useState(getTodayISTDateString())
  const [meetingStart, setMeetingStart] = useState('15:00')
  const [meetingEnd, setMeetingEnd] = useState('15:30')
  const [meetingMode, setMeetingMode] = useState<'Google Meet' | 'Zoom' | 'In-Person'>('Google Meet')
  const [meetingLink, setMeetingLink] = useState('')
  const [meetingLocation, setMeetingLocation] = useState(lead.location)
  const [meetingNotes, setMeetingNotes] = useState('')
  const [savingMeeting, setSavingMeeting] = useState(false)

  // Gmail Sync & Compose
  const [gmailMessages, setGmailMessages] = useState<SalesGmailMessage[]>([])
  const [syncingGmail, setSyncingGmail] = useState(false)
  const [composeOpen, setComposeOpen] = useState(false)
  const [emailSubject, setEmailSubject] = useState('')
  const [emailBody, setEmailBody] = useState('')
  const [sendingEmail, setSendingEmail] = useState(false)

  // Inline Follow-up Auto-Save
  const [savingFollowUp, setSavingFollowUp] = useState(false)

  // Timeline filter
  const [timelineFilter, setTimelineFilter] = useState<TimelineFilter>('all')
  const [convertingClient, setConvertingClient] = useState(false)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [deletingLead, setDeletingLead] = useState(false)

  const todayIST = getTodayISTDateString()
  const overdue = isFollowUpOverdue(lead, todayIST)
  const stale = isLeadStale(lead)
  const waUrl = buildWhatsAppUrl(lead.whatsapp_no || lead.contact_no)

  const filteredActivities = useMemo(() => {
    if (timelineFilter === 'all') return activities
    return activities.filter((act) => {
      if (timelineFilter === 'calls_chats') {
        return ['CALL', 'WHATSAPP', 'LINKEDIN', 'NOTE'].includes(act.activity_type)
      }
      if (timelineFilter === 'emails') {
        return ['EMAIL_SENT', 'EMAIL_RECEIVED'].includes(act.activity_type)
      }
      if (timelineFilter === 'meetings') {
        return ['MEETING_BOOKED', 'MEETING_NOTES'].includes(act.activity_type)
      }
      if (timelineFilter === 'quotes') {
        return ['QUOTE_SENT', 'QUOTE_REVISED'].includes(act.activity_type)
      }
      if (timelineFilter === 'status') {
        return ['STATUS_CHANGE', 'WON_CHECKLIST', 'LEAD_CREATED'].includes(act.activity_type)
      }
      return true
    })
  }, [activities, timelineFilter])

  const openQuickActivity = (
    type: typeof activityType,
    defaultTitle: string
  ) => {
    setActivityType(type)
    setActivityTitle(defaultTitle)
    setActivityDesc('')
    setActivityFollowUp(lead.next_follow_up_date || '')
    setActivityModalOpen(true)
  }

  const handleWhatsAppClick = () => {
    if (!waUrl) {
      toast.error('No valid WhatsApp or contact number on this lead.')
      return
    }
    window.open(waUrl, '_blank', 'noopener,noreferrer')
    openQuickActivity('WHATSAPP', 'WhatsApp chat initiated')
  }

  const handleLinkedInClick = () => {
    if (!lead.linkedin_url) {
      toast.error('No LinkedIn URL saved for this lead.')
      return
    }
    window.open(lead.linkedin_url, '_blank', 'noopener,noreferrer')
    openQuickActivity('LINKEDIN', 'LinkedIn message sent')
  }

  const handleSendEmailClick = () => {
    if (!lead.email) {
      toast.error('No email address saved for this lead.')
      return
    }
    const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(lead.email)}`
    window.open(gmailComposeUrl, '_blank', 'noopener,noreferrer')
    openQuickActivity('EMAIL_SENT', 'Email sent via Gmail')
  }

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingActivity(true)
    try {
      const res = await logSalesLeadActivityAction({
        leadId: lead.id,
        activity_type: activityType,
        title: activityTitle,
        description: activityDesc || null,
        next_follow_up_date: activityFollowUp || null,
        mark_contacted: true,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to log activity')
        return
      }
      toast.success('Activity logged')
      setActivityModalOpen(false)
      router.refresh()
    } finally {
      setSavingActivity(false)
    }
  }

  const handleSaveQuote = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingQuote(true)
    try {
      const res = await addSalesLeadQuoteAction({
        leadId: lead.id,
        amount: Number(quoteAmount),
        currency: 'INR',
        quote_link: quoteLink || null,
        notes: quoteNotes || null,
        next_follow_up_date: lead.next_follow_up_date || getTodayISTDateString(),
      })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to save quote')
        return
      }
      setQuotes((prev) => [res.data!, ...prev])
      toast.success(`Quote v${res.data.version_number} saved`)
      setQuoteModalOpen(false)
      setQuoteAmount('')
      setQuoteLink('')
      setQuoteNotes('')
      router.refresh()
    } finally {
      setSavingQuote(false)
    }
  }

  const handleScheduleMeeting = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingMeeting(true)
    try {
      const res = await scheduleSalesLeadMeetingAction({
        leadId: lead.id,
        title: meetingTitle,
        date: meetingDate,
        startTime: meetingStart,
        endTime: meetingEnd,
        mode: meetingMode,
        manualLink: meetingLink || null,
        location: meetingLocation || null,
        notes: meetingNotes || null,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to schedule meeting')
        return
      }
      if (res.warning) {
        toast.warning(res.warning)
      } else {
        toast.success(
          res.meetLink ? 'Meeting booked with link!' : 'Meeting booked on timeline'
        )
      }
      setMeetingModalOpen(false)
      router.refresh()
    } finally {
      setSavingMeeting(false)
    }
  }

  const handleSyncGmail = async () => {
    setSyncingGmail(true)
    try {
      const res = await syncLeadGmailAction(lead.id)
      if (!res.success || !res.gmail) {
        toast.error(res.error || 'Failed to sync emails')
        return
      }
      setGmailMessages(res.gmail.messages)
      if (res.gmail.error) {
        toast.info(res.gmail.error)
      } else {
        toast.success(
          `Synced ${res.gmail.messages.length} email(s)${
            res.newlyLoggedCount ? ` (${res.newlyLoggedCount} added to timeline)` : ''
          }`
        )
      }
      if (res.newlyLoggedCount && res.newlyLoggedCount > 0) {
        router.refresh()
      }
    } finally {
      setSyncingGmail(false)
    }
  }

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    setSendingEmail(true)
    try {
      const res = await sendLeadEmailAction({
        leadId: lead.id,
        subject: emailSubject,
        body: emailBody,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to send email')
        return
      }
      toast.success(res.fromEmail ? `Email sent from ${res.fromEmail}` : 'Email sent via Gmail')
      setComposeOpen(false)
      setEmailSubject('')
      setEmailBody('')
      router.refresh()
    } finally {
      setSendingEmail(false)
    }
  }

  const handleFollowUpChange = async (newDate: string) => {
    if (!newDate || newDate === lead.next_follow_up_date) return
    const prevLead = lead
    setLead((prev) => ({ ...prev, next_follow_up_date: newDate }))
    setSavingFollowUp(true)
    try {
      const res = await updateSalesLeadStatusAction({
        leadId: lead.id,
        status: lead.status,
        next_follow_up_date: newDate,
      })
      if (!res.success || !res.data) {
        setLead(prevLead)
        toast.error(res.error || 'Failed to update follow-up date')
        return
      }
      setLead(res.data)
      toast.success(`Follow-up updated to ${dayjs(newDate).format('DD MMM YYYY')}`)
      router.refresh()
    } finally {
      setSavingFollowUp(false)
    }
  }

  const handleChecklistToggle = async (
    field: 'won_contract_sent' | 'won_payment_details_sent' | 'won_first_invoice_sent',
    value: boolean
  ) => {
    const res = await updateWonChecklistAction({ leadId: lead.id, field, value })
    if (!res.success) {
      toast.error(res.error || 'Failed to update checklist')
      return
    }
    setLead((prev) => ({ ...prev, [field]: value }))
    toast.success('Onboarding checklist updated')
    router.refresh()
  }

  const handleConvertClient = async () => {
    setConvertingClient(true)
    try {
      const res = await convertWonLeadToClientAction(lead.id)
      if (!res.success || !res.clientId) {
        toast.error(res.error || 'Failed to create ERP client')
        return
      }
      setLead((prev) => ({
        ...prev,
        converted_client_id: res.clientId!,
        converted_client_display:
          res.clientCreated?.client_id_display || prev.converted_client_display,
      }))
      toast.success(
        res.clientCreated
          ? `Client ${res.clientCreated.client_id_display} ${res.clientCreated.linkedExisting ? 'linked' : 'created'} in /clients`
          : 'Client created in ERP /clients'
      )
      router.refresh()
    } finally {
      setConvertingClient(false)
    }
  }

  const handleDeleteLead = async () => {
    setDeletingLead(true)
    try {
      const res = await deleteSalesLeadAction(lead.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete lead')
        return
      }
      toast.success(`Deleted lead ${lead.lead_code}`)
      router.push('/sales')
      router.refresh()
    } finally {
      setDeletingLead(false)
    }
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-24 sm:pb-10">
      {/* Header Card */}
      <Card className="border-border/60 bg-card rounded-xl shadow-xs overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-12 w-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-semibold text-lg shrink-0">
                {lead.name.trim().charAt(0).toUpperCase()}
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-md bg-muted/70 border border-border/60 text-muted-foreground">
                    {lead.lead_code}
                  </span>
                  <SalesStatusBadge status={lead.status} />
                  <SalesSourceBadge source={lead.source} />
                  {stale && (
                    <Badge
                      variant="outline"
                      className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    >
                      <Clock className="h-3 w-3 mr-1" /> 7d+ Inactive
                    </Badge>
                  )}
                </div>
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight truncate">
                  {lead.name}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-muted-foreground">
                  {lead.business_name && (
                    <span className="inline-flex items-center gap-1">
                      <Briefcase className="h-3.5 w-3.5" />
                      {lead.business_name}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {lead.location}
                  </span>
                </div>
              </div>
            </div>

            <div className="shrink-0 flex flex-col items-end gap-2">
              <div className="flex items-center gap-2">
                <Link href="/sales" aria-label="Back to Sales CRM">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setEditOpen(true)}
                  aria-label="Edit Lead"
                >
                  <Edit className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 text-rose-600 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/10"
                  onClick={() => setDeleteModalOpen(true)}
                  aria-label="Delete Lead"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              {/* Next Follow-up Date (1-step auto-save) */}
              {isOpenSalesStatus(lead.status) && (
                <div className="flex flex-col sm:items-end gap-1">
                  <span
                    className={`text-[11px] font-medium flex items-center gap-1 ${
                      overdue ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'
                    }`}
                  >
                    {overdue ? (
                      <AlertCircle className="h-3 w-3" />
                    ) : (
                      <CalendarClock className="h-3 w-3 text-primary" />
                    )}
                    {overdue ? 'Overdue Follow-up' : 'Next Follow-up'}
                    {savingFollowUp && <Loader2 className="h-3 w-3 animate-spin ml-1" />}
                  </span>
                  <DatePicker
                    value={lead.next_follow_up_date}
                    onChange={handleFollowUpChange}
                    displayFormat="DD MMM YYYY"
                    placeholder="Pick follow-up date"
                    disabled={savingFollowUp}
                    popoverAlign="end"
                    className={`h-9 w-44 text-xs ${
                      overdue ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300' : ''
                    }`}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Status Stepper Bar */}
            <div className="pt-3.5 border-t border-border/50">
              <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider mb-2">
                Pipeline Stage
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SALES_STATUSES.map((st, idx) => {
                  const currentIdx = SALES_STATUSES.indexOf(lead.status)
                  const isCurrent = lead.status === st
                  const isCompleted =
                    lead.status !== 'Lost' && st !== 'Lost' && idx < currentIdx
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        if (!isCurrent) setTransitionTarget(st)
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                        isCurrent
                          ? st === 'Won'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 shadow-xs'
                            : st === 'Lost'
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40 shadow-xs'
                            : 'bg-primary text-primary-foreground border-primary shadow-xs'
                          : isCompleted
                          ? 'bg-muted/50 text-foreground/85 border-border/60 hover:bg-muted/80'
                          : 'bg-transparent text-muted-foreground/75 border-border/40 hover:text-foreground hover:bg-muted/40'
                      }`}
                    >
                      {st}
                    </button>
                  )
                })}
              </div>
            </div>
          </CardContent>
        </Card>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column */}
        <div className="lg:col-span-5 space-y-5">
          {/* Quick Action Bar */}
          <Card className="border-border/60 bg-card rounded-xl shadow-xs">
            <CardHeader className="pb-2.5 border-b border-border/40">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                Quick Actions
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-3 grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start text-xs h-9 px-3"
                onClick={handleWhatsAppClick}
              >
                <MessageCircle className="h-3.5 w-3.5 mr-2 shrink-0 text-emerald-500" />
                <span className="truncate">WhatsApp</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start text-xs h-9 px-3"
                onClick={handleSendEmailClick}
                disabled={!lead.email}
              >
                <Mail className="h-3.5 w-3.5 mr-2 shrink-0 text-sky-500" />
                <span className="truncate">Send Email</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start text-xs h-9 px-3"
                onClick={handleLinkedInClick}
                disabled={!lead.linkedin_url}
              >
                <Globe className="h-3.5 w-3.5 mr-2 shrink-0 text-blue-500" />
                <span className="truncate">LinkedIn</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start text-xs h-9 px-3"
                onClick={() => setMeetingModalOpen(true)}
              >
                <Video className="h-3.5 w-3.5 mr-2 shrink-0 text-violet-500" />
                <span className="truncate">Schedule Meet</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start text-xs h-9 px-3"
                onClick={() => setQuoteModalOpen(true)}
              >
                <FileText className="h-3.5 w-3.5 mr-2 shrink-0 text-amber-500" />
                <span className="truncate">Add Quote</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start text-xs h-9 px-3"
                onClick={() => openQuickActivity('CALL', 'Phone call')}
              >
                <PhoneCall className="h-3.5 w-3.5 mr-2 shrink-0 text-primary" />
                <span className="truncate">Log Call / Note</span>
              </Button>
            </CardContent>
          </Card>

          {/* Won Onboarding Checklist */}
          {lead.status === 'Won' && (
            <Card className="rounded-xl shadow-xs bg-card border-emerald-500/30 bg-emerald-500/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    Won Deal &amp; Onboarding Checklist
                  </span>
                  {lead.final_deal_value != null && lead.final_deal_currency && (
                    <span className="text-sm font-bold">
                      {formatCurrencyAmount(lead.final_deal_value, lead.final_deal_currency)}
                    </span>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={lead.won_contract_sent}
                    onCheckedChange={(v) => handleChecklistToggle('won_contract_sent', Boolean(v))}
                  />
                  <span>Contract Sent</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={lead.won_payment_details_sent}
                    onCheckedChange={(v) =>
                      handleChecklistToggle('won_payment_details_sent', Boolean(v))
                    }
                  />
                  <span>Payment Details Sent</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={lead.won_first_invoice_sent}
                    onCheckedChange={(v) =>
                      handleChecklistToggle('won_first_invoice_sent', Boolean(v))
                    }
                  />
                  <span>First Invoice Sent</span>
                </label>

                <div className="pt-2 border-t border-emerald-500/20">
                  {lead.converted_client_id ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">ERP Client</span>
                        <Badge
                          variant="outline"
                          className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono"
                        >
                          {lead.converted_client_display
                            ? `Client: ${lead.converted_client_display}`
                            : 'Client Linked'}
                        </Badge>
                      </div>
                      <Link href="/clients" className="block">
                        <Button type="button" size="sm" variant="outline" className="w-full">
                          <Building2 className="h-4 w-4 mr-1.5" />
                          View Client
                        </Button>
                      </Link>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      className="w-full"
                      onClick={handleConvertClient}
                      disabled={convertingClient}
                    >
                      {convertingClient && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                      <Building2 className="h-4 w-4 mr-1.5" />
                      Create Client in ERP
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Lost Reason Card */}
          {lead.status === 'Lost' && (
            <Card className="rounded-xl shadow-xs bg-card border-rose-500/30 bg-rose-500/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                  Lost Reason
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div>
                  <div className="font-medium">{lead.lost_reason || 'Not specified'}</div>
                  {lead.lost_reason_note && (
                    <p className="text-xs text-muted-foreground mt-1">{lead.lost_reason_note}</p>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setTransitionTarget('Contacted')}
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                  Reopen Lead
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Lead Profile Card */}
          <Card className="border-border/60 bg-card rounded-xl shadow-xs">
            <CardHeader className="pb-2.5 border-b border-border/40">
              <CardTitle className="text-sm font-semibold">Lead Profile</CardTitle>
            </CardHeader>
            <CardContent className="pt-3 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg bg-muted/30 border border-border/40 p-2.5">
                  <span className="text-muted-foreground flex items-center gap-1 mb-1">
                    <Phone className="h-3 w-3" /> Contact No
                  </span>
                  {lead.contact_no ? (
                    <a href={`tel:${lead.contact_no}`} className="font-semibold hover:text-primary">
                      {lead.contact_no}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </div>
                <div className="rounded-lg bg-muted/30 border border-border/40 p-2.5">
                  <span className="text-muted-foreground flex items-center gap-1 mb-1">
                    <MessageCircle className="h-3 w-3" /> WhatsApp No
                  </span>
                  <span className="font-semibold">{lead.whatsapp_no || lead.contact_no || '—'}</span>
                </div>
              </div>

              <div className="rounded-lg bg-muted/30 border border-border/40 p-2.5">
                <span className="text-muted-foreground flex items-center gap-1 mb-1">
                  <Mail className="h-3 w-3" /> Email Address
                </span>
                {lead.email ? (
                  <a href={`mailto:${lead.email}`} className="font-semibold break-all hover:text-primary">
                    {lead.email}
                  </a>
                ) : (
                  <span className="text-muted-foreground">Not provided</span>
                )}
              </div>

              <div>
                <span className="text-muted-foreground block mb-1.5">Requirements</span>
                <div className="flex flex-wrap gap-1.5">
                  {lead.requirements.map((req) => (
                    <Badge key={req} variant="secondary" className="text-[11px] font-medium">
                      {req}
                    </Badge>
                  ))}
                </div>
              </div>

              {lead.extra_details && (
                <div className="rounded-lg bg-muted/20 border border-border/40 p-2.5">
                  <span className="text-muted-foreground block mb-1">Extra Details</span>
                  <p className="text-foreground whitespace-pre-wrap leading-relaxed">{lead.extra_details}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Quotes & Revisions Card */}
          <Card className="border-border/60 bg-card rounded-xl shadow-xs">
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-semibold">
                Quotes &amp; Revisions ({quotes.length})
              </CardTitle>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => setQuoteModalOpen(true)}
              >
                {quotes.length > 0 ? '+ Send Revised Quote' : '+ Add Quote'}
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {quotes.length === 0 ? (
                <p className="text-xs text-muted-foreground">No quotes sent yet.</p>
              ) : (
                quotes.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-lg border border-border/60 bg-background/50 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        v{q.version_number} • {formatCurrencyAmount(q.amount, q.currency)}
                      </span>
                      <span className="text-muted-foreground">
                        {dayjs(q.created_at).tz('Asia/Kolkata').format('DD MMM YYYY')}
                      </span>
                    </div>
                    {q.notes && <p className="text-muted-foreground">{q.notes}</p>}
                    {q.quote_link && (
                      <a
                        href={q.quote_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        View Quote <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Gmail Conversations Card */}
          <Card className="border-border/60 bg-card rounded-xl shadow-xs">
            <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold">Gmail Conversations</CardTitle>
              {lead.email && googleStatus.hasGmail && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={handleSyncGmail}
                  disabled={syncingGmail}
                >
                  <RefreshCw className={`h-3 w-3 mr-1 ${syncingGmail ? 'animate-spin' : ''}`} />
                  Sync Emails
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {!lead.email ? (
                <p className="text-muted-foreground">Add an email address to sync Gmail threads.</p>
              ) : !googleStatus.connected || !googleStatus.hasGmail ? (
                <div className="space-y-2">
                  <p className="text-muted-foreground">
                    {googleStatus.connected
                      ? 'Your Google account is connected for Calendar only. Reconnect to enable Gmail read & send.'
                      : 'Connect your Google account to sync Gmail threads and send emails directly.'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="default"
                      className="h-7 text-xs"
                      onClick={handleSendEmailClick}
                    >
                      <Send className="h-3 w-3 mr-1" />
                      Send Email
                    </Button>
                    <a href={`/api/integrations/google/connect?gmail=1&next=/sales/${lead.id}`}>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                      >
                        {googleStatus.connected ? 'Reconnect Google for Gmail' : 'Connect Google'}
                      </Button>
                    </a>
                    <a href={`mailto:${lead.email}`}>
                      <Button type="button" size="sm" variant="outline" className="h-7 text-xs">
                        Open Mail App
                      </Button>
                    </a>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => openQuickActivity('EMAIL_SENT', 'Email sent manually')}
                    >
                      Log Email Note
                    </Button>
                  </div>
                </div>
              ) : gmailMessages.length === 0 ? (
                <div className="space-y-2">
                  <p className="text-muted-foreground">
                    Connected as <strong>{googleStatus.googleEmail}</strong>. Click &ldquo;Sync Emails&rdquo; to load messages with {lead.email}.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {gmailMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded-lg border border-border/60 bg-background/50 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="text-[10px]">
                          {msg.direction === 'inbound' ? 'Received' : 'Sent'}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground">
                          {dayjs(msg.date).tz('Asia/Kolkata').format('DD MMM, HH:mm')}
                        </span>
                      </div>
                      <div className="font-semibold">{msg.subject}</div>
                      <p className="text-muted-foreground line-clamp-2">{msg.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column — Chronological Timeline (Newest First) */}
        <div className="lg:col-span-7">
          <Card className="border-border/60 bg-card rounded-xl shadow-xs lg:sticky lg:top-4">
            <CardHeader className="pb-3 border-b border-border/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">
                  Activity Timeline ({filteredActivities.length})
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openQuickActivity('NOTE', 'Follow-up note')}
                >
                  + Add Note
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'calls_chats', label: 'Calls & Chats' },
                    { key: 'emails', label: 'Emails' },
                    { key: 'meetings', label: 'Meetings' },
                    { key: 'quotes', label: 'Quotes' },
                    { key: 'status', label: 'Status' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setTimelineFilter(chip.key)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                      timelineFilter === chip.key
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background/50 text-muted-foreground border-border hover:text-foreground'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="pt-4 max-h-[560px] lg:max-h-[calc(100dvh-16rem)] overflow-y-auto pr-3">
              {filteredActivities.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  No timeline entries for this filter yet.
                </p>
              ) : (
                <div className="space-y-4 ml-1.5">
                  {filteredActivities.map((act) => {
                    const meetUrl =
                      typeof act.metadata?.meet_link === 'string'
                        ? act.metadata.meet_link
                        : null
                    return (
                      <div
                        key={act.id}
                        className="relative pl-5 pb-4 border-l border-border/70 last:pb-0"
                      >
                        <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-background" />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold">{act.title}</span>
                          <span className="text-[11px] text-muted-foreground">
                            {dayjs(act.created_at)
                              .tz('Asia/Kolkata')
                              .format('DD MMM YYYY, hh:mm A')}{' '}
                            IST
                          </span>
                        </div>
                        {act.actor_name && (
                          <div className="text-[11px] text-muted-foreground">
                            by {act.actor_name}
                          </div>
                        )}
                        {act.description && (
                          <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">
                            {act.description}
                          </p>
                        )}
                        {meetUrl && (
                          <a
                            href={meetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1"
                          >
                            Join Meeting Link <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Edit Lead Modal */}
      <LeadFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        lead={lead}
        owners={owners}
        onSuccess={(updated) => {
          setLead(updated)
          router.refresh()
        }}
      />

      {/* Status Transition Modal */}
      <StatusTransitionModal
        open={Boolean(transitionTarget)}
        onOpenChange={(open) => {
          if (!open) setTransitionTarget(null)
        }}
        lead={lead}
        targetStatus={transitionTarget}
        onSuccess={(updated) => {
          setLead(updated)
          router.refresh()
        }}
      />

      {/* Log Call / Chat / Note Modal */}
      <Dialog open={activityModalOpen} onOpenChange={setActivityModalOpen}>
        <DialogContent className="sm:max-w-md max-h-[90dvh] p-0 sm:p-0 overflow-hidden flex flex-col gap-0">
          <DialogHeader className="static px-5 sm:px-6 pt-5 pb-3.5 border-b border-border/60 bg-popover shrink-0">
            <DialogTitle>Log Activity</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveActivity} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-3">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select
                value={activityType}
                onValueChange={(val) => {
                  if (val) setActivityType(val as typeof activityType)
                }}
              >
                <SelectTrigger className="w-full h-9">
                  <SelectValue>
                    {{
                      CALL: 'Phone Call',
                      WHATSAPP: 'WhatsApp',
                      LINKEDIN: 'LinkedIn',
                      EMAIL_SENT: 'Email Sent',
                      EMAIL_RECEIVED: 'Email Received',
                      MEETING_NOTES: 'Meeting Notes',
                      NOTE: 'General Note',
                    }[activityType]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CALL">Phone Call</SelectItem>
                  <SelectItem value="WHATSAPP">WhatsApp</SelectItem>
                  <SelectItem value="LINKEDIN">LinkedIn</SelectItem>
                  <SelectItem value="EMAIL_SENT">Email Sent</SelectItem>
                  <SelectItem value="EMAIL_RECEIVED">Email Received</SelectItem>
                  <SelectItem value="MEETING_NOTES">Meeting Notes</SelectItem>
                  <SelectItem value="NOTE">General Note</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Summary *</Label>
              <Input
                value={activityTitle}
                onChange={(e) => setActivityTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Details / Outcome</Label>
              <Textarea
                value={activityDesc}
                onChange={(e) => setActivityDesc(e.target.value)}
                rows={3}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Update Next Follow-Up Date (optional)</Label>
              <DatePicker
                value={activityFollowUp}
                onChange={(d) => setActivityFollowUp(d)}
                displayFormat="DD MMM YYYY"
                isClearable
              />
            </div>
            </div>
            <DialogFooter className="static mx-0 sm:mx-0 mb-0 sm:mb-0 mt-0 sm:mt-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/30 flex-row justify-center sm:justify-center gap-3 shrink-0">
              <Button type="button" variant="outline" onClick={() => setActivityModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingActivity}>
                {savingActivity && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                Save Activity
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add / Revise Quote Modal */}
      <Dialog open={quoteModalOpen} onOpenChange={setQuoteModalOpen}>
        <DialogContent className="sm:max-w-md max-h-[90dvh] p-0 sm:p-0 overflow-hidden flex flex-col gap-0">
          <DialogHeader className="static px-5 sm:px-6 pt-5 pb-3.5 border-b border-border/60 bg-popover shrink-0">
            <DialogTitle>
              {quotes.length > 0 ? `Send Revised Quote (v${quotes.length + 1})` : 'Add Quote (v1)'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveQuote} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
            <div className="space-y-1.5">
              <Label>Amount (INR) *</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                  ₹
                </span>
                <Input
                  type="number"
                  min="1"
                  step="0.01"
                  value={quoteAmount}
                  onChange={(e) => setQuoteAmount(e.target.value)}
                  placeholder="e.g. 150000"
                  className="pl-7 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Quote / Proposal Link (optional)</Label>
              <Input
                value={quoteLink}
                onChange={(e) => setQuoteLink(e.target.value)}
                placeholder="https://drive.google.com/..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea
                value={quoteNotes}
                onChange={(e) => setQuoteNotes(e.target.value)}
                rows={2}
              />
            </div>
            </div>
            <DialogFooter className="static mx-0 sm:mx-0 mb-0 sm:mb-0 mt-0 sm:mt-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/30 flex-row justify-center sm:justify-center gap-3 shrink-0">
              <Button type="button" variant="outline" onClick={() => setQuoteModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingQuote}>
                {savingQuote && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                Save Quote
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Schedule Meeting Modal */}
      <Dialog open={meetingModalOpen} onOpenChange={setMeetingModalOpen}>
        <DialogContent className="sm:max-w-md max-h-[90dvh] p-0 sm:p-0 overflow-hidden flex flex-col gap-0">
          <DialogHeader className="static px-5 sm:px-6 pt-5 pb-3.5 border-b border-border/60 bg-popover shrink-0">
            <DialogTitle>Schedule Lead Meeting</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleScheduleMeeting} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-3">
            <div className="space-y-1.5">
              <Label>Meeting Title *</Label>
              <Input
                value={meetingTitle}
                onChange={(e) => setMeetingTitle(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label>Date *</Label>
                <DatePicker
                  value={meetingDate}
                  onChange={(d) => setMeetingDate(d)}
                  displayFormat="DD MMM YYYY"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Start (IST) *</Label>
                <Input
                  type="time"
                  value={meetingStart}
                  onChange={(e) => setMeetingStart(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>End (IST) *</Label>
                <Input
                  type="time"
                  value={meetingEnd}
                  onChange={(e) => setMeetingEnd(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Mode</Label>
              <Select
                value={meetingMode}
                onValueChange={(val) => {
                  if (val) setMeetingMode(val as 'Google Meet' | 'Zoom' | 'In-Person')
                }}
              >
                <SelectTrigger className="w-full h-9">
                  <SelectValue>
                    {meetingMode === 'Google Meet'
                      ? 'Google Meet (Auto-generate)'
                      : meetingMode === 'Zoom'
                      ? 'Zoom (Manual Link)'
                      : 'In-Person'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Google Meet">Google Meet (Auto-generate)</SelectItem>
                  <SelectItem value="Zoom">Zoom (Manual Link)</SelectItem>
                  <SelectItem value="In-Person">In-Person</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {meetingMode === 'Zoom' && (
              <div className="space-y-1.5">
                <Label>Zoom Link</Label>
                <Input
                  value={meetingLink}
                  onChange={(e) => setMeetingLink(e.target.value)}
                  placeholder="https://zoom.us/j/..."
                />
              </div>
            )}
            {meetingMode === 'In-Person' && (
              <div className="space-y-1.5">
                <Label>Location</Label>
                <Input
                  value={meetingLocation}
                  onChange={(e) => setMeetingLocation(e.target.value)}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Agenda / Notes</Label>
              <Textarea
                value={meetingNotes}
                onChange={(e) => setMeetingNotes(e.target.value)}
                rows={2}
              />
            </div>
            </div>
            <DialogFooter className="static mx-0 sm:mx-0 mb-0 sm:mb-0 mt-0 sm:mt-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/30 flex-row justify-center sm:justify-center gap-3 shrink-0">
              <Button type="button" variant="outline" onClick={() => setMeetingModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingMeeting}>
                {savingMeeting && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                Book Meeting
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Compose Email Modal */}
      <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90dvh] p-0 sm:p-0 overflow-hidden flex flex-col gap-0">
          <DialogHeader className="static px-5 sm:px-6 pt-5 pb-3.5 border-b border-border/60 bg-popover shrink-0">
            <DialogTitle>Send Email to {lead.name}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSendEmail} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-3">
            <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs space-y-0.5">
              <div>
                <span className="text-muted-foreground">From:</span>{' '}
                <span className="font-medium">{smtpFromEmail || googleStatus.googleEmail || 'Gmail'}</span>
              </div>
              <div>
                <span className="text-muted-foreground">To:</span>{' '}
                <span className="font-medium">{lead.email}</span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Subject *</Label>
              <Input
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Proposal & Next Steps — Triple S Production"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Message *</Label>
              <Textarea
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                rows={6}
                required
              />
            </div>
            </div>
            <DialogFooter className="static mx-0 sm:mx-0 mb-0 sm:mb-0 mt-0 sm:mt-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/30 flex-row justify-center sm:justify-center gap-3 shrink-0">
              <Button type="button" variant="outline" onClick={() => setComposeOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={sendingEmail || !canSendEmail}>
                {sendingEmail ? (
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                ) : (
                  <Send className="h-4 w-4 mr-1.5" />
                )}
                Send Email
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Lead Confirmation */}
      <ConfirmModal
        open={deleteModalOpen}
        onOpenChange={setDeleteModalOpen}
        title={`Delete ${lead.lead_code} (${lead.name})?`}
        description="This will permanently delete this lead along with all its quotes and activity timeline. This action cannot be undone."
        confirmText="Delete Lead"
        variant="destructive"
        isLoading={deletingLead}
        onConfirm={handleDeleteLead}
      />
    </div>
  )
}
