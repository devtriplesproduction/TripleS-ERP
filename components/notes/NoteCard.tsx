'use client'

import React, { useMemo } from 'react'
import {
  Pencil,
  Trash2,
  Pin,
  Archive,
  Users,
  Eye,
  LogOut,
} from 'lucide-react'
import type { PersonalNote } from '@/types/notes'
import { formatNoteHtmlForDisplay, isNoteContentEmpty } from '@/lib/notes/rich-text'
import dayjs from 'dayjs'

interface NoteCardProps {
  note: PersonalNote
  currentUserId?: string
  onStartEdit: () => void
  onTogglePin: (e: React.MouseEvent) => void
  onArchive?: (e: React.MouseEvent) => void
  onDelete: (e: React.MouseEvent) => void
  onLeaveShared?: (e: React.MouseEvent) => void
  viewMode?: 'grid' | 'list'
}

export function NoteCard({
  note,
  currentUserId,
  onStartEdit,
  onTogglePin,
  onArchive,
  onDelete,
  onLeaveShared,
  viewMode = 'grid',
}: NoteCardProps) {
  const isOwner = !currentUserId || note.user_id === currentUserId
  const sharedCount = Array.isArray(note.shared_with) ? note.shared_with.length : 0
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
          {isOwner && (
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
          )}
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

        {/* Sharing Badge */}
        {(!isOwner || sharedCount > 0) && (
          <div className="mt-2 flex items-center gap-1.5 flex-wrap">
            {!isOwner ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                <Users className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate max-w-[160px]">
                  Shared by {note.owner_name || 'Team Member'}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-muted/70 text-muted-foreground border border-border/60">
                <Users className="w-2.5 h-2.5 shrink-0" />
                <span>Shared with {sharedCount}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer: Date on left, actions on right */}
      <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-border/40 text-[10px] text-muted-foreground">
        <span>{dayjs(note.updated_at).format('MMM D')}</span>

        <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
          {isOwner ? (
            <>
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
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onStartEdit()
                }}
                title="View shared note"
                className="p-1 rounded hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
              {onLeaveShared && (
                <button
                  type="button"
                  onClick={onLeaveShared}
                  title="Remove from my view"
                  className="p-1 rounded hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
