'use server'

import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import type {
  Reminder,
  ReminderStatus,
  CreateReminderInput,
  UpdateReminderInput,
  RemindersBadgeState,
  RemindersActionResponse,
} from '@/types/reminders'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { readJsonStoreSync, writeJsonStoreSync } from '@/lib/utils/file-store-cache'

const REMINDER_COLUMNS =
  'id, user_id, subject, remind_date, remind_time, total_count, triggered_count, interval_minutes, status, next_trigger_at, last_triggered_at, completed_at, created_at, updated_at'

function safeRevalidatePath(pathUrl: string) {
  try {
    revalidatePath(pathUrl)
  } catch {
    // Ignore in test runner or non-request contexts
  }
}

const FALLBACK_DIR = path.join(process.cwd(), 'scratch')
const DEFAULT_STORE_FILE = 'reminders_store.json'

function getFallbackStorePath(): string {
  const customPath = process.env.REMINDERS_STORE_PATH
  const fileName = customPath ? path.basename(customPath) : DEFAULT_STORE_FILE
  return path.join(/*turbopackIgnore: true*/ FALLBACK_DIR, fileName)
}

function ensureStoreDir(): void {
  if (!fs.existsSync(/*turbopackIgnore: true*/ FALLBACK_DIR)) {
    fs.mkdirSync(FALLBACK_DIR, { recursive: true })
  }
}

function readFallbackReminders(): Reminder[] {
  try {
    ensureStoreDir()
    return readJsonStoreSync<Reminder[]>(getFallbackStorePath(), [])
  } catch (err) {
    console.error('[Reminders] Failed to read fallback store:', err)
    return []
  }
}

function writeFallbackReminders(reminders: Reminder[]): void {
  try {
    ensureStoreDir()
    writeJsonStoreSync(getFallbackStorePath(), reminders)
  } catch (err) {
    console.error('[Reminders] Failed to write fallback store:', err)
  }
}

let isRemindersTableAvailable: boolean | null = null
let lastRemindersProbeTime = 0
const REMINDERS_TABLE_PROBE_TTL = 5_000

function shouldAllowLocalFallback(): boolean {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.REMINDERS_STORE_PATH)
}

function shouldProbeRemindersTable(): boolean {
  if (!shouldAllowLocalFallback()) return true
  if (isRemindersTableAvailable === null) return true
  if (!isRemindersTableAvailable && Date.now() - lastRemindersProbeTime > REMINDERS_TABLE_PROBE_TTL) {
    return true
  }
  return isRemindersTableAvailable
}

function setRemindersTableUnavailable() {
  if (!shouldAllowLocalFallback()) return
  isRemindersTableAvailable = false
  lastRemindersProbeTime = Date.now()
}

function isMissingTableError(error: any): boolean {
  if (!error) return false
  const msg = String(error.message || '').toLowerCase()
  const code = String(error.code || '')
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('relation "public.reminders" does not exist') ||
    msg.includes('does not exist')
  )
}

function getCurrentISTTimeHHMM(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date())
    const hour = parts.find((p) => p.type === 'hour')?.value || '09'
    const minute = parts.find((p) => p.type === 'minute')?.value || '00'
    return `${hour}:${minute}`
  } catch {
    return '09:00'
  }
}

function computeNextTriggerISO(remindDate: string, remindTime: string): string {
  const safeTime = /^\d{2}:\d{2}$/.test(remindTime) ? remindTime : '09:00'
  const parsed = new Date(`${remindDate}T${safeTime}:00+05:30`)
  if (isNaN(parsed.getTime())) {
    return new Date().toISOString()
  }
  return parsed.toISOString()
}

function sortReminders(list: Reminder[]): Reminder[] {
  return [...list].sort((a, b) => {
    if (a.status === 'Active' && b.status !== 'Active') return -1
    if (a.status !== 'Active' && b.status === 'Active') return 1
    if (a.status === 'Active' && b.status === 'Active') {
      return new Date(a.next_trigger_at).getTime() - new Date(b.next_trigger_at).getTime()
    }
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  })
}

export async function getRemindersAction(): Promise<RemindersActionResponse<Reminder[]>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    if (shouldProbeRemindersTable()) {
      const supabase = await createAdminClient()
      const { data, error } = await supabase
        .from('reminders')
        .select(REMINDER_COLUMNS)
        .eq('user_id', user.id)
        .order('next_trigger_at', { ascending: true })

      if (!error && data) {
        isRemindersTableAvailable = true
        return { success: true, data: sortReminders(data as Reminder[]) }
      }

      if (error) {
        console.error('[Reminders] getRemindersAction DB error:', {
          code: error.code,
          message: error.message,
          details: (error as any).details,
        })
      }

      if (error && !isMissingTableError(error)) {
        return { success: false, error: error.message }
      }

      setRemindersTableUnavailable()
    }

    if (!shouldAllowLocalFallback()) {
      return { success: false, error: 'Reminders table is unavailable' }
    }

    const local = readFallbackReminders().filter((r) => r.user_id === user.id)
    return { success: true, data: sortReminders(local) }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load reminders' }
  }
}

export async function getRemindersBadgeAndDueAction(): Promise<
  RemindersActionResponse<{ badge: RemindersBadgeState; dueReminders: Reminder[] }>
> {
  try {
    const res = await getRemindersAction()
    if (!res.success || !res.data) {
      return {
        success: false,
        error: res.error || 'Failed to fetch reminder status',
      }
    }

    const nowMs = Date.now()
    const active = res.data.filter((r) => r.status === 'Active')
    const dueReminders = active.filter((r) => {
      const triggerMs = new Date(r.next_trigger_at).getTime()
      return !isNaN(triggerMs) && triggerMs <= nowMs
    })

    const badge: RemindersBadgeState = {
      activeCount: active.length,
      dueCount: dueReminders.length,
      hasActiveDot: active.length > 0,
      hasDueReminder: dueReminders.length > 0,
    }

    return {
      success: true,
      data: { badge, dueReminders },
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to check due reminders' }
  }
}

export async function createReminderAction(
  input: CreateReminderInput
): Promise<RemindersActionResponse<Reminder>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const subject = (input.subject || '').trim()
    if (!subject) {
      return { success: false, error: 'Reminder subject is required' }
    }
    if (subject.length > 300) {
      return { success: false, error: 'Reminder subject must be 300 characters or less' }
    }

    const remindDate = (input.remind_date || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(remindDate)) {
      return { success: false, error: 'Valid reminder date (YYYY-MM-DD) is required' }
    }

    const remindTime =
      input.remind_time && /^\d{2}:\d{2}$/.test(input.remind_time.trim())
        ? input.remind_time.trim()
        : getCurrentISTTimeHHMM()

    const totalCount = Math.floor(Number(input.total_count || 1))
    if (!Number.isFinite(totalCount) || totalCount < 1 || totalCount > 50) {
      return { success: false, error: 'Repeat count must be between 1 and 50' }
    }

    const intervalMinutes = Math.floor(Number(input.interval_minutes || 5))
    if (!Number.isFinite(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 10080) {
      return { success: false, error: 'Repeat interval must be between 1 and 10080 minutes' }
    }

    const nextTriggerAt = computeNextTriggerISO(remindDate, remindTime)
    const nowIso = new Date().toISOString()

    if (shouldProbeRemindersTable()) {
      const supabase = await createAdminClient()
      const { data, error } = await supabase
        .from('reminders')
        .insert({
          user_id: user.id,
          subject,
          remind_date: remindDate,
          remind_time: remindTime,
          total_count: totalCount,
          triggered_count: 0,
          interval_minutes: intervalMinutes,
          status: 'Active',
          next_trigger_at: nextTriggerAt,
        })
        .select(REMINDER_COLUMNS)
        .single()

      if (!error && data) {
        isRemindersTableAvailable = true
        safeRevalidatePath('/')
        return { success: true, data: data as Reminder }
      }

      if (error) {
        console.error('[Reminders] createReminderAction DB error:', {
          code: error.code,
          message: error.message,
          details: (error as any).details,
        })
      }

      if (error && !isMissingTableError(error)) {
        return { success: false, error: error.message }
      }

      setRemindersTableUnavailable()
    }

    if (!shouldAllowLocalFallback()) {
      return { success: false, error: 'Reminders table is unavailable' }
    }

    const newReminder: Reminder = {
      id: crypto.randomUUID(),
      user_id: user.id,
      subject,
      remind_date: remindDate,
      remind_time: remindTime,
      total_count: totalCount,
      triggered_count: 0,
      interval_minutes: intervalMinutes,
      status: 'Active',
      next_trigger_at: nextTriggerAt,
      last_triggered_at: null,
      completed_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    }

    const all = readFallbackReminders()
    all.unshift(newReminder)
    writeFallbackReminders(all)
    safeRevalidatePath('/')

    return { success: true, data: newReminder }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to create reminder' }
  }
}

export async function updateReminderAction(
  id: string,
  input: UpdateReminderInput
): Promise<RemindersActionResponse<Reminder>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    if (shouldProbeRemindersTable()) {
      const supabase = await createAdminClient()
      const { data: existing, error: fetchErr } = await supabase
        .from('reminders')
        .select(REMINDER_COLUMNS)
        .eq('id', id)
        .eq('user_id', user.id)
        .single()

      if (!fetchErr && existing) {
        isRemindersTableAvailable = true
        const nextDate = input.remind_date ?? existing.remind_date
        const nextTime = input.remind_time ?? existing.remind_time
        const nextStatus: ReminderStatus = input.status ?? existing.status
        const patch: Record<string, any> = {
          updated_at: new Date().toISOString(),
        }

        if (input.subject !== undefined) {
          const trimmed = input.subject.trim()
          if (!trimmed) return { success: false, error: 'Subject cannot be empty' }
          patch.subject = trimmed
        }
        if (input.remind_date !== undefined) patch.remind_date = nextDate
        if (input.remind_time !== undefined) patch.remind_time = nextTime
        if (input.total_count !== undefined) {
          patch.total_count = Math.max(1, Math.min(50, Math.floor(input.total_count)))
        }
        if (input.interval_minutes !== undefined) {
          patch.interval_minutes = Math.max(1, Math.min(10080, Math.floor(input.interval_minutes)))
        }
        if (input.status !== undefined) {
          patch.status = nextStatus
          if (nextStatus === 'Completed') {
            patch.completed_at = new Date().toISOString()
          } else if (nextStatus === 'Active') {
            patch.completed_at = null
          }
        }
        if (input.remind_date !== undefined || input.remind_time !== undefined) {
          patch.next_trigger_at = computeNextTriggerISO(nextDate, nextTime)
        }

        const { data: updated, error: updErr } = await supabase
          .from('reminders')
          .update(patch)
          .eq('id', id)
          .eq('user_id', user.id)
          .select(REMINDER_COLUMNS)
          .single()

        if (updErr) {
          console.error('[Reminders] updateReminderAction update DB error:', {
            code: updErr.code,
            message: updErr.message,
            details: (updErr as any).details,
          })
          return { success: false, error: updErr.message }
        }
        safeRevalidatePath('/')
        return { success: true, data: updated as Reminder }
      }

      if (fetchErr) {
        console.error('[Reminders] updateReminderAction fetch DB error:', {
          code: fetchErr.code,
          message: fetchErr.message,
          details: (fetchErr as any).details,
        })
      }

      if (fetchErr && !isMissingTableError(fetchErr)) {
        return { success: false, error: fetchErr.message }
      }

      setRemindersTableUnavailable()
    }

    if (!shouldAllowLocalFallback()) {
      return { success: false, error: 'Reminders table is unavailable' }
    }

    const all = readFallbackReminders()
    const idx = all.findIndex((r) => r.id === id && r.user_id === user.id)
    if (idx === -1) {
      return { success: false, error: 'Reminder not found' }
    }

    const current = all[idx]
    const nextDate = input.remind_date ?? current.remind_date
    const nextTime = input.remind_time ?? current.remind_time
    const nextStatus = input.status ?? current.status
    const nowIso = new Date().toISOString()

    const updated: Reminder = {
      ...current,
      subject: input.subject !== undefined ? input.subject.trim() : current.subject,
      remind_date: nextDate,
      remind_time: nextTime,
      total_count:
        input.total_count !== undefined
          ? Math.max(1, Math.min(50, Math.floor(input.total_count)))
          : current.total_count,
      interval_minutes:
        input.interval_minutes !== undefined
          ? Math.max(1, Math.min(10080, Math.floor(input.interval_minutes)))
          : current.interval_minutes,
      status: nextStatus,
      completed_at: nextStatus === 'Completed' ? nowIso : nextStatus === 'Active' ? null : current.completed_at,
      next_trigger_at:
        input.remind_date !== undefined || input.remind_time !== undefined
          ? computeNextTriggerISO(nextDate, nextTime)
          : current.next_trigger_at,
      updated_at: nowIso,
    }

    all[idx] = updated
    writeFallbackReminders(all)
    safeRevalidatePath('/')
    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update reminder' }
  }
}

/**
 * Acknowledge a triggered reminder from the ERP popup.
 * Increments triggered_count; if more repeats remain, schedules next_trigger_at.
 * Otherwise marks the reminder as Completed.
 */
export async function acknowledgeReminderAction(
  id: string
): Promise<RemindersActionResponse<Reminder>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()

    if (shouldProbeRemindersTable()) {
      const supabase = await createAdminClient()
      const { data: existing, error: fetchErr } = await supabase
        .from('reminders')
        .select(REMINDER_COLUMNS)
        .eq('id', id)
        .eq('user_id', user.id)
        .single()

      if (!fetchErr && existing) {
        isRemindersTableAvailable = true
        const nextTriggered = (existing.triggered_count || 0) + 1
        const isDone = nextTriggered >= (existing.total_count || 1)
        const intervalMs = Math.max(1, existing.interval_minutes || 5) * 60_000
        const nextTriggerAt = isDone
          ? existing.next_trigger_at
          : new Date(nowMs + intervalMs).toISOString()

        const { data: updated, error: updErr } = await supabase
          .from('reminders')
          .update({
            triggered_count: nextTriggered,
            last_triggered_at: nowIso,
            status: isDone ? 'Completed' : 'Active',
            completed_at: isDone ? nowIso : null,
            next_trigger_at: nextTriggerAt,
            updated_at: nowIso,
          })
          .eq('id', id)
          .eq('user_id', user.id)
          .select(REMINDER_COLUMNS)
          .single()

        if (updErr) {
          console.error('[Reminders] acknowledgeReminderAction update DB error:', {
            code: updErr.code,
            message: updErr.message,
            details: (updErr as any).details,
          })
          return { success: false, error: updErr.message }
        }
        safeRevalidatePath('/')
        return { success: true, data: updated as Reminder }
      }

      if (fetchErr) {
        console.error('[Reminders] acknowledgeReminderAction fetch DB error:', {
          code: fetchErr.code,
          message: fetchErr.message,
          details: (fetchErr as any).details,
        })
      }

      if (fetchErr && !isMissingTableError(fetchErr)) {
        return { success: false, error: fetchErr.message }
      }

      setRemindersTableUnavailable()
    }

    if (!shouldAllowLocalFallback()) {
      return { success: false, error: 'Reminders table is unavailable' }
    }

    const all = readFallbackReminders()
    const idx = all.findIndex((r) => r.id === id && r.user_id === user.id)
    if (idx === -1) {
      return { success: false, error: 'Reminder not found' }
    }

    const current = all[idx]
    const nextTriggered = (current.triggered_count || 0) + 1
    const isDone = nextTriggered >= (current.total_count || 1)
    const intervalMs = Math.max(1, current.interval_minutes || 5) * 60_000

    const updated: Reminder = {
      ...current,
      triggered_count: nextTriggered,
      last_triggered_at: nowIso,
      status: isDone ? 'Completed' : 'Active',
      completed_at: isDone ? nowIso : null,
      next_trigger_at: isDone ? current.next_trigger_at : new Date(nowMs + intervalMs).toISOString(),
      updated_at: nowIso,
    }

    all[idx] = updated
    writeFallbackReminders(all)
    safeRevalidatePath('/')
    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to acknowledge reminder' }
  }
}

/**
 * Snooze a due reminder by N minutes without consuming one of its repeat counts.
 */
export async function snoozeReminderAction(
  id: string,
  snoozeMinutes = 5
): Promise<RemindersActionResponse<Reminder>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const safeMinutes = Math.max(1, Math.min(1440, Math.floor(snoozeMinutes)))
    const nowIso = new Date().toISOString()
    const nextTriggerAt = new Date(Date.now() + safeMinutes * 60_000).toISOString()

    if (shouldProbeRemindersTable()) {
      const supabase = await createAdminClient()
      const { data: updated, error } = await supabase
        .from('reminders')
        .update({
          next_trigger_at: nextTriggerAt,
          updated_at: nowIso,
        })
        .eq('id', id)
        .eq('user_id', user.id)
        .select(REMINDER_COLUMNS)
        .single()

      if (!error && updated) {
        isRemindersTableAvailable = true
        safeRevalidatePath('/')
        return { success: true, data: updated as Reminder }
      }

      if (error) {
        console.error('[Reminders] snoozeReminderAction DB error:', {
          code: error.code,
          message: error.message,
          details: (error as any).details,
        })
      }

      if (error && !isMissingTableError(error)) {
        return { success: false, error: error.message }
      }

      setRemindersTableUnavailable()
    }

    if (!shouldAllowLocalFallback()) {
      return { success: false, error: 'Reminders table is unavailable' }
    }

    const all = readFallbackReminders()
    const idx = all.findIndex((r) => r.id === id && r.user_id === user.id)
    if (idx === -1) {
      return { success: false, error: 'Reminder not found' }
    }

    const updated: Reminder = {
      ...all[idx],
      next_trigger_at: nextTriggerAt,
      updated_at: nowIso,
    }
    all[idx] = updated
    writeFallbackReminders(all)
    safeRevalidatePath('/')
    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to snooze reminder' }
  }
}

export async function deleteReminderAction(id: string): Promise<RemindersActionResponse<boolean>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    if (shouldProbeRemindersTable()) {
      const supabase = await createAdminClient()
      const { error } = await supabase
        .from('reminders')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id)

      if (!error) {
        isRemindersTableAvailable = true
        safeRevalidatePath('/')
        return { success: true, data: true }
      }

      console.error('[Reminders] deleteReminderAction DB error:', {
        code: error.code,
        message: error.message,
        details: (error as any).details,
      })

      if (!isMissingTableError(error)) {
        return { success: false, error: error.message }
      }

      setRemindersTableUnavailable()
    }

    if (!shouldAllowLocalFallback()) {
      return { success: false, error: 'Reminders table is unavailable' }
    }

    const all = readFallbackReminders()
    const filtered = all.filter((r) => !(r.id === id && r.user_id === user.id))
    writeFallbackReminders(filtered)
    safeRevalidatePath('/')
    return { success: true, data: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete reminder' }
  }
}
