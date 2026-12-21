'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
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
} from '@/lib/actions/notes'
import { NoteCard } from './NoteCard'
import { RichNoteEditor } from './RichNoteEditor'
import {
  isNoteContentEmpty,
  sanitizeNoteHtml,
  stripNoteHtml,
} from '@/lib/notes/rich-text'
import { toast } from 'sonner'

interface NotesPopoverPanelProps {
  onClose: () => void
  userId?: string
}

// User-scoped in-memory cache for instant zero-delay opening
const cachedNotesByUser = new Map<string, PersonalNote[]>()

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

export function NotesPopoverPanel({ onClose, userId }: NotesPopoverPanelProps) {
  const router = useRouter()
  const [notes, setNotes] = useState<PersonalNote[]>(() => readCachedNotes(userId) || [])
  const [isLoading, setIsLoading] = useState(() => !readCachedNotes(userId))
  const [loadError, setLoadError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchOpen, setIsSearchOpen] = useState(false)

  // Creation State
  const [isExpanded, setIsExpanded] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newContent, setNewContent] = useState('')
  const [isNewPinned, setIsNewPinned] = useState(false)
  const [isCreating, setIsCreating] = useState(false)

  // Focused Rich-Text Edit View State
  const [editingNote, setEditingNote] = useState<PersonalNote | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editContent, setEditContent] = useState('')
  const [editPinned, setEditPinned] = useState(false)
  const [isSavingEdit, setIsSavingEdit] = useState(false)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const creatorRef = useRef<HTMLDivElement>(null)

  // Fetch notes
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
    if (isSearchOpen && searchInputRef.current) {
      searchInputRef.current.focus()
    }
  }, [isSearchOpen])

  // Open focused mini editor for a note
  const handleStartEdit = (note: PersonalNote) => {
    setEditingNote(note)
    setEditTitle(note.title || '')
    setEditContent(note.content || '')
    setEditPinned(Boolean(note.is_pinned))
  }

  // Create new note
  const handleSaveNewNote = useCallback(async () => {
    if (isCreating) return

    const titleTrim = newTitle.trim()
    const sanitizedContent = sanitizeNoteHtml(newContent)

    if (!titleTrim && isNoteContentEmpty(sanitizedContent)) {
      setIsExpanded(false)
      setIsNewPinned(false)
      return
    }

    setIsCreating(true)
    try {
      const res = await createPersonalNoteAction({
        title: titleTrim,
        content: sanitizedContent,
        is_pinned: isNewPinned,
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
        setIsExpanded(false)
        toast.success('Note saved')
      } else {
        toast.error(res.error || 'Failed to save note')
      }
    } catch {
      toast.error('Network error saving note')
    } finally {
      setIsCreating(false)
    }
  }, [isCreating, newTitle, newContent, isNewPinned, userId])

  // Click outside creator to auto-save/collapse
  useEffect(() => {
    if (!isExpanded || editingNote) return

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement | null
      if (target?.closest('[data-rich-editor-popover="true"]')) {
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
  }, [isExpanded, editingNote, handleSaveNewNote])

  // Save edited note from focused mini editor
  const handleSaveEditedNote = async () => {
    if (!editingNote || isSavingEdit) return

    const trimmedTitle = editTitle.trim()
    const sanitizedContent = sanitizeNoteHtml(editContent)

    if (!trimmedTitle && isNoteContentEmpty(sanitizedContent)) {
      toast.error('Note cannot be completely empty')
      return
    }

    if (
      trimmedTitle === (editingNote.title || '').trim() &&
      sanitizedContent === (editingNote.content || '') &&
      editPinned === Boolean(editingNote.is_pinned)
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
      })

      if (res.success && res.data) {
        setNotes((prev) => {
          const next = prev.map((n) => (n.id === res.data!.id ? res.data! : n))
          writeCachedNotes(userId, next)
          return next
        })
        setEditingNote(null)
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

  // Toggle Pin on existing note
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

  // Archive existing note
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

  // Delete existing note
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

  const handleOpenFullPage = () => {
    onClose()
    router.push('/notes')
  }

  // Search filter strips HTML tags/colors so only visible note text is matched
  const filteredNotes = notes.filter((n) => {
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase().trim()
    return (
      n.title?.toLowerCase().includes(q) ||
      stripNoteHtml(n.content || '').toLowerCase().includes(q)
    )
  })

  const pinnedNotes = filteredNotes.filter((n) => n.is_pinned)
  const otherNotes = filteredNotes.filter((n) => !n.is_pinned)

  // ==========================================
  // FOCUSED RICH-TEXT MINI EDITOR VIEW
  // ==========================================
  if (editingNote) {
    return (
      <div className="flex flex-col h-[540px] max-h-[85vh] w-full select-none bg-card text-card-foreground">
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
            minHeight={220}
            maxHeight={310}
            autoFocus
            onSubmitShortcut={handleSaveEditedNote}
            onEscape={() => setEditingNote(null)}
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
      {/* Top Header matching Google Keep style */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-base font-semibold text-foreground tracking-tight">
            Notes
          </span>
        </div>

        <div className="flex items-center gap-1">
          {/* Search Toggle */}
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

          {/* Open Full Page */}
          <button
            type="button"
            onClick={handleOpenFullPage}
            title="Open full page view"
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" />
          </button>

          {/* Close Panel */}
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
      <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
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
              {/* Title & Pin */}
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

              {/* Rich Content Editor */}
              <RichNoteEditor
                value={newContent}
                onChange={setNewContent}
                variant="compact"
                placeholder="Take a note..."
                minHeight={88}
                maxHeight={180}
                onSubmitShortcut={handleSaveNewNote}
                onEscape={() => {
                  setNewTitle('')
                  setNewContent('')
                  setIsExpanded(false)
                }}
              />

              {/* Footer Toolbar */}
              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setNewTitle('')
                    setNewContent('')
                    setIsNewPinned(false)
                    setIsExpanded(false)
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
            No notes match &ldquo;{searchQuery}&rdquo;
          </div>
        ) : (
          <div className="space-y-4">
            {/* Pinned Notes Section */}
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
                      onStartEdit={() => handleStartEdit(note)}
                      onTogglePin={(e) => handleTogglePin(e, note)}
                      onArchive={(e) => handleArchiveNote(e, note.id)}
                      onDelete={(e) => handleDeleteNote(e, note.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Other Notes Section */}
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
                      onStartEdit={() => handleStartEdit(note)}
                      onTogglePin={(e) => handleTogglePin(e, note)}
                      onArchive={(e) => handleArchiveNote(e, note.id)}
                      onDelete={(e) => handleDeleteNote(e, note.id)}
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
