'use client'

import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import {
  Plus,
  Pin,
  Loader2,
  StickyNote,
  X,
} from 'lucide-react'
import type { PersonalNote } from '@/types/notes'
import { createPersonalNoteAction } from '@/lib/actions/notes'
import { getNoteShareMembersAction, type AssignableEmployee } from '@/lib/actions/team'
import { RichNoteEditor } from './RichNoteEditor'
import { NoteShareToggle } from './NoteShareToggle'
import { isNoteContentEmpty, sanitizeNoteHtml } from '@/lib/notes/rich-text'
import { toast } from 'sonner'

interface CreatePersonalNoteModalProps {
  isOpen: boolean
  onClose: () => void
  onNoteCreated: (note: PersonalNote) => void
  shareableMembers?: AssignableEmployee[]
}

const NOTE_MODAL_DRAFT_KEY = 'erp_personal_note_modal_draft'

export function CreatePersonalNoteModal({
  isOpen,
  onClose,
  onNoteCreated,
  shareableMembers: propMembers,
}: CreatePersonalNoteModalProps) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [isPinned, setIsPinned] = useState(false)
  const [isShared, setIsShared] = useState(false)
  const [sharedWith, setSharedWith] = useState<string[]>([])
  const [members, setMembers] = useState<AssignableEmployee[]>(propMembers || [])
  const [isLoadingMembers, setIsLoadingMembers] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Restore draft when opened
  useEffect(() => {
    if (!isOpen) return
    try {
      const raw = localStorage.getItem(NOTE_MODAL_DRAFT_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        const dTitle = typeof parsed.title === 'string' ? parsed.title : ''
        const dContent = typeof parsed.content === 'string' ? parsed.content : ''
        if (dTitle.trim() || !isNoteContentEmpty(dContent)) {
          setTitle(dTitle)
          setContent(dContent)
          setIsPinned(Boolean(parsed.isPinned))
          setIsShared(Boolean(parsed.isShared))
          setSharedWith(Array.isArray(parsed.sharedWith) ? parsed.sharedWith : [])
        }
      }
    } catch {}
  }, [isOpen])

  // Persist draft while open
  useEffect(() => {
    if (!isOpen) return
    try {
      if (!title.trim() && isNoteContentEmpty(content)) {
        localStorage.removeItem(NOTE_MODAL_DRAFT_KEY)
      } else {
        localStorage.setItem(
          NOTE_MODAL_DRAFT_KEY,
          JSON.stringify({ title, content, isPinned, isShared, sharedWith })
        )
      }
    } catch {}
  }, [isOpen, title, content, isPinned, isShared, sharedWith])

  useEffect(() => {
    if (propMembers && propMembers.length > 0) {
      setMembers(propMembers)
    }
  }, [propMembers])

  useEffect(() => {
    if (!isOpen || (propMembers && propMembers.length > 0) || members.length > 0) return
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
  }, [isOpen, propMembers, members.length])

  const handleClose = () => {
    if (isSubmitting) return
    try { localStorage.removeItem(NOTE_MODAL_DRAFT_KEY) } catch {}
    setTitle('')
    setContent('')
    setIsPinned(false)
    setIsShared(false)
    setSharedWith([])
    onClose()
  }

  // Clicking outside / Escape keeps the draft saved and closes the modal
  const handleDismissKeepDraft = () => {
    if (isSubmitting) return
    onClose()
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (isSubmitting) return

    const trimmedTitle = title.trim()
    const sanitizedContent = sanitizeNoteHtml(content)

    if (!trimmedTitle && isNoteContentEmpty(sanitizedContent)) {
      toast.error('Please enter a note title or content')
      return
    }

    const nextSharedWith = isShared ? sharedWith : []

    setIsSubmitting(true)
    try {
      const res = await createPersonalNoteAction({
        title: trimmedTitle,
        content: sanitizedContent,
        is_pinned: isPinned,
        shared_with: nextSharedWith,
      })

      if (res.success && res.data) {
        toast.success(
          nextSharedWith.length > 0
            ? `Note saved & shared with ${nextSharedWith.length} member${nextSharedWith.length > 1 ? 's' : ''}`
            : 'Note created successfully'
        )
        window.dispatchEvent(new CustomEvent('erp-notes-update'))
        if (nextSharedWith.length > 0) {
          window.dispatchEvent(new CustomEvent('erp-notification-update'))
        }
        onNoteCreated(res.data)
        try { localStorage.removeItem(NOTE_MODAL_DRAFT_KEY) } catch {}
        setTitle('')
        setContent('')
        setIsPinned(false)
        setIsShared(false)
        setSharedWith([])
        onClose()
      } else {
        toast.error(res.error || 'Failed to create note')
      }
    } catch {
      toast.error('Network error creating note')
    } finally {
      setIsSubmitting(false)
    }
  }

  const isEmpty = !title.trim() && isNoteContentEmpty(content)

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleDismissKeepDraft()}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-[540px] p-5 gap-4 bg-card border-border shadow-2xl rounded-2xl select-none"
      >
        <DialogHeader className="p-0 pr-0 bg-transparent border-b border-border/50 pb-3">
          <DialogTitle className="text-base font-bold text-foreground flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="p-1 rounded-md bg-muted text-foreground">
                <StickyNote className="w-4 h-4" />
              </span>
              <span>Add Personal Note</span>
            </div>
            <div className="flex items-center gap-1">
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
                onClick={handleClose}
                title="Close"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </DialogTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Capture formatted thoughts, checklists, and clickable links — private by default, or share with teammates.
          </p>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Note Title */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
              <span>Title</span>
              <span className="text-[10px] text-muted-foreground font-normal">Optional</span>
            </Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Note title..."
              className="text-xs bg-background h-9 rounded-lg border-border focus-visible:ring-1 focus-visible:ring-foreground"
              autoFocus
            />
          </div>

          {/* Rich Note Content */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
              <span>Content</span>
              <span className="text-[10px] text-muted-foreground font-normal">Rich Text / Links / Checklists</span>
            </Label>
            <RichNoteEditor
              value={content}
              onChange={setContent}
              placeholder="Take a note... Paste or type a URL to auto-link."
              minHeight={130}
              maxHeight={240}
              onSubmitShortcut={() => handleSubmit()}
            />
          </div>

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
            <span className="text-[10px] text-muted-foreground hidden sm:inline">
              Ctrl+Enter to save
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClose}
                disabled={isSubmitting}
                className="text-xs h-8 rounded-lg cursor-pointer border-border"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting || isEmpty}
                className="text-xs h-8 font-medium rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer shadow-xs gap-1.5"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save Note</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
