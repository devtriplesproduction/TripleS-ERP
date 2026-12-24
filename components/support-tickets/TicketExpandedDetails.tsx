'use client'

import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import {
  Check,
  X,
  Loader2,
  ExternalLink,
  AlertCircle,
  Trash2,
  ShieldCheck,
} from 'lucide-react'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  assignErpTicketDeveloperAction,
  deleteErpTicketAction,
  getErpTicketDetailAction,
  reviewFeatureRequestAction,
  updateErpTicketStatusAction,
} from '@/lib/actions/support-tickets'
import {
  ERP_TICKET_PRIORITIES,
  ERP_TICKET_SEVERITIES,
  ERP_TICKET_WORK_STATUSES,
  type ErpTicket,
  type ErpTicketDetail,
  type ErpTicketPriority,
  type ErpTicketSeverity,
  type ErpTicketStatus,
  type ErpTicketViewerContext,
} from '@/types/support-tickets'
import { formatTicketStatusLabel } from './ticket-badges'

dayjs.extend(relativeTime)

interface TicketExpandedDetailsProps {
  ticketId: string
  viewer: ErpTicketViewerContext
  onTicketUpdated: (ticket: ErpTicket) => void
  onTicketDeleted: (ticketId: string) => void
}

export function TicketExpandedDetails({
  ticketId,
  viewer,
  onTicketUpdated,
  onTicketDeleted,
}: TicketExpandedDetailsProps) {
  const [detail, setDetail] = useState<ErpTicketDetail | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Admin approval state
  const [approvalNote, setApprovalNote] = useState('')
  const [isReviewing, setIsReviewing] = useState(false)
  const [isEditingApproval, setIsEditingApproval] = useState(false)

  // Triage state
  const [selectedDev, setSelectedDev] = useState<string>('UNASSIGNED')
  const [selectedStatus, setSelectedStatus] = useState<ErpTicketStatus>('OPEN')
  const [selectedPriority, setSelectedPriority] = useState<ErpTicketPriority>('MEDIUM')
  const [selectedSeverity, setSelectedSeverity] = useState<ErpTicketSeverity>('MAJOR')
  const [resolutionNote, setResolutionNote] = useState('')
  const [isAssigning, setIsAssigning] = useState(false)
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false)

  // Delete state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const loadDetail = useCallback(async (id: string) => {
    setIsLoading(true)
    setError(null)
    try {
      const res = await getErpTicketDetailAction(id)
      if (!res.success || !res.data) {
        setError(res.error || 'Failed to load ticket details.')
        return
      }
      setDetail(res.data)
      const t = res.data.ticket
      setSelectedDev(t.assigned_to || 'UNASSIGNED')
      setSelectedStatus(t.status === 'REJECTED' ? 'OPEN' : t.status)
      setSelectedPriority(t.priority)
      setSelectedSeverity(t.severity || 'MAJOR')
      setResolutionNote(t.resolution_note || '')
      setApprovalNote(t.approval_note || '')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDetail(ticketId)
  }, [ticketId, loadDetail])

  const ticket = detail?.ticket || null
  const isFeature = ticket?.type === 'FEATURE_REQUEST'
  const isWorkLocked = Boolean(ticket && isFeature && ticket.approval_status !== 'APPROVED')
  const isAssignedToViewer = Boolean(ticket?.assigned_to && ticket.assigned_to === viewer.userId)
  const canUpdateStatus = viewer.canTriage || isAssignedToViewer
  const showAdminApprovalBar = Boolean(ticket && isFeature && viewer.isAdmin)
  const canDeleteTicket = Boolean(ticket && (viewer.isAdmin || ticket.submitted_by === viewer.userId))

  const handleDeleteTicket = async () => {
    if (!ticket) return
    setIsDeleting(true)
    try {
      const res = await deleteErpTicketAction(ticket.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete ticket.')
        return
      }
      toast.success(`${ticket.ticket_code} deleted.`)
      setShowDeleteConfirm(false)
      onTicketDeleted(ticket.id)
    } finally {
      setIsDeleting(false)
    }
  }

  const handleReviewFeature = async (decision: 'APPROVED' | 'REJECTED') => {
    if (!ticket) return
    setIsReviewing(true)
    try {
      const res = await reviewFeatureRequestAction({
        ticketId: ticket.id,
        decision,
        note: approvalNote.trim() || undefined,
      })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to record Admin decision.')
        return
      }
      toast.success(
        decision === 'APPROVED'
          ? `${ticket.ticket_code} approved.`
          : `${ticket.ticket_code} rejected.`
      )
      setIsEditingApproval(false)
      onTicketUpdated(res.data)
      await loadDetail(ticket.id)
    } finally {
      setIsReviewing(false)
    }
  }

  const handleAssignDeveloper = async (developerValue: string) => {
    if (!ticket) return
    setSelectedDev(developerValue)
    setIsAssigning(true)
    try {
      const res = await assignErpTicketDeveloperAction({
        ticketId: ticket.id,
        developerId: developerValue === 'UNASSIGNED' ? null : developerValue,
      })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to assign developer.')
        setSelectedDev(ticket.assigned_to || 'UNASSIGNED')
        return
      }
      toast.success(
        developerValue === 'UNASSIGNED'
          ? 'Unassigned.'
          : `Assigned to ${res.data.assignee_name || 'developer'}.`
      )
      onTicketUpdated(res.data)
      await loadDetail(ticket.id)
    } finally {
      setIsAssigning(false)
    }
  }

  const handleSaveTriage = async () => {
    if (!ticket) return
    setIsUpdatingStatus(true)
    try {
      const res = await updateErpTicketStatusAction({
        ticketId: ticket.id,
        status: selectedStatus,
        priority: viewer.canTriage ? selectedPriority : undefined,
        severity: viewer.canTriage && !isFeature ? selectedSeverity : undefined,
        resolutionNote: resolutionNote.trim() || undefined,
      })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to update ticket.')
        return
      }
      toast.success(`Saved (${formatTicketStatusLabel(res.data.status)}).`)
      onTicketUpdated(res.data)
      await loadDetail(ticket.id)
    } finally {
      setIsUpdatingStatus(false)
    }
  }

  return (
    <div className="border-t border-border/50 bg-muted/15 px-4 sm:px-5 py-4 space-y-4">
      {isLoading && !detail ? (
        <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>Loading ticket details...</span>
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 py-2 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : ticket ? (
        <>
          {/* 1. Description & Actions */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Description
              </h4>
              {canDeleteTicket && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 gap-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              )}
            </div>

            <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">
              {ticket.description}
            </p>

            {!isFeature && (ticket.steps_to_reproduce || ticket.expected_behavior || ticket.actual_behavior) && (
              <div className="space-y-3 pt-2 text-sm">
                {ticket.steps_to_reproduce && (
                  <div className="border-l-2 border-border/70 pl-3 space-y-1">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground block">
                      Steps to Reproduce
                    </span>
                    <p className="whitespace-pre-wrap text-foreground/90 leading-relaxed">
                      {ticket.steps_to_reproduce}
                    </p>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {ticket.expected_behavior && (
                    <div className="border-l-2 border-emerald-500/45 pl-3 space-y-1">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-emerald-700 dark:text-emerald-300 block">
                        Expected
                      </span>
                      <p className="text-xs sm:text-sm whitespace-pre-wrap text-foreground/90 leading-relaxed">
                        {ticket.expected_behavior}
                      </p>
                    </div>
                  )}
                  {ticket.actual_behavior && (
                    <div className="border-l-2 border-rose-500/45 pl-3 space-y-1">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-rose-700 dark:text-rose-300 block">
                        Actual
                      </span>
                      <p className="text-xs sm:text-sm whitespace-pre-wrap text-foreground/90 leading-relaxed">
                        {ticket.actual_behavior}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {ticket.attachment_urls.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {ticket.attachment_urls.map((url, idx) => (
                  <a
                    key={`${url}-${idx}`}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group relative h-16 w-24 rounded-lg border border-border/60 overflow-hidden bg-muted/30 hover:border-primary/60 transition-colors"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`Screenshot ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 p-0.5 text-white">
                      <ExternalLink className="h-2.5 w-2.5" />
                    </span>
                  </a>
                ))}
              </div>
            )}

            {ticket.resolution_note && (
              <p className="text-xs sm:text-sm rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-800 dark:text-emerald-200">
                <strong className="font-medium">Resolved:</strong> {ticket.resolution_note}
              </p>
            )}
          </div>

          {/* 2. Admin Approval Row (Admin only on Feature Requests) */}
          {showAdminApprovalBar && (
            ticket.approval_status === 'PENDING_APPROVAL' || isEditingApproval ? (
              <div className="pt-3 border-t border-border/50 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-primary">
                    Admin Approval
                  </span>
                  {isEditingApproval && (
                    <button
                      type="button"
                      onClick={() => setIsEditingApproval(false)}
                      className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={approvalNote}
                    onChange={(e) => setApprovalNote(e.target.value)}
                    placeholder="Optional review note..."
                    className="flex-1 h-8 bg-input-bg border-input focus-visible:ring-ring text-xs"
                  />
                  <div className="flex gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleReviewFeature('APPROVED')}
                      disabled={isReviewing}
                      className="flex-1 sm:flex-none bg-primary text-primary-foreground hover:bg-primary/90 gap-1.5 h-8 text-xs"
                    >
                      {isReviewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                      Approve
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleReviewFeature('REJECTED')}
                      disabled={isReviewing}
                      className="flex-1 sm:flex-none border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-500/10 gap-1.5 h-8 text-xs"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="pt-3 border-t border-border/50 flex items-center justify-between gap-2 flex-wrap text-xs">
                <div className="flex items-center gap-2 text-muted-foreground min-w-0">
                  <ShieldCheck
                    className={
                      ticket.approval_status === 'APPROVED'
                        ? 'h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400'
                        : 'h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400'
                    }
                  />
                  <span>
                    <strong className="text-foreground font-medium">
                      {ticket.approval_status === 'APPROVED' ? 'Approved' : 'Rejected'}
                    </strong>
                    {ticket.approver_name ? ` by ${ticket.approver_name}` : ''}
                    {ticket.approved_at ? ` · ${dayjs(ticket.approved_at).fromNow()}` : ''}
                    {ticket.approval_note ? ` — "${ticket.approval_note}"` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditingApproval(true)}
                  className="text-[11px] font-medium text-primary hover:underline cursor-pointer shrink-0"
                >
                  Change
                </button>
              </div>
            )
          )}

          {/* 3. Inline Workflow Controls (Dev HOD / Admin / Assigned Dev) */}
          {canUpdateStatus && !isWorkLocked && (
            <div className="pt-3 border-t border-border/50">
              <div className="flex flex-col lg:flex-row lg:items-end gap-2.5">
                {viewer.canTriage && (
                  <div className="flex flex-col gap-1.5 w-full lg:w-[160px] shrink-0">
                    <Label className="text-[11px] leading-none text-muted-foreground">Assignee</Label>
                    <Select
                      value={selectedDev}
                      onValueChange={(v) => v && handleAssignDeveloper(v)}
                      disabled={isAssigning}
                    >
                      <SelectTrigger className="w-full h-8 data-[size=default]:h-8 py-1 bg-input-bg border-input text-xs">
                        <SelectValue>
                          {selectedDev === 'UNASSIGNED'
                            ? 'Unassigned'
                            : (detail?.developers || []).find((d) => d.id === selectedDev)?.name ||
                              ticket.assignee_name ||
                              'Unassigned'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="UNASSIGNED">Unassigned</SelectItem>
                        {(detail?.developers || []).map((dev) => (
                          <SelectItem key={dev.id} value={dev.id}>
                            {dev.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="flex flex-col gap-1.5 w-full lg:w-[130px] shrink-0">
                  <Label className="text-[11px] leading-none text-muted-foreground">Status</Label>
                  <Select
                    value={selectedStatus}
                    onValueChange={(v) => v && setSelectedStatus(v as ErpTicketStatus)}
                    disabled={isUpdatingStatus}
                  >
                    <SelectTrigger className="w-full h-8 data-[size=default]:h-8 py-1 bg-input-bg border-input text-xs">
                      <SelectValue>{formatTicketStatusLabel(selectedStatus)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {ERP_TICKET_WORK_STATUSES.map((st) => (
                        <SelectItem key={st} value={st}>
                          {formatTicketStatusLabel(st)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {viewer.canTriage && (
                  <div className="flex flex-col gap-1.5 w-full lg:w-[115px] shrink-0">
                    <Label className="text-[11px] leading-none text-muted-foreground">Priority</Label>
                    <Select
                      value={selectedPriority}
                      onValueChange={(v) => v && setSelectedPriority(v as ErpTicketPriority)}
                      disabled={isUpdatingStatus}
                    >
                      <SelectTrigger className="w-full h-8 data-[size=default]:h-8 py-1 bg-input-bg border-input text-xs">
                        <SelectValue>
                          {selectedPriority.charAt(0) + selectedPriority.slice(1).toLowerCase()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {ERP_TICKET_PRIORITIES.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p.charAt(0) + p.slice(1).toLowerCase()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {viewer.canTriage && !isFeature && (
                  <div className="flex flex-col gap-1.5 w-full lg:w-[115px] shrink-0">
                    <Label className="text-[11px] leading-none text-muted-foreground">Severity</Label>
                    <Select
                      value={selectedSeverity}
                      onValueChange={(v) => v && setSelectedSeverity(v as ErpTicketSeverity)}
                      disabled={isUpdatingStatus}
                    >
                      <SelectTrigger className="w-full h-8 data-[size=default]:h-8 py-1 bg-input-bg border-input text-xs">
                        <SelectValue>
                          {selectedSeverity.charAt(0) + selectedSeverity.slice(1).toLowerCase()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {ERP_TICKET_SEVERITIES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s.charAt(0) + s.slice(1).toLowerCase()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                  <Label className="text-[11px] leading-none text-muted-foreground">Note</Label>
                  <Input
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Progress or resolution note (optional)..."
                    className="w-full h-8 bg-input-bg border-input focus-visible:ring-ring text-xs"
                  />
                </div>

                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveTriage}
                  disabled={isUpdatingStatus}
                  className="h-8 shrink-0 bg-primary text-primary-foreground hover:bg-primary/90 gap-1.5 w-full lg:w-auto px-3.5 text-xs"
                >
                  {isUpdatingStatus && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Update
                </Button>
              </div>
            </div>
          )}

          <ConfirmModal
            open={showDeleteConfirm}
            onOpenChange={setShowDeleteConfirm}
            title={`Delete ${ticket.ticket_code}?`}
            description="This permanently deletes the ticket along with its comments and activity history. This cannot be undone."
            confirmText="Delete"
            cancelText="Cancel"
            variant="destructive"
            isLoading={isDeleting}
            onConfirm={handleDeleteTicket}
          />
        </>
      ) : null}
    </div>
  )
}
