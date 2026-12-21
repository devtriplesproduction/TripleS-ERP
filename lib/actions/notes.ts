'use server'

import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import type {
  PersonalNote,
  NoteSharedUser,
  CreateNoteInput,
  UpdateNoteInput,
  NoteFilterOptions,
  NotesActionResponse,
} from '@/types/notes'
import fs from 'fs'
import path from 'path'
import { readJsonStoreSync, writeJsonStoreSync } from '@/lib/utils/file-store-cache'
import {
  sanitizeNoteHtml,
  stripNoteHtml,
  isNoteContentEmpty,
} from '@/lib/notes/rich-text'
import { getProfilePhotoUrl } from '@/lib/utils/profile-photos'

const sharedWithSchema = z.array(z.string().uuid()).optional()

function normalizeSharedWith(raw: unknown, currentUserId: string): string[] {
  if (!Array.isArray(raw)) return []
  const parsed = sharedWithSchema.safeParse(raw)
  if (!parsed.success || !parsed.data) return []
  return Array.from(new Set(parsed.data.filter((id) => id !== currentUserId)))
}

function safeRevalidatePath(pathUrl: string) {
  try {
    revalidatePath(pathUrl)
  } catch {
    // In test runner or non-request contexts, ignore static generation store invariant
  }
}

const FALLBACK_DIR = path.join(process.cwd(), 'scratch')
const DEFAULT_STORE_FILE = 'personal_notes_store.json'

function getFallbackStoreFileName(): string {
  const customPath = process.env.PERSONAL_NOTES_STORE_PATH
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

function readFallbackNotes(): PersonalNote[] {
  try {
    ensureStoreDir()
    return readJsonStoreSync<PersonalNote[]>(getFallbackStorePath(), [])
  } catch (err) {
    console.error('[PersonalNotes] Failed to read fallback store:', err)
    return []
  }
}

function writeFallbackNotes(notes: PersonalNote[]): void {
  try {
    ensureStoreDir()
    writeJsonStoreSync(getFallbackStorePath(), notes)
  } catch (err) {
    console.error('[PersonalNotes] Failed to write fallback store:', err)
  }
}

let isPersonalNotesTableAvailable: boolean | null = null
let lastNotesTableProbeTime = 0
const NOTES_TABLE_PROBE_TTL = 5 * 1000

function shouldAllowLocalFallback(): boolean {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.PERSONAL_NOTES_STORE_PATH)
}

function shouldProbeNotesTable(): boolean {
  if (!shouldAllowLocalFallback()) {
    return true
  }
  if (isPersonalNotesTableAvailable === null) return true
  if (!isPersonalNotesTableAvailable && Date.now() - lastNotesTableProbeTime > NOTES_TABLE_PROBE_TTL) {
    return true
  }
  return isPersonalNotesTableAvailable
}

function setNotesTableUnavailable() {
  if (!shouldAllowLocalFallback()) return
  isPersonalNotesTableAvailable = false
  lastNotesTableProbeTime = Date.now()
}

function setNotesTableAvailable() {
  isPersonalNotesTableAvailable = true
}

/**
 * Hydrate owner_name, owner_avatar, and shared_users for a list of notes in one batched query.
 */
async function hydrateNoteUsers(supabase: any, notes: PersonalNote[]): Promise<PersonalNote[]> {
  if (!notes.length) return notes

  const userIds = new Set<string>()
  for (const n of notes) {
    if (n.user_id) userIds.add(n.user_id)
    if (Array.isArray(n.shared_with)) {
      for (const uid of n.shared_with) {
        if (uid) userIds.add(uid)
      }
    }
  }

  if (userIds.size === 0) return notes

  try {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, employee_id, department, role')
      .in('id', Array.from(userIds))

    const empIds = (profiles || [])
      .map((p: any) => p.employee_id)
      .filter(Boolean) as string[]

    const onboardingMap = new Map<string, any>()
    if (empIds.length > 0) {
      const { data: onboarding } = await supabase
        .from('employee_onboarding')
        .select('employee_id_number, department, profile_photo')
        .in('employee_id_number', empIds)

      if (onboarding) {
        for (const emp of onboarding) {
          if (emp.employee_id_number) {
            onboardingMap.set(emp.employee_id_number, emp)
          }
        }
      }
    }

    const userMap = new Map<string, NoteSharedUser>()
    for (const p of profiles || []) {
      const emp = p.employee_id ? onboardingMap.get(p.employee_id) : null
      const fullName =
        `${p.first_name || ''} ${p.last_name || ''}`.trim() ||
        (p.role ? String(p.role) : 'Team Member')

      userMap.set(p.id, {
        id: p.id,
        name: fullName,
        avatar_url: getProfilePhotoUrl(emp?.profile_photo),
        department: emp?.department || p.department || null,
      })
    }

    return notes.map((n) => {
      const owner = userMap.get(n.user_id)
      const sharedIds = Array.isArray(n.shared_with) ? n.shared_with : []
      const sharedUsers = sharedIds
        .map((id) => userMap.get(id))
        .filter((u): u is NoteSharedUser => Boolean(u))

      return {
        ...n,
        shared_with: sharedIds,
        owner_name: owner?.name || null,
        owner_avatar: owner?.avatar_url || null,
        shared_users: sharedUsers,
      }
    })
  } catch {
    return notes.map((n) => ({
      ...n,
      shared_with: Array.isArray(n.shared_with) ? n.shared_with : [],
    }))
  }
}

/**
 * Send real-time ERP notifications to newly shared recipients.
 */
async function notifyNoteRecipients(
  supabase: any,
  recipientIds: string[],
  note: PersonalNote,
  senderName: string
): Promise<void> {
  if (!recipientIds.length) return
  try {
    const cleanTitle = note.title?.trim() || 'Untitled Note'
    const rows = recipientIds.map((uid) => ({
      user_id: uid,
      title: 'Shared Note',
      message: `${senderName} shared a note with you: ${cleanTitle}`,
      link: '/notes',
      type: 'note_share',
      is_read: false,
      metadata: {
        note_id: note.id,
        sender_id: note.user_id,
        sender_name: senderName,
        note_title: cleanTitle,
      },
    }))

    const { error } = await supabase.from('notifications').insert(rows)
    if (error && error.code !== 'PGRST205' && error.code !== '42P01') {
      console.warn('[PersonalNotes] Failed inserting share notifications:', error.message)
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Fetch personal notes owned by or shared with the currently authenticated user.
 * Strict isolation: unshared private notes of other users are never returned.
 */
export async function getPersonalNotesAction(
  options?: NoteFilterOptions
): Promise<NotesActionResponse<PersonalNote[]>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const filterFallback = (allNotes: PersonalNote[]) => {
      let userNotes = allNotes.filter(
        (n) =>
          !n.deleted_at &&
          (n.user_id === user.id || (Array.isArray(n.shared_with) && n.shared_with.includes(user.id)))
      )

      if (!options?.includeArchived) {
        userNotes = userNotes.filter((n) => !n.is_archived)
      }

      if (options?.search && options.search.trim()) {
        const q = options.search.trim().toLowerCase()
        userNotes = userNotes.filter(
          (n) =>
            n.title?.toLowerCase().includes(q) ||
            stripNoteHtml(n.content || '').toLowerCase().includes(q)
        )
      }

      userNotes.sort((a, b) => {
        const aPinned = a.user_id === user.id && a.is_pinned
        const bPinned = b.user_id === user.id && b.is_pinned
        if (aPinned !== bPinned) {
          return aPinned ? -1 : 1
        }
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      })

      return userNotes
    }

    if (!shouldProbeNotesTable()) {
      return { success: true, data: filterFallback(readFallbackNotes()) }
    }

    const supabase = await createAdminClient()

    let query = supabase
      .from('personal_notes')
      .select('id, user_id, title, content, is_pinned, is_archived, shared_with, created_at, updated_at, deleted_at')
      .or(`user_id.eq.${user.id},shared_with.cs.{${user.id}}`)
      .is('deleted_at', null)

    if (!options?.includeArchived) {
      query = query.eq('is_archived', false)
    }

    const { data, error } = await query
      .order('is_pinned', { ascending: false })
      .order('updated_at', { ascending: false })

    if (error) {
      console.error('[PersonalNotes] getPersonalNotesAction DB error:', {
        code: error.code,
        message: error.message,
        details: (error as any).details,
      })
      if (error.code === 'PGRST205' && shouldAllowLocalFallback()) {
        setNotesTableUnavailable()
        return { success: true, data: filterFallback(readFallbackNotes()) }
      }
      return {
        success: false,
        error:
          error.code === 'PGRST205'
            ? 'Notes table is missing in the database. Run pending Supabase migrations.'
            : error.message,
      }
    }

    setNotesTableAvailable()

    let notes = await hydrateNoteUsers(supabase, (data || []) as PersonalNote[])

    if (options?.search && options.search.trim()) {
      const q = options.search.trim().toLowerCase()
      notes = notes.filter(
        (n) =>
          n.title?.toLowerCase().includes(q) ||
          stripNoteHtml(n.content || '').toLowerCase().includes(q)
      )
    }

    // Sort: owner's pinned notes first, then updated_at descending
    notes.sort((a, b) => {
      const aPinned = a.user_id === user.id && a.is_pinned
      const bPinned = b.user_id === user.id && b.is_pinned
      if (aPinned !== bPinned) return aPinned ? -1 : 1
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    })

    return { success: true, data: notes }
  } catch (err: any) {
    console.error('[getPersonalNotesAction] Unexpected error:', err)
    return { success: false, error: err.message || 'Failed to fetch personal notes' }
  }
}

/**
 * Create a new personal note (optionally shared with selected team members).
 */
export async function createPersonalNoteAction(
  data: CreateNoteInput
): Promise<NotesActionResponse<PersonalNote>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const title = (data.title || '').trim()
    const sanitizedContent = sanitizeNoteHtml(data.content || '')
    const sharedWith = normalizeSharedWith(data.shared_with, user.id)

    if (!title && isNoteContentEmpty(sanitizedContent)) {
      return { success: false, error: 'Cannot create an empty note' }
    }

    const now = new Date().toISOString()
    const newNote: PersonalNote = {
      id: crypto.randomUUID(),
      user_id: user.id,
      title,
      content: sanitizedContent,
      is_pinned: !!data.is_pinned,
      is_archived: false,
      shared_with: sharedWith,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    }

    if (!shouldProbeNotesTable()) {
      const notes = readFallbackNotes()
      notes.unshift(newNote)
      writeFallbackNotes(notes)
      safeRevalidatePath('/notes')
      return { success: true, data: newNote }
    }

    const supabase = await createAdminClient()
    const { data: inserted, error } = await supabase
      .from('personal_notes')
      .insert({
        id: newNote.id,
        user_id: newNote.user_id,
        title: newNote.title,
        content: newNote.content,
        is_pinned: newNote.is_pinned,
        is_archived: newNote.is_archived,
        shared_with: newNote.shared_with,
        created_at: newNote.created_at,
        updated_at: newNote.updated_at,
      })
      .select('id, user_id, title, content, is_pinned, is_archived, shared_with, created_at, updated_at, deleted_at')
      .single()

    if (error) {
      console.error('[PersonalNotes] createPersonalNoteAction DB error:', {
        code: error.code,
        message: error.message,
        details: (error as any).details,
      })
      if (error.code === 'PGRST205' && shouldAllowLocalFallback()) {
        setNotesTableUnavailable()
        const notes = readFallbackNotes()
        notes.unshift(newNote)
        writeFallbackNotes(notes)
        safeRevalidatePath('/notes')
        return { success: true, data: newNote }
      }
      return {
        success: false,
        error:
          error.code === 'PGRST205'
            ? 'Notes table is missing in the database. Run pending Supabase migrations.'
            : error.message,
      }
    }

    setNotesTableAvailable()

    const senderName = user.employee_name || user.email || 'Team Member'
    if (sharedWith.length > 0) {
      await notifyNoteRecipients(supabase, sharedWith, inserted as PersonalNote, senderName)
    }

    const [hydrated] = await hydrateNoteUsers(supabase, [inserted as PersonalNote])
    safeRevalidatePath('/notes')
    return { success: true, data: hydrated || (inserted as PersonalNote) }
  } catch (err: any) {
    console.error('[createPersonalNoteAction] Unexpected error:', err)
    return { success: false, error: err.message || 'Failed to create note' }
  }
}

/**
 * Update an existing personal note.
 * Only the note owner (user_id === user.id) can edit, pin, archive, or update sharing.
 */
export async function updatePersonalNoteAction(
  id: string,
  data: UpdateNoteInput
): Promise<NotesActionResponse<PersonalNote>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const now = new Date().toISOString()
    const updates: Record<string, any> = {
      updated_at: now,
    }

    const sanitizedContent =
      data.content !== undefined ? sanitizeNoteHtml(data.content) : undefined

    if (data.title !== undefined && sanitizedContent !== undefined) {
      if (!data.title.trim() && isNoteContentEmpty(sanitizedContent)) {
        return { success: false, error: 'Note cannot be empty' }
      }
    }

    if (data.title !== undefined) updates.title = data.title.trim()
    if (sanitizedContent !== undefined) updates.content = sanitizedContent
    if (data.is_pinned !== undefined) updates.is_pinned = data.is_pinned
    if (data.is_archived !== undefined) {
      updates.is_archived = data.is_archived
      if (data.is_archived) {
        updates.is_pinned = false
      }
    }

    const nextSharedWith =
      data.shared_with !== undefined ? normalizeSharedWith(data.shared_with, user.id) : undefined
    if (nextSharedWith !== undefined) {
      updates.shared_with = nextSharedWith
    }

    if (!shouldProbeNotesTable()) {
      const notes = readFallbackNotes()
      const idx = notes.findIndex((n) => n.id === id)
      if (idx === -1) {
        return { success: false, error: 'Note not found or unauthorized' }
      }
      if (notes[idx].user_id !== user.id) {
        const isRecipient =
          Array.isArray(notes[idx].shared_with) && notes[idx].shared_with.includes(user.id)
        return {
          success: false,
          error: isRecipient
            ? 'Only the note owner can edit this note'
            : 'Note not found or unauthorized',
        }
      }
      notes[idx] = { ...notes[idx], ...updates }
      writeFallbackNotes(notes)
      safeRevalidatePath('/notes')
      return { success: true, data: notes[idx] }
    }

    const supabase = await createAdminClient()

    // Fetch existing note to verify ownership and diff shared_with for notifications
    const { data: existing, error: fetchErr } = await supabase
      .from('personal_notes')
      .select('id, user_id, shared_with')
      .eq('id', id)
      .maybeSingle()

    if (fetchErr) {
      if (fetchErr.code === 'PGRST205' && shouldAllowLocalFallback()) {
        setNotesTableUnavailable()
        const notes = readFallbackNotes()
        const idx = notes.findIndex((n) => n.id === id && n.user_id === user.id)
        if (idx === -1) {
          return { success: false, error: 'Note not found or unauthorized' }
        }
        notes[idx] = { ...notes[idx], ...updates }
        writeFallbackNotes(notes)
        safeRevalidatePath('/notes')
        return { success: true, data: notes[idx] }
      }
      return { success: false, error: fetchErr.message }
    }

    if (!existing) {
      return { success: false, error: 'Note not found or unauthorized' }
    }

    if (existing.user_id !== user.id) {
      const isRecipient =
        Array.isArray(existing.shared_with) && existing.shared_with.includes(user.id)
      return {
        success: false,
        error: isRecipient
          ? 'Only the note owner can edit this note'
          : 'Note not found or unauthorized',
      }
    }

    const prevSharedWith: string[] = Array.isArray(existing.shared_with) ? existing.shared_with : []

    const { data: updated, error } = await supabase
      .from('personal_notes')
      .update(updates)
      .eq('id', id)
      .eq('user_id', user.id)
      .select('id, user_id, title, content, is_pinned, is_archived, shared_with, created_at, updated_at, deleted_at')
      .single()

    if (error) {
      console.error('[PersonalNotes] updatePersonalNoteAction DB error:', {
        code: error.code,
        message: error.message,
        details: (error as any).details,
      })
      return {
        success: false,
        error:
          error.code === 'PGRST205'
            ? 'Notes table is missing in the database. Run pending Supabase migrations.'
            : error.message,
      }
    }

    setNotesTableAvailable()

    if (nextSharedWith) {
      const newlyAdded = nextSharedWith.filter((uid) => !prevSharedWith.includes(uid))
      if (newlyAdded.length > 0) {
        const senderName = user.employee_name || user.email || 'Team Member'
        await notifyNoteRecipients(supabase, newlyAdded, updated as PersonalNote, senderName)
      }
    }

    const [hydrated] = await hydrateNoteUsers(supabase, [updated as PersonalNote])
    safeRevalidatePath('/notes')
    return { success: true, data: hydrated || (updated as PersonalNote) }
  } catch (err: any) {
    console.error('[updatePersonalNoteAction] Unexpected error:', err)
    return { success: false, error: err.message || 'Failed to update note' }
  }
}

/**
 * Allows a recipient to remove themselves from a shared note's shared_with array
 * without deleting or modifying the owner's note.
 */
export async function leaveSharedNoteAction(
  id: string
): Promise<NotesActionResponse<void>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    if (!shouldProbeNotesTable()) {
      const notes = readFallbackNotes()
      const idx = notes.findIndex((n) => n.id === id)
      if (idx === -1) return { success: false, error: 'Note not found' }
      if (notes[idx].user_id === user.id) {
        return { success: false, error: 'Note owners cannot leave their own note' }
      }
      notes[idx].shared_with = (notes[idx].shared_with || []).filter((uid) => uid !== user.id)
      writeFallbackNotes(notes)
      safeRevalidatePath('/notes')
      return { success: true }
    }

    const supabase = await createAdminClient()
    const { data: existing, error: fetchErr } = await supabase
      .from('personal_notes')
      .select('id, user_id, shared_with')
      .eq('id', id)
      .maybeSingle()

    if (fetchErr) return { success: false, error: fetchErr.message }
    if (!existing) return { success: false, error: 'Note not found' }
    if (existing.user_id === user.id) {
      return { success: false, error: 'Note owners cannot leave their own note' }
    }

    const currentShared: string[] = Array.isArray(existing.shared_with) ? existing.shared_with : []
    if (!currentShared.includes(user.id)) {
      return { success: true }
    }

    const nextShared = currentShared.filter((uid) => uid !== user.id)
    const { error: updateErr } = await supabase
      .from('personal_notes')
      .update({ shared_with: nextShared })
      .eq('id', id)

    if (updateErr) return { success: false, error: updateErr.message }

    safeRevalidatePath('/notes')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to leave shared note' }
  }
}

/**
 * Toggle pin state of a note (owner-only).
 */
export async function togglePinNoteAction(
  id: string,
  is_pinned: boolean
): Promise<NotesActionResponse<PersonalNote>> {
  return updatePersonalNoteAction(id, { is_pinned })
}

/**
 * Toggle archive state of a note (owner-only).
 */
export async function toggleArchiveNoteAction(
  id: string,
  is_archived: boolean
): Promise<NotesActionResponse<PersonalNote>> {
  return updatePersonalNoteAction(id, { is_archived })
}

/**
 * Delete a note (owner-only; supports permanent delete or soft delete).
 */
export async function deletePersonalNoteAction(
  id: string,
  permanent: boolean = false
): Promise<NotesActionResponse<void>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    if (!shouldProbeNotesTable()) {
      const notes = readFallbackNotes()
      const target = notes.find((n) => n.id === id)
      if (target && target.user_id !== user.id) {
        return { success: false, error: 'Only the note owner can delete this note' }
      }
      if (permanent) {
        const filtered = notes.filter((n) => !(n.id === id && n.user_id === user.id))
        writeFallbackNotes(filtered)
      } else {
        const now = new Date().toISOString()
        const idx = notes.findIndex((n) => n.id === id && n.user_id === user.id)
        if (idx !== -1) {
          notes[idx].deleted_at = now
          notes[idx].updated_at = now
          writeFallbackNotes(notes)
        }
      }
      safeRevalidatePath('/notes')
      return { success: true }
    }

    const supabase = await createAdminClient()

    const { data: existing, error: fetchErr } = await supabase
      .from('personal_notes')
      .select('id, user_id')
      .eq('id', id)
      .maybeSingle()

    if (fetchErr && fetchErr.code !== 'PGRST205') {
      return { success: false, error: fetchErr.message }
    }
    if (existing && existing.user_id !== user.id) {
      return { success: false, error: 'Only the note owner can delete this note' }
    }

    if (permanent) {
      const { error } = await supabase
        .from('personal_notes')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id)

      if (error) {
        if (error.code === 'PGRST205' && shouldAllowLocalFallback()) {
          setNotesTableUnavailable()
          const notes = readFallbackNotes()
          const filtered = notes.filter((n) => !(n.id === id && n.user_id === user.id))
          writeFallbackNotes(filtered)
          safeRevalidatePath('/notes')
          return { success: true }
        }
        return {
          success: false,
          error:
            error.code === 'PGRST205'
              ? 'Notes table is missing in the database. Run pending Supabase migrations.'
              : error.message,
        }
      }
    } else {
      const now = new Date().toISOString()
      const { error } = await supabase
        .from('personal_notes')
        .update({ deleted_at: now, updated_at: now })
        .eq('id', id)
        .eq('user_id', user.id)

      if (error) {
        if (error.code === 'PGRST205' && shouldAllowLocalFallback()) {
          setNotesTableUnavailable()
          const notes = readFallbackNotes()
          const idx = notes.findIndex((n) => n.id === id && n.user_id === user.id)
          if (idx !== -1) {
            notes[idx].deleted_at = now
            notes[idx].updated_at = now
            writeFallbackNotes(notes)
          }
          safeRevalidatePath('/notes')
          return { success: true }
        }
        return {
          success: false,
          error:
            error.code === 'PGRST205'
              ? 'Notes table is missing in the database. Run pending Supabase migrations.'
              : error.message,
        }
      }
    }

    setNotesTableAvailable()
    safeRevalidatePath('/notes')
    return { success: true }
  } catch (err: any) {
    console.error('[deletePersonalNoteAction] Unexpected error:', err)
    return { success: false, error: err.message || 'Failed to delete note' }
  }
}

/**
 * Restore a soft-deleted note (owner-only).
 */
export async function restorePersonalNoteAction(
  id: string
): Promise<NotesActionResponse<void>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    const now = new Date().toISOString()
    if (!shouldProbeNotesTable()) {
      const notes = readFallbackNotes()
      const idx = notes.findIndex((n) => n.id === id && n.user_id === user.id)
      if (idx !== -1) {
        notes[idx].deleted_at = null
        notes[idx].updated_at = now
        writeFallbackNotes(notes)
      }
      safeRevalidatePath('/notes')
      return { success: true }
    }

    const supabase = await createAdminClient()
    const { error } = await supabase
      .from('personal_notes')
      .update({ deleted_at: null, updated_at: now })
      .eq('id', id)
      .eq('user_id', user.id)

    if (error) {
      if (error.code === 'PGRST205' && shouldAllowLocalFallback()) {
        setNotesTableUnavailable()
        const notes = readFallbackNotes()
        const idx = notes.findIndex((n) => n.id === id && n.user_id === user.id)
        if (idx !== -1) {
          notes[idx].deleted_at = null
          notes[idx].updated_at = now
          writeFallbackNotes(notes)
        }
        safeRevalidatePath('/notes')
        return { success: true }
      }
      return {
        success: false,
        error:
          error.code === 'PGRST205'
            ? 'Notes table is missing in the database. Run pending Supabase migrations.'
            : error.message,
      }
    }

    setNotesTableAvailable()
    safeRevalidatePath('/notes')
    return { success: true }
  } catch (err: any) {
    console.error('[restorePersonalNoteAction] Unexpected error:', err)
    return { success: false, error: err.message || 'Failed to restore note' }
  }
}

export interface UnreadSharedNotesBadge {
  unreadCount: number
  latestSharedAt: string | null
}

/**
 * Returns unread shared-note notification count AND latest shared note timestamp
 * so the navbar red dot works reliably via both `notifications` and `personal_notes`.
 */
export async function getUnreadSharedNotesCountAction(): Promise<
  NotesActionResponse<UnreadSharedNotesBadge>
> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    if (!shouldProbeNotesTable()) {
      return { success: true, data: { unreadCount: 0, latestSharedAt: null } }
    }

    const supabase = await createAdminClient()

    const [notifRes, sharedRes] = await Promise.all([
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('type', 'note_share')
        .eq('is_read', false),
      supabase
        .from('personal_notes')
        .select('updated_at')
        .contains('shared_with', [user.id])
        .neq('user_id', user.id)
        .is('deleted_at', null)
        .eq('is_archived', false)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])

    const unreadCount = !notifRes.error ? (notifRes.count ?? 0) : 0
    const latestSharedAt =
      !sharedRes.error && sharedRes.data?.updated_at
        ? String(sharedRes.data.updated_at)
        : null

    return {
      success: true,
      data: { unreadCount, latestSharedAt },
    }
  } catch {
    return { success: true, data: { unreadCount: 0, latestSharedAt: null } }
  }
}

/**
 * Marks all unread shared-note notifications for the current user as read.
 */
export async function markSharedNoteNotificationsReadAction(): Promise<NotesActionResponse<void>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Authentication required' }
    }

    if (!shouldProbeNotesTable()) {
      return { success: true }
    }

    const supabase = await createAdminClient()
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', user.id)
      .eq('type', 'note_share')
      .eq('is_read', false)

    return { success: true }
  } catch {
    return { success: true }
  }
}
