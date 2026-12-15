'use server'

import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser, type AuthUser } from '@/lib/auth'
import { canCreateProjects, canEditProject, canViewRestrictedClientInfo, canAssignProjectMembers, canViewProjectBudget, canChangeProjectManager, isUserAdmin } from '@/lib/permissions/project-management'
import { ALL_PROJECT_SERVICES, deriveDepartmentFromServices } from '@/lib/constants/project-services'
import { Project, ProjectStatus, ProjectPriority, ProjectDashboardStats, ProjectTeamMemberStats, ProjectActivity, ProjectMember, ProjectBudgetCategory, ProjectMilestoneConfig } from '@/types/project-management'
import { revalidatePath } from 'next/cache'
import { attachProfilePhotos } from '@/lib/utils/profile-photos'
import { validateActiveEmployees, validateEmployeesForUserDepartment, validateEmployeesForServices } from '@/lib/services/employee-eligibility'
import { cache } from 'react'
import { readTicketsStore } from '@/lib/utils/tickets-store'
import {
  saveProjectBudget,
  getProjectBudget,
  readProjectBudgetsStore,
  writeProjectBudgetsStore,
  type ProjectBudgetData,
} from '@/lib/utils/project-budgets-store'
import { syncProjectInvoices } from '@/lib/actions/accounting-documents'
import {
  isProjectsBudgetSchemaError,
  markProjectsBudgetColumnsMissing,
  shouldSkipProjectsBudgetColumns,
} from '@/lib/utils/projects-schema-cache'

export type { ProjectBudgetData }

export interface CreateProjectInput {
  name: string
  client_id: string
  description?: string | null
  start_date?: string | null
  deadline?: string | null
  status?: ProjectStatus
  priority?: ProjectPriority
  department?: string | null
  services?: string[]
  project_manager_id?: string | null
  managerId?: string | null
  team_members?: string[] // user UUIDs
  objective?: string | null
  notes?: string | null
  allocated_budget?: number | null
  budget_currency?: string
  budget_breakdown?: ProjectBudgetCategory[]
  milestones?: ProjectMilestoneConfig[]
}

export interface UpdateProjectInput extends Partial<CreateProjectInput> {
  id: string
}

async function generateProjectId(): Promise<string> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from('projects')
    .select('project_id_display')
    .order('created_at', { ascending: false })
    .limit(100)

  let maxNum = 0
  if (data) {
    for (const row of data) {
      const match = row.project_id_display?.match(/^PRJ-(\d+)$/i)
      if (match) {
        const num = parseInt(match[1], 10)
        if (num > maxNum) maxNum = num
      }
    }
  }

  return `PRJ-${String(maxNum + 1).padStart(3, '0')}`
}

/**
 * Server-side guard: blocks project, task, member, and document mutations on frozen projects for non-Admins.
 */
export async function assertProjectNotFrozen(
  projectId: string,
  user: AuthUser,
  adminClient?: any
): Promise<string | null> {
  if (isUserAdmin(user)) return null
  const admin = adminClient || (await createAdminClient())
  const { data } = await admin
    .from('projects')
    .select('is_frozen')
    .eq('id', projectId)
    .maybeSingle()

  if (data?.is_frozen) {
    return 'This project is frozen and locked for edits.'
  }
  return null
}

/**
 * Fetch all projects with client details, team members, and task summary progress.
 * Client contact fields are excluded server-side for HOD and Employee users.
 */
export async function getProjects(filters?: {
  status?: string
  priority?: string
  department?: string
  search?: string
  clientId?: string
}): Promise<{ success: boolean; data: Project[]; stats: ProjectDashboardStats; error?: string }> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return {
        success: false,
        data: [],
        stats: { totalProjects: 0, activeProjects: 0, completedProjects: 0, overdueProjects: 0 },
        error: 'Authentication required'
      }
    }

    const admin = await createAdminClient()
    const canSeeContact = canViewRestrictedClientInfo(user)

    // Build client select without contact info for restricted roles
    const clientSelect = canSeeContact
      ? 'clients(id, client_id_display, name, location, contact_number, whatsapp_number, email)'
      : 'clients(id, client_id_display, name, location)'

    let query = admin
      .from('projects')
      .select(`
        *,
        ${clientSelect},
        project_manager:profiles!projects_project_manager_id_fkey(id, first_name, last_name),
        members:project_members(
          id, user_id, role,
          profile:profiles(id, first_name, last_name, employee_id, designation, department)
        ),
        tasks(id, status, worked_hours, due_date)
      `)
      .order('created_at', { ascending: false })

    const isEmployee = user.role === 'Employee' && !user.is_hod
    let allowedTaskIds: string[] = []

    if (isEmployee) {
      // Find projects where the user is a member and tasks where the user is assigned in parallel
      const [{ data: memberProjects }, { data: userTasks }] = await Promise.all([
        admin.from('project_members').select('project_id').eq('user_id', user.id),
        admin.from('task_assignees').select('task_id').eq('user_id', user.id)
      ])
        
      allowedTaskIds = (userTasks || []).map((t: any) => t.task_id)
      let taskProjectIds: string[] = []
      
      if (allowedTaskIds.length > 0) {
        const { data: tData } = await admin
          .from('tasks')
          .select('project_id')
          .in('id', allowedTaskIds)
        taskProjectIds = (tData || []).map((t: any) => t.project_id)
      }

      const memberProjectIds = (memberProjects || []).map(m => m.project_id)
      const allProjectIds = Array.from(new Set([...memberProjectIds, ...taskProjectIds]))

      if (allProjectIds.length > 0) {
        query = query.in('id', allProjectIds)
      } else {
        // If employee has no projects, return empty immediately
        return {
          success: true,
          data: [],
          stats: { totalProjects: 0, activeProjects: 0, completedProjects: 0, overdueProjects: 0 }
        }
      }
    }

    if (filters?.status && filters.status !== 'ALL') {
      query = query.eq('status', filters.status)
    }

    if (filters?.priority && filters.priority !== 'ALL') {
      query = query.eq('priority', filters.priority)
    }

    if (filters?.department && filters.department !== 'ALL') {
      query = query.eq('department', filters.department)
    }

    if (filters?.search) {
      query = query.ilike('name', `%${filters.search}%`)
    }

    if (filters?.clientId) {
      query = query.eq('client_id', filters.clientId)
    }

    const { data, error } = await query

    if (error) {
      if (error.code === 'PGRST205' || error.message.includes('does not exist')) {
        return {
          success: true,
          data: [],
          stats: { totalProjects: 0, activeProjects: 0, completedProjects: 0, overdueProjects: 0 }
        }
      }
      return {
        success: false,
        data: [],
        stats: { totalProjects: 0, activeProjects: 0, completedProjects: 0, overdueProjects: 0 },
        error: error.message
      }
    }

    // Collect all profiles to fetch photos
    const allProfiles: any[] = []
    ;(data || []).forEach((row: any) => {
      if (row.project_manager) allProfiles.push(row.project_manager)
      ;(row.members || []).forEach((m: any) => {
        if (m.profile) allProfiles.push(m.profile)
      })
    })
    await attachProfilePhotos(admin, allProfiles)

    const now = new Date()
    const canViewBudget = canViewProjectBudget(user)
    const budgetsStore = canViewBudget ? readProjectBudgetsStore() : {}

    let rows = data || []
    if (user.role !== 'Admin' && user.role !== 'Manager' && user.is_hod && user.department && !filters?.department) {
      const userDeptLower = user.department.trim().toLowerCase()
      rows = rows.filter((row: any) => {
        const rowDept = (row.department || '').toLowerCase()
        if (rowDept && rowDept.includes(userDeptLower)) return true
        if (row.project_manager_id === user.id) return true
        if (Array.isArray(row.members) && row.members.some((m: any) => m.user_id === user.id)) return true
        return false
      })
    }

    const projects: Project[] = rows.map((row: any) => {
      let tasks = row.tasks || []
      
      // If employee, filter their visible tasks for accurate counts
      if (isEmployee) {
        tasks = tasks.filter((t: any) => allowedTaskIds.includes(t.id))
      }
      
      const total = tasks.length
      const done = tasks.filter((t: any) => t.status === 'DONE').length
      const in_progress = tasks.filter((t: any) => t.status === 'IN_PROGRESS').length
      const in_review = tasks.filter((t: any) => t.status === 'IN_REVIEW').length
      const on_hold = tasks.filter((t: any) => t.status === 'ON_HOLD').length
      const todo = tasks.filter((t: any) => t.status === 'TODO').length

      const progress = total > 0 ? Math.round((done / total) * 100) : 0
      const is_overdue = row.deadline && new Date(row.deadline) < now && row.status !== 'COMPLETED' && row.status !== 'CANCELLED'

      const managerName = row.project_manager
        ? `${row.project_manager.first_name || ''} ${row.project_manager.last_name || ''}`.trim()
        : null

      const pBudget = canViewBudget ? budgetsStore[row.id] : undefined
      const budgetFields = canViewBudget
        ? {
            allocated_budget:
              row.allocated_budget !== undefined && row.allocated_budget !== null
                ? Number(row.allocated_budget)
                : (pBudget?.allocated_budget ?? null),
            budget_currency: row.budget_currency || pBudget?.budget_currency || 'INR',
            budget_breakdown: row.budget_breakdown || pBudget?.budget_breakdown || [],
            milestones: row.milestones || pBudget?.milestones || [],
          }
        : {}

      return {
        id: row.id,
        project_id_display: row.project_id_display,
        name: row.name,
        client_id: row.client_id,
        client_name: row.clients?.name || 'Unknown Client',
        description: row.description,
        start_date: row.start_date,
        deadline: row.deadline,
        status: row.status,
        priority: row.priority,
        department: row.department,
        services: Array.isArray(row.services) ? row.services : [],
        is_frozen: Boolean(row.is_frozen),
        frozen_at: row.frozen_at || null,
        frozen_by: row.frozen_by || null,
        project_manager_id: row.project_manager_id,
        managerId: row.project_manager_id,
        project_manager_name: managerName,
        objective: row.objective,
        notes: row.notes,
        ...budgetFields,
        created_by: row.created_by,
        created_at: row.created_at,
        updated_at: row.updated_at,
        members: row.members || [],
        task_summary: {
          total,
          done,
          in_progress,
          in_review,
          todo,
          on_hold,
        },
        progress,
        is_overdue: !!is_overdue,
      }
    })

    // Compute stats
    const totalProjects = projects.length
    const activeProjects = projects.filter(p => p.status === 'IN_PROGRESS' || p.status === 'PLANNED').length
    const completedProjects = projects.filter(p => p.status === 'COMPLETED').length
    const overdueProjects = projects.filter(p => p.is_overdue).length

    return {
      success: true,
      data: projects,
      stats: { totalProjects, activeProjects, completedProjects, overdueProjects }
    }
  } catch (err: any) {
    return {
      success: false,
      data: [],
      stats: { totalProjects: 0, activeProjects: 0, completedProjects: 0, overdueProjects: 0 },
      error: err.message || 'Failed to fetch projects'
    }
  }
}

/**
 * Fetch all projects for a specific client with full operational metadata.
 */
export async function getClientProjectsAction(clientId: string): Promise<{
  success: boolean
  data: Project[]
  error?: string
}> {
  try {
    const res = await getProjects({ clientId })
    return {
      success: res.success,
      data: res.data || [],
      error: res.error,
    }
  } catch (err: any) {
    return {
      success: false,
      data: [],
      error: err.message || 'Failed to fetch client projects',
    }
  }
}

/**
 * Fetch projects assigned to the current employee.
 * Useful for the Employee Dashboard "My Projects" view.
 */
export async function getMyProjects(): Promise<{ success: boolean; data: Project[]; error?: string }> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, data: [], error: 'Authentication required' }
    }

    const admin = await createAdminClient()
    const canSeeContact = canViewRestrictedClientInfo(user)

    // Build client select without contact info for restricted roles
    const clientSelect = canSeeContact
      ? 'clients(id, client_id_display, name, location, contact_number, whatsapp_number, email)'
      : 'clients(id, client_id_display, name, location)'

    // First find projects where the user is a member or has assigned tasks (in parallel)
    const [{ data: memberProjects }, { data: userTasks }] = await Promise.all([
      admin
        .from('project_members')
        .select('project_id')
        .eq('user_id', user.id),
      admin
        .from('task_assignees')
        .select('task_id')
        .eq('user_id', user.id),
    ])
      
    const taskIds = (userTasks || []).map(t => t.task_id)
    let taskProjectIds: string[] = []
    
    if (taskIds.length > 0) {
      const { data: tData } = await admin
        .from('tasks')
        .select('project_id')
        .in('id', taskIds)
      taskProjectIds = (tData || []).map(t => t.project_id)
    }

    const memberProjectIds = (memberProjects || []).map(m => m.project_id)
    
    // Combine all project IDs
    const allProjectIds = Array.from(new Set([...memberProjectIds, ...taskProjectIds]))
    
    let query = admin
      .from('projects')
      .select(`
        *,
        ${clientSelect},
        project_manager:profiles!projects_project_manager_id_fkey(id, first_name, last_name),
        members:project_members(
          id, user_id, role,
          profile:profiles(id, first_name, last_name, employee_id)
        ),
        tasks(id, status, worked_hours, due_date)
      `)
      .order('deadline', { ascending: true })

    if (allProjectIds.length > 0) {
      query = query.or(`id.in.(${allProjectIds.join(',')}),project_manager_id.eq.${user.id}`)
    } else {
      query = query.eq('project_manager_id', user.id)
    }

    const { data, error } = await query

    if (error) {
      if (error.code === 'PGRST205' || error.message.includes('does not exist')) {
        return { success: true, data: [] }
      }
      return { success: false, data: [], error: error.message }
    }

    // Collect all profiles to fetch photos
    const allProfiles: any[] = []
    ;(data || []).forEach((row: any) => {
      if (row.project_manager) allProfiles.push(row.project_manager)
      ;(row.members || []).forEach((m: any) => {
        if (m.profile) allProfiles.push(m.profile)
      })
    })
    await attachProfilePhotos(admin, allProfiles)

    const now = new Date()
    const canViewBudget = canViewProjectBudget(user)
    const budgetsStore = canViewBudget ? readProjectBudgetsStore() : {}

    const projects: Project[] = (data || []).map((row: any) => {
      const tasks = row.tasks || []
      const total = tasks.length
      const done = tasks.filter((t: any) => t.status === 'DONE').length
      const in_progress = tasks.filter((t: any) => t.status === 'IN_PROGRESS').length
      const in_review = tasks.filter((t: any) => t.status === 'IN_REVIEW').length
      const on_hold = tasks.filter((t: any) => t.status === 'ON_HOLD').length
      const todo = tasks.filter((t: any) => t.status === 'TODO').length

      const progress = total > 0 ? Math.round((done / total) * 100) : 0
      const is_overdue = row.deadline && new Date(row.deadline) < now && row.status !== 'COMPLETED' && row.status !== 'CANCELLED'

      const managerName = row.project_manager
        ? `${row.project_manager.first_name || ''} ${row.project_manager.last_name || ''}`.trim()
        : null

      const pBudget = canViewBudget ? budgetsStore[row.id] : undefined
      const budgetFields = canViewBudget
        ? {
            allocated_budget:
              row.allocated_budget !== undefined && row.allocated_budget !== null
                ? Number(row.allocated_budget)
                : (pBudget?.allocated_budget ?? null),
            budget_currency: row.budget_currency || pBudget?.budget_currency || 'INR',
            budget_breakdown: row.budget_breakdown || pBudget?.budget_breakdown || [],
            milestones: row.milestones || pBudget?.milestones || [],
          }
        : {}

      return {
        id: row.id,
        project_id_display: row.project_id_display,
        name: row.name,
        client_id: row.client_id,
        client_name: row.clients?.name || 'Unknown Client',
        description: row.description,
        start_date: row.start_date,
        deadline: row.deadline,
        status: row.status,
        priority: row.priority,
        department: row.department,
        services: Array.isArray(row.services) ? row.services : [],
        is_frozen: Boolean(row.is_frozen),
        frozen_at: row.frozen_at || null,
        frozen_by: row.frozen_by || null,
        project_manager_id: row.project_manager_id,
        managerId: row.project_manager_id,
        project_manager_name: managerName,
        objective: row.objective,
        notes: row.notes,
        ...budgetFields,
        created_by: row.created_by,
        created_at: row.created_at,
        updated_at: row.updated_at,
        members: row.members || [],
        task_summary: {
          total,
          done,
          in_progress,
          in_review,
          todo,
          on_hold,
        },
        progress,
        is_overdue: !!is_overdue,
      }
    })

    return { success: true, data: projects }
  } catch (err: any) {
    return { success: false, data: [], error: err.message || 'Failed to fetch my projects' }
  }
}

/**
 * Fetch detailed project view by ID:
 * Overview, Tasks, Team (with operational hours, STRICTLY NO SALARY/FINANCIAL DATA), Timeline, Activity.
 */
export async function getProjectById(projectId: string): Promise<{
  success: boolean
  data?: {
    project: Project
    teamStats: ProjectTeamMemberStats[]
    activities: ProjectActivity[]
    totalOperationalHours: number
  }
  error?: string
}> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const admin = await createAdminClient()
    const canSeeContact = canViewRestrictedClientInfo(user)

    // Ensure authorization
    const isGlobalAdmin = isUserAdmin(user) || user.role === 'Manager'
    let isAuthorized = isGlobalAdmin
    let projDeptForHod: string | null = null

    if (!isAuthorized && user.is_hod && user.department) {
      const { data: pDeptCheck } = await admin.from('projects').select('department, project_manager_id').eq('id', projectId).maybeSingle()
      projDeptForHod = pDeptCheck?.department || null
      if (
        projDeptForHod &&
        projDeptForHod.toLowerCase().includes(user.department.trim().toLowerCase())
      ) {
        isAuthorized = true
      } else if (pDeptCheck?.project_manager_id === user.id) {
        isAuthorized = true
      }
    } else if (!isAuthorized && user.is_hod && !user.department) {
      isAuthorized = true
    }
    
    if (!isAuthorized) {
      // Check project manager, membership, and project tasks in parallel
      const [{ data: pCheck }, { data: mCheck }, { data: tCheck }] = await Promise.all([
        admin.from('projects').select('project_manager_id').eq('id', projectId).single(),
        admin.from('project_members').select('id').eq('project_id', projectId).eq('user_id', user.id),
        admin.from('tasks').select('id').eq('project_id', projectId),
      ])

      if (pCheck?.project_manager_id === user.id || (mCheck && mCheck.length > 0)) {
        isAuthorized = true
      } else {
        if (tCheck && tCheck.length > 0) {
          const taskIds = tCheck.map((t: any) => t.id)
          const { data: taCheck } = await admin.from('task_assignees').select('id').in('task_id', taskIds).eq('user_id', user.id).limit(1)
          if (taCheck && taCheck.length > 0) {
            isAuthorized = true
          }
        }
        if (!isAuthorized) {
            // Check ticket assignment or creation
            try {
              const { data: ticketCheck } = await admin
                .from('project_tickets')
                .select('id')
                .eq('project_id', projectId)
                .or(`assigned_to.eq.${user.id},raised_by.eq.${user.id}`)
                .limit(1)
              if (ticketCheck && ticketCheck.length > 0) {
                isAuthorized = true
              }
            } catch {}
            if (!isAuthorized) {
              try {
                const store = readTicketsStore()
                if (store.tickets.some((t) => t.project_id === projectId && (t.assigned_to === user.id || t.raised_by === user.id))) {
                  isAuthorized = true
                }
              } catch {}
            }
          }
        }
      }
    
    if (!isAuthorized) {
      return { success: false, error: 'Unauthorized access: You are not assigned to this project or its tasks.' }
    }

    const clientSelect = canSeeContact
      ? 'clients(id, client_id_display, name, location, contact_number, whatsapp_number, email)'
      : 'clients(id, client_id_display, name, location)'

    // 1. Fetch project with client, manager, members
    const { data: proj, error: projErr } = await admin
      .from('projects')
      .select(`
        *,
        ${clientSelect},
        project_manager:profiles!projects_project_manager_id_fkey(id, first_name, last_name, employee_id, designation),
        members:project_members(
          id, user_id, role,
          profile:profiles(id, first_name, last_name, employee_id, designation, department)
        )
      `)
      .eq('id', projectId)
      .single()

    if (projErr || !proj) {
      return { success: false, error: projErr?.message || 'Project not found' }
    }

    // 2. Fetch tasks for this project
    let tasksQuery = admin
      .from('tasks')
      .select(`
        id, task_id_display, title, description, priority, status, start_date, due_date,
        estimated_hours, worked_hours, created_at,
        assignees:task_assignees(
          id, user_id,
          profile:profiles!task_assignees_user_id_fkey(id, first_name, last_name, employee_id)
        )
      `)
      .eq('project_id', projectId)
      .order('created_at', { ascending: true })

    if (user.role === 'Employee' && !user.is_hod) {
      const { data: userTasks } = await admin
        .from('task_assignees')
        .select('task_id')
        .eq('user_id', user.id)
      
      const allowedTaskIds = (userTasks || []).map((t: any) => t.task_id)
      
      if (allowedTaskIds.length === 0) {
        // Fallback: no tasks allowed
        tasksQuery = tasksQuery.in('id', ['00000000-0000-0000-0000-000000000000'])
      } else {
        tasksQuery = tasksQuery.in('id', allowedTaskIds)
      }
    }

    const { data: tasks } = await tasksQuery

    const projectTasks = tasks || []

    // Collect all profiles to fetch photos
    const allProfiles: any[] = []
    if (proj.project_manager) {
      if (Array.isArray(proj.project_manager)) allProfiles.push(...proj.project_manager)
      else allProfiles.push(proj.project_manager)
    }
    ;(proj.members || []).forEach((m: any) => {
      if (m.profile) {
        if (Array.isArray(m.profile)) allProfiles.push(...m.profile)
        else allProfiles.push(m.profile)
      }
    })
    projectTasks.forEach((t: any) => {
      ;(t.assignees || []).forEach((a: any) => {
        if (a.profile) {
          if (Array.isArray(a.profile)) allProfiles.push(...a.profile)
          else allProfiles.push(a.profile)
        }
      })
    })
    await attachProfilePhotos(admin, allProfiles)

    // Ensure teamStatsMap receives the updated profile photos
    // Note: teamStatsMap is built after this, but we will pass the mutated profiles directly into the map builder below.


    // 3. Fetch project activities
    const { data: activitiesData } = await admin
      .from('project_activity')
      .select(`
        id, project_id, task_id, user_id, activity_type, details, created_at,
        user_profile:profiles(first_name, last_name)
      `)
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(50)

    // 4. Calculate task summaries
    const total = projectTasks.length
    const done = projectTasks.filter(t => t.status === 'DONE').length
    const in_progress = projectTasks.filter(t => t.status === 'IN_PROGRESS').length
    const in_review = projectTasks.filter(t => t.status === 'IN_REVIEW').length
    const on_hold = projectTasks.filter(t => t.status === 'ON_HOLD').length
    const todo = projectTasks.filter(t => t.status === 'TODO').length
    const progress = total > 0 ? Math.round((done / total) * 100) : 0
    const now = new Date()
    const is_overdue = proj.deadline && new Date(proj.deadline) < now && proj.status !== 'COMPLETED' && proj.status !== 'CANCELLED'

    let totalOperationalHours = 0

    // 5. Build Team Member Stats (Operational hours and tasks only, ZERO financial info)
    const teamStatsMap = new Map<string, ProjectTeamMemberStats>()

    // Add manager to team if not present
    const pm = Array.isArray(proj.project_manager) ? proj.project_manager[0] : proj.project_manager
    if (pm) {
      const pmName = `${pm.first_name || ''} ${pm.last_name || ''}`.trim() || 'Manager'
      teamStatsMap.set(pm.id, {
        userId: pm.id,
        name: pmName,
        designation: pm.designation || null,
        assignedTasks: 0,
        completedTasks: 0,
        operationalHours: 0,
        profilePhoto: pm.profile_photo || null,
      })
    }

    // Add all project members
    for (const m of (proj.members || [])) {
      const mProf = Array.isArray(m.profile) ? m.profile[0] : m.profile
      if (mProf) {
        const mName = `${mProf.first_name || ''} ${mProf.last_name || ''}`.trim() || 'Member'
        if (!teamStatsMap.has(m.user_id)) {
          teamStatsMap.set(m.user_id, {
            userId: m.user_id,
            name: mName,
            designation: mProf.designation || null,
            assignedTasks: 0,
            completedTasks: 0,
            operationalHours: 0,
            profilePhoto: mProf.profile_photo || null,
          })
        }
      }
    }

    // Calculate assigned, completed tasks and operational hours per team member
    for (const t of projectTasks) {
      const worked = Number(t.worked_hours) || 0
      totalOperationalHours += worked

      const assignees = t.assignees || []
      for (const a of assignees) {
        let memberStat = teamStatsMap.get(a.user_id)
        if (!memberStat) {
          const aProf = Array.isArray(a.profile) ? a.profile[0] : a.profile
          const aName = aProf ? `${aProf.first_name || ''} ${aProf.last_name || ''}`.trim() : 'Assignee'
          memberStat = {
            userId: a.user_id,
            name: aName,
            designation: 'Contributor',
            assignedTasks: 0,
            completedTasks: 0,
            operationalHours: 0,
            profilePhoto: (aProf as any)?.profile_photo || null,
          }
          teamStatsMap.set(a.user_id, memberStat)
        }
        memberStat.assignedTasks += 1
        if (t.status === 'DONE') {
          memberStat.completedTasks += 1
        }
        memberStat.operationalHours += worked / (assignees.length || 1)
      }
    }

    const teamStats = Array.from(teamStatsMap.values()).map(s => {
      // Find updated profile from allProfiles
      const p = allProfiles.find(ap => ap.id === s.userId)
      if (p && p.profile_photo) {
        s.profilePhoto = p.profile_photo
      }
      return {
        ...s,
        operationalHours: Math.round(s.operationalHours * 10) / 10,
      }
    })

    const canViewBudget = canViewProjectBudget(user)
    const pBudget = canViewBudget ? getProjectBudget(proj.id) : null
    const budgetFields = canViewBudget
      ? {
          allocated_budget:
            proj.allocated_budget !== undefined && proj.allocated_budget !== null
              ? Number(proj.allocated_budget)
              : (pBudget?.allocated_budget ?? null),
          budget_currency: proj.budget_currency || pBudget?.budget_currency || 'INR',
          budget_breakdown: proj.budget_breakdown || pBudget?.budget_breakdown || [],
          milestones: proj.milestones || pBudget?.milestones || [],
        }
      : {}

    const project: Project = {
      id: proj.id,
      project_id_display: proj.project_id_display,
      name: proj.name,
      client_id: proj.client_id,
      client_name: (Array.isArray(proj.clients) ? proj.clients[0]?.name : proj.clients?.name) || 'Unknown Client',
      description: proj.description,
      start_date: proj.start_date,
      deadline: proj.deadline,
      status: proj.status,
      priority: proj.priority,
      department: proj.department,
      services: Array.isArray(proj.services) ? proj.services : [],
      is_frozen: Boolean(proj.is_frozen),
      frozen_at: proj.frozen_at || null,
      frozen_by: proj.frozen_by || null,
      project_manager_id: proj.project_manager_id,
      managerId: proj.project_manager_id,
      project_manager_name: pm
        ? `${pm.first_name || ''} ${pm.last_name || ''}`.trim()
        : null,
      objective: proj.objective,
      notes: proj.notes,
      ...budgetFields,
      created_by: proj.created_by,
      created_at: proj.created_at,
      updated_at: proj.updated_at,
      members: proj.members || [],
      task_summary: {
        total,
        done,
        in_progress,
        in_review,
        todo,
        on_hold,
      },
      progress,
      is_overdue: !!is_overdue,
    }

    const mappedActivities: ProjectActivity[] = (activitiesData || []).map((a: any) => {
      const up = Array.isArray(a.user_profile) ? a.user_profile[0] : a.user_profile
      return {
        id: a.id,
        project_id: a.project_id,
        task_id: a.task_id,
        user_id: a.user_id,
        activity_type: a.activity_type,
        details: a.details,
        created_at: a.created_at,
        user_profile: up ? { id: a.user_id, first_name: up.first_name, last_name: up.last_name } : undefined,
      }
    })

    return {
      success: true,
      data: {
        project,
        teamStats,
        activities: mappedActivities,
        totalOperationalHours: Math.round(totalOperationalHours * 10) / 10,
      }
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch project details' }
  }
}

/**
 * Create a new Project.
 * HOD is responsible for creating projects; Admin and Manager also authorized.
 * Requires selecting an existing client.
 * Strictly prevents creating duplicate client records.
 */
function validateBudgetAndMilestones(
  allocatedBudget: number | null | undefined,
  milestones: ProjectMilestoneConfig[]
): string | null {
  if (allocatedBudget === null || allocatedBudget === undefined || isNaN(allocatedBudget) || allocatedBudget <= 0) {
    return 'Project Budget must be greater than 0.'
  }
  if (!milestones || milestones.length === 0) {
    return 'At least one Milestone is required.'
  }

  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
  let sumNonRemainder = 0
  let remainderCount = 0

  for (const m of milestones) {
    if (!m.name || !m.name.trim()) {
      return 'Every milestone must have a name.'
    }
    if (m.type === 'fixed') {
      sumNonRemainder += round2(Number(m.value) || 0)
    } else if (m.type === 'percent') {
      sumNonRemainder += round2((allocatedBudget * (Number(m.value) || 0)) / 100)
    } else {
      remainderCount += 1
    }
  }

  if (remainderCount > 0) {
    if (sumNonRemainder > round2(allocatedBudget) + 0.01) {
      return `Milestone amounts (${sumNonRemainder.toLocaleString('en-IN')}) exceed the project budget (${allocatedBudget.toLocaleString('en-IN')}).`
    }
    return null
  }

  if (Math.abs(round2(sumNonRemainder) - round2(allocatedBudget)) > 0.01) {
    return `Milestone amounts (${round2(sumNonRemainder).toLocaleString('en-IN')}) must add up exactly to the project budget (${round2(allocatedBudget).toLocaleString('en-IN')}).`
  }

  return null
}

export async function createProjectAction(input: CreateProjectInput): Promise<{ success: boolean; data?: Project; error?: string; statusCode?: number }> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, statusCode: 401, error: 'Authentication required' }
    }

    if (!canCreateProjects(user)) {
      return { success: false, statusCode: 403, error: 'Unauthorized: Only HOD, Project Manager, or Admin can create projects.' }
    }

    const name = input.name?.trim()
    if (!name) {
      return { success: false, statusCode: 400, error: 'Project Name is required.' }
    }

    if (!input.client_id) {
      return { success: false, statusCode: 400, error: 'Client selection is required.' }
    }

    const admin = await createAdminClient()

    const resolvedManagerId = input.managerId !== undefined ? input.managerId : input.project_manager_id

    // Server-side active employee validation for Project Manager
    if (resolvedManagerId) {
      const pmValidation = await validateActiveEmployees([resolvedManagerId], admin)
      if (!pmValidation.allActive) {
        return {
          success: false,
          statusCode: 400,
          error: `Cannot assign inactive or deactivated employee as Project Manager (${pmValidation.inactiveNames.join(', ')}).`,
        }
      }
    }

    // Server-side active employee validation for Team Members
    const teamMembers = Array.from(new Set(input.team_members || []))
    if (teamMembers.length > 0) {
      const membersValidation = await validateActiveEmployees(teamMembers, admin)
      if (!membersValidation.allActive) {
        return {
          success: false,
          statusCode: 400,
          error: `Cannot assign inactive or deactivated employee(s) to project team: ${membersValidation.inactiveNames.join(', ')}.`,
        }
      }
    }

    // Server-side HOD department enforcement for Project Manager & Team Members
    const idsToValidateDept = Array.from(new Set([...(resolvedManagerId ? [resolvedManagerId] : []), ...teamMembers]))
    if (idsToValidateDept.length > 0) {
      const deptValidation = await validateEmployeesForUserDepartment(idsToValidateDept, user, admin)
      if (!deptValidation.allAllowed) {
        return {
          success: false,
          statusCode: 403,
          error: `Cannot assign employee(s) outside your department: ${deptValidation.disallowedNames.join(', ')}.`,
        }
      }
    }

    const validServiceSet = new Set(ALL_PROJECT_SERVICES)
    const cleanServices = Array.isArray(input.services)
      ? Array.from(new Set(input.services.map((s) => String(s).trim()).filter((s) => validServiceSet.has(s))))
      : []

    if (cleanServices.length === 0) {
      return { success: false, statusCode: 400, error: 'Select at least one service' }
    }

    // Server-side service-to-department validation for Project Manager & Team Members
    if (idsToValidateDept.length > 0) {
      const serviceDeptValidation = await validateEmployeesForServices(idsToValidateDept, cleanServices, admin)
      if (!serviceDeptValidation.allAllowed) {
        return {
          success: false,
          statusCode: 400,
          error: `Selected member(s) do not match the selected service department: ${serviceDeptValidation.disallowedNames.join(', ')}.`,
        }
      }
    }

    // Verify existing client
    const { data: clientData, error: clientErr } = await admin
      .from('clients')
      .select('id, name')
      .eq('id', input.client_id)
      .single()

    if (clientErr || !clientData) {
      return { success: false, error: 'Selected client does not exist. Please select an existing client.' }
    }

    const projectIdDisplay = await generateProjectId()

    const allocatedBudget = input.allocated_budget !== undefined && input.allocated_budget !== null && !isNaN(Number(input.allocated_budget))
      ? Number(input.allocated_budget)
      : null
    const budgetCurrency = input.budget_currency || 'INR'
    const budgetBreakdown = Array.isArray(input.budget_breakdown) ? input.budget_breakdown : []
    const rawMilestones = Array.isArray(input.milestones) ? input.milestones : []
    const milestones = rawMilestones.map((m, idx) => ({
      ...m,
      id: m.id || `ms-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }))

    if (allocatedBudget !== null || milestones.length > 0) {
      const budgetValidationError = validateBudgetAndMilestones(allocatedBudget, milestones)
      if (budgetValidationError) {
        return { success: false, error: budgetValidationError }
      }
    }

    const derivedDepartment = deriveDepartmentFromServices(cleanServices, input.department || user.department)

    const insertPayload: Record<string, any> = {
      project_id_display: projectIdDisplay,
      name,
      client_id: input.client_id,
      description: input.description?.trim() || null,
      start_date: input.start_date || null,
      deadline: input.deadline || null,
      status: 'PLANNED',
      priority: input.priority || 'MEDIUM',
      department: derivedDepartment,
      services: cleanServices,
      project_manager_id: resolvedManagerId || user.id,
      objective: input.objective?.trim() || null,
      notes: input.notes?.trim() || null,
      created_by: user.id,
    }

    if ((allocatedBudget !== null || milestones.length > 0) && !shouldSkipProjectsBudgetColumns()) {
      insertPayload.allocated_budget = allocatedBudget
      insertPayload.budget_currency = budgetCurrency
      insertPayload.budget_breakdown = budgetBreakdown
      insertPayload.milestones = milestones
    }

    let insertedRow: any = null
    const { data: inserted, error: insertErr } = await admin
      .from('projects')
      .insert(insertPayload)
      .select()
      .single()

    if (insertErr) {
      if (isProjectsBudgetSchemaError(insertErr)) {
        markProjectsBudgetColumnsMissing()
        delete insertPayload.allocated_budget
        delete insertPayload.budget_currency
        delete insertPayload.budget_breakdown
        delete insertPayload.milestones
        const { data: retryInserted, error: retryErr } = await admin
          .from('projects')
          .insert(insertPayload)
          .select()
          .single()

        if (retryErr || !retryInserted) {
          return { success: false, error: retryErr?.message || 'Failed to create project.' }
        }
        insertedRow = retryInserted
      } else {
        return { success: false, error: insertErr.message || 'Failed to create project.' }
      }
    } else {
      insertedRow = inserted
    }

    if (!insertedRow) {
      return { success: false, error: 'Failed to create project record.' }
    }

    // Always keep store in sync for fallback
    if (allocatedBudget !== null || budgetBreakdown.length > 0 || milestones.length > 0) {
      saveProjectBudget(insertedRow.id, {
        allocated_budget: allocatedBudget,
        budget_currency: budgetCurrency,
        budget_breakdown: budgetBreakdown,
        milestones: milestones,
      })
    }

    // Insert team members if provided (managerId is saved separately on projects.project_manager_id)
    const finalTeamMembers = [...teamMembers]

    if (finalTeamMembers.length > 0) {
      const memberRows = finalTeamMembers.map(uid => ({
        project_id: insertedRow.id,
        user_id: uid,
        role: uid === insertedRow.project_manager_id ? 'Project Manager' : 'Member',
      }))
      await admin.from('project_members').insert(memberRows)
    }

    // Log project activity
    await admin.from('project_activity').insert({
      project_id: insertedRow.id,
      user_id: user.id,
      activity_type: 'PROJECT_CREATED',
      details: {
        project_name: insertedRow.name,
        client_name: clientData.name,
        created_by: user.employee_name || user.email,
        allocated_budget: allocatedBudget,
      },
    })

    // Auto-create Draft invoices for milestones in the same logical transaction (Admin / budget-enabled only)
    if (canViewProjectBudget(user) && (allocatedBudget !== null || milestones.length > 0)) {
      const invoiceSyncRes = await syncProjectInvoices({
        projectId: insertedRow.id,
        projectName: insertedRow.name,
        clientId: clientData.id,
        clientName: clientData.name,
        allocatedBudget,
        milestones,
        startDate: insertedRow.start_date,
        deadline: insertedRow.deadline,
        userId: user.id,
      })

      if (!invoiceSyncRes.success) {
        // Rollback project creation if invoice generation fails
        await admin.from('project_activity').delete().eq('project_id', insertedRow.id)
        await admin.from('project_members').delete().eq('project_id', insertedRow.id)
        await admin.from('projects').delete().eq('id', insertedRow.id)
        const budgetsStore = readProjectBudgetsStore()
        if (budgetsStore[insertedRow.id]) {
          delete budgetsStore[insertedRow.id]
          writeProjectBudgetsStore(budgetsStore)
        }
        return {
          success: false,
          error: invoiceSyncRes.error || 'Failed to create project invoices. Project creation rolled back.',
        }
      }
    }

    revalidatePath('/projects')
    revalidatePath('/dashboard')
    revalidatePath('/accounting/invoices')

    const {
      allocated_budget: _omitBudget,
      budget_currency: _omitCurrency,
      budget_breakdown: _omitBreakdown,
      milestones: _omitMilestones,
      ...safeInsertedRow
    } = insertedRow as any

    const returnProject: Project = canViewProjectBudget(user)
      ? {
          ...(insertedRow as Project),
          allocated_budget: allocatedBudget,
          budget_currency: budgetCurrency,
          budget_breakdown: budgetBreakdown,
          milestones,
        }
      : (safeInsertedRow as Project)

    return { success: true, data: returnProject }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create project' }
  }
}

/**
 * Update an existing Project.
 */
export async function updateProjectAction(input: UpdateProjectInput): Promise<{ success: boolean; data?: Project; error?: string; warnings?: string[]; statusCode?: number }> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, statusCode: 401, error: 'Authentication required' }
    }

    if (!canEditProject(user)) {
      return { success: false, statusCode: 403, error: 'Unauthorized: You do not have permission to edit this project.' }
    }

    const admin = await createAdminClient()

    const frozenError = await assertProjectNotFrozen(input.id, user, admin)
    if (frozenError) {
      return { success: false, error: frozenError }
    }

    const { data: existingProj } = await admin
      .from('projects')
      .select('department, project_manager_id, created_by')
      .eq('id', input.id)
      .maybeSingle()

    if (!canEditProject(user, existingProj?.created_by, existingProj?.department)) {
      return {
        success: false,
        statusCode: 403,
        error: 'Unauthorized: You do not have permission to edit this project.',
      }
    }

    const resolvedManagerId = input.managerId !== undefined ? input.managerId : input.project_manager_id

    const existingManagerId: string | null = existingProj?.project_manager_id || null
    if (resolvedManagerId !== undefined) {
      if ((resolvedManagerId || null) !== existingManagerId && !canChangeProjectManager(user)) {
        return {
          success: false,
          statusCode: 403,
          error: 'Only Admin, HR, or HOD can change the Project Manager.',
        }
      }
    }

    // Server-side active employee validation for Project Manager
    if (resolvedManagerId) {
      const pmValidation = await validateActiveEmployees([resolvedManagerId], admin)
      if (!pmValidation.allActive) {
        return {
          success: false,
          statusCode: 400,
          error: `Cannot assign inactive or deactivated employee as Project Manager (${pmValidation.inactiveNames.join(', ')}).`,
        }
      }
      if ((resolvedManagerId || null) !== existingManagerId) {
        const pmDeptValidation = await validateEmployeesForUserDepartment([resolvedManagerId], user, admin)
        if (!pmDeptValidation.allAllowed) {
          return {
            success: false,
            statusCode: 403,
            error: `Cannot assign Project Manager outside your department: ${pmDeptValidation.disallowedNames.join(', ')}.`,
          }
        }
      }
    }

    // Server-side active & department employee validation for Team Members
    if (input.team_members) {
      const uniqueMembers = Array.from(new Set(input.team_members))
      if (uniqueMembers.length > 0) {
        const membersValidation = await validateActiveEmployees(uniqueMembers, admin)
        if (!membersValidation.allActive) {
          return {
            success: false,
            statusCode: 400,
            error: `Cannot assign inactive or deactivated employee(s) to project team: ${membersValidation.inactiveNames.join(', ')}.`,
          }
        }

        const { data: currentMemberRows } = await admin
          .from('project_members')
          .select('user_id')
          .eq('project_id', input.id)
        const existingSet = new Set((currentMemberRows || []).map((m: any) => m.user_id))
        const newlyAddedMembers = uniqueMembers.filter((uid) => !existingSet.has(uid))

        if (newlyAddedMembers.length > 0) {
          const deptValidation = await validateEmployeesForUserDepartment(newlyAddedMembers, user, admin)
          if (!deptValidation.allAllowed) {
            return {
              success: false,
              statusCode: 403,
              error: `Cannot assign employee(s) outside your department: ${deptValidation.disallowedNames.join(', ')}.`,
            }
          }
        }
      }
    }

    const allocatedBudget = input.allocated_budget !== undefined
      ? (input.allocated_budget !== null && !isNaN(Number(input.allocated_budget)) ? Number(input.allocated_budget) : null)
      : undefined
    const budgetCurrency = input.budget_currency
    const budgetBreakdown = input.budget_breakdown
    const milestones = input.milestones !== undefined
      ? input.milestones.map((m, idx) => ({
          ...m,
          id: m.id || `ms-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        }))
      : undefined

    const updatePayload: Record<string, any> = {}
    if (input.name !== undefined) updatePayload.name = input.name.trim()
    if (input.client_id !== undefined) updatePayload.client_id = input.client_id
    if (input.description !== undefined) updatePayload.description = input.description?.trim() || null
    if (input.start_date !== undefined) updatePayload.start_date = input.start_date || null
    if (input.deadline !== undefined) updatePayload.deadline = input.deadline || null
    if (input.status !== undefined) updatePayload.status = input.status
    if (input.priority !== undefined) updatePayload.priority = input.priority
    if (input.department !== undefined) updatePayload.department = input.department?.trim() || null
    if (input.services !== undefined) {
      const validServiceSet = new Set(ALL_PROJECT_SERVICES)
      const cleanServices = Array.isArray(input.services)
        ? Array.from(new Set(input.services.map((s) => String(s).trim()).filter((s) => validServiceSet.has(s))))
        : []
      if (cleanServices.length === 0) {
        return { success: false, error: 'Select at least one service' }
      }
      updatePayload.services = cleanServices
      updatePayload.department = deriveDepartmentFromServices(cleanServices, input.department ?? user.department)
    }
    if (resolvedManagerId !== undefined) updatePayload.project_manager_id = resolvedManagerId || null
    if (input.objective !== undefined) updatePayload.objective = input.objective?.trim() || null
    if (input.notes !== undefined) updatePayload.notes = input.notes?.trim() || null
    if (!shouldSkipProjectsBudgetColumns()) {
      if (allocatedBudget !== undefined) updatePayload.allocated_budget = allocatedBudget
      if (budgetCurrency !== undefined) updatePayload.budget_currency = budgetCurrency
      if (budgetBreakdown !== undefined) updatePayload.budget_breakdown = budgetBreakdown
      if (milestones !== undefined) updatePayload.milestones = milestones
    }

    let updatedRow: any = null
    const { data: updated, error: updateErr } = await admin
      .from('projects')
      .update(updatePayload)
      .eq('id', input.id)
      .select()
      .single()

    if (updateErr) {
      if (isProjectsBudgetSchemaError(updateErr)) {
        markProjectsBudgetColumnsMissing()
        delete updatePayload.allocated_budget
        delete updatePayload.budget_currency
        delete updatePayload.budget_breakdown
        delete updatePayload.milestones
        const { data: retryUpdated, error: retryErr } = await admin
          .from('projects')
          .update(updatePayload)
          .eq('id', input.id)
          .select()
          .single()

        if (retryErr) {
          return { success: false, error: retryErr.message }
        }
        updatedRow = retryUpdated
      } else {
        return { success: false, error: updateErr.message }
      }
    } else {
      updatedRow = updated
    }

    // Save budget & milestones to store
    if (allocatedBudget !== undefined || budgetBreakdown !== undefined || milestones !== undefined) {
      const currentBudget = getProjectBudget(input.id) || {
        allocated_budget: null,
        budget_currency: 'INR',
        budget_breakdown: [],
        milestones: [],
      }
      saveProjectBudget(input.id, {
        allocated_budget: allocatedBudget !== undefined ? allocatedBudget : currentBudget.allocated_budget,
        budget_currency: budgetCurrency !== undefined ? budgetCurrency : currentBudget.budget_currency,
        budget_breakdown: budgetBreakdown !== undefined ? budgetBreakdown : currentBudget.budget_breakdown,
        milestones: milestones !== undefined ? milestones : (currentBudget.milestones || []),
      })
    }

    const currentSavedBudget = getProjectBudget(input.id)

    // Update members if provided with safe diffing
    if (input.team_members !== undefined) {
      const uniqueMembers = Array.from(new Set(input.team_members))
      const { data: existingMembers } = await admin
        .from('project_members')
        .select('id, user_id')
        .eq('project_id', input.id)

      const existingUserIds = (existingMembers || []).map((m: any) => m.user_id)
      const toRemove = existingUserIds.filter(id => !uniqueMembers.includes(id))
      const toAdd = uniqueMembers.filter(id => !existingUserIds.includes(id))

      if (toRemove.length > 0) {
        await admin
          .from('project_members')
          .delete()
          .eq('project_id', input.id)
          .in('user_id', toRemove)
      }

      if (toAdd.length > 0) {
        const memberRows = toAdd.map(uid => ({
          project_id: input.id,
          user_id: uid,
          role: uid === (updatedRow || updated)?.project_manager_id ? 'Project Manager' : 'Member',
        }))
        await admin.from('project_members').insert(memberRows)
      }
    }

    // Keep project_members roles in sync if manager changed
    if (resolvedManagerId !== undefined) {
      const activeManagerId = (updatedRow || updated)?.project_manager_id
      await admin
        .from('project_members')
        .update({ role: 'Member' })
        .eq('project_id', input.id)
      if (activeManagerId) {
        await admin
          .from('project_members')
          .update({ role: 'Project Manager' })
          .eq('project_id', input.id)
          .eq('user_id', activeManagerId)
      }
    }
    // Log activity
    await admin.from('project_activity').insert({
      project_id: input.id,
      user_id: user.id,
      activity_type: 'PROJECT_UPDATED',
      details: {
        updated_by: user.employee_name || user.email,
        updated_fields: Object.keys(updatePayload),
      },
    })

    // Sync linked unpaid Draft invoices when budget or milestones are updated
    const effectiveBudget =
      allocatedBudget !== undefined
        ? allocatedBudget
        : (currentSavedBudget?.allocated_budget ?? updatedRow?.allocated_budget ?? null)
    const effectiveMilestones =
      milestones !== undefined
        ? milestones
        : (currentSavedBudget?.milestones ?? updatedRow?.milestones ?? [])

    let invoiceWarnings: string[] = []
    if (
      canViewProjectBudget(user) &&
      (milestones !== undefined || allocatedBudget !== undefined || input.name !== undefined || input.client_id !== undefined || input.deadline !== undefined) &&
      effectiveMilestones &&
      effectiveMilestones.length > 0
    ) {
      const effectiveClientId = updatedRow?.client_id || input.client_id
      let effectiveClientName = 'Client'
      if (effectiveClientId) {
        const { data: cRow } = await admin
          .from('clients')
          .select('name')
          .eq('id', effectiveClientId)
          .single()
        if (cRow?.name) effectiveClientName = cRow.name
      }

      const syncRes = await syncProjectInvoices({
        projectId: input.id,
        projectName: updatedRow?.name || input.name?.trim() || 'Project',
        clientId: effectiveClientId || '',
        clientName: effectiveClientName,
        allocatedBudget: effectiveBudget,
        milestones: effectiveMilestones || [],
        startDate: updatedRow?.start_date ?? input.start_date,
        deadline: updatedRow?.deadline ?? input.deadline,
        userId: user.id,
      })
      if (syncRes.success && syncRes.data?.warnings?.length) {
        invoiceWarnings = syncRes.data.warnings
      }
    }

    revalidatePath('/projects')
    revalidatePath(`/projects/${input.id}`)
    revalidatePath('/dashboard')
    revalidatePath('/accounting/invoices')

    const {
      allocated_budget: _omitBudget,
      budget_currency: _omitCurrency,
      budget_breakdown: _omitBreakdown,
      milestones: _omitMilestones,
      ...safeUpdatedRow
    } = updatedRow as any

    const returnProject: Project = canViewProjectBudget(user)
      ? {
          ...(updatedRow as Project),
          allocated_budget: currentSavedBudget?.allocated_budget ?? (updatedRow?.allocated_budget ?? null),
          budget_currency: currentSavedBudget?.budget_currency || (updatedRow?.budget_currency || 'INR'),
          budget_breakdown: currentSavedBudget?.budget_breakdown || (updatedRow?.budget_breakdown || []),
          milestones: effectiveMilestones,
        }
      : (safeUpdatedRow as Project)

    return {
      success: true,
      data: returnProject,
      ...(invoiceWarnings.length > 0 ? { warnings: invoiceWarnings } : {}),
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update project' }
  }
}

const NAV_ACCESS_CACHE_TTL_MS = 30_000
const navTasksCache = new Map<string, { value: boolean; expiresAt: number }>()
const navProjectAccessCache = new Map<string, { value: boolean; expiresAt: number }>()

export async function invalidateEmployeeNavAccessCache(userId?: string): Promise<void> {
  if (userId) {
    navTasksCache.delete(userId)
    navProjectAccessCache.delete(userId)
    return
  }
  navTasksCache.clear()
  navProjectAccessCache.clear()
}

/**
 * Check if the user has any tasks assigned to them.
 * Cached per-request and short-lived TTL (30s) per user to prevent duplicate queries on layout navigations.
 */
const internalCheckEmployeeHasTasks = cache(async (userId: string): Promise<boolean> => {
  if (process.env.NODE_ENV !== 'test' && process.env.VITEST !== 'true') {
    const cached = navTasksCache.get(userId)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value
    }
  }
  try {
    const admin = await createAdminClient()
    const { data: taCheck } = await admin.from('task_assignees').select('id').eq('user_id', userId).limit(1)
    const result = !!(taCheck && taCheck.length > 0)
    if (process.env.NODE_ENV !== 'test' && process.env.VITEST !== 'true') {
      navTasksCache.set(userId, { value: result, expiresAt: Date.now() + NAV_ACCESS_CACHE_TTL_MS })
    }
    return result
  } catch (err) {
    console.error('Error checking task assignment:', err)
    return false
  }
})

export async function checkEmployeeHasTasks(userId: string): Promise<boolean> {
  return internalCheckEmployeeHasTasks(userId)
}

const internalCheckEmployeeProjectAccess = cache(async (userId: string): Promise<boolean> => {
  if (process.env.NODE_ENV !== 'test' && process.env.VITEST !== 'true') {
    const cached = navProjectAccessCache.get(userId)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value
    }
  }
  try {
    const admin = await createAdminClient()

    // Parallel check across project manager, project members, and task assignees
    const [pCheck, mCheck, hasTasks] = await Promise.all([
      admin.from('projects').select('id').eq('project_manager_id', userId).limit(1),
      admin.from('project_members').select('id').eq('user_id', userId).limit(1),
      internalCheckEmployeeHasTasks(userId)
    ])

    const result = Boolean(
      (pCheck.data && pCheck.data.length > 0) ||
      (mCheck.data && mCheck.data.length > 0) ||
      hasTasks
    )
    if (process.env.NODE_ENV !== 'test' && process.env.VITEST !== 'true') {
      navProjectAccessCache.set(userId, { value: result, expiresAt: Date.now() + NAV_ACCESS_CACHE_TTL_MS })
    }
    return result
  } catch (err) {
    console.error('Error checking project access:', err)
    return false
  }
})

export async function checkEmployeeProjectAccess(userId: string): Promise<boolean> {
  return internalCheckEmployeeProjectAccess(userId)
}

/**
 * Assign / update members for a project.
 * Uses the canonical employee data model and validates active employees.
 * Authorized for Admin, Manager, HOD, and the project's manager.
 */
export async function assignProjectMembersAction(
  projectId: string,
  memberIds: string[],
  managerId?: string | null
): Promise<{ success: boolean; data?: ProjectMember[]; error?: string; statusCode?: number }> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, statusCode: 401, error: 'Authentication required' }
    }

    const admin = await createAdminClient()

    // 1. Fetch project to verify existence and check permissions
    const { data: project, error: pErr } = await admin
      .from('projects')
      .select('id, name, project_manager_id, created_by')
      .eq('id', projectId)
      .single()

    if (pErr || !project) {
      return { success: false, error: 'Project not found.' }
    }

    // 2. Permission check: Admin, Manager, HOD, or assigned Project Manager
    if (!canAssignProjectMembers(user, project)) {
      return { success: false, error: 'Unauthorized: Only authorized users can manage project members.' }
    }

    const frozenError = await assertProjectNotFrozen(projectId, user, admin)
    if (frozenError) {
      return { success: false, error: frozenError }
    }

    if (managerId !== undefined && (managerId || null) !== (project.project_manager_id || null) && !canChangeProjectManager(user)) {
      return { success: false, error: 'Only Admin, HR, or HOD can change the Project Manager.' }
    }

    if (managerId) {
      const pmValidation = await validateActiveEmployees([managerId], admin)
      if (!pmValidation.allActive) {
        return {
          success: false,
          error: `Cannot assign inactive or deactivated employee as Project Manager (${pmValidation.inactiveNames.join(', ')}).`,
        }
      }
    }

    // 3. Validate member UUIDs
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    const rawIds = Array.isArray(memberIds) ? memberIds : []
    const uniqueMemberIds = Array.from(new Set(rawIds.filter(Boolean)))

    for (const uid of uniqueMemberIds) {
      if (!uuidRegex.test(uid)) {
        return { success: false, error: `Invalid employee ID format: ${uid}` }
      }
    }

    // 4. Validate active employees server-side
    if (uniqueMemberIds.length > 0) {
      const validation = await validateActiveEmployees(uniqueMemberIds, admin)
      if (!validation.allActive) {
        return {
          success: false,
          error: `Cannot assign inactive or deactivated employee(s) to project: ${validation.inactiveNames.join(', ')}.`,
        }
      }
    }

    // 5. Query existing project members for safe diffing
    const { data: existingMembers, error: exErr } = await admin
      .from('project_members')
      .select('id, user_id, role')
      .eq('project_id', projectId)

    if (exErr) {
      return { success: false, error: exErr.message }
    }

    const existingUserIds = (existingMembers || []).map((m: any) => m.user_id)
    const toRemove = existingUserIds.filter(id => !uniqueMemberIds.includes(id))
    const toAdd = uniqueMemberIds.filter(id => !existingUserIds.includes(id))

    const idsToCheckDept = Array.from(
      new Set([
        ...toAdd,
        ...(managerId && managerId !== project.project_manager_id ? [managerId] : []),
      ])
    )
    if (idsToCheckDept.length > 0) {
      const deptValidation = await validateEmployeesForUserDepartment(idsToCheckDept, user, admin)
      if (!deptValidation.allAllowed) {
        return {
          success: false,
          statusCode: 403,
          error: `Cannot assign employee(s) outside your department: ${deptValidation.disallowedNames.join(', ')}.`,
        }
      }
    }

    // 6. Delete removed members
    if (toRemove.length > 0) {
      const { error: delErr } = await admin
        .from('project_members')
        .delete()
        .eq('project_id', projectId)
        .in('user_id', toRemove)

      if (delErr) {
        return { success: false, error: `Failed to remove member: ${delErr.message}` }
      }
    }

    // 7. Insert added members
    if (toAdd.length > 0) {
      const rowsToInsert = toAdd.map(uid => ({
        project_id: projectId,
        user_id: uid,
        role: uid === project.project_manager_id ? 'Project Manager' : 'Member',
      }))
      const { error: insErr } = await admin
        .from('project_members')
        .insert(rowsToInsert)

      if (insErr) {
        return { success: false, error: `Failed to add member: ${insErr.message}` }
      }
    }

    // 7b. Update Project Manager on project and sync member roles if managerId was provided
    if (managerId !== undefined) {
      await admin
        .from('projects')
        .update({ project_manager_id: managerId || null })
        .eq('id', projectId)

      await admin
        .from('project_members')
        .update({ role: 'Member' })
        .eq('project_id', projectId)

      if (managerId) {
        await admin
          .from('project_members')
          .update({ role: 'Project Manager' })
          .eq('project_id', projectId)
          .eq('user_id', managerId)
      }
    }

    // 8. Log project activity
    await admin.from('project_activity').insert({
      project_id: projectId,
      user_id: user.id,
      activity_type: 'PROJECT_MEMBERS_UPDATED',
      details: {
        updated_by: user.employee_name || user.email,
        added_count: toAdd.length,
        removed_count: toRemove.length,
        total_members: uniqueMemberIds.length,
      },
    })

    // 9. Revalidate cache
    revalidatePath('/projects')
    revalidatePath(`/projects/${projectId}`)
    revalidatePath('/dashboard')

    // 10. Fetch updated members with profiles and photos
    const { data: updatedMembers } = await admin
      .from('project_members')
      .select(`
        id, project_id, user_id, role, created_at,
        profile:profiles(id, first_name, last_name, employee_id, designation, department)
      `)
      .eq('project_id', projectId)

    const profilesList = (updatedMembers || []).map((m: any) => m.profile).filter(Boolean)
    await attachProfilePhotos(admin, profilesList)

    const mappedMembers: ProjectMember[] = (updatedMembers || []).map((m: any) => ({
      id: m.id,
      project_id: m.project_id,
      user_id: m.user_id,
      role: m.role,
      created_at: m.created_at,
      profile: Array.isArray(m.profile) ? m.profile[0] : m.profile,
    }))

    return {
      success: true,
      data: mappedMembers,
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update project members' }
  }
}

/**
 * Remove an individual member from a project.
 */
export async function removeProjectMemberAction(
  projectId: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const admin = await createAdminClient()
    const { data: project } = await admin
      .from('projects')
      .select('id, project_manager_id, created_by')
      .eq('id', projectId)
      .single()

    if (!project) return { success: false, error: 'Project not found.' }

    if (!canAssignProjectMembers(user, project)) {
      return { success: false, error: 'Unauthorized: Only authorized users can manage project members.' }
    }

    const frozenError = await assertProjectNotFrozen(projectId, user, admin)
    if (frozenError) {
      return { success: false, error: frozenError }
    }

    const { error: delErr } = await admin
      .from('project_members')
      .delete()
      .eq('project_id', projectId)
      .eq('user_id', userId)

    if (delErr) {
      return { success: false, error: delErr.message }
    }

    await admin.from('project_activity').insert({
      project_id: projectId,
      user_id: user.id,
      activity_type: 'PROJECT_MEMBER_REMOVED',
      details: {
        removed_user_id: userId,
        updated_by: user.employee_name || user.email,
      },
    })

    revalidatePath('/projects')
    revalidatePath(`/projects/${projectId}`)

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to remove project member' }
  }
}

/**
 * Fetch assigned members for a project.
 */
export async function getProjectMembers(projectId: string): Promise<{
  success: boolean
  data?: ProjectMember[]
  error?: string
}> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const admin = await createAdminClient()
    const { data: members, error } = await admin
      .from('project_members')
      .select(`
        id, project_id, user_id, role, created_at,
        profile:profiles(id, first_name, last_name, employee_id, designation, department)
      `)
      .eq('project_id', projectId)

    if (error) {
      return { success: false, error: error.message }
    }

    const profilesList = (members || []).map((m: any) => m.profile).filter(Boolean)
    await attachProfilePhotos(admin, profilesList)

    // Attach employment_type from employee_onboarding (without exposing salary/financial fields)
    const memberEmpIds = Array.from(
      new Set(profilesList.map((p: any) => p?.employee_id).filter(Boolean))
    ) as string[]
    if (memberEmpIds.length > 0) {
      const { data: onbTypes } = await admin
        .from('employee_onboarding')
        .select('employee_id_number, employment_type')
        .in('employee_id_number', memberEmpIds)
      const typeMap = new Map<string, string | null>(
        (onbTypes || []).map((o: any) => [o.employee_id_number, o.employment_type || null])
      )
      for (const p of profilesList as any[]) {
        if (p?.employee_id) {
          p.employment_type = typeMap.get(p.employee_id) ?? null
        }
      }
    }

    const mappedMembers: ProjectMember[] = (members || []).map((m: any) => ({
      id: m.id,
      project_id: m.project_id,
      user_id: m.user_id,
      role: m.role,
      created_at: m.created_at,
      profile: Array.isArray(m.profile) ? m.profile[0] : m.profile,
    }))

    return { success: true, data: mappedMembers }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch project members' }
  }
}

/**
 * Freeze or Unfreeze a Project (Admin only).
 */
export async function toggleProjectFreezeAction(
  projectId: string,
  freeze: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }
    if (!isUserAdmin(user)) {
      return { success: false, error: 'Unauthorized: Only Admin can freeze or unfreeze projects.' }
    }

    const admin = await createAdminClient()
    const updateData = freeze
      ? { is_frozen: true, frozen_at: new Date().toISOString(), frozen_by: user.id }
      : { is_frozen: false, frozen_at: null, frozen_by: null }

    const { error } = await admin
      .from('projects')
      .update(updateData)
      .eq('id', projectId)

    if (error) throw error

    await admin.from('project_activity').insert({
      project_id: projectId,
      user_id: user.id,
      activity_type: freeze ? 'PROJECT_FROZEN' : 'PROJECT_UNFROZEN',
      details: {
        updated_by: user.employee_name || user.email,
      },
    })

    revalidatePath('/projects')
    revalidatePath(`/projects/${projectId}`)
    revalidatePath('/dashboard')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update project freeze state' }
  }
}

/**
 * Delete a Project (Admin only).
 */
export async function deleteProjectAction(projectId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    if (!isUserAdmin(user)) {
      return { success: false, error: 'Unauthorized: Only Admin can delete projects.' }
    }

    const admin = await createAdminClient()

    // Clean up dependent tables if needed
    await admin.from('project_members').delete().eq('project_id', projectId)
    await admin.from('project_documents').delete().eq('project_id', projectId)
    await admin.from('tasks').delete().eq('project_id', projectId)
    await admin.from('project_activities').delete().eq('project_id', projectId)

    const { error } = await admin.from('projects').delete().eq('id', projectId)
    if (error) throw error

    revalidatePath('/projects')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete project' }
  }
}



