'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  ProjectTicket,
  ProjectTicketComment,
  ProjectTicketAttachment,
  TicketStatus,
  TicketUserProfile,
} from '@/types/tickets'
import { TicketStatusBadge } from './TicketStatusBadge'
import { TicketPriorityBadge } from './TicketPriorityBadge'
import { validateClientFile, UPLOAD_PROFILES } from '@/lib/security/file-upload-constants'
import {
  getProjectTicketByIdAction,
  updateTicketStatusAction,
  reassignTicketAction,
  addTicketCommentAction,
  getProjectTeamMembersForTicketAction,
  getTicketAttachmentUrlAction,
} from '@/lib/actions/tickets'
import { createClient } from '@/lib/supabase/client'
import {
  Loader2,
  Send,
  Paperclip,
  X,
  FileText,
  Download,
  Calendar,
  Clock,
  User,
  ShieldCheck,
  CheckCircle2,
  PlayCircle,
  PauseCircle,
  RotateCcw,
  CheckCheck,
  UserPlus,
  MessageSquare,
  History,
  FileBox,
  ExternalLink,
} from 'lucide-react'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import { broadcastNotificationUpdate } from '@/lib/notifications-client'
import { AssigneeSelector } from '@/components/common/AssigneeSelector'

dayjs.extend(relativeTime)

interface TicketDetailsDrawerProps {
  isOpen: boolean
  onClose: () => void
  ticketId: string | null
  currentUserId: string
  currentUserRole?: string
  isCurrentUserHod?: boolean
  onTicketUpdated?: () => void
}

export function TicketDetailsDrawer({
  isOpen,
  onClose,
  ticketId,
  currentUserId,
  currentUserRole,
  isCurrentUserHod,
  onTicketUpdated,
}: TicketDetailsDrawerProps) {
  const [ticket, setTicket] = useState<ProjectTicket | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<'conversation' | 'attachments' | 'history'>('conversation')

  // Conversation input state
  const [replyMessage, setReplyMessage] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isSending, setIsSending] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // Status transition state
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false)
  const [statusRemarks, setStatusRemarks] = useState('')
  const [showRemarksInput, setShowRemarksInput] = useState<TicketStatus | null>(null)

  // Reassign state
  const [isReassigning, setIsReassigning] = useState(false)
  const [showReassignModal, setShowReassignModal] = useState(false)
  const [teamMembers, setTeamMembers] = useState<TicketUserProfile[]>([])
  const [selectedNewAssignee, setSelectedNewAssignee] = useState<string>('')

  // 1. Load Ticket Details
  const loadTicket = useCallback(async (silent = false) => {
    if (!ticketId) return
    if (!silent) setIsLoading(true)

    try {
      const res = await getProjectTicketByIdAction(ticketId)
      if (res.success && res.data) {
        setTicket(res.data)
      } else if (!silent) {
        toast.error(res.error || 'Failed to load ticket details')
      }
    } catch (err: any) {
      if (!silent) toast.error(err.message || 'Error loading ticket')
    } finally {
      if (!silent) setIsLoading(false)
    }
  }, [ticketId])

  useEffect(() => {
    if (isOpen && ticketId) {
      loadTicket()
    } else {
      setTicket(null)
      setReplyMessage('')
      setSelectedFile(null)
      setShowRemarksInput(null)
      setShowReassignModal(false)
    }
  }, [isOpen, ticketId, loadTicket])

  // 2. Realtime Subscriptions (Supabase Channel + BroadcastChannel)
  useEffect(() => {
    if (!isOpen || !ticketId) return

    const supabase = createClient()
    const channelName = `ticket-realtime-${ticketId}`
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_tickets', filter: `id=eq.${ticketId}` },
        () => {
          loadTicket(true)
          onTicketUpdated?.()
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'project_ticket_comments', filter: `ticket_id=eq.${ticketId}` },
        () => {
          loadTicket(true)
        }
      )
      .subscribe()

    // Cross-tab broadcast listener
    let bc: BroadcastChannel | null = null
    try {
      bc = new BroadcastChannel('erp-notifications-channel')
      bc.onmessage = (event) => {
        if (event.data?.type === 'REFRESH_NOTIFICATIONS' || event.data?.ticketId === ticketId) {
          loadTicket(true)
        }
      }
    } catch {}

    return () => {
      supabase.removeChannel(channel)
      if (bc) bc.close()
    }
  }, [isOpen, ticketId, loadTicket, onTicketUpdated])

  // Auto-scroll chat to bottom on new comments
  useEffect(() => {
    if (activeTab === 'conversation' && ticket?.comments) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [ticket?.comments, activeTab])

  // Permissions helpers
  const isRequester = ticket?.raised_by === currentUserId
  const isAssignee = ticket?.assigned_to === currentUserId
  const isPM = ticket?.project_manager_profile?.id === currentUserId
  const isAdmin = currentUserRole === 'Admin' || Boolean(isCurrentUserHod)
  const canManageAssignment = isPM || isAdmin

  // Handle Send Reply
  const handleSendReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!ticketId || (!replyMessage.trim() && !selectedFile) || isSending) return

    setIsSending(true)
    try {
      const formData = new FormData()
      formData.append('message', replyMessage.trim())
      if (selectedFile) {
        formData.append('attachment', selectedFile)
      }

      const res = await addTicketCommentAction(ticketId, formData)
      if (!res.success) {
        toast.error(res.error || 'Failed to send reply')
        return
      }

      // Optimistically append comment immediately
      if (res.data) {
        const newComment = res.data
        setTicket((prev) => {
          if (!prev) return prev
          const cur = prev.comments || []
          if (cur.some((c) => c.id === newComment.id)) return prev
          return {
            ...prev,
            comments: [...cur, newComment],
            comments_count: (prev.comments_count || 0) + 1,
          }
        })
      }

      setReplyMessage('')
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      broadcastNotificationUpdate()
      await loadTicket(true)
      onTicketUpdated?.()
    } catch (err: any) {
      toast.error(err.message || 'Error sending reply')
    } finally {
      setIsSending(false)
    }
  }

  // Handle Status Update
  const handleUpdateStatus = async (newStatus: TicketStatus) => {
    if (!ticketId || isUpdatingStatus) return

    setIsUpdatingStatus(true)
    try {
      const res = await updateTicketStatusAction(ticketId, newStatus, statusRemarks.trim() || undefined)
      if (!res.success) {
        toast.error(res.error || 'Failed to update status')
        return
      }

      toast.success(`Ticket status updated to ${newStatus}`)
      setShowRemarksInput(null)
      setStatusRemarks('')
      broadcastNotificationUpdate()
      await loadTicket(true)
      onTicketUpdated?.()
    } catch (err: any) {
      toast.error(err.message || 'Error updating status')
    } finally {
      setIsUpdatingStatus(false)
    }
  }

  // Handle Open Reassign Modal
  const handleOpenReassign = async () => {
    if (!ticket) return
    setShowReassignModal(true)
    try {
      const res = await getProjectTeamMembersForTicketAction(ticket.project_id)
      if (res.success && res.data) {
        setTeamMembers(res.data)
        setSelectedNewAssignee(ticket.assigned_to)
      }
    } catch (err) {
      toast.error('Failed to load project members')
    }
  }

  // Handle Submit Reassignment
  const handleSubmitReassignment = async () => {
    if (!ticketId || !selectedNewAssignee || isReassigning) return
    setIsReassigning(true)
    try {
      const res = await reassignTicketAction(ticketId, selectedNewAssignee)
      if (!res.success) {
        toast.error(res.error || 'Failed to reassign ticket')
        return
      }
      toast.success('Ticket reassigned successfully!')
      setShowReassignModal(false)
      broadcastNotificationUpdate()
      await loadTicket(true)
      onTicketUpdated?.()
    } catch (err: any) {
      toast.error(err.message || 'Error reassigning ticket')
    } finally {
      setIsReassigning(false)
    }
  }

  // Handle Download File
  const handleDownloadAttachment = async (filePath: string, fileName: string) => {
    try {
      const res = await getTicketAttachmentUrlAction(filePath, fileName)
      if (res.success && res.data) {
        window.open(res.data, '_blank')
      } else {
        toast.error(res.error || 'Failed to generate download URL')
      }
    } catch {
      toast.error('Download error')
    }
  }

  if (!isOpen) return null

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-4xl max-h-[92vh] flex flex-col p-0 overflow-hidden bg-card border-border shadow-2xl">
        {isLoading || !ticket ? (
          <div className="flex flex-col items-center justify-center p-16 gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground font-medium">Loading ticket details...</p>
          </div>
        ) : (
          <div className="flex flex-col h-full overflow-hidden">
            {/* Header */}
            <div className="border-b border-border/80 px-5 py-4 bg-muted/20 shrink-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-secondary border border-border text-foreground tracking-wider">
                    {ticket.ticket_number}
                  </span>
                  <TicketStatusBadge status={ticket.status} />
                  <TicketPriorityBadge priority={ticket.priority} />
                  <Badge variant="outline" className="text-xs bg-secondary/50 font-medium">
                    {ticket.category}
                  </Badge>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground hidden sm:inline">
                    Created {dayjs(ticket.created_at).fromNow()}
                  </span>
                </div>
              </div>

              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground mt-2 font-sans line-clamp-2">
                {ticket.title}
              </h2>
            </div>

            {/* Workflow Action Bar */}
            <div className="border-b border-border/80 px-5 py-2.5 bg-secondary/30 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar shrink-0">
              <div className="flex items-center gap-2 flex-wrap">
                {/* Assignee Actions */}
                {isAssignee && ticket.status === 'OPEN' && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isUpdatingStatus}
                    onClick={() => handleUpdateStatus('ACKNOWLEDGED')}
                    className="h-8 text-xs font-semibold gap-1.5 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border-indigo-500/30"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Acknowledge Request</span>
                  </Button>
                )}

                {isAssignee && (ticket.status === 'OPEN' || ticket.status === 'ACKNOWLEDGED') && (
                  <Button
                    size="sm"
                    disabled={isUpdatingStatus}
                    onClick={() => handleUpdateStatus('IN_PROGRESS')}
                    className="h-8 text-xs font-semibold gap-1.5 bg-amber-500 hover:bg-amber-600 text-white"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    <span>Start Working</span>
                  </Button>
                )}

                {isAssignee && ticket.status === 'IN_PROGRESS' && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isUpdatingStatus}
                      onClick={() => handleUpdateStatus('ON_HOLD')}
                      className="h-8 text-xs font-semibold gap-1.5 bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30"
                    >
                      <PauseCircle className="w-3.5 h-3.5" />
                      <span>Put On Hold</span>
                    </Button>
                    <Button
                      size="sm"
                      disabled={isUpdatingStatus}
                      onClick={() => handleUpdateStatus('RESOLVED')}
                      className="h-8 text-xs font-semibold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark as Resolved</span>
                    </Button>
                  </>
                )}

                {isAssignee && ticket.status === 'ON_HOLD' && (
                  <Button
                    size="sm"
                    disabled={isUpdatingStatus}
                    onClick={() => handleUpdateStatus('IN_PROGRESS')}
                    className="h-8 text-xs font-semibold gap-1.5 bg-amber-500 hover:bg-amber-600 text-white"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    <span>Resume Work</span>
                  </Button>
                )}

                {/* Requester Actions */}
                {isRequester && ticket.status === 'RESOLVED' && (
                  <>
                    <Button
                      size="sm"
                      disabled={isUpdatingStatus}
                      onClick={() => handleUpdateStatus('CLOSED')}
                      className="h-8 text-xs font-semibold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Confirm & Close Ticket</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isUpdatingStatus}
                      onClick={() => handleUpdateStatus('OPEN')}
                      className="h-8 text-xs font-semibold gap-1.5 text-rose-500 border-rose-500/30 hover:bg-rose-500/10"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reopen Request</span>
                    </Button>
                  </>
                )}

                {isRequester && ticket.status === 'OPEN' && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isUpdatingStatus}
                    onClick={() => handleUpdateStatus('CLOSED')}
                    className="h-8 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Cancel / Close
                  </Button>
                )}

                {/* PM / Admin Actions */}
                {(isAdmin || isPM) && (
                  <div className="flex items-center gap-1.5">
                    {ticket.status !== 'CLOSED' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleUpdateStatus('CLOSED')}
                        disabled={isUpdatingStatus}
                        className="h-8 text-xs font-medium"
                      >
                        Force Close
                      </Button>
                    )}
                    {ticket.status === 'CLOSED' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleUpdateStatus('OPEN')}
                        disabled={isUpdatingStatus}
                        className="h-8 text-xs font-medium gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Reopen
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Reassign Button (PM / Admin only) */}
              {canManageAssignment && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleOpenReassign}
                  className="h-8 text-xs font-semibold gap-1 text-primary border-primary/30 hover:bg-primary/10 shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Reassign</span>
                </Button>
              )}
            </div>

            {/* Main Content Area (2-column layout on desktop) */}
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
              {/* Left Column: Details, People, Immutable Original Request */}
              <div className="lg:col-span-5 border-r border-border/80 overflow-y-auto p-5 space-y-5 bg-card">
                {/* People Cards */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    People
                  </h3>

                  <div className="grid grid-cols-1 gap-2.5">
                    {/* Requester */}
                    <div className="flex items-center justify-between p-2.5 rounded-lg border border-border/80 bg-secondary/30">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-9 w-9 border border-border">
                          <AvatarImage src={ticket.requester_profile?.profile_photo || ''} />
                          <AvatarFallback className="text-xs bg-primary/20 text-primary font-bold">
                            {(ticket.requester_profile?.name || 'U').slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-foreground">
                              {ticket.requester_profile?.name}
                            </span>
                            <span className="text-[10px] bg-secondary px-1.5 py-0.2 rounded text-muted-foreground">
                              Requester
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {ticket.requester_profile?.designation || 'Team Member'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Assigned Employee */}
                    <div className="flex items-center justify-between p-2.5 rounded-lg border border-primary/30 bg-primary/5">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-9 w-9 border border-primary/40">
                          <AvatarImage src={ticket.assignee_profile?.profile_photo || ''} />
                          <AvatarFallback className="text-xs bg-primary text-primary-foreground font-bold">
                            {(ticket.assignee_profile?.name || 'A').slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-foreground">
                              {ticket.assignee_profile?.name}
                            </span>
                            <span className="text-[10px] bg-primary/20 text-primary px-1.5 py-0.2 rounded font-semibold">
                              Assignee
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {ticket.assignee_profile?.designation || 'Assigned Member'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Project Manager */}
                    {ticket.project_manager_profile && (
                      <div className="flex items-center justify-between p-2.5 rounded-lg border border-border/80 bg-secondary/30">
                        <div className="flex items-center gap-3">
                          <Avatar className="h-8 w-8 border border-border">
                            <AvatarImage src={ticket.project_manager_profile.profile_photo || ''} />
                            <AvatarFallback className="text-xs bg-muted text-muted-foreground">
                              {(ticket.project_manager_profile.name || 'PM').slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <span className="text-xs font-semibold text-foreground">
                              {ticket.project_manager_profile.name}
                            </span>
                            <p className="text-[10px] text-muted-foreground">Project Manager</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Original Request Box (IMMUTABLE, SEPARATE) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Original Request
                    </h3>
                    <span className="text-[11px] text-muted-foreground">
                      {dayjs(ticket.created_at).format('DD MMM YYYY, hh:mm A')}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl border border-border bg-secondary/20 text-xs sm:text-[13px] leading-relaxed text-foreground whitespace-pre-wrap font-sans">
                    {ticket.description}
                  </div>
                </div>

                {/* Metadata Details */}
                <div className="space-y-2 pt-2 border-t border-border/70 text-xs">
                  <div className="flex items-center justify-between py-1 text-muted-foreground">
                    <span>Project</span>
                    <span className="font-semibold text-foreground">
                      {ticket.project_name || 'Project'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1 text-muted-foreground">
                    <span>Category</span>
                    <span className="font-medium text-foreground">{ticket.category}</span>
                  </div>
                  <div className="flex items-center justify-between py-1 text-muted-foreground">
                    <span>Last Updated</span>
                    <span className="font-medium text-foreground">
                      {dayjs(ticket.updated_at).fromNow()}
                    </span>
                  </div>
                  {ticket.resolved_at && (
                    <div className="flex items-center justify-between py-1 text-muted-foreground">
                      <span>Resolved At</span>
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">
                        {dayjs(ticket.resolved_at).format('DD MMM YYYY, hh:mm A')}
                      </span>
                    </div>
                  )}
                  {ticket.closed_at && (
                    <div className="flex items-center justify-between py-1 text-muted-foreground">
                      <span>Closed At</span>
                      <span className="font-medium text-foreground">
                        {dayjs(ticket.closed_at).format('DD MMM YYYY, hh:mm A')}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Tabbed Area (Conversation, Attachments, History) */}
              <div className="lg:col-span-7 flex flex-col h-full overflow-hidden bg-background">
                {/* Sub-tabs header */}
                <div className="border-b border-border/80 px-4 py-2 flex items-center justify-between bg-muted/20 shrink-0">
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant={activeTab === 'conversation' ? 'secondary' : 'ghost'}
                      onClick={() => setActiveTab('conversation')}
                      className="h-8 text-xs font-semibold gap-1.5 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Conversation</span>
                      {(ticket.comments?.length || 0) > 0 && (
                        <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-primary text-primary-foreground">
                          {ticket.comments?.length}
                        </span>
                      )}
                    </Button>

                    <Button
                      size="sm"
                      variant={activeTab === 'attachments' ? 'secondary' : 'ghost'}
                      onClick={() => setActiveTab('attachments')}
                      className="h-8 text-xs font-semibold gap-1.5 cursor-pointer"
                    >
                      <FileBox className="w-3.5 h-3.5" />
                      <span>Attachments</span>
                      {(ticket.attachments?.length || 0) > 0 && (
                        <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-secondary border border-border">
                          {ticket.attachments?.length}
                        </span>
                      )}
                    </Button>

                    <Button
                      size="sm"
                      variant={activeTab === 'history' ? 'secondary' : 'ghost'}
                      onClick={() => setActiveTab('history')}
                      className="h-8 text-xs font-semibold gap-1.5 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Timeline</span>
                    </Button>
                  </div>
                </div>

                {/* Sub-tab 1: Two-Way Conversation */}
                {activeTab === 'conversation' && (
                  <div className="flex-1 flex flex-col h-full overflow-hidden">
                    {/* Messages stream */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-4">
                      {ticket.comments && ticket.comments.length > 0 ? (
                        ticket.comments.map((comm) => {
                          const isSenderCurrent = comm.sender_id === currentUserId
                          const isSenderRequester = comm.sender_id === ticket.raised_by
                          const isSenderAssignee = comm.sender_id === ticket.assigned_to

                          let rolePill = 'Member'
                          if (isSenderRequester) rolePill = 'Requester'
                          else if (isSenderAssignee) rolePill = 'Assignee'

                          return (
                            <div
                              key={comm.id}
                              className={`flex gap-3 max-w-[88%] ${
                                isSenderCurrent ? 'ml-auto flex-row-reverse' : 'mr-auto'
                              }`}
                            >
                              <Avatar className="h-8 w-8 border border-border shrink-0 mt-0.5">
                                <AvatarImage src={comm.sender_profile?.profile_photo || ''} />
                                <AvatarFallback className="text-[10px] font-bold bg-primary/20 text-primary">
                                  {(comm.sender_profile?.name || 'U').slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>

                              <div className="flex flex-col space-y-1">
                                <div
                                  className={`flex items-center gap-1.5 text-[11px] text-muted-foreground ${
                                    isSenderCurrent ? 'flex-row-reverse' : ''
                                  }`}
                                >
                                  <span className="font-semibold text-foreground">
                                    {comm.sender_profile?.name || 'User'}
                                  </span>
                                  <span className="text-[10px] px-1 rounded bg-secondary/80 font-medium">
                                    {rolePill}
                                  </span>
                                  <span>•</span>
                                  <span>{dayjs(comm.created_at).format('hh:mm A')}</span>
                                </div>

                                <div
                                  className={`p-3 rounded-2xl text-xs sm:text-[13px] leading-relaxed shadow-xs ${
                                    isSenderCurrent
                                      ? 'bg-primary text-primary-foreground rounded-tr-xs'
                                      : 'bg-secondary/70 text-foreground border border-border/80 rounded-tl-xs'
                                  }`}
                                >
                                  <p className="whitespace-pre-wrap">{comm.message}</p>

                                  {/* Attached file if any */}
                                  {comm.attachments && comm.attachments.length > 0 && (
                                    <div className="mt-2 space-y-1">
                                      {comm.attachments.map((att) => (
                                        <button
                                          key={att.id}
                                          type="button"
                                          onClick={() =>
                                            handleDownloadAttachment(att.file_path, att.file_name)
                                          }
                                          className={`flex items-center gap-2 p-2 rounded-lg text-xs font-medium cursor-pointer transition-colors text-left w-full ${
                                            isSenderCurrent
                                              ? 'bg-black/20 hover:bg-black/30 text-primary-foreground'
                                              : 'bg-background hover:bg-secondary border border-border text-foreground'
                                          }`}
                                        >
                                          <FileText className="w-3.5 h-3.5 shrink-0" />
                                          <span className="truncate flex-1">{att.file_name}</span>
                                          <Download className="w-3.5 h-3.5 shrink-0 opacity-70" />
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })
                      ) : (
                        <div className="flex flex-col items-center justify-center h-full p-8 text-center text-muted-foreground gap-2">
                          <MessageSquare className="w-8 h-8 opacity-40" />
                          <p className="text-xs font-semibold">No messages yet</p>
                          <p className="text-[11px] max-w-xs">
                            Start the two-way conversation between the requester and assigned employee below.
                          </p>
                        </div>
                      )}
                      <div ref={messagesEndRef} />
                    </div>

                    {/* Reply input bar */}
                    <div className="border-t border-border/80 p-3 bg-card shrink-0 space-y-2">
                      {/* Attached file chip if selected */}
                      {selectedFile && (
                        <div className="flex items-center justify-between px-3 py-1.5 rounded-lg border border-border bg-secondary/50 text-xs">
                          <div className="flex items-center gap-2 truncate">
                            <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                            <span className="truncate font-medium text-foreground">
                              {selectedFile.name}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              ({(selectedFile.size / 1024).toFixed(1)} KB)
                            </span>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedFile(null)}
                            className="h-5 w-5 p-0 text-muted-foreground hover:text-destructive"
                          >
                            <X className="w-3 h-3" />
                          </Button>
                        </div>
                      )}

                      <div className="flex items-end gap-2">
                        <Textarea
                          placeholder="Type your reply to discuss this request... (Shift+Enter for newline)"
                          value={replyMessage}
                          onChange={(e) => setReplyMessage(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault()
                              handleSendReply()
                            }
                          }}
                          disabled={isSending}
                          rows={2}
                          className="min-h-[44px] max-h-32 text-xs sm:text-sm resize-none bg-background py-2.5"
                        />

                        <input
                          ref={fileInputRef}
                          type="file"
                          accept={UPLOAD_PROFILES.DOCUMENT.acceptAttribute}
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              const f = e.target.files[0]
                              const check = validateClientFile(f, { profile: 'DOCUMENT', maxSizeBytes: 5 * 1024 * 1024 })
                              if (!check.valid) {
                                toast.error(check.error)
                                e.target.value = ''
                                return
                              }
                              setSelectedFile(f)
                            }
                          }}
                        />

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isSending}
                          title="Attach file"
                          className="h-10 w-10 p-0 shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <Paperclip className="w-4 h-4" />
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleSendReply()}
                          disabled={isSending || (!replyMessage.trim() && !selectedFile)}
                          className="h-10 px-3.5 shrink-0 bg-foreground text-background hover:bg-foreground/90 font-semibold gap-1.5 cursor-pointer"
                        >
                          {isSending ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Send</span>
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Sub-tab 2: Attachments List */}
                {activeTab === 'attachments' && (
                  <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                    {ticket.attachments && ticket.attachments.length > 0 ? (
                      ticket.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center justify-between p-3 rounded-xl border border-border/80 bg-secondary/30 hover:bg-secondary/50 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="p-2.5 rounded-lg bg-primary/10 text-primary shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-semibold text-foreground truncate max-w-sm">
                                {att.file_name}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {att.file_size ? `${(att.file_size / 1024).toFixed(1)} KB` : 'Document'}{' '}
                                • {dayjs(att.created_at).format('DD MMM YYYY, hh:mm A')}
                              </p>
                            </div>
                          </div>

                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDownloadAttachment(att.file_path, att.file_name)}
                            className="h-8 px-2.5 text-xs font-medium gap-1 shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </Button>
                        </div>
                      ))
                    ) : (
                      <div className="flex flex-col items-center justify-center h-full p-8 text-center text-muted-foreground gap-2">
                        <FileBox className="w-8 h-8 opacity-40" />
                        <p className="text-xs font-semibold">No attachments yet</p>
                        <p className="text-[11px]">
                          Attachments uploaded during ticket creation or conversation replies will appear here.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Sub-tab 3: Timeline & Audit History */}
                {activeTab === 'history' && (
                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {ticket.history && ticket.history.length > 0 ? (
                      <div className="relative border-l-2 border-border/80 ml-3 space-y-4 py-2">
                        {ticket.history.map((hist) => (
                          <div key={hist.id} className="relative pl-5">
                            <div className="absolute -left-[9px] top-1 h-4 w-4 rounded-full bg-background border-2 border-primary" />
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-foreground">
                                  {hist.action}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  {dayjs(hist.created_at).format('DD MMM, hh:mm A')}
                                </span>
                              </div>
                              {hist.remarks && (
                                <p className="text-xs text-muted-foreground mt-0.5">
                                  {hist.remarks}
                                </p>
                              )}
                              {hist.old_value && hist.new_value && (
                                <p className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                                  {hist.old_value} → {hist.new_value}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center h-full p-8 text-center text-muted-foreground gap-2">
                        <History className="w-8 h-8 opacity-40" />
                        <p className="text-xs font-semibold">No timeline recorded yet</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Reassign Employee Modal */}
        {showReassignModal && (
          <Dialog open={showReassignModal} onOpenChange={setShowReassignModal}>
            <DialogContent className="sm:max-w-md bg-card border-border">
              <DialogHeader>
                <DialogTitle className="text-base font-bold text-foreground">
                  Reassign Ticket
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <p className="text-xs text-muted-foreground">
                  Select an active member from this project's team to take over this request.
                </p>

                <div className="py-1">
                  <AssigneeSelector
                    single
                    hideLabel
                    employees={teamMembers}
                    value={selectedNewAssignee}
                    onValueChange={setSelectedNewAssignee}
                    placeholder="Select team member from project..."
                    searchPlaceholder="Search project team members..."
                    disabled={isReassigning}
                    emptyMessage="No project team members available."
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowReassignModal(false)}
                    disabled={isReassigning}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleSubmitReassignment}
                    disabled={isReassigning || !selectedNewAssignee}
                    className="bg-foreground text-background font-semibold"
                  >
                    {isReassigning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                    ) : null}
                    Confirm Reassignment
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </DialogContent>
    </Dialog>
  )
}
