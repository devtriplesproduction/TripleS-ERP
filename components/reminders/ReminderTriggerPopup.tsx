'use client'

import React, { useState } from 'react'
import { AlarmClock, Calendar, Check, CheckCheck, ChevronDown, Clock, Loader2, Repeat } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import type { Reminder } from '@/types/reminders'
import { formatDateReadable } from '@/lib/utils/date'
import { formatTime12h } from './DateTimePicker24h'

interface ReminderTriggerPopupProps {
  dueReminders: Reminder[]
  isOpen: boolean
  onClose: () => void
  onAcknowledge: (reminder: Reminder) => Promise<void>
  onSnooze: (reminder: Reminder, minutes: number) => Promise<void>
  onCompleteAll: (reminder: Reminder) => Promise<void>
}

const SNOOZE_OPTIONS = [
  { minutes: 5, label: '5 min', short: '5m' },
  { minutes: 10, label: '10 min', short: '10m' },
  { minutes: 15, label: '15 min', short: '15m' },
  { minutes: 30, label: '30 min', short: '30m' },
  { minutes: 60, label: '1 hour', short: '1h' },
] as const

export function ReminderTriggerPopup({
  dueReminders,
  isOpen,
  onClose,
  onAcknowledge,
  onSnooze,
  onCompleteAll,
}: ReminderTriggerPopupProps) {
  const [isBusy, setIsBusy] = useState(false)
  const [snoozeMinutes, setSnoozeMinutes] = useState<number>(5)

  const current = dueReminders[0]
  if (!current) return null

  const selectedSnooze =
    SNOOZE_OPTIONS.find((opt) => opt.minutes === snoozeMinutes) ?? SNOOZE_OPTIONS[0]

  const occurrenceNumber = Math.min(current.triggered_count + 1, current.total_count)
  const isFinalOccurrence = occurrenceNumber >= current.total_count

  const handleAction = async (fn: () => Promise<void>) => {
    setIsBusy(true)
    try {
      await fn()
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isBusy) {
          onClose()
        }
      }}
    >
      <DialogContent
        className="sm:max-w-[420px] rounded-2xl border border-border/80 shadow-2xl max-sm:top-1/2 max-sm:bottom-auto max-sm:left-1/2 max-sm:right-auto max-sm:w-[calc(100vw-1.5rem)] max-sm:max-w-[420px] max-sm:-translate-x-1/2 max-sm:-translate-y-1/2 max-sm:[translate:-50%_-50%] max-sm:rounded-2xl max-sm:p-4 max-sm:gap-3"
        data-testid="reminder-trigger-popup"
      >
        <DialogHeader className="space-y-2 sm:space-y-3 text-left">
          <div className="flex items-center justify-between gap-2 pr-8">
            <div className="inline-flex items-center gap-2">
              <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-xl bg-red-500/15 text-red-600 dark:text-red-400 ring-1 ring-red-500/30">
                <AlarmClock className="h-3.5 w-3.5 sm:h-4 sm:w-4 animate-bounce" />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                Reminder Triggered
              </span>
            </div>

            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-foreground shrink-0">
              <Repeat className="h-3 w-3" />
              {occurrenceNumber} of {current.total_count}
            </span>
          </div>

          <DialogTitle className="text-base sm:text-lg font-semibold leading-snug text-foreground break-words">
            {current.subject}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Scheduled reminder notification
          </DialogDescription>
        </DialogHeader>

        {/* Details Body */}
        <div className="space-y-3 sm:space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/60 text-foreground font-medium">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
              {formatDateReadable(current.remind_date)}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/60 text-foreground font-medium">
              <Clock className="w-3.5 h-3.5 text-muted-foreground" />
              {formatTime12h(current.remind_time)}
            </span>
            {dueReminders.length > 1 && (
              <span className="ml-auto text-[11px] font-medium text-amber-600 dark:text-amber-400">
                +{dueReminders.length - 1} more due
              </span>
            )}
          </div>

          {!isFinalOccurrence && (
            <p className="text-xs text-muted-foreground leading-relaxed">
              Clicking <strong className="text-foreground">Got it</strong> will schedule reminder{' '}
              <strong className="text-foreground">
                {occurrenceNumber + 1} of {current.total_count}
              </strong>{' '}
              in {current.interval_minutes} minute{current.interval_minutes === 1 ? '' : 's'}.
            </p>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-center gap-2 pt-3 border-t border-border/50">
            <div className="inline-flex items-center h-11 sm:h-9 w-full sm:w-auto rounded-xl sm:rounded-lg border border-border bg-background overflow-hidden">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleAction(() => onSnooze(current, snoozeMinutes))}
                className="flex-1 sm:flex-initial h-full px-3 text-xs font-medium text-foreground hover:bg-muted/70 transition-colors cursor-pointer disabled:opacity-50"
              >
                Snooze {selectedSnooze.short}
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  type="button"
                  disabled={isBusy}
                  aria-label="Select snooze duration"
                  className="h-full px-2.5 sm:px-2 border-l border-border text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center outline-none"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="min-w-[130px] rounded-xl p-1">
                  {SNOOZE_OPTIONS.map((option) => (
                    <DropdownMenuItem
                      key={option.minutes}
                      onClick={() => setSnoozeMinutes(option.minutes)}
                      className="flex items-center justify-between text-xs rounded-lg cursor-pointer"
                    >
                      <span>{option.label}</span>
                      {snoozeMinutes === option.minutes && (
                        <Check className="w-3.5 h-3.5 text-foreground" />
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {!isFinalOccurrence && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => handleAction(() => onCompleteAll(current))}
                className="col-span-2 sm:col-span-1 order-last sm:order-none h-10 sm:h-9 w-full sm:w-auto px-3 text-xs rounded-xl sm:rounded-lg cursor-pointer gap-1.5"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Stop & Complete</span>
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              disabled={isBusy}
              onClick={() => handleAction(() => onAcknowledge(current))}
              className="h-11 sm:h-9 w-full sm:w-auto px-4 text-xs font-semibold rounded-xl sm:rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer gap-1.5"
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Updating...</span>
                </>
              ) : (
                <span>{isFinalOccurrence ? 'Got it (Done)' : 'Got it'}</span>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
