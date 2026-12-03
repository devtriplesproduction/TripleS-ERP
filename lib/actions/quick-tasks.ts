'use server'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import type {
  QuickTask,
  CreateQuickTaskInput,
  UpdateQuickTaskInput,
  QuickTaskFilterOptions,
  QuickTasksActionResponse,
  AssignableUser,
  QuickTasksBadgeState,
  SyncedQuickTaskForEOD,
  CompleteAndMoveQuickTaskResult,
} from '@/types/quick-tasks'
import { validateActiveEmployees } from '@/lib/services/employee-eligibility'
import { getTodayISTDateString, normalizeQuickTaskForEOD } from '@/lib/utils/eod-quick-tasks'
import fs from 'fs'
import path from 'path'

function safeRevalidatePath(pathUrl: string) {
  try {
    revalidatePath(pathUrl)
  } catch {
    // In test runner or non-request contexts, ignore static generation store invariant
  }
}

const FALLBACK_DIR = path.join(process.cwd(), 'scratch')
const DEFAULT_STORE_FILE = 'quick_tasks_store.json'

function getFallbackStoreFileName(): string {
  const customPath = process.env.QUICK_TASKS_STORE_PATH
  if (customPath) {
    return path.basename(customPath)
  }
  return DEFAULT_STORE_FILE
}

function getFallbackStorePath(): string {
  const fileName = getFallbackStoreFileName()
  return path.join(/*turbopackIgnore: true*/ FALLBACK_DIR, fileName)
}

function ensureStoreDir(): void {
  const dir = FALLBACK_DIR
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
}

function readFallbackTasks(): QuickTask[] {
  try {
    ensureStoreDir()
    const storePath = getFallbackStorePath()
    if (!fs.existsSync(/*turbopackIgnore: true*/ storePath)) {
      return []
    }
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ storePath, 'utf-8')
    return JSON.parse(raw) as QuickTask[]
  } catch (err) {
    console.error('[QuickTasks] Failed to read fallback store:', err)
    return []
  }
}

function writeFallbackTasks(tasks: QuickTask[]): void {
  try {
    ensureStoreDir()
    const storePath = getFallbackStorePath()
    fs.writeFileSync(/*turbopackIgnore: true*/ storePath, JSON.stringify(tasks, null, 2), 'utf-8')
  } catch (err) {
    console.error('[QuickTasks] Failed to write fallback store:', err)
  }
}

function getEodSyncedStorePath(): string {
  const customEodPath = process.env.EOD_SYNCED_TASKS_STORE_PATH
  if (customEodPath) {
    return path.join(/*turbopackIgnore: true*/ FALLBACK_DIR, path.basename(customEodPath))
  }
  const baseFile = getFallbackStoreFileName()
  if (baseFile === DEFAULT_STORE_FILE) {
    return path.join(/*turbopackIgnore: true*/ FALLBACK_DIR, 'eod_completed_quick_tasks_store.json')
  }
  const parsed = path.parse(baseFile)
  return path.join(/*turbopackIgnore: true*/ FALLBACK_DIR, `${parsed.name}.eod_synced${parsed.ext || '.json'}`)
}

function readEodSyncedFallback(): SyncedQuickTaskForEOD[] {
  try {
    ensureStoreDir()
    const storePath = getEodSyncedStorePath()
    if (!fs.existsSync(/*turbopackIgnore: true*/ storePath)) {
      return []
    }
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ storePath, 'utf-8')
    return JSON.parse(raw) as SyncedQuickTaskForEOD[]
  } catch (err) {
    console.error('[QuickTasks] Failed to read EOD synced fallback store:', err)
    return []
  }
}

function writeEodSyncedFallback(entries: SyncedQuickTaskForEOD[]): void {
  try {
    ensureStoreDir()
    const storePath = getEodSyncedStorePath()
    fs.writeFileSync(/*turbopackIgnore: true*/ storePath, JSON.stringify(entries, null, 2), 'utf-8')
  } catch (err) {
    console.error('[QuickTasks] Failed to write EOD synced fallback store:', err)
  }
}

const ORDER_STORE_FILE = 'quick_tasks_order.json'

function getOrderStorePath(): string {
  return path.join(/*turbopackIgnore: true*/ FALLBACK_DIR, ORDER_STORE_FILE)
}

function readOrderFallback(userId: string): Record<string, number> {
  try {
    ensureStoreDir()
    const storePath = getOrderStorePath()
    if (!fs.existsSync(/*turbopackIgnore: true*/ storePath)) {
      return {}
    }
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ storePath, 'utf-8')
    const all = JSON.parse(raw) as Record<string, Record<string, number>>
    return all[userId] || {}
  } catch {
    return {}
  }
}

function writeOrderFallback(userId: string, orderedIds: string[]): void {
  try {
    ensureStoreDir()
    const storePath = getOrderStorePath()
    let all: Record<string, Record<string, number>> = {}
    if (fs.existsSync(/*turbopackIgnore: true*/ storePath)) {
      try {
        all = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ storePath, 'utf-8')) || {}
      } catch {
        all = {}
      }
    }
    const userMap: Record<string, number> = {}
    orderedIds.forEach((id, idx) => {
      userMap[id] = idx
    })
    all[userId] = userMap
    fs.writeFileSync(/*turbopackIgnore: true*/ storePath, JSON.stringify(all, null, 2), 'utf-8')
  } catch (err) {
    console.error('[QuickTasks] Failed to write order fallback store:', err)
  }
}

// Probe Supabase quick_tasks table; only allow local file fallback in non-production dev/test when explicitly needed
let isQuickTasksTableAvailable: boolean | null = null
let lastQuickTasksProbeTime = 0
const QUICK_TASKS_TABLE_PROBE_TTL = 60_000

const isServerlessOrProd = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production')

function shouldAllowLocalFallback(): boolean {
  if (process.env.NODE_ENV === 'test' || process.env.QUICK_TASKS_STORE_PATH) {
    return true
  }
  return !isServerlessOrProd
}

function shouldProbeQuickTasksTable(): boolean {
  if (!shouldAllowLocalFallback()) {
    return true
  }
  if (process.env.NODE_ENV === 'test' || process.env.QUICK_TASKS_STORE_PATH) {
    return true
  }
  if (isQuickTasksTableAvailable === null) return true
  if (!isQuickTasksTableAvailable && Date.now() - lastQuickTasksProbeTime > QUICK_TASKS_TABLE_PROBE_TTL) {
    return true
  }
  return isQuickTasksTableAvailable
}

function setQuickTasksTableUnavailable() {
  isQuickTasksTableAvailable = false
  lastQuickTasksProbeTime = Date.now()
}

function setQuickTasksTableAvailable() {
  isQuickTasksTableAvailable = true
}

function sortQuickTasks(list: QuickTask[]): QuickTask[] {
  return [...list].sort((a, b) => {
    if (a.status === 'Pending' && b.status !== 'Pending') return -1
    if (a.status !== 'Pending' && b.status === 'Pending') return 1

    const aHasOrder = typeof a.order_index === 'number' && !Number.isNaN(a.order_index)
    const bHasOrder = typeof b.order_index === 'number' && !Number.isNaN(b.order_index)

    if (aHasOrder && bHasOrder && a.order_index !== b.order_index) {
      return (a.order_index as number) - (b.order_index as number)
    }
    if (!aHasOrder && bHasOrder) return -1
    if (aHasOrder && !bHasOrder) return 1

    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  })
}

function getFallbackScopedTasks(user: any, isAdmin: boolean, options?: QuickTaskFilterOptions): QuickTask[] {
  const allTasks = readFallbackTasks()
  let scoped = allTasks.filter((t) => {
    const isPersonal = Boolean(t.is_personal || t.assigned_by === t.assigned_to)
    if (!isAdmin) {
      return t.assigned_to === user.id
    }
    if (isPersonal) {
      return t.assigned_to === user.id
    }
    return true
  })

  // Apply filters
  if (isAdmin && options?.assigneeId) {
    if (options.assigneeId === 'PERSONAL') {
      scoped = scoped.filter((t) => (t.is_personal || t.assigned_by === t.assigned_to) && t.assigned_to === user.id)
    } else if (options.assigneeId !== 'ALL') {
      scoped = scoped.filter((t) => t.assigned_to === options.assigneeId && !t.is_personal)
    }
  }

  if (options?.type === 'Personal') {
    scoped = scoped.filter((t) => (t.is_personal || t.assigned_by === t.assigned_to) && t.assigned_to === user.id)
  } else if (options?.type === 'Assigned') {
    scoped = scoped.filter((t) => !t.is_personal && t.assigned_by !== t.assigned_to)
  }

  if (options?.status && options.status !== 'All') {
    scoped = scoped.filter((t) => t.status === options.status)
  }

  if (options?.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase()
    scoped = scoped.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.description && t.description.toLowerCase().includes(q)) ||
        (t.assigned_to_name && t.assigned_to_name.toLowerCase().includes(q))
    )
  }

  return sortQuickTasks(scoped)
}

function getFallbackBadgeState(user: any): QuickTasksBadgeState {
  const allTasks = readFallbackTasks()
  const pending = allTasks.filter((t) => {
    if (t.eod_synced_at) return false
    if (t.status !== 'Pending') return false
    const isPersonal = Boolean(t.is_personal || t.assigned_by === t.assigned_to)
    if (user.role !== 'Admin') {
      return t.assigned_to === user.id
    }
    if (isPersonal) {
      return t.assigned_to === user.id
    }
    return true
  })

  const unreadAssigned = allTasks.filter((t) => {
    if (t.eod_synced_at) return false
    if (t.status !== 'Pending') return false
    const isPersonal = Boolean(t.is_personal || t.assigned_by === t.assigned_to)
    const isUnread = t.is_read === false || (t.is_read === undefined && !isPersonal && t.assigned_by !== user.id)
    return (
      t.assigned_to === user.id &&
      t.assigned_by !== user.id &&
      !isPersonal &&
      isUnread
    )
  })

  return {
    pendingCount: pending.length,
    hasUnreadAssignment: unreadAssigned.length > 0,
    unreadAssignmentCount: unreadAssigned.length,
  }
}

// In-memory profile resolution helper
async function resolveProfileMap(supabase: any, userIds: string[]): Promise<Map<string, { name: string; email?: string; department?: string | null }>> {
  const uniqueIds = [...new Set(userIds.filter(Boolean))]
  const map = new Map<string, { name: string; email?: string; department?: string | null }>()
  if (uniqueIds.length === 0) return map

  try {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, role, employee_id')
      .in('id', uniqueIds)

    if (profiles && profiles.length > 0) {
      const empIds = profiles.map((p: any) => p.employee_id).filter(Boolean)
      let empMap = new Map<string, string>()

      if (empIds.length > 0) {
        const { data: emps } = await supabase
          .from('employee_onboarding')
          .select('employee_id_number, department')
          .in('employee_id_number', empIds)

        if (emps) {
          emps.forEach((e: any) => {
            empMap.set(e.employee_id_number, e.department || null)
          })
        }
      }

      profiles.forEach((p: any) => {
        const fullName = `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.role || 'User'
        const dept = p.employee_id ? empMap.get(p.employee_id) || null : null
        map.set(p.id, { name: fullName, department: dept })
      })
    }
  } catch (err) {
    console.error('[QuickTasks] Profile resolution error:', err)
  }

  return map
}

/**
 * Get all assignable users (Employees + HR + Admin) for the Admin selector.
 */
export async function getAssignableUsersAction(): Promise<QuickTasksActionResponse<AssignableUser[]>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const supabase = await createClient()

    // 1. Fetch profiles with activity lifecycle fields
    const { data: profiles, error: pErr } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, role, employee_id')
      .order('first_name', { ascending: true })

    if (pErr) {
      return { success: false, error: pErr.message }
    }

    // 2. Fetch onboarding details for designation, department, and employment status
    const empIds = (profiles || []).map((p) => p.employee_id).filter(Boolean)
    const empMap = new Map<string, { department?: string | null; designation?: string | null; email?: string; status?: string; deactivated_at?: string | null }>()

    if (empIds.length > 0) {
      const { data: emps } = await supabase
        .from('employee_onboarding')
        .select('employee_id_number, department, designation, email, employment_status')
        .in('employee_id_number', empIds)

      if (emps) {
        emps.forEach((e) => {
          empMap.set(e.employee_id_number, {
            department: e.department,
            designation: e.designation,
            email: e.email,
            status: e.employment_status,
            deactivated_at: (e as any).deactivated_at,
          })
        })
      }
    }

    const result: AssignableUser[] = (profiles || [])
      .filter((p) => {
        // Exclude deactivated or inactive profiles
        if ((p as any).is_active === false || (p as any).deactivated_at != null) {
          return false
        }
        // If linked to onboarding, check authoritative employment status
        if (p.employee_id && empMap.has(p.employee_id)) {
          const emp = empMap.get(p.employee_id)
          const status = (emp?.status || '').toLowerCase()
          if (status === 'inactive' || status === 'terminated' || (status && status !== 'active') || emp?.deactivated_at != null) {
            return false
          }
        }
        return true
      })
      .map((p) => {
        const extra = p.employee_id ? empMap.get(p.employee_id) : undefined
        const fullName = `${p.first_name || ''} ${p.last_name || ''}`.trim() || (p.role === 'Admin' ? 'Administrator' : 'User')
        return {
          id: p.id,
          name: fullName,
          email: extra?.email,
          role: p.role,
          employee_id: p.employee_id,
          department: extra?.department || null,
          designation: extra?.designation || null,
        }
      })

    return { success: true, data: result }
  } catch (err: any) {
    console.error('[QuickTasks] getAssignableUsersAction error:', err)
    return { success: false, error: err.message || 'Failed to fetch assignable users' }
  }
}

/**
 * Fetch Quick Tasks based on authenticated user's role and filter options.
 * - Everyone (Admin, HR, Employee) sees their own personal tasks.
 * - Employees and HR see tasks assigned to them + their own personal tasks.
 * - Admin sees all assigned tasks (is_personal = false) + Admin's OWN personal tasks.
 * - Admin CANNOT see other users' private personal tasks.
 */
export async function getQuickTasksAction(
  options?: QuickTaskFilterOptions
): Promise<QuickTasksActionResponse<QuickTask[]>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const isAdmin = user.role === 'Admin'

    if (!shouldProbeQuickTasksTable()) {
      return { success: true, data: getFallbackScopedTasks(user, isAdmin, options) }
    }

    const supabase = await createClient()

    // Try Supabase first
    let query = supabase.from('quick_tasks').select('*')

    // Role-based scoping:
    if (!isAdmin) {
      // Non-Admin: only tasks assigned to current user (both their personal tasks and assigned to them)
      query = query.eq('assigned_to', user.id)
    } else {
      // Admin scoping:
      // If filtering specifically for personal tasks:
      if (options?.assigneeId === 'PERSONAL' || options?.type === 'Personal') {
        query = query.eq('assigned_to', user.id).eq('is_personal', true)
      } else if (options?.assigneeId && options.assigneeId !== 'ALL') {
        // Admin viewing tasks for a specific assignee
        query = query.eq('assigned_to', options.assigneeId).or('is_personal.is.false,is_personal.is.null')
      } else {
        // Admin viewing ALL:
        // Must show: assigned tasks (is_personal = false or null) OR admin's own tasks (assigned_to = admin.id)
        // Must NOT show other users' personal tasks!
        query = query.or(`assigned_to.eq.${user.id},and(is_personal.is.false),and(is_personal.is.null)`)
      }
    }

    // Status filter
    if (options?.status && options.status !== 'All') {
      query = query.eq('status', options.status)
    }

    const { data, error } = await query
      .order('status', { ascending: false }) // 'Pending' before 'Completed'
      .order('created_at', { ascending: false })

    if (error) {
      console.error('[QuickTasks] getQuickTasksAction DB error:', {
        code: error.code,
        message: error.message,
        payloadShape: {
          hasStatus: Boolean(options?.status),
          hasAssigneeId: Boolean(options?.assigneeId),
          hasType: Boolean(options?.type),
          hasSearch: Boolean(options?.search),
        },
      })
      // If table not yet registered in schema cache or column is_personal missing (PGRST205 / 42703), use fallback only in local dev/test
      if ((error.code === 'PGRST205' || error.code === '42703') && shouldAllowLocalFallback()) {
        setQuickTasksTableUnavailable()
        return { success: true, data: getFallbackScopedTasks(user, isAdmin, options) }
      }

      return {
        success: false,
        error:
          error.code === 'PGRST205'
            ? 'Quick Tasks table is missing in the database. Run pending Supabase migrations.'
            : error.message,
      }
    }

    setQuickTasksTableAvailable()

    // Attach user names
    const userIdsToResolve: string[] = []
    data.forEach((t: QuickTask) => {
      if (t.assigned_by) userIdsToResolve.push(t.assigned_by)
      if (t.assigned_to) userIdsToResolve.push(t.assigned_to)
      if (t.completed_by) userIdsToResolve.push(t.completed_by)
    })

    const profileMap = await resolveProfileMap(supabase, userIdsToResolve)

    let enrichedTasks: QuickTask[] = data.map((t: any) => {
      const isPersonal = Boolean(t.is_personal || t.assigned_by === t.assigned_to)
      return {
        ...t,
        is_personal: isPersonal,
        assigned_by_name: isPersonal
          ? (t.assigned_by === user.id ? 'You' : profileMap.get(t.assigned_by)?.name || 'Owner')
          : profileMap.get(t.assigned_by)?.name || 'Admin',
        assigned_to_name: isPersonal
          ? (t.assigned_to === user.id ? 'You' : profileMap.get(t.assigned_to)?.name || 'Owner')
          : profileMap.get(t.assigned_to)?.name || 'Employee',
        assigned_to_department: profileMap.get(t.assigned_to)?.department || null,
        completed_by_name: t.completed_by ? profileMap.get(t.completed_by)?.name : undefined,
      }
    })

    // Search filter in memory
    if (options?.search && options.search.trim()) {
      const q = options.search.trim().toLowerCase()
      enrichedTasks = enrichedTasks.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          (t.assigned_to_name && t.assigned_to_name.toLowerCase().includes(q))
      )
    }

    // Type filter in memory
    if (options?.type === 'Personal') {
      enrichedTasks = enrichedTasks.filter((t) => t.is_personal && t.assigned_to === user.id)
    } else if (options?.type === 'Assigned') {
      enrichedTasks = enrichedTasks.filter((t) => !t.is_personal)
    }

    // Overlay fallback order_index if DB table does not yet have order_index column
    const fallbackOrder = readOrderFallback(user.id)
    if (Object.keys(fallbackOrder).length > 0) {
      enrichedTasks = enrichedTasks.map((t) =>
        typeof t.order_index === 'number'
          ? t
          : fallbackOrder[t.id] !== undefined
            ? { ...t, order_index: fallbackOrder[t.id] }
            : t
      )
    }

    return { success: true, data: sortQuickTasks(enrichedTasks) }
  } catch (err: any) {
    console.error('[QuickTasks] getQuickTasksAction error:', err)
    return { success: false, error: err.message || 'Failed to load quick tasks' }
  }
}

/**
 * Create Quick Task(s):
 * - Anyone (Admin, HR, Employee) can create a personal task for themselves.
 * - When no assignees are selected (or assignee is self), creates a Personal Task.
 * - Admin can assign tasks to other employees/HR.
 * - HR and Employees CANNOT assign tasks to other people.
 */
export async function createQuickTasksAction(
  input: CreateQuickTaskInput
): Promise<QuickTasksActionResponse<QuickTask[]>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    // Primary text is description, fallback to title
    const rawText = (input.description || input.title || '').trim()
    if (!rawText) {
      return { success: false, error: 'Task description is required' }
    }

    const firstLine = rawText.split('\n')[0].trim().slice(0, 100) || rawText.slice(0, 100)

    // Assignees: if empty or only contains user.id => personal task
    const assignees = Array.isArray(input.assigned_to)
      ? input.assigned_to.filter(Boolean)
      : []

    const isPersonal =
      assignees.length === 0 ||
      (assignees.length === 1 && assignees[0] === user.id)

    // Permission check: only Admin can assign tasks to other people
    if (!isPersonal && user.role !== 'Admin') {
      return {
        success: false,
        error: 'Unauthorized: Only Admin can assign tasks to other team members',
      }
    }

    const supabase = await createClient()

    // Server-side active employee validation for assigned Quick Tasks
    if (!isPersonal && assignees.length > 0) {
      const validation = await validateActiveEmployees(assignees)
      if (!validation.allActive) {
        return {
          success: false,
          error: `Cannot assign Quick Task to inactive or deactivated user(s): ${validation.inactiveNames.join(', ')}.`,
        }
      }
    }

    const nowIso = new Date().toISOString()
    const priority = input.priority || 'Medium'
    const dueDate = input.due_date ? input.due_date : null

    // Build rows to insert:
    // If personal: single row with assigned_to = user.id, is_personal = true, is_read = true (creator already saw it)
    // If assigned: one row for each assignee, is_read = false (unread assignment indicator for recipient)
    const rowsToInsert = isPersonal
      ? [
        {
          title: firstLine,
          description: rawText,
          assigned_by: user.id,
          assigned_to: user.id,
          is_personal: true,
          is_read: true,
          seen_at: nowIso,
          due_date: dueDate,
          priority,
          status: 'Pending' as const,
          created_at: nowIso,
          updated_at: nowIso,
        },
      ]
      : assignees.map((recipientId) => ({
        title: firstLine,
        description: rawText,
        assigned_by: user.id,
        assigned_to: recipientId,
        is_personal: recipientId === user.id,
        is_read: recipientId === user.id,
        seen_at: recipientId === user.id ? nowIso : null,
        due_date: dueDate,
        priority,
        status: 'Pending' as const,
        created_at: nowIso,
        updated_at: nowIso,
      }))

    // Try Supabase insert
    const { data, error } = await supabase
      .from('quick_tasks')
      .insert(rowsToInsert)
      .select()

    let createdTasks: QuickTask[] = []

    if (error) {
      console.error('[QuickTasks] createQuickTasksAction DB error:', {
        code: error.code,
        message: error.message,
        payloadShape: {
          rowCount: rowsToInsert.length,
          isPersonal,
          assigneeCount: assignees.length,
          priority,
          hasDueDate: Boolean(dueDate),
        },
      })
      // If table not registered or missing column, use fallback store only in local dev/test
      if ((error.code === 'PGRST205' || error.code === '42703') && shouldAllowLocalFallback()) {
        const existing = readFallbackTasks()
        const newRecords: QuickTask[] = rowsToInsert.map((r) => ({
          id: crypto.randomUUID(),
          ...r,
        }))

        const allIds = [user.id, ...assignees]
        const profileMap = await resolveProfileMap(supabase, allIds)

        const enrichedRecords = newRecords.map((t) => ({
          ...t,
          assigned_by_name: t.is_personal ? 'You' : profileMap.get(t.assigned_by)?.name || 'Admin',
          assigned_to_name: t.is_personal ? 'You' : profileMap.get(t.assigned_to)?.name || 'Employee',
          assigned_to_department: profileMap.get(t.assigned_to)?.department || null,
        }))

        writeFallbackTasks([...enrichedRecords, ...existing])
        createdTasks = enrichedRecords
      } else {
        return {
          success: false,
          error:
            error.code === 'PGRST205'
              ? 'Quick Tasks table is missing in the database. Run pending Supabase migrations.'
              : error.message,
        }
      }
    } else {
      const allIds = [user.id, ...assignees]
      const profileMap = await resolveProfileMap(supabase, allIds)

      createdTasks = (data || []).map((t: any) => ({
        ...t,
        is_personal: Boolean(t.is_personal || t.assigned_by === t.assigned_to),
        assigned_by_name: t.is_personal ? 'You' : profileMap.get(t.assigned_by)?.name || 'Admin',
        assigned_to_name: t.is_personal ? 'You' : profileMap.get(t.assigned_to)?.name || 'Employee',
        assigned_to_department: profileMap.get(t.assigned_to)?.department || null,
      }))
    }

    safeRevalidatePath('/quick-tasks')
    safeRevalidatePath('/')

    return { success: true, data: createdTasks }
  } catch (err: any) {
    console.error('[QuickTasks] createQuickTasksAction error:', err)
    return { success: false, error: err.message || 'Failed to create quick task' }
  }
}

/**
 * Mark a task as Completed or Pending.
 * - Owners can mark their own personal tasks completed/pending.
 * - Assigned users can mark tasks assigned to them completed/pending.
 * - Admin can mark assigned tasks completed/pending.
 */
export async function markQuickTaskCompleteAction(
  taskId: string,
  completed: boolean
): Promise<QuickTasksActionResponse<QuickTask>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const supabase = await createClient()
    const isAdmin = user.role === 'Admin'
    const nowIso = new Date().toISOString()

    const newStatus = completed ? 'Completed' : 'Pending'
    const completedAt = completed ? nowIso : null
    const completedBy = completed ? user.id : null

    // Try Supabase update
    let updateQuery = supabase
      .from('quick_tasks')
      .update({
        status: newStatus,
        completed_at: completedAt,
        completed_by: completedBy,
        updated_at: nowIso,
      })
      .eq('id', taskId)

    if (!isAdmin) {
      // Non-admin can only update task if assigned to them
      updateQuery = updateQuery.eq('assigned_to', user.id)
    }

    const { data, error } = await updateQuery.select().single()

    if (error) {
      console.error('[QuickTasks] markQuickTaskCompleteAction DB error:', {
        code: error.code,
        message: error.message,
        payloadShape: { hasTaskId: Boolean(taskId), completed },
      })
      if ((error.code === 'PGRST205' || error.code === '42703') && shouldAllowLocalFallback()) {
        const allTasks = readFallbackTasks()
        const idx = allTasks.findIndex((t) => t.id === taskId)
        if (idx === -1) {
          return { success: false, error: 'Task not found' }
        }

        const task = allTasks[idx]
        const isPersonal = Boolean(task.is_personal || task.assigned_by === task.assigned_to)

        // Security check: non-admin can only update their own task
        if (!isAdmin && task.assigned_to !== user.id) {
          return { success: false, error: 'Unauthorized: You can only complete tasks assigned to you' }
        }
        // Admin cannot touch someone else's personal task
        if (isAdmin && isPersonal && task.assigned_to !== user.id) {
          return { success: false, error: 'Unauthorized: Personal tasks are private to their owner' }
        }

        const updatedTask: QuickTask = {
          ...task,
          status: newStatus,
          completed_at: completedAt,
          completed_by: completedBy,
          completed_by_name: completed ? (user.employee_name || 'You') : undefined,
          updated_at: nowIso,
        }

        allTasks[idx] = updatedTask
        writeFallbackTasks(allTasks)

        safeRevalidatePath('/quick-tasks')
        safeRevalidatePath('/')

        return { success: true, data: updatedTask }
      }

      return { success: false, error: error.message }
    }

    if (!data) {
      return { success: false, error: 'Task not found or permission denied' }
    }

    safeRevalidatePath('/quick-tasks')
    safeRevalidatePath('/')

    return { success: true, data }
  } catch (err: any) {
    console.error('[QuickTasks] markQuickTaskCompleteAction error:', err)
    return { success: false, error: err.message || 'Failed to update task completion' }
  }
}

/**
 * Update task details (description, status).
 * - Owners can edit their own personal tasks.
 * - Admin can edit assigned tasks.
 */
export async function updateQuickTaskAction(
  taskId: string,
  input: UpdateQuickTaskInput
): Promise<QuickTasksActionResponse<QuickTask>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const supabase = await createClient()
    const isAdmin = user.role === 'Admin'
    const nowIso = new Date().toISOString()

    const rawDesc = input.description !== undefined ? input.description.trim() : undefined
    const titleVal = input.title !== undefined
      ? input.title.trim()
      : (rawDesc !== undefined ? (rawDesc.split('\n')[0].trim().slice(0, 100) || rawDesc.slice(0, 100)) : undefined)

    const updatePayload: any = {
      updated_at: nowIso,
    }
    if (titleVal !== undefined) updatePayload.title = titleVal
    if (rawDesc !== undefined) updatePayload.description = rawDesc
    if (input.due_date !== undefined) updatePayload.due_date = input.due_date || null
    if (input.priority !== undefined) updatePayload.priority = input.priority
    if (input.status !== undefined) {
      updatePayload.status = input.status
      if (input.status === 'Pending') {
        updatePayload.completed_at = null
        updatePayload.completed_by = null
        updatePayload.eod_synced_at = null
        updatePayload.eod_report_date = null
      } else if (input.status === 'Completed') {
        updatePayload.completed_at = nowIso
        updatePayload.completed_by = user.id
      }
    }

    let updateQuery = supabase.from('quick_tasks').update(updatePayload).eq('id', taskId)

    if (!isAdmin) {
      // Non-admin can only update their own task
      updateQuery = updateQuery.eq('assigned_to', user.id)
    }

    const { data, error } = await updateQuery.select().single()

    if (error) {
      console.error('[QuickTasks] updateQuickTaskAction DB error:', {
        code: error.code,
        message: error.message,
        payloadShape: { hasTaskId: Boolean(taskId), fields: Object.keys(updatePayload) },
      })
      if ((error.code === 'PGRST205' || error.code === '42703') && shouldAllowLocalFallback()) {
        const allTasks = readFallbackTasks()
        const idx = allTasks.findIndex((t) => t.id === taskId)
        if (idx === -1) {
          return { success: false, error: 'Task not found' }
        }

        const task = allTasks[idx]
        const isPersonal = Boolean(task.is_personal || task.assigned_by === task.assigned_to)

        if (!isAdmin && task.assigned_to !== user.id) {
          return { success: false, error: 'Unauthorized: You can only edit your own tasks' }
        }
        if (isAdmin && isPersonal && task.assigned_to !== user.id) {
          return { success: false, error: 'Unauthorized: Personal tasks are private to their owner' }
        }

        const updatedTask: QuickTask = {
          ...task,
          ...updatePayload,
        }

        allTasks[idx] = updatedTask
        writeFallbackTasks(allTasks)

        safeRevalidatePath('/quick-tasks')
        safeRevalidatePath('/')

        return { success: true, data: updatedTask }
      }

      return { success: false, error: error.message }
    }

    safeRevalidatePath('/quick-tasks')
    safeRevalidatePath('/')

    return { success: true, data }
  } catch (err: any) {
    console.error('[QuickTasks] updateQuickTaskAction error:', err)
    return { success: false, error: err.message || 'Failed to update task' }
  }
}

/**
 * Delete a Quick Task:
 * - Owners can delete their own personal tasks.
 * - Admin can delete assigned tasks (or their own personal tasks).
 * - Non-admin cannot delete other users' tasks.
 */
export async function deleteQuickTaskAction(
  taskId: string
): Promise<QuickTasksActionResponse<{ id: string }>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const supabase = await createClient()
    const isAdmin = user.role === 'Admin'

    let deleteQuery = supabase.from('quick_tasks').delete().eq('id', taskId)

    if (!isAdmin) {
      // Non-admin can only delete if owner (assigned_to = user.id)
      deleteQuery = deleteQuery.eq('assigned_to', user.id)
    }

    const { error } = await deleteQuery

    if (error) {
      console.error('[QuickTasks] deleteQuickTaskAction DB error:', {
        code: error.code,
        message: error.message,
        payloadShape: { hasTaskId: Boolean(taskId) },
      })
      if ((error.code === 'PGRST205' || error.code === '42703') && shouldAllowLocalFallback()) {
        const allTasks = readFallbackTasks()
        const idx = allTasks.findIndex((t) => t.id === taskId)
        if (idx === -1) {
          return { success: false, error: 'Task not found' }
        }

        const task = allTasks[idx]
        const isPersonal = Boolean(task.is_personal || task.assigned_by === task.assigned_to)

        if (!isAdmin && task.assigned_to !== user.id) {
          return { success: false, error: 'Unauthorized: You can only delete your own tasks' }
        }
        if (isAdmin && isPersonal && task.assigned_to !== user.id) {
          return { success: false, error: 'Unauthorized: Personal tasks are private to their owner' }
        }

        allTasks.splice(idx, 1)
        writeFallbackTasks(allTasks)

        safeRevalidatePath('/quick-tasks')
        safeRevalidatePath('/')

        return { success: true, data: { id: taskId } }
      }

      return { success: false, error: error.message }
    }

    safeRevalidatePath('/quick-tasks')
    safeRevalidatePath('/')

    return { success: true, data: { id: taskId } }
  } catch (err: any) {
    console.error('[QuickTasks] deleteQuickTaskAction error:', err)
    return { success: false, error: err.message || 'Failed to delete task' }
  }
}

/**
 * Cancel a task (Admin action).
 */
export async function cancelQuickTaskAction(
  taskId: string
): Promise<QuickTasksActionResponse<QuickTask>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    if (user.role !== 'Admin') {
      return { success: false, error: 'Unauthorized: Only Admin can cancel tasks' }
    }

    return updateQuickTaskAction(taskId, { status: 'Cancelled' })
  } catch (err: any) {
    console.error('[QuickTasks] cancelQuickTaskAction error:', err)
    return { success: false, error: err.message || 'Failed to cancel task' }
  }
}

/**
 * Mark all assigned quick tasks for current user as seen.
 * Removes the red notification dot once the recipient views Quick Tasks.
 */
export async function markQuickTasksSeenAction(): Promise<QuickTasksActionResponse<{ markedCount: number }>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const nowIso = new Date().toISOString()

    if (!shouldProbeQuickTasksTable()) {
      const allTasks = readFallbackTasks()
      let marked = 0
      allTasks.forEach((t) => {
        const isPersonal = Boolean(t.is_personal || t.assigned_by === t.assigned_to)
        const isUnread = t.is_read === false || (t.is_read === undefined && !isPersonal && t.assigned_by !== user.id)
        if (t.assigned_to === user.id && isUnread) {
          t.is_read = true
          t.seen_at = nowIso
          marked++
        }
      })
      if (marked > 0) {
        writeFallbackTasks(allTasks)
      }
      safeRevalidatePath('/quick-tasks')
      safeRevalidatePath('/')
      return { success: true, data: { markedCount: marked } }
    }

    const supabase = await createClient()

    // Update in Supabase
    const { data, error } = await supabase
      .from('quick_tasks')
      .update({
        is_read: true,
        seen_at: nowIso,
        updated_at: nowIso,
      })
      .eq('assigned_to', user.id)
      .eq('is_read', false)
      .select('id')

    if (error) {
      console.error('[QuickTasks] markQuickTasksSeenAction DB error:', {
        code: error.code,
        message: error.message,
        payloadShape: { userIdPresent: Boolean(user.id) },
      })
      if (!shouldAllowLocalFallback()) {
        return { success: false, error: error.message }
      }
      if (error.code === 'PGRST205' || error.code === '42703') {
        setQuickTasksTableUnavailable()
      }
      const allTasks = readFallbackTasks()
      let marked = 0
      allTasks.forEach((t) => {
        const isPersonal = Boolean(t.is_personal || t.assigned_by === t.assigned_to)
        const isUnread = t.is_read === false || (t.is_read === undefined && !isPersonal && t.assigned_by !== user.id)
        if (t.assigned_to === user.id && isUnread) {
          t.is_read = true
          t.seen_at = nowIso
          marked++
        }
      })
      if (marked > 0) {
        writeFallbackTasks(allTasks)
      }
      safeRevalidatePath('/quick-tasks')
      safeRevalidatePath('/')
      return { success: true, data: { markedCount: marked } }
    }

    setQuickTasksTableAvailable()

    // Always keep fallback store in sync if it has any unread records for this user
    try {
      const allTasks = readFallbackTasks()
      let markedFallback = 0
      allTasks.forEach((t) => {
        const isPersonal = Boolean(t.is_personal || t.assigned_by === t.assigned_to)
        const isUnread = t.is_read === false || (t.is_read === undefined && !isPersonal && t.assigned_by !== user.id)
        if (t.assigned_to === user.id && isUnread) {
          t.is_read = true
          t.seen_at = nowIso
          markedFallback++
        }
      })
      if (markedFallback > 0) {
        writeFallbackTasks(allTasks)
      }
    } catch {
      // ignore
    }

    safeRevalidatePath('/quick-tasks')
    safeRevalidatePath('/')

    return { success: true, data: { markedCount: data?.length || 0 } }
  } catch (err: any) {
    console.error('[QuickTasks] markQuickTasksSeenAction error:', err)
    return { success: false, error: err.message || 'Failed to mark tasks as seen' }
  }
}

/**
 * Fast badge count action for navbar trigger.
 * Returns count of Pending tasks and unread task assignment state for the current user.
 */
export async function getQuickTasksBadgeCountAction(): Promise<QuickTasksBadgeState> {
  try {
    const user = await getCurrentUser()
    if (!user) return { pendingCount: 0, hasUnreadAssignment: false, unreadAssignmentCount: 0 }

    if (!shouldProbeQuickTasksTable()) {
      return getFallbackBadgeState(user)
    }

    const supabase = await createClient()

    let pendingQuery = supabase
      .from('quick_tasks')
      .select('id', { count: 'exact' })
      .eq('status', 'Pending')
    if (typeof (pendingQuery as any).is === 'function') {
      pendingQuery = (pendingQuery as any).is('eod_synced_at', null)
    }

    if (user.role !== 'Admin') {
      // Non-admin: pending tasks assigned to them (personal + assigned)
      pendingQuery = pendingQuery.eq('assigned_to', user.id)
    } else {
      // Admin: pending tasks assigned to them + pending non-personal tasks
      pendingQuery = pendingQuery.or(`assigned_to.eq.${user.id},and(is_personal.is.false),and(is_personal.is.null)`)
    }

    // Unread assignment query (only newly assigned tasks by others that are unread & pending)
    let unreadQuery = supabase
      .from('quick_tasks')
      .select('id', { count: 'exact' })
      .eq('assigned_to', user.id)
      .neq('assigned_by', user.id)
      .or('is_personal.is.false,is_personal.is.null')
      .eq('is_read', false)
      .eq('status', 'Pending')
    if (typeof (unreadQuery as any).is === 'function') {
      unreadQuery = (unreadQuery as any).is('eod_synced_at', null)
    }

    const [pendingRes, unreadRes] = await Promise.all([pendingQuery, unreadQuery])

    // If PostgREST schema cache misses the table or returns 404/204 or error, fallback to resilient store
    if (
      pendingRes.error ||
      unreadRes.error ||
      pendingRes.status !== 200 ||
      unreadRes.status !== 200 ||
      pendingRes.data === null ||
      unreadRes.data === null
    ) {
      if (
        pendingRes.error?.code === 'PGRST205' ||
        pendingRes.error?.code === '42703' ||
        unreadRes.error?.code === 'PGRST205' ||
        unreadRes.error?.code === '42703'
      ) {
        setQuickTasksTableUnavailable()
      }
      return getFallbackBadgeState(user)
    }

    setQuickTasksTableAvailable()

    const unreadCount = unreadRes.count ?? (unreadRes.data ? unreadRes.data.length : 0)
    const pendingCount = pendingRes.count ?? (pendingRes.data ? pendingRes.data.length : 0)

    return {
      pendingCount,
      hasUnreadAssignment: unreadCount > 0,
      unreadAssignmentCount: unreadCount,
    }
  } catch (err) {
    console.error('[QuickTasks] getQuickTasksBadgeCountAction error, falling back:', err)
    try {
      const user = await getCurrentUser()
      if (!user) return { pendingCount: 0, hasUnreadAssignment: false, unreadAssignmentCount: 0 }
      return getFallbackBadgeState(user)
    } catch {
      return { pendingCount: 0, hasUnreadAssignment: false, unreadAssignmentCount: 0 }
    }
  }
}

/**
 * Persist custom drag-and-drop order for Quick Tasks.
 */
export async function reorderQuickTasksAction(
  orderedIds: string[]
): Promise<QuickTasksActionResponse<void>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const cleanIds = Array.from(new Set((orderedIds || []).filter((id) => typeof id === 'string' && id.trim() !== '')))
    if (cleanIds.length === 0) {
      return { success: true }
    }

    const orderMap = new Map<string, number>()
    cleanIds.forEach((id, index) => orderMap.set(id, index))

    if (!shouldProbeQuickTasksTable()) {
      const allTasks = readFallbackTasks()
      const updated = allTasks.map((t) =>
        orderMap.has(t.id) ? { ...t, order_index: orderMap.get(t.id)! } : t
      )
      writeFallbackTasks(updated)
      safeRevalidatePath('/quick-tasks')
      return { success: true }
    }

    const supabase = await createClient()
    const results = await Promise.all(
      cleanIds.map((id, index) =>
        supabase
          .from('quick_tasks')
          .update({ order_index: index })
          .eq('id', id)
      )
    )

    const firstError = results.find((r) => r.error)?.error
    if (firstError) {
      if (
        firstError.code === 'PGRST204' ||
        firstError.code === '42703' ||
        firstError.code === 'PGRST205'
      ) {
        if (firstError.code === 'PGRST205' && shouldAllowLocalFallback()) {
          setQuickTasksTableUnavailable()
          const allTasks = readFallbackTasks()
          const updated = allTasks.map((t) =>
            orderMap.has(t.id) ? { ...t, order_index: orderMap.get(t.id)! } : t
          )
          writeFallbackTasks(updated)
        } else {
          // Schema does not yet have order_index column: persist order per-user in fallback order store
          writeOrderFallback(user.id, cleanIds)
        }
        safeRevalidatePath('/quick-tasks')
        return { success: true }
      }
      return { success: false, error: firstError.message }
    }

    setQuickTasksTableAvailable()
    safeRevalidatePath('/quick-tasks')
    return { success: true }
  } catch (err: any) {
    console.error('[QuickTasks] reorderQuickTasksAction error:', err)
    return { success: false, error: err?.message || 'Failed to save task order' }
  }
}

function completeAndMoveFallbackTask(
  taskId: string,
  user: { id: string; role: string; employee_name?: string | null },
  nowIso: string,
  reportDate: string
): QuickTasksActionResponse<CompleteAndMoveQuickTaskResult> {
  const isAdmin = user.role === 'Admin'
  const allTasks = readFallbackTasks()
  const idx = allTasks.findIndex((t) => t.id === taskId)
  if (idx === -1) {
    return { success: false, error: 'Task not found' }
  }

  const task = allTasks[idx]
  const isPersonal = Boolean(task.is_personal || task.assigned_by === task.assigned_to)

  if (!isAdmin && task.assigned_to !== user.id) {
    return { success: false, error: 'Unauthorized: You can only complete tasks assigned to you' }
  }
  if (isAdmin && isPersonal && task.assigned_to !== user.id) {
    return { success: false, error: 'Unauthorized: Personal tasks are private to their owner' }
  }
  if (task.status === 'Cancelled') {
    return { success: false, error: 'Cancelled tasks cannot be completed' }
  }

  const taskText = normalizeQuickTaskForEOD(task.description, task.title)
  if (!taskText) {
    return { success: false, error: 'Task has no text to sync to EOD' }
  }

  const updatedTask: QuickTask = {
    ...task,
    status: 'Completed',
    completed_at: nowIso,
    completed_by: user.id,
    completed_by_name: user.employee_name || 'You',
    eod_synced_at: nowIso,
    eod_report_date: reportDate,
    updated_at: nowIso,
  }

  allTasks[idx] = updatedTask
  writeFallbackTasks(allTasks)

  const existingSynced = readEodSyncedFallback()
  const alreadyIdx = existingSynced.findIndex((e) => e.quick_task_id === taskId)
  const syncEntry: SyncedQuickTaskForEOD = {
    id: alreadyIdx !== -1 ? existingSynced[alreadyIdx].id : `sync-${taskId}`,
    employee_id: task.assigned_to,
    quick_task_id: taskId,
    task_text: taskText,
    report_date: reportDate,
    consumed_in_eod: false,
    completed_by: user.id,
    created_at: nowIso,
  }

  if (alreadyIdx !== -1) {
    existingSynced[alreadyIdx] = syncEntry
  } else {
    existingSynced.push(syncEntry)
  }
  writeEodSyncedFallback(existingSynced)

  safeRevalidatePath('/quick-tasks')
  safeRevalidatePath('/eod')
  safeRevalidatePath('/')

  return {
    success: true,
    data: {
      taskId,
      employeeId: task.assigned_to,
      reportDate,
      taskText,
      task: updatedTask,
    },
  }
}

/**
 * Complete a Quick Task, transfer it to `assigned_to`'s Today EOD handoff (IST date),
 * and hide/remove it from active Quick Tasks lists & badge counts.
 */
export async function completeAndMoveQuickTaskToEODAction(
  taskId: string
): Promise<QuickTasksActionResponse<CompleteAndMoveQuickTaskResult>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const nowIso = new Date().toISOString()
    const reportDate = getTodayISTDateString()

    if (!shouldProbeQuickTasksTable()) {
      return completeAndMoveFallbackTask(taskId, user, nowIso, reportDate)
    }

    const supabase = await createClient()
    const isAdmin = user.role === 'Admin'

    const { data: existingTask, error: fetchError } = await supabase
      .from('quick_tasks')
      .select('*')
      .eq('id', taskId)
      .single()

    if (fetchError) {
      if (
        (fetchError.code === 'PGRST205' || fetchError.code === '42703' || fetchError.code === 'PGRST204') &&
        shouldAllowLocalFallback()
      ) {
        setQuickTasksTableUnavailable()
        return completeAndMoveFallbackTask(taskId, user, nowIso, reportDate)
      }
      return { success: false, error: fetchError.message || 'Task not found' }
    }

    if (!existingTask) {
      return { success: false, error: 'Task not found' }
    }

    const isPersonal = Boolean(existingTask.is_personal || existingTask.assigned_by === existingTask.assigned_to)
    if (!isAdmin && existingTask.assigned_to !== user.id) {
      return { success: false, error: 'Unauthorized: You can only complete tasks assigned to you' }
    }
    if (isAdmin && isPersonal && existingTask.assigned_to !== user.id) {
      return { success: false, error: 'Unauthorized: Personal tasks are private to their owner' }
    }
    if (existingTask.status === 'Cancelled') {
      return { success: false, error: 'Cancelled tasks cannot be completed' }
    }

    const taskText = normalizeQuickTaskForEOD(existingTask.description, existingTask.title)
    if (!taskText) {
      return { success: false, error: 'Task has no text to sync to EOD' }
    }

    const targetEmployeeId = existingTask.assigned_to

    const { data: updatedTask, error: updateError } = await supabase
      .from('quick_tasks')
      .update({
        status: 'Completed',
        completed_at: nowIso,
        completed_by: user.id,
        eod_synced_at: nowIso,
        eod_report_date: reportDate,
        updated_at: nowIso,
      })
      .eq('id', taskId)
      .select()
      .single()

    if (updateError) {
      if (
        (updateError.code === 'PGRST205' || updateError.code === '42703' || updateError.code === 'PGRST204') &&
        shouldAllowLocalFallback()
      ) {
        setQuickTasksTableUnavailable()
        return completeAndMoveFallbackTask(taskId, user, nowIso, reportDate)
      }
      return { success: false, error: updateError.message }
    }

    const { data: existingSync, error: syncCheckError } = await supabase
      .from('eod_completed_quick_tasks')
      .select('id')
      .eq('quick_task_id', taskId)
      .maybeSingle()

    if (syncCheckError) {
      if (
        (syncCheckError.code === 'PGRST205' || syncCheckError.code === '42703' || syncCheckError.code === 'PGRST204') &&
        shouldAllowLocalFallback()
      ) {
        setQuickTasksTableUnavailable()
        return completeAndMoveFallbackTask(taskId, user, nowIso, reportDate)
      }
      return { success: false, error: syncCheckError.message }
    }

    const syncPayload = {
      employee_id: targetEmployeeId,
      quick_task_id: taskId,
      task_text: taskText,
      report_date: reportDate,
      consumed_in_eod: false,
      completed_by: user.id,
    }

    const { error: syncError } = existingSync?.id
      ? await supabase
          .from('eod_completed_quick_tasks')
          .update(syncPayload)
          .eq('id', existingSync.id)
      : await supabase
          .from('eod_completed_quick_tasks')
          .insert(syncPayload)

    if (syncError) {
      if (
        (syncError.code === 'PGRST205' || syncError.code === '42703' || syncError.code === 'PGRST204') &&
        shouldAllowLocalFallback()
      ) {
        setQuickTasksTableUnavailable()
        return completeAndMoveFallbackTask(taskId, user, nowIso, reportDate)
      }
      return { success: false, error: syncError.message }
    }

    setQuickTasksTableAvailable()
    safeRevalidatePath('/quick-tasks')
    safeRevalidatePath('/eod')
    safeRevalidatePath('/')

    return {
      success: true,
      data: {
        taskId,
        employeeId: targetEmployeeId,
        reportDate,
        taskText,
        task: updatedTask,
      },
    }
  } catch (err: any) {
    console.error('[QuickTasks] completeAndMoveQuickTaskToEODAction error:', err)
    return { success: false, error: err?.message || 'Failed to complete and sync task to EOD' }
  }
}

/**
 * Fetch completed Quick Tasks synced for a specific employee and report date (default: today IST).
 * Strictly scoped: employees can only read their own synced tasks; Admin/HR can read for proxy EODs.
 */
export async function getTodaySyncedQuickTasksForEODAction(
  employeeId?: string,
  reportDate?: string,
  options?: { includeConsumed?: boolean }
): Promise<QuickTasksActionResponse<SyncedQuickTaskForEOD[]>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const targetEmployeeId = employeeId || user.id
    const targetDate = reportDate || getTodayISTDateString()
    const canManage = user.role === 'Admin' || user.role === 'HR'

    if (targetEmployeeId !== user.id && !canManage) {
      return { success: false, error: 'Unauthorized: Cannot read synced tasks for another employee' }
    }

    const getFallbackEntries = () => {
      const entries = readEodSyncedFallback()
        .filter((e) => {
          if (e.employee_id !== targetEmployeeId || e.report_date !== targetDate) return false
          if (!options?.includeConsumed && e.consumed_in_eod) return false
          return true
        })
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      return entries
    }

    if (!shouldProbeQuickTasksTable()) {
      return { success: true, data: getFallbackEntries() }
    }

    const supabase = await createClient()
    let query = supabase
      .from('eod_completed_quick_tasks')
      .select('id, employee_id, quick_task_id, task_text, report_date, consumed_in_eod, completed_by, created_at')
      .eq('employee_id', targetEmployeeId)
      .eq('report_date', targetDate)

    if (!options?.includeConsumed) {
      query = query.eq('consumed_in_eod', false)
    }

    const { data, error } = await query.order('created_at', { ascending: true })

    if (error) {
      if (
        (error.code === 'PGRST205' || error.code === '42703' || error.code === 'PGRST204') &&
        shouldAllowLocalFallback()
      ) {
        setQuickTasksTableUnavailable()
        return { success: true, data: getFallbackEntries() }
      }
      return { success: false, error: error.message }
    }

    return { success: true, data: (data || []) as SyncedQuickTaskForEOD[] }
  } catch (err: any) {
    console.error('[QuickTasks] getTodaySyncedQuickTasksForEODAction error:', err)
    return { success: false, error: err?.message || 'Failed to load synced EOD tasks' }
  }
}

/**
 * Permanently delete all Completed Quick Tasks within the current user's permitted scope.
 * - Non-Admin: permanently deletes their own completed personal tasks.
 * - Admin: permanently deletes their own completed tasks and completed assigned (non-personal) tasks.
 */
export async function clearCompletedQuickTasksAction(
  assigneeId?: string
): Promise<QuickTasksActionResponse<{ deletedCount: number; deletedIds: string[] }>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const isAdmin = user.role === 'Admin'

    const clearFallback = () => {
      const allTasks = readFallbackTasks()
      const deletedIds: string[] = []
      const remaining = allTasks.filter((t) => {
        if (t.status !== 'Completed') return true
        const isPersonal = Boolean(t.is_personal || t.assigned_by === t.assigned_to)

        let canClear = false
        if (!isAdmin) {
          canClear = t.assigned_to === user.id && isPersonal
        } else if (assigneeId === 'PERSONAL') {
          canClear = t.assigned_to === user.id && isPersonal
        } else if (assigneeId && assigneeId !== 'ALL') {
          canClear = t.assigned_to === assigneeId && !isPersonal
        } else {
          canClear = t.assigned_to === user.id || !isPersonal
        }

        if (canClear) {
          deletedIds.push(t.id)
          return false
        }
        return true
      })

      if (deletedIds.length > 0) {
        writeFallbackTasks(remaining)
      }
      safeRevalidatePath('/quick-tasks')
      safeRevalidatePath('/')
      return { success: true, data: { deletedCount: deletedIds.length, deletedIds } }
    }

    if (!shouldProbeQuickTasksTable()) {
      return clearFallback()
    }

    const supabase = await createClient()
    let query = supabase
      .from('quick_tasks')
      .delete()
      .eq('status', 'Completed')

    if (!isAdmin) {
      query = query.eq('assigned_to', user.id).eq('is_personal', true)
    } else if (assigneeId === 'PERSONAL') {
      query = query.eq('assigned_to', user.id).eq('is_personal', true)
    } else if (assigneeId && assigneeId !== 'ALL') {
      query = query.eq('assigned_to', assigneeId).or('is_personal.is.false,is_personal.is.null')
    } else {
      query = query.or(`assigned_to.eq.${user.id},and(is_personal.is.false),and(is_personal.is.null)`)
    }

    const { data, error } = await query.select('id')

    if (error) {
      if ((error.code === 'PGRST205' || error.code === '42703') && shouldAllowLocalFallback()) {
        setQuickTasksTableUnavailable()
        return clearFallback()
      }
      return { success: false, error: error.message }
    }

    const deletedIds = (data || []).map((row: { id: string }) => row.id)
    safeRevalidatePath('/quick-tasks')
    safeRevalidatePath('/')

    return {
      success: true,
      data: {
        deletedCount: deletedIds.length,
        deletedIds,
      },
    }
  } catch (err: any) {
    console.error('[QuickTasks] clearCompletedQuickTasksAction error:', err)
    return { success: false, error: err?.message || 'Failed to clear completed tasks' }
  }
}

/**
 * Mark synced Quick Tasks as consumed once persisted into `eod_reports.tasks_accomplished`.
 */
export async function markSyncedQuickTasksConsumedForEOD(
  employeeId: string,
  reportDate: string,
  supabaseClient?: any
): Promise<void> {
  try {
    const entries = readEodSyncedFallback()
    let changed = false
    const next = entries.map((e) => {
      if (e.employee_id === employeeId && e.report_date === reportDate && !e.consumed_in_eod) {
        changed = true
        return { ...e, consumed_in_eod: true }
      }
      return e
    })
    if (changed) {
      writeEodSyncedFallback(next)
    }

    if (!shouldProbeQuickTasksTable()) return

    const supabase = supabaseClient || (await createClient())
    await supabase
      .from('eod_completed_quick_tasks')
      .update({ consumed_in_eod: true })
      .eq('employee_id', employeeId)
      .eq('report_date', reportDate)
      .eq('consumed_in_eod', false)
  } catch (err) {
    console.error('[QuickTasks] markSyncedQuickTasksConsumedForEOD error:', err)
  }
}


