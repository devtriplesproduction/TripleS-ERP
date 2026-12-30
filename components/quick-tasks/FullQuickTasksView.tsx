'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  Search,
  Plus,
  CheckSquare,
  Filter,
  LayoutGrid,
  List,
  Clock,
  Loader2,
  RefreshCw,
  X,
  User,
  Users,
  Trash2,
  Repeat,
  Pause,
  Play,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/PageHeader'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import type { QuickTask, QuickTaskRecurringRule } from '@/types/quick-tasks'
import {
  getQuickTasksAction,
  markQuickTaskCompleteAction,
  completeAndMoveQuickTaskToEODAction,
  cancelQuickTaskAction,
  deleteQuickTaskAction,
  reorderQuickTasksAction,
  clearCompletedQuickTasksAction,
  getRecurringQuickTaskRulesAction,
  toggleRecurringQuickTaskRuleAction,
  deleteRecurringQuickTaskRuleAction,
} from '@/lib/actions/quick-tasks'
import { AssignableEmployee, getAssignableEmployees } from '@/lib/actions/team'
import { QuickTaskCard } from './QuickTaskCard'
import { CreateQuickTaskModal } from './CreateQuickTaskModal'
import { QuickTaskEditModal } from './QuickTaskEditModal'
import { toast } from 'sonner'
import type { AuthUser } from '@/lib/auth'

interface FullQuickTasksViewProps {
  user: AuthUser
}

export function FullQuickTasksView({ user }: FullQuickTasksViewProps) {
  const isAdmin = user.role === 'Admin'

  const [tasks, setTasks] = useState<QuickTask[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Filters
  const [activeTab, setActiveTab] = useState<'Pending' | 'Completed' | 'All' | 'Recurring'>('Pending')
  const [recurringRules, setRecurringRules] = useState<QuickTaskRecurringRule[]>([])
  const [isLoadingRules, setIsLoadingRules] = useState(false)
  const [selectedType, setSelectedType] = useState<'ALL' | 'PERSONAL' | 'ASSIGNED'>('ALL')
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')

  // Assignable employees for Admin filter
  const [assignableEmployees, setAssignableEmployees] = useState<AssignableEmployee[]>([])

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<QuickTask | null>(null)
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null)
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null)
  const [confirmClearCompleted, setConfirmClearCompleted] = useState(false)
  const [isClearingCompleted, setIsClearingCompleted] = useState(false)
  const pendingRemovedIdsRef = useRef<Set<string>>(new Set())
  const pendingStatusOverridesRef = useRef<Map<string, QuickTask['status']>>(new Map())
  const latestLoadSeqRef = useRef(0)

  // Load tasks
  const loadTasks = useCallback(async (isSilent = false) => {
    const seq = ++latestLoadSeqRef.current
    if (!isSilent) {
      setIsLoading(true)
    }
    setLoadError(null)
    try {
      const res = await getQuickTasksAction({
        status: 'All',
        assigneeId: selectedAssigneeId !== 'ALL' ? selectedAssigneeId : undefined,
      })
      if (seq !== latestLoadSeqRef.current) return
      if (res.success && res.data) {
        const filtered = res.data
          .filter((t) => !pendingRemovedIdsRef.current.has(t.id))
          .map((t) => {
            const override = pendingStatusOverridesRef.current.get(t.id)
            return override ? { ...t, status: override } : t
          })
        setTasks(filtered)
      } else {
        const msg = res.error || 'Failed to load quick tasks'
        setLoadError(msg)
        toast.error(msg)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error loading tasks'
      setLoadError(msg)
      toast.error(msg)
    } finally {
      if (seq === latestLoadSeqRef.current) {
        setIsLoading(false)
      }
    }
  }, [selectedAssigneeId])

  // Load recurring rules for Admin
  const loadRecurringRules = useCallback(async () => {
    if (!isAdmin) return
    setIsLoadingRules(true)
    try {
      const res = await getRecurringQuickTaskRulesAction()
      if (res.success && res.data) {
        setRecurringRules(res.data)
      }
    } catch {
      // ignore
    } finally {
      setIsLoadingRules(false)
    }
  }, [isAdmin])

  useEffect(() => {
    loadTasks()
    loadRecurringRules()
  }, [loadTasks, loadRecurringRules])

  // Load assignable employees for Admin
  useEffect(() => {
    if (isAdmin) {
      getAssignableEmployees().then((res) => {
        if (res.success && res.data) {
          setAssignableEmployees(res.data)
        }
      })
    }
  }, [isAdmin])

  // Realtime & event listeners
  useEffect(() => {
    const handleUpdate = () => {
      loadTasks(true)
      loadRecurringRules()
    }
    const handleEmployeeChange = () => {
      if (isAdmin) {
        getAssignableEmployees().then((res) => {
          if (res.success && res.data) {
            setAssignableEmployees(res.data)
          }
        })
      }
    }
    window.addEventListener('erp-quick-tasks-update', handleUpdate)
    window.addEventListener('employee-status-changed', handleEmployeeChange)

    let bc: BroadcastChannel | null = null
    try {
      bc = new BroadcastChannel('erp-notifications-channel')
      bc.onmessage = (msg) => {
        if (msg.data?.type === 'QUICK_TASK_CREATED' || msg.data?.type === 'QUICK_TASK_UPDATED') {
          loadTasks(true)
        }
      }
    } catch {}

    return () => {
      window.removeEventListener('erp-quick-tasks-update', handleUpdate)
      window.removeEventListener('employee-status-changed', handleEmployeeChange)
      if (bc) bc.close()
    }
  }, [loadTasks])

  // Toggle Complete handler
  const handleToggleComplete = async (task: QuickTask) => {
    const nextCompleted = task.status !== 'Completed'
    const previousTasks = tasks
    const shouldSyncToEOD = nextCompleted && !(isAdmin && task.assigned_to === user.id)

    if (shouldSyncToEOD) {
      const nowIso = new Date().toISOString()
      pendingStatusOverridesRef.current.set(task.id, 'Completed')
      // Optimistically mark Completed (moves out of Pending, stays in Completed tab)
      setTasks((prev) => {
        const next = prev.map((t) =>
          t.id === task.id
            ? {
                ...t,
                status: 'Completed' as const,
                completed_at: nowIso,
                completed_by: user.id,
                completed_by_name: user.employee_name || 'You',
                eod_synced_at: nowIso,
              }
            : t
        )
        try { sessionStorage.setItem('erp_cached_quick_tasks', JSON.stringify(next)) } catch {}
        return next
      })

      try {
        const res = await completeAndMoveQuickTaskToEODAction(task.id)
        if (res.success && res.data) {
          pendingStatusOverridesRef.current.delete(task.id)
          toast.success(
            isAdmin && task.assigned_to !== user.id
              ? `Task completed and added to ${task.assigned_to_name || 'employee'}'s Today's EOD`
              : "Task completed and added to Today's EOD"
          )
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
          pendingStatusOverridesRef.current.delete(task.id)
          setTasks(previousTasks)
          try { sessionStorage.setItem('erp_cached_quick_tasks', JSON.stringify(previousTasks)) } catch {}
          toast.error(res.error || 'Failed to complete task')
        }
      } catch {
        pendingStatusOverridesRef.current.delete(task.id)
        setTasks(previousTasks)
        try { sessionStorage.setItem('erp_cached_quick_tasks', JSON.stringify(previousTasks)) } catch {}
        toast.error('Network error updating task')
      }
      return
    }

    const nowIso = new Date().toISOString()
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? {
              ...t,
              status: nextCompleted ? 'Completed' : 'Pending',
              completed_at: nextCompleted ? nowIso : null,
              completed_by: nextCompleted ? user.id : null,
              completed_by_name: nextCompleted ? (user.employee_name || 'You') : undefined,
            }
          : t
      )
    )

    try {
      const res = await markQuickTaskCompleteAction(task.id, nextCompleted)
      if (res.success && res.data) {
        toast.success(nextCompleted ? 'Task marked complete' : 'Task marked pending')
        window.dispatchEvent(new CustomEvent('erp-quick-tasks-update'))
        window.dispatchEvent(new CustomEvent('erp-notification-update'))
      } else {
        setTasks(previousTasks)
        toast.error(res.error || 'Failed to update task')
      }
    } catch {
      setTasks(previousTasks)
      toast.error('Network error updating task')
    }
  }

  // Admin Cancel Task
  const handleCancelTask = async (task: QuickTask) => {
    try {
      const res = await cancelQuickTaskAction(task.id)
      if (res.success && res.data) {
        toast.success('Task cancelled')
        setTasks((prev) =>
          prev.map((t) => (t.id === task.id ? { ...t, status: 'Cancelled' } : t))
        )
        window.dispatchEvent(new CustomEvent('erp-quick-tasks-update'))
        window.dispatchEvent(new CustomEvent('erp-notification-update'))
      } else {
        toast.error(res.error || 'Failed to cancel task')
      }
    } catch {
      toast.error('Error cancelling task')
    }
  }

  // Delete Task
  const handleDeleteTask = async (task: QuickTask) => {
    setTasks((prev) => prev.filter((t) => t.id !== task.id))
    try {
      const res = await deleteQuickTaskAction(task.id)
      if (res.success) {
        toast.success('Task deleted')
        window.dispatchEvent(new CustomEvent('erp-quick-tasks-update'))
        window.dispatchEvent(new CustomEvent('erp-notification-update'))
      } else {
        toast.error(res.error || 'Failed to delete task')
        loadTasks()
      }
    } catch {
      toast.error('Error deleting task')
      loadTasks()
    }
  }

  // Permanently clear all completed tasks
  const handleClearCompleted = async () => {
    if (isClearingCompleted) return
    setIsClearingCompleted(true)
    const previousTasks = tasks
    const targetAssignee = isAdmin ? selectedAssigneeId : undefined
    const completedIds = tasks
      .filter((t) => {
        if (t.status !== 'Completed') return false
        const isPersonal = Boolean(t.is_personal || t.assigned_by === t.assigned_to)
        if (!isAdmin) return t.assigned_to === user.id && isPersonal
        if (targetAssignee && targetAssignee !== 'ALL') return t.assigned_to === targetAssignee && !isPersonal
        return t.assigned_to === user.id || !isPersonal
      })
      .map((t) => t.id)

    completedIds.forEach((id) => pendingRemovedIdsRef.current.add(id))
    const completedSet = new Set(completedIds)
    setTasks((prev) => {
      const next = prev.filter((t) => !completedSet.has(t.id))
      try { sessionStorage.setItem('erp_cached_quick_tasks', JSON.stringify(next)) } catch {}
      return next
    })
    setConfirmClearCompleted(false)

    try {
      const res = await clearCompletedQuickTasksAction(targetAssignee)
      if (res.success && res.data) {
        toast.success(
          res.data.deletedCount > 0
            ? `Permanently cleared ${res.data.deletedCount} completed task${res.data.deletedCount === 1 ? '' : 's'}`
            : 'No completed tasks to clear'
        )
        window.dispatchEvent(new CustomEvent('erp-quick-tasks-update'))
        window.dispatchEvent(new CustomEvent('erp-notification-update'))
        try {
          const bc = new BroadcastChannel('erp-notifications-channel')
          bc.postMessage({ type: 'QUICK_TASK_UPDATED' })
          bc.close()
        } catch {}
      } else {
        completedIds.forEach((id) => pendingRemovedIdsRef.current.delete(id))
        setTasks(previousTasks)
        try { sessionStorage.setItem('erp_cached_quick_tasks', JSON.stringify(previousTasks)) } catch {}
        toast.error(res.error || 'Failed to clear completed tasks')
      }
    } catch {
      completedIds.forEach((id) => pendingRemovedIdsRef.current.delete(id))
      setTasks(previousTasks)
      try { sessionStorage.setItem('erp_cached_quick_tasks', JSON.stringify(previousTasks)) } catch {}
      toast.error('Network error clearing completed tasks')
    } finally {
      setIsClearingCompleted(false)
    }
  }

  const handleToggleRule = async (rule: QuickTaskRecurringRule) => {
    const nextActive = !rule.is_active
    setRecurringRules((prev) =>
      prev.map((r) => (r.id === rule.id ? { ...r, is_active: nextActive } : r))
    )
    const res = await toggleRecurringQuickTaskRuleAction(rule.id, nextActive)
    if (res.success) {
      toast.success(nextActive ? 'Recurring rule resumed' : 'Recurring rule paused')
      loadTasks(true)
      window.dispatchEvent(new CustomEvent('erp-quick-tasks-update'))
    } else {
      setRecurringRules((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, is_active: rule.is_active } : r))
      )
      toast.error(res.error || 'Failed to update recurring rule')
    }
  }

  const handleDeleteRule = async (ruleId: string) => {
    const prevRules = recurringRules
    setRecurringRules((prev) => prev.filter((r) => r.id !== ruleId))
    const res = await deleteRecurringQuickTaskRuleAction(ruleId)
    if (res.success) {
      toast.success('Recurring rule stopped & deleted')
      window.dispatchEvent(new CustomEvent('erp-quick-tasks-update'))
    } else {
      setRecurringRules(prevRules)
      toast.error(res.error || 'Failed to delete recurring rule')
    }
  }

  // Counts for tabs
  const pendingCount = useMemo(
    () => tasks.filter((t) => t.status === 'Pending').length,
    [tasks]
  )
  const completedCount = useMemo(
    () => tasks.filter((t) => t.status === 'Completed').length,
    [tasks]
  )

  // Filtered tasks
  const displayedTasks = useMemo(() => {
    let result = tasks

    // Tab filter
    if (activeTab === 'Pending') {
      result = result.filter((t) => t.status === 'Pending')
    } else if (activeTab === 'Completed') {
      result = result.filter((t) => t.status === 'Completed')
    }

    // Type filter (All vs Personal vs Assigned)
    if (selectedType === 'PERSONAL') {
      result = result.filter((t) => Boolean(t.is_personal || t.assigned_by === t.assigned_to) && t.assigned_to === user.id)
    } else if (selectedType === 'ASSIGNED') {
      result = result.filter((t) => !t.is_personal && t.assigned_by !== t.assigned_to)
    }

    // Assignee filter (Admin)
    if (isAdmin && selectedAssigneeId !== 'ALL') {
      result = result.filter((t) => t.assigned_to === selectedAssigneeId)
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      result = result.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          (t.assigned_to_name && t.assigned_to_name.toLowerCase().includes(q)) ||
          (t.assigned_by_name && t.assigned_by_name.toLowerCase().includes(q))
      )
    }

    return result
  }, [tasks, activeTab, selectedType, selectedAssigneeId, isAdmin, searchQuery, user.id])

  return (
    <div className="max-w-7xl mx-auto space-y-6 select-none">
      <PageHeader
        title="Quick Tasks"
        subtitle={
          isAdmin
            ? 'Personal tasks and ad-hoc team assignments'
            : 'Personal quick tasks and assignments'
        }
        icon={CheckSquare}
        actions={
          <div className="flex items-center gap-2 sm:gap-2.5">
            {activeTab === 'Completed' && completedCount > 0 && (
              confirmClearCompleted ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={handleClearCompleted}
                    disabled={isClearingCompleted}
                    className="h-9 px-3 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    {isClearingCompleted ? 'Clearing...' : `Confirm Clear (${completedCount})`}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmClearCompleted(false)}
                    disabled={isClearingCompleted}
                    className="h-9 px-2.5 text-xs rounded-lg cursor-pointer"
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmClearCompleted(true)}
                  className="h-9 px-3 text-xs font-medium rounded-lg gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Completed</span>
                </Button>
              )
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => loadTasks(false)}
              className="h-9 px-3.5 text-xs font-medium rounded-lg gap-1.5 border-border/80 bg-card hover:bg-muted text-foreground cursor-pointer shadow-xs"
              title="Refresh tasks"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => setIsCreateOpen(true)}
              className="h-9 px-3.5 text-xs font-semibold rounded-lg btn-primary-glow cursor-pointer gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{isAdmin ? 'Assign Task' : 'New Task'}</span>
            </Button>
          </div>
        }
      />

      {/* Standardized Control Bar: Search, Status Tabs, Ownership Filter, Assignee Dropdown, View Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
        {/* Left: Search input */}
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground z-10 pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tasks by description or person..."
            className="!h-9 !min-h-[36px] !max-h-[36px] !pl-9 !pr-8 !text-xs rounded-lg font-normal focus-visible:ring-1 focus-visible:ring-foreground/20 text-foreground w-full placeholder:text-muted-foreground"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Right: Tabs & Filters */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap sm:flex-nowrap w-full lg:w-auto min-w-0">
          {/* Status Tabs */}
          <div
            role="radiogroup"
            aria-label="Filter by status"
            className="flex items-center h-9 p-0.5 rounded-lg glass max-w-full overflow-x-auto no-scrollbar shrink-0"
          >
            {(isAdmin
              ? (['Pending', 'Completed', 'All', 'Recurring'] as const)
              : (['Pending', 'Completed', 'All'] as const)
            ).map((tab) => {
              const count =
                tab === 'Pending'
                  ? pendingCount
                  : tab === 'Completed'
                    ? completedCount
                    : tab === 'Recurring'
                      ? recurringRules.length
                      : tasks.length
              const isSelected = activeTab === tab
              return (
                <button
                  key={tab}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setActiveTab(tab)}
                  className={`h-7.5 px-2.5 sm:px-3 flex items-center justify-center gap-1 rounded-md text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isSelected
                      ? 'glass-active font-semibold'
                      : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 font-medium'
                  }`}
                >
                  {tab === 'Recurring' && <Repeat className="w-3 h-3" />}
                  {tab} ({count})
                </button>
              )
            })}
          </div>

          {/* Type Filter: All / Personal / Assigned */}
          <div
            role="radiogroup"
            aria-label="Filter by ownership"
            className="flex items-center h-9 p-0.5 rounded-lg glass max-w-full overflow-x-auto no-scrollbar shrink-0"
          >
            <button
              type="button"
              role="radio"
              aria-checked={selectedType === 'ALL'}
              onClick={() => setSelectedType('ALL')}
              className={`h-7.5 px-3 flex items-center justify-center rounded-md text-xs transition-colors cursor-pointer ${
                selectedType === 'ALL'
                  ? 'glass-active font-semibold'
                  : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 font-medium'
              }`}
            >
              All
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={selectedType === 'PERSONAL'}
              onClick={() => setSelectedType('PERSONAL')}
              className={`h-7.5 px-3 flex items-center gap-1.5 justify-center rounded-md text-xs transition-colors cursor-pointer ${
                selectedType === 'PERSONAL'
                  ? 'glass-active font-semibold'
                  : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 font-medium'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Personal</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={selectedType === 'ASSIGNED'}
              onClick={() => setSelectedType('ASSIGNED')}
              className={`h-7.5 px-3 flex items-center gap-1.5 justify-center rounded-md text-xs transition-colors cursor-pointer ${
                selectedType === 'ASSIGNED'
                  ? 'glass-active font-semibold'
                  : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 font-medium'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Assigned</span>
            </button>
          </div>

          {/* Admin Assignee Filter */}
          {isAdmin && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={`flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg outline-none cursor-pointer ${
                  selectedAssigneeId !== 'ALL'
                    ? 'glass-active font-semibold'
                    : 'glass text-foreground'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span className="max-w-[120px] truncate">
                  {selectedAssigneeId === 'ALL'
                    ? 'Assignee'
                    : assignableEmployees.find((e) => e.id === selectedAssigneeId)?.name || 'Assignee'}
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 max-h-72 overflow-y-auto text-xs">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-[10px] uppercase text-muted-foreground">
                    Filter by Assignee
                  </DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() => setSelectedAssigneeId('ALL')}
                    className={`cursor-pointer ${selectedAssigneeId === 'ALL' ? 'font-semibold bg-muted' : ''}`}
                  >
                    All Assignees
                  </DropdownMenuItem>
                  {assignableEmployees.map((emp) => (
                    <DropdownMenuItem
                      key={emp.id}
                      onClick={() => setSelectedAssigneeId(emp.id)}
                      className={`cursor-pointer justify-between ${
                        selectedAssigneeId === emp.id ? 'font-semibold bg-muted' : ''
                      }`}
                    >
                      <span className="truncate">{emp.name}</span>
                      <span className="text-[10px] text-muted-foreground uppercase">
                        {emp.department || emp.designation || 'Member'}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Standardized Segmented View Switcher: Grid | List */}
          <div
            role="radiogroup"
            aria-label="Quick tasks view options"
            className="flex items-center h-9 p-0.5 rounded-lg glass shrink-0"
          >
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'grid'}
              aria-label="Grid view"
              title="Grid View"
              onClick={() => setViewMode('grid')}
              className={`h-7.5 w-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'glass-active font-semibold'
                  : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <div className="w-px h-4 bg-border/60 mx-0.5 shrink-0" aria-hidden="true" />
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'list'}
              aria-label="List view"
              title="List View"
              onClick={() => setViewMode('list')}
              className={`h-7.5 w-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'glass-active font-semibold'
                  : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Task List / Grid Display (or Admin Recurring Rules) */}
      {activeTab === 'Recurring' && isAdmin ? (
        isLoadingRules ? (
          <div className="flex flex-col items-center justify-center py-24 text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin mb-2" />
            <span className="text-sm">Loading recurring rules...</span>
          </div>
        ) : recurringRules.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 px-4 text-center glass-card rounded-2xl">
            <div className="w-14 h-14 rounded-full bg-muted/60 flex items-center justify-center mb-3">
              <Repeat className="w-6 h-6 text-muted-foreground/70" />
            </div>
            <h3 className="text-base font-semibold text-foreground">No recurring daily tasks</h3>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-sm">
              Create a daily recurring task using &ldquo;Assign Task&rdquo; and toggle &ldquo;Repeat Daily&rdquo;.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {recurringRules.map((rule) => (
              <div
                key={rule.id}
                className={`rounded-xl border p-4 bg-card flex flex-col justify-between gap-3 ${
                  rule.is_active ? 'border-border/70' : 'border-border/40 opacity-70'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-foreground whitespace-pre-wrap break-words">
                      {rule.description || rule.title}
                    </p>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                        rule.is_active
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                          : 'bg-muted text-muted-foreground border-border'
                      }`}
                    >
                      {rule.is_active ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-border/60 bg-muted/40">
                      <Repeat className="w-3 h-3" />
                      {rule.schedule_type === 'mon_sat' ? 'Mon–Sat' : 'Every Day'}
                    </span>
                    <span>
                      To: <strong className="text-foreground">{rule.assigned_to_name || 'Employee'}</strong>
                    </span>
                  </div>
                </div>
                <div className="pt-2 border-t border-border/40 flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggleRule(rule)}
                    className="h-7 px-2.5 text-xs gap-1 rounded-lg cursor-pointer"
                  >
                    {rule.is_active ? (
                      <>
                        <Pause className="w-3 h-3" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        <span>Resume</span>
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleDeleteRule(rule.id)}
                    className="h-7 px-2.5 text-xs gap-1 rounded-lg text-destructive border-destructive/30 hover:bg-destructive/10 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Stop</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : isLoading ? (
        <div className="flex flex-col items-center justify-center py-24 text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin mb-2" />
          <span className="text-sm">Loading tasks...</span>
        </div>
      ) : loadError && tasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center glass-card rounded-2xl">
          <div className="w-14 h-14 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mb-3">
            <CheckSquare className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-foreground">Unable to load quick tasks</h3>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-sm">{loadError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadTasks(false)}
            className="mt-5 text-xs h-9 rounded-lg gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </Button>
        </div>
      ) : displayedTasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center glass-card rounded-2xl">
          <div className="w-14 h-14 rounded-full bg-muted/60 flex items-center justify-center mb-3">
            <CheckSquare className="w-6 h-6 text-muted-foreground/70" />
          </div>
          <h3 className="text-base font-semibold text-foreground">No quick tasks found</h3>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-sm">
            {searchQuery
              ? 'No tasks match your current search or filter query.'
              : activeTab === 'Pending'
              ? 'You have zero pending tasks right now.'
              : activeTab === 'Completed'
              ? 'No tasks have been marked as completed yet.'
              : 'No tasks have been created yet.'}
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="mt-5 text-xs h-9 rounded-lg gap-1.5 btn-primary-glow cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAdmin ? 'Assign New Task' : 'Create Personal Task'}</span>
          </Button>
        </div>
      ) : (
        <div
          className={
            viewMode === 'grid'
              ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5'
              : 'flex flex-col gap-2.5 w-full'
          }
        >
          {displayedTasks.map((task) => (
            <QuickTaskCard
              key={task.id}
              task={task}
              currentUserId={user.id}
              currentUserRole={user.role}
              onToggleComplete={handleToggleComplete}
              onEditTask={(t) => setEditingTask(t)}
              onDeleteTask={handleDeleteTask}
              onCancelTask={handleCancelTask}
              isCompact={viewMode === 'list'}
              draggable
              isDragging={draggedTaskId === task.id}
              isDragOver={dragOverTaskId === task.id && draggedTaskId !== task.id}
              onDragStart={(e) => {
                setDraggedTaskId(task.id)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', task.id)
              }}
              onDragOver={(e) => {
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                if (dragOverTaskId !== task.id) {
                  setDragOverTaskId(task.id)
                }
              }}
              onDrop={async (e) => {
                e.preventDefault()
                const sourceId = draggedTaskId
                setDraggedTaskId(null)
                setDragOverTaskId(null)
                if (!sourceId || sourceId === task.id) return

                const visibleIds = displayedTasks.map((t) => t.id)
                const fromIdx = visibleIds.indexOf(sourceId)
                const toIdx = visibleIds.indexOf(task.id)
                if (fromIdx === -1 || toIdx === -1) return

                const reorderedVisible = [...displayedTasks]
                const [moved] = reorderedVisible.splice(fromIdx, 1)
                reorderedVisible.splice(toIdx, 0, moved)

                const visibleSet = new Set(visibleIds)
                let cursor = 0
                const nextTasks = tasks
                  .map((t) => (visibleSet.has(t.id) ? reorderedVisible[cursor++] : t))
                  .map((t, idx) => ({ ...t, order_index: idx }))

                setTasks(nextTasks)
                const res = await reorderQuickTasksAction(nextTasks.map((t) => t.id))
                if (!res.success) {
                  toast.error(res.error || 'Failed to save task order')
                }
              }}
              onDragEnd={() => {
                setDraggedTaskId(null)
                setDragOverTaskId(null)
              }}
            />
          ))}
        </div>
      )}

      {/* Create Task Modal */}
      <CreateQuickTaskModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onTaskCreated={(newTasks) => {
          setTasks((prev) => [...newTasks, ...prev])
          loadTasks()
        }}
        user={user}
      />

      {/* Edit Task Modal */}
      {editingTask && (
        <QuickTaskEditModal
          task={editingTask}
          isOpen={Boolean(editingTask)}
          onClose={() => setEditingTask(null)}
          onTaskUpdated={(updated) => {
            setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
            setEditingTask(null)
          }}
          onTaskDeleted={(deletedId) => {
            setTasks((prev) => prev.filter((t) => t.id !== deletedId))
            setEditingTask(null)
          }}
          currentUserId={user.id}
        />
      )}
    </div>
  )
}
