'use server'

import path from 'path'
import crypto from 'crypto'
import { readJsonStoreSync, writeJsonStoreSync } from '@/lib/utils/file-store-cache'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { isAdminRole } from '@/config/departments'
import type { AppRole } from '@/config/rbac'
import { getISTDateString } from '@/lib/utils/time'
import { getUpscalingPlanningWindow } from '@/lib/utils/upscaling'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'
import {
  ADMIN_AUDIT_STATUSES,
  HR_AUDIT_STATUSES,
  UPSCALING_STATUSES,
  type AdminAuditStatus,
  type HrAuditStatus,
  type UpscalingActionResponse,
  type UpscalingAuditItem,
  type UpscalingAuditResult,
  type UpscalingChecklistItem,
  type UpscalingEmployeeMeta,
  type UpscalingItem,
  type UpscalingTimeLog,
  type UpscalingWindowInfo,
} from '@/types/upscaling'

const UPSCALING_ITEM_COLUMNS =
  'id, employee_id, user_id, plan_year, plan_month, title, category, description, resource_url, estimated_hours, time_spent_minutes, progress_percent, status, learning_notes, completed_at, hr_audit_status, hr_audit_note, hr_audited_by, hr_audited_at, admin_audit_status, admin_audit_note, admin_audited_by, admin_audited_at, added_by, added_by_reason, created_at, updated_at'

const UPSCALING_CHECKLIST_COLUMNS =
  'id, item_id, user_id, target_date, title, is_completed, completed_at, order_index, created_at, updated_at'

const UPSCALING_TIME_LOG_COLUMNS =
  'id, item_id, employee_id, user_id, logged_minutes, note, logged_date, created_at'

function safeRevalidateUpscaling() {
  try {
    revalidatePath('/upscaling')
  } catch {
    // Ignore in Vitest / non-request contexts
  }
}

interface FallbackUpscalingStore {
  items: UpscalingItem[]
  logs: UpscalingTimeLog[]
  checklist: UpscalingChecklistItem[]
}

const FALLBACK_DIR = path.join(process.cwd(), 'scratch')
const DEFAULT_FALLBACK_FILE = 'upscaling_store.json'

function getFallbackPath(): string {
  const custom = process.env.UPSCALING_STORE_PATH
  return path.join(/*turbopackIgnore: true*/ FALLBACK_DIR, custom ? path.basename(custom) : DEFAULT_FALLBACK_FILE)
}

function shouldAllowLocalFallback(): boolean {
  if (process.env.NODE_ENV === 'test' || process.env.UPSCALING_STORE_PATH) return true
  return !Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production')
}

function isMissingTableError(error: any): boolean {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '')
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /does not exist|schema cache|could not find the table/i.test(msg)
  )
}

let isUpscalingTableAvailable: boolean | null = null
let lastTableProbeAt = 0
const TABLE_PROBE_TTL_MS = 60 * 1000

function shouldUseSupabase(): boolean {
  if (!shouldAllowLocalFallback()) return true
  if (isUpscalingTableAvailable === null) return true
  if (!isUpscalingTableAvailable && Date.now() - lastTableProbeAt > TABLE_PROBE_TTL_MS) return true
  return isUpscalingTableAvailable
}

function markTableUnavailable() {
  isUpscalingTableAvailable = false
  lastTableProbeAt = Date.now()
}

function markTableAvailable() {
  isUpscalingTableAvailable = true
}

function readFallbackStore(): FallbackUpscalingStore {
  try {
    const parsed = readJsonStoreSync<Partial<FallbackUpscalingStore>>(getFallbackPath(), {})
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      checklist: Array.isArray(parsed.checklist) ? parsed.checklist : [],
    }
  } catch {
    return { items: [], logs: [], checklist: [] }
  }
}

function writeFallbackStore(store: FallbackUpscalingStore): void {
  try {
    writeJsonStoreSync(getFallbackPath(), store)
  } catch (err) {
    console.warn('[Upscaling] Failed to write local fallback store:', err)
  }
}

const optionalUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .or(z.literal(''))
  .refine(
    (val) => {
      if (!val) return true
      try {
        const parsed = new URL(val)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Resource URL must be a valid http(s) link' }
  )

const checklistDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Target date must be in YYYY-MM-DD format')

const checklistEntryInputSchema = z.object({
  target_date: checklistDateSchema,
  title: z.string().trim().min(1, 'Checklist task title is required').max(300),
})

const createItemSchema = z.object({
  title: z.string().trim().min(2, 'Topic title must be at least 2 characters').max(200),
  category: z.string().trim().min(1).max(60).default('Other'),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  resource_url: optionalUrlSchema,
  estimated_hours: z.coerce.number().min(0, 'Estimated hours cannot be negative').max(500).default(1),
  plan_year: z.coerce.number().int().min(2020).max(2100).optional(),
  plan_month: z.coerce.number().int().min(1).max(12).optional(),
  target_employee_id: z.string().uuid().optional(),
  target_user_id: z.string().uuid().optional(),
  added_by_reason: z.string().trim().max(500).optional().or(z.literal('')),
  checklist: z.array(checklistEntryInputSchema).max(50).optional(),
})

const updateProgressSchema = z.object({
  add_minutes: z.coerce.number().int().min(1).max(1440).optional(),
  time_spent_minutes: z.coerce.number().int().min(0).max(100000).optional(),
  log_note: z.string().trim().max(500).optional().or(z.literal('')),
  estimated_hours: z.coerce.number().min(0).max(500).optional(),
  progress_percent: z.coerce.number().int().min(0).max(100).optional(),
  status: z.enum(UPSCALING_STATUSES).optional(),
  learning_notes: z.string().trim().max(4000).optional().or(z.literal('')),
  resource_url: optionalUrlSchema,
  title: z.string().trim().min(2).max(200).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
})

const auditSchema = z.object({
  auditStatus: z.string().trim().min(1),
  auditNote: z.string().trim().max(2000).optional().or(z.literal('')),
})

function normalizeRole(profileRole?: string | null, onboardingRole?: string | null): AppRole {
  if (isAdminRole(profileRole)) return 'Admin'
  if (profileRole === 'HR') return 'HR'
  if (profileRole === 'Manager' || onboardingRole === 'Manager') return 'Manager'
  return 'Employee'
}

async function resolveTargetUserForOnboarding(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  targetEmployeeId?: string,
  targetUserId?: string
): Promise<{ user_id: string; employee_id: string | null; role: AppRole } | null> {
  if (targetEmployeeId) {
    const { data: emp } = await admin
      .from('employee_onboarding')
      .select('id, email, employee_id_number, role')
      .eq('id', targetEmployeeId)
      .maybeSingle()

    if (!emp) return null

    // Find matching profile by id, employee_id, or email
    let profile: { id: string; role: string | null } | null = null
    const { data: byId } = await admin
      .from('profiles')
      .select('id, role')
      .eq('id', emp.id)
      .maybeSingle()
    if (byId) {
      profile = byId
    } else if (emp.employee_id_number) {
      const { data: byCode } = await admin
        .from('profiles')
        .select('id, role')
        .eq('employee_id', emp.employee_id_number)
        .maybeSingle()
      if (byCode) profile = byCode
    }

    if (!profile && emp.email) {
      // Fallback lookup via employee_onboarding id not matching profile id
      const { data: byEmailProfile } = await admin
        .from('profiles')
        .select('id, role')
        .eq('email', emp.email)
        .maybeSingle()
      if (byEmailProfile) profile = byEmailProfile
    }

    if (!profile) return null
    return {
      user_id: profile.id,
      employee_id: emp.id,
      role: normalizeRole(profile.role, emp.role),
    }
  }

  if (targetUserId) {
    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, employee_id')
      .eq('id', targetUserId)
      .maybeSingle()
    if (!profile) return null

    let empId: string | null = null
    let empRole: string | null = null
    if (profile.employee_id) {
      const { data: emp } = await admin
        .from('employee_onboarding')
        .select('id, role')
        .eq('employee_id_number', profile.employee_id)
        .maybeSingle()
      if (emp) {
        empId = emp.id
        empRole = emp.role
      }
    }

    return {
      user_id: profile.id,
      employee_id: empId,
      role: normalizeRole(profile.role, empRole),
    }
  }

  return null
}

function sortChecklistItems(list: UpscalingChecklistItem[]): UpscalingChecklistItem[] {
  return [...list].sort((a, b) => {
    const d = a.target_date.localeCompare(b.target_date)
    if (d !== 0) return d
    const o = (a.order_index || 0) - (b.order_index || 0)
    if (o !== 0) return o
    return a.created_at.localeCompare(b.created_at)
  })
}

async function attachChecklistsToItems<T extends UpscalingItem>(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  items: T[]
): Promise<T[]> {
  if (items.length === 0) return items

  const itemIds = items.map((i) => i.id)
  let allRows: UpscalingChecklistItem[] = []

  if (shouldUseSupabase()) {
    const { data, error } = await admin
      .from('upscaling_checklist_items')
      .select(UPSCALING_CHECKLIST_COLUMNS)
      .in('item_id', itemIds)
      .order('target_date', { ascending: true })
      .order('order_index', { ascending: true })
      .order('created_at', { ascending: true })

    if (!error) {
      allRows = sortChecklistItems((data || []) as UpscalingChecklistItem[])
    } else if (isMissingTableError(error) && shouldAllowLocalFallback()) {
      const idSet = new Set(itemIds)
      allRows = sortChecklistItems(
        readFallbackStore().checklist.filter((c) => idSet.has(c.item_id))
      )
    } else if (!isMissingTableError(error)) {
      console.warn('[Upscaling] attachChecklistsToItems DB error:', {
        code: error.code,
        message: error.message,
      })
    }
  } else {
    const idSet = new Set(itemIds)
    allRows = sortChecklistItems(
      readFallbackStore().checklist.filter((c) => idSet.has(c.item_id))
    )
  }

  const byItemId = new Map<string, UpscalingChecklistItem[]>()
  for (const row of allRows) {
    const arr = byItemId.get(row.item_id) || []
    arr.push(row)
    byItemId.set(row.item_id, arr)
  }

  return items.map((item) => {
    const list = byItemId.get(item.id) || []
    const completed = list.filter((c) => c.is_completed).length
    return {
      ...item,
      checklist: list,
      checklist_total: list.length,
      checklist_completed: completed,
    }
  })
}

/**
 * Fetch the caller's own Upscaling items for a given month/year + IST planning window state.
 */
export async function getMyUpscalingItemsAction(
  year?: number,
  month?: number
): Promise<UpscalingActionResponse<{ items: UpscalingItem[]; window: UpscalingWindowInfo }>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const window = getUpscalingPlanningWindow(year, month)

    if (shouldUseSupabase()) {
      const admin = await createAdminClient()
      const { data, error } = await admin
        .from('upscaling_items')
        .select(UPSCALING_ITEM_COLUMNS)
        .eq('user_id', user.id)
        .eq('plan_year', window.targetYear)
        .eq('plan_month', window.targetMonth)
        .order('created_at', { ascending: false })

      if (!error) {
        markTableAvailable()
        const withChecklists = await attachChecklistsToItems(
          admin,
          (data || []) as UpscalingItem[]
        )
        return {
          success: true,
          data: {
            items: withChecklists,
            window,
          },
        }
      }

      if (!isMissingTableError(error) || !shouldAllowLocalFallback()) {
        console.warn('[Upscaling] getMyUpscalingItems DB error:', {
          code: error.code,
          message: error.message,
        })
        return { success: false, error: 'Failed to load Upscaling topics' }
      }

      markTableUnavailable()
    }

    const store = readFallbackStore()
    const rawFallbackItems = store.items
      .filter(
        (i) =>
          i.user_id === user.id &&
          i.plan_year === window.targetYear &&
          i.plan_month === window.targetMonth
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at))

    const admin = await createAdminClient()
    const items = await attachChecklistsToItems(admin, rawFallbackItems)

    return {
      success: true,
      data: {
        items,
        window,
      },
    }
  } catch (err) {
    console.error('[Upscaling] getMyUpscalingItems exception:', err)
    return { success: false, error: 'Failed to load Upscaling topics' }
  }
}

/**
 * Create a new monthly Upscaling learning topic.
 * Enforces the IST 1st–7th First-Week Rule for Employee/Manager/HR self-planning.
 * Allows HR/Admin to add on behalf of an employee (with audit reason after the 7th).
 */
export async function createUpscalingItemAction(
  rawPayload: z.input<typeof createItemSchema>
): Promise<UpscalingActionResponse<UpscalingItem>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const parsed = createItemSchema.safeParse(rawPayload)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid Upscaling topic input',
      }
    }

    const input = parsed.data
    const window = getUpscalingPlanningWindow(input.plan_year, input.plan_month)
    const isAdmin = isAdminRole(user.role)
    const isHR = user.role === 'HR'

    const isOnBehalf = Boolean(
      (input.target_user_id && input.target_user_id !== user.id) ||
        (input.target_employee_id && input.target_employee_id !== user.onboarding_id)
    )

    if (isOnBehalf && !isAdmin && !isHR) {
      return { success: false, error: 'Unauthorized: cannot add Upscaling topics for another employee' }
    }

    const admin = await createAdminClient()
    let targetUserId = user.id
    let targetEmployeeId = user.onboarding_id || null

    if (isOnBehalf) {
      const resolved = await resolveTargetUserForOnboarding(
        admin,
        input.target_employee_id,
        input.target_user_id
      )
      if (!resolved) {
        return { success: false, error: 'Target employee account could not be found' }
      }
      if (isHR && !isAdmin && isAdminRole(resolved.role)) {
        return { success: false, error: 'Unauthorized: HR cannot create or modify Admin Upscaling records' }
      }
      targetUserId = resolved.user_id
      targetEmployeeId = resolved.employee_id
    }

    const insertPayload = {
      employee_id: targetEmployeeId,
      user_id: targetUserId,
      plan_year: window.targetYear,
      plan_month: window.targetMonth,
      title: input.title,
      category: input.category || 'Other',
      description: input.description || null,
      resource_url: input.resource_url || null,
      estimated_hours: input.estimated_hours,
      time_spent_minutes: 0,
      progress_percent: 0,
      status: 'Planned' as const,
      added_by: user.id,
      added_by_reason: input.added_by_reason || null,
    }

    const initialChecklist = (input.checklist || []).map((entry, idx) => ({
      target_date: entry.target_date,
      title: entry.title,
      order_index: idx,
    }))

    if (shouldUseSupabase()) {
      const { data, error } = await admin
        .from('upscaling_items')
        .insert(insertPayload)
        .select(UPSCALING_ITEM_COLUMNS)
        .single()

      if (!error && data) {
        markTableAvailable()
        let createdChecklist: UpscalingChecklistItem[] = []
        if (initialChecklist.length > 0) {
          const { data: clData, error: clError } = await admin
            .from('upscaling_checklist_items')
            .insert(
              initialChecklist.map((c) => ({
                item_id: data.id,
                user_id: targetUserId,
                target_date: c.target_date,
                title: c.title,
                is_completed: false,
                order_index: c.order_index,
              }))
            )
            .select(UPSCALING_CHECKLIST_COLUMNS)
          if (!clError && clData) {
            createdChecklist = sortChecklistItems(clData as UpscalingChecklistItem[])
          }
        }
        safeRevalidateUpscaling()
        return {
          success: true,
          data: {
            ...(data as UpscalingItem),
            checklist: createdChecklist,
            checklist_total: createdChecklist.length,
            checklist_completed: 0,
          },
        }
      }

      if (!isMissingTableError(error) || !shouldAllowLocalFallback()) {
        console.warn('[Upscaling] createUpscalingItem DB error:', {
          code: error?.code,
          message: error?.message,
        })
        return { success: false, error: 'Failed to create Upscaling topic' }
      }

      markTableUnavailable()
    }

    const nowIso = new Date().toISOString()
    const newItem: UpscalingItem = {
      id: crypto.randomUUID(),
      ...insertPayload,
      learning_notes: null,
      completed_at: null,
      hr_audit_status: 'Pending',
      hr_audit_note: null,
      hr_audited_by: null,
      hr_audited_at: null,
      admin_audit_status: 'Pending',
      admin_audit_note: null,
      admin_audited_by: null,
      admin_audited_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    }
    const store = readFallbackStore()
    const createdChecklist: UpscalingChecklistItem[] = initialChecklist.map((c) => ({
      id: crypto.randomUUID(),
      item_id: newItem.id,
      user_id: targetUserId,
      target_date: c.target_date,
      title: c.title,
      is_completed: false,
      completed_at: null,
      order_index: c.order_index,
      created_at: nowIso,
      updated_at: nowIso,
    }))
    newItem.checklist = sortChecklistItems(createdChecklist)
    newItem.checklist_total = createdChecklist.length
    newItem.checklist_completed = 0
    store.items.push(newItem)
    store.checklist.push(...createdChecklist)
    writeFallbackStore(store)
    safeRevalidateUpscaling()
    return { success: true, data: newItem }
  } catch (err) {
    console.error('[Upscaling] createUpscalingItem exception:', err)
    return { success: false, error: 'Failed to create Upscaling topic' }
  }
}

async function fetchUpscalingItemById(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  itemId: string
): Promise<{ item: UpscalingItem | null; useFallback: boolean }> {
  if (shouldUseSupabase()) {
    const { data, error } = await admin
      .from('upscaling_items')
      .select(UPSCALING_ITEM_COLUMNS)
      .eq('id', itemId)
      .maybeSingle()

    if (!error) {
      markTableAvailable()
      return { item: (data as UpscalingItem) || null, useFallback: false }
    }

    if (!isMissingTableError(error) || !shouldAllowLocalFallback()) {
      return { item: null, useFallback: false }
    }

    markTableUnavailable()
  }

  const store = readFallbackStore()
  const found = store.items.find((i) => i.id === itemId) || null
  return { item: found, useFallback: true }
}

/**
 * Update progress, learning time, status, notes, or resource URL for an existing topic.
 * Allowed on ANY day of the month for the item owner (or HR/Admin).
 */
export async function updateUpscalingProgressAction(
  itemId: string,
  rawPayload: z.input<typeof updateProgressSchema>
): Promise<UpscalingActionResponse<UpscalingItem>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const parsed = updateProgressSchema.safeParse(rawPayload)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid progress update input',
      }
    }

    const input = parsed.data
    const admin = await createAdminClient()

    const { item: existing, useFallback } = await fetchUpscalingItemById(admin, itemId)
    if (!existing) {
      return { success: false, error: 'Upscaling topic not found' }
    }

    const isOwner = existing.user_id === user.id
    const isAdmin = isAdminRole(user.role)
    const isHR = user.role === 'HR'

    if (!isOwner && !isAdmin) {
      if (!isHR) {
        return { success: false, error: 'Unauthorized: you can only update your own Upscaling topics' }
      }
      // HR cannot modify Admin records
      const { data: targetProfile } = await admin
        .from('profiles')
        .select('role')
        .eq('id', existing.user_id)
        .maybeSingle()
      if (isAdminRole(targetProfile?.role)) {
        return { success: false, error: 'Unauthorized: HR cannot access or modify Admin Upscaling records' }
      }
    }

    let nextTimeSpent = existing.time_spent_minutes
    let loggedDelta = 0

    if (input.add_minutes !== undefined) {
      nextTimeSpent = existing.time_spent_minutes + input.add_minutes
      loggedDelta = input.add_minutes
    } else if (input.time_spent_minutes !== undefined) {
      nextTimeSpent = input.time_spent_minutes
      loggedDelta = Math.max(0, input.time_spent_minutes - existing.time_spent_minutes)
    }

    const nextStatus = input.status ?? existing.status
    let nextProgress = input.progress_percent ?? existing.progress_percent
    let nextCompletedAt = existing.completed_at

    if (nextStatus === 'Completed') {
      if (existing.status !== 'Completed') {
        nextCompletedAt = new Date().toISOString()
      }
      if (input.progress_percent === undefined) {
        nextProgress = 100
      }
    } else if (existing.status === 'Completed' && input.status) {
      nextCompletedAt = null
    }

    // Automatically move Planned -> In Progress when time or progress > 0 is logged
    let resolvedStatus = nextStatus
    if (
      !input.status &&
      existing.status === 'Planned' &&
      (loggedDelta > 0 || nextTimeSpent > 0 || nextProgress > 0)
    ) {
      resolvedStatus = nextProgress >= 100 ? 'Completed' : 'In Progress'
      if (resolvedStatus === 'Completed') {
        nextCompletedAt = new Date().toISOString()
      }
    }

    const updateFields: Record<string, unknown> = {
      time_spent_minutes: nextTimeSpent,
      progress_percent: nextProgress,
      status: resolvedStatus,
      completed_at: nextCompletedAt,
      updated_at: new Date().toISOString(),
    }

    if (input.estimated_hours !== undefined) updateFields.estimated_hours = input.estimated_hours
    if (input.learning_notes !== undefined) updateFields.learning_notes = input.learning_notes || null
    if (input.resource_url !== undefined) updateFields.resource_url = input.resource_url || null
    if (input.title !== undefined) updateFields.title = input.title
    if (input.category !== undefined) updateFields.category = input.category
    if (input.description !== undefined) updateFields.description = input.description || null

    if (!useFallback && shouldUseSupabase()) {
      const { data: updated, error: updateError } = await admin
        .from('upscaling_items')
        .update(updateFields)
        .eq('id', itemId)
        .select(UPSCALING_ITEM_COLUMNS)
        .single()

      if (updateError || !updated) {
        console.warn('[Upscaling] updateUpscalingProgress DB error:', {
          code: updateError?.code,
          message: updateError?.message,
        })
        return { success: false, error: 'Failed to update Upscaling progress' }
      }

      if (loggedDelta > 0) {
        await admin.from('upscaling_time_logs').insert({
          item_id: itemId,
          employee_id: existing.employee_id,
          user_id: existing.user_id,
          logged_minutes: loggedDelta,
          note: input.log_note || null,
          logged_date: getISTDateString(),
        })
      }

      safeRevalidateUpscaling()
      return { success: true, data: updated as UpscalingItem }
    }

    const store = readFallbackStore()
    const idx = store.items.findIndex((i) => i.id === itemId)
    if (idx === -1) {
      return { success: false, error: 'Upscaling topic not found' }
    }
    const updatedItem: UpscalingItem = {
      ...store.items[idx],
      ...(updateFields as Partial<UpscalingItem>),
    }
    store.items[idx] = updatedItem
    if (loggedDelta > 0) {
      store.logs.push({
        id: crypto.randomUUID(),
        item_id: itemId,
        employee_id: existing.employee_id,
        user_id: existing.user_id,
        logged_minutes: loggedDelta,
        note: input.log_note || null,
        logged_date: getISTDateString(),
        created_at: new Date().toISOString(),
      })
    }
    writeFallbackStore(store)
    safeRevalidateUpscaling()
    return { success: true, data: updatedItem }
  } catch (err) {
    console.error('[Upscaling] updateUpscalingProgress exception:', err)
    return { success: false, error: 'Failed to update Upscaling progress' }
  }
}

/**
 * Delete an Upscaling item.
 * Owners can delete uncompleted items during the first week (1st–7th IST).
 * HR can delete Employee/Manager/own items; Admin can delete any item.
 */
export async function deleteUpscalingItemAction(itemId: string): Promise<UpscalingActionResponse> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const admin = await createAdminClient()
    const { item: existing, useFallback } = await fetchUpscalingItemById(admin, itemId)
    if (!existing) {
      return { success: false, error: 'Upscaling topic not found' }
    }

    const isOwner = existing.user_id === user.id
    const isAdmin = isAdminRole(user.role)
    const isHR = user.role === 'HR'

    if (!isAdmin) {
      if (isOwner) {
        if (existing.status === 'Completed' && !isHR) {
          return { success: false, error: 'Completed topics cannot be deleted.' }
        }
      } else if (isHR) {
        const { data: targetProfile } = await admin
          .from('profiles')
          .select('role')
          .eq('id', existing.user_id)
          .maybeSingle()
        if (isAdminRole(targetProfile?.role)) {
          return { success: false, error: 'Unauthorized: HR cannot delete Admin Upscaling records' }
        }
      } else {
        return { success: false, error: 'Unauthorized: you can only delete your own Upscaling topics' }
      }
    }

    if (!useFallback && shouldUseSupabase()) {
      const { error: deleteError } = await admin.from('upscaling_items').delete().eq('id', itemId)
      if (deleteError) {
        console.warn('[Upscaling] deleteUpscalingItem DB error:', {
          code: deleteError.code,
          message: deleteError.message,
        })
        return { success: false, error: 'Failed to delete Upscaling topic' }
      }
      safeRevalidateUpscaling()
      return { success: true }
    }

    const store = readFallbackStore()
    store.items = store.items.filter((i) => i.id !== itemId)
    store.logs = store.logs.filter((l) => l.item_id !== itemId)
    store.checklist = store.checklist.filter((c) => c.item_id !== itemId)
    writeFallbackStore(store)
    safeRevalidateUpscaling()
    return { success: true }
  } catch (err) {
    console.error('[Upscaling] deleteUpscalingItem exception:', err)
    return { success: false, error: 'Failed to delete Upscaling topic' }
  }
}

/**
 * Fetch time log history for a specific Upscaling item.
 */
export async function getUpscalingTimeLogsAction(
  itemId: string
): Promise<UpscalingActionResponse<UpscalingTimeLog[]>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const admin = await createAdminClient()
    const { item, useFallback } = await fetchUpscalingItemById(admin, itemId)
    if (!item) {
      return { success: false, error: 'Upscaling topic not found' }
    }

    const isOwner = item.user_id === user.id
    const isAdmin = isAdminRole(user.role)
    const isHR = user.role === 'HR'

    if (!isOwner && !isAdmin) {
      if (!isHR) {
        return { success: false, error: 'Unauthorized' }
      }
      const { data: targetProfile } = await admin
        .from('profiles')
        .select('role')
        .eq('id', item.user_id)
        .maybeSingle()
      if (isAdminRole(targetProfile?.role)) {
        return { success: false, error: 'Unauthorized' }
      }
    }

    if (!useFallback && shouldUseSupabase()) {
      const { data: logs, error } = await admin
        .from('upscaling_time_logs')
        .select(UPSCALING_TIME_LOG_COLUMNS)
        .eq('item_id', itemId)
        .order('created_at', { ascending: false })

      if (!error) {
        return { success: true, data: (logs || []) as UpscalingTimeLog[] }
      }
      if (!isMissingTableError(error) || !shouldAllowLocalFallback()) {
        return { success: false, error: 'Failed to load time logs' }
      }
      markTableUnavailable()
    }

    const store = readFallbackStore()
    const logs = store.logs
      .filter((l) => l.item_id === itemId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
    return { success: true, data: logs }
  } catch (err) {
    console.error('[Upscaling] getUpscalingTimeLogs exception:', err)
    return { success: false, error: 'Failed to load time logs' }
  }
}

function isInactiveEmployee(profile: any, emp: any): boolean {
  if (profile?.is_active === false || Boolean(profile?.deactivated_at)) return true
  if (emp) {
    if (Boolean(emp.deactivated_at)) return true
    const status = String(emp.employment_status || '').trim().toLowerCase()
    if (status === 'inactive' || status === 'terminated' || status === 'resigned' || status === 'exited') {
      return true
    }
  }
  return false
}

/**
 * Fetch assignable employees for HR/Admin "Add for Employee" modal.
 */
export async function getUpscalingAssignableEmployeesAction(): Promise<
  UpscalingActionResponse<UpscalingEmployeeMeta[]>
> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const isAdmin = isAdminRole(user.role)
    const isHR = user.role === 'HR'
    if (!isAdmin && !isHR) {
      return { success: false, error: 'Unauthorized' }
    }

    const admin = await createAdminClient()
    const [{ data: profiles }, { data: onboardings }] = await Promise.all([
      admin.from('profiles').select('id, role, employee_id, first_name, last_name, is_active, deactivated_at'),
      admin
        .from('employee_onboarding')
        .select('id, employee_id_number, first_name, last_name, email, department, designation, role, employment_status, deactivated_at, profile_photo'),
    ])

    const empByCode = new Map<string, any>()
    const empById = new Map<string, any>()
    for (const emp of onboardings || []) {
      empById.set(emp.id, emp)
      if (emp.employee_id_number) empByCode.set(emp.employee_id_number, emp)
    }

    const list: UpscalingEmployeeMeta[] = []
    for (const p of profiles || []) {
      const emp = empById.get(p.id) || (p.employee_id ? empByCode.get(p.employee_id) : undefined)
      if (isInactiveEmployee(p, emp)) continue

      const resolvedRole = normalizeRole(p.role, emp?.role)

      // Admin accounts do not have personal Upscaling plans
      if (isAdminRole(resolvedRole)) continue

      const fullName =
        [p.first_name, p.last_name].filter(Boolean).join(' ').trim() ||
        [emp?.first_name, emp?.last_name].filter(Boolean).join(' ').trim() ||
        emp?.email ||
        'Unknown'

      list.push({
        user_id: p.id,
        employee_id: emp?.id || null,
        employee_code: emp?.employee_id_number || p.employee_id || null,
        employee_name: fullName,
        email: emp?.email || '',
        role: resolvedRole,
        department: emp?.department || null,
        designation: emp?.designation || null,
        profile_photo: getProfilePhotoUrl(emp?.profile_photo || null),
      })
    }

    list.sort((a, b) => a.employee_name.localeCompare(b.employee_name))
    return { success: true, data: list }
  } catch (err) {
    console.error('[Upscaling] getUpscalingAssignableEmployees exception:', err)
    return { success: false, error: 'Failed to load employees' }
  }
}

export interface OrganizationUpscalingAuditFilters {
  year?: number
  month?: number
  department?: string
  roleFilter?: string
  status?: string
  auditStatus?: string
  search?: string
}

/**
 * Organization-wide Upscaling Audit view for HR and Admin.
 * - HR sees Employee & Manager records (and own), strictly excluding Admin rows.
 * - Admin sees ALL employees including HR's own Upscaling plans and HR audit remarks.
 */
export async function getOrganizationUpscalingAuditAction(
  filters: OrganizationUpscalingAuditFilters = {}
): Promise<UpscalingActionResponse<UpscalingAuditResult>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const isAdmin = isAdminRole(user.role)
    const isHR = user.role === 'HR'
    if (!isAdmin && !isHR) {
      return { success: false, error: 'Unauthorized: HR or Admin access required' }
    }

    const window = getUpscalingPlanningWindow(filters.year, filters.month)
    const admin = await createAdminClient()

    const [{ data: profiles }, { data: onboardings }] = await Promise.all([
      admin.from('profiles').select('id, role, employee_id, first_name, last_name, is_active, deactivated_at'),
      admin
        .from('employee_onboarding')
        .select('id, employee_id_number, first_name, last_name, email, department, designation, role, employment_status, deactivated_at, profile_photo'),
    ])

    let rawItems: UpscalingItem[] = []
    if (shouldUseSupabase()) {
      const { data, error: itemsError } = await admin
        .from('upscaling_items')
        .select(UPSCALING_ITEM_COLUMNS)
        .eq('plan_year', window.targetYear)
        .eq('plan_month', window.targetMonth)
        .order('created_at', { ascending: false })

      if (!itemsError) {
        markTableAvailable()
        rawItems = (data || []) as UpscalingItem[]
      } else if (isMissingTableError(itemsError) && shouldAllowLocalFallback()) {
        markTableUnavailable()
        rawItems = readFallbackStore().items.filter(
          (i) => i.plan_year === window.targetYear && i.plan_month === window.targetMonth
        )
      } else {
        console.warn('[Upscaling] getOrganizationUpscalingAudit DB error:', {
          code: itemsError.code,
          message: itemsError.message,
        })
        return { success: false, error: 'Failed to load organization Upscaling audit' }
      }
    } else {
      rawItems = readFallbackStore().items.filter(
        (i) => i.plan_year === window.targetYear && i.plan_month === window.targetMonth
      )
    }

    const empById = new Map<string, any>()
    const empByCode = new Map<string, any>()
    for (const emp of onboardings || []) {
      empById.set(emp.id, emp)
      if (emp.employee_id_number) empByCode.set(emp.employee_id_number, emp)
    }

    const userMetaMap = new Map<string, UpscalingEmployeeMeta>()
    const departmentSet = new Set<string>()

    for (const p of profiles || []) {
      const emp = empById.get(p.id) || (p.employee_id ? empByCode.get(p.employee_id) : undefined)
      if (isInactiveEmployee(p, emp)) {
        continue
      }
      const resolvedRole = normalizeRole(p.role, emp?.role)

      // HR must NOT see Admin's personal/internal records
      if (!isAdmin && isAdminRole(resolvedRole)) {
        continue
      }

      if (emp?.department) {
        departmentSet.add(emp.department)
      }

      const fullName =
        [p.first_name, p.last_name].filter(Boolean).join(' ').trim() ||
        [emp?.first_name, emp?.last_name].filter(Boolean).join(' ').trim() ||
        emp?.email ||
        'Unknown'

      userMetaMap.set(p.id, {
        user_id: p.id,
        employee_id: emp?.id || null,
        employee_code: emp?.employee_id_number || p.employee_id || null,
        employee_name: fullName,
        email: emp?.email || '',
        role: resolvedRole,
        department: emp?.department || null,
        designation: emp?.designation || null,
        profile_photo: getProfilePhotoUrl(emp?.profile_photo || null),
      })
    }

    const enrichedAll: UpscalingAuditItem[] = []
    const usersWithPlans = new Set<string>()

    for (const row of (rawItems || []) as UpscalingItem[]) {
      const meta = userMetaMap.get(row.user_id)
      // If HR is viewing and the row belongs to an Admin (not in userMetaMap), skip it
      if (!meta) continue

      usersWithPlans.add(row.user_id)
      enrichedAll.push({
        ...row,
        employee_name: meta.employee_name,
        employee_code: meta.employee_code,
        employee_email: meta.email,
        employee_role: meta.role,
        department: meta.department,
        designation: meta.designation,
        profile_photo: meta.profile_photo,
      })
    }

    // Missing plans: active users in scope (exclude Admin accounts from compliance missing-plans alert)
    const missingEmployees: UpscalingEmployeeMeta[] = []
    for (const meta of userMetaMap.values()) {
      if (isAdminRole(meta.role)) continue
      if (!usersWithPlans.has(meta.user_id)) {
        missingEmployees.push(meta)
      }
    }
    missingEmployees.sort((a, b) => a.employee_name.localeCompare(b.employee_name))

    // Apply filters
    const searchQ = (filters.search || '').trim().toLowerCase()
    const deptFilter = filters.department && filters.department !== 'All' ? filters.department : null
    const roleFilter = filters.roleFilter && filters.roleFilter !== 'All' ? filters.roleFilter : null
    const statusFilter = filters.status && filters.status !== 'All' ? filters.status : null
    const auditFilter = filters.auditStatus && filters.auditStatus !== 'All' ? filters.auditStatus : null

    const filteredItems = enrichedAll.filter((item) => {
      if (deptFilter && (item.department || '') !== deptFilter) return false
      if (roleFilter && item.employee_role !== roleFilter) return false
      if (statusFilter && item.status !== statusFilter) return false
      if (auditFilter) {
        const currentAuditStatus = isAdmin ? item.admin_audit_status : item.hr_audit_status
        if (currentAuditStatus !== auditFilter) return false
      }
      if (searchQ) {
        const haystack = [
          item.title,
          item.category,
          item.employee_name,
          item.employee_code || '',
          item.department || '',
          item.designation || '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(searchQ)) return false
      }
      return true
    })

    const itemsWithChecklists = await attachChecklistsToItems(admin, filteredItems)

    const totalMinutes = itemsWithChecklists.reduce((acc, i) => acc + (i.time_spent_minutes || 0), 0)
    const totalEstimatedHours = itemsWithChecklists.reduce((acc, i) => acc + Number(i.estimated_hours || 0), 0)
    const activeLearners = new Set(itemsWithChecklists.map((i) => i.user_id)).size
    const completedCount = itemsWithChecklists.filter((i) => i.status === 'Completed').length
    const pendingAuditCount = itemsWithChecklists.filter((i) =>
      isAdmin ? i.admin_audit_status === 'Pending' : i.hr_audit_status === 'Pending'
    ).length

    return {
      success: true,
      data: {
        items: itemsWithChecklists,
        missingEmployees,
        departments: Array.from(departmentSet).sort((a, b) => a.localeCompare(b)),
        summary: {
          totalPlansSubmitted: filteredItems.length,
          activeLearners,
          missingThisMonthCount: missingEmployees.length,
          totalHoursLogged: Number((totalMinutes / 60).toFixed(1)),
          totalEstimatedHours: Number(totalEstimatedHours.toFixed(1)),
          completedCount,
          pendingAuditCount,
        },
        window,
      },
    }
  } catch (err) {
    console.error('[Upscaling] getOrganizationUpscalingAudit exception:', err)
    return { success: false, error: 'Failed to load organization Upscaling audit' }
  }
}

/**
 * Audit an Upscaling item.
 * - HR updates `hr_audit_*` fields on Employee/Manager items (cannot audit Admin or own HR items).
 * - Admin updates `admin_audit_*` fields on ANY item including HR's items.
 */
export async function auditUpscalingItemAction(
  itemId: string,
  rawPayload: { auditStatus: string; auditNote?: string }
): Promise<UpscalingActionResponse<UpscalingItem>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const isAdmin = isAdminRole(user.role)
    const isHR = user.role === 'HR'
    if (!isAdmin && !isHR) {
      return { success: false, error: 'Unauthorized: only HR or Admin can audit Upscaling items' }
    }

    const parsed = auditSchema.safeParse(rawPayload)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid audit input',
      }
    }

    const admin = await createAdminClient()
    const { item: existing, useFallback } = await fetchUpscalingItemById(admin, itemId)
    if (!existing) {
      return { success: false, error: 'Upscaling topic not found' }
    }

    const { data: targetProfile } = await admin
      .from('profiles')
      .select('role')
      .eq('id', existing.user_id)
      .maybeSingle()

    const targetRole = normalizeRole(targetProfile?.role)

    if (isAdmin) {
      if (!ADMIN_AUDIT_STATUSES.includes(parsed.data.auditStatus as AdminAuditStatus)) {
        return { success: false, error: 'Invalid Admin audit status' }
      }

      const adminFields = {
        admin_audit_status: parsed.data.auditStatus as AdminAuditStatus,
        admin_audit_note: parsed.data.auditNote || null,
        admin_audited_by: user.id,
        admin_audited_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }

      if (!useFallback && shouldUseSupabase()) {
        const { data: updated, error: updateError } = await admin
          .from('upscaling_items')
          .update(adminFields)
          .eq('id', itemId)
          .select(UPSCALING_ITEM_COLUMNS)
          .single()

        if (updateError || !updated) {
          return { success: false, error: 'Failed to save Admin audit' }
        }

        safeRevalidateUpscaling()
        return { success: true, data: updated as UpscalingItem }
      }

      const store = readFallbackStore()
      const idx = store.items.findIndex((i) => i.id === itemId)
      if (idx === -1) return { success: false, error: 'Upscaling topic not found' }
      store.items[idx] = { ...store.items[idx], ...adminFields }
      writeFallbackStore(store)
      safeRevalidateUpscaling()
      return { success: true, data: store.items[idx] }
    }

    // HR branch: strictly Employee / Manager items only; never Admin or HR self-audit
    if (isAdminRole(targetRole) || targetRole === 'HR' || existing.user_id === user.id) {
      return {
        success: false,
        error: 'Unauthorized: HR can only audit Employee and Manager Upscaling items',
      }
    }

    if (!HR_AUDIT_STATUSES.includes(parsed.data.auditStatus as HrAuditStatus)) {
      return { success: false, error: 'Invalid HR audit status' }
    }

    const hrFields = {
      hr_audit_status: parsed.data.auditStatus as HrAuditStatus,
      hr_audit_note: parsed.data.auditNote || null,
      hr_audited_by: user.id,
      hr_audited_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    if (!useFallback && shouldUseSupabase()) {
      const { data: updated, error: updateError } = await admin
        .from('upscaling_items')
        .update(hrFields)
        .eq('id', itemId)
        .select(UPSCALING_ITEM_COLUMNS)
        .single()

      if (updateError || !updated) {
        return { success: false, error: 'Failed to save HR audit' }
      }

      safeRevalidateUpscaling()
      return { success: true, data: updated as UpscalingItem }
    }

    const store = readFallbackStore()
    const idx = store.items.findIndex((i) => i.id === itemId)
    if (idx === -1) return { success: false, error: 'Upscaling topic not found' }
    store.items[idx] = { ...store.items[idx], ...hrFields }
    writeFallbackStore(store)
    safeRevalidateUpscaling()
    return { success: true, data: store.items[idx] }
  } catch (err) {
    console.error('[Upscaling] auditUpscalingItem exception:', err)
    return { success: false, error: 'Failed to save audit' }
  }
}

async function fetchChecklistItemById(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  checklistItemId: string
): Promise<{ row: UpscalingChecklistItem | null; useFallback: boolean }> {
  if (shouldUseSupabase()) {
    const { data, error } = await admin
      .from('upscaling_checklist_items')
      .select(UPSCALING_CHECKLIST_COLUMNS)
      .eq('id', checklistItemId)
      .maybeSingle()

    if (!error) {
      return { row: (data as UpscalingChecklistItem) || null, useFallback: false }
    }

    if (!isMissingTableError(error) || !shouldAllowLocalFallback()) {
      return { row: null, useFallback: false }
    }
  }

  const store = readFallbackStore()
  const found = store.checklist.find((c) => c.id === checklistItemId) || null
  return { row: found, useFallback: true }
}

/**
 * Add a date-wise checklist item to an Upscaling topic.
 * Strictly owner-only: Admin/HR cannot add checklist items to another employee's topic.
 */
export async function addUpscalingChecklistItemAction(
  itemId: string,
  rawPayload: z.input<typeof checklistEntryInputSchema>
): Promise<UpscalingActionResponse<UpscalingChecklistItem>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const parsed = checklistEntryInputSchema.safeParse(rawPayload)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid checklist item input',
      }
    }

    const admin = await createAdminClient()
    const { item, useFallback } = await fetchUpscalingItemById(admin, itemId)
    if (!item) {
      return { success: false, error: 'Upscaling topic not found' }
    }

    if (item.user_id !== user.id) {
      return { success: false, error: 'Only the topic owner can update this checklist' }
    }

    if (!useFallback && shouldUseSupabase()) {
      const { data, error } = await admin
        .from('upscaling_checklist_items')
        .insert({
          item_id: itemId,
          user_id: user.id,
          target_date: parsed.data.target_date,
          title: parsed.data.title,
          is_completed: false,
          order_index: 0,
        })
        .select(UPSCALING_CHECKLIST_COLUMNS)
        .single()

      if (!error && data) {
        safeRevalidateUpscaling()
        return { success: true, data: data as UpscalingChecklistItem }
      }

      if (!isMissingTableError(error) || !shouldAllowLocalFallback()) {
        console.warn('[Upscaling] addUpscalingChecklistItem DB error:', {
          code: error?.code,
          message: error?.message,
        })
        return { success: false, error: 'Failed to add checklist item' }
      }
    }

    const nowIso = new Date().toISOString()
    const newRow: UpscalingChecklistItem = {
      id: crypto.randomUUID(),
      item_id: itemId,
      user_id: user.id,
      target_date: parsed.data.target_date,
      title: parsed.data.title,
      is_completed: false,
      completed_at: null,
      order_index: 0,
      created_at: nowIso,
      updated_at: nowIso,
    }
    const store = readFallbackStore()
    store.checklist.push(newRow)
    writeFallbackStore(store)
    safeRevalidateUpscaling()
    return { success: true, data: newRow }
  } catch (err) {
    console.error('[Upscaling] addUpscalingChecklistItem exception:', err)
    return { success: false, error: 'Failed to add checklist item' }
  }
}

/**
 * Toggle completion of a date-wise checklist item.
 * Strictly owner-only: Admin and HR cannot check/uncheck another user's checklist.
 */
export async function toggleUpscalingChecklistItemAction(
  checklistItemId: string,
  isCompleted: boolean
): Promise<UpscalingActionResponse<UpscalingChecklistItem>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const admin = await createAdminClient()
    const { row: existing, useFallback } = await fetchChecklistItemById(admin, checklistItemId)
    if (!existing) {
      return { success: false, error: 'Checklist item not found' }
    }

    if (existing.user_id !== user.id) {
      return { success: false, error: 'Only the topic owner can update this checklist' }
    }

    const nowIso = new Date().toISOString()
    const updateFields = {
      is_completed: Boolean(isCompleted),
      completed_at: isCompleted ? nowIso : null,
      updated_at: nowIso,
    }

    if (!useFallback && shouldUseSupabase()) {
      const { data, error } = await admin
        .from('upscaling_checklist_items')
        .update(updateFields)
        .eq('id', checklistItemId)
        .select(UPSCALING_CHECKLIST_COLUMNS)
        .single()

      if (!error && data) {
        safeRevalidateUpscaling()
        return { success: true, data: data as UpscalingChecklistItem }
      }

      if (!isMissingTableError(error) || !shouldAllowLocalFallback()) {
        return { success: false, error: 'Failed to update checklist item' }
      }
    }

    const store = readFallbackStore()
    const idx = store.checklist.findIndex((c) => c.id === checklistItemId)
    if (idx === -1) return { success: false, error: 'Checklist item not found' }
    store.checklist[idx] = { ...store.checklist[idx], ...updateFields }
    writeFallbackStore(store)
    safeRevalidateUpscaling()
    return { success: true, data: store.checklist[idx] }
  } catch (err) {
    console.error('[Upscaling] toggleUpscalingChecklistItem exception:', err)
    return { success: false, error: 'Failed to update checklist item' }
  }
}

/**
 * Update target_date or title of a date-wise checklist item.
 * Strictly owner-only.
 */
export async function updateUpscalingChecklistItemAction(
  checklistItemId: string,
  rawPayload: { target_date?: string; title?: string }
): Promise<UpscalingActionResponse<UpscalingChecklistItem>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const schema = z.object({
      target_date: checklistDateSchema.optional(),
      title: z.string().trim().min(1, 'Checklist task title is required').max(300).optional(),
    })
    const parsed = schema.safeParse(rawPayload)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid checklist update',
      }
    }

    const admin = await createAdminClient()
    const { row: existing, useFallback } = await fetchChecklistItemById(admin, checklistItemId)
    if (!existing) {
      return { success: false, error: 'Checklist item not found' }
    }

    if (existing.user_id !== user.id) {
      return { success: false, error: 'Only the topic owner can update this checklist' }
    }

    const updateFields: Partial<UpscalingChecklistItem> = {
      updated_at: new Date().toISOString(),
    }
    if (parsed.data.target_date !== undefined) updateFields.target_date = parsed.data.target_date
    if (parsed.data.title !== undefined) updateFields.title = parsed.data.title

    if (!useFallback && shouldUseSupabase()) {
      const { data, error } = await admin
        .from('upscaling_checklist_items')
        .update(updateFields)
        .eq('id', checklistItemId)
        .select(UPSCALING_CHECKLIST_COLUMNS)
        .single()

      if (!error && data) {
        safeRevalidateUpscaling()
        return { success: true, data: data as UpscalingChecklistItem }
      }

      if (!isMissingTableError(error) || !shouldAllowLocalFallback()) {
        return { success: false, error: 'Failed to update checklist item' }
      }
    }

    const store = readFallbackStore()
    const idx = store.checklist.findIndex((c) => c.id === checklistItemId)
    if (idx === -1) return { success: false, error: 'Checklist item not found' }
    store.checklist[idx] = { ...store.checklist[idx], ...updateFields }
    writeFallbackStore(store)
    safeRevalidateUpscaling()
    return { success: true, data: store.checklist[idx] }
  } catch (err) {
    console.error('[Upscaling] updateUpscalingChecklistItem exception:', err)
    return { success: false, error: 'Failed to update checklist item' }
  }
}

/**
 * Delete a date-wise checklist item.
 * Strictly owner-only.
 */
export async function deleteUpscalingChecklistItemAction(
  checklistItemId: string
): Promise<UpscalingActionResponse> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const admin = await createAdminClient()
    const { row: existing, useFallback } = await fetchChecklistItemById(admin, checklistItemId)
    if (!existing) {
      return { success: false, error: 'Checklist item not found' }
    }

    if (existing.user_id !== user.id) {
      return { success: false, error: 'Only the topic owner can update this checklist' }
    }

    if (!useFallback && shouldUseSupabase()) {
      const { error } = await admin
        .from('upscaling_checklist_items')
        .delete()
        .eq('id', checklistItemId)

      if (!error) {
        safeRevalidateUpscaling()
        return { success: true }
      }

      if (!isMissingTableError(error) || !shouldAllowLocalFallback()) {
        return { success: false, error: 'Failed to delete checklist item' }
      }
    }

    const store = readFallbackStore()
    store.checklist = store.checklist.filter((c) => c.id !== checklistItemId)
    writeFallbackStore(store)
    safeRevalidateUpscaling()
    return { success: true }
  } catch (err) {
    console.error('[Upscaling] deleteUpscalingChecklistItem exception:', err)
    return { success: false, error: 'Failed to delete checklist item' }
  }
}
