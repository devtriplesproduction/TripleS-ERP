'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { Clock, History, Loader2, Save } from 'lucide-react'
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
import {
  getUpscalingTimeLogsAction,
  updateUpscalingProgressAction,
} from '@/lib/actions/upscaling'
import { formatMinutesToDuration } from '@/lib/utils/upscaling'
import {
  UPSCALING_STATUSES,
  type UpscalingItem,
  type UpscalingStatus,
  type UpscalingTimeLog,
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
  const [addHours, setAddHours] = useState('0')
  const [addMinutes, setAddMinutes] = useState('0')
  const [logNote, setLogNote] = useState('')
  const [progress, setProgress] = useState(0)
  const [status, setStatus] = useState<UpscalingStatus>('Planned')
  const [estimatedHours, setEstimatedHours] = useState('0')
  const [learningNotes, setLearningNotes] = useState('')
  const [resourceUrl, setResourceUrl] = useState('')
  const [logs, setLogs] = useState<UpscalingTimeLog[]>([])
  const [loadingLogs, setLoadingLogs] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open && item) {
      setAddHours('0')
      setAddMinutes('0')
      setLogNote('')
      setProgress(item.progress_percent)
      setStatus(item.status)
      setEstimatedHours(String(item.estimated_hours ?? 0))
      setLearningNotes(item.learning_notes || '')
      setResourceUrl(item.resource_url || '')

      setLoadingLogs(true)
      getUpscalingTimeLogsAction(item.id)
        .then((res) => {
          if (res.success && res.data) setLogs(res.data)
          else setLogs([])
        })
        .finally(() => setLoadingLogs(false))
    }
  }, [open, item])

  if (!item) return null

  function handleQuickAdd(minutesToAdd: number) {
    const currentTotal =
      (parseInt(addHours || '0', 10) || 0) * 60 +
      (parseInt(addMinutes || '0', 10) || 0) +
      minutesToAdd
    setAddHours(String(Math.floor(currentTotal / 60)))
    setAddMinutes(String(currentTotal % 60))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!item) return

    const extraMinutes =
      Math.max(0, parseInt(addHours || '0', 10) || 0) * 60 +
      Math.max(0, parseInt(addMinutes || '0', 10) || 0)

    setSubmitting(true)
    try {
      const res = await updateUpscalingProgressAction(item.id, {
        ...(extraMinutes > 0 ? { add_minutes: extraMinutes } : {}),
        log_note: logNote.trim(),
        progress_percent: progress,
        status,
        estimated_hours: Number(estimatedHours) || 0,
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
      <DialogContent className="sm:max-w-xl glass-card border-border/60">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" />
            Update Progress & Log Time
          </DialogTitle>
          <DialogDescription className="line-clamp-1 font-medium text-foreground/80">
            {item.title}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-lg border border-border/60 bg-muted/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">
                Logged so far:{' '}
                <strong className="text-foreground">
                  {formatMinutesToDuration(item.time_spent_minutes)}
                </strong>
              </span>
              <div className="flex items-center gap-1.5">
                {[
                  { label: '+15m', mins: 15 },
                  { label: '+30m', mins: 30 },
                  { label: '+1h', mins: 60 },
                  { label: '+2h', mins: 120 },
                ].map((preset) => (
                  <Button
                    key={preset.label}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() => handleQuickAdd(preset.mins)}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="log-hours" className="text-xs">
                  Add Hours
                </Label>
                <Input
                  id="log-hours"
                  type="number"
                  min="0"
                  max="24"
                  value={addHours}
                  onChange={(e) => setAddHours(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="log-mins" className="text-xs">
                  Add Minutes
                </Label>
                <Input
                  id="log-mins"
                  type="number"
                  min="0"
                  max="59"
                  value={addMinutes}
                  onChange={(e) => setAddMinutes(e.target.value)}
                />
              </div>
              <div className="col-span-2 sm:col-span-1 space-y-1">
                <Label htmlFor="est-hours-edit" className="text-xs">
                  Estimated (hrs)
                </Label>
                <Input
                  id="est-hours-edit"
                  type="number"
                  min="0"
                  max="500"
                  step="0.5"
                  value={estimatedHours}
                  onChange={(e) => setEstimatedHours(e.target.value)}
                />
              </div>
            </div>

            <Input
              placeholder="Optional session note (e.g. Completed chapters 3-4)"
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <Dropdown
                label="Status"
                options={statusOptions}
                value={status}
                onChange={(val) => {
                  const next = val as UpscalingStatus
                  setStatus(next)
                  if (next === 'Completed') setProgress(100)
                }}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="progress-range">Progress</Label>
                <span className="text-xs font-semibold text-primary">{progress}%</span>
              </div>
              <input
                id="progress-range"
                type="range"
                min={0}
                max={100}
                step={5}
                value={progress}
                onChange={(e) => setProgress(Number(e.target.value))}
                className="w-full accent-primary cursor-pointer"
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

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <History className="h-3.5 w-3.5" />
              Recent Time Logs
            </div>
            {loadingLogs ? (
              <p className="text-xs text-muted-foreground">Loading history...</p>
            ) : logs.length === 0 ? (
              <p className="text-xs text-muted-foreground">No time logged yet for this topic.</p>
            ) : (
              <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                {logs.slice(0, 6).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between rounded-md bg-muted/40 px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate text-foreground/90">
                      {log.note || 'Learning session'}
                    </span>
                    <span className="shrink-0 ml-2 text-muted-foreground">
                      +{formatMinutesToDuration(log.logged_minutes)} • {log.logged_date}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="pt-2">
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
