'use client'

import { useState, useRef } from 'react'
import { toast } from 'sonner'
import { Flag, Paperclip, X, Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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
import { cn } from '@/lib/utils'
import {
  submitErpTicketAction,
  uploadErpTicketAttachmentAction,
} from '@/lib/actions/support-tickets'
import { validateClientFile, UPLOAD_PROFILES } from '@/lib/security/file-upload-constants'
import {
  ERP_MODULE_AREAS,
  ERP_TICKET_SEVERITIES,
  type ErpModuleArea,
  type ErpTicket,
  type ErpTicketPriority,
  type ErpTicketSeverity,
  type ErpTicketType,
} from '@/types/support-tickets'

const PRIORITY_OPTIONS: Array<{
  value: ErpTicketPriority
  label: string
  flagClass: string
}> = [
  { value: 'LOW', label: 'Low', flagClass: 'text-slate-500 dark:text-slate-400 fill-current' },
  { value: 'MEDIUM', label: 'Medium', flagClass: 'text-sky-600 dark:text-sky-400 fill-current' },
  { value: 'HIGH', label: 'High', flagClass: 'text-amber-500 dark:text-amber-400 fill-current' },
  { value: 'CRITICAL', label: 'Critical', flagClass: 'text-rose-600 dark:text-rose-400 fill-current' },
]

interface RaiseTicketModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (ticket: ErpTicket) => void
  defaultType?: ErpTicketType
}

export function RaiseTicketModal({
  open,
  onOpenChange,
  onCreated,
  defaultType = 'BUG_REPORT',
}: RaiseTicketModalProps) {
  const [type, setType] = useState<ErpTicketType>(defaultType)
  const [title, setTitle] = useState('')
  const [moduleArea, setModuleArea] = useState<ErpModuleArea>('Dashboard')
  const [priority, setPriority] = useState<ErpTicketPriority>('MEDIUM')
  const [severity, setSeverity] = useState<ErpTicketSeverity>('MAJOR')
  const [description, setDescription] = useState('')
  const [attachments, setAttachments] = useState<Array<{ url: string; fileName: string }>>([])
  const [isUploading, setIsUploading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const resetForm = () => {
    setTitle('')
    setDescription('')
    setPriority('MEDIUM')
    setSeverity('MAJOR')
    setModuleArea('Dashboard')
    setAttachments([])
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    if (attachments.length + files.length > 5) {
      toast.error('Maximum 5 screenshots per ticket.')
      return
    }

    setIsUploading(true)
    try {
      for (const file of Array.from(files)) {
        const check = validateClientFile(file, { profile: 'IMAGE_ONLY', maxSizeBytes: 5 * 1024 * 1024 })
        if (!check.valid) {
          toast.error(`${file.name}: ${check.error}`)
          continue
        }
        const fd = new FormData()
        fd.append('file', file)
        const res = await uploadErpTicketAttachmentAction(fd)
        if (!res.success || !res.data) {
          toast.error(res.error || `Failed to upload ${file.name}`)
        } else {
          setAttachments((prev) => [...prev, res.data!])
        }
      }
    } finally {
      setIsUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleRemoveAttachment = (url: string) => {
    setAttachments((prev) => prev.filter((item) => item.url !== url))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (title.trim().length < 3) {
      toast.error('Please enter a ticket title (at least 3 characters).')
      return
    }
    if (description.trim().length < 10) {
      toast.error('Please provide at least 10 characters in the description.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await submitErpTicketAction({
        type,
        title: title.trim(),
        description: description.trim(),
        module_area: moduleArea,
        priority,
        severity: type === 'BUG_REPORT' ? severity : null,
        attachment_urls: attachments.map((a) => a.url),
      })

      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to submit ticket.')
        return
      }

      toast.success(
        type === 'FEATURE_REQUEST'
          ? `${res.data.ticket_code} submitted — pending Admin approval.`
          : `${res.data.ticket_code} submitted to Development.`
      )
      resetForm()
      onOpenChange(false)
      onCreated(res.data)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!open) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="backdrop-blur-none data-open:animate-none data-closed:animate-none"
        className="sm:max-w-lg max-h-[90dvh] flex flex-col overflow-hidden p-0 sm:p-0 gap-0 glass-popover bg-popover text-popover-foreground border-border/70 data-open:animate-none data-closed:animate-none"
      >
        <DialogHeader className="static shrink-0 px-5 sm:px-6 pt-4 pb-3 pr-14 border-b border-border/60 bg-popover">
          <DialogTitle className="text-base font-semibold text-foreground">Raise Ticket</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-3.5 sm:py-4 space-y-3.5 sm:space-y-4">
            {/* Ticket Title Input */}
            <Input
              id="ticket-title"
              placeholder="Ticket Title*"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              className="h-10 text-sm font-medium bg-input-bg border-input focus-visible:ring-ring placeholder:text-muted-foreground/70"
              required
            />

            {/* Simple 2-Column Row: Type & Module (+ Severity for Bugs) */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Type*</Label>
                <Select value={type} onValueChange={(v) => v && setType(v as ErpTicketType)}>
                  <SelectTrigger className="w-full h-10 bg-input-bg border-input">
                    <SelectValue>
                      {type === 'FEATURE_REQUEST' ? 'Feature Request' : 'Bug Report'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BUG_REPORT">Bug Report</SelectItem>
                    <SelectItem value="FEATURE_REQUEST">Feature Request</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Module*</Label>
                <Select value={moduleArea} onValueChange={(v) => v && setModuleArea(v as ErpModuleArea)}>
                  <SelectTrigger className="w-full h-10 bg-input-bg border-input">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ERP_MODULE_AREAS.map((area) => (
                      <SelectItem key={area} value={area}>
                        {area}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {type === 'BUG_REPORT' && (
                <div className="space-y-1.5 col-span-2">
                  <Label className="text-xs font-medium text-muted-foreground">Severity</Label>
                  <Select value={severity} onValueChange={(v) => v && setSeverity(v as ErpTicketSeverity)}>
                    <SelectTrigger className="w-full sm:w-1/2 h-10 bg-input-bg border-input">
                      <SelectValue>
                        {severity.charAt(0) + severity.slice(1).toLowerCase()}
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

            {/* Inline Radio Priority Row with Flags */}
            <div className="space-y-2">
              <Label className="text-xs font-medium text-muted-foreground">Priority*</Label>
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-x-5 sm:gap-y-2.5">
                {PRIORITY_OPTIONS.map((opt) => {
                  const active = priority === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPriority(opt.value)}
                      className={cn(
                        'inline-flex items-center gap-1.5 text-sm text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg sm:rounded-sm px-2.5 py-2 sm:p-0 border sm:border-0 transition-colors',
                        active
                          ? 'border-primary/50 bg-primary/10 sm:bg-transparent'
                          : 'border-border/60 bg-muted/20 sm:bg-transparent'
                      )}
                      aria-pressed={active}
                    >
                      <span
                        className={cn(
                          'flex h-4 w-4 items-center justify-center rounded-full border transition-colors',
                          active ? 'border-primary' : 'border-muted-foreground/50'
                        )}
                      >
                        {active && <span className="h-2 w-2 rounded-full bg-primary" />}
                      </span>
                      <Flag className={cn('h-3.5 w-3.5', opt.flagClass)} />
                      <span className={cn(active ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                        {opt.label}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Clean Description Box with Minimal Attachment Clip */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ticket-description" className="text-xs font-medium text-muted-foreground">
                  Description*
                </Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={UPLOAD_PROFILES.IMAGE_ONLY.acceptAttribute}
                  multiple
                  className="hidden"
                  onChange={handleFileUpload}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading || attachments.length >= 5}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50"
                >
                  {isUploading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Paperclip className="h-3.5 w-3.5" />
                  )}
                  Attach image
                </button>
              </div>

              <Textarea
                id="ticket-description"
                placeholder="Ticket details..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                required
              />

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {attachments.map((att) => (
                    <span
                      key={att.url}
                      className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-muted/40 px-2 py-0.5 text-[11px] text-foreground max-w-[160px]"
                    >
                      <span className="truncate">{att.fileName}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(att.url)}
                        className="text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                        aria-label={`Remove ${att.fileName}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="shrink-0 grid grid-cols-2 sm:flex sm:flex-row sm:justify-center items-center gap-2.5 px-4 sm:px-6 py-3 sm:py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border/60 bg-muted/20">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
              className="w-full sm:w-auto sm:min-w-[100px] h-11 sm:h-9 rounded-xl sm:rounded-lg"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || isUploading}
              className="w-full sm:w-auto sm:min-w-[110px] h-11 sm:h-9 rounded-xl sm:rounded-lg gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
