'use server'

import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { canManageTasks, canUpdateTaskStatus } from '@/lib/permissions/project-management'
import { assertProjectNotFrozen } from '@/lib/actions/projects'
import { Task, TaskStatus, TaskPriority, TaskComment, TaskChecklistItem } from '@/types/project-management'
import { revalidatePath } from 'next/cache'
import { attachProfilePhotos } from '@/lib/utils/profile-photos'
import { validateActiveEmployees } from '@/lib/services/employee-eligibility'
import {
  DAILY_WORKING_HOURS_LIMIT,
  doesTaskApplyToDate,
  getDailyWorkingHoursLimit,
  getTargetTaskDates,
  roundHours,
  type MemberAvailabilityInfo,
} from '@/lib/utils/task-hours'
import { isPartTimeEmployment } from '@/lib/utils/time'

export interface ChecklistInputItem {
  id?: string
  title: string
  is_completed?: boolean
  order_index?: number
  due_date?: string | null
}

export interface CreateTaskInput {
  title: string
  description?: string | null
  project_id: string
  priority?: TaskPriority
  status?: TaskStatus
  start_date?: string | null
  due_date?: string | null
  estimated_hours?: number | null
  worked_hours?: number | null
  dependencies?: string[]
  attachments?: Array<{ name: string; url: string; size?: number }>
  assignees?: string[] // user UUIDs
  checklist?: ChecklistInputItem[]
}

export interface UpdateTaskInput extends Partial<CreateTaskInput> {
  id: string
}

// Feature flag: set USE_LEGACY_CHECKLIST_FALLBACK='false' once 20261016000000_create_task_checklists.sql is applied
const USE_LEGACY_CHECKLIST_FALLBACK = process.env.USE_LEGACY_CHECKLIST_FALLBACK !== 'false'
const isTaskChecklistsTableAvailable = process.env.USE_LEGACY_CHECKLIST_FALLBACK === 'false'

/**
 * Fetch checklists for multiple task IDs.
 * Queries `task_checklists` table with graceful fallback to `attachments` JSON if migration isn't applied yet.
 */
async function fetchChecklistsForTasks(
  admin: any,
  taskIds: string[],
  rawTasks?: any[]
): Promise<Map<string, TaskChecklistItem[]>> {
  const map = new Map<string, TaskChecklistItem[]>()
  if (!taskIds || taskIds.length === 0) return map

  if (isTaskChecklistsTableAvailable) {
    try {
      let { data, error } = await admin
        .from('task_checklists')
        .select('id, task_id, title, is_completed, order_index, due_date, created_at, updated_at')
        .in('task_id', taskIds)
        .order('order_index', { ascending: true })

      if (error && USE_LEGACY_CHECKLIST_FALLBACK) {
        // Graceful fallback if due_date column is not migrated yet
        const retry = await admin
          .from('task_checklists')
          .select('id, task_id, title, is_completed, order_index, created_at, updated_at')
          .in('task_id', taskIds)
          .order('order_index', { ascending: true })
        if (!retry.error && retry.data) {
          data = retry.data
          error = null
        }
      }

      if (!error && data && data.length > 0) {
        for (const item of data) {
          if (!map.has(item.task_id)) {
            map.set(item.task_id, [])
          }
          map.get(item.task_id)!.push({
            id: item.id,
            task_id: item.task_id,
            title: item.title,
            is_completed: !!item.is_completed,
            order_index: item.order_index,
            due_date: item.due_date || null,
            created_at: item.created_at,
            updated_at: item.updated_at,
          })
        }
        return map
      }
    } catch { }
  }

  // Fallback: Check if stored in attachments metadata (only when legacy fallback is enabled)
  if (USE_LEGACY_CHECKLIST_FALLBACK && rawTasks) {
          for (const task of rawTasks) {
            const attachments = Array.isArray(task.attachments) ? task.attachments : []
            const metaItem = attachments.find((a: any) => a && a.name === '__CHECKLIST__')
            if (metaItem && metaItem.url) {
              try {
                const parsed = JSON.parse(metaItem.url)
                if (Array.isArray(parsed)) {
                  map.set(task.id, parsed.map((p: any, i: number) => ({
                    id: p.id || `chk-${task.id}-${i}`,
                    task_id: task.id,
                    title: p.title || '',
                    is_completed: !!p.is_completed,
                    order_index: p.order_index ?? i,
                    due_date: p.due_date || null,
                    created_at: p.created_at,
                    updated_at: p.updated_at,
                  })))
                }
              } catch { }
            }
          }
        }

        return map
      }

      /**
       * Persists checklist items for a given task.
       * Tries `task_checklists` table first; if unavailable, stores in `tasks.attachments` fallback.
       */
      async function saveChecklistItems(
        admin: any,
        taskId: string,
        items: ChecklistInputItem[],
        currentAttachments?: any[]
      ): Promise<TaskChecklistItem[]> {
        const sanitizedItems = items
          .filter(it => it && it.title && it.title.trim())
          .map((it, idx) => ({
            id: it.id && !it.id.startsWith('temp-') ? it.id : undefined,
            task_id: taskId,
            title: it.title.trim(),
            is_completed: !!it.is_completed,
            order_index: it.order_index ?? idx,
            due_date: it.due_date || null,
          }))

        let tableSuccess = false
        if (isTaskChecklistsTableAvailable) {
          try {
            const { error: delErr } = await admin
              .from('task_checklists')
              .delete()
              .eq('task_id', taskId)

            if (!delErr) {
              if (sanitizedItems.length > 0) {
                let { data: inserted, error: insErr } = await admin
                  .from('task_checklists')
                  .insert(sanitizedItems.map(s => ({
                    ...(s.id ? { id: s.id } : {}),
                    task_id: s.task_id,
                    title: s.title,
                    due_date: s.due_date,
                    is_completed: s.is_completed,
                    order_index: s.order_index,
                  })))
                  .select()

                if (insErr && USE_LEGACY_CHECKLIST_FALLBACK) {
                  // If due_date column does not exist yet in DB, retry without due_date column
                  const retry = await admin
                    .from('task_checklists')
                    .insert(sanitizedItems.map(s => ({
                      ...(s.id ? { id: s.id } : {}),
                      task_id: s.task_id,
                      title: s.title,
                      is_completed: s.is_completed,
                      order_index: s.order_index,
                    })))
                    .select()
                  if (!retry.error && retry.data) {
                    inserted = retry.data.map((item: any, i: number) => ({
                      ...item,
                      due_date: sanitizedItems[i]?.due_date || null,
                    }))
                    insErr = null
                  }
                }

                if (!insErr && inserted) {
                  tableSuccess = true
                  return inserted as TaskChecklistItem[]
                }
              } else {
                tableSuccess = true
                return []
              }
            }
          } catch { }
        }

              // If legacy fallback is disabled, return sanitized items without mutating attachments
              if (!USE_LEGACY_CHECKLIST_FALLBACK) {
                return []
              }

              // Fallback storage in tasks.attachments metadata
              const cleanAttachments = (currentAttachments || []).filter((a: any) => a && a.name !== '__CHECKLIST__')
              const checklistData: TaskChecklistItem[] = sanitizedItems.map((s, i) => ({
                id: s.id || `chk-${Date.now()}-${i}`,
                task_id: taskId,
                title: s.title,
                due_date: s.due_date,
                is_completed: s.is_completed,
                order_index: s.order_index,
              }))

              const updatedAttachments = [
                ...cleanAttachments,
                ...(checklistData.length > 0 ? [{ name: '__CHECKLIST__', url: JSON.stringify(checklistData) }] : [])
              ]

              await admin
                .from('tasks')
                .update({ attachments: updatedAttachments })
                .eq('id', taskId)

              return checklistData
            }

async function generateTaskId(): Promise<string> {
              const admin = await createAdminClient()
              const { data } = await admin
                .from('tasks')
                .select('task_id_display')
                .order('created_at', { ascending: false })
                .limit(10)

              let maxNum = 0
              if (data) {
                for (const row of data) {
                  const match = row.task_id_display?.match(/^TSK-(\d+)$/i)
                  if (match) {
                    const num = parseInt(match[1], 10)
                    if (num > maxNum) maxNum = num
                  }
                }
              }

              return `TSK-${String(maxNum + 1).padStart(3, '0')}`
            }

            /**
             * Fetch tasks for Kanban board or project details.
             */
            export async function getTasks(filters?: {
              projectId?: string
              status?: string
              priority?: string
              search?: string
              limit?: number
              offset?: number
            }): Promise<{ success: boolean; data: Task[]; error?: string }> {
              try {
                const user = await getCurrentUser()
                if (!user) {
                  return { success: false, data: [], error: 'Authentication required' }
                }

                const admin = await createAdminClient()

                const isPrivileged = user.role === 'Admin' || user.role === 'HR' || user.is_hod
                let allowedTaskIds: string[] | null = null

                if (!isPrivileged) {
                  const { data: userTasks } = await admin
                    .from('task_assignees')
                    .select('task_id')
                    .eq('user_id', user.id)

                  allowedTaskIds = (userTasks || []).map((t: any) => t.task_id)

                  if (allowedTaskIds.length === 0) {
                    return { success: true, data: [] }
                  }
                }

                let query = admin
                  .from('tasks')
                  .select(`
        id, task_id_display, title, description, project_id, priority, status, start_date, due_date, estimated_hours, worked_hours, dependencies, attachments, order_index, created_by, created_at, updated_at,
        project:projects(id, name),
        assignees:task_assignees(
          id, user_id, assigned_at,
          profile:profiles!task_assignees_user_id_fkey(id, first_name, last_name, employee_id)
        ),
        comments:task_comments(
          id, user_id, comment, created_at, updated_at,
          user_profile:profiles(id, first_name, last_name)
        )
      `)
                  .order('order_index', { ascending: true })
                  .order('created_at', { ascending: false })

                if (filters?.projectId && filters.projectId !== 'ALL') {
                  query = query.eq('project_id', filters.projectId)
                }

                if (filters?.status && filters.status !== 'ALL') {
                  query = query.eq('status', filters.status)
                }

                if (filters?.priority && filters.priority !== 'ALL') {
                  query = query.eq('priority', filters.priority)
                }

                if (filters?.search) {
                  query = query.ilike('title', `%${filters.search}%`)
                }

                if (allowedTaskIds) {
                  query = query.in('id', allowedTaskIds)
                }

                const limit = filters?.limit ?? 500
                if (filters?.offset !== undefined) {
                  query = query.range(filters.offset, filters.offset + limit - 1)
                } else {
                  query = query.limit(limit)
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
                  ; (data || []).forEach((row: any) => {
                    ; (row.assignees || []).forEach((a: any) => {
                      if (a.profile) allProfiles.push(a.profile)
                    })
                      ; (row.comments || []).forEach((c: any) => {
                        if (c.user_profile) allProfiles.push(c.user_profile)
                      })
                  })
                const now = new Date()
                const taskIds = (data || []).map((row: any) => row.id)
                const [, checklistMap] = await Promise.all([
                  attachProfilePhotos(admin, allProfiles),
                  fetchChecklistsForTasks(admin, taskIds, data),
                ])

                const tasks: Task[] = (data || []).map((row: any) => {
                  const is_overdue = row.due_date && new Date(row.due_date) < now && row.status !== 'DONE'
                  const taskChecklist = checklistMap.get(row.id) || []
                  const attachments = (row.attachments || []).filter((a: any) => a && a.name !== '__CHECKLIST__')
                  return {
                    id: row.id,
                    task_id_display: row.task_id_display,
                    title: row.title,
                    description: row.description,
                    project_id: row.project_id,
                    project_name: row.projects?.name || row.project?.name || null,
                    priority: row.priority,
                    status: row.status,
                    start_date: row.start_date,
                    due_date: row.due_date,
                    estimated_hours: row.estimated_hours ? Number(row.estimated_hours) : null,
                    worked_hours: row.worked_hours ? Number(row.worked_hours) : null,
                    dependencies: row.dependencies || [],
                    attachments,
                    order_index: row.order_index || 0,
                    created_by: row.created_by,
                    created_at: row.created_at,
                    updated_at: row.updated_at,
                    assignees: row.assignees || [],
                    comments: row.comments || [],
                    comments_count: (row.comments || []).length,
                    is_overdue: !!is_overdue,
                    checklist: taskChecklist,
                    checklist_total: taskChecklist.length,
                    checklist_completed: taskChecklist.filter(c => c.is_completed).length,
                  }
                })

                return { success: true, data: tasks }
              } catch (err: any) {
                return { success: false, data: [], error: err.message || 'Failed to fetch tasks' }
              }
            }

            /**
             * Fetch a single task by ID with full relations (project, assignees, comments, checklist).
             */
            export async function getTaskByIdAction(taskId: string): Promise<{
              success: boolean
              data?: Task
              error?: string
            }> {
              try {
                const user = await getCurrentUser()
                if (!user) {
                  return { success: false, error: 'Authentication required' }
                }

                const admin = await createAdminClient()

                const { data: row, error } = await admin
                  .from('tasks')
                  .select(`
        *,
        project:projects(id, name),
        assignees:task_assignees(
          id, user_id, assigned_at,
          profile:profiles!task_assignees_user_id_fkey(id, first_name, last_name, employee_id)
        ),
        comments:task_comments(
          id, user_id, comment, created_at, updated_at,
          user_profile:profiles(id, first_name, last_name)
        )
      `)
                  .eq('id', taskId)
                  .single()

                if (error || !row) {
                  return { success: false, error: error?.message || 'Task not found' }
                }

                const allProfiles: any[] = []
                  ; (row.assignees || []).forEach((a: any) => {
                    if (a.profile) allProfiles.push(a.profile)
                  })
                  ; (row.comments || []).forEach((c: any) => {
                    if (c.user_profile) allProfiles.push(c.user_profile)
                  })
                await attachProfilePhotos(admin, allProfiles)

                const checklistMap = await fetchChecklistsForTasks(admin, [taskId], [row])
                const taskChecklist = checklistMap.get(taskId) || []
                const now = new Date()
                const is_overdue = row.due_date && new Date(row.due_date) < now && row.status !== 'DONE'
                const attachments = (row.attachments || []).filter((a: any) => a && a.name !== '__CHECKLIST__')

                const sortedComments = (row.comments || []).sort(
                  (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
                )

                const taskData: Task = {
                  id: row.id,
                  task_id_display: row.task_id_display,
                  title: row.title,
                  description: row.description,
                  project_id: row.project_id,
                  project_name: row.projects?.name || row.project?.name || null,
                  priority: row.priority,
                  status: row.status,
                  start_date: row.start_date,
                  due_date: row.due_date,
                  estimated_hours: row.estimated_hours ? Number(row.estimated_hours) : null,
                  worked_hours: row.worked_hours ? Number(row.worked_hours) : null,
                  dependencies: row.dependencies || [],
                  attachments,
                  order_index: row.order_index || 0,
                  created_by: row.created_by,
                  created_at: row.created_at,
                  updated_at: row.updated_at,
                  assignees: row.assignees || [],
                  comments: sortedComments,
                  comments_count: (row.comments || []).length,
                  is_overdue: !!is_overdue,
                  checklist: taskChecklist,
                  checklist_total: taskChecklist.length,
                  checklist_completed: taskChecklist.filter((c: any) => c.is_completed).length,
                }

                return { success: true, data: taskData }
              } catch (err: any) {
                return { success: false, error: err.message || 'Failed to fetch task details' }
              }
            }

            /**
             * Fetch tasks for the current logged-in employee:
             * Categorized into Today, Pending, Overdue, Recently Assigned, Completed, and associated Projects.
             */
            export async function getMyTasks(): Promise<{
              success: boolean
              data?: {
                todayTasks: Task[]
                upcomingTasks: Task[]
                pendingTasks: Task[]
                overdueTasks: Task[]
                recentlyAssignedTasks: Task[]
                completedTasks: Task[]
                allAssignedTasks: Task[]
                userProjects: Array<{ id: string; name: string; taskCount: number }>
              }
              error?: string
            }> {
              try {
                const user = await getCurrentUser()
                if (!user) {
                  return { success: false, error: 'Authentication required' }
                }

                const admin = await createAdminClient()

                // 1. Get task IDs assigned to the user
                const { data: assignments, error: assignErr } = await admin
                  .from('task_assignees')
                  .select('task_id, assigned_at')
                  .eq('user_id', user.id)

                if (assignErr) {
                  if (assignErr.code === 'PGRST205' || assignErr.message.includes('does not exist')) {
                    return {
                      success: true,
                      data: {
                        todayTasks: [],
                        upcomingTasks: [],
                        pendingTasks: [],
                        overdueTasks: [],
                        recentlyAssignedTasks: [],
                        completedTasks: [],
                        allAssignedTasks: [],
                        userProjects: [],
                      }
                    }
                  }
                  return { success: false, error: assignErr.message }
                }

                const taskIds = (assignments || []).map(a => a.task_id)

                if (taskIds.length === 0) {
                  return {
                    success: true,
                    data: {
                      todayTasks: [],
                      upcomingTasks: [],
                      pendingTasks: [],
                      overdueTasks: [],
                      recentlyAssignedTasks: [],
                      completedTasks: [],
                      allAssignedTasks: [],
                      userProjects: [],
                    }
                  }
                }

                // 2. Fetch full tasks
                const { data: tasksData, error: tasksErr } = await admin
                  .from('tasks')
                  .select(`
        *,
        project:projects(id, name),
        assignees:task_assignees(
          id, user_id, assigned_at,
          profile:profiles!task_assignees_user_id_fkey(id, first_name, last_name, employee_id)
        ),
        comments:task_comments(
          id, user_id, comment, created_at,
          user_profile:profiles(id, first_name, last_name)
        )
      `)
                  .in('id', taskIds)
                  .order('due_date', { ascending: true })

                if (tasksErr) {
                  return { success: false, error: tasksErr.message }
                }

                // Collect all profiles to fetch photos
                const allProfiles: any[] = []
                  ; (tasksData || []).forEach((row: any) => {
                    ; (row.assignees || []).forEach((a: any) => {
                      if (a.profile) allProfiles.push(a.profile)
                    })
                      ; (row.comments || []).forEach((c: any) => {
                        if (c.user_profile) allProfiles.push(c.user_profile)
                      })
                  })
                const now = new Date()
                const todayStr = now.toISOString().split('T')[0]
                const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

                const [, checklistMap] = await Promise.all([
                  attachProfilePhotos(admin, allProfiles),
                  fetchChecklistsForTasks(admin, taskIds, tasksData),
                ])

                const allAssignedTasks: Task[] = (tasksData || []).map((row: any) => {
                  const is_overdue = row.due_date && row.due_date < todayStr && row.status !== 'DONE'
                  const taskChecklist = checklistMap.get(row.id) || []
                  const attachments = (row.attachments || []).filter((a: any) => a && a.name !== '__CHECKLIST__')
                  return {
                    id: row.id,
                    task_id_display: row.task_id_display,
                    title: row.title,
                    description: row.description,
                    project_id: row.project_id,
                    project_name: row.project?.name || null,
                    priority: row.priority,
                    status: row.status,
                    start_date: row.start_date,
                    due_date: row.due_date,
                    estimated_hours: row.estimated_hours ? Number(row.estimated_hours) : null,
                    worked_hours: row.worked_hours ? Number(row.worked_hours) : null,
                    dependencies: row.dependencies || [],
                    attachments,
                    order_index: row.order_index || 0,
                    created_by: row.created_by,
                    created_at: row.created_at,
                    updated_at: row.updated_at,
                    assignees: row.assignees || [],
                    comments: row.comments || [],
                    comments_count: (row.comments || []).length,
                    is_overdue: !!is_overdue,
                    checklist: taskChecklist,
                    checklist_total: taskChecklist.length,
                    checklist_completed: taskChecklist.filter(c => c.is_completed).length,
                  }
                })

                const todayTasks = allAssignedTasks.filter(t => t.due_date === todayStr && t.status !== 'DONE')
                const upcomingTasks = allAssignedTasks.filter(t => t.due_date && t.due_date > todayStr && t.status !== 'DONE')
                const pendingTasks = allAssignedTasks.filter(t => !t.due_date && t.status !== 'DONE')
                const overdueTasks = allAssignedTasks.filter(t => t.due_date && t.due_date < todayStr && t.status !== 'DONE')
                const completedTasks = allAssignedTasks.filter(t => t.status === 'DONE')

                const assignmentDateMap = new Map<string, Date>()
                for (const a of assignments) {
                  assignmentDateMap.set(a.task_id, new Date(a.assigned_at))
                }

                const recentlyAssignedTasks = allAssignedTasks.filter(t => {
                  const assignedAt = assignmentDateMap.get(t.id)
                  return assignedAt && assignedAt >= sevenDaysAgo
                })

                // Group projects
                const projectMap = new Map<string, { id: string; name: string; taskCount: number }>()
                for (const t of allAssignedTasks) {
                  if (t.project_id) {
                    const existing = projectMap.get(t.project_id) || {
                      id: t.project_id,
                      name: t.project_name || 'Unknown Project',
                      taskCount: 0,
                    }
                    existing.taskCount += 1
                    projectMap.set(t.project_id, existing)
                  }
                }

                return {
                  success: true,
                  data: {
                    todayTasks,
                    upcomingTasks,
                    pendingTasks,
                    overdueTasks,
                    recentlyAssignedTasks,
                    completedTasks,
                    allAssignedTasks,
                    userProjects: Array.from(projectMap.values()),
                  }
                }
              } catch (err: any) {
                return { success: false, error: err.message || 'Failed to fetch personal tasks' }
              }
            }

            async function fetchEmployeeEmploymentTypes(
              admin: any,
              userIds: string[]
            ): Promise<Map<string, string | null>> {
              const typeByUserId = new Map<string, string | null>()
              const uniqueIds = Array.from(new Set(userIds.filter(Boolean)))
              if (uniqueIds.length === 0) return typeByUserId

              const { data: profiles } = await admin
                .from('profiles')
                .select('id, employee_id')
                .in('id', uniqueIds)

              const empNumbers = Array.from(
                new Set((profiles || []).map((p: any) => p?.employee_id).filter(Boolean))
              ) as string[]

              const typeByEmpNumber = new Map<string, string | null>()
              if (empNumbers.length > 0) {
                const { data: onboardings } = await admin
                  .from('employee_onboarding')
                  .select('employee_id_number, employment_type')
                  .in('employee_id_number', empNumbers)

                for (const ob of onboardings || []) {
                  if (ob?.employee_id_number) {
                    typeByEmpNumber.set(ob.employee_id_number, ob.employment_type || null)
                  }
                }
              }

              for (const p of profiles || []) {
                if (p?.id) {
                  typeByUserId.set(p.id, p.employee_id ? (typeByEmpNumber.get(p.employee_id) ?? null) : null)
                }
              }

              return typeByUserId
            }

            async function computeAssigneesDailyBookedHours(
              admin: any,
              userIds: string[],
              startDate?: string | null,
              dueDate?: string | null,
              excludeTaskId?: string
            ): Promise<Record<string, MemberAvailabilityInfo>> {
              const uniqueIds = Array.from(new Set(userIds.filter(Boolean)))
              const targetDates = getTargetTaskDates(startDate, dueDate)
              const result: Record<string, MemberAvailabilityInfo> = {}

              if (uniqueIds.length === 0) {
                return result
              }

              const empTypeMap = await fetchEmployeeEmploymentTypes(admin, uniqueIds)

              if (targetDates.length === 0) {
                return result
              }

              for (const uid of uniqueIds) {
                const empType = empTypeMap.get(uid) ?? null
                const dailyLimit = getDailyWorkingHoursLimit(empType)
                result[uid] = {
                  bookedHours: 0,
                  remainingHours: dailyLimit,
                  dailyLimitHours: dailyLimit,
                  employmentType: empType,
                  limitingDate: targetDates[0],
                }
              }

              const { data: assigneeRows, error: asgErr } = await admin
                .from('task_assignees')
                .select('task_id, user_id')
                .in('user_id', uniqueIds)

              if (asgErr || !assigneeRows || assigneeRows.length === 0) {
                return result
              }

              const taskIdsByUser = new Map<string, Set<string>>()
              const allTaskIds = new Set<string>()

              for (const row of assigneeRows) {
                if (!row?.task_id || !row?.user_id) continue
                if (excludeTaskId && row.task_id === excludeTaskId) continue
                allTaskIds.add(row.task_id)
                if (!taskIdsByUser.has(row.user_id)) {
                  taskIdsByUser.set(row.user_id, new Set())
                }
                taskIdsByUser.get(row.user_id)!.add(row.task_id)
              }

              if (allTaskIds.size === 0) {
                return result
              }

              const { data: tasksData, error: tasksErr } = await admin
                .from('tasks')
                .select('id, start_date, due_date, estimated_hours')
                .in('id', Array.from(allTaskIds))

              if (tasksErr || !tasksData) {
                return result
              }

              const taskMap = new Map<string, any>()
              for (const t of tasksData) {
                if (t?.id) taskMap.set(t.id, t)
              }

              for (const uid of uniqueIds) {
                const userTaskIds = taskIdsByUser.get(uid)
                if (!userTaskIds || userTaskIds.size === 0) continue

                const empType = empTypeMap.get(uid) ?? null
                const dailyLimit = getDailyWorkingHoursLimit(empType)
                let maxBooked = 0
                let limitingDate = targetDates[0]

                for (const d of targetDates) {
                  let daySum = 0
                  for (const tid of userTaskIds) {
                    const t = taskMap.get(tid)
                    if (!t) continue
                    if (doesTaskApplyToDate(t.start_date, t.due_date, d)) {
                      daySum += Number(t.estimated_hours) || 0
                    }
                  }
                  daySum = roundHours(daySum)
                  if (daySum > maxBooked) {
                    maxBooked = daySum
                    limitingDate = d
                  }
                }

                result[uid] = {
                  bookedHours: maxBooked,
                  remainingHours: Math.max(0, roundHours(dailyLimit - maxBooked)),
                  dailyLimitHours: dailyLimit,
                  employmentType: empType,
                  limitingDate,
                }
              }

              return result
            }

            export async function getAssigneesDailyBookedHoursAction(params: {
              userIds: string[]
              startDate?: string | null
              dueDate?: string | null
              excludeTaskId?: string
            }): Promise<{ success: boolean; data: Record<string, MemberAvailabilityInfo>; error?: string }> {
              try {
                const user = await getCurrentUser()
                if (!user) {
                  return { success: false, data: {}, error: 'Authentication required' }
                }

                const admin = await createAdminClient()
                const data = await computeAssigneesDailyBookedHours(
                  admin,
                  params.userIds || [],
                  params.startDate,
                  params.dueDate,
                  params.excludeTaskId
                )
                return { success: true, data }
              } catch (err: any) {
                return { success: false, data: {}, error: err?.message || 'Failed to compute assignee daily hours' }
              }
            }

            /**
             * Create a new task.
             * HOD / Project Manager / Admin can create tasks.
             * Supports multi-assignee assignment with duplicate prevention.
             */
            export async function createTaskAction(input: CreateTaskInput): Promise<{ success: boolean; data?: Task; error?: string; statusCode?: number }> {
              try {
                const user = await getCurrentUser()
                if (!user) {
                  return { success: false, statusCode: 401, error: 'Authentication required' }
                }

                if (!canManageTasks(user)) {
                  return { success: false, statusCode: 403, error: 'Unauthorized: Only HOD, Project Manager, or Admin can create tasks.' }
                }

                const title = input.title?.trim()
                if (!title) {
                  return { success: false, statusCode: 400, error: 'Task Title is required.' }
                }

                if (!input.project_id) {
                  return { success: false, statusCode: 400, error: 'Project is required.' }
                }

                if (input.status && input.status !== 'TODO') {
                  return { success: false, statusCode: 400, error: 'New tasks can only be created with status TO DO.' }
                }

                const parsedEstimatedHours =
                  input.estimated_hours !== undefined && input.estimated_hours !== null
                    ? Number(input.estimated_hours)
                    : 0

                if (Number.isNaN(parsedEstimatedHours) || parsedEstimatedHours < 0) {
                  return { success: false, statusCode: 400, error: 'Estimated hours must be a valid non-negative number.' }
                }

                if (parsedEstimatedHours > DAILY_WORKING_HOURS_LIMIT) {
                  return { success: false, statusCode: 400, error: 'Max 8 hours per day' }
                }

                const admin = await createAdminClient()

                const frozenError = await assertProjectNotFrozen(input.project_id, user, admin)
                if (frozenError) {
                  return { success: false, error: frozenError }
                }

                // Server-side active employee validation for assignees
                const uniqueAssignees = Array.from(new Set(input.assignees || []))
                if (uniqueAssignees.length > 0) {
                  const validation = await validateActiveEmployees(uniqueAssignees, admin)
                  if (!validation.allActive) {
                    return {
                      success: false,
                      statusCode: 400,
                      error: `Cannot assign task to inactive or deactivated employee(s): ${validation.inactiveNames.join(', ')}.`,
                    }
                  }

                  // Enforce per-assignee single-task daily limit (6h for Part Time, 8h otherwise)
                  if (parsedEstimatedHours > 0) {
                    const empTypeMap = await fetchEmployeeEmploymentTypes(admin, uniqueAssignees)
                    const partTimeOverIds = uniqueAssignees.filter((uid) => {
                      const empType = empTypeMap.get(uid)
                      return isPartTimeEmployment(empType) && parsedEstimatedHours > getDailyWorkingHoursLimit(empType) + 1e-9
                    })
                    if (partTimeOverIds.length > 0) {
                      const { data: profs } = await admin
                        .from('profiles')
                        .select('id, first_name, last_name')
                        .in('id', partTimeOverIds)
                      const ptNames = (profs || []).map(
                        (p: any) => `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Employee'
                      )
                      return {
                        success: false,
                        statusCode: 400,
                        error: `Max 6 hours per day for Part Time assignee(s): ${ptNames.join(', ')}.`,
                      }
                    }
                  }

                  // Server-side daily capacity check (6h/day Part Time, 8h/day others on Start Date / Due Date)
                  const targetDates = getTargetTaskDates(input.start_date, input.due_date)
                  if (targetDates.length > 0 && parsedEstimatedHours > 0) {
                    const availability = await computeAssigneesDailyBookedHours(
                      admin,
                      uniqueAssignees,
                      input.start_date,
                      input.due_date
                    )

                    const overloadedIds = uniqueAssignees.filter((uid) => {
                      const info = availability[uid]
                      return info && parsedEstimatedHours > info.remainingHours + 1e-9
                    })

                    if (overloadedIds.length > 0) {
                      const { data: profs } = await admin
                        .from('profiles')
                        .select('id, first_name, last_name')
                        .in('id', overloadedIds)

                      const nameMap = new Map<string, string>()
                      ;(profs || []).forEach((p: any) => {
                        nameMap.set(p.id, `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Employee')
                      })

                      const details = overloadedIds.map((uid) => {
                        const name = nameMap.get(uid) || 'Employee'
                        const rem = availability[uid]?.remainingHours ?? 0
                        return `${name} (${rem}h left)`
                      })

                      return {
                        success: false,
                        statusCode: 400,
                        error: `Estimated hours (${parsedEstimatedHours}h) exceed remaining daily capacity for: ${details.join(', ')}.`,
                      }
                    }
                  }
                }

                const taskIdDisplay = await generateTaskId()

                const { data: inserted, error: insertErr } = await admin
                  .from('tasks')
                  .insert({
                    task_id_display: taskIdDisplay,
                    title,
                    description: input.description?.trim() || null,
                    project_id: input.project_id,
                    priority: input.priority || 'MEDIUM',
                    status: 'TODO',
                    start_date: input.start_date || null,
                    due_date: input.due_date || null,
                    estimated_hours: input.estimated_hours || 0,
                    worked_hours: input.worked_hours || 0,
                    dependencies: input.dependencies || [],
                    attachments: input.attachments || [],
                    created_by: user.id,
                  })
                  .select()
                  .single()

                if (insertErr || !inserted) {
                  return { success: false, error: insertErr?.message || 'Failed to create task.' }
                }

                // Concurrently insert assignees, persist checklist, and log project activity
                const postInsertOps: Promise<any>[] = []

                if (uniqueAssignees.length > 0) {
                  const assigneeRows = uniqueAssignees.map(uid => ({
                    task_id: inserted.id,
                    user_id: uid,
                    assigned_by: user.id,
                  }))
                  postInsertOps.push(Promise.resolve(admin.from('task_assignees').insert(assigneeRows)))
                }

                let savedChecklist: TaskChecklistItem[] = []
                const checklistPromise = (input.checklist && input.checklist.length > 0)
                  ? saveChecklistItems(admin, inserted.id, input.checklist, inserted.attachments)
                  : Promise.resolve([] as TaskChecklistItem[])

                postInsertOps.push(
                  checklistPromise.then(res => {
                    savedChecklist = res
                  })
                )

                postInsertOps.push(
                  Promise.resolve(
                    admin.from('project_activity').insert({
                      project_id: input.project_id,
                      task_id: inserted.id,
                      user_id: user.id,
                      activity_type: 'TASK_CREATED',
                      details: {
                        task_title: inserted.title,
                        task_id_display: inserted.task_id_display,
                        priority: inserted.priority,
                        created_by: user.employee_name || user.email,
                        assigned_count: uniqueAssignees.length,
                        checklist_count: input.checklist?.length || 0,
                      },
                    })
                  )
                )

                await Promise.all(postInsertOps)

                // Fetch complete task with relations to return immediately for optimistic/instant UI update
                const { data: completeTask } = await admin
                  .from('tasks')
                  .select(`
        *,
        project:projects(id, name),
        assignees:task_assignees(
          id, user_id, assigned_at,
          profile:profiles!task_assignees_user_id_fkey(id, first_name, last_name, employee_id)
        )
      `)
                  .eq('id', inserted.id)
                  .single()

                const allProfiles: any[] = []
                if (completeTask) {
                  ; (completeTask.assignees || []).forEach((a: any) => {
                    if (a.profile) allProfiles.push(a.profile)
                  })
                  await attachProfilePhotos(admin, allProfiles)
                }

                const taskData: Task = completeTask
                  ? {
                    id: completeTask.id,
                    task_id_display: completeTask.task_id_display,
                    title: completeTask.title,
                    description: completeTask.description,
                    project_id: completeTask.project_id,
                    project_name: completeTask.project?.name || null,
                    priority: completeTask.priority,
                    status: 'TODO',
                    start_date: completeTask.start_date,
                    due_date: completeTask.due_date,
                    estimated_hours: completeTask.estimated_hours ? Number(completeTask.estimated_hours) : null,
                    worked_hours: completeTask.worked_hours ? Number(completeTask.worked_hours) : null,
                    dependencies: completeTask.dependencies || [],
                    attachments: (completeTask.attachments || []).filter((a: any) => a && a.name !== '__CHECKLIST__'),
                    created_by: completeTask.created_by,
                    created_at: completeTask.created_at,
                    updated_at: completeTask.updated_at,
                    order_index: completeTask.order_index,
                    assignees: (completeTask.assignees || []).map((a: any) => ({
                      id: a.id,
                      user_id: a.user_id,
                      employee_name: a.profile
                        ? `${a.profile.first_name || ''} ${a.profile.last_name || ''}`.trim()
                        : 'Unknown',
                      employee_id: a.profile?.employee_id,
                      avatar_url: a.profile?.avatar_url,
                    })),
                    comments_count: 0,
                    is_overdue: false,
                    checklist: savedChecklist,
                    checklist_total: savedChecklist.length,
                    checklist_completed: savedChecklist.filter(c => c.is_completed).length,
                  }
                  : (inserted as Task)

                revalidatePath('/tasks')
                revalidatePath('/my-tasks')
                revalidatePath(`/projects/${input.project_id}`)

                return { success: true, data: taskData }
              } catch (err: any) {
                return { success: false, error: err.message || 'Failed to create task' }
              }
            }

            /**
             * Update task status (e.g. from Kanban drag-and-drop or status selector).
             * Updates server-side immediately and records activity.
             */
            export async function updateTaskStatusAction(
              taskId: string,
              newStatus: TaskStatus,
              newOrderIndex?: number
            ): Promise<{ success: boolean; error?: string }> {
              try {
                const user = await getCurrentUser()
                if (!user) {
                  return { success: false, error: 'Authentication required' }
                }

                const admin = await createAdminClient()

                // 1. Fetch current task with assignees
                const { data: currentTask, error: fetchErr } = await admin
                  .from('tasks')
                  .select('id, title, status, project_id, task_id_display, assignees:task_assignees(user_id)')
                  .eq('id', taskId)
                  .single()

                if (fetchErr || !currentTask) {
                  return { success: false, error: 'Task not found' }
                }

                const frozenError = await assertProjectNotFrozen(currentTask.project_id, user, admin)
                if (frozenError) {
                  return { success: false, error: frozenError }
                }

                const isAssignee = (currentTask.assignees || []).some((a: any) => a.user_id === user.id)

                // Enforce permission: HOD/Manager/Admin or assigned employee
                if (!canUpdateTaskStatus(user, isAssignee)) {
                  return { success: false, error: 'Unauthorized: You are not permitted to change this task status.' }
                }

                if (newStatus === 'DONE' && user.role === 'Employee' && !user.is_hod) {
                  return { success: false, error: 'Employees cannot mark tasks as DONE. Please mark as IN_REVIEW instead.' }
                }

                const updatePayload: Record<string, any> = {
                  status: newStatus,
                  updated_at: new Date().toISOString(),
                }

                if (typeof newOrderIndex === 'number') {
                  updatePayload.order_index = newOrderIndex
                }

                const { error: updateErr } = await admin
                  .from('tasks')
                  .update(updatePayload)
                  .eq('id', taskId)

                if (updateErr) {
                  return { success: false, error: updateErr.message }
                }

                // Activity tracking
                const activityType = newStatus === 'DONE' ? 'TASK_COMPLETED' : 'TASK_STATUS_CHANGED'

                await admin.from('project_activity').insert({
                  project_id: currentTask.project_id,
                  task_id: taskId,
                  user_id: user.id,
                  activity_type: activityType,
                  details: {
                    task_title: currentTask.title,
                    old_status: currentTask.status,
                    new_status: newStatus,
                    updated_by: user.employee_name || user.email,
                  },
                })

                // Targeted revalidation: Only revalidate the active tasks board
                revalidatePath('/tasks')

                return { success: true }
              } catch (err: any) {
                return { success: false, error: err.message || 'Failed to update task status' }
              }
            }

            /**
             * Update full task details (HOD / Project Manager / Admin).
             */
            export async function updateTaskAction(input: UpdateTaskInput): Promise<{ success: boolean; data?: Task; error?: string }> {
              try {
                const user = await getCurrentUser()
                if (!user) {
                  return { success: false, error: 'Authentication required' }
                }

                if (!canManageTasks(user)) {
                  return { success: false, error: 'Unauthorized: Only HOD, Project Manager, or Admin can edit tasks.' }
                }

                const admin = await createAdminClient()

                const { data: existingTask } = await admin
                  .from('tasks')
                  .select('project_id, estimated_hours, start_date, due_date')
                  .eq('id', input.id)
                  .maybeSingle()

                if (existingTask?.project_id) {
                  const frozenError = await assertProjectNotFrozen(existingTask.project_id, user, admin)
                  if (frozenError) {
                    return { success: false, error: frozenError }
                  }
                }

                if (input.estimated_hours !== undefined && input.estimated_hours !== null) {
                  const nextHours = Number(input.estimated_hours)
                  if (Number.isNaN(nextHours) || nextHours < 0) {
                    return { success: false, error: 'Estimated hours must be a valid non-negative number.' }
                  }
                  const prevHours = Number(existingTask?.estimated_hours ?? 0)
                  if (nextHours > DAILY_WORKING_HOURS_LIMIT && nextHours !== prevHours) {
                    return { success: false, error: 'Max 8 hours per day' }
                  }
                }

                // Resolve target assignees and validate active status + per-employee daily capacity before persisting edits
                const uniqueAssignees = input.assignees ? Array.from(new Set(input.assignees)) : null
                if (uniqueAssignees && uniqueAssignees.length > 0) {
                  const validation = await validateActiveEmployees(uniqueAssignees, admin)
                  if (!validation.allActive) {
                    return {
                      success: false,
                      error: `Cannot assign task to inactive or deactivated employee(s): ${validation.inactiveNames.join(', ')}.`,
                    }
                  }
                }

                let targetAssignees = uniqueAssignees
                const shouldCheckCapacity =
                  uniqueAssignees !== null ||
                  input.estimated_hours !== undefined ||
                  input.start_date !== undefined ||
                  input.due_date !== undefined

                if (shouldCheckCapacity) {
                  if (targetAssignees === null) {
                    const { data: existingAssignees } = await admin
                      .from('task_assignees')
                      .select('user_id')
                      .eq('task_id', input.id)
                    targetAssignees = Array.from(
                      new Set((existingAssignees || []).map((a: any) => a?.user_id).filter(Boolean))
                    )
                  }

                  const effectiveHours =
                    input.estimated_hours !== undefined && input.estimated_hours !== null
                      ? Number(input.estimated_hours)
                      : Number(existingTask?.estimated_hours ?? 0)
                  const effectiveStartDate =
                    input.start_date !== undefined ? input.start_date : existingTask?.start_date
                  const effectiveDueDate =
                    input.due_date !== undefined ? input.due_date : existingTask?.due_date

                  if (targetAssignees.length > 0 && effectiveHours > 0) {
                    const empTypeMap = await fetchEmployeeEmploymentTypes(admin, targetAssignees)
                    const partTimeOverIds = targetAssignees.filter((uid) => {
                      const empType = empTypeMap.get(uid)
                      return isPartTimeEmployment(empType) && effectiveHours > getDailyWorkingHoursLimit(empType) + 1e-9
                    })
                    if (partTimeOverIds.length > 0) {
                      const { data: profs } = await admin
                        .from('profiles')
                        .select('id, first_name, last_name')
                        .in('id', partTimeOverIds)
                      const ptNames = (profs || []).map(
                        (p: any) => `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Employee'
                      )
                      return {
                        success: false,
                        error: `Max 6 hours per day for Part Time assignee(s): ${ptNames.join(', ')}.`,
                      }
                    }

                    const targetDates = getTargetTaskDates(effectiveStartDate, effectiveDueDate)
                    if (targetDates.length > 0) {
                      const availability = await computeAssigneesDailyBookedHours(
                        admin,
                        targetAssignees,
                        effectiveStartDate,
                        effectiveDueDate,
                        input.id
                      )
                      const overloadedIds = targetAssignees.filter((uid) => {
                        const info = availability[uid]
                        return info && effectiveHours > info.remainingHours + 1e-9
                      })
                      if (overloadedIds.length > 0) {
                        const { data: profs } = await admin
                          .from('profiles')
                          .select('id, first_name, last_name')
                          .in('id', overloadedIds)
                        const nameMap = new Map<string, string>()
                        ;(profs || []).forEach((p: any) => {
                          nameMap.set(p.id, `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Employee')
                        })
                        const details = overloadedIds.map((uid) => {
                          const name = nameMap.get(uid) || 'Employee'
                          const rem = availability[uid]?.remainingHours ?? 0
                          return `${name} (${rem}h left)`
                        })
                        return {
                          success: false,
                          error: `Estimated hours (${effectiveHours}h) exceed remaining daily capacity for: ${details.join(', ')}.`,
                        }
                      }
                    }
                  }
                }

                const updatePayload: Record<string, any> = {}
                if (input.title !== undefined) updatePayload.title = input.title.trim()
                if (input.description !== undefined) updatePayload.description = input.description?.trim() || null
                if (input.priority !== undefined) updatePayload.priority = input.priority
                if (input.status !== undefined) updatePayload.status = input.status
                if (input.start_date !== undefined) updatePayload.start_date = input.start_date || null
                if (input.due_date !== undefined) updatePayload.due_date = input.due_date || null
                if (input.estimated_hours !== undefined) updatePayload.estimated_hours = input.estimated_hours
                if (input.worked_hours !== undefined) updatePayload.worked_hours = input.worked_hours
                if (input.dependencies !== undefined) updatePayload.dependencies = input.dependencies
                if (input.attachments !== undefined) updatePayload.attachments = input.attachments

                const { data: updated, error: updateErr } = await admin
                  .from('tasks')
                  .update(updatePayload)
                  .eq('id', input.id)
                  .select()
                  .single()

                if (updateErr) {
                  return { success: false, error: updateErr.message }
                }

                // Reassign members if assignees array provided
                if (uniqueAssignees !== null) {
                  await admin.from('task_assignees').delete().eq('task_id', input.id)
                  if (uniqueAssignees.length > 0) {
                    const rows = uniqueAssignees.map(uid => ({
                      task_id: input.id,
                      user_id: uid,
                      assigned_by: user.id,
                    }))
                    await admin.from('task_assignees').insert(rows)
                  }

                  await admin.from('project_activity').insert({
                    project_id: updated.project_id,
                    task_id: input.id,
                    user_id: user.id,
                    activity_type: 'TASK_REASSIGNED',
                    details: {
                      task_title: updated.title,
                      new_assignees_count: uniqueAssignees.length,
                      reassigned_by: user.employee_name || user.email,
                    },
                  })
                }

                // Update checklist items if provided
                let taskChecklist: TaskChecklistItem[] = []
                if (input.checklist !== undefined) {
                  taskChecklist = await saveChecklistItems(admin, input.id, input.checklist, updated.attachments)
                }

                // Fetch complete task with relations
                const { data: completeTask } = await admin
                  .from('tasks')
                  .select(`
        *,
        project:projects(id, name),
        assignees:task_assignees(
          id, user_id, assigned_at,
          profile:profiles!task_assignees_user_id_fkey(id, first_name, last_name, employee_id)
        ),
        comments:task_comments(
          id, user_id, comment, created_at, updated_at,
          user_profile:profiles(id, first_name, last_name)
        )
      `)
                  .eq('id', input.id)
                  .single()

                if (input.checklist === undefined && completeTask) {
                  const existingChecklists = await fetchChecklistsForTasks(admin, [input.id], [completeTask])
                  taskChecklist = existingChecklists.get(input.id) || []
                }

                const allProfiles: any[] = []
                if (completeTask) {
                  ; (completeTask.assignees || []).forEach((a: any) => {
                    if (a.profile) allProfiles.push(a.profile)
                  })
                    ; (completeTask.comments || []).forEach((c: any) => {
                      if (c.user_profile) allProfiles.push(c.user_profile)
                    })
                  await attachProfilePhotos(admin, allProfiles)
                }

                const taskData: Task = completeTask
                  ? {
                    id: completeTask.id,
                    task_id_display: completeTask.task_id_display,
                    title: completeTask.title,
                    description: completeTask.description,
                    project_id: completeTask.project_id,
                    project_name: completeTask.project?.name || null,
                    priority: completeTask.priority,
                    status: completeTask.status || 'TODO',
                    start_date: completeTask.start_date,
                    due_date: completeTask.due_date,
                    estimated_hours: completeTask.estimated_hours ? Number(completeTask.estimated_hours) : null,
                    worked_hours: completeTask.worked_hours ? Number(completeTask.worked_hours) : null,
                    dependencies: completeTask.dependencies || [],
                    attachments: (completeTask.attachments || []).filter((a: any) => a && a.name !== '__CHECKLIST__'),
                    created_by: completeTask.created_by,
                    created_at: completeTask.created_at,
                    updated_at: completeTask.updated_at,
                    order_index: completeTask.order_index,
                    assignees: (completeTask.assignees || []).map((a: any) => ({
                      id: a.id,
                      user_id: a.user_id,
                      employee_name: a.profile
                        ? `${a.profile.first_name || ''} ${a.profile.last_name || ''}`.trim()
                        : 'Unknown',
                      employee_id: a.profile?.employee_id,
                      avatar_url: a.profile?.avatar_url,
                    })),
                    comments_count: (completeTask.comments || []).length,
                    is_overdue: completeTask.due_date && new Date(completeTask.due_date) < new Date() && completeTask.status !== 'DONE',
                    checklist: taskChecklist,
                    checklist_total: taskChecklist.length,
                    checklist_completed: taskChecklist.filter(c => c.is_completed).length,
                  }
                  : (updated as Task)

                revalidatePath('/tasks')
                revalidatePath('/my-tasks')
                revalidatePath(`/projects/${updated.project_id}`)

                return { success: true, data: taskData }
              } catch (err: any) {
                return { success: false, error: err.message || 'Failed to update task' }
              }
            }

            /**
             * Add a comment to a task.
             * Permitted for any team member, assignee, or manager.
             */
            export async function addTaskCommentAction(taskId: string, commentText: string): Promise<{ success: boolean; data?: TaskComment; error?: string }> {
              try {
                const user = await getCurrentUser()
                if (!user) {
                  return { success: false, error: 'Authentication required' }
                }

                const trimmed = commentText?.trim()
                if (!trimmed) {
                  return { success: false, error: 'Comment text cannot be empty.' }
                }

                const admin = await createAdminClient()

                // Verify task exists
                const { data: task } = await admin
                  .from('tasks')
                  .select('id, title, project_id')
                  .eq('id', taskId)
                  .single()

                if (!task) {
                  return { success: false, error: 'Task not found' }
                }

                const frozenError = await assertProjectNotFrozen(task.project_id, user, admin)
                if (frozenError) {
                  return { success: false, error: frozenError }
                }

                const { data: inserted, error: insertErr } = await admin
                  .from('task_comments')
                  .insert({
                    task_id: taskId,
                    user_id: user.id,
                    comment: trimmed,
                  })
                  .select(`
        *,
        user_profile:profiles(id, first_name, last_name)
      `)
                  .single()

                if (insertErr || !inserted) {
                  return { success: false, error: insertErr?.message || 'Failed to add comment.' }
                }

                // Log Activity
                await admin.from('project_activity').insert({
                  project_id: task.project_id,
                  task_id: taskId,
                  user_id: user.id,
                  activity_type: 'TASK_COMMENT_ADDED',
                  details: {
                    task_title: task.title,
                    comment_by: user.employee_name || user.email,
                  },
                })

                revalidatePath('/tasks')
                revalidatePath(`/projects/${task.project_id}`)

                return { success: true, data: inserted as TaskComment }
              } catch (err: any) {
                return { success: false, error: err.message || 'Failed to add comment' }
              }
            }

            /**
             * Log or update operational/worked hours on a task.
             * Note: Operational hours are strictly project worked time, not salary/financial data.
             */
            export async function logTaskHoursAction(taskId: string, additionalHours: number): Promise<{ success: boolean; error?: string }> {
              try {
                const user = await getCurrentUser()
                if (!user) {
                  return { success: false, error: 'Authentication required' }
                }

                if (isNaN(additionalHours) || additionalHours < 0) {
                  return { success: false, error: 'Invalid hours value' }
                }

                const admin = await createAdminClient()

                const { data: task, error: fetchErr } = await admin
                  .from('tasks')
                  .select('id, worked_hours, project_id, title')
                  .eq('id', taskId)
                  .single()

                if (fetchErr || !task) {
                  return { success: false, error: 'Task not found' }
                }

                const frozenError = await assertProjectNotFrozen(task.project_id, user, admin)
                if (frozenError) {
                  return { success: false, error: frozenError }
                }

                const currentHours = Number(task.worked_hours) || 0
                const newHours = Math.round((currentHours + additionalHours) * 100) / 100

                await admin
                  .from('tasks')
                  .update({ worked_hours: newHours })
                  .eq('id', taskId)

                revalidatePath('/tasks')
                revalidatePath(`/projects/${task.project_id}`)

                return { success: true }
              } catch (err: any) {
                return { success: false, error: err.message || 'Failed to log hours' }
              }
            }

            /**
             * Toggle completion status of a task checklist item.
             */
            export async function toggleTaskChecklistItemAction(
              taskId: string,
              itemId: string,
              isCompleted: boolean
            ): Promise<{ success: boolean; error?: string }> {
              try {
                const user = await getCurrentUser()
                if (!user) return { success: false, error: 'Authentication required' }

                const admin = await createAdminClient()

                const { data: checklistTask } = await admin
                  .from('tasks')
                  .select('project_id')
                  .eq('id', taskId)
                  .maybeSingle()

                if (checklistTask?.project_id) {
                  const frozenError = await assertProjectNotFrozen(checklistTask.project_id, user, admin)
                  if (frozenError) {
                    return { success: false, error: frozenError }
                  }
                }

                let tableUpdated = false

                if (isTaskChecklistsTableAvailable) {
                  try {
                    const { data, error } = await admin
                      .from('task_checklists')
                      .update({ is_completed: isCompleted })
                      .eq('id', itemId)
                      .eq('task_id', taskId)
                      .select()

                    if (!error && data && data.length > 0) {
                      tableUpdated = true
                    }
                  } catch { }
                }

    if (!tableUpdated) {
                  // Fallback in tasks.attachments metadata
                  const { data: task } = await admin.from('tasks').select('attachments').eq('id', taskId).single()
                  if (task) {
                    const attachments = Array.isArray(task.attachments) ? task.attachments : []
                    const meta = attachments.find((a: any) => a && a.name === '__CHECKLIST__')
                    if (meta && meta.url) {
                      try {
                        const list: any[] = JSON.parse(meta.url)
                        const target = list.find((it: any) => it.id === itemId)
                        if (target) {
                          target.is_completed = isCompleted
                          const updated = [
                            ...attachments.filter((a: any) => a && a.name !== '__CHECKLIST__'),
                            { name: '__CHECKLIST__', url: JSON.stringify(list) }
                          ]
                          await admin.from('tasks').update({ attachments: updated }).eq('id', taskId)
                        }
                      } catch { }
                    }
                  }
                }

                revalidatePath('/tasks')
                revalidatePath('/my-tasks')
                return { success: true }
              } catch (err: any) {
                return { success: false, error: err.message || 'Failed to toggle checklist item' }
              }
            }

