'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { Loader2, Plus, Sparkles } from 'lucide-react'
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
  allowOnBehalf = false,
  assignableEmployees = [],
  onCreated,
}: UpscalingTopicModalProps) {
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<string>('Frontend')
  const [estimatedHours, setEstimatedHours] = useState('4')
  const [description, setDescription] = useState('')
  const [resourceUrl, setResourceUrl] = useState('')
  const [targetEmployeeId, setTargetEmployeeId] = useState('')
  const [addedByReason, setAddedByReason] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) {
      setTitle('')
      setCategory('Frontend')
      setEstimatedHours('4')
      setDescription('')
      setResourceUrl('')
      setTargetEmployeeId('')
      setAddedByReason('')
    }
  }, [open])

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

    setSubmitting(true)
    try {
      const res = await createUpscalingItemAction({
        title: title.trim(),
        category,
        estimated_hours: Number(estimatedHours) || 0,
        description: description.trim(),
        resource_url: resourceUrl.trim(),
        plan_year: planYear,
        plan_month: planMonth,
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
    { label: 'Myself (Personal Plan)', value: '' },
    ...assignableEmployees.map((emp) => ({
      label: `${emp.employee_name} (${emp.role}${emp.department ? ` • ${emp.department}` : ''})`,
      value: emp.user_id,
    })),
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg glass-card border-border/60">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Add Monthly Learning Topic
          </DialogTitle>
          <DialogDescription>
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
                searchable
                searchPlaceholder="Search employee..."
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="upscaling-title">
              Learning Topic <span className="text-destructive">*</span>
            </Label>
            <Input
              id="upscaling-title"
              placeholder="e.g. Next.js 16 Server Actions & Caching Patterns"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Dropdown
                label="Category"
                options={categoryOptions}
                value={category}
                onChange={setCategory}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="upscaling-est-hours">Estimated Hours</Label>
              <Input
                id="upscaling-est-hours"
                type="number"
                min="0"
                max="500"
                step="0.5"
                value={estimatedHours}
                onChange={(e) => setEstimatedHours(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="upscaling-desc">Learning Goal / Scope</Label>
            <Textarea
              id="upscaling-desc"
              rows={3}
              placeholder="What specific outcome, project, or certification do you aim to complete?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="upscaling-url">Resource / Course Link (optional)</Label>
            <Input
              id="upscaling-url"
              type="url"
              placeholder="https://..."
              value={resourceUrl}
              onChange={(e) => setResourceUrl(e.target.value)}
            />
          </div>

          {isOnBehalf && !isFirstWeekOpen && (
            <div className="space-y-1.5">
              <Label htmlFor="upscaling-reason">
                Audit Reason (Post-7th Addition) <span className="text-destructive">*</span>
              </Label>
              <Input
                id="upscaling-reason"
                placeholder="e.g. Late onboarding / role transition goal assigned by HR"
                value={addedByReason}
                onChange={(e) => setAddedByReason(e.target.value)}
                required
              />
            </div>
          )}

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
