'use client'

import React, { useState, useEffect, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  Pencil,
  Pin,
  Archive,
  ArchiveRestore,
  Trash2,
  Loader2,
  X,
  Users,
  Copy,
  LogOut,
} from 'lucide-react'
import type { PersonalNote } from '@/types/notes'
import {
  createPersonalNoteAction,
  updatePersonalNoteAction,
  toggleArchiveNoteAction,
  leaveSharedNoteAction,
} from '@/lib/actions/notes'
import { getNoteShareMembersAction, type AssignableEmployee } from '@/lib/actions/team'
import { RichNoteEditor } from './RichNoteEditor'
import { NoteShareToggle } from './NoteShareToggle'
import {
  formatNoteHtmlForDisplay,
  isNoteContentEmpty,
  sanitizeNoteHtml,
} from '@/lib/notes/rich-text'
import { toast } from 'sonner'
import dayjs from 'dayjs'

interface EditPersonalNoteModalProps {
  note: PersonalNote | null
  isOpen: boolean
  currentUserId?: string
  shareableMembers?: AssignableEmployee[]
  onClose: () => void
  onNoteUpdated: (note: PersonalNote) => void
  onNoteCreated?: (note: PersonalNote) => void
  onNoteArchived?: (noteId: string) => void
  onNoteLeft?: (noteId: string) => void
  onDeleteNote?: (note: PersonalNote) => void
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const sortedA = [...a].sort()
  const sortedB = [...b].sort()
  return sortedA.every((v, i) => v === sortedB[i])
}

export function EditPersonalNoteModal({
  note,
  isOpen,
  currentUserId,
  shareableMembers: propMembers,
  onClose,
  onNoteUpdated,
  onNoteCreated,
  onNoteArchived,
  onNoteLeft,
  onDeleteNote,
}: EditPersonalNoteModalProps) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [isPinned, setIsPinned] = useState(false)
  const [isShared, setIsShared] = useState(false)
  const [sharedWith, setSharedWith] = useState<string[]>([])
  const [members, setMembers] = useState<AssignableEmployee[]>(propMembers || [])
  const [isLoadingMembers, setIsLoadingMembers] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isArchiving, setIsArchiving] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)
  const [isCopying, setIsCopying] = useState(false)

  useEffect(() => {
    if (propMembers && propMembers.length > 0) {
      setMembers(propMembers)
    }
  }, [propMembers])

  useEffect(() => {
    if (note) {
      setTitle(note.title || '')
      setContent(note.content || '')
      setIsPinned(Boolean(note.is_pinned))
      const initialShared = Array.isArray(note.shared_with) ? note.shared_with : []
      setIsShared(initialShared.length > 0)
      setSharedWith(initialShared)
    }
  }, [note])

  const isOwner = !currentUserId || !note || note.user_id === currentUserId

  useEffect(() => {
    if (!isOpen || !isOwner || (propMembers && propMembers.length > 0) || members.length > 0) return
    let active = true
    setIsLoadingMembers(true)
    getNoteShareMembersAction()
      .then((res) => {
        if (active && res.success && res.data) {
          setMembers(res.data)
        }
      })
      .finally(() => {
        if (active) setIsLoadingMembers(false)
      })
    return () => {
      active = false
    }
  }, [isOpen, isOwner, propMembers, members.length])

  const readOnlyHtml = useMemo(
    () => (note && !isOwner ? formatNoteHtmlForDisplay(note.content || '') : ''),
    [note, isOwner]
  )

  if (!note) return null

  const handleClose = () => {
    if (isSubmitting || isArchiving || isLeaving || isCopying) return
    onClose()
  }

  const handleArchiveToggle = async () => {
    if (!isOwner || isSubmitting || isArchiving) return
    const nextArchived = !note.is_archived
    setIsArchiving(true)
    try {
      const res = await toggleArchiveNoteAction(note.id, nextArchived)
      if (res.success && res.data) {
        toast.success(nextArchived ? 'Note archived' : 'Note restored')
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
        if (nextArchived && onNoteArchived) {
          onNoteArchived(note.id)
        } else {
          onNoteUpdated(res.data)
        }
        onClose()
      } else {
        toast.error(res.error || 'Failed to update archive status')
      }
    } catch {
      toast.error('Network error updating note')
    } finally {
      setIsArchiving(false)
    }
  }

  const handleLeaveShared = async () => {
    if (isOwner || isLeaving) return
    setIsLeaving(true)
    try {
      const res = await leaveSharedNoteAction(note.id)
      if (res.success) {
        toast.success('Removed shared note from your list')
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
        onNoteLeft?.(note.id)
        onClose()
      } else {
        toast.error(res.error || 'Failed to remove shared note')
      }
    } catch {
      toast.error('Network error removing shared note')
    } finally {
      setIsLeaving(false)
    }
  }

  const handleCopyToMyNotes = async () => {
    if (isCopying) return
    setIsCopying(true)
    try {
      const res = await createPersonalNoteAction({
        title: note.title ? `${note.title} (Copy)` : 'Copied Shared Note',
        content: note.content || '',
        is_pinned: false,
        shared_with: [],
      })
      if (res.success && res.data) {
        toast.success('Copied to your personal notes')
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
        onNoteCreated?.(res.data)
        onClose()
      } else {
        toast.error(res.error || 'Failed to copy note')
      }
    } catch {
      toast.error('Network error copying note')
    } finally {
      setIsCopying(false)
    }
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!isOwner || isSubmitting || isArchiving) return

    const trimmedTitle = title.trim()
    const sanitizedContent = sanitizeNoteHtml(content)

    if (!trimmedTitle && isNoteContentEmpty(sanitizedContent)) {
      toast.error('Note cannot be completely empty')
      return
    }

    const nextSharedWith = isShared ? sharedWith : []
    const prevSharedWith = Array.isArray(note.shared_with) ? note.shared_with : []

    if (
      trimmedTitle === (note.title || '').trim() &&
      sanitizedContent === (note.content || '') &&
      isPinned === Boolean(note.is_pinned) &&
      arraysEqual(nextSharedWith, prevSharedWith)
    ) {
      onClose()
      return
    }

    setIsSubmitting(true)
    try {
      const res = await updatePersonalNoteAction(note.id, {
        title: trimmedTitle,
        content: sanitizedContent,
        is_pinned: isPinned,
        shared_with: nextSharedWith,
      })

      if (res.success && res.data) {
        toast.success('Note updated')
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
        window.dispatchEvent(new CustomEvent('erp-notification-update'))
        onNoteUpdated(res.data)
        onClose()
      } else {
        toast.error(res.error || 'Failed to update note')
      }
    } catch {
      toast.error('Network error updating note')
    } finally {
      setIsSubmitting(false)
    }
  }

  const isEmpty = !title.trim() && isNoteContentEmpty(content)

  // ==========================================
  // READ-ONLY VIEW FOR SHARED RECIPIENTS
  // ==========================================
  if (!isOwner) {
    return (
      <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-[540px] p-5 gap-3.5 bg-card border-border shadow-2xl rounded-2xl select-none"
        >
          <DialogHeader className="p-0 pr-0 bg-transparent border-b border-border/50 pb-3">
            <DialogTitle className="text-base font-bold text-foreground flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="p-1.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 shrink-0">
                  <Users className="w-3.5 h-3.5" />
                </span>
                <span className="truncate">{note.title || 'Untitled Note'}</span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                  Shared by {note.owner_name || 'Team Member'}
                </span>
                <button
                  type="button"
                  onClick={handleClose}
                  title="Close"
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </DialogTitle>
          </DialogHeader>

          <div className="max-h-[340px] overflow-y-auto rounded-xl border border-border/60 bg-background/50 p-3.5">
            {!isNoteContentEmpty(note.content || '') ? (
              <div
                className="note-rich-content text-xs sm:text-sm text-foreground leading-relaxed select-text"
                dangerouslySetInnerHTML={{ __html: readOnlyHtml }}
              />
            ) : (
              <p className="text-xs italic text-muted-foreground">No content</p>
            )}
          </div>

          <div className="pt-3 border-t border-border/50 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isCopying || isLeaving}
                onClick={handleCopyToMyNotes}
                className="text-xs h-8 rounded-lg cursor-pointer gap-1.5 border-border"
              >
                {isCopying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy to My Notes</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isLeaving || isCopying}
                onClick={handleLeaveShared}
                className="text-xs h-8 rounded-lg cursor-pointer gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
              >
                {isLeaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                <span>Leave</span>
              </Button>
            </div>

            <Button
              type="button"
              size="sm"
              onClick={handleClose}
              className="text-xs h-8 font-medium rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer ml-auto"
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  // ==========================================
  // OWNER EDIT VIEW
  // ==========================================
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-[560px] p-5 gap-3.5 bg-card border-border shadow-2xl rounded-2xl select-none"
      >
        <DialogHeader className="p-0 pr-0 bg-transparent border-b border-border/50 pb-3">
          <DialogTitle className="text-base font-bold text-foreground flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="p-1.5 rounded-md bg-muted text-foreground shrink-0">
                <Pencil className="w-3.5 h-3.5" />
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault()
                    handleSubmit()
                  }
                }}
                placeholder="Note title..."
                className="w-full h-8 text-sm sm:text-base font-semibold bg-transparent border-none outline-none px-1 text-foreground placeholder:text-muted-foreground/60"
              />
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setIsPinned(!isPinned)}
                title={isPinned ? 'Unpin note' : 'Pin note to top'}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isPinned
                    ? 'text-foreground bg-muted'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                <Pin className={`w-4 h-4 ${isPinned ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleArchiveToggle}
                disabled={isArchiving}
                title={note.is_archived ? 'Restore note' : 'Archive note'}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
              >
                {note.is_archived ? (
                  <ArchiveRestore className="w-4 h-4" />
                ) : (
                  <Archive className="w-4 h-4" />
                )}
              </button>
              {onDeleteNote && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onDeleteNote(note)
                  }}
                  title="Delete note"
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                title="Close"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Rich Text Editor */}
          <RichNoteEditor
            value={content}
            onChange={setContent}
            placeholder="Take a note..."
            minHeight={160}
            maxHeight={280}
            autoFocus
            onSubmitShortcut={() => handleSubmit()}
          />

          {/* Share Notes Checkbox + Conditional Member Selector */}
          <NoteShareToggle
            isShared={isShared}
            onToggleShare={setIsShared}
            selectedUserIds={sharedWith}
            onChangeUsers={setSharedWith}
            members={members}
            isLoadingMembers={isLoadingMembers}
          />

          <div className="pt-3 border-t border-border/50 flex items-center justify-between gap-2">
            <div className="text-[10px] text-muted-foreground hidden sm:flex items-center gap-2">
              {note.updated_at && (
                <span>Edited {dayjs(note.updated_at).format('MMM D, h:mm A')}</span>
              )}
              <span>•</span>
              <span>Ctrl+Enter to save</span>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClose}
                disabled={isSubmitting || isArchiving}
                className="text-xs h-8 rounded-lg cursor-pointer border-border"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting || isArchiving || isEmpty}
                className="text-xs h-8 font-medium rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer shadow-xs"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Save Changes</span>
                )}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
