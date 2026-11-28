'use client'

import { useState, useEffect, useMemo } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Dropdown } from '@/components/ui/Dropdown'
import { Users, Loader2, X } from 'lucide-react'
import { TaskAssigneeSelector } from '@/components/tasks/TaskAssigneeSelector'
import { AssignableEmployee } from '@/lib/actions/team'
import { assignProjectMembersAction } from '@/lib/actions/projects'
import { filterEmployeesForUser } from '@/config/departments'
import { ProjectMember } from '@/types/project-management'
import { toast } from 'sonner'

interface EditProjectMembersModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (updatedMembers?: ProjectMember[]) => void
  projectId: string
  projectName: string
  projectIdDisplay: string
  currentMembers?: ProjectMember[]
  currentManagerId?: string | null
  currentUserRole?: string | null
  isCurrentUserHod?: boolean
  currentUserDepartment?: string | null
  employees: AssignableEmployee[]
}

export function EditProjectMembersModal({
  isOpen,
  onClose,
  onSuccess,
  projectId,
  projectName,
  projectIdDisplay,
  currentMembers = [],
  currentManagerId,
  currentUserRole,
  isCurrentUserHod,
  currentUserDepartment,
  employees,
}: EditProjectMembersModalProps) {
  const allowedEmployees = useMemo(
    () =>
      filterEmployeesForUser(employees || [], {
        role: currentUserRole,
        is_hod: isCurrentUserHod,
        department: currentUserDepartment,
      }),
    [employees, currentUserRole, isCurrentUserHod, currentUserDepartment]
  )
  const roleLower = (currentUserRole || '').toLowerCase()
  const canChangeManager =
    roleLower === 'admin' ||
    roleLower === 'super admin' ||
    roleLower === 'super_admin' ||
    roleLower === 'hr' ||
    !!isCurrentUserHod ||
    !currentUserRole

  const [selectedMembers, setSelectedMembers] = useState<string[]>(() => {
    const base = currentMembers.map((m) => m.user_id)
    if (currentManagerId && !base.includes(currentManagerId)) base.unshift(currentManagerId)
    return base
  })
  const [managerId, setManagerId] = useState<string>(currentManagerId || '')
  const [managerRemovedNotice, setManagerRemovedNotice] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen) {
      const initialMembers = currentMembers.map((m) => m.user_id)
      if (currentManagerId && !initialMembers.includes(currentManagerId)) {
        initialMembers.unshift(currentManagerId)
      }
      setSelectedMembers(initialMembers)
      setManagerId(currentManagerId || (initialMembers.length === 1 ? initialMembers[0] : ''))
      setManagerRemovedNotice(false)
      setErrorMsg(null)
    }
  }, [isOpen, currentMembers, currentManagerId])

  const handleMembersChange = (nextMembers: string[]) => {
    setSelectedMembers(nextMembers)
    if (nextMembers.length === 1) {
      setManagerId(nextMembers[0])
      setManagerRemovedNotice(false)
    } else if (nextMembers.length === 0) {
      if (managerId) {
        setManagerRemovedNotice(true)
        toast.error('Manager removed from members. Please pick another.')
      }
      setManagerId('')
    } else if (managerId && !nextMembers.includes(managerId)) {
      setManagerId('')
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
      const fallback = currentMembers.find((m) => m.user_id === uid)
      const fallbackName = fallback?.profile
        ? `${fallback.profile.first_name || ''} ${fallback.profile.last_name || ''}`.trim()
        : 'Team Member'
      return {
        value: uid,
        label: fallbackName || 'Team Member',
      }
    })
  }, [selectedMembers, allowedEmployees, currentMembers])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (selectedMembers.length === 0) {
      toast.error('Please select at least one Project Member.')
      return
    }
    if (!managerId || !selectedMembers.includes(managerId)) {
      toast.error('Please select a Project Manager from the project members.')
      return
    }

    setSaving(true)

    try {
      const res = await assignProjectMembersAction(projectId, selectedMembers, managerId || null)
      if (!res.success) {
        const err = res.error || 'Failed to update project members.'
        setErrorMsg(err)
        toast.error(err)
      } else {
        toast.success('Project members updated successfully.')
        onSuccess(res.data)
        onClose()
      }
    } catch (err: any) {
      const msg = err.message || 'An unexpected error occurred.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="!max-w-[620px] w-[95vw] sm:w-[90vw] flex flex-col gap-0 bg-card border-border text-foreground p-0 overflow-hidden shadow-2xl rounded-2xl"
      >
        <DialogHeader className="px-5 sm:px-6 py-4 bg-card border-b border-border/50 shrink-0 pr-5 sm:pr-6">
          <div className="flex items-center justify-between gap-3 w-full">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center shrink-0 border border-border">
                <Users className="h-4 w-4 text-foreground" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg font-bold truncate">
                  Assign Project Members
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground font-mono truncate">
                  {projectIdDisplay} • {projectName}
                </DialogDescription>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              disabled={saving}
              aria-label="Close dialog"
              className="h-8 w-8 shrink-0 rounded-md bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border/40"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        <form onSubmit={handleSave} className="flex flex-col">
          <div className="px-5 sm:px-6 pt-5 pb-4 space-y-4 overflow-y-auto">
            <div className="space-y-1.5">
              <TaskAssigneeSelector
                employees={allowedEmployees}
                selectedAssignees={selectedMembers}
                onChange={handleMembersChange}
                managerId={managerId}
                label="PROJECT MEMBERS"
                placeholder="No project members assigned"
                searchPlaceholder="Search employees by name, role, department..."
                membersFallback={currentMembers}
                disabled={saving}
              />
            </div>

            <Dropdown
              id="edit-members-manager"
              label="Project Manager"
              required
              placeholder={selectedMembers.length === 0 ? 'Select project members first' : 'Select project manager'}
              value={managerId}
              onChange={(val) => {
                setManagerId(val)
                setManagerRemovedNotice(false)
              }}
              options={managerOptions}
              disabled={saving || !canChangeManager || managerOptions.length === 0}
              buttonClassName={
                managerRemovedNotice
                  ? 'bg-background border-destructive focus-visible:border-destructive w-full'
                  : 'bg-background border-border w-full'
              }
            />

            <div className="bg-secondary/30 border border-border/50 rounded-xl p-3 text-[11px] text-muted-foreground leading-relaxed">
              Assigned project members receive access to collaborate on this project. Task assignments remain separate.
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 px-5 sm:px-6 pt-1 pb-5 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
              className="w-full sm:w-auto px-4 h-9 text-xs border-border hover:bg-secondary cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto px-5 h-9 text-xs bg-foreground text-background hover:bg-foreground/90 font-medium cursor-pointer"
            >
              {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Save Members
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
