'use client'

import React from 'react'
import { Share2 } from 'lucide-react'
import { AssigneeSelector } from '@/components/common/AssigneeSelector'
import type { AssignableEmployee } from '@/lib/actions/team'

interface NoteShareToggleProps {
  isShared: boolean
  onToggleShare: (checked: boolean) => void
  selectedUserIds: string[]
  onChangeUsers: (ids: string[]) => void
  members: AssignableEmployee[]
  isLoadingMembers?: boolean
  compact?: boolean
  disabled?: boolean
}

export function NoteShareToggle({
  isShared,
  onToggleShare,
  selectedUserIds,
  onChangeUsers,
  members,
  isLoadingMembers = false,
  compact = false,
  disabled = false,
}: NoteShareToggleProps) {
  return (
    <div className="rounded-lg border border-border/70 bg-muted/20 p-2 space-y-2">
      <label className="flex items-center justify-between gap-2 cursor-pointer">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-foreground">
          <Share2 className="w-3 h-3 text-muted-foreground" />
          <span>Share notes</span>
        </span>
        <input
          type="checkbox"
          checked={isShared}
          disabled={disabled}
          onChange={(e) => {
            const checked = e.target.checked
            onToggleShare(checked)
            if (!checked) {
              onChangeUsers([])
            }
          }}
          className="h-3.5 w-3.5 rounded border-border accent-foreground cursor-pointer"
        />
      </label>

      {isShared && (
        <div className="pt-1 border-t border-border/40">
          <AssigneeSelector
            employees={members}
            selectedAssignees={selectedUserIds}
            onChange={onChangeUsers}
            isLoading={isLoadingMembers}
            compact={compact}
            disabled={disabled}
            popoverAlign="start"
            label="Share notes with"
            placeholder="Select team members..."
            searchPlaceholder="Search team members..."
            emptyMessage="No team members found."
          />
        </div>
      )}
    </div>
  )
}
