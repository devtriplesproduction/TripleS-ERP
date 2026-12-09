'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { ExternalLink, ListChecks, Loader2, Lock, ShieldCheck } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Checkbox } from '@/components/ui/checkbox'
import { Dropdown } from '@/components/ui/Dropdown'
import { cn } from '@/lib/utils'
import { formatKolkataDateTime } from '@/lib/utils/time'
import { auditUpscalingItemAction } from '@/lib/actions/upscaling'
import {
  ADMIN_AUDIT_STATUSES,
  HR_AUDIT_STATUSES,
  type UpscalingAuditItem,
} from '@/types/upscaling'

interface UpscalingAuditModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: UpscalingAuditItem | null
  viewerRole: 'HR' | 'Admin'
  readOnlyAudit?: boolean
  onAudited: () => void
}

export function UpscalingAuditModal({
  open,
  onOpenChange,
  item,
  viewerRole,
  readOnlyAudit = false,
  onAudited,
}: UpscalingAuditModalProps) {
  const [auditStatus, setAuditStatus] = useState('Pending')
  const [auditNote, setAuditNote] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open && item) {
      if (viewerRole === 'Admin') {
        setAuditStatus(item.admin_audit_status === 'Verified' ? 'Verified' : 'Unverified')
        setAuditNote(item.admin_audit_note || '')
      } else {
        setAuditStatus(item.hr_audit_status === 'Verified' ? 'Verified' : 'Unverified')
        setAuditNote(item.hr_audit_note || '')
      }
    }
  }, [open, item, viewerRole])

  if (!item) return null

  const statusOptions = (
    viewerRole === 'Admin' ? ADMIN_AUDIT_STATUSES : HR_AUDIT_STATUSES
  ).map((s) => ({ label: s, value: s }))

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!item) return

    setSubmitting(true)
    try {
      const res = await auditUpscalingItemAction(item.id, {
        auditStatus,
        auditNote: auditNote.trim(),
      })

      if (!res.success) {
        toast.error(res.error || 'Failed to submit audit')
        return
      }

      toast.success(`${viewerRole} audit saved`)
      onAudited()
      onOpenChange(false)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg border-border/60">
        <DialogHeader className="static bg-transparent pb-2 pr-8">
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            {viewerRole} Upscaling Audit
          </DialogTitle>
          <DialogDescription>
            Reviewing{' '}
            <span className="font-medium text-foreground">{item.employee_name}</span> (
            {item.employee_role}
            {item.department ? ` • ${item.department}` : ''})
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 rounded-lg border border-border/60 bg-muted/30 p-3.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-foreground">{item.title}</p>
              <p className="text-muted-foreground mt-0.5">
                {item.category} • {item.status}
              </p>
            </div>
            <Badge variant="outline" className="shrink-0">
              {item.progress_percent}%
            </Badge>
          </div>

          <Progress value={item.progress_percent} className="h-1.5" />

          {item.description && (
            <div className="pt-1.5 border-t border-border/40">
              <p className="font-medium text-muted-foreground mb-0.5">Learning Goal / Scope:</p>
              <p className="text-foreground/90 whitespace-pre-wrap">{item.description}</p>
            </div>
          )}

          {item.learning_notes && (
            <div className="pt-1.5 border-t border-border/40">
              <p className="font-medium text-muted-foreground mb-0.5">Learning Notes / Key Takeaways:</p>
              <p className="text-foreground/90 whitespace-pre-wrap">{item.learning_notes}</p>
            </div>
          )}

          {item.resource_url && (
            <div className="pt-1 border-t border-border/40">
              <a
                href={item.resource_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View Proof / Resource
              </a>
            </div>
          )}

          <div className="pt-1.5 border-t border-border/40 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span>Created: {formatKolkataDateTime(item.created_at)}</span>
            {item.completed_at && (
              <span>Completed: {formatKolkataDateTime(item.completed_at)}</span>
            )}
            {item.added_by_reason && (
              <span className="text-amber-500">Added Note: {item.added_by_reason}</span>
            )}
          </div>

          {viewerRole === 'Admin' && (
            <div className="pt-1.5 border-t border-border/40 text-muted-foreground">
              HR Audit: <strong className="text-foreground">{item.hr_audit_status}</strong>
              {item.hr_audit_note ? ` — "${item.hr_audit_note}"` : ''}
            </div>
          )}
        </div>

        {/* Read-Only Date-Wise Learning Checklist */}
        <div
          className="space-y-2 rounded-lg border border-border/60 bg-muted/20 p-3 text-xs"
          title="Only the employee can update checklist items"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold flex items-center gap-1.5 text-foreground">
              <ListChecks className="h-3.5 w-3.5 text-primary" />
              Date-Wise Learning Checklist (
              {(item.checklist || []).filter((c) => c.is_completed).length}/
              {(item.checklist || []).length})
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
              <Lock className="h-3 w-3" />
              Read-only
            </span>
          </div>

          {!item.checklist || item.checklist.length === 0 ? (
            <p className="text-muted-foreground">
              No date-wise checklist items added for this topic yet.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-36 overflow-y-auto overscroll-contain pr-1.5">
              {item.checklist.map((c) => (
                <div
                  key={c.id}
                  className="flex items-start justify-between gap-2 rounded-md border border-border/50 bg-background/60 px-2.5 py-2 pointer-events-none select-none"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <Checkbox
                      checked={c.is_completed}
                      disabled
                      aria-readonly="true"
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                          {new Date(`${c.target_date}T00:00:00`).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                        <span
                          className={cn(
                            'text-foreground',
                            c.is_completed && 'line-through text-muted-foreground'
                          )}
                        >
                          {c.title}
                        </span>
                      </div>
                      {c.is_completed && c.completed_at && (
                        <p className="text-[10px] text-emerald-500 mt-0.5">
                          Completed on {formatKolkataDateTime(c.completed_at)}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {!readOnlyAudit ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Dropdown
              label="Audit Status"
              options={statusOptions}
              value={auditStatus}
              onChange={setAuditStatus}
            />

            <div className="space-y-1.5">
              <Label htmlFor="audit-note">Audit Remarks</Label>
              <Textarea
                id="audit-note"
                rows={3}
                placeholder="Add verification feedback, coaching notes, or follow-up items..."
                value={auditNote}
                onChange={(e) => setAuditNote(e.target.value)}
              />
            </div>

            <DialogFooter className="static mx-0 mb-0 px-0 pb-0 pt-4 mt-2 bg-transparent border-t border-border/50 sm:justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="gap-1.5">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Save {viewerRole} Audit
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <DialogFooter className="static mx-0 mb-0 px-0 pb-0 pt-4 mt-2 bg-transparent border-t border-border/50 sm:justify-center">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
