'use client'

import React, { useState, useEffect, useRef } from 'react'
import { validateClientFile } from '@/lib/security/file-upload-constants'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TicketCategory,
  TicketPriority,
  TicketUserProfile,
  ProjectTicket,
} from '@/types/tickets'
import {
  getProjectTeamMembersForTicketAction,
  createTicketAction,
} from '@/lib/actions/tickets'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Loader2, UploadCloud, X, FileText, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { broadcastNotificationUpdate } from '@/lib/notifications-client'
import { AssigneeSelector } from '@/components/common/AssigneeSelector'

interface RaiseTicketModalProps {
  isOpen: boolean
  onClose: () => void
  projectId: string
  projectName: string
  projectIdDisplay?: string
  onSuccess?: (ticket: ProjectTicket) => void
}

export function RaiseTicketModal({
  isOpen,
  onClose,
  projectId,
  projectName,
  projectIdDisplay,
  onSuccess,
}: RaiseTicketModalProps) {
  const [teamMembers, setTeamMembers] = useState<TicketUserProfile[]>([])
  const [isLoadingTeam, setIsLoadingTeam] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Form states
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<TicketCategory>('Technical Support')
  const [priority, setPriority] = useState<TicketPriority>('MEDIUM')
  const [assignedTo, setAssignedTo] = useState<string>('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Fetch strictly project team members when modal opens
  useEffect(() => {
    if (isOpen && projectId) {
      let isMounted = true
      setIsLoadingTeam(true)

      getProjectTeamMembersForTicketAction(projectId)
        .then((res) => {
          if (isMounted) {
            if (res.success && res.data) {
              setTeamMembers(res.data)
              // Auto-select first member if none selected
              if (res.data.length > 0 && !assignedTo) {
                setAssignedTo(res.data[0].id)
              }
            } else {
              toast.error(res.error || 'Failed to load project team members')
            }
          }
        })
        .finally(() => {
          if (isMounted) setIsLoadingTeam(false)
        })

      return () => {
        isMounted = false
      }
    }
  }, [isOpen, projectId])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0]
      const check = validateClientFile(file, { profile: 'DOCUMENT', maxSizeBytes: 5 * 1024 * 1024 })
      if (!check.valid) {
        toast.error(check.error)
        e.target.value = ''
        return
      }
      setSelectedFile(file)
    }
  }

  const handleRemoveFile = () => {
    setSelectedFile(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!title.trim()) {
      toast.error('Please enter a ticket title')
      return
    }

    if (!description.trim()) {
      toast.error('Please describe your request')
      return
    }

    if (!assignedTo) {
      toast.error('Please assign this ticket to a project team member')
      return
    }

    setIsSubmitting(true)

    try {
      const formData = new FormData()
      formData.append('project_id', projectId)
      formData.append('title', title.trim())
      formData.append('description', description.trim())
      formData.append('assigned_to', assignedTo)
      formData.append('priority', priority)
      formData.append('category', category)

      if (selectedFile) {
        formData.append('attachment', selectedFile)
      }

      const res = await createTicketAction(formData)

      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to raise ticket')
        setIsSubmitting(false)
        return
      }

      toast.success(`Ticket ${res.data.ticket_number} raised successfully!`)
      broadcastNotificationUpdate()

      // Reset
      setTitle('')
      setDescription('')
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''

      onSuccess?.(res.data)
      onClose()
    } catch (err: any) {
      console.error('Submit ticket error:', err)
      toast.error(err.message || 'An unexpected error occurred')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !isSubmitting && !open && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto bg-card border-border p-6 shadow-2xl">
        <DialogHeader className="border-b border-border/80 pb-4">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-xl font-bold tracking-tight text-foreground font-sans">
              Raise Project Ticket
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-muted-foreground mt-1">
            Submit an actionable request to a dedicated team member inside this project.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {/* Project (Auto-selected & Locked) */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Project
            </Label>
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-secondary/50 border border-border/70 text-sm font-medium text-foreground">
              <span className="font-semibold truncate">{projectName}</span>
              {projectIdDisplay && (
                <span className="text-xs font-mono bg-background/80 px-2 py-0.5 rounded border border-border text-muted-foreground shrink-0 ml-2">
                  {projectIdDisplay}
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground italic">
              Locked to current project. Requester cannot create tickets for outside projects.
            </p>
          </div>

          {/* Ticket Title */}
          <div className="space-y-1.5">
            <Label htmlFor="ticket-title" className="text-xs font-semibold text-foreground">
              Ticket Title <span className="text-destructive">*</span>
            </Label>
            <Input
              id="ticket-title"
              placeholder="e.g. Implement user login session timeout or Fix responsive header"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSubmitting}
              className="bg-background text-sm"
              required
            />
          </div>

          {/* Category & Priority Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Category */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                Category <span className="text-destructive">*</span>
              </Label>
              <Select
                value={category}
                onValueChange={(val) => setCategory(val as TicketCategory)}
                disabled={isSubmitting}
              >
                <SelectTrigger className="bg-background text-xs sm:text-sm">
                  <SelectValue placeholder="Select Category" />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  {TICKET_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat} className="text-xs sm:text-sm">
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Priority */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                Priority <span className="text-destructive">*</span>
              </Label>
              <Select
                value={priority}
                onValueChange={(val) => setPriority(val as TicketPriority)}
                disabled={isSubmitting}
              >
                <SelectTrigger className="bg-background text-xs sm:text-sm">
                  <SelectValue placeholder="Select Priority" />
                </SelectTrigger>
                <SelectContent>
                  {TICKET_PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p} className="text-xs sm:text-sm">
                      {p === 'LOW' && '🟢 Low'}
                      {p === 'MEDIUM' && '🔵 Medium'}
                      {p === 'HIGH' && '🟠 High'}
                      {p === 'URGENT' && '🔴 Urgent'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Assign To (STRICTLY PROJECT TEAM ONLY) */}
          <div className="space-y-1.5">
            <AssigneeSelector
              single
              label="Assign To"
              subLabel="(Project team members only)"
              required
              employees={teamMembers}
              isLoading={isLoadingTeam}
              value={assignedTo}
              onValueChange={setAssignedTo}
              placeholder="Select project team member..."
              searchPlaceholder="Search project team members..."
              emptyMessage="No active team members found in this project. Please assign members in the Team tab first."
              disabled={isSubmitting}
            />
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <Label htmlFor="ticket-desc" className="text-xs font-semibold text-foreground">
              Request Description <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="ticket-desc"
              rows={4}
              placeholder="Provide a clear, detailed explanation of the request, expected outcome, and any steps to reproduce..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSubmitting}
              className="bg-background text-sm resize-y"
              required
            />
          </div>

          {/* Optional Attachment */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">
              Attachment <span className="text-muted-foreground font-normal">(Optional)</span>
            </Label>
            {!selectedFile ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-border hover:border-primary/50 transition-colors rounded-xl p-4 flex flex-col items-center justify-center gap-2 cursor-pointer bg-secondary/20 hover:bg-secondary/40"
              >
                <UploadCloud className="w-6 h-6 text-muted-foreground" />
                <div className="text-center">
                  <p className="text-xs font-medium text-foreground">
                    Click to select file or drag & drop
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    Images, PDF, Documents (Max 5MB)
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </div>
            ) : (
              <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-secondary/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-md bg-primary/10 text-primary">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate max-w-xs">
                      {selectedFile.name}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRemoveFile}
                  className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            )}
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || teamMembers.length === 0}
              className="font-semibold bg-foreground text-background hover:bg-foreground/90 gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Raise Ticket</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
