'use client'

import React, { useMemo } from 'react'
import {
  Pencil,
  Trash2,
  Pin,
  Archive,
} from 'lucide-react'
import type { PersonalNote } from '@/types/notes'
import { formatNoteHtmlForDisplay, isNoteContentEmpty } from '@/lib/notes/rich-text'
import dayjs from 'dayjs'

interface NoteCardProps {
  note: PersonalNote
  onStartEdit: () => void
  onTogglePin: (e: React.MouseEvent) => void
  onArchive?: (e: React.MouseEvent) => void
  onDelete: (e: React.MouseEvent) => void
  viewMode?: 'grid' | 'list'
}

export function NoteCard({
  note,
  onStartEdit,
  onTogglePin,
  onArchive,
  onDelete,
  viewMode = 'grid',
}: NoteCardProps) {
  const hasContent = !isNoteContentEmpty(note.content || '')
  const displayHtml = useMemo(
    () => (hasContent ? formatNoteHtmlForDisplay(note.content || '') : ''),
    [note.content, hasContent]
  )

  const handleCardClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a')) {
      return
    }
    onStartEdit()
  }

  return (
    <div
      onClick={handleCardClick}
      className={`group relative p-3 rounded-xl border border-border/70 hover:border-foreground/30 bg-card hover:bg-muted/30 transition-all cursor-pointer shadow-xs hover:shadow-sm flex flex-col justify-between ${
        viewMode === 'list' ? 'w-full' : 'min-h-[100px]'
      }`}
    >
      <div>
        {/* Header: Title & Pin action */}
        <div className="flex items-start justify-between gap-2">
          <h5 className="font-semibold text-xs sm:text-sm text-foreground line-clamp-1 leading-snug">
            {note.title || 'Untitled Note'}
          </h5>
          <button
            type="button"
            onClick={onTogglePin}
            title={note.is_pinned ? 'Unpin note' : 'Pin note'}
            className={`p-1 rounded-md transition-opacity cursor-pointer shrink-0 ${
              note.is_pinned
                ? 'text-foreground opacity-100'
                : 'text-muted-foreground opacity-60 group-hover:opacity-100 hover:text-foreground'
            }`}
          >
            <Pin className={`w-3.5 h-3.5 ${note.is_pinned ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Rich Note Body */}
        {hasContent && (
          <div
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('a')) {
                e.stopPropagation()
              }
            }}
            className="note-rich-content text-[11px] sm:text-xs text-muted-foreground line-clamp-4 mt-1 leading-relaxed font-normal overflow-hidden"
            dangerouslySetInnerHTML={{ __html: displayHtml }}
          />
        )}
      </div>

      {/* Footer: Date on left, Pencil/Archive/Delete on right */}
      <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-border/40 text-[10px] text-muted-foreground">
        <span>{dayjs(note.updated_at).format('MMM D')}</span>

        <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
          {/* Edit (Pencil) Icon */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onStartEdit()
            }}
            title="Edit note"
            className="p-1 rounded hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          {/* Optional Archive button */}
          {onArchive && (
            <button
              type="button"
              onClick={onArchive}
              title="Archive note"
              className="p-1 rounded hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Delete button */}
          <button
            type="button"
            onClick={onDelete}
            title="Delete note"
            className="p-1 rounded hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}
