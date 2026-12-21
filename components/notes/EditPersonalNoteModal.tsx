'use client'

import React, { useState, useEffect } from 'react'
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
} from 'lucide-react'
import type { PersonalNote } from '@/types/notes'
import {
  updatePersonalNoteAction,
  toggleArchiveNoteAction,
} from '@/lib/actions/notes'
import { RichNoteEditor } from './RichNoteEditor'
import { isNoteContentEmpty, sanitizeNoteHtml } from '@/lib/notes/rich-text'
import { toast } from 'sonner'
import dayjs from 'dayjs'

interface EditPersonalNoteModalProps {
  note: PersonalNote | null
  isOpen: boolean
  onClose: () => void
  onNoteUpdated: (note: PersonalNote) => void
  onNoteArchived?: (noteId: string) => void
  onDeleteNote?: (note: PersonalNote) => void
}

export function EditPersonalNoteModal({
  note,
  isOpen,
  onClose,
  onNoteUpdated,
  onNoteArchived,
  onDeleteNote,
}: EditPersonalNoteModalProps) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [isPinned, setIsPinned] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isArchiving, setIsArchiving] = useState(false)

  useEffect(() => {
    if (note) {
      setTitle(note.title || '')
      setContent(note.content || '')
      setIsPinned(Boolean(note.is_pinned))
    }
  }, [note])

  if (!note) return null

  const handleClose = () => {
    if (isSubmitting || isArchiving) return
    onClose()
  }

  const handleArchiveToggle = async () => {
    if (isSubmitting || isArchiving) return
    const nextArchived = !note.is_archived
    setIsArchiving(true)
    try {
      const res = await toggleArchiveNoteAction(note.id, nextArchived)
      if (res.success && res.data) {
        toast.success(nextArchived ? 'Note archived' : 'Note restored')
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

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (isSubmitting || isArchiving) return

    const trimmedTitle = title.trim()
    const sanitizedContent = sanitizeNoteHtml(content)

    if (!trimmedTitle && isNoteContentEmpty(sanitizedContent)) {
      toast.error('Note cannot be completely empty')
      return
    }

    // If unchanged, just close
    if (
      trimmedTitle === (note.title || '').trim() &&
      sanitizedContent === (note.content || '') &&
      isPinned === Boolean(note.is_pinned)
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
      })

      if (res.success && res.data) {
        toast.success('Note updated')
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
            minHeight={180}
            maxHeight={320}
            autoFocus
            onSubmitShortcut={() => handleSubmit()}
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
