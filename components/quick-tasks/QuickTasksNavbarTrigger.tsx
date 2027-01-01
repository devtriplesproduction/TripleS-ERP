'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import { CheckSquare } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

const QuickTasksPopoverPanel = dynamic(
  () => import('./QuickTasksPopoverPanel').then((mod) => mod.QuickTasksPopoverPanel),
  { ssr: false }
)
import {
  getQuickTasksBadgeCountAction,
  markQuickTasksSeenAction,
} from '@/lib/actions/quick-tasks'
import { createClient } from '@/lib/supabase/client'
import { dedupedAction } from '@/lib/utils/client-fetch-cache'
import type { AuthUser } from '@/lib/auth'

interface QuickTasksNavbarTriggerProps {
  user: AuthUser
}

export function QuickTasksNavbarTrigger({ user }: QuickTasksNavbarTriggerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [hasUnreadAssignment, setHasUnreadAssignment] = useState<boolean>(false)
  const isMountedRef = useRef(true)
  const lastBadgeFetchRef = useRef<number>(0)

  const loadBadgeState = useCallback(async (force = false) => {
    const now = Date.now()
    if (!force && now - lastBadgeFetchRef.current < 15000) {
      return // Throttled to max 1 check per 15s
    }
    lastBadgeFetchRef.current = now
    try {
      const res = await dedupedAction(
        `navbar:quick-tasks:badge:${user.id}`,
        20_000,
        () => getQuickTasksBadgeCountAction(),
        force
      )
      if (isMountedRef.current) {
        setHasUnreadAssignment(Boolean(res.hasUnreadAssignment))
      }
    } catch {
      // ignore
    }
  }, [user.id])

  useEffect(() => {
    isMountedRef.current = true
    loadBadgeState(false)

    // 1. Supabase Realtime subscription
    const supabase = createClient()
    const channel = supabase
      .channel('quick-tasks-badge-channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'quick_tasks' },
        () => {
          loadBadgeState(true)
        }
      )
      .subscribe()

    // 2. In-tab custom event
    const handleUpdate = () => {
      loadBadgeState(true)
    }
    window.addEventListener('erp-quick-tasks-update', handleUpdate)

    // 3. Cross-tab BroadcastChannel
    let bc: BroadcastChannel | null = null
    try {
      bc = new BroadcastChannel('erp-notifications-channel')
      bc.onmessage = (msg) => {
        if (
          msg.data?.type === 'QUICK_TASK_CREATED' ||
          msg.data?.type === 'QUICK_TASK_UPDATED' ||
          msg.data?.type === 'QUICK_TASK_SEEN'
        ) {
          loadBadgeState(true)
        }
      }
    } catch {}

    return () => {
      isMountedRef.current = false
      supabase.removeChannel(channel)
      window.removeEventListener('erp-quick-tasks-update', handleUpdate)
      if (bc) bc.close()
    }
  }, [loadBadgeState])

  const handleOpenChange = async (open: boolean) => {
    setIsOpen(open)
    if (open && hasUnreadAssignment) {
      // Optimistically remove the red dot immediately upon opening
      setHasUnreadAssignment(false)

      // Persist seen state ONLY if there was an unread assignment
      try {
        await markQuickTasksSeenAction()
        window.dispatchEvent(new CustomEvent('erp-quick-tasks-update'))
        try {
          const bc = new BroadcastChannel('erp-notifications-channel')
          bc.postMessage({ type: 'QUICK_TASK_SEEN' })
          bc.close()
        } catch {}
      } catch (err) {
        console.error('[QuickTasksNavbarTrigger] Error marking tasks as seen:', err)
      }
    }
  }

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        className="relative w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent data-[state=open]:bg-accent data-[state=open]:text-foreground transition-colors outline-none cursor-pointer group shrink-0"
        aria-label={`Quick Tasks${hasUnreadAssignment ? ' (New task assignment)' : ''}`}
        title="Quick Tasks"
      >
        <CheckSquare className="h-4.5 w-4.5 sm:h-5 sm:w-5 transition-transform group-hover:scale-105" />

        {/* Small red circular indicator for unread task assignment */}
        {hasUnreadAssignment && (
          <span
            data-testid="quick-tasks-unread-dot"
            className="absolute top-1.5 right-1.5 z-10 flex h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-background animate-in zoom-in-50 duration-200 pointer-events-none"
            aria-hidden="true"
          />
        )}
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[calc(100vw-1.5rem)] sm:w-[440px] max-w-[440px] p-0 shadow-2xl glass-popover rounded-2xl overflow-hidden"
      >
        {isOpen && <QuickTasksPopoverPanel onClose={() => setIsOpen(false)} user={user} />}
      </PopoverContent>
    </Popover>
  )
}
