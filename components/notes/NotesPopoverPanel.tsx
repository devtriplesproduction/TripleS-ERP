'use client'

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  Search,
  ExternalLink,
  X,
  Plus,
  Pin,
  Archive,
  Trash2,
  CheckSquare,
  Lightbulb,
  Loader2,
  ArrowLeft,
  Users,
  Copy,
  LogOut,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { PersonalNote } from '@/types/notes'
import {
  getPersonalNotesAction,
  createPersonalNoteAction,
  updatePersonalNoteAction,
  togglePinNoteAction,
  toggleArchiveNoteAction,
  deletePersonalNoteAction,
  leaveSharedNoteAction,
} from '@/lib/actions/notes'
import { getNoteShareMembersAction, type AssignableEmployee } from '@/lib/actions/team'
import { NoteCard } from './NoteCard'
import { RichNoteEditor } from './RichNoteEditor'
import { NoteShareToggle } from './NoteShareToggle'
import {
  formatNoteHtmlForDisplay,
  isNoteContentEmpty,
  sanitizeNoteHtml,
  stripNoteHtml,
} from '@/lib/notes/rich-text'
import { toast } from 'sonner'

interface NotesPopoverPanelProps {
  onClose: () => void
  userId?: string
}

const cachedNotesByUser = new Map<string, PersonalNote[]>()
const cachedMembersByUser = new Map<string, AssignableEmployee[]>()

function getNotesCacheKey(userId?: string): string {
  return userId || 'anon'
}

function readCachedNotes(userId?: string): PersonalNote[] | null {
  const key = getNotesCacheKey(userId)
  const mem = cachedNotesByUser.get(key)
  if (mem) return mem
  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem(`erp_cached_notes_${key}`)
      if (stored) {
        const parsed = JSON.parse(stored) as PersonalNote[]
        cachedNotesByUser.set(key, parsed)
        return parsed
      }
    } catch {}
  }
  return null
}

function writeCachedNotes(userId: string | undefined, next: PersonalNote[]) {
  const key = getNotesCacheKey(userId)
  cachedNotesByUser.set(key, next)
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(`erp_cached_notes_${key}`, JSON.stringify(next))
    } catch {}
  }
}

type PopoverOwnershipFilter = 'all' | 'mine' | 'shared'

interface NotePopoverDraft {
  title: string
  content: string
  isPinned: boolean
  isShared: boolean
  sharedWith: string[]
}

function getNoteDraftKey(userId?: string) {
  return `erp_note_popover_draft_${getNotesCacheKey(userId)}`
}

function readNoteDraft(userId?: string): NotePopoverDraft | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(getNoteDraftKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<NotePopoverDraft>
    const title = typeof parsed.title === 'string' ? parsed.title : ''
    const content = typeof parsed.content === 'string' ? parsed.content : ''
    if (!title.trim() && isNoteContentEmpty(content)) return null
    return {
      title,
      content,
      isPinned: Boolean(parsed.isPinned),
      isShared: Boolean(parsed.isShared),
      sharedWith: Array.isArray(parsed.sharedWith) ? parsed.sharedWith : [],
    }
  } catch {
    return null
  }
}

function writeNoteDraft(userId: string | undefined, draft: NotePopoverDraft | null) {
  if (typeof window === 'undefined') return
  try {
    const key = getNoteDraftKey(userId)
    if (!draft || (!draft.title.trim() && isNoteContentEmpty(draft.content))) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, JSON.stringify(draft))
    }
  } catch {}
}

export function NotesPopoverPanel({ onClose, userId }: NotesPopoverPanelProps) {
  const router = useRouter()
  const initialDraft = useMemo(() => readNoteDraft(userId), [userId])
  const [notes, setNotes] = useState<PersonalNote[]>(() => readCachedNotes(userId) || [])
  const [isLoading, setIsLoading] = useState(() => !readCachedNotes(userId))
  const [loadError, setLoadError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [ownershipFilter, setOwnershipFilter] = useState<PopoverOwnershipFilter>('all')

  // Shareable Team Members
  const [shareableMembers, setShareableMembers] = useState<AssignableEmployee[]>(
    () => cachedMembersByUser.get(getNotesCacheKey(userId)) || []
  )
  const [isLoadingMembers, setIsLoadingMembers] = useState(false)

  // Creation State (auto-restores unsaved draft if user previously clicked outside)
  const [isExpanded, setIsExpanded] = useState(() => Boolean(initialDraft))
  const [newTitle, setNewTitle] = useState(() => initialDraft?.title || '')
  const [newContent, setNewContent] = useState(() => initialDraft?.content || '')
  const [isNewPinned, setIsNewPinned] = useState(() => Boolean(initialDraft?.isPinned))
  const [isNewShared, setIsNewShared] = useState(() => Boolean(initialDraft?.isShared))
  const [newSharedWith, setNewSharedWith] = useState<string[]>(() => initialDraft?.sharedWith || [])
  const [isCreating, setIsCreating] = useState(false)

  useEffect(() => {
    if (!isExpanded) return
    writeNoteDraft(userId, {
      title: newTitle,
      content: newContent,
      isPinned: isNewPinned,
      isShared: isNewShared,
      sharedWith: newSharedWith,
    })
  }, [isExpanded, newTitle, newContent, isNewPinned, isNewShared, newSharedWith, userId])

  // Focused Rich-Text Edit View State
  const [editingNote, setEditingNote] = useState<PersonalNote | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editContent, setEditContent] = useState('')
  const [editPinned, setEditPinned] = useState(false)
  const [editIsShared, setEditIsShared] = useState(false)
  const [editSharedWith, setEditSharedWith] = useState<string[]>([])
  const [isSavingEdit, setIsSavingEdit] = useState(false)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const creatorRef = useRef<HTMLDivElement>(null)

  const loadNotes = useCallback(
    async (isSilent = false) => {
      if (!isSilent && !readCachedNotes(userId)) {
        setIsLoading(true)
      }
      setLoadError(null)
      try {
        const res = await getPersonalNotesAction({ includeArchived: false })
        if (res.success && res.data) {
          setNotes(res.data)
          writeCachedNotes(userId, res.data)
        } else if (!res.success) {
          const msg = res.error || 'Failed to load notes'
          setLoadError(msg)
          toast.error(msg)
        }
      } catch (err) {
        console.error('[NotesPopoverPanel] Error loading notes:', err)
        const msg = err instanceof Error ? err.message : 'Network error loading notes'
        setLoadError(msg)
        toast.error(msg)
      } finally {
        setIsLoading(false)
      }
    },
    [userId]
  )

  useEffect(() => {
    loadNotes(Boolean(readCachedNotes(userId)))
  }, [loadNotes, userId])

  useEffect(() => {
    const key = getNotesCacheKey(userId)
    if (cachedMembersByUser.has(key)) return
    setIsLoadingMembers(true)
    getNoteShareMembersAction()
      .then((res) => {
        if (res.success && res.data) {
          cachedMembersByUser.set(key, res.data)
          setShareableMembers(res.data)
        }
      })
      .finally(() => setIsLoadingMembers(false))
  }, [userId])

  useEffect(() => {
    const handleNotesUpdate = () => loadNotes(true)
    window.addEventListener('erp-notes-update', handleNotesUpdate)
    return () => window.removeEventListener('erp-notes-update', handleNotesUpdate)
  }, [loadNotes])

  useEffect(() => {
    if (isSearchOpen && searchInputRef.current) {
      searchInputRef.current.focus()
    }
  }, [isSearchOpen])

  const handleStartEdit = (note: PersonalNote) => {
    setEditingNote(note)
    setEditTitle(note.title || '')
    setEditContent(note.content || '')
    setEditPinned(Boolean(note.is_pinned))
    const initialShared = Array.isArray(note.shared_with) ? note.shared_with : []
    setEditIsShared(initialShared.length > 0)
    setEditSharedWith(initialShared)
  }

  const handleSaveNewNote = useCallback(async () => {
    if (isCreating) return

    const titleTrim = newTitle.trim()
    const sanitizedContent = sanitizeNoteHtml(newContent)

    if (!titleTrim && isNoteContentEmpty(sanitizedContent)) {
      setIsExpanded(false)
      setIsNewPinned(false)
      setIsNewShared(false)
      setNewSharedWith([])
      return
    }

    const sharedIds = isNewShared ? newSharedWith : []

    setIsCreating(true)
    try {
      const res = await createPersonalNoteAction({
        title: titleTrim,
        content: sanitizedContent,
        is_pinned: isNewPinned,
        shared_with: sharedIds,
      })

      if (res.success && res.data) {
        setNotes((prev) => {
          const next = [res.data!, ...prev.filter((n) => n.id !== res.data!.id)]
          writeCachedNotes(userId, next)
          return next
        })
        setNewTitle('')
        setNewContent('')
        setIsNewPinned(false)
        setIsNewShared(false)
        setNewSharedWith([])
        setIsExpanded(false)
        writeNoteDraft(userId, null)
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
        if (sharedIds.length > 0) {
          window.dispatchEvent(new CustomEvent('erp-notification-update'))
        }
        toast.success(
          sharedIds.length > 0
            ? `Note saved & shared with ${sharedIds.length}`
            : 'Note saved'
        )
      } else {
        toast.error(res.error || 'Failed to save note')
      }
    } catch {
      toast.error('Network error saving note')
    } finally {
      setIsCreating(false)
    }
  }, [isCreating, newTitle, newContent, isNewPinned, isNewShared, newSharedWith, userId])

  useEffect(() => {
    if (!isExpanded || editingNote) return

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement | null
      if (
        target?.closest('[data-rich-editor-popover="true"]') ||
        target?.closest('[data-radix-popper-content-wrapper]')
      ) {
        return
      }
      // If clicking outside the entire Notes popover, keep the draft saved instead of prematurely submitting
      if (!target?.closest('[data-slot="popover-content"]')) {
        writeNoteDraft(userId, {
          title: newTitle,
          content: newContent,
          isPinned: isNewPinned,
          isShared: isNewShared,
          sharedWith: newSharedWith,
        })
        return
      }
      if (creatorRef.current && !creatorRef.current.contains(e.target as Node)) {
        handleSaveNewNote()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isExpanded, editingNote, handleSaveNewNote, userId, newTitle, newContent, isNewPinned, isNewShared, newSharedWith])

  const handleSaveEditedNote = async () => {
    if (!editingNote || isSavingEdit) return

    const trimmedTitle = editTitle.trim()
    const sanitizedContent = sanitizeNoteHtml(editContent)

    if (!trimmedTitle && isNoteContentEmpty(sanitizedContent)) {
      toast.error('Note cannot be completely empty')
      return
    }

    const nextSharedIds = editIsShared ? editSharedWith : []
    const prevSharedIds = Array.isArray(editingNote.shared_with) ? editingNote.shared_with : []
    const sameShares =
      nextSharedIds.length === prevSharedIds.length &&
      [...nextSharedIds].sort().every((v, i) => v === [...prevSharedIds].sort()[i])

    if (
      trimmedTitle === (editingNote.title || '').trim() &&
      sanitizedContent === (editingNote.content || '') &&
      editPinned === Boolean(editingNote.is_pinned) &&
      sameShares
    ) {
      setEditingNote(null)
      return
    }

    setIsSavingEdit(true)
    try {
      const res = await updatePersonalNoteAction(editingNote.id, {
        title: trimmedTitle,
        content: sanitizedContent,
        is_pinned: editPinned,
        shared_with: nextSharedIds,
      })

      if (res.success && res.data) {
        setNotes((prev) => {
          const next = prev.map((n) => (n.id === res.data!.id ? res.data! : n))
          writeCachedNotes(userId, next)
          return next
        })
        setEditingNote(null)
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
        window.dispatchEvent(new CustomEvent('erp-notification-update'))
        toast.success('Note updated')
      } else {
        toast.error(res.error || 'Failed to update note')
      }
    } catch {
      toast.error('Network error updating note')
    } finally {
      setIsSavingEdit(false)
    }
  }

  const handleTogglePin = async (e: React.MouseEvent, note: PersonalNote) => {
    e.stopPropagation()
    const nextPin = !note.is_pinned
    setNotes((prev) => {
      const next = prev.map((n) => (n.id === note.id ? { ...n, is_pinned: nextPin } : n))
      writeCachedNotes(userId, next)
      return next
    })
    try {
      const res = await togglePinNoteAction(note.id, nextPin)
      if (res.success && res.data) {
        setNotes((prev) => {
          const next = prev.map((n) => (n.id === note.id ? res.data! : n))
          writeCachedNotes(userId, next)
          return next
        })
      } else {
        setNotes((prev) => {
          const next = prev.map((n) => (n.id === note.id ? { ...n, is_pinned: !nextPin } : n))
          writeCachedNotes(userId, next)
          return next
        })
        toast.error(res.error || 'Failed to pin note')
      }
    } catch {
      setNotes((prev) => {
        const next = prev.map((n) => (n.id === note.id ? { ...n, is_pinned: !nextPin } : n))
        writeCachedNotes(userId, next)
        return next
      })
      toast.error('Failed to pin note')
    }
  }

  const handleArchiveNote = async (e: React.MouseEvent, noteId: string) => {
    e.stopPropagation()
    const previousNotes = notes
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== noteId)
      writeCachedNotes(userId, next)
      return next
    })
    if (editingNote?.id === noteId) setEditingNote(null)
    try {
      const res = await toggleArchiveNoteAction(noteId, true)
      if (res.success) {
        toast.success('Note archived')
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
      } else {
        setNotes(previousNotes)
        writeCachedNotes(userId, previousNotes)
        toast.error(res.error || 'Failed to archive note')
      }
    } catch {
      setNotes(previousNotes)
      writeCachedNotes(userId, previousNotes)
      toast.error('Failed to archive note')
    }
  }

  const handleDeleteNote = async (e: React.MouseEvent, noteId: string) => {
    e.stopPropagation()
    const previousNotes = notes
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== noteId)
      writeCachedNotes(userId, next)
      return next
    })
    if (editingNote?.id === noteId) setEditingNote(null)
    try {
      const res = await deletePersonalNoteAction(noteId, false)
      if (res.success) {
        toast.success('Note deleted')
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
      } else {
        setNotes(previousNotes)
        writeCachedNotes(userId, previousNotes)
        toast.error(res.error || 'Failed to delete note')
      }
    } catch {
      setNotes(previousNotes)
      writeCachedNotes(userId, previousNotes)
      toast.error('Failed to delete note')
    }
  }

  const handleLeaveShared = async (e: React.MouseEvent, noteId: string) => {
    e.stopPropagation()
    const previousNotes = notes
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== noteId)
      writeCachedNotes(userId, next)
      return next
    })
    if (editingNote?.id === noteId) setEditingNote(null)
    try {
      const res = await leaveSharedNoteAction(noteId)
      if (res.success) {
        toast.success('Removed shared note from your list')
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
      } else {
        setNotes(previousNotes)
        writeCachedNotes(userId, previousNotes)
        toast.error(res.error || 'Failed to remove shared note')
      }
    } catch {
      setNotes(previousNotes)
      writeCachedNotes(userId, previousNotes)
      toast.error('Failed to remove shared note')
    }
  }

  const handleCopySharedNote = async (note: PersonalNote) => {
    try {
      const res = await createPersonalNoteAction({
        title: note.title ? `${note.title} (Copy)` : 'Copied Shared Note',
        content: note.content || '',
        is_pinned: false,
        shared_with: [],
      })
      if (res.success && res.data) {
        setNotes((prev) => {
          const next = [res.data!, ...prev.filter((n) => n.id !== res.data!.id)]
          writeCachedNotes(userId, next)
          return next
        })
        setEditingNote(null)
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
        toast.success('Copied to your personal notes')
      } else {
        toast.error(res.error || 'Failed to copy note')
      }
    } catch {
      toast.error('Failed to copy note')
    }
  }

  const handleOpenFullPage = () => {
    onClose()
    router.push('/notes')
  }

  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      if (userId && ownershipFilter !== 'all') {
        if (ownershipFilter === 'mine' && n.user_id !== userId) return false
        if (ownershipFilter === 'shared' && n.user_id === userId) return false
      }
      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase().trim()
      return (
        n.title?.toLowerCase().includes(q) ||
        stripNoteHtml(n.content || '').toLowerCase().includes(q)
      )
    })
  }, [notes, searchQuery, ownershipFilter, userId])

  const pinnedNotes = filteredNotes.filter(
    (n) => n.is_pinned && (!userId || n.user_id === userId)
  )
  const otherNotes = filteredNotes.filter(
    (n) => !(n.is_pinned && (!userId || n.user_id === userId))
  )

  // ==========================================
  // FOCUSED VIEW / EDIT PANEL
  // ==========================================
  if (editingNote) {
    const isEditingOwner = !userId || editingNote.user_id === userId

    if (!isEditingOwner) {
      const readHtml = formatNoteHtmlForDisplay(editingNote.content || '')
      return (
        <div className="flex flex-col max-h-[85vh] w-full select-none bg-card text-card-foreground">
          <div className="flex items-center justify-between px-3 py-2.5 border-b border-border/40 shrink-0">
            <button
              type="button"
              onClick={() => setEditingNote(null)}
              className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground px-2 py-1 rounded-lg hover:bg-muted/80 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                <Users className="w-2.5 h-2.5" />
                {editingNote.owner_name || 'Shared'}
              </span>
              <button
                type="button"
                onClick={onClose}
                title="Close"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
            <h4 className="text-sm font-semibold text-foreground">
              {editingNote.title || 'Untitled Note'}
            </h4>
            <div className="rounded-xl border border-border/60 bg-background/50 p-3 max-h-[260px] overflow-y-auto">
              {!isNoteContentEmpty(editingNote.content || '') ? (
                <div
                  className="note-rich-content text-xs text-foreground leading-relaxed select-text"
                  dangerouslySetInnerHTML={{ __html: readHtml }}
                />
              ) : (
                <p className="text-xs italic text-muted-foreground">No content</p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between px-3 py-2.5 border-t border-border/40 bg-muted/20 shrink-0 gap-2">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleCopySharedNote(editingNote)}
                className="h-7 px-2.5 text-[11px] rounded-lg cursor-pointer gap-1 border-border"
              >
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={(e) => handleLeaveShared(e, editingNote.id)}
                className="h-7 px-2.5 text-[11px] rounded-lg cursor-pointer gap-1 text-destructive hover:text-destructive hover:bg-destructive/10"
              >
                <LogOut className="w-3 h-3" />
                <span>Leave</span>
              </Button>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setEditingNote(null)}
              className="h-7 px-3 text-xs font-medium rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer"
            >
              Done
            </Button>
          </div>
        </div>
      )
    }

    return (
      <div className="flex flex-col max-h-[85vh] w-full select-none bg-card text-card-foreground">
        {/* Mini Editor Header */}
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-border/40 shrink-0">
          <button
            type="button"
            onClick={() => setEditingNote(null)}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground px-2 py-1 rounded-lg hover:bg-muted/80 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setEditPinned((prev) => !prev)}
              title={editPinned ? 'Unpin note' : 'Pin note'}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                editPinned
                  ? 'text-foreground bg-muted'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/80'
              }`}
            >
              <Pin className={`w-4 h-4 ${editPinned ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={(e) => handleArchiveNote(e, editingNote.id)}
              title="Archive note"
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
            >
              <Archive className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => handleDeleteNote(e, editingNote.id)}
              title="Delete note"
              className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mini Editor Body */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault()
                handleSaveEditedNote()
              }
            }}
            placeholder="Title"
            className="w-full text-sm font-semibold bg-transparent border border-transparent hover:border-border/50 focus:border-border rounded-lg px-2 py-1.5 outline-none text-foreground placeholder:text-muted-foreground/60"
          />

          <RichNoteEditor
            value={editContent}
            onChange={setEditContent}
            variant="compact"
            placeholder="Take a note..."
            minHeight={56}
            maxHeight={220}
            autoFocus
            onSubmitShortcut={handleSaveEditedNote}
            onEscape={() => setEditingNote(null)}
          />

          <NoteShareToggle
            isShared={editIsShared}
            onToggleShare={setEditIsShared}
            selectedUserIds={editSharedWith}
            onChangeUsers={setEditSharedWith}
            members={shareableMembers}
            isLoadingMembers={isLoadingMembers}
            compact
          />
        </div>

        {/* Mini Editor Footer */}
        <div className="flex items-center justify-between px-3 py-2.5 border-t border-border/40 bg-muted/20 shrink-0">
          <span className="text-[10px] text-muted-foreground">Ctrl+Enter to save</span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSavingEdit}
              onClick={() => setEditingNote(null)}
              className="h-7 px-3 text-xs rounded-lg cursor-pointer border-border"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingEdit || (!editTitle.trim() && isNoteContentEmpty(editContent))}
              onClick={handleSaveEditedNote}
              className="h-7 px-3 text-xs font-medium rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer"
            >
              {isSavingEdit ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Save'}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-[540px] max-h-[85vh] w-full select-none bg-card text-card-foreground">
      {/* Top Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-base font-semibold text-foreground tracking-tight">
            Notes
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsSearchOpen((prev) => !prev)}
            title="Search notes"
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              isSearchOpen
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/80'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleOpenFullPage}
            title="Open full page view"
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Expandable Search Input Bar */}
      {isSearchOpen && (
        <div className="p-2.5 px-3 border-b border-border/40 bg-muted/20 animate-in fade-in-0 duration-150">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-3 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-background border border-border/60 rounded-lg outline-none focus:border-foreground/40 transition-colors text-foreground placeholder:text-muted-foreground"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 text-muted-foreground hover:text-foreground p-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Body Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Creator Box: "+ Take a note..." */}
        <div ref={creatorRef}>
          {!isExpanded ? (
            <div
              onClick={() => setIsExpanded(true)}
              className="flex items-center justify-between px-3.5 py-2.5 rounded-full bg-muted/50 hover:bg-muted border border-border/50 text-muted-foreground hover:text-foreground cursor-pointer transition-all shadow-xs group"
            >
              <div className="flex items-center gap-2 text-xs font-medium">
                <Plus className="w-4 h-4 text-foreground transition-transform group-hover:rotate-90 duration-200" />
                <span>Take a note...</span>
              </div>
              <button
                type="button"
                title="New checklist note"
                onClick={(e) => {
                  e.stopPropagation()
                  setNewContent(
                    (prev) =>
                      prev || '<ul class="note-checklist"><li class="note-check-item"><br></li></ul>'
                  )
                  setIsExpanded(true)
                }}
                className="p-1 rounded-md text-muted-foreground/70 hover:text-foreground hover:bg-background/60 transition-colors cursor-pointer"
              >
                <CheckSquare className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="p-3 bg-card border border-border rounded-xl shadow-md transition-all space-y-2">
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault()
                      handleSaveNewNote()
                    }
                  }}
                  placeholder="Title"
                  autoFocus
                  className="w-full text-sm font-semibold bg-transparent border-none outline-none text-foreground placeholder:text-muted-foreground/60"
                />
                <button
                  type="button"
                  onClick={() => setIsNewPinned((prev) => !prev)}
                  title={isNewPinned ? 'Unpin' : 'Pin note'}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    isNewPinned
                      ? 'text-foreground bg-muted'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                  }`}
                >
                  <Pin className={`w-3.5 h-3.5 ${isNewPinned ? 'fill-current' : ''}`} />
                </button>
              </div>

              <RichNoteEditor
                value={newContent}
                onChange={setNewContent}
                variant="compact"
                placeholder="Take a note..."
                minHeight={56}
                maxHeight={160}
                onSubmitShortcut={handleSaveNewNote}
                onEscape={() => {
                  setNewTitle('')
                  setNewContent('')
                  setIsNewShared(false)
                  setNewSharedWith([])
                  setIsExpanded(false)
                  writeNoteDraft(userId, null)
                }}
              />

              <NoteShareToggle
                isShared={isNewShared}
                onToggleShare={setIsNewShared}
                selectedUserIds={newSharedWith}
                onChangeUsers={setNewSharedWith}
                members={shareableMembers}
                isLoadingMembers={isLoadingMembers}
                compact
              />

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setNewTitle('')
                    setNewContent('')
                    setIsNewPinned(false)
                    setIsNewShared(false)
                    setNewSharedWith([])
                    setIsExpanded(false)
                    writeNoteDraft(userId, null)
                  }}
                  className="text-xs text-muted-foreground hover:text-foreground px-1.5 py-0.5 rounded transition-colors cursor-pointer"
                >
                  Cancel
                </button>

                <Button
                  type="button"
                  size="sm"
                  disabled={isCreating}
                  onClick={handleSaveNewNote}
                  className="h-7 px-3 text-xs font-medium rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer"
                >
                  {isCreating ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Done'}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Ownership Filter Pills */}
        {userId && notes.length > 0 && (
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Notes' },
                { id: 'mine', label: 'My Notes' },
                { id: 'shared', label: 'Shared with Me' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOwnershipFilter(tab.id)}
                className={`h-6.5 px-2.5 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                  ownershipFilter === tab.id
                    ? 'glass-active text-foreground font-semibold'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* Notes List, Error State, or Empty State */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin mb-2" />
            <span className="text-xs">Loading notes...</span>
          </div>
        ) : loadError && notes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
              <Lightbulb className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-foreground">Unable to load notes</p>
            <p className="text-xs text-muted-foreground max-w-[240px]">{loadError}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => loadNotes(false)}
              className="h-7 px-3 text-xs cursor-pointer"
            >
              Retry
            </Button>
          </div>
        ) : notes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <div className="w-20 h-20 rounded-full bg-muted/60 border border-border/60 flex items-center justify-center mb-4 text-foreground shadow-xs">
              <Lightbulb className="w-10 h-10 stroke-[1.6] text-muted-foreground" />
            </div>
            <h4 className="text-base font-semibold text-foreground tracking-tight">
              No notes yet
            </h4>
            <p className="text-xs text-muted-foreground mt-1 max-w-[200px] leading-relaxed">
              Notes you add will show up here.
            </p>
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="py-12 text-center text-xs text-muted-foreground">
            {searchQuery
              ? `No notes match "${searchQuery}"`
              : ownershipFilter === 'shared'
                ? 'No notes have been shared with you yet.'
                : 'No personal notes found.'}
          </div>
        ) : (
          <div className="space-y-4">
            {pinnedNotes.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <Pin className="w-3 h-3 text-foreground fill-current" />
                  <span>PINNED</span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {pinnedNotes.map((note) => (
                    <NoteCard
                      key={note.id}
                      note={note}
                      currentUserId={userId}
                      onStartEdit={() => handleStartEdit(note)}
                      onTogglePin={(e) => handleTogglePin(e, note)}
                      onArchive={(e) => handleArchiveNote(e, note.id)}
                      onDelete={(e) => handleDeleteNote(e, note.id)}
                      onLeaveShared={(e) => handleLeaveShared(e, note.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {otherNotes.length > 0 && (
              <div className="space-y-2">
                {pinnedNotes.length > 0 && (
                  <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    OTHERS
                  </div>
                )}
                <div className="grid grid-cols-1 gap-2">
                  {otherNotes.map((note) => (
                    <NoteCard
                      key={note.id}
                      note={note}
                      currentUserId={userId}
                      onStartEdit={() => handleStartEdit(note)}
                      onTogglePin={(e) => handleTogglePin(e, note)}
                      onArchive={(e) => handleArchiveNote(e, note.id)}
                      onDelete={(e) => handleDeleteNote(e, note.id)}
                      onLeaveShared={(e) => handleLeaveShared(e, note.id)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
