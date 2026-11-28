import { requireRole } from '@/lib/auth'
import { getProjectById } from '@/lib/actions/projects'
import { getTasks } from '@/lib/actions/tasks'
import { getClients } from '@/lib/actions/clients'
import { getAssignableEmployees } from '@/lib/actions/team'
import { canEditProject, canManageTasks, canViewProjectBudget } from '@/lib/permissions/project-management'
import { ProjectDetailsView } from '@/components/projects/details/ProjectDetailsView'
import { notFound, redirect } from 'next/navigation'

interface PageProps {
  params: Promise<{
    projectId: string
  }>
  searchParams?: Promise<{
    tab?: string
    ticket?: string
  }>
}

export async function generateMetadata({ params }: PageProps) {
  const { projectId } = await params
  const res = await getProjectById(projectId)
  return {
    title: res.data?.project.name ? `${res.data.project.name} | TripleS ERP` : 'Project Details | TripleS ERP',
    description: 'Detailed overview, team workload, operational timeline, and tasks.',
  }
}

export default async function ProjectDetailsPage({ params, searchParams }: PageProps) {
  const user = await requireRole('/projects')
  const { projectId } = await params

  const [projectRes, tasksRes, clientsRes, employeesRes] = await Promise.all([
    getProjectById(projectId),
    getTasks({ projectId }),
    getClients(),
    getAssignableEmployees(),
  ])

  if (!projectRes.success || !projectRes.data) {
    const sp = searchParams ? await searchParams : {}
    if (sp.ticket) {
      redirect(`/my-tickets?ticket=${sp.ticket}`)
    }
    if (sp.tab === 'tickets') {
      redirect('/my-tickets')
    }
    notFound()
  }

  const { project, teamStats, activities, totalOperationalHours } = projectRes.data
  const canEdit = canEditProject(user, project.created_by, project.department)
  const canManage = canManageTasks(user)
  const canViewBudget = canViewProjectBudget(user)

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <ProjectDetailsView
        project={project}
        tasks={tasksRes.data || []}
        teamStats={teamStats}
        activities={activities}
        totalOperationalHours={totalOperationalHours}
        clients={clientsRes.data || []}
        employees={employeesRes.data || []}
        canEdit={canEdit}
        canManageTasks={canManage}
        canViewBudget={canViewBudget}
        currentUserId={user.id}
        currentUserRole={user.role}
        isCurrentUserHod={user.is_hod}
        currentUserDepartment={user.department}
      />
    </div>
  )
}
