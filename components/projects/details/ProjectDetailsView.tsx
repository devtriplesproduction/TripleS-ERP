'use client'

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  Project,
  Task,
  ProjectTeamMemberStats,
  ProjectActivity,
  Client,
} from '@/types/project-management'
import { AssignableEmployee } from '@/lib/actions/team'
import { deleteProjectAction } from '@/lib/actions/projects'
import { canViewProjectBudget, isUserAdmin } from '@/lib/permissions/project-management'
import { ProjectHeader } from './ProjectHeader'
import { ProjectOverviewTab } from './ProjectOverviewTab'
import { ProjectTeamTab } from './ProjectTeamTab'
import { ProjectFinanceTab } from './ProjectFinanceTab'
import { ProjectGanttTab } from './ProjectGanttTab'
import { ProjectActivityTab } from './ProjectActivityTab'
import { KanbanBoard } from '@/components/tasks/KanbanBoard'
import { ProjectListTab } from './ProjectListTab'
import { ProjectFilesTab } from './ProjectFilesTab'
import { ProjectTicketsTab } from '@/components/projects/tickets/ProjectTicketsTab'
import { ProjectModal } from '../ProjectModal'
import { EditProjectMembersModal } from './EditProjectMembersModal'
import { TaskFormModal } from '@/components/tasks/TaskFormModal'
import { TaskDetailsWizardModal } from '@/components/tasks/TaskDetailsWizardModal'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Button } from '@/components/ui/button'
import { Lock, ChevronLeft } from 'lucide-react'
import { toast } from 'sonner'

interface ProjectDetailsViewProps {
  project: Project
  tasks: Task[]
  teamStats: ProjectTeamMemberStats[]
  activities: ProjectActivity[]
  totalOperationalHours: number
  clients: Client[]
  employees: AssignableEmployee[]
  canEdit: boolean
  canManageTasks: boolean
  canViewBudget?: boolean
  currentUserId?: string
  currentUserRole?: string
  isCurrentUserHod?: boolean
  currentUserDepartment?: string | null
}

export function ProjectDetailsView({
  project,
  tasks,
  teamStats,
  activities,
  totalOperationalHours,
  clients,
  employees,
  canEdit,
  canManageTasks,
  canViewBudget,
  currentUserId,
  currentUserRole,
  isCurrentUserHod,
  currentUserDepartment,
}: ProjectDetailsViewProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const isAdmin = isUserAdmin({ role: currentUserRole })
  const effectiveCanViewBudget = canViewBudget ?? canViewProjectBudget({ role: currentUserRole })
  const rawInitialTab = searchParams.get('tab') || 'overview'
  const initialTab = !effectiveCanViewBudget && rawInitialTab === 'finance' ? 'overview' : rawInitialTab
  const [activeTab, setActiveTab] = useState(initialTab)

  const handleTabChange = (newTab: string) => {
    const safeTab = !effectiveCanViewBudget && newTab === 'finance' ? 'overview' : newTab
    setActiveTab(safeTab)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('tab', safeTab)
      window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''))
    }
  }

  useEffect(() => {
    const tab = searchParams.get('tab')
    const safeTab = !effectiveCanViewBudget && tab === 'finance' ? 'overview' : tab
    if (safeTab && safeTab !== activeTab) {
      setActiveTab(safeTab)
    }
  }, [searchParams, effectiveCanViewBudget])
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false)
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false)
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [isTaskDetailsOpen, setIsTaskDetailsOpen] = useState(false)
  const [taskToEdit, setTaskToEdit] = useState<Task | null>(null)
  const [projectTasks, setProjectTasks] = useState<Task[]>(tasks)
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    setProjectTasks(tasks)
  }, [tasks])

  const handleTaskSuccess = (updatedOrNewTask?: Task) => {
    if (updatedOrNewTask) {
      setProjectTasks((prev) => {
        const exists = prev.some((t) => t.id === updatedOrNewTask.id)
        if (exists) {
          return prev.map((t) => (t.id === updatedOrNewTask.id ? { ...t, ...updatedOrNewTask } : t))
        }
        return [updatedOrNewTask, ...prev]
      })
      if (selectedTask?.id === updatedOrNewTask.id) {
        setSelectedTask(updatedOrNewTask)
      }
    }
    router.refresh()
  }

  const handleModalSuccess = () => {
    router.refresh()
  }

  const handleDelete = () => {
    setIsDeleteConfirmOpen(true)
  }

  const handleConfirmDelete = async () => {
    setIsDeleting(true)
    try {
      const res = await deleteProjectAction(project.id)
      if (res.success) {
        toast.success(`Project "${project.name}" deleted successfully.`)
        setIsDeleteConfirmOpen(false)
        router.push('/projects')
        router.refresh()
      } else {
        toast.error(res.error || 'Failed to delete project.')
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete project.')
    } finally {
      setIsDeleting(false)
    }
  }

  if (project.is_frozen && !isAdmin) {
    return (
      <div className="bg-card border border-amber-500/30 rounded-2xl p-8 sm:p-12 text-center max-w-xl mx-auto my-8 space-y-4 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto border border-amber-500/30">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg sm:text-xl font-bold text-foreground">Project Frozen</h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            &ldquo;{project.name}&rdquo; ({project.project_id_display}) has been frozen by an administrator.
            Project details, tasks, files, and edits are locked until it is unfrozen.
          </p>
        </div>
        <div className="pt-2">
          <Link href="/projects">
            <Button variant="outline" className="h-9 px-4 text-xs sm:text-sm gap-1.5 cursor-pointer">
              <ChevronLeft className="w-4 h-4" />
              Back to Projects
            </Button>
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-4">
        <ProjectHeader
          project={project}
          tasks={projectTasks}
          teamStats={teamStats}
          totalOperationalHours={totalOperationalHours}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          canEdit={canEdit}
          canManageTasks={canManageTasks}
          canViewBudget={effectiveCanViewBudget}
          onEdit={() => setIsEditModalOpen(true)}
          onAddTask={() => {
            setTaskToEdit(null)
            setIsTaskModalOpen(true)
          }}
          onDelete={handleDelete}
        />

        {/* Tab 1: Overview */}
        <TabsContent value="overview">
          <ProjectOverviewTab
            project={project}
            totalOperationalHours={totalOperationalHours}
            tasks={projectTasks}
            teamStats={teamStats}
            activities={activities}
            canEdit={canEdit}
            canDelete={isAdmin}
            canViewBudget={effectiveCanViewBudget}
            onDelete={handleDelete}
            onEditMembers={() => setIsMembersModalOpen(true)}
            onSelectTab={setActiveTab}
            onTaskClick={(t: Task) => {
              setSelectedTask(t)
              setIsTaskDetailsOpen(true)
            }}
          />
        </TabsContent>

        {/* Tab 2: List */}
        <TabsContent value="list">
          <ProjectListTab
            tasks={projectTasks}
            onTaskClick={(t: Task) => {
              setSelectedTask(t)
              setIsTaskDetailsOpen(true)
            }}
          />
        </TabsContent>

        {/* Tab 3: Kanban */}
        <TabsContent value="kanban">
          <KanbanBoard
            initialTasks={projectTasks}
            projects={[{ id: project.id, name: project.name }]}
            employees={employees}
            canManage={canManageTasks}
            defaultProjectId={project.id}
            hideHeaderIcon
            hideHeaderSubtitle
          />
        </TabsContent>

        {/* Tab 4: Gantt Chart */}
        <TabsContent value="gantt">
          <ProjectGanttTab
            project={project}
            tasks={projectTasks}
            canManageTasks={canManageTasks}
            onTaskClick={(t: Task) => {
              setSelectedTask(t)
              setIsTaskDetailsOpen(true)
            }}
            onAddTask={() => {
              setTaskToEdit(null)
              setIsTaskModalOpen(true)
            }}
          />
        </TabsContent>

        {/* Backward-compatible fallback for timeline tab value */}
        <TabsContent value="timeline">
          <ProjectGanttTab
            project={project}
            tasks={projectTasks}
            canManageTasks={canManageTasks}
            onTaskClick={(t: Task) => {
              setSelectedTask(t)
              setIsTaskDetailsOpen(true)
            }}
            onAddTask={() => {
              setTaskToEdit(null)
              setIsTaskModalOpen(true)
            }}
          />
        </TabsContent>

        {/* Tab 5: Team */}
        <TabsContent value="team">
          <ProjectTeamTab
            teamStats={teamStats}
            projectManagerId={project.project_manager_id}
            canEdit={canEdit}
            onEditMembers={() => setIsMembersModalOpen(true)}
          />
        </TabsContent>

        {/* Tab: Finance (Admin / Super Admin only) */}
        {effectiveCanViewBudget && (
          <TabsContent value="finance">
            <ProjectFinanceTab project={project} />
          </TabsContent>
        )}

        {/* Tab 6: Files */}
        <TabsContent value="files">
          <ProjectFilesTab projectId={project.id} />
        </TabsContent>

        {/* Tab: Tickets */}
        <TabsContent value="tickets">
          <ProjectTicketsTab
            projectId={project.id}
            projectName={project.name}
            currentUser={{
              id: currentUserId || '',
              role: currentUserRole,
              is_hod: isCurrentUserHod,
            }}
            initialTicketId={searchParams.get('ticket')}
          />
        </TabsContent>

        {/* Tab 7: Activity */}
        <TabsContent value="activity">
          <ProjectActivityTab activities={activities} teamStats={teamStats} />
        </TabsContent>
      </Tabs>

      {/* Task Details / Edit Wizard */}
      <TaskDetailsWizardModal
        isOpen={isTaskDetailsOpen && Boolean(selectedTask)}
        onClose={() => {
          setIsTaskDetailsOpen(false)
          setSelectedTask(null)
        }}
        task={selectedTask}
        canManage={canManageTasks}
        onSuccess={handleTaskSuccess}
        projects={[{ id: project.id, name: project.name }]}
        employees={employees}
        defaultProjectId={project.id}
      />

      {/* Edit Project Members Modal */}
      {isMembersModalOpen && (
        <EditProjectMembersModal
          isOpen={isMembersModalOpen}
          onClose={() => setIsMembersModalOpen(false)}
          onSuccess={handleModalSuccess}
          projectId={project.id}
          projectName={project.name}
          projectIdDisplay={project.project_id_display}
          currentMembers={project.members || []}
          currentManagerId={project.project_manager_id}
          currentUserRole={currentUserRole}
          isCurrentUserHod={isCurrentUserHod}
          currentUserDepartment={currentUserDepartment}
          employees={employees}
        />
      )}

      {/* Edit Project Modal */}
      {isEditModalOpen && (
        <ProjectModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSuccess={handleModalSuccess}
          clients={clients}
          employees={employees}
          projectToEdit={project}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          isCurrentUserHod={isCurrentUserHod}
          currentUserDepartment={currentUserDepartment}
        />
      )}

      {/* Confirm Project Delete Modal */}
      <ConfirmModal
        open={isDeleteConfirmOpen}
        onOpenChange={(open) => {
          if (!isDeleting) setIsDeleteConfirmOpen(open)
        }}
        title="Delete Project"
        description={`Are you sure you want to delete "${project.name}" (${project.project_id_display})? This action cannot be undone and will permanently remove all associated tasks, documents, and records.`}
        onConfirm={handleConfirmDelete}
        confirmText="Delete Project"
        variant="destructive"
        isLoading={isDeleting}
      />

      {/* Add / Edit Task Modal */}
      {isTaskModalOpen && (
        <TaskFormModal
          isOpen={isTaskModalOpen}
          onClose={() => {
            setIsTaskModalOpen(false)
            setTaskToEdit(null)
          }}
          onSuccess={handleTaskSuccess}
          projects={[{ id: project.id, name: project.name }]}
          employees={employees}
          defaultProjectId={project.id}
          taskToEdit={taskToEdit}
        />
      )}
    </div>
  )
}

