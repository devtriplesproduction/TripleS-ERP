import { requireRole } from '@/lib/auth'
import { canAccessProjectManagement } from '@/config/rbac'
import { getMyTasks, getTasks } from '@/lib/actions/tasks'
import { getMyProjects, getProjects } from '@/lib/actions/projects'
import { buildDeadlineItems } from '@/lib/utils/deadlines'
import { DeadlinesView } from '@/components/deadlines/DeadlinesView'

export const dynamic = 'force-dynamic'

export default async function DeadlinesPage() {
  const user = await requireRole('/deadlines')
  const hasPmAccess = canAccessProjectManagement(user.role, user.is_hod)

  const [tasksRes, projectsRes] = await Promise.all([
    hasPmAccess ? getTasks() : getMyTasks(),
    hasPmAccess ? getProjects() : getMyProjects(),
  ])

  const tasks = tasksRes?.success && Array.isArray(tasksRes.data) ? tasksRes.data : []
  const projects = projectsRes?.success && Array.isArray(projectsRes.data) ? projectsRes.data : []

  const items = buildDeadlineItems({
    tasks,
    projects,
    taskBaseHref: hasPmAccess ? '/tasks' : '/my-tasks',
  })

  return <DeadlinesView items={items} />
}
