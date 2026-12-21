/**
 * TripleS ERP — Personal Notes Types
 * Google Keep-inspired personal notes data structures with optional sharing.
 */

export interface NoteSharedUser {
  id: string
  name: string
  avatar_url?: string | null
  department?: string | null
}

export interface PersonalNote {
  id: string
  user_id: string
  title: string
  content: string
  is_pinned: boolean
  is_archived: boolean
  shared_with?: string[]
  owner_name?: string | null
  owner_avatar?: string | null
  shared_users?: NoteSharedUser[]
  created_at: string
  updated_at: string
  deleted_at?: string | null
}

export interface CreateNoteInput {
  title?: string
  content: string
  is_pinned?: boolean
  shared_with?: string[]
}

export interface UpdateNoteInput {
  title?: string
  content?: string
  is_pinned?: boolean
  is_archived?: boolean
  shared_with?: string[]
}

export interface NoteFilterOptions {
  includeArchived?: boolean
  search?: string
}

export interface NotesActionResponse<T = any> {
  success: boolean
  data?: T
  error?: string
}
