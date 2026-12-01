'use client'

import React from 'react'
import { AlarmClock, Calendar, CheckCircle2, Clock, Pencil, Repeat, Trash2 } from 'lucide-react'
import type { Reminder } from '@/types/reminders'
import { formatDateReadable } from '@/lib/utils/date'
import { formatTime12h } from './DateTimePicker24h'

interface ReminderCardProps {
  reminder: Reminder
  onToggleComplete: (reminder: Reminder) => void
  onEdit: (reminder: Reminder) => void
  onDelete: (reminder: Reminder) => void
}

function formatIntervalLabel(minutes: number): string {
  if (minutes < 60) return `${minutes}m`
  if (minutes % 1440 === 0) {
    const days = minutes / 1440
    return `${days}d`
  }
  if (minutes % 60 === 0) {
    return `${minutes / 60}h`
  }
  return `${minutes}m`
}

export function ReminderCard({
  reminder,
  onToggleComplete,
  onEdit,
  onDelete,
}: ReminderCardProps) {
  const isCompleted = reminder.status === 'Completed' || reminder.status === 'Dismissed'
  const isDue =
    reminder.status === 'Active' &&
    new Date(reminder.next_trigger_at).getTime() <= Date.now()

  return (
    <div
      className={`group relative rounded-xl border p-3 transition-all ${
        isDue
          ? 'border-red-500/40 bg-red-500/[0.04] shadow-xs'
          : isCompleted
          ? 'border-border/50 bg-muted/30 opacity-75'
          : 'border-border/80 bg-card hover:border-foreground/25 hover:shadow-xs'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={() => onToggleComplete(reminder)}
          title={isCompleted ? 'Mark active' : 'Mark completed'}
          className={`mt-0.5 shrink-0 rounded-full p-0.5 transition-colors cursor-pointer ${
            isCompleted
              ? 'text-emerald-600 hover:text-emerald-700'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p
              className={`text-xs font-medium leading-relaxed break-words ${
                isCompleted ? 'line-through text-muted-foreground' : 'text-foreground'
              }`}
            >
              {reminder.subject}
            </p>

            <div className="flex items-center gap-0.5 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={() => onEdit(reminder)}
                title="Edit reminder"
                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(reminder)}
                title="Delete reminder"
                className="p-1 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[10px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-muted/70 text-foreground/80 font-medium">
              <Calendar className="w-3 h-3 text-muted-foreground" />
              {formatDateReadable(reminder.remind_date)}
            </span>

            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-muted/70 text-foreground/80 font-medium">
              <Clock className="w-3 h-3 text-muted-foreground" />
              {formatTime12h(reminder.remind_time)}
            </span>

            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-muted/70 text-foreground/80 font-medium">
              <Repeat className="w-3 h-3 text-muted-foreground" />
              {reminder.triggered_count}/{reminder.total_count}x
              {reminder.total_count > 1 && (
                <span className="text-muted-foreground">
                  · every {formatIntervalLabel(reminder.interval_minutes)}
                </span>
              )}
            </span>

            {isDue && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-red-500/15 text-red-600 dark:text-red-400 font-semibold">
                <AlarmClock className="w-3 h-3" />
                Due now
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
