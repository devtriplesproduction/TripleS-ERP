'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { ListChecks, Loader2, Plus, Save, SlidersHorizontal, Trash2 } from 'lucide-react'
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
import { Checkbox } from '@/components/ui/checkbox'
import { DatePicker } from '@/components/ui/date-picker'
import { cn } from '@/lib/utils'
import { getISTDateString } from '@/lib/utils/time'
import {
  addUpscalingChecklistItemAction,
  deleteUpscalingChecklistItemAction,
  toggleUpscalingChecklistItemAction,
  updateUpscalingProgressAction,
} from '@/lib/actions/upscaling'
import {
  UPSCALING_STATUSES,
  type UpscalingChecklistItem,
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
  const [checklist, setChecklist] = useState<UpscalingChecklistItem[]>([])
  const [newDate, setNewDate] = useState(() => getISTDateString())
  const [newTitle, setNewTitle] = useState('')
  const [addingTask, setAddingTask] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open && item) {
      setProgress(item.progress_percent)
      setStatus(item.status)
      setLearningNotes(item.learning_notes || '')
      setResourceUrl(item.resource_url || '')
      setChecklist(item.checklist || [])
      setNewDate(getISTDateString())
      setNewTitle('')
    }
  }, [open, item])

  if (!item) return null

  function syncParentChecklist(nextChecklist: UpscalingChecklistItem[]) {
    if (!item) return
    onUpdated({
      ...item,
      checklist: nextChecklist,
      checklist_total: nextChecklist.length,
      checklist_completed: nextChecklist.filter((c) => c.is_completed).length,
    })
  }

  async function handleToggle(c: UpscalingChecklistItem, nextChecked: boolean) {
    const prev = checklist
    const optimistic = checklist.map((row) =>
      row.id === c.id ? { ...row, is_completed: nextChecked } : row
    )
    setChecklist(optimistic)
    syncParentChecklist(optimistic)

    const res = await toggleUpscalingChecklistItemAction(c.id, nextChecked)
    if (!res.success || !res.data) {
      setChecklist(prev)
      syncParentChecklist(prev)
      toast.error(res.error || 'Failed to update checklist')
      return
    }
    const synced = optimistic.map((row) => (row.id === c.id ? res.data! : row))
    setChecklist(synced)
    syncParentChecklist(synced)
  }

  async function handleAddChecklistItem() {
    if (!item) return
    if (!newTitle.trim()) {
      toast.error('Please enter a checklist task')
      return
    }
    if (!newDate) {
      toast.error('Please select a target date')
      return
    }
    setAddingTask(true)
    try {
      const res = await addUpscalingChecklistItemAction(item.id, {
        target_date: newDate,
        title: newTitle.trim(),
      })
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to add checklist item')
        return
      }
      const next = [...checklist, res.data].sort((a, b) =>
        a.target_date.localeCompare(b.target_date)
      )
      setChecklist(next)
      syncParentChecklist(next)
      setNewTitle('')
      toast.success('Checklist item added')
    } finally {
      setAddingTask(false)
    }
  }

  async function handleDeleteChecklistItem(checklistItemId: string) {
    const prev = checklist
    const next = checklist.filter((c) => c.id !== checklistItemId)
    setChecklist(next)
    syncParentChecklist(next)

    const res = await deleteUpscalingChecklistItemAction(checklistItemId)
    if (!res.success) {
      setChecklist(prev)
      syncParentChecklist(prev)
      toast.error(res.error || 'Failed to delete checklist item')
    }
  }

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
      onUpdated({
        ...res.data,
        checklist,
        checklist_total: checklist.length,
        checklist_completed: checklist.filter((c) => c.is_completed).length,
      })
      onOpenChange(false)
    } finally {
      setSubmitting(false)
    }
  }

  const statusOptions = UPSCALING_STATUSES.map((s) => ({ label: s, value: s }))
  const completedCount = checklist.filter((c) => c.is_completed).length

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl border-border/60">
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

          {/* Date-Wise Learning Checklist */}
          <div className="space-y-2.5 rounded-lg border border-border/60 bg-muted/20 p-3">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5 text-xs font-semibold">
                <ListChecks className="h-3.5 w-3.5 text-primary" />
                Date-Wise Checklist ({completedCount}/{checklist.length})
              </Label>
            </div>

            {checklist.length > 0 && (
              <div className="space-y-1.5 max-h-32 overflow-y-auto overscroll-contain pr-1.5">
                {checklist.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border/50 bg-background/60 px-2.5 py-1.5 text-xs"
                  >
                    <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                      <Checkbox
                        checked={c.is_completed}
                        onCheckedChange={(checked) => handleToggle(c, Boolean(checked))}
                      />
                      <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                        {c.target_date}
                      </span>
                      <span
                        className={cn(
                          'truncate',
                          c.is_completed && 'line-through text-muted-foreground'
                        )}
                      >
                        {c.title}
                      </span>
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0"
                      onClick={() => handleDeleteChecklistItem(c.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="w-full sm:w-36 shrink-0">
                <DatePicker
                  value={newDate}
                  onChange={setNewDate}
                  displayFormat="DD MMM YYYY"
                  className="h-9"
                />
              </div>
              <Input
                placeholder="What will you learn on this date?"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleAddChecklistItem()
                  }
                }}
                className="h-9 text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-3 shrink-0"
                disabled={addingTask}
                onClick={handleAddChecklistItem}
              >
                {addingTask ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5 mr-1" />
                )}
                Add
              </Button>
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
