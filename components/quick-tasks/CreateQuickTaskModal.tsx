'use client'

import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Plus,
  Loader2,
  X,
  Repeat,
} from 'lucide-react'
import type {
  CreateQuickTaskInput,
  QuickTask,
} from '@/types/quick-tasks'
import { createQuickTasksAction } from '@/lib/actions/quick-tasks'
import { AssignableEmployee, getAssignableEmployees } from '@/lib/actions/team'
import { TaskAssigneeSelector } from '@/components/tasks/TaskAssigneeSelector'
import { toast } from 'sonner'
import type { AuthUser } from '@/lib/auth'

interface CreateQuickTaskModalProps {
  isOpen: boolean
  onClose: () => void
  onTaskCreated: (tasks: QuickTask[]) => void
  user?: AuthUser
}

function getCreateQuickTaskModalDraftKey(userId?: string) {
  return `erp_quick_task_modal_draft_${userId || 'anon'}`
}

export function CreateQuickTaskModal({
  isOpen,
  onClose,
  onTaskCreated,
  user,
}: CreateQuickTaskModalProps) {
  const isAdmin = user?.role === 'Admin'
  const draftKey = getCreateQuickTaskModalDraftKey(user?.id)
  const [description, setDescription] = useState('')
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([])
  const [isRecurring, setIsRecurring] = useState(false)
  const [employees, setEmployees] = useState<AssignableEmployee[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Load assignable employees & restore draft when opened
  useEffect(() => {
    if (isOpen) {
      if (isAdmin) {
        getAssignableEmployees().then((res) => {
          if (res.success && res.data) {
            setEmployees(res.data)
          }
        })
      }
      try {
        const raw = localStorage.getItem(draftKey)
        if (raw) {
          const parsed = JSON.parse(raw)
          if (typeof parsed.description === 'string' && parsed.description.trim()) {
            setDescription(parsed.description)
            setSelectedUserIds(Array.isArray(parsed.selectedUserIds) ? parsed.selectedUserIds : [])
            setIsRecurring(Boolean(parsed.isRecurring))
          }
        }
      } catch {}
    }
  }, [isOpen, isAdmin, draftKey])

  // Persist draft while open
  useEffect(() => {
    if (!isOpen) return
    try {
      if (!description.trim()) {
        localStorage.removeItem(draftKey)
      } else {
        localStorage.setItem(
          draftKey,
          JSON.stringify({ description, selectedUserIds, isRecurring })
        )
      }
    } catch {}
  }, [isOpen, description, selectedUserIds, isRecurring, draftKey])

  const handleExplicitCancel = () => {
    try { localStorage.removeItem(draftKey) } catch {}
    setDescription('')
    setSelectedUserIds([])
    setIsRecurring(false)
    onClose()
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()

    const trimmed = description.trim()
    if (!trimmed) {
      toast.error('Task description is required')
      return
    }

    setIsSubmitting(true)
    try {
      const input: CreateQuickTaskInput = {
        description: trimmed,
        assigned_to: selectedUserIds,
        ...(isAdmin && isRecurring ? { is_recurring: true, schedule_type: 'mon_sat' } : {}),
      }

      const res = await createQuickTasksAction(input)

      if (res.success && res.data) {
        const isPersonal = selectedUserIds.length === 0 || (selectedUserIds.length === 1 && selectedUserIds[0] === user?.id)
        toast.success(
          isAdmin && isRecurring
            ? 'Daily recurring task scheduled (Mon–Sat)'
            : isPersonal
              ? 'Personal task created'
              : selectedUserIds.length > 1
                ? `Assigned task to ${selectedUserIds.length} members`
                : 'Task assigned successfully'
        )

        // Broadcast notifications
        try {
          const bc = new BroadcastChannel('erp-notifications-channel')
          bc.postMessage({ type: 'QUICK_TASK_CREATED' })
          bc.close()
        } catch { }
        window.dispatchEvent(new CustomEvent('erp-quick-tasks-update'))
        window.dispatchEvent(new CustomEvent('erp-notification-update'))

        try { localStorage.removeItem(draftKey) } catch {}
        setDescription('')
        setSelectedUserIds([])
        setIsRecurring(false)
        onTaskCreated(res.data)
        onClose()
      } else {
        toast.error(res.error || 'Failed to create task')
      }
    } catch {
      toast.error('Error creating task')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-[440px] p-5 gap-4 bg-card border-border shadow-2xl rounded-2xl select-none"
      >
        <DialogHeader className="p-0 pr-0 bg-transparent border-b border-border/50 pb-3 flex-row items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="p-1.5 rounded-lg bg-muted text-foreground shrink-0 mt-0.5">
              <Plus className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-foreground leading-tight">
                {isAdmin && selectedUserIds.length > 0 ? 'Assign Quick Task' : 'New Quick Task'}
              </DialogTitle>
              <p className="hidden sm:block text-xs text-muted-foreground mt-0.5">
                {isAdmin
                  ? 'Add a quick personal task, or select team members to assign it.'
                  : 'Add a personal quick task for yourself.'}
              </p>
            </div>
          </div>
          <DialogClose
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close dialog"
                className="h-8 w-8 shrink-0 rounded-md bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border/40"
              />
            }
          >
            <X className="h-4 w-4" />
          </DialogClose>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Task Description */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
              <span>Task Description</span>
              <span className="text-[10px] text-muted-foreground font-normal">Required</span>
            </Label>
            <Textarea
              value={description}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setDescription(e.target.value)}
              placeholder="Task details or notes..."
              rows={4}
              className="text-xs bg-background min-h-[90px] max-h-[180px] rounded-lg border-border resize-none leading-relaxed focus-visible:ring-1 focus-visible:ring-foreground"
              required
              autoFocus
            />
          </div>

          {/* Reused TaskAssigneeSelector component (Admin only) */}
          {isAdmin && (
            <div className="space-y-3">
              <div className="space-y-1">
                <TaskAssigneeSelector
                  employees={employees}
                  selectedAssignees={selectedUserIds}
                  onChange={setSelectedUserIds}
                  label="Assign To"
                  popoverAlign="start"
                />
                <p className="text-[10px] text-muted-foreground/70">
                  Leave empty to save as your own personal task.
                </p>
              </div>

              {/* Admin-only Repeat Daily (Mon–Sat) toggle */}
              <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5 space-y-1">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <Repeat className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>Repeat Daily (Mon–Sat)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-foreground cursor-pointer"
                  />
                </label>
                {isRecurring && (
                  <p className="text-[10px] text-muted-foreground">
                    Automatically repeats Monday to Saturday (skips Sunday weekly off).
                  </p>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="p-0 pt-3 border-t border-border/40 grid grid-cols-2 sm:flex sm:flex-row sm:items-center sm:justify-center gap-2 w-full">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExplicitCancel}
              disabled={isSubmitting}
              className="w-full sm:w-auto text-xs h-11 sm:h-8 rounded-xl sm:rounded-lg cursor-pointer border-border"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || !description.trim()}
              className="w-full sm:w-auto text-xs h-11 sm:h-8 font-medium rounded-xl sm:rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer shadow-xs"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{selectedUserIds.length > 0 ? 'Assign Task' : 'Save Task'}</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
