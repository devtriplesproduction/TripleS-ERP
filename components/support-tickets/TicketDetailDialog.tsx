'use client'

import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import {
  Check,
  X,
  Loader2,
  Send,
  ExternalLink,
  AlertCircle,
  MessageSquare,
  Activity,
  Trash2,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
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
import { cn } from '@/lib/utils'
import {
  addErpTicketCommentAction,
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
import {
  TicketApprovalBadge,
  TicketTypeBadge,
  TicketWorkStatusBadge,
  formatTicketStatusLabel,
} from './ticket-badges'

dayjs.extend(relativeTime)

interface TicketDetailDialogProps {
  ticketId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  viewer: ErpTicketViewerContext
  onTicketUpdated: (ticket: ErpTicket) => void
  onTicketDeleted?: (ticketId: string) => void
}

export function TicketDetailDialog({
  ticketId,
  open,
  onOpenChange,
  viewer,
  onTicketUpdated,
  onTicketDeleted,
}: TicketDetailDialogProps) {
  const [detail, setDetail] = useState<ErpTicketDetail | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeFeed, setActiveFeed] = useState<'comments' | 'activity'>('comments')

  // Admin approval state
  const [approvalNote, setApprovalNote] = useState('')
  const [isReviewing, setIsReviewing] = useState(false)

  // Triage state
  const [selectedDev, setSelectedDev] = useState<string>('UNASSIGNED')
  const [selectedStatus, setSelectedStatus] = useState<ErpTicketStatus>('OPEN')
  const [selectedPriority, setSelectedPriority] = useState<ErpTicketPriority>('MEDIUM')
  const [selectedSeverity, setSelectedSeverity] = useState<ErpTicketSeverity>('MAJOR')
  const [resolutionNote, setResolutionNote] = useState('')
  const [isAssigning, setIsAssigning] = useState(false)
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false)

  // Comment state
  const [commentText, setCommentText] = useState('')
  const [isPostingComment, setIsPostingComment] = useState(false)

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
    if (open && ticketId) {
      loadDetail(ticketId)
    } else if (!open) {
      setDetail(null)
      setError(null)
      setCommentText('')
      setActiveFeed('comments')
    }
  }, [open, ticketId, loadDetail])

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
      onOpenChange(false)
      onTicketDeleted?.(ticket.id)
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

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ticket || !commentText.trim()) return
    setIsPostingComment(true)
    try {
      const res = await addErpTicketCommentAction({
        ticketId: ticket.id,
        message: commentText.trim(),
      })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to post reply.')
        return
      }
      setCommentText('')
      await loadDetail(ticket.id)
    } finally {
      setIsPostingComment(false)
    }
  }

  const priorityLabel = ticket
    ? ticket.priority.charAt(0) + ticket.priority.slice(1).toLowerCase()
    : ''

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="data-closed:animate-none"
        className="sm:max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden p-0 sm:p-0 gap-0 glass-popover bg-popover text-popover-foreground border-border/70 data-closed:animate-none"
      >
        {isLoading && !detail ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 gap-2.5 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <p className="text-sm">Loading ticket...</p>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-12 px-6 gap-3 text-center">
            <AlertCircle className="h-7 w-7 text-rose-600 dark:text-rose-400" />
            <p className="text-sm text-rose-700 dark:text-rose-300">{error}</p>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        ) : ticket ? (
          <div className="flex flex-col flex-1 min-h-0">
            {/* Polished Fixed Header */}
            <DialogHeader className="static shrink-0 space-y-2.5 px-5 sm:px-6 pt-5 pb-4 pr-14 border-b border-border/60 bg-popover">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20">
                  {ticket.ticket_code}
                </span>
                <TicketTypeBadge type={ticket.type} />
                {isWorkLocked ? (
                  <TicketApprovalBadge approvalStatus={ticket.approval_status} />
                ) : (
                  <TicketWorkStatusBadge status={ticket.status} />
                )}
              </div>

              <DialogTitle className="text-lg sm:text-xl font-semibold tracking-tight leading-snug text-foreground">
                {ticket.title}
              </DialogTitle>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <DialogDescription className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="inline-flex items-center gap-1.5 text-foreground font-medium">
                    <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full bg-primary/15 text-[10px] font-semibold text-primary">
                      {(ticket.submitter_name || '?').charAt(0).toUpperCase()}
                    </span>
                    {ticket.submitter_name}
                  </span>
                  <span className="opacity-50">·</span>
                  <span>{ticket.module_area}</span>
                  <span className="opacity-50">·</span>
                  <span>{priorityLabel} priority</span>
                  {!isFeature && ticket.severity && (
                    <>
                      <span className="opacity-50">·</span>
                      <span>
                        {ticket.severity.charAt(0) + ticket.severity.slice(1).toLowerCase()} severity
                      </span>
                    </>
                  )}
                  <span className="opacity-50">·</span>
                  <span>{dayjs(ticket.created_at).format('DD MMM, h:mm A')}</span>
                </DialogDescription>

                {canDeleteTicket && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowDeleteConfirm(true)}
                    className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 gap-1 -mr-2"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                )}
              </div>
            </DialogHeader>

            {/* Clean Single-Flow Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
              {/* 1. Description & Bug Details */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Description
                </h4>
                <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                  {ticket.description}
                </p>

                {!isFeature && (ticket.steps_to_reproduce || ticket.expected_behavior || ticket.actual_behavior) && (
                  <div className="space-y-2.5 pt-2 text-sm">
                    {ticket.steps_to_reproduce && (
                      <div>
                        <span className="text-xs font-medium text-muted-foreground block mb-0.5">
                          Steps to reproduce
                        </span>
                        <p className="whitespace-pre-wrap text-foreground/90">
                          {ticket.steps_to_reproduce}
                        </p>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {ticket.expected_behavior && (
                        <div>
                          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 block mb-0.5">
                            Expected
                          </span>
                          <p className="text-xs sm:text-sm whitespace-pre-wrap text-foreground/90">
                            {ticket.expected_behavior}
                          </p>
                        </div>
                      )}
                      {ticket.actual_behavior && (
                        <div>
                          <span className="text-xs font-medium text-rose-700 dark:text-rose-300 block mb-0.5">
                            Actual
                          </span>
                          <p className="text-xs sm:text-sm whitespace-pre-wrap text-foreground/90">
                            {ticket.actual_behavior}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {ticket.attachment_urls.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2">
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

              {/* 2. Compact Admin Approval Row (Admin only, Feature Requests only) */}
              {showAdminApprovalBar && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-primary">
                      Admin Approval
                    </span>
                    {ticket.approved_at && ticket.approver_name && (
                      <span className="text-[11px] text-muted-foreground">
                        {ticket.approval_status === 'APPROVED' ? 'Approved' : 'Rejected'} by {ticket.approver_name} · {dayjs(ticket.approved_at).fromNow()}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={approvalNote}
                      onChange={(e) => setApprovalNote(e.target.value)}
                      placeholder="Optional review note..."
                      className="flex-1 h-9 bg-input-bg border-input focus-visible:ring-ring"
                    />
                    <div className="flex gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleReviewFeature('APPROVED')}
                        disabled={isReviewing}
                        className="flex-1 sm:flex-none bg-primary text-primary-foreground hover:bg-primary/90 gap-1.5 h-9"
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
                        className="flex-1 sm:flex-none border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-500/10 gap-1.5 h-9"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. Compact Inline Workflow Controls (Dev HOD / Admin / Assigned Dev) */}
              {canUpdateStatus && !isWorkLocked && (
                <div className="pt-4 border-t border-border/50 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {viewer.canTriage && (
                      <div className="space-y-1 col-span-2 sm:col-span-1">
                        <Label className="text-[11px] text-muted-foreground">Assignee</Label>
                        <Select
                          value={selectedDev}
                          onValueChange={(v) => v && handleAssignDeveloper(v)}
                          disabled={isAssigning}
                        >
                          <SelectTrigger className="w-full h-9 bg-input-bg border-input text-xs">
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

                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Status</Label>
                      <Select
                        value={selectedStatus}
                        onValueChange={(v) => v && setSelectedStatus(v as ErpTicketStatus)}
                        disabled={isUpdatingStatus}
                      >
                        <SelectTrigger className="w-full h-9 bg-input-bg border-input text-xs">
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
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Priority</Label>
                        <Select
                          value={selectedPriority}
                          onValueChange={(v) => v && setSelectedPriority(v as ErpTicketPriority)}
                          disabled={isUpdatingStatus}
                        >
                          <SelectTrigger className="w-full h-9 bg-input-bg border-input text-xs">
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
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Severity</Label>
                        <Select
                          value={selectedSeverity}
                          onValueChange={(v) => v && setSelectedSeverity(v as ErpTicketSeverity)}
                          disabled={isUpdatingStatus}
                        >
                          <SelectTrigger className="w-full h-9 bg-input-bg border-input text-xs">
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
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={resolutionNote}
                      onChange={(e) => setResolutionNote(e.target.value)}
                      placeholder="Progress or resolution note (optional)..."
                      className="flex-1 bg-input-bg border-input focus-visible:ring-ring"
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveTriage}
                      disabled={isUpdatingStatus}
                      className="h-9 shrink-0 bg-primary text-primary-foreground hover:bg-primary/90 gap-1.5"
                    >
                      {isUpdatingStatus && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Save Update
                    </Button>
                  </div>
                </div>
              )}

              {/* 4. Minimal Comments / Activity Feed */}
              <div className="pt-1 space-y-3">
                <div className="flex items-center gap-5 border-b border-border/60">
                  <button
                    type="button"
                    onClick={() => setActiveFeed('comments')}
                    className={cn(
                      'inline-flex items-center gap-1.5 pb-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer -mb-px',
                      activeFeed === 'comments'
                        ? 'border-primary text-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Comments ({detail?.comments.length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveFeed('activity')}
                    className={cn(
                      'inline-flex items-center gap-1.5 pb-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer -mb-px',
                      activeFeed === 'activity'
                        ? 'border-primary text-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Activity className="h-3.5 w-3.5" />
                    Activity ({detail?.activity.length || 0})
                  </button>
                </div>

                {activeFeed === 'comments' ? (
                  <div className="space-y-3">
                    {detail?.comments.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-3 text-center rounded-lg border border-dashed border-border/60 bg-muted/15">
                        No comments yet. Be the first to reply.
                      </p>
                    ) : (
                      <div className="space-y-3 max-h-52 overflow-y-auto pr-1">
                        {detail?.comments.map((comment) => (
                          <div key={comment.id} className="flex items-start gap-2.5 text-sm">
                            <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/12 text-[11px] font-semibold text-primary">
                              {(comment.author_name || '?').charAt(0).toUpperCase()}
                            </span>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-2 text-xs">
                                <span className="font-semibold text-foreground">
                                  {comment.author_name}
                                </span>
                                <span className="text-muted-foreground">
                                  {dayjs(comment.created_at).fromNow()}
                                </span>
                              </div>
                              <p className="text-foreground/90 whitespace-pre-wrap leading-relaxed">
                                {comment.message}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handlePostComment} className="flex items-center gap-2">
                      <Input
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Write a reply..."
                        className="flex-1 h-10 bg-input-bg border-input focus-visible:ring-ring"
                      />
                      <Button
                        type="submit"
                        size="icon"
                        disabled={isPostingComment || !commentText.trim()}
                        className="h-10 w-10 shrink-0 bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
                        aria-label="Send reply"
                      >
                        {isPostingComment ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                      </Button>
                    </form>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                    {detail?.activity.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-3 text-center">
                        No activity recorded yet.
                      </p>
                    ) : (
                      detail?.activity.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-start justify-between gap-3 text-xs py-1"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" />
                            <p className="text-foreground/90 leading-relaxed min-w-0">
                              {item.summary}
                            </p>
                          </div>
                          <span className="text-[11px] text-muted-foreground shrink-0">
                            {dayjs(item.created_at).fromNow()}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>

    <ConfirmModal
      open={showDeleteConfirm}
      onOpenChange={setShowDeleteConfirm}
      title={ticket ? `Delete ${ticket.ticket_code}?` : 'Delete ticket?'}
      description="This permanently deletes the ticket along with its comments and activity history. This cannot be undone."
      confirmText="Delete"
      cancelText="Cancel"
      variant="destructive"
      isLoading={isDeleting}
      onConfirm={handleDeleteTicket}
    />
    </>
  )
}
