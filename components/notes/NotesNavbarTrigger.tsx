'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import { Lightbulb } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  getUnreadSharedNotesCountAction,
  markSharedNoteNotificationsReadAction,
} from '@/lib/actions/notes'
import { createClient } from '@/lib/supabase/client'
import { dedupedAction } from '@/lib/utils/client-fetch-cache'

const NotesPopoverPanel = dynamic(
  () => import('./NotesPopoverPanel').then((mod) => mod.NotesPopoverPanel),
  { ssr: false }
)

interface NotesNavbarTriggerProps {
  userId?: string
}

const POLL_INTERVAL_MS = 60_000

function getSeenStorageKey(userId: string) {
  return `erp_notes_shared_seen_${userId}`
}

function readSeenAt(userId: string): string | null {
  if (typeof window === 'undefined') return null
  try {
    return localStorage.getItem(getSeenStorageKey(userId))
  } catch {
    return null
  }
}

function writeSeenAt(userId: string, iso: string) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(getSeenStorageKey(userId), iso)
  } catch {}
}

export function NotesNavbarTrigger({ userId }: NotesNavbarTriggerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [hasUnreadDot, setHasUnreadDot] = useState(false)
  const latestSharedAtRef = useRef<string | null>(null)
  const isMountedRef = useRef(true)

  const refreshUnreadCount = useCallback(async (force = false) => {
    if (!userId) return
    try {
      const res = await dedupedAction(
        `navbar:notes:unread:${userId}`,
        20_000,
        () => getUnreadSharedNotesCountAction(),
        force
      )
      if (!isMountedRef.current || !res.success || !res.data) return

      const { unreadCount, latestSharedAt } = res.data
      latestSharedAtRef.current = latestSharedAt

      if (unreadCount > 0) {
        setHasUnreadDot(true)
        return
      }

      if (latestSharedAt) {
        const seenAt = readSeenAt(userId)
        const latestMs = new Date(latestSharedAt).getTime()
        const seenMs = seenAt ? new Date(seenAt).getTime() : 0
        setHasUnreadDot(latestMs > seenMs)
      } else {
        setHasUnreadDot(false)
      }
    } catch {
      // Ignore transient errors
    }
  }, [userId])

  useEffect(() => {
    isMountedRef.current = true
    if (!userId) return

    refreshUnreadCount(false)

    const intervalId = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        refreshUnreadCount(true)
      }
    }, POLL_INTERVAL_MS)

    const supabase = createClient()
    const channel = supabase
      .channel(`notes-share-dot-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          refreshUnreadCount(true)
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'personal_notes',
        },
        () => {
          refreshUnreadCount(true)
        }
      )
      .subscribe()

    const handleRefresh = () => refreshUnreadCount()
    window.addEventListener('erp-notes-update', handleRefresh)
    window.addEventListener('erp-notification-update', handleRefresh)
    window.addEventListener('focus', handleRefresh)

    let bc: BroadcastChannel | null = null
    try {
      bc = new BroadcastChannel('erp-notifications-channel')
      bc.onmessage = () => refreshUnreadCount()
    } catch {}

    return () => {
      isMountedRef.current = false
      clearInterval(intervalId)
      supabase.removeChannel(channel)
      window.removeEventListener('erp-notes-update', handleRefresh)
      window.removeEventListener('erp-notification-update', handleRefresh)
      window.removeEventListener('focus', handleRefresh)
      if (bc) bc.close()
    }
  }, [userId, refreshUnreadCount])

  const handleOpenChange = (nextOpen: boolean) => {
    setIsOpen(nextOpen)
    if (nextOpen && userId) {
      const seenIso = latestSharedAtRef.current || new Date().toISOString()
      writeSeenAt(userId, seenIso)
      if (hasUnreadDot) {
        setHasUnreadDot(false)
        markSharedNoteNotificationsReadAction()
          .then(() => {
            window.dispatchEvent(new CustomEvent('erp-notification-update'))
          })
          .catch(() => {})
      }
    }
  }

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        className="relative w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent data-[state=open]:bg-accent data-[state=open]:text-foreground transition-colors outline-none cursor-pointer group shrink-0"
        aria-label={hasUnreadDot ? 'Personal Notes (New shared note)' : 'Personal Notes'}
        title={hasUnreadDot ? 'Personal Notes (New shared note)' : 'Personal Notes'}
      >
        <Lightbulb className="h-4.5 w-4.5 sm:h-5 sm:w-5 transition-transform group-hover:scale-105" />

        {hasUnreadDot && (
          <span
            data-testid="notes-shared-dot"
            className="absolute top-1.5 right-1.5 z-10 flex h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-background animate-pulse pointer-events-none"
            aria-hidden="true"
          />
        )}
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[calc(100vw-1.5rem)] sm:w-[420px] max-w-[420px] p-0 shadow-2xl glass-popover rounded-2xl overflow-hidden"
      >
        {isOpen && <NotesPopoverPanel onClose={() => setIsOpen(false)} userId={userId} />}
      </PopoverContent>
    </Popover>
  )
}
