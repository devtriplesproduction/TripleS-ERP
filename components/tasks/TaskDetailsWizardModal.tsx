'use client'

import { Task } from '@/types/project-management'
import { AssignableEmployee } from '@/lib/actions/team'
import { TaskFormModal } from './TaskFormModal'

interface TaskDetailsWizardModalProps {
  task: Task | null
  isOpen: boolean
  onClose: () => void
  onSuccess: (task?: Task) => void
  projects: Array<{ id: string; name: string }>
  employees: AssignableEmployee[]
  canManage?: boolean
  defaultProjectId?: string
}

/**
 * Shared read-only-first Task Details / Edit Wizard popup reused across
 * Admin Dashboard, HOD Dashboard, Project pages, Kanban, My Tasks, and Developer Management.
 */
export function TaskDetailsWizardModal({
  task,
  isOpen,
  onClose,
  onSuccess,
  projects,
  employees,
  canManage = false,
  defaultProjectId,
}: TaskDetailsWizardModalProps) {
  if (!isOpen || !task) return null

  return (
    <TaskFormModal
      isOpen={isOpen}
      onClose={onClose}
      onSuccess={onSuccess}
      projects={projects}
      employees={employees}
      defaultProjectId={defaultProjectId ?? task.project_id}
      taskToEdit={task}
      initialReadOnly={true}
      canManage={canManage}
    />
  )
}
