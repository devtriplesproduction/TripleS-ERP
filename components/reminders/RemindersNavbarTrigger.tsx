'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import { AlarmClock } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

const RemindersPopoverPanel = dynamic(
  () => import('./RemindersPopoverPanel').then((mod) => mod.RemindersPopoverPanel),
  { ssr: false }
)

const ReminderTriggerPopup = dynamic(
  () => import('./ReminderTriggerPopup').then((mod) => mod.ReminderTriggerPopup),
  { ssr: false }
)
import {
  acknowledgeReminderAction,
  getRemindersBadgeAndDueAction,
  snoozeReminderAction,
  updateReminderAction,
} from '@/lib/actions/reminders'
import { createClient } from '@/lib/supabase/client'
import { dedupedAction } from '@/lib/utils/client-fetch-cache'
import type { AuthUser } from '@/lib/auth'
import type { Reminder, RemindersBadgeState } from '@/types/reminders'
import { toast } from 'sonner'

interface RemindersNavbarTriggerProps {
  user: AuthUser
}

const POLL_INTERVAL_MS = 45_000

export function RemindersNavbarTrigger({ user }: RemindersNavbarTriggerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [badge, setBadge] = useState<RemindersBadgeState>({
    activeCount: 0,
    dueCount: 0,
    hasActiveDot: false,
    hasDueReminder: false,
  })
  const [dueReminders, setDueReminders] = useState<Reminder[]>([])
  const [isPopupOpen, setIsPopupOpen] = useState(false)

  const isMountedRef = useRef(true)
  const lastCheckAtRef = useRef(0)
  // Tracks `${id}:${next_trigger_at}` dismissed via dialog X so it doesn't loop immediately
  const dismissedOccurrencesRef = useRef<Set<string>>(new Set())

  const checkReminders = useCallback(async (force = false) => {
    const now = Date.now()
    if (!force && now - lastCheckAtRef.current < 2_000) return
    lastCheckAtRef.current = now
    try {
      const res = await dedupedAction(
        `navbar:reminders:badge:${user.id}`,
        20_000,
        () => getRemindersBadgeAndDueAction(),
        force
      )
      if (!isMountedRef.current || !res.success || !res.data) return

      setBadge(res.data.badge)
      const due = res.data.dueReminders || []
      setDueReminders(due)

      const unacknowledgedDue = due.filter(
        (r) => !dismissedOccurrencesRef.current.has(`${r.id}:${r.next_trigger_at}`)
      )

      if (unacknowledgedDue.length > 0) {
        setIsPopupOpen(true)
      }
    } catch {
      // Ignore transient network errors during background polling
    }
  }, [])

  useEffect(() => {
    isMountedRef.current = true
    checkReminders(false)

    const intervalId = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        checkReminders(true)
      }
    }, POLL_INTERVAL_MS)

    const supabase = createClient()
    const channel = supabase
      .channel(`reminders-user-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'reminders',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          checkReminders(true)
        }
      )
      .subscribe()

    const handleUpdate = () => {
      checkReminders(true)
    }
    const handleFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        checkReminders()
      }
    }
    window.addEventListener('erp-reminders-update', handleUpdate)
    window.addEventListener('focus', handleFocus)

    let bc: BroadcastChannel | null = null
    try {
      bc = new BroadcastChannel('erp-notifications-channel')
      bc.onmessage = (msg) => {
        if (msg.data?.type === 'REMINDER_UPDATED') {
          checkReminders()
        }
      }
    } catch {}

    return () => {
      isMountedRef.current = false
      clearInterval(intervalId)
      supabase.removeChannel(channel)
      window.removeEventListener('erp-reminders-update', handleUpdate)
      window.removeEventListener('focus', handleFocus)
      if (bc) bc.close()
    }
  }, [checkReminders, user.id])

  const broadcastChange = () => {
    window.dispatchEvent(new CustomEvent('erp-reminders-update'))
    try {
      const bc = new BroadcastChannel('erp-notifications-channel')
      bc.postMessage({ type: 'REMINDER_UPDATED' })
      bc.close()
    } catch {}
  }

  const handleAcknowledge = async (reminder: Reminder) => {
    const res = await acknowledgeReminderAction(reminder.id)
    if (res.success && res.data) {
      const isDone = res.data.status === 'Completed'
      toast.success(
        isDone
          ? 'Reminder completed'
          : `Next reminder scheduled in ${reminder.interval_minutes} min`
      )
      setDueReminders((prev) => {
        const remaining = prev.filter((r) => r.id !== reminder.id)
        if (remaining.length === 0) setIsPopupOpen(false)
        return remaining
      })
      broadcastChange()
    } else {
      toast.error(res.error || 'Failed to update reminder')
    }
  }

  const handleSnooze = async (reminder: Reminder, minutes: number) => {
    const res = await snoozeReminderAction(reminder.id, minutes)
    if (res.success) {
      toast.success(`Snoozed for ${minutes} minutes`)
      setDueReminders((prev) => {
        const remaining = prev.filter((r) => r.id !== reminder.id)
        if (remaining.length === 0) setIsPopupOpen(false)
        return remaining
      })
      broadcastChange()
    } else {
      toast.error(res.error || 'Failed to snooze reminder')
    }
  }

  const handleCompleteAll = async (reminder: Reminder) => {
    const res = await updateReminderAction(reminder.id, { status: 'Completed' })
    if (res.success) {
      toast.success('Reminder marked completed')
      setDueReminders((prev) => {
        const remaining = prev.filter((r) => r.id !== reminder.id)
        if (remaining.length === 0) setIsPopupOpen(false)
        return remaining
      })
      broadcastChange()
    } else {
      toast.error(res.error || 'Failed to complete reminder')
    }
  }

  const handlePopupClose = () => {
    dueReminders.forEach((r) => {
      dismissedOccurrencesRef.current.add(`${r.id}:${r.next_trigger_at}`)
    })
    setIsPopupOpen(false)
  }

  const activePopupReminders = dueReminders.filter(
    (r) => !dismissedOccurrencesRef.current.has(`${r.id}:${r.next_trigger_at}`)
  )

  return (
    <>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger
          className="relative w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent data-[state=open]:bg-accent data-[state=open]:text-foreground transition-colors outline-none cursor-pointer group shrink-0"
          aria-label={`Reminders${badge.hasDueReminder ? ' (Reminder due)' : badge.hasActiveDot ? ` (${badge.activeCount} active)` : ''}`}
          title="Set Reminders"
        >
          <AlarmClock className="h-4.5 w-4.5 sm:h-5 sm:w-5 transition-transform group-hover:scale-105" />

          {/* Small dot indicator on reminders icon */}
          {(badge.hasDueReminder || badge.hasActiveDot) && (
            <span
              data-testid="reminders-status-dot"
              className={`absolute top-1.5 right-1.5 z-10 flex h-2.5 w-2.5 rounded-full ring-2 ring-background pointer-events-none ${
                badge.hasDueReminder
                  ? 'bg-red-500 animate-pulse'
                  : 'bg-amber-500'
              }`}
              aria-hidden="true"
            />
          )}
        </PopoverTrigger>

        <PopoverContent
          align="end"
          sideOffset={8}
          className="w-[calc(100vw-1rem)] sm:w-[440px] max-w-[440px] max-h-[75dvh] sm:max-h-none overflow-y-auto p-0 shadow-2xl glass-popover rounded-2xl overflow-x-hidden"
        >
          {isOpen && <RemindersPopoverPanel onClose={() => setIsOpen(false)} userId={user.id} />}
        </PopoverContent>
      </Popover>

      {/* ERP Window Popup when a reminder triggers */}
      {isPopupOpen && activePopupReminders.length > 0 && (
        <ReminderTriggerPopup
          dueReminders={activePopupReminders}
          isOpen={true}
          onClose={handlePopupClose}
          onAcknowledge={handleAcknowledge}
          onSnooze={handleSnooze}
          onCompleteAll={handleCompleteAll}
        />
      )}
    </>
  )
}
