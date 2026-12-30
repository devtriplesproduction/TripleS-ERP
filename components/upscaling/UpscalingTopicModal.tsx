'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { ListChecks, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react'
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
import { DatePicker } from '@/components/ui/date-picker'
import { getISTDateString } from '@/lib/utils/time'
import { createUpscalingItemAction } from '@/lib/actions/upscaling'
import {
  UPSCALING_CATEGORIES,
  type UpscalingEmployeeMeta,
  type UpscalingItem,
} from '@/types/upscaling'

interface UpscalingTopicModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  planYear: number
  planMonth: number
  isFirstWeekOpen: boolean
  isAdmin?: boolean
  allowOnBehalf?: boolean
  assignableEmployees?: UpscalingEmployeeMeta[]
  onCreated: (item: UpscalingItem) => void
}

export function UpscalingTopicModal({
  open,
  onOpenChange,
  planYear,
  planMonth,
  isFirstWeekOpen,
  isAdmin = false,
  allowOnBehalf = false,
  assignableEmployees = [],
  onCreated,
}: UpscalingTopicModalProps) {
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<string>('Frontend')
  const [description, setDescription] = useState('')
  const [targetEmployeeId, setTargetEmployeeId] = useState('')
  const [addedByReason, setAddedByReason] = useState('')
  const [checklistDrafts, setChecklistDrafts] = useState<Array<{ target_date: string; title: string }>>([])
  const [draftDate, setDraftDate] = useState(() => getISTDateString())
  const [draftTitle, setDraftTitle] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) {
      setTitle('')
      setCategory('Frontend')
      setDescription('')
      setTargetEmployeeId('')
      setAddedByReason('')
      setChecklistDrafts([])
      setDraftDate(getISTDateString())
      setDraftTitle('')
    }
  }, [open])

  function handleAddDraftItem() {
    if (!draftTitle.trim()) {
      toast.error('Enter a task description for the checklist item')
      return
    }
    if (!draftDate) {
      toast.error('Select a target date')
      return
    }
    setChecklistDrafts((prev) => [
      ...prev,
      { target_date: draftDate, title: draftTitle.trim() },
    ])
    setDraftTitle('')
  }

  const selectedEmployee = assignableEmployees.find(
    (e) => e.user_id === targetEmployeeId
  )
  const isOnBehalf = Boolean(allowOnBehalf && targetEmployeeId)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) {
      toast.error('Please enter a learning topic title')
      return
    }
    if (isAdmin && !targetEmployeeId) {
      toast.error('Please select an employee to assign this topic to')
      return
    }

    setSubmitting(true)
    try {
      const res = await createUpscalingItemAction({
        title: title.trim(),
        category,
        estimated_hours: 0,
        description: description.trim(),
        plan_year: planYear,
        plan_month: planMonth,
        ...(checklistDrafts.length > 0 ? { checklist: checklistDrafts } : {}),
        ...(isOnBehalf && selectedEmployee
          ? {
              target_user_id: selectedEmployee.user_id,
              target_employee_id: selectedEmployee.employee_id || undefined,
              added_by_reason: addedByReason.trim(),
            }
          : {}),
      })

      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to add learning topic')
        return
      }

      toast.success('Learning topic added to monthly plan')
      onCreated(res.data)
      onOpenChange(false)
    } finally {
      setSubmitting(false)
    }
  }

  const categoryOptions = UPSCALING_CATEGORIES.map((c) => ({ label: c, value: c }))
  const employeeOptions = [
    ...(!isAdmin ? [{ label: 'Myself (Personal Plan)', value: '' }] : []),
    ...assignableEmployees.map((emp) => ({
      label: `${emp.employee_name} (${emp.role}${emp.department ? ` • ${emp.department}` : ''})`,
      value: emp.user_id,
    })),
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg border-border/60">
        <DialogHeader className="static bg-transparent pb-2 pr-8">
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Add Monthly Learning Topic
          </DialogTitle>
          <DialogDescription className="hidden sm:block">
            Plan a skill or technology goal for{' '}
            {new Date(planYear, planMonth - 1, 1).toLocaleString('en-IN', {
              month: 'long',
              year: 'numeric',
            })}
            .
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {allowOnBehalf && assignableEmployees.length > 0 && (
            <div className="space-y-1.5">
              <Dropdown
                label="Assign To"
                options={employeeOptions}
                value={targetEmployeeId}
                onChange={setTargetEmployeeId}
                placeholder="Select an employee..."
                searchable
                searchPlaceholder="Search employee..."
                required={isAdmin}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="upscaling-title">
              Learning Topic <span className="text-destructive">*</span>
            </Label>
            <Input
              id="upscaling-title"
              placeholder="e.g. Next.js Server Actions"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label>Category</Label>
            <Dropdown
              options={categoryOptions}
              value={category}
              onChange={setCategory}
              buttonClassName="h-10"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="upscaling-desc">Learning Goal / Scope</Label>
            <Textarea
              id="upscaling-desc"
              rows={3}
              placeholder="Learning goal or outcome..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {!isOnBehalf && (
            <div className="space-y-2 rounded-lg border border-border/60 bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-1.5 text-xs font-semibold">
                  <ListChecks className="h-3.5 w-3.5 text-primary" />
                  Date-Wise Learning Checklist (optional)
                </Label>
                <span className="text-[11px] text-muted-foreground">
                  {checklistDrafts.length} item{checklistDrafts.length === 1 ? '' : 's'}
                </span>
              </div>

              {checklistDrafts.length > 0 && (
                <div className="space-y-1.5 max-h-28 overflow-y-auto overscroll-contain pr-1.5">
                  {checklistDrafts.map((entry, idx) => (
                    <div
                      key={`${entry.target_date}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-md border border-border/50 bg-background/60 px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                          {entry.target_date}
                        </span>
                        <span className="truncate">{entry.title}</span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0"
                        onClick={() =>
                          setChecklistDrafts((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-[1fr_auto] sm:flex sm:flex-row gap-2">
                <div className="col-span-2 sm:w-36 shrink-0">
                  <DatePicker
                    value={draftDate}
                    onChange={setDraftDate}
                    displayFormat="DD MMM YYYY"
                    className="h-9"
                  />
                </div>
                <Input
                  placeholder="Topic for this date"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddDraftItem()
                    }
                  }}
                  className="h-9 text-xs min-w-0"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 px-3 shrink-0"
                  onClick={handleAddDraftItem}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Add
                </Button>
              </div>
            </div>
          )}

          <DialogFooter className="static mx-0 mb-0 px-0 pb-0 pt-3 sm:pt-4 mt-2 bg-transparent border-t border-border/50 grid grid-cols-2 sm:flex sm:flex-row sm:justify-center gap-2.5 w-full">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="w-full sm:w-auto h-11 sm:h-9 rounded-xl sm:rounded-lg"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto h-11 sm:h-9 rounded-xl sm:rounded-lg gap-1.5"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Add Topic
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
