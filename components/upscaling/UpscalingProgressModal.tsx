'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { Loader2, Save, SlidersHorizontal } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dropdown } from '@/components/ui/Dropdown'
import { updateUpscalingProgressAction } from '@/lib/actions/upscaling'
import {
  UPSCALING_STATUSES,
  type UpscalingItem,
  type UpscalingStatus,
} from '@/types/upscaling'

interface UpscalingProgressModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: UpscalingItem | null
  onUpdated: (item: UpscalingItem) => void
}

export function UpscalingProgressModal({
  open,
  onOpenChange,
  item,
  onUpdated,
}: UpscalingProgressModalProps) {
  const [progress, setProgress] = useState(0)
  const [status, setStatus] = useState<UpscalingStatus>('Planned')
  const [learningNotes, setLearningNotes] = useState('')
  const [resourceUrl, setResourceUrl] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open && item) {
      setProgress(item.progress_percent)
      setStatus(item.status)
      setLearningNotes(item.learning_notes || '')
      setResourceUrl(item.resource_url || '')
    }
  }, [open, item])

  if (!item) return null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!item) return

    setSubmitting(true)
    try {
      const res = await updateUpscalingProgressAction(item.id, {
        progress_percent: progress,
        status,
        learning_notes: learningNotes.trim(),
        resource_url: resourceUrl.trim(),
      })

      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to update progress')
        return
      }

      toast.success('Learning progress updated')
      onUpdated(res.data)
      onOpenChange(false)
    } finally {
      setSubmitting(false)
    }
  }

  const statusOptions = UPSCALING_STATUSES.map((s) => ({ label: s, value: s }))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg border-border/60">
        <DialogHeader className="static bg-transparent pb-2 pr-8">
          <DialogTitle className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-primary" />
            Update Progress
          </DialogTitle>
          <DialogDescription className="line-clamp-1 font-medium text-foreground/80">
            {item.title}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Dropdown
                options={statusOptions}
                value={status}
                onChange={(val) => {
                  const next = val as UpscalingStatus
                  setStatus(next)
                  if (next === 'Completed') setProgress(100)
                }}
                buttonClassName="h-10"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="progress-range">Progress</Label>
                <span className="text-sm font-semibold text-primary">{progress}%</span>
              </div>
              <input
                id="progress-range"
                type="range"
                min={0}
                max={100}
                step={5}
                value={progress}
                onChange={(e) => {
                  const nextVal = Number(e.target.value)
                  setProgress(nextVal)
                  if (nextVal === 100) setStatus('Completed')
                  else if (nextVal > 0 && status === 'Planned') setStatus('In Progress')
                }}
                className="w-full accent-primary cursor-pointer h-6"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="learning-notes">Learning Notes / Key Takeaways</Label>
            <Textarea
              id="learning-notes"
              rows={3}
              placeholder="Summarize key concepts learned, blockers, or practical applications..."
              value={learningNotes}
              onChange={(e) => setLearningNotes(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="proof-url">Proof / Resource URL</Label>
            <Input
              id="proof-url"
              type="url"
              placeholder="GitHub PR, certificate, doc, or course URL"
              value={resourceUrl}
              onChange={(e) => setResourceUrl(e.target.value)}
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
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save Update
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
