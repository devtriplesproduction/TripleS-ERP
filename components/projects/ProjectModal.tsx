'use client'

import { useState, useEffect, useMemo } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Dropdown } from '@/components/ui/Dropdown'
import {
  Project,
  ProjectPriority,
  Client,
} from '@/types/project-management'
import { createProjectAction, updateProjectAction, toggleProjectFreezeAction } from '@/lib/actions/projects'
import { AssignableEmployee } from '@/lib/actions/team'
import { getDraft, saveDraft, clearDraft } from '@/lib/utils/draft-storage'
import {
  CONTENT_SERVICES,
  DEVELOPMENT_SERVICE_GROUPS,
  splitServicesByDepartment,
  deriveDepartmentFromServices,
  getAllowedDepartmentsForServices,
  pruneMembersForSelectedServices,
} from '@/lib/constants/project-services'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { ClientModal } from '@/components/clients/ClientModal'
import { toast } from 'sonner'
import {
  Loader2,
  User,
  X,
  Lock,
  Unlock,
  Plus,
} from 'lucide-react'
import { DatePicker } from '@/components/ui/date-picker'
import { TaskAssigneeSelector } from '@/components/tasks/TaskAssigneeSelector'
import { filterEmployeesForUser, filterEmployeesByDepartments } from '@/config/departments'
import { cn } from '@/lib/utils'
import { getTodayIST } from '@/lib/utils/date'

interface ProjectModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  clients: Client[]
  employees: AssignableEmployee[]
  projectToEdit?: Project | null
  currentUserId?: string
  currentUserRole?: string | null
  isCurrentUserHod?: boolean
  currentUserDepartment?: string | null
}

const PRIORITY_OPTIONS: ProjectPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']

interface ProjectDraftData {
  name: string
  clientId: string
  description: string
  startDate: string
  deadline: string
  priority: ProjectPriority
  contentServices: string[]
  developmentServices: string[]
  projectManagerId?: string | null
  selectedMembers: string[]
  objective: string
  notes: string
}

export function ProjectModal({
  isOpen,
  onClose,
  onSuccess,
  clients = [],
  employees = [],
  projectToEdit,
  currentUserId,
  currentUserRole,
  isCurrentUserHod,
  currentUserDepartment,
}: ProjectModalProps) {
  const isEditing = !!projectToEdit
  const draftKey = isEditing && projectToEdit
    ? `triples_draft_project_edit_${projectToEdit.id}`
    : 'triples_draft_project_create'

  const roleLower = (currentUserRole || '').toLowerCase()
  const isAdmin =
    roleLower === 'admin' ||
    roleLower === 'super admin' ||
    roleLower === 'super_admin'
  const deptLower = (currentUserDepartment || '').trim().toLowerCase()
  const showContentServices = isAdmin || deptLower === 'content' || (!isAdmin && deptLower !== 'development')
  const showDevelopmentServices = isAdmin || deptLower === 'development' || (!isAdmin && deptLower !== 'content')

  const allowedEmployees = useMemo(
    () =>
      filterEmployeesForUser(employees || [], {
        role: currentUserRole,
        is_hod: isCurrentUserHod,
        department: currentUserDepartment,
      }),
    [employees, currentUserRole, isCurrentUserHod, currentUserDepartment]
  )

  const initialSplit = splitServicesByDepartment(projectToEdit?.services || [])

  const [name, setName] = useState(projectToEdit?.name || '')
  const [clientId, setClientId] = useState(projectToEdit?.client_id || '')
  const [description, setDescription] = useState(projectToEdit?.description || '')
  const [startDate, setStartDate] = useState(projectToEdit?.start_date || (isEditing ? '' : getTodayIST()))
  const [deadline, setDeadline] = useState(projectToEdit?.deadline || '')
  const [priority, setPriority] = useState<ProjectPriority>(projectToEdit?.priority || 'MEDIUM')
  const [contentServices, setContentServices] = useState<string[]>(initialSplit.contentServices)
  const [developmentServices, setDevelopmentServices] = useState<string[]>(initialSplit.developmentServices)

  const canChangeManager =
    isAdmin ||
    roleLower === 'hr' ||
    !!isCurrentUserHod ||
    !currentUserRole

  const [projectManagerId, setProjectManagerId] = useState(
    projectToEdit?.managerId ?? projectToEdit?.project_manager_id ?? ''
  )
  const [managerRemovedNotice, setManagerRemovedNotice] = useState(false)
  const [isFreezeConfirmOpen, setIsFreezeConfirmOpen] = useState(false)
  const [isFreezing, setIsFreezing] = useState(false)
  const [isClientModalOpen, setIsClientModalOpen] = useState(false)
  const [clientList, setClientList] = useState<Client[]>(clients)
  const [servicesError, setServicesError] = useState(false)

  useEffect(() => {
    setClientList(clients)
  }, [clients])

  const [selectedMembers, setSelectedMembers] = useState<string[]>(() => {
    const base = (projectToEdit?.members || []).map((m) => m.user_id)
    const mgr = projectToEdit?.managerId ?? projectToEdit?.project_manager_id
    if (mgr && !base.includes(mgr)) base.unshift(mgr)
    return base
  })
  const [objective, setObjective] = useState(projectToEdit?.objective || '')
  const [notes, setNotes] = useState(projectToEdit?.notes || '')

  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false)

  // Initialize or restore draft when modal opens
  useEffect(() => {
    if (isOpen) {
      const split = splitServicesByDepartment(projectToEdit?.services || [])
      const draft = getDraft<ProjectDraftData>(draftKey)
      if (draft) {
        setName(draft.name ?? (projectToEdit?.name || ''))
        setClientId(draft.clientId ?? (projectToEdit?.client_id || ''))
        setDescription(draft.description ?? (projectToEdit?.description || ''))
        setStartDate(draft.startDate ?? (projectToEdit?.start_date || (isEditing ? '' : getTodayIST())))
        setDeadline(draft.deadline ?? (projectToEdit?.deadline || ''))
        setPriority(draft.priority ?? (projectToEdit?.priority || 'MEDIUM'))
        const nextContent = draft.contentServices ?? split.contentServices
        const nextDev = draft.developmentServices ?? split.developmentServices
        setContentServices(nextContent)
        setDevelopmentServices(nextDev)
        const baseFallbackMembers = (() => {
          const base = (projectToEdit?.members || []).map((m) => m.user_id)
          const mgr = projectToEdit?.managerId ?? projectToEdit?.project_manager_id
          if (mgr && !base.includes(mgr)) base.unshift(mgr)
          return base
        })()
        const rawDraftMembers = draft.selectedMembers ?? baseFallbackMembers
        const serviceDeptsForDraft = isAdmin
          ? getAllowedDepartmentsForServices(Array.from(new Set([...nextContent, ...nextDev])))
          : null
        const eligibleForDraft = isAdmin
          ? filterEmployeesByDepartments(allowedEmployees, serviceDeptsForDraft || [])
          : allowedEmployees
        const allowedIdSet = new Set(eligibleForDraft.map((e) => e.id))
        const sanitizedDraftMembers =
          !isEditing && employees.length > 0
            ? rawDraftMembers.filter((id) => allowedIdSet.has(id))
            : rawDraftMembers
        const rawDraftManager =
          draft.projectManagerId ?? (projectToEdit?.managerId ?? projectToEdit?.project_manager_id ?? '')
        const sanitizedDraftManager =
          !isEditing && employees.length > 0 && rawDraftManager && !allowedIdSet.has(rawDraftManager)
            ? (sanitizedDraftMembers.length === 1 ? sanitizedDraftMembers[0] : '')
            : rawDraftManager
        setProjectManagerId(sanitizedDraftManager)
        setSelectedMembers(sanitizedDraftMembers)
        setManagerRemovedNotice(false)
        setObjective(draft.objective ?? (projectToEdit?.objective || ''))
        setNotes(draft.notes ?? (projectToEdit?.notes || ''))
        setHasRestoredDraft(true)
      } else {
        setName(projectToEdit?.name || '')
        setClientId(projectToEdit?.client_id || '')
        setDescription(projectToEdit?.description || '')
        setStartDate(projectToEdit?.start_date || (isEditing ? '' : getTodayIST()))
        setDeadline(projectToEdit?.deadline || '')
        setPriority(projectToEdit?.priority || 'MEDIUM')
        setContentServices(split.contentServices)
        setDevelopmentServices(split.developmentServices)
        const initialMembers = (projectToEdit?.members || []).map((m) => m.user_id)
        const initialMgr = projectToEdit?.managerId ?? projectToEdit?.project_manager_id ?? ''
        if (initialMgr && !initialMembers.includes(initialMgr)) initialMembers.unshift(initialMgr)
        setProjectManagerId(initialMgr || (initialMembers.length === 1 ? initialMembers[0] : ''))
        setSelectedMembers(initialMembers)
        setManagerRemovedNotice(false)
        setObjective(projectToEdit?.objective || '')
        setNotes(projectToEdit?.notes || '')
        setHasRestoredDraft(false)
      }
      setErrorMsg(null)
    }
  }, [isOpen, projectToEdit, currentUserDepartment, currentUserId, employees, allowedEmployees, draftKey])

  // Automatically save draft as user types/edits so accidental clicks outside preserve progress
  useEffect(() => {
    if (!isOpen) return

    const origSplit = splitServicesByDepartment(projectToEdit?.services || [])
    const hasContent = isEditing
      ? (
        name !== (projectToEdit?.name || '') ||
        clientId !== (projectToEdit?.client_id || '') ||
        description !== (projectToEdit?.description || '') ||
        startDate !== (projectToEdit?.start_date || '') ||
        deadline !== (projectToEdit?.deadline || '') ||
        priority !== (projectToEdit?.priority || 'MEDIUM') ||
        JSON.stringify(contentServices) !== JSON.stringify(origSplit.contentServices) ||
        JSON.stringify(developmentServices) !== JSON.stringify(origSplit.developmentServices) ||
        projectManagerId !== (projectToEdit?.project_manager_id || '') ||
        objective !== (projectToEdit?.objective || '') ||
        notes !== (projectToEdit?.notes || '')
      )
      : Boolean(name.trim() || description.trim() || objective.trim() || notes.trim() || clientId || (startDate && startDate !== getTodayIST()) || deadline || contentServices.length > 0 || developmentServices.length > 0)

    if (hasContent) {
      saveDraft<ProjectDraftData>(draftKey, {
        name,
        clientId,
        description,
        startDate,
        deadline,
        priority,
        contentServices,
        developmentServices,
        projectManagerId: projectManagerId || '',
        selectedMembers,
        objective,
        notes,
      })
    }
  }, [
    isOpen,
    isEditing,
    draftKey,
    name,
    clientId,
    description,
    startDate,
    deadline,
    priority,
    contentServices,
    developmentServices,
    projectManagerId,
    selectedMembers,
    objective,
    notes,
    projectToEdit,
  ])

  const handleDiscardDraft = () => {
    clearDraft(draftKey)
    const split = splitServicesByDepartment(projectToEdit?.services || [])
    setName(projectToEdit?.name || '')
    setClientId(projectToEdit?.client_id || '')
    setDescription(projectToEdit?.description || '')
    setStartDate(projectToEdit?.start_date || '')
    setDeadline(projectToEdit?.deadline || '')
    setPriority(projectToEdit?.priority || 'MEDIUM')
    setContentServices(split.contentServices)
    setDevelopmentServices(split.developmentServices)
    const initialMembers = (projectToEdit?.members || []).map((m) => m.user_id)
    const initialMgr = projectToEdit?.managerId ?? projectToEdit?.project_manager_id ?? ''
    if (initialMgr && !initialMembers.includes(initialMgr)) initialMembers.unshift(initialMgr)
    setProjectManagerId(initialMgr || (initialMembers.length === 1 ? initialMembers[0] : ''))
    setSelectedMembers(initialMembers)
    setManagerRemovedNotice(false)
    setObjective(projectToEdit?.objective || '')
    setNotes(projectToEdit?.notes || '')
    setHasRestoredDraft(false)
    toast.info('Draft discarded')
  }

  const handleMembersChange = (nextMembers: string[]) => {
    setSelectedMembers(nextMembers)
    if (nextMembers.length === 1) {
      setProjectManagerId(nextMembers[0])
      setManagerRemovedNotice(false)
    } else if (nextMembers.length === 0) {
      if (projectManagerId) {
        setManagerRemovedNotice(true)
        toast.error('Manager removed from members. Please pick another.')
      }
      setProjectManagerId('')
    } else if (projectManagerId && !nextMembers.includes(projectManagerId)) {
      setProjectManagerId('')
      setManagerRemovedNotice(true)
      toast.error('Manager removed from members. Please pick another.')
    } else {
      setManagerRemovedNotice(false)
    }
  }

  const managerOptions = useMemo(() => {
    return selectedMembers.map((uid) => {
      const emp = allowedEmployees.find((e) => e.id === uid)
      if (emp) {
        return {
          value: emp.id,
          label: `${emp.name}${emp.designation ? ` (${emp.designation})` : ''}`,
        }
      }
      const fallback = isEditing ? (projectToEdit?.members || []).find((m) => m.user_id === uid) : undefined
      const fallbackName = fallback?.profile
        ? `${fallback.profile.first_name || ''} ${fallback.profile.last_name || ''}`.trim()
        : 'Team Member'
      return {
        value: uid,
        label: fallbackName || 'Team Member',
      }
    })
  }, [selectedMembers, allowedEmployees, isEditing, projectToEdit?.members])

  const selectedServices = useMemo(() => {
    const combined: string[] = []
    if (showContentServices) combined.push(...contentServices)
    if (showDevelopmentServices) combined.push(...developmentServices)
    return Array.from(new Set(combined))
  }, [showContentServices, showDevelopmentServices, contentServices, developmentServices])

  const allowedServiceDepartments = useMemo(
    () => (isAdmin ? getAllowedDepartmentsForServices(selectedServices) : []),
    [isAdmin, selectedServices]
  )

  const pickerEmployees = useMemo(() => {
    if (!isAdmin) return allowedEmployees
    if (allowedServiceDepartments.length === 0) return []
    return filterEmployeesByDepartments(allowedEmployees, allowedServiceDepartments)
  }, [isAdmin, allowedEmployees, allowedServiceDepartments])

  const isAdminMissingServices = isAdmin && selectedServices.length === 0

  const handleServiceSelectionChange = (nextContent: string[], nextDev: string[]) => {
    setContentServices(nextContent)
    setDevelopmentServices(nextDev)
    if (nextContent.length > 0 || nextDev.length > 0) {
      setServicesError(false)
    }

    if (!isAdmin) return

    const combined: string[] = []
    if (showContentServices) combined.push(...nextContent)
    if (showDevelopmentServices) combined.push(...nextDev)
    const {
      retainedMembers,
      removedCount,
      nextProjectManagerId,
    } = pruneMembersForSelectedServices(
      selectedMembers,
      projectManagerId,
      allowedEmployees,
      Array.from(new Set(combined))
    )

    if (removedCount > 0) {
      setSelectedMembers(retainedMembers)
      setProjectManagerId(nextProjectManagerId)
      setManagerRemovedNotice(false)
      toast.info('Removed members not in the selected department.')
    }
  }

  // Form validation
  const validateForm = () => {
    if (!name.trim()) {
      toast.error('Project Name is required.')
      return false
    }
    if (!clientId) {
      toast.error('Please select an existing Client.')
      return false
    }
    if (selectedServices.length === 0) {
      setServicesError(true)
      toast.error('Select at least one service')
      return false
    }
    setServicesError(false)
    if (selectedMembers.length === 0) {
      toast.error('Please select at least one Project Member.')
      return false
    }
    if (!projectManagerId || !selectedMembers.includes(projectManagerId)) {
      toast.error('Please select a Project Manager from the project members.')
      return false
    }
    setErrorMsg(null)
    return true
  }

  const handleToggleFreeze = async () => {
    if (!projectToEdit) return
    setIsFreezing(true)
    try {
      const nextFrozen = !projectToEdit.is_frozen
      const res = await toggleProjectFreezeAction(projectToEdit.id, nextFrozen)
      if (!res.success) {
        toast.error(res.error || 'Failed to update project freeze state.')
      } else {
        toast.success(nextFrozen ? 'Project frozen successfully.' : 'Project unfrozen successfully.')
        setIsFreezeConfirmOpen(false)
        onSuccess()
        onClose()
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update project freeze state.')
    } finally {
      setIsFreezing(false)
    }
  }

  const handleSubmit = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    setErrorMsg(null)

    if (!validateForm()) {
      return
    }

    setLoading(true)

    const derivedDepartment = deriveDepartmentFromServices(selectedServices, currentUserDepartment)

    try {
      if (isEditing && projectToEdit) {
        const res = await updateProjectAction({
          id: projectToEdit.id,
          name: name.trim(),
          client_id: clientId,
          description: description.trim() || null,
          start_date: startDate || null,
          deadline: deadline || null,
          priority,
          department: derivedDepartment,
          services: selectedServices,
          managerId: projectManagerId || null,
          project_manager_id: projectManagerId || null,
          team_members: selectedMembers,
          objective: objective.trim() || null,
          notes: notes.trim() || null,
        })

        if (!res.success) {
          setErrorMsg(res.error || 'Failed to update project.')
          toast.error(res.error || 'Failed to update project.')
        } else {
          clearDraft(draftKey)
          setHasRestoredDraft(false)
          if (res.warnings && res.warnings.length > 0) {
            toast.warning(res.warnings.join(' '))
          }
          toast.success('Project updated successfully.')
          onSuccess()
          onClose()
        }
      } else {
        const res = await createProjectAction({
          name: name.trim(),
          client_id: clientId,
          description: description.trim() || null,
          start_date: startDate || null,
          deadline: deadline || null,
          status: 'PLANNED',
          priority,
          department: derivedDepartment,
          services: selectedServices,
          managerId: projectManagerId || null,
          project_manager_id: projectManagerId || null,
          team_members: selectedMembers,
          objective: objective.trim() || null,
          notes: notes.trim() || null,
        })

        if (!res.success) {
          setErrorMsg(res.error || 'Failed to create project.')
          toast.error(res.error || 'Failed to create project.')
        } else {
          clearDraft(draftKey)
          setHasRestoredDraft(false)
          toast.success('Project created successfully.')
          onSuccess()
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
    <>
      <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isClientModalOpen) onClose() }}>
        <DialogContent
          showCloseButton={false}
          className="!max-w-[960px] w-[92vw] max-h-[92dvh] flex flex-col gap-0 bg-card border-border text-foreground p-0 sm:p-0 overflow-hidden shadow-2xl"
        >
          {/* Modal Header */}
          <DialogHeader className="px-4 sm:px-6 py-3 flex flex-row items-center justify-between space-y-0 border-b border-border/40 shrink-0 bg-card pr-4 sm:pr-6">
            <div className="flex items-center gap-2 min-w-0">
              <DialogTitle className="text-base sm:text-lg font-bold tracking-tight truncate">
                {isEditing ? 'Edit Project' : 'Create New Project'}
              </DialogTitle>
              {hasRestoredDraft && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/20">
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
              {!isEditing && isAdmin && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsClientModalOpen(true)}
                  className="h-8 sm:h-9 px-2.5 sm:px-3 text-xs font-medium rounded-md flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New Client</span>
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

          {/* Project Form Content */}
          <form
            onSubmit={handleSubmit}
            onKeyDown={(e) => {
              // Prevent accidental form submission when pressing Enter in text inputs
              if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
                e.preventDefault()
              }
            }}
            className="flex flex-col flex-1 overflow-hidden min-h-0"
          >
            <div className="flex-1 overflow-y-auto custom-scrollbar px-5 sm:px-6 py-4 space-y-4">
              <div className="space-y-3.5 animate-in fade-in-50 duration-200">
                {/* Row 1: Project Name, Client & Services */}
                <div className={cn(
                  'grid grid-cols-1 gap-3.5 items-start',
                  showContentServices && showDevelopmentServices ? 'md:grid-cols-2' : 'md:grid-cols-3'
                )}>
                  <div className="space-y-1.5">
                    <Label htmlFor="proj-name" className="text-sm font-medium">
                      Project Name <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="proj-name"
                      placeholder="Project name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="bg-background border-border h-10"
                      autoFocus
                      required
                    />
                  </div>

                  <Dropdown
                    id="proj-client"
                    label="Client"
                    required
                    placeholder="Select client"
                    value={clientId}
                    onChange={setClientId}
                    options={(clientList || []).map((c) => ({
                      value: c.id,
                      label: `${c.name} (${c.location})`,
                    }))}
                    buttonClassName="bg-background border-border w-full h-10"
                  />

                  {showContentServices && !showDevelopmentServices && (
                    <Dropdown
                      id="proj-content-services"
                      label="Services"
                      required
                      multiple
                      searchable
                      searchPlaceholder="Search content services..."
                      listMaxHeightClass="max-h-[144px]"
                      placeholder="Select services"
                      values={contentServices}
                      onMultiChange={(vals) => {
                        setContentServices(vals)
                        if (vals.length > 0) setServicesError(false)
                      }}
                      options={CONTENT_SERVICES.map((s) => ({ value: s, label: s }))}
                      buttonClassName={cn(
                        'bg-background border-border w-full h-10',
                        servicesError && 'border-destructive focus-visible:border-destructive'
                      )}
                    />
                  )}

                  {showDevelopmentServices && !showContentServices && (
                    <Dropdown
                      id="proj-dev-services"
                      label="Services"
                      required
                      multiple
                      searchable
                      searchPlaceholder="Search development services..."
                      listMaxHeightClass="max-h-[144px]"
                      placeholder="Select services"
                      values={developmentServices}
                      onMultiChange={(vals) => {
                        setDevelopmentServices(vals)
                        if (vals.length > 0) setServicesError(false)
                      }}
                      groups={DEVELOPMENT_SERVICE_GROUPS.map((g) => ({
                        label: g.label,
                        options: g.options.map((o) => ({ value: o, label: o })),
                      }))}
                      buttonClassName={cn(
                        'bg-background border-border w-full h-10',
                        servicesError && 'border-destructive focus-visible:border-destructive'
                      )}
                    />
                  )}
                </div>

                {showContentServices && showDevelopmentServices && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
                    <Dropdown
                      id="proj-content-services"
                      label="Content Services"
                      multiple
                      searchable
                      searchPlaceholder="Search content services..."
                      listMaxHeightClass="max-h-[144px]"
                      placeholder="Content services"
                      values={contentServices}
                      onMultiChange={(vals) => handleServiceSelectionChange(vals, developmentServices)}
                      options={CONTENT_SERVICES.map((s) => ({ value: s, label: s }))}
                      buttonClassName={cn(
                        'bg-background border-border w-full h-10',
                        servicesError && 'border-destructive focus-visible:border-destructive'
                      )}
                    />

                    <Dropdown
                      id="proj-dev-services"
                      label="Development Services"
                      multiple
                      searchable
                      searchPlaceholder="Search development services..."
                      listMaxHeightClass="max-h-[144px]"
                      placeholder="Dev services"
                      values={developmentServices}
                      onMultiChange={(vals) => handleServiceSelectionChange(contentServices, vals)}
                      groups={DEVELOPMENT_SERVICE_GROUPS.map((g) => ({
                        label: g.label,
                        options: g.options.map((o) => ({ value: o, label: o })),
                      }))}
                      buttonClassName={cn(
                        'bg-background border-border w-full h-10',
                        servicesError && 'border-destructive focus-visible:border-destructive'
                      )}
                    />
                  </div>
                )}

                {/* Row 2: Start Date, Deadline & Priority */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 items-start">
                  <div className="space-y-1.5">
                    <Label htmlFor="proj-start" className="text-sm font-medium">
                      Start Date
                    </Label>
                    <DatePicker
                      value={startDate}
                      onChange={setStartDate}
                      displayFormat="DD MMM YYYY"
                      placeholder="Start date"
                      className="h-10 text-xs sm:text-sm bg-background border-border"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="proj-deadline" className="text-sm font-medium">
                      Target Deadline
                    </Label>
                    <DatePicker
                      value={deadline}
                      onChange={setDeadline}
                      placeholder="Deadline"
                      className="h-10 text-xs sm:text-sm bg-background border-border"
                    />
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <Dropdown
                      id="proj-priority"
                      label="Priority"
                      value={priority}
                      onChange={(val) => setPriority(val as ProjectPriority)}
                      options={PRIORITY_OPTIONS.map((pr) => ({
                        value: pr,
                        label: pr,
                      }))}
                      buttonClassName="bg-background border-border w-full"
                    />
                  </div>
                </div>

                {/* Row 3: Project Members & Project Manager */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-foreground h-5">
                      <User className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>Project Members</span>
                      {selectedMembers.length > 0 && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-foreground text-background font-bold">
                          {selectedMembers.length}
                        </span>
                      )}
                    </div>
                    <TaskAssigneeSelector
                      hideLabel
                      compact
                      employees={pickerEmployees}
                      selectedAssignees={selectedMembers}
                      onChange={handleMembersChange}
                      managerId={projectManagerId}
                      placeholder={isAdminMissingServices ? 'Select service' : 'Add members'}
                      searchPlaceholder="Search members..."
                      emptyMessage={isAdminMissingServices ? 'Select a service first' : 'No team members found.'}
                      membersFallback={projectToEdit?.members}
                      disabled={loading}
                      disableAddButton={isAdminMissingServices}
                    />
                  </div>

                  <Dropdown
                    id="proj-manager"
                    label="Project Manager"
                    required
                    placeholder={selectedMembers.length === 0 ? 'Select members' : 'Select manager'}
                    value={projectManagerId}
                    onChange={(val) => {
                      setProjectManagerId(val)
                      setManagerRemovedNotice(false)
                    }}
                    options={managerOptions}
                    disabled={loading || !canChangeManager || managerOptions.length === 0}
                    buttonClassName={cn(
                      'bg-background border-border w-full',
                      managerRemovedNotice && 'border-destructive focus-visible:border-destructive'
                    )}
                  />
                </div>

                {/* Row 4: Objective & Description / Scope Notes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div className="space-y-1.5">
                    <Label htmlFor="proj-objective" className="text-sm font-medium">
                      Project Objective
                    </Label>
                    <Textarea
                      id="proj-objective"
                      rows={3}
                      placeholder="Project objective..."
                      value={objective}
                      onChange={(e) => setObjective(e.target.value)}
                      className="w-full h-[72px] text-sm bg-background border border-border rounded-md p-2.5 resize-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="proj-desc" className="text-sm font-medium">
                      Description & Scope Notes
                    </Label>
                    <Textarea
                      id="proj-desc"
                      rows={3}
                      placeholder="Scope & notes..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full h-[72px] text-sm bg-background border border-border rounded-md p-2.5 resize-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer Controls */}
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2.5 px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border/40 bg-card shrink-0">
              {isEditing && isAdmin && (
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsFreezeConfirmOpen(true)}
                    disabled={loading || isFreezing}
                    className={cn(
                      'w-full sm:w-auto h-10 sm:h-9 px-3.5 text-xs sm:text-sm rounded-xl sm:rounded-md cursor-pointer flex items-center justify-center gap-1.5',
                      projectToEdit?.is_frozen
                        ? 'border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10'
                        : 'border-amber-500/40 text-amber-500 hover:bg-amber-500/10'
                    )}
                  >
                    {projectToEdit?.is_frozen ? (
                      <>
                        <Unlock className="h-3.5 w-3.5" />
                        <span>Unfreeze Project</span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5" />
                        <span>Freeze Project</span>
                      </>
                    )}
                  </Button>
                </div>
              )}

              <div className="grid grid-cols-2 sm:flex items-center gap-2.5 sm:ml-auto w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={loading}
                  className="w-full sm:w-auto h-11 sm:h-9 px-4 text-xs sm:text-sm bg-transparent text-foreground border-border hover:bg-secondary/50 rounded-xl sm:rounded-md cursor-pointer"
                >
                  Cancel
                </Button>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full sm:w-auto h-11 sm:h-9 px-6 text-xs sm:text-sm bg-foreground text-background hover:bg-foreground/90 rounded-xl sm:rounded-md font-medium cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                >
                  {loading && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
                  <span>{isEditing ? 'Save Changes' : 'Create Project'}</span>
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>

        {isEditing && isAdmin && projectToEdit && (
          <ConfirmModal
            isOpen={isFreezeConfirmOpen}
            onClose={() => !isFreezing && setIsFreezeConfirmOpen(false)}
            title={projectToEdit.is_frozen ? 'Unfreeze Project' : 'Freeze Project'}
            description={
              projectToEdit.is_frozen
                ? `Are you sure you want to unfreeze "${projectToEdit.name}"? Project access and editing will be restored for assigned team members and HODs.`
                : `Are you sure you want to freeze "${projectToEdit.name}"? Non-Admin users will be blocked from opening or modifying this project, its tasks, and its files.`
            }
            confirmText={projectToEdit.is_frozen ? 'Unfreeze Project' : 'Freeze Project'}
            cancelText="Cancel"
            variant={projectToEdit.is_frozen ? 'default' : 'destructive'}
            isLoading={isFreezing}
            onConfirm={handleToggleFreeze}
          />
        )}
      </Dialog>

      {!isEditing && isAdmin && isClientModalOpen && (
        <ClientModal
          isOpen={isClientModalOpen}
          onClose={() => setIsClientModalOpen(false)}
          overlayClassName="z-[70]"
          contentClassName="z-[70]"
          onSuccess={(createdClient) => {
            if (createdClient) {
              setClientList((prev) => [createdClient, ...prev.filter((c) => c.id !== createdClient.id)])
              setClientId(createdClient.id)
            }
            setIsClientModalOpen(false)
          }}
        />
      )}
    </>
  )
}
