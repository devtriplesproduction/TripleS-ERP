'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Check, CheckCircle2, Repeat, ArrowRight } from 'lucide-react'
import type { QuickTask } from '@/types/quick-tasks'
import {
  completeAndMoveQuickTaskToEODAction,
  getDashboardDailyQuickTasksAction,
  markQuickTaskCompleteAction,
} from '@/lib/actions/quick-tasks'
import { toast } from 'sonner'

interface DashboardDailyQuickTasksCardProps {
  userId: string
  userRole?: string
  initialTasks?: QuickTask[]
  hideWhenEmpty?: boolean
  className?: string
}

export function DashboardDailyQuickTasksCard({
  userId,
  userRole,
  initialTasks = [],
  hideWhenEmpty = false,
  className = '',
}: DashboardDailyQuickTasksCardProps) {
  const [tasks, setTasks] = useState<QuickTask[]>(() =>
    initialTasks.filter((t) => t.assigned_to === userId && t.status === 'Pending')
  )
  const [completingIds, setCompletingIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    setTasks(initialTasks.filter((t) => t.assigned_to === userId && t.status === 'Pending'))
  }, [initialTasks, userId])

  const refreshTasks = useCallback(async () => {
    try {
      const res = await getDashboardDailyQuickTasksAction(userId)
      if (res.success && Array.isArray(res.data)) {
        setTasks(res.data.filter((t) => t.assigned_to === userId && t.status === 'Pending'))
      }
    } catch {
      // ignore
    }
  }, [userId])

  useEffect(() => {
    const handleUpdate = () => {
      refreshTasks()
    }
    window.addEventListener('erp-quick-tasks-update', handleUpdate)

    let bc: BroadcastChannel | null = null
    try {
      bc = new BroadcastChannel('erp-notifications-channel')
      bc.onmessage = (msg) => {
        if (msg.data?.type === 'QUICK_TASK_CREATED' || msg.data?.type === 'QUICK_TASK_UPDATED') {
          refreshTasks()
        }
      }
    } catch {
      // ignore
    }

    return () => {
      window.removeEventListener('erp-quick-tasks-update', handleUpdate)
      if (bc) bc.close()
    }
  }, [refreshTasks])

  const handleComplete = async (task: QuickTask) => {
    if (completingIds.has(task.id)) return
    const previousTasks = tasks
    setCompletingIds((prev) => new Set(prev).add(task.id))
    setTasks((prev) => prev.filter((t) => t.id !== task.id))

    const isAdminSelf = userRole === 'Admin' && task.assigned_to === userId

    try {
      if (isAdminSelf) {
        const res = await markQuickTaskCompleteAction(task.id, true)
        if (res.success) {
          toast.success('Task marked complete')
          window.dispatchEvent(new CustomEvent('erp-quick-tasks-update'))
          window.dispatchEvent(new CustomEvent('erp-notification-update'))
          try {
            const bc = new BroadcastChannel('erp-notifications-channel')
            bc.postMessage({ type: 'QUICK_TASK_UPDATED' })
            bc.close()
          } catch {}
        } else {
          setTasks(previousTasks)
          toast.error(res.error || 'Failed to complete task')
        }
      } else {
        const res = await completeAndMoveQuickTaskToEODAction(task.id)
        if (res.success && res.data) {
          toast.success("Task completed and added to Today's EOD")
          window.dispatchEvent(new CustomEvent('erp-quick-tasks-update'))
          window.dispatchEvent(new CustomEvent('erp-notification-update'))
          window.dispatchEvent(
            new CustomEvent('erp-eod-quick-tasks-synced', {
              detail: {
                employeeId: res.data.employeeId,
                reportDate: res.data.reportDate,
                taskText: res.data.taskText,
              },
            })
          )
          try {
            const bc = new BroadcastChannel('erp-notifications-channel')
            bc.postMessage({ type: 'QUICK_TASK_UPDATED' })
            bc.postMessage({
              type: 'EOD_QUICK_TASK_SYNCED',
              employeeId: res.data.employeeId,
              reportDate: res.data.reportDate,
              taskText: res.data.taskText,
            })
            bc.close()
          } catch {}
        } else {
          setTasks(previousTasks)
          toast.error(res.error || 'Failed to complete task')
        }
      }
    } catch {
      setTasks(previousTasks)
      toast.error('Network error completing task')
    } finally {
      setCompletingIds((prev) => {
        const next = new Set(prev)
        next.delete(task.id)
        return next
      })
    }
  }

  if (hideWhenEmpty && tasks.length === 0) {
    return null
  }

  return (
    <div className={`rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-2 min-w-0">
          <Repeat className="w-4 h-4 text-foreground shrink-0" />
          <h2 className="text-sm sm:text-base font-semibold tracking-tight text-foreground truncate">
            Daily Quick Tasks
          </h2>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted text-foreground border border-border/60 shrink-0">
            Today: {tasks.length}
          </span>
        </div>
        <Link
          href="/quick-tasks"
          className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
        >
          <span className="sm:hidden">View All</span>
          <span className="hidden sm:inline">View Quick Tasks</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>

      {tasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-6 px-4 text-center flex flex-col items-center justify-center gap-1.5">
          <CheckCircle2 className="w-5 h-5 text-emerald-500/80" />
          <p className="text-xs font-medium text-muted-foreground">
            All daily tasks completed for today
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => {
            const isRecurring = Boolean(task.is_recurring || task.recurring_rule_id)
            const displayText = task.description || task.title || 'Untitled task'
            return (
              <div
                key={task.id}
                className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/15 hover:bg-muted/30 p-3 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => handleComplete(task)}
                  disabled={completingIds.has(task.id)}
                  title={
                    userRole === 'Admin' && task.assigned_to === userId
                      ? 'Mark as completed'
                      : "Mark completed & add to today's EOD"
                  }
                  className="shrink-0 mt-0.5 w-5 h-5 rounded-md border-2 border-muted-foreground/50 hover:border-foreground hover:bg-muted/50 flex items-center justify-center text-transparent hover:text-muted-foreground transition-all cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs sm:text-sm font-medium text-foreground break-words leading-snug whitespace-pre-wrap">
                      {displayText}
                    </p>
                    {isRecurring && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-primary/30 bg-primary/10 text-primary flex items-center gap-1 leading-none shrink-0">
                        <Repeat className="w-2.5 h-2.5" />
                        Daily
                      </span>
                    )}
                  </div>
                  {!task.is_personal && (
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Assigned by <span className="font-medium text-foreground">{task.assigned_by_name || 'Admin'}</span>
                    </p>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
