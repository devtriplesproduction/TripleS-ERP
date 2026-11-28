'use client'

import { useState, useEffect, useMemo } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Dropdown } from '@/components/ui/Dropdown'
import { Task, TaskStatus, TaskPriority } from '@/types/project-management'
import { AssignableEmployee } from '@/lib/actions/team'
import { createTaskAction, updateTaskAction, toggleTaskChecklistItemAction, getAssigneesDailyBookedHoursAction } from '@/lib/actions/tasks'
import { getProjectMembers } from '@/lib/actions/projects'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import {
  DAILY_WORKING_HOURS_LIMIT,
  PART_TIME_DAILY_WORKING_HOURS_LIMIT,
  formatRemainingHoursBadge,
  getDailyWorkingHoursLimit,
  roundHours,
  type MemberAvailabilityInfo,
} from '@/lib/utils/task-hours'
import { getDraft, saveDraft, clearDraft } from '@/lib/utils/draft-storage'
import { toast } from 'sonner'
import { Loader2, Check, User, CheckSquare, Plus, X, Pencil, Trash2, Calendar, ChevronRight, ArrowRight, ArrowLeft } from 'lucide-react'
import { DatePicker } from '@/components/ui/date-picker'
import { TaskAssigneeSelector } from './TaskAssigneeSelector'
import { cn } from '@/lib/utils'
import { formatDateReadable, getTodayIST } from '@/lib/utils/date'

interface TaskFormModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (task?: Task) => void
  projects: Array<{ id: string; name: string }>
  employees: AssignableEmployee[]
  defaultProjectId?: string
  defaultStatus?: TaskStatus
  taskToEdit?: Task | null
  initialReadOnly?: boolean
  canManage?: boolean
}

const ALL_STATUSES: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'ON_HOLD']
const statusLabels: Record<TaskStatus, string> = {
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done',
  ON_HOLD: 'On Hold',
}

const ALL_PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
const priorityLabels: Record<TaskPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
}

interface TaskDraftData {
  title: string
  description: string
  projectId: string
  priority: TaskPriority
  status: TaskStatus
  startDate: string
  dueDate: string
  estimatedHours: string
  selectedAssignees: string[]
  checklist: Array<{ id: string; title: string; is_completed: boolean; order_index: number; due_date?: string | null }>
  currentStep?: 1 | 2
}

export function TaskFormModal({
  isOpen,
  onClose,
  onSuccess,
  projects,
  employees,
  defaultProjectId,
  defaultStatus = 'TODO',
  taskToEdit,
  initialReadOnly = false,
  canManage = true,
}: TaskFormModalProps) {
  const isEditing = !!taskToEdit
  const [isReadOnly, setIsReadOnly] = useState<boolean>(initialReadOnly)
  const draftKey = isEditing && taskToEdit
    ? `triples_draft_task_edit_${taskToEdit.id}`
    : `triples_draft_task_create_${defaultProjectId || 'global'}`

  // Wizard Step state: 1 = Task Details, 2 = Execution Checklist
  const [currentStep, setCurrentStep] = useState<1 | 2>(1)

  const [title, setTitle] = useState(taskToEdit?.title || '')
  const [description, setDescription] = useState(taskToEdit?.description || '')
  const [projectId, setProjectId] = useState(taskToEdit?.project_id || defaultProjectId || '')
  const [priority, setPriority] = useState<TaskPriority>(taskToEdit?.priority || 'MEDIUM')
  const [status, setStatus] = useState<TaskStatus>(
    isEditing ? (taskToEdit?.status || 'TODO') : 'TODO'
  )
  const [startDate, setStartDate] = useState(taskToEdit?.start_date || '')
  const [dueDate, setDueDate] = useState(taskToEdit?.due_date || '')
  const [estimatedHours, setEstimatedHours] = useState(
    taskToEdit?.estimated_hours ? String(taskToEdit.estimated_hours) : ''
  )

  // Assignees state
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>(
    (taskToEdit?.assignees || []).map((a) => a.user_id)
  )
  const [projectEmployees, setProjectEmployees] = useState<AssignableEmployee[]>([])
  const [loadingProjectMembers, setLoadingProjectMembers] = useState(false)
  const [dailyBookedByMember, setDailyBookedByMember] = useState<Record<string, MemberAvailabilityInfo>>({})
  const [blockedAssigneeMsg, setBlockedAssigneeMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return

    if (!projectId) {
      setProjectEmployees([])
      if (!isReadOnly) {
        setSelectedAssignees([])
      }
      return
    }

    let cancelled = false
    setLoadingProjectMembers(true)

    getProjectMembers(projectId)
      .then((res) => {
        if (cancelled) return
        if (res.success && res.data) {
          const empMap = new Map(employees.map((e) => [e.id, e]))
          const seen = new Set<string>()
          const mapped: AssignableEmployee[] = []

          for (const m of res.data) {
            const uid = m.user_id || m.profile?.id
            if (!uid || seen.has(uid)) continue
            seen.add(uid)

            const existing = empMap.get(uid)
            if (existing) {
              mapped.push(existing)
            } else if (m.profile) {
              const name = `${m.profile.first_name || ''} ${m.profile.last_name || ''}`.trim() || 'Employee'
              mapped.push({
                id: uid,
                name,
                employee_id: m.profile.employee_id || null,
                department: m.profile.department || null,
                designation: m.profile.designation || null,
                profile_photo: m.profile.profile_photo
                  ? getProfilePhotoUrl(m.profile.profile_photo)
                  : null,
                employment_type: (m.profile as any).employment_type || null,
              })
            }
          }

          setProjectEmployees(mapped)
          if (!isReadOnly) {
            const allowedIds = new Set(mapped.map((e) => e.id))
            setSelectedAssignees((prev) => prev.filter((id) => allowedIds.has(id)))
          }
        } else {
          setProjectEmployees([])
          if (!isReadOnly) {
            setSelectedAssignees([])
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProjectMembers(false)
      })

    return () => {
      cancelled = true
    }
  }, [isOpen, projectId, employees, isReadOnly])

  // Fetch daily booked hours for project members whenever dates or members change
  useEffect(() => {
    if (!isOpen || isReadOnly) return
    if (!startDate && !dueDate) {
      setDailyBookedByMember({})
      return
    }
    const candidateIds = Array.from(
      new Set([
        ...projectEmployees.map((e) => e.id),
        ...selectedAssignees,
      ].filter(Boolean))
    )
    if (candidateIds.length === 0) {
      setDailyBookedByMember({})
      return
    }

    let cancelled = false
    getAssigneesDailyBookedHoursAction({
      userIds: candidateIds,
      startDate: startDate || null,
      dueDate: dueDate || null,
      excludeTaskId: taskToEdit?.id,
    })
      .then((res) => {
        if (!cancelled && res.success) {
          setDailyBookedByMember(res.data || {})
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [isOpen, isReadOnly, startDate, dueDate, projectEmployees, selectedAssignees, taskToEdit?.id])

  useEffect(() => {
    setBlockedAssigneeMsg(null)
  }, [startDate, dueDate, estimatedHours, selectedAssignees])

  // Execution Checklist state
  const [checklist, setChecklist] = useState<Array<{ id: string; title: string; is_completed: boolean; order_index: number; due_date?: string | null }>>(
    (taskToEdit?.checklist || []).map((c, i) => ({
      id: c.id,
      title: c.title,
      is_completed: c.is_completed,
      order_index: c.order_index ?? i,
      due_date: c.due_date || null,
    }))
  )
  const [newChecklistText, setNewChecklistText] = useState('')
  const [newChecklistDate, setNewChecklistDate] = useState('')
  const [editingChecklistId, setEditingChecklistId] = useState<string | null>(null)
  const [editingChecklistText, setEditingChecklistText] = useState('')
  const [editingChecklistDate, setEditingChecklistDate] = useState('')

  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false)

  // Initialize or restore draft when modal opens
  useEffect(() => {
    if (isOpen) {
      setIsReadOnly(initialReadOnly)
      const draft = !initialReadOnly ? getDraft<TaskDraftData>(draftKey) : null
      if (draft) {
        setTitle(draft.title ?? (taskToEdit?.title || ''))
        setDescription(draft.description ?? (taskToEdit?.description || ''))
        setProjectId(draft.projectId ?? (taskToEdit?.project_id || defaultProjectId || ''))
        setPriority(draft.priority ?? (taskToEdit?.priority || 'MEDIUM'))
        setStatus(draft.status ?? (isEditing ? (taskToEdit?.status || 'TODO') : defaultStatus))
        setStartDate(draft.startDate ?? (taskToEdit?.start_date || (isEditing ? '' : getTodayIST())))
        setDueDate(draft.dueDate ?? (taskToEdit?.due_date || ''))
        setEstimatedHours(draft.estimatedHours ?? (taskToEdit?.estimated_hours ? String(taskToEdit.estimated_hours) : ''))
        setSelectedAssignees(draft.selectedAssignees ?? (taskToEdit?.assignees || []).map((a) => a.user_id))
        setChecklist(draft.checklist ?? (taskToEdit?.checklist || []).map((c, i) => ({
          id: c.id,
          title: c.title,
          is_completed: c.is_completed,
          order_index: c.order_index ?? i,
          due_date: c.due_date || null,
        })))
        setCurrentStep(draft.currentStep || 1)
        setHasRestoredDraft(true)
      } else {
        setTitle(taskToEdit?.title || '')
        setDescription(taskToEdit?.description || '')
        setProjectId(taskToEdit?.project_id || defaultProjectId || '')
        setPriority(taskToEdit?.priority || 'MEDIUM')
        setStatus(isEditing ? (taskToEdit?.status || 'TODO') : defaultStatus)
        setStartDate(taskToEdit?.start_date || (isEditing ? '' : getTodayIST()))
        setDueDate(taskToEdit?.due_date || '')
        setEstimatedHours(taskToEdit?.estimated_hours ? String(taskToEdit.estimated_hours) : '')
        setSelectedAssignees((taskToEdit?.assignees || []).map((a) => a.user_id))
        setChecklist((taskToEdit?.checklist || []).map((c, i) => ({
          id: c.id,
          title: c.title,
          is_completed: c.is_completed,
          order_index: c.order_index ?? i,
          due_date: c.due_date || null,
        })))
        setCurrentStep(1)
        setHasRestoredDraft(false)
      }
      setErrorMsg(null)
    }
  }, [isOpen, taskToEdit, defaultProjectId, defaultStatus, isEditing, draftKey, initialReadOnly])

  // Automatically save draft as user types/edits so accidental clicks outside preserve progress
  useEffect(() => {
    if (!isOpen || isReadOnly) return

    const hasContent = isEditing
      ? (
        title !== (taskToEdit?.title || '') ||
        description !== (taskToEdit?.description || '') ||
        projectId !== (taskToEdit?.project_id || '') ||
        priority !== (taskToEdit?.priority || 'MEDIUM') ||
        status !== (taskToEdit?.status || 'TODO') ||
        startDate !== (taskToEdit?.start_date || '') ||
        dueDate !== (taskToEdit?.due_date || '') ||
        estimatedHours !== (taskToEdit?.estimated_hours ? String(taskToEdit.estimated_hours) : '') ||
        checklist.length !== (taskToEdit?.checklist?.length || 0)
      )
      : Boolean(
        title.trim() ||
        description.trim() ||
        (startDate && startDate !== getTodayIST()) ||
        dueDate ||
        estimatedHours.trim() ||
        checklist.length > 0 ||
        selectedAssignees.length > 0
      )

    if (hasContent) {
      saveDraft<TaskDraftData>(draftKey, {
        title,
        description,
        projectId,
        priority,
        status,
        startDate,
        dueDate,
        estimatedHours,
        selectedAssignees,
        checklist,
        currentStep,
      })
    }
  }, [
    isOpen,
    isEditing,
    draftKey,
    title,
    description,
    projectId,
    priority,
    status,
    startDate,
    dueDate,
    estimatedHours,
    selectedAssignees,
    checklist,
    currentStep,
    taskToEdit,
  ])

  const handleDiscardDraft = () => {
    clearDraft(draftKey)
    setCurrentStep(1)
    setTitle(taskToEdit?.title || '')
    setDescription(taskToEdit?.description || '')
    setProjectId(taskToEdit?.project_id || defaultProjectId || '')
    setPriority(taskToEdit?.priority || 'MEDIUM')
    setStatus(isEditing ? (taskToEdit?.status || 'TODO') : defaultStatus)
    setStartDate(taskToEdit?.start_date || '')
    setDueDate(taskToEdit?.due_date || '')
    setEstimatedHours(taskToEdit?.estimated_hours ? String(taskToEdit.estimated_hours) : '')
    setSelectedAssignees((taskToEdit?.assignees || []).map((a) => a.user_id))
    setChecklist((taskToEdit?.checklist || []).map((c, i) => ({
      id: c.id,
      title: c.title,
      is_completed: c.is_completed,
      order_index: c.order_index ?? i,
      due_date: c.due_date || null,
    })))
    setHasRestoredDraft(false)
    toast.info('Draft discarded')
  }

  const projectOptions = useMemo(() => {
    const opts = projects.map((p) => ({ value: p.id, label: p.name }))
    if (taskToEdit?.project_id && !opts.some((o) => o.value === taskToEdit.project_id)) {
      opts.unshift({
        value: taskToEdit.project_id,
        label: taskToEdit.project_name || 'Current Project',
      })
    }
    return opts
  }, [projects, taskToEdit])

  const selectedProjectName = useMemo(() => {
    return projectOptions.find((p) => p.value === projectId)?.label || taskToEdit?.project_name || ''
  }, [projectOptions, projectId, taskToEdit])

  const handleAddChecklistItem = () => {
    const trimmed = newChecklistText.trim()
    if (!trimmed) return
    const newItem = {
      id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: trimmed,
      is_completed: false,
      order_index: checklist.length,
      due_date: newChecklistDate || null,
    }
    setChecklist((prev) => [...prev, newItem])
    setNewChecklistText('')
    setNewChecklistDate('')
    if (errorMsg) setErrorMsg(null)
  }

  const toggleChecklistItem = (id: string) => {
    setChecklist((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, is_completed: !item.is_completed } : item
      )
    )
  }

  const handleToggleChecklist = async (id: string, currentCompleted: boolean) => {
    toggleChecklistItem(id)
    if (isReadOnly && taskToEdit) {
      try {
        const res = await toggleTaskChecklistItemAction(taskToEdit.id, id, !currentCompleted)
        if (res.success) {
          const updated = {
            ...taskToEdit,
            checklist: checklist.map(c => c.id === id ? { ...c, is_completed: !currentCompleted } : c)
          }
          onSuccess(updated as unknown as Task)
        }
      } catch {
        toggleChecklistItem(id)
      }
    }
  }

  const deleteChecklistItem = (id: string) => {
    setChecklist((prev) => prev.filter((item) => item.id !== id))
  }

  const startEditChecklistItem = (id: string, currentTitle: string, currentDate?: string | null) => {
    setEditingChecklistId(id)
    setEditingChecklistText(currentTitle)
    setEditingChecklistDate(currentDate || '')
  }

  const saveEditChecklistItem = (id: string) => {
    const trimmed = editingChecklistText.trim()
    if (!trimmed) {
      deleteChecklistItem(id)
    } else {
      setChecklist((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, title: trimmed, due_date: editingChecklistDate || null } : item
        )
      )
    }
    setEditingChecklistId(null)
    setEditingChecklistText('')
    setEditingChecklistDate('')
  }

  const parsedEstimatedHours = estimatedHours.trim() === '' ? 0 : parseFloat(estimatedHours)
  const initialEstimatedHoursStr = taskToEdit?.estimated_hours ? String(taskToEdit.estimated_hours) : ''

  const effectiveDailyHoursLimit = useMemo(() => {
    let limit = DAILY_WORKING_HOURS_LIMIT
    for (const uid of selectedAssignees) {
      const emp =
        projectEmployees.find((e) => e.id === uid) ||
        employees.find((e) => e.id === uid)
      const empType = emp?.employment_type ?? dailyBookedByMember[uid]?.employmentType ?? null
      const memberLimit = dailyBookedByMember[uid]?.dailyLimitHours ?? getDailyWorkingHoursLimit(empType)
      if (memberLimit < limit) limit = memberLimit
    }
    return limit
  }, [selectedAssignees, projectEmployees, employees, dailyBookedByMember])

  const dailyLimitErrorMessage =
    effectiveDailyHoursLimit === PART_TIME_DAILY_WORKING_HOURS_LIMIT
      ? 'Max 6 hours per day for Part Time employees'
      : `Max ${effectiveDailyHoursLimit} hours per day`

  const isEstimatedHoursOverLimit =
    !isReadOnly &&
    estimatedHours.trim() !== '' &&
    !Number.isNaN(parsedEstimatedHours) &&
    parsedEstimatedHours > effectiveDailyHoursLimit &&
    (!isEditing || estimatedHours !== initialEstimatedHoursStr || effectiveDailyHoursLimit < DAILY_WORKING_HOURS_LIMIT)

  const memberAvailability = useMemo<Record<string, MemberAvailabilityInfo> | undefined>(() => {
    if (isReadOnly || (!startDate && !dueDate) || Object.keys(dailyBookedByMember).length === 0) {
      return undefined
    }
    const entered = !Number.isNaN(parsedEstimatedHours) && parsedEstimatedHours > 0 ? parsedEstimatedHours : 0
    const next: Record<string, MemberAvailabilityInfo> = {}
    for (const [uid, info] of Object.entries(dailyBookedByMember)) {
      const exceedsLimit = entered > info.remainingHours + 1e-9
      next[uid] = {
        ...info,
        afterTaskRemainingHours: Math.max(0, roundHours(info.remainingHours - entered)),
        exceedsLimit,
      }
    }
    return next
  }, [isReadOnly, startDate, dueDate, dailyBookedByMember, parsedEstimatedHours])

  const overLimitAssignees = useMemo(() => {
    if (!memberAvailability) return []
    return selectedAssignees
      .filter((uid) => memberAvailability[uid]?.exceedsLimit)
      .map((uid) => {
        const emp =
          projectEmployees.find((e) => e.id === uid) ||
          employees.find((e) => e.id === uid)
        const name = emp?.name || 'Selected member'
        const remaining = memberAvailability[uid]?.remainingHours ?? 0
        return { uid, name, remaining }
      })
  }, [memberAvailability, selectedAssignees, projectEmployees, employees])

  const assigneeLimitWarning = useMemo(() => {
    if (overLimitAssignees.length > 0) {
      const details = overLimitAssignees
        .map((a) => `${a.name} (${formatRemainingHoursBadge(a.remaining)})`)
        .join(', ')
      return `Estimated hours (${parsedEstimatedHours}h) exceed remaining daily capacity for ${details}.`
    }
    return blockedAssigneeMsg
  }, [overLimitAssignees, parsedEstimatedHours, blockedAssigneeMsg])

  const handleNextStep = () => {
    if (!isReadOnly) {
      const trimmedTitle = title.trim()
      if (!trimmedTitle) {
        toast.error('Task Title is required.')
        return
      }
      if (!projectId) {
        toast.error('Please select a project.')
        return
      }
      if (isEstimatedHoursOverLimit) {
        toast.error(dailyLimitErrorMessage)
        return
      }
      if (overLimitAssignees.length > 0 && assigneeLimitWarning) {
        toast.error(assigneeLimitWarning)
        return
      }
    }
    setErrorMsg(null)
    setCurrentStep(2)
  }

  const handlePrevStep = () => {
    setErrorMsg(null)
    setCurrentStep(1)
  }

  const handleCancelEdit = () => {
    if (initialReadOnly && taskToEdit) {
      setTitle(taskToEdit?.title || '')
      setDescription(taskToEdit?.description || '')
      setProjectId(taskToEdit?.project_id || defaultProjectId || '')
      setPriority(taskToEdit?.priority || 'MEDIUM')
      setStatus(taskToEdit?.status || 'TODO')
      setStartDate(taskToEdit?.start_date || '')
      setDueDate(taskToEdit?.due_date || '')
      setEstimatedHours(taskToEdit?.estimated_hours ? String(taskToEdit.estimated_hours) : '')
      setSelectedAssignees((taskToEdit?.assignees || []).map((a) => a.user_id))
      setChecklist((taskToEdit?.checklist || []).map((c, i) => ({
        id: c.id,
        title: c.title,
        is_completed: c.is_completed,
        order_index: c.order_index ?? i,
        due_date: c.due_date || null,
      })))
      setErrorMsg(null)
      setIsReadOnly(true)
    } else {
      onClose()
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    // If submitted while on Step 1 (e.g. hitting Enter), advance to Step 2
    if (currentStep === 1) {
      handleNextStep()
      return
    }

    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setCurrentStep(1)
      toast.error('Task Title is required.')
      return
    }

    if (!projectId) {
      setCurrentStep(1)
      toast.error('Please select a project.')
      return
    }

    if (isEstimatedHoursOverLimit) {
      setCurrentStep(1)
      toast.error(dailyLimitErrorMessage)
      return
    }

    if (overLimitAssignees.length > 0 && assigneeLimitWarning) {
      setCurrentStep(1)
      toast.error(assigneeLimitWarning)
      return
    }

    // Execution Checklist is REQUIRED
    if (checklist.length === 0) {
      toast.error('Please add at least one execution checklist item.')
      return
    }

    setLoading(true)

    try {
      const parsedHours = estimatedHours ? parseFloat(estimatedHours) : 0
      const formattedChecklist = checklist.map((item, idx) => ({
        id: item.id.startsWith('temp-') ? undefined : item.id,
        title: item.title,
        is_completed: item.is_completed,
        order_index: idx,
        due_date: item.due_date || null,
      }))

      if (isEditing && taskToEdit) {
        const res = await updateTaskAction({
          id: taskToEdit.id,
          title: trimmedTitle,
          description: description.trim() || null,
          priority,
          status,
          start_date: startDate || null,
          due_date: dueDate || null,
          estimated_hours: parsedHours,
          assignees: selectedAssignees,
          checklist: formattedChecklist,
        })

        if (!res.success) {
          setErrorMsg(res.error || 'Failed to update task.')
          toast.error(res.error || 'Failed to update task.')
        } else {
          clearDraft(draftKey)
          setHasRestoredDraft(false)
          toast.success('Task updated successfully.')
          onSuccess(res.data)
          onClose()
        }
      } else {
        const res = await createTaskAction({
          title: trimmedTitle,
          description: description.trim() || null,
          project_id: projectId,
          priority,
          status: 'TODO',
          start_date: startDate || null,
          due_date: dueDate || null,
          estimated_hours: parsedHours,
          assignees: selectedAssignees,
          checklist: formattedChecklist,
        })

        if (!res.success) {
          setErrorMsg(res.error || 'Failed to create task.')
          toast.error(res.error || 'Failed to create task.')
        } else {
          clearDraft(draftKey)
          setHasRestoredDraft(false)
          toast.success('Task created successfully.')
          onSuccess(res.data)
          onClose()
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'An unexpected error occurred.')
      toast.error(err.message || 'An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="!max-w-[960px] w-[92vw] h-[500px] sm:h-[515px] max-h-[92dvh] flex flex-col gap-0 bg-card border-border text-foreground p-0 sm:p-0 overflow-hidden shadow-2xl"
      >
        {/* Modal Header */}
        <DialogHeader className="px-5 sm:px-6 py-2.5 sm:py-3 flex flex-row items-center justify-between space-y-0 border-b border-border/40 shrink-0 bg-card pr-5 sm:pr-6">
          <div className="flex items-center gap-2.5 min-w-0">
            {taskToEdit?.task_id_display && (
              <span className="font-mono text-xs font-semibold text-muted-foreground bg-secondary/50 px-2.5 py-1 rounded-md border border-border/50 shrink-0">
                {taskToEdit.task_id_display}
              </span>
            )}
            <DialogTitle className="text-base sm:text-lg font-bold tracking-tight truncate">
              {taskToEdit ? (isReadOnly ? 'Task Details' : 'Edit Task') : 'Create New Task'}
            </DialogTitle>
            {hasRestoredDraft && !isReadOnly && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/20 shrink-0">
                Draft Restored
                <button
                  type="button"
                  onClick={handleDiscardDraft}
                  className="hover:underline opacity-80 hover:opacity-100 cursor-pointer ml-0.5 font-bold"
                  title="Discard draft and reset"
                >
                  (Discard)
                </button>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* When read-only, show the Edit Task button with pencil icon */}
            {isReadOnly && canManage && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsReadOnly(false)}
                className="h-8 px-3 text-xs bg-secondary/60 hover:bg-secondary border-border/60 text-foreground font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                title="Edit this task"
              >
                <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Edit Task</span>
              </Button>
            )}

            <DialogClose
              render={
                <Button
                  variant="ghost"
                  className="flex items-center justify-center h-7 w-7 rounded-md bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border/40 backdrop-blur-sm transition-all cursor-pointer"
                  size="icon"
                  aria-label="Close dialog"
                />
              }
            >
              <X className="h-3.5 w-3.5" />
              <span className="sr-only">Close</span>
            </DialogClose>
          </div>
        </DialogHeader>

        {/* Wizard Stepper Navigation */}
        <div className="flex items-center justify-between border-b border-border/40 px-5 sm:px-6 py-2 bg-secondary/20 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null)
                setCurrentStep(1)
              }}
              className={cn(
                "flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-md transition-all cursor-pointer",
                currentStep === 1
                  ? "bg-foreground text-background font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground bg-secondary/50 hover:bg-secondary"
              )}
            >
              <span
                className={cn(
                  "flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold",
                  currentStep === 1 ? "bg-background text-foreground" : "bg-muted-foreground/30 text-foreground"
                )}
              >
                1
              </span>
              <span>Task Details</span>
            </button>

            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0" />

            <button
              type="button"
              onClick={() => {
                if (currentStep === 1) {
                  handleNextStep()
                }
              }}
              className={cn(
                "flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-md transition-all cursor-pointer",
                currentStep === 2
                  ? "bg-foreground text-background font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground bg-secondary/50 hover:bg-secondary"
              )}
            >
              <span
                className={cn(
                  "flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold",
                  currentStep === 2 ? "bg-background text-foreground" : "bg-muted-foreground/30 text-foreground"
                )}
              >
                2
              </span>
              <span>Execution Checklist</span>
              {!isReadOnly && <span className="text-[10px] text-destructive font-bold">*</span>}
            </button>
          </div>

          <div className="text-[11px] text-muted-foreground hidden sm:block">
            Step {currentStep} of 2
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden min-h-0">
          {/* STEP 1: TASK DETAILS */}
          {currentStep === 1 && (
            <div className="flex-1 overflow-y-auto custom-scrollbar px-5 sm:px-6 py-3.5 sm:py-4 space-y-3.5 min-h-0">
              {/* Task Title */}
              <div className="space-y-1">
                <Label htmlFor="task-title" className="text-sm font-medium">
                  Task Title <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="task-title"
                  placeholder="e.g. Implement Authentication and RBAC"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  readOnly={isReadOnly}
                  className={cn(
                    "h-9 sm:h-9.5 bg-background border-border",
                    isReadOnly && "cursor-default bg-muted/20 border-border/40 font-medium text-foreground focus-visible:ring-0 focus-visible:border-border/40"
                  )}
                  required
                />
              </div>

              {/* Project & Priority on Left Side, Description & Specifications on Right Side */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 items-stretch">
                {/* Left Side: Project & Priority (and Status when editing) */}
                <div className="space-y-2.5 flex flex-col justify-between">
                  <Dropdown
                    id="task-project"
                    label="Project"
                    required
                    placeholder="Select project"
                    value={projectId}
                    onChange={setProjectId}
                    disabled={isReadOnly || isEditing || !!defaultProjectId}
                    options={projectOptions}
                    buttonClassName={cn("bg-background border-border w-full h-9 sm:h-9.5", isReadOnly && "cursor-default opacity-90")}
                  />

                  {taskToEdit ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <Dropdown
                        id="task-priority"
                        label="Priority"
                        value={priority}
                        onChange={(val) => setPriority(val as TaskPriority)}
                        disabled={isReadOnly}
                        options={ALL_PRIORITIES.map((pr) => ({ value: pr, label: priorityLabels[pr] }))}
                        buttonClassName={cn("bg-background border-border w-full h-9 sm:h-9.5", isReadOnly && "cursor-default opacity-90")}
                      />

                      <Dropdown
                        id="task-status"
                        label="Status"
                        value={status}
                        onChange={(val) => setStatus(val as TaskStatus)}
                        disabled={isReadOnly}
                        options={ALL_STATUSES.map((st) => ({
                          value: st,
                          label: statusLabels[st],
                        }))}
                        buttonClassName={cn("bg-background border-border w-full h-9 sm:h-9.5", isReadOnly && "cursor-default opacity-90")}
                      />
                    </div>
                  ) : (
                    <Dropdown
                      id="task-priority"
                      label="Priority"
                      value={priority}
                      onChange={(val) => setPriority(val as TaskPriority)}
                      options={ALL_PRIORITIES.map((pr) => ({ value: pr, label: priorityLabels[pr] }))}
                      buttonClassName="bg-background border-border w-full h-9 sm:h-9.5"
                    />
                  )}
                </div>

                {/* Right Side: Description & Specifications */}
                <div className="space-y-1 flex flex-col h-full">
                  <Label htmlFor="task-desc" className="text-sm font-medium">
                    Description &amp; Specifications
                  </Label>
                  <Textarea
                    id="task-desc"
                    placeholder="Task details, requirements, acceptance criteria..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    readOnly={isReadOnly}
                    className={cn(
                      "w-full flex-1 h-[88px] min-h-[88px] text-sm bg-background border border-border rounded-md p-2.5 resize-none",
                      isReadOnly && "cursor-default bg-muted/20 border-border/40 text-foreground focus-visible:ring-0 focus-visible:border-border/40"
                    )}
                  />
                </div>
              </div>

              {/* Estimated Hours, Start Date, Due Date & Assign Members in one horizontal line */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-4 items-start">
                <div className="space-y-1 sm:col-span-1 lg:col-span-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="task-hours" className="text-sm font-medium">
                      Estimated Hours
                    </Label>
                    {taskToEdit?.worked_hours != null && taskToEdit.worked_hours > 0 && (
                      <span className="text-[10px] text-muted-foreground font-mono">
                        Logged: {taskToEdit.worked_hours}h
                      </span>
                    )}
                  </div>
                  <Input
                    id="task-hours"
                    type="number"
                    step="0.5"
                    min="0"
                    max={effectiveDailyHoursLimit}
                    placeholder={`e.g. ${effectiveDailyHoursLimit}`}
                    value={estimatedHours}
                    onChange={(e) => {
                      const val = e.target.value
                      setEstimatedHours(val)
                    }}
                    readOnly={isReadOnly}
                    className={cn(
                      "h-9 sm:h-9.5 bg-background border-border",
                      isEstimatedHoursOverLimit && "border-destructive focus-visible:border-destructive",
                      isReadOnly && "cursor-default bg-muted/20 border-border/40 text-foreground focus-visible:ring-0 focus-visible:border-border/40"
                    )}
                  />
                  {isEstimatedHoursOverLimit && (
                    <p className="text-[11px] font-medium text-destructive leading-tight">
                      {dailyLimitErrorMessage}
                    </p>
                  )}
                </div>

                <div className="space-y-1 sm:col-span-1 lg:col-span-2">
                  <Label htmlFor="task-start" className="text-sm font-medium">
                    Start Date
                  </Label>
                  <DatePicker
                    value={startDate}
                    onChange={setStartDate}
                    displayFormat="DD MMM YYYY"
                    placeholder={isReadOnly ? "Unset" : "Select date"}
                    disabled={isReadOnly}
                    className={cn("h-9 sm:h-9.5 text-xs sm:text-sm bg-background border-border", isReadOnly && "cursor-default opacity-90")}
                  />
                </div>

                <div className="space-y-1 sm:col-span-1 lg:col-span-2">
                  <Label htmlFor="task-due" className="text-sm font-medium">
                    Due Date
                  </Label>
                  <DatePicker
                    value={dueDate}
                    onChange={setDueDate}
                    placeholder={isReadOnly ? "Unset" : "Select date"}
                    disabled={isReadOnly}
                    className={cn("h-9 sm:h-9.5 text-xs sm:text-sm bg-background border-border", isReadOnly && "cursor-default opacity-90")}
                  />
                </div>

                <div className="space-y-1 sm:col-span-2 lg:col-span-6">
                  <div className="flex items-center gap-1.5 text-sm font-medium text-foreground h-5">
                    <User className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>Assign Members</span>
                    {selectedAssignees.length > 0 && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-foreground text-background font-bold lowercase">
                        {selectedAssignees.length}
                      </span>
                    )}
                  </div>
                  <TaskAssigneeSelector
                    hideLabel
                    compact
                    employees={isReadOnly ? employees : projectEmployees}
                    selectedAssignees={selectedAssignees}
                    onChange={setSelectedAssignees}
                    memberAvailability={memberAvailability}
                    onBlockedSelect={(emp, info) => {
                      const msg = `${emp.name} only has ${formatRemainingHoursBadge(info.remainingHours)} on this date (cannot assign ${parsedEstimatedHours}h).`
                      setBlockedAssigneeMsg(msg)
                      toast.error(msg)
                    }}
                    disabled={isReadOnly || !projectId}
                    placeholder={
                      !projectId
                        ? 'Select a project first'
                        : loadingProjectMembers
                          ? 'Loading project members...'
                          : 'No members in this project'
                    }
                    taskAssigneesFallback={taskToEdit?.assignees}
                  />
                  {assigneeLimitWarning && (
                    <p className="text-[11px] font-medium text-destructive leading-tight">
                      {assigneeLimitWarning}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: EXECUTION CHECKLIST (REQUIRED) */}
          {currentStep === 2 && (
            <div className="flex-1 flex flex-col min-h-0 px-5 sm:px-6 py-3 sm:py-3.5 space-y-2.5 sm:space-y-3 overflow-hidden">
              {/* Context bar showing task and project */}
              <div className="flex items-center justify-between p-2.5 sm:p-3 rounded-lg border border-border/60 bg-secondary/30 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-2 h-2 rounded-full bg-primary shrink-0" />
                  <span className="text-xs text-muted-foreground shrink-0">Task:</span>
                  <span className="text-xs font-semibold text-foreground truncate max-w-[280px] sm:max-w-[420px]">
                    {title || 'Untitled Task'}
                  </span>
                  {selectedProjectName && (
                    <>
                      <span className="text-muted-foreground/40 text-xs">•</span>
                      <span className="text-xs text-muted-foreground truncate">{selectedProjectName}</span>
                    </>
                  )}
                </div>
                {priority && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary border border-border/50 text-foreground font-medium shrink-0">
                    {priorityLabels[priority]}
                  </span>
                )}
              </div>

              {/* Execution Checklist Section Header */}
              <div className="flex items-center justify-between shrink-0">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <CheckSquare className="h-4 w-4 text-primary" />
                    <span>Execution Checklist</span>
                    {!isReadOnly && <span className="text-destructive font-bold">*</span>}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {isReadOnly
                      ? "Review execution milestones and checklist status for this task."
                      : "Define required execution milestones and steps. At least one checklist item is required."}
                  </p>
                </div>
                {checklist.length > 0 && (
                  <span className="text-[11px] text-muted-foreground font-mono bg-secondary/60 px-2.5 py-1 rounded-md border border-border/50">
                    {checklist.filter((c) => c.is_completed).length}/{checklist.length} completed
                  </span>
                )}
              </div>

              {/* Progress bar */}
              {checklist.length > 0 && (
                <div className="w-full bg-secondary/60 rounded-full h-1.5 overflow-hidden shrink-0">
                  <div
                    className="bg-foreground h-1.5 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        (checklist.filter((c) => c.is_completed).length / checklist.length) * 100
                      )}%`,
                    }}
                  />
                </div>
              )}

              {/* Input Row for adding items (only when editable) */}
              {!isReadOnly && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  <Input
                    type="text"
                    placeholder="Add a required checklist item + Enter..."
                    value={newChecklistText}
                    onChange={(e) => setNewChecklistText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        e.stopPropagation()
                        handleAddChecklistItem()
                      }
                    }}
                    className="h-9 sm:h-9.5 text-xs sm:text-sm bg-background border-border/80 rounded-md focus:border-foreground/50 text-foreground placeholder:text-muted-foreground flex-1 min-w-0"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="w-full sm:w-[150px]">
                      <DatePicker
                        value={newChecklistDate}
                        onChange={setNewChecklistDate}
                        placeholder="Due date (opt)"
                        displayFormat="DD MMM YYYY"
                        className="h-9 sm:h-9.5 text-xs bg-background border-border/80 rounded-md"
                        isClearable
                      />
                    </div>
                    <Button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        handleAddChecklistItem()
                      }}
                      className="h-9 sm:h-9.5 px-4 rounded-md bg-secondary/80 hover:bg-secondary text-foreground font-semibold text-xs border border-border/60 shrink-0 cursor-pointer flex items-center gap-1.5"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </Button>
                  </div>
                </div>
              )}

              {/* Checklist Items List or Empty State */}
              {checklist.length === 0 ? (
                <div className="flex flex-col items-center justify-center flex-1 min-h-0 py-6 px-4 text-center border border-dashed border-border/70 rounded-lg bg-muted/10">
                  <CheckSquare className="h-8 w-8 text-muted-foreground/40 mb-2" />
                  <p className="text-sm font-medium text-foreground">No execution checklist items yet</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                    {isReadOnly
                      ? "No checklist items have been configured for this task."
                      : "Execution checklist is required. Add at least one milestone or action item using the field above to continue."}
                  </p>
                </div>
              ) : (
                <div className="flex-1 min-h-0 max-h-[155px] sm:max-h-[165px] overflow-y-auto visible-scrollbar custom-scrollbar pr-1.5 space-y-1.5">
                  {checklist.map((item) => {
                    const isEditingThis = editingChecklistId === item.id
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "flex items-center justify-between gap-3 p-2.5 rounded-lg border bg-background/50 transition-colors group",
                          item.is_completed ? "border-border/40 bg-muted/20" : "border-border/70 hover:border-border"
                        )}
                      >
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleToggleChecklist(item.id, item.is_completed)}
                            className={cn(
                              "w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 transition-colors cursor-pointer",
                              item.is_completed
                                ? "bg-foreground border-foreground text-background"
                                : "border-muted-foreground/50 hover:border-foreground text-foreground"
                            )}
                            aria-label={item.is_completed ? "Mark incomplete" : "Mark complete"}
                          >
                            {item.is_completed && <Check className="h-3 w-3 stroke-[3]" />}
                          </button>

                          {isEditingThis ? (
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 min-w-0">
                              <input
                                type="text"
                                value={editingChecklistText}
                                onChange={(e) => setEditingChecklistText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault()
                                    saveEditChecklistItem(item.id)
                                  } else if (e.key === 'Escape') {
                                    setEditingChecklistId(null)
                                  }
                                }}
                                autoFocus
                                className="flex-1 min-w-0 bg-background px-2.5 py-1 text-xs rounded-md border border-foreground/50 text-foreground outline-none"
                              />
                              <div className="w-full sm:w-[130px] shrink-0">
                                <DatePicker
                                  value={editingChecklistDate}
                                  onChange={setEditingChecklistDate}
                                  placeholder="Due date"
                                  displayFormat="DD MMM YYYY"
                                  className="h-7 text-xs bg-background border-border/80 rounded-md"
                                  isClearable
                                />
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <Button
                                  type="button"
                                  size="xs"
                                  onClick={() => saveEditChecklistItem(item.id)}
                                  className="h-7 px-2.5 text-xs rounded-md bg-primary text-primary-foreground font-medium hover:bg-primary/90 cursor-pointer"
                                >
                                  Save
                                </Button>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => setEditingChecklistId(null)}
                                  className="h-7 px-2 text-xs rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <span
                                onClick={() => {
                                  if (!isReadOnly) {
                                    startEditChecklistItem(item.id, item.title, item.due_date)
                                  }
                                }}
                                className={cn(
                                  "text-xs truncate select-none",
                                  !isReadOnly && "cursor-pointer",
                                  item.is_completed ? "line-through text-muted-foreground" : "text-foreground font-medium"
                                )}
                                title={!isReadOnly ? "Click to edit item" : undefined}
                              >
                                {item.title}
                              </span>
                              {item.due_date && (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md border font-medium shrink-0",
                                    item.is_completed
                                      ? "text-muted-foreground border-border/40 bg-muted/20"
                                      : "text-foreground/80 border-border/70 bg-secondary/50"
                                  )}
                                >
                                  <Calendar className="h-3 w-3 text-muted-foreground" />
                                  {formatDateReadable(item.due_date)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {!isReadOnly && !isEditingThis && (
                          <div className="flex items-center gap-1 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => startEditChecklistItem(item.id, item.title, item.due_date)}
                              className="p-1 rounded-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                              title="Edit item"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteChecklistItem(item.id)}
                              className="p-1 rounded-sm text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                              title="Delete item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Modal Footer Controls */}
          {isReadOnly ? (
            currentStep === 1 ? (
              <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-5 sm:px-6 py-2.5 sm:py-3 border-t border-border/40 bg-card shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  className="w-full sm:w-auto px-5 h-9 text-sm bg-transparent text-foreground border-border hover:bg-secondary/50 rounded-md cursor-pointer"
                >
                  Close
                </Button>
                <Button
                  type="button"
                  onClick={handleNextStep}
                  className="w-full sm:w-auto px-5 h-9 text-sm bg-foreground text-background hover:bg-foreground/90 rounded-md font-medium cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <span>Next</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-5 sm:px-6 py-2.5 sm:py-3 border-t border-border/40 bg-card shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handlePrevStep}
                  className="w-full sm:w-auto px-5 h-9 text-sm bg-transparent text-foreground border-border hover:bg-secondary/50 rounded-md cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back</span>
                </Button>
                <Button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto px-5 h-9 text-sm bg-foreground text-background hover:bg-foreground/90 rounded-md font-medium cursor-pointer flex items-center justify-center"
                >
                  Close
                </Button>
              </div>
            )
          ) : currentStep === 1 ? (
            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-5 sm:px-6 py-2.5 sm:py-3 border-t border-border/40 bg-card shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={handleCancelEdit}
                disabled={loading}
                className="w-full sm:w-auto px-5 h-9 text-sm bg-transparent text-foreground border-border hover:bg-secondary/50 rounded-md cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleNextStep}
                disabled={loading}
                className="w-full sm:w-auto px-5 h-9 text-sm bg-foreground text-background hover:bg-foreground/90 rounded-md font-medium cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Next</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-5 sm:px-6 py-2.5 sm:py-3 border-t border-border/40 bg-card shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={handlePrevStep}
                disabled={loading}
                className="w-full sm:w-auto px-5 h-9 text-sm bg-transparent text-foreground border-border hover:bg-secondary/50 rounded-md cursor-pointer flex items-center justify-center gap-1.5"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </Button>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCancelEdit}
                  disabled={loading}
                  className="w-full sm:w-auto px-4 h-9 text-sm bg-transparent text-foreground border-border hover:bg-secondary/50 rounded-md cursor-pointer hidden sm:inline-flex"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full sm:w-auto sm:min-w-[140px] px-5 h-9 text-sm bg-foreground text-background hover:bg-foreground/90 rounded-md font-medium cursor-pointer flex items-center justify-center"
                >
                  {loading && <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" />}
                  <span>{isEditing ? 'Save Changes' : 'Create Task'}</span>
                </Button>
              </div>
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  )
}
