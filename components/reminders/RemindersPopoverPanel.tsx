'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  AlarmClock,
  Loader2,
  Minus,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getTodayIST } from '@/lib/utils/date'
import type { Reminder, ReminderStatus } from '@/types/reminders'
import {
  createReminderAction,
  deleteReminderAction,
  getRemindersAction,
  updateReminderAction,
} from '@/lib/actions/reminders'
import { ReminderCard } from './ReminderCard'
import { DateTimeTrigger, DateTimeInlinePanel } from './DateTimePicker24h'
import { toast } from 'sonner'

interface RemindersPopoverPanelProps {
  onClose: () => void
  userId?: string
}

function getDefaultISTTime(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date())
    const hour = parts.find((p) => p.type === 'hour')?.value || '09'
    const minute = parts.find((p) => p.type === 'minute')?.value || '00'
    return `${hour}:${minute}`
  } catch {
    return '09:00'
  }
}

function notifyRemindersChanged() {
  window.dispatchEvent(new CustomEvent('erp-reminders-update'))
  try {
    const bc = new BroadcastChannel('erp-notifications-channel')
    bc.postMessage({ type: 'REMINDER_UPDATED' })
    bc.close()
  } catch {}
}

const cachedRemindersByUser = new Map<string, Reminder[]>()

function getRemindersCacheKey(userId?: string): string {
  return userId || 'anon'
}

function readCachedReminders(userId?: string): Reminder[] | null {
  const key = getRemindersCacheKey(userId)
  const mem = cachedRemindersByUser.get(key)
  if (mem) return mem
  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem(`erp_cached_reminders_${key}`)
      if (stored) {
        const parsed = JSON.parse(stored) as Reminder[]
        cachedRemindersByUser.set(key, parsed)
        return parsed
      }
    } catch {}
  }
  return null
}

function writeCachedReminders(userId: string | undefined, next: Reminder[]) {
  const key = getRemindersCacheKey(userId)
  cachedRemindersByUser.set(key, next)
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(`erp_cached_reminders_${key}`, JSON.stringify(next))
    } catch {}
  }
}

export function RemindersPopoverPanel({ onClose, userId }: RemindersPopoverPanelProps) {
  const [reminders, setReminders] = useState<Reminder[]>(() => readCachedReminders(userId) || [])
  const [isLoading, setIsLoading] = useState(() => !readCachedReminders(userId))
  const [loadError, setLoadError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'Active' | 'Completed' | 'All'>('Active')
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  // Inline create / edit state
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingReminder, setEditingReminder] = useState<Reminder | null>(null)
  const [subject, setSubject] = useState('')
  const [remindDate, setRemindDate] = useState<string>(() => getTodayIST())
  const [remindTime, setRemindTime] = useState<string>(() => getDefaultISTTime())
  const [totalCount, setTotalCount] = useState<number>(1)
  const [intervalMinutes, setIntervalMinutes] = useState<number>(5)
  const [isDateTimeOpen, setIsDateTimeOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const subjectInputRef = useRef<HTMLInputElement>(null)

  const loadReminders = useCallback(async (silent = false) => {
    if (!silent && !readCachedReminders(userId)) {
      setIsLoading(true)
    }
    setLoadError(null)
    try {
      const res = await getRemindersAction()
      if (res.success && res.data) {
        setReminders(res.data)
        writeCachedReminders(userId, res.data)
      } else {
        const msg = res.error || 'Failed to load reminders'
        setLoadError(msg)
        toast.error(msg)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load reminders'
      setLoadError(msg)
      toast.error(msg)
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    loadReminders(Boolean(readCachedReminders(userId)))
    const handleUpdate = () => loadReminders(true)
    window.addEventListener('erp-reminders-update', handleUpdate)
    return () => window.removeEventListener('erp-reminders-update', handleUpdate)
  }, [loadReminders, userId])

  useEffect(() => {
    if (isSearchOpen && searchInputRef.current) {
      searchInputRef.current.focus()
    }
  }, [isSearchOpen])

  useEffect(() => {
    if (isFormOpen && subjectInputRef.current) {
      subjectInputRef.current.focus()
    }
  }, [isFormOpen])

  const resetForm = () => {
    setEditingReminder(null)
    setSubject('')
    setRemindDate(getTodayIST())
    setRemindTime(getDefaultISTTime())
    setTotalCount(1)
    setIntervalMinutes(5)
    setIsDateTimeOpen(false)
    setIsFormOpen(false)
  }

  const openNewForm = () => {
    setEditingReminder(null)
    setSubject('')
    setRemindDate(getTodayIST())
    setRemindTime(getDefaultISTTime())
    setTotalCount(1)
    setIntervalMinutes(5)
    setIsFormOpen(true)
  }

  const openEditForm = (reminder: Reminder) => {
    setEditingReminder(reminder)
    setSubject(reminder.subject)
    setRemindDate(reminder.remind_date)
    setRemindTime(reminder.remind_time || '09:00')
    setTotalCount(reminder.total_count)
    setIntervalMinutes(reminder.interval_minutes || 5)
    setIsFormOpen(true)
  }

  const handleSave = async () => {
    const trimmed = subject.trim()
    if (!trimmed) {
      toast.error('Please enter a reminder subject')
      return
    }
    if (!remindDate) {
      toast.error('Please select a reminder date')
      return
    }

    setIsSubmitting(true)
    try {
      if (editingReminder) {
        const res = await updateReminderAction(editingReminder.id, {
          subject: trimmed,
          remind_date: remindDate,
          remind_time: remindTime,
          total_count: totalCount,
          interval_minutes: intervalMinutes,
        })
        if (res.success && res.data) {
          toast.success('Reminder updated')
          setReminders((prev) => {
            const next = prev.map((r) => (r.id === res.data!.id ? res.data! : r))
            writeCachedReminders(userId, next)
            return next
          })
          resetForm()
          notifyRemindersChanged()
        } else {
          toast.error(res.error || 'Failed to update reminder')
        }
      } else {
        const res = await createReminderAction({
          subject: trimmed,
          remind_date: remindDate,
          remind_time: remindTime,
          total_count: totalCount,
          interval_minutes: intervalMinutes,
        })
        if (res.success && res.data) {
          toast.success('Reminder set')
          setReminders((prev) => {
            const next = [res.data!, ...prev]
            writeCachedReminders(userId, next)
            return next
          })
          resetForm()
          notifyRemindersChanged()
        } else {
          toast.error(res.error || 'Failed to create reminder')
        }
      }
    } catch {
      toast.error('Network error saving reminder')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleComplete = async (reminder: Reminder) => {
    const nextStatus: ReminderStatus = reminder.status === 'Completed' ? 'Active' : 'Completed'
    setReminders((prev) => {
      const next = prev.map((r) => (r.id === reminder.id ? { ...r, status: nextStatus } : r))
      writeCachedReminders(userId, next)
      return next
    })
    const res = await updateReminderAction(reminder.id, { status: nextStatus })
    if (res.success && res.data) {
      toast.success(nextStatus === 'Completed' ? 'Reminder completed' : 'Reminder reactivated')
      notifyRemindersChanged()
    } else {
      toast.error(res.error || 'Failed to update reminder')
      loadReminders(true)
    }
  }

  const handleDelete = async (reminder: Reminder) => {
    setReminders((prev) => {
      const next = prev.filter((r) => r.id !== reminder.id)
      writeCachedReminders(userId, next)
      return next
    })
    const res = await deleteReminderAction(reminder.id)
    if (res.success) {
      toast.success('Reminder deleted')
      notifyRemindersChanged()
    } else {
      toast.error(res.error || 'Failed to delete reminder')
      loadReminders(true)
    }
  }

  const activeCount = useMemo(
    () => reminders.filter((r) => r.status === 'Active').length,
    [reminders]
  )
  const completedCount = useMemo(
    () => reminders.filter((r) => r.status === 'Completed' || r.status === 'Dismissed').length,
    [reminders]
  )

  const displayedReminders = useMemo(() => {
    let list = reminders
    if (activeTab === 'Active') {
      list = list.filter((r) => r.status === 'Active')
    } else if (activeTab === 'Completed') {
      list = list.filter((r) => r.status === 'Completed' || r.status === 'Dismissed')
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      list = list.filter(
        (r) =>
          r.subject.toLowerCase().includes(q) ||
          r.remind_date.includes(q)
      )
    }
    return list
  }, [reminders, activeTab, searchQuery])

  return (
    <div className="flex flex-col h-[500px] max-h-[85vh] w-full select-none bg-card text-card-foreground">
      {/* Small Header */}
      <div className="px-3.5 py-2 border-b border-border/40 flex items-center justify-between shrink-0">
        <span className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
          Personal Reminders
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setIsSearchOpen((prev) => !prev)}
            title="Search reminders"
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isSearchOpen
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/80'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Tabs + New Reminder */}
      <div className="px-3 py-2 border-b border-border/40 bg-black/[0.02] dark:bg-white/[0.02] flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          {(['Active', 'Completed', 'All'] as const).map((tab) => {
            const count =
              tab === 'Active'
                ? activeCount
                : tab === 'Completed'
                ? completedCount
                : reminders.length
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`px-2 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === tab
                    ? 'glass-active font-semibold'
                    : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                {tab} ({count})
              </button>
            )
          })}
        </div>

        <Button
          type="button"
          variant={isFormOpen ? 'outline' : 'default'}
          size="sm"
          onClick={() => (isFormOpen ? resetForm() : openNewForm())}
          className={`h-7 px-2.5 text-xs rounded-lg font-medium cursor-pointer gap-1 shrink-0 transition-all ${
            isFormOpen ? 'glass text-foreground' : 'btn-primary-glow'
          }`}
        >
          <Plus className={`w-3.5 h-3.5 transition-transform duration-200 ${isFormOpen ? 'rotate-45' : ''}`} />
          <span>{isFormOpen ? 'Cancel' : 'New'}</span>
        </Button>
      </div>

      {/* Expandable Search Bar */}
      {isSearchOpen && (
        <div className="p-2.5 px-3 border-b border-border/40 bg-muted/20 animate-in fade-in-0 duration-150">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-3 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reminders by subject..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-background border border-border/60 rounded-lg outline-none focus:border-foreground/40 transition-colors text-foreground placeholder:text-muted-foreground"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {isFormOpen && (
          <div className="p-3 bg-card border border-border/90 rounded-xl shadow-md space-y-3 animate-in fade-in-50 zoom-in-98 duration-150 mb-2">
            <div className="flex items-center pb-1.5 border-b border-border/40">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <span className="p-0.5 rounded bg-foreground text-background">
                  <AlarmClock className="w-3 h-3" />
                </span>
                <span>{editingReminder ? 'Edit Reminder' : 'Set Reminder'}</span>
              </div>
            </div>

            {/* Subject */}
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">
                Subject of reminder
              </label>
              <Input
                ref={subjectInputRef}
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Follow up with client, Submit EOD report..."
                maxLength={300}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleSave()
                  }
                }}
                className="h-8 w-full text-xs bg-background border border-border/70 rounded-lg px-2.5 outline-none focus:border-foreground/50 transition-colors text-foreground placeholder:text-muted-foreground/60"
              />
            </div>

            {/* Date & Time + Times stepper on one row */}
            <div className="grid grid-cols-[1fr_104px] gap-2 items-end">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  Date & Time
                </label>
                <DateTimeTrigger
                  date={remindDate}
                  time={remindTime}
                  isOpen={isDateTimeOpen}
                  onToggle={() => setIsDateTimeOpen((prev) => !prev)}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  Times
                </label>
                <div className="flex h-8 w-full items-center justify-between rounded-md border border-input bg-input-bg px-1 text-xs font-medium text-foreground">
                  <button
                    type="button"
                    onClick={() => setTotalCount((c) => Math.max(1, c - 1))}
                    disabled={totalCount <= 1}
                    aria-label="Decrease reminder count"
                    className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="tabular-nums font-semibold select-none">{totalCount}</span>
                  <button
                    type="button"
                    onClick={() => setTotalCount((c) => Math.min(50, c + 1))}
                    disabled={totalCount >= 50}
                    aria-label="Increase reminder count"
                    className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Inline Calendar & Time selector inside the reminder card */}
            {isDateTimeOpen && (
              <DateTimeInlinePanel
                date={remindDate}
                time={remindTime}
                onDateChange={setRemindDate}
                onTimeChange={setRemindTime}
                onDone={() => setIsDateTimeOpen(false)}
              />
            )}

            {/* Save */}
            <div className="flex items-center justify-end pt-1.5 border-t border-border/40">
              <Button
                type="button"
                size="sm"
                disabled={isSubmitting || !subject.trim()}
                onClick={handleSave}
                className="h-7 px-3 text-xs font-medium rounded-lg bg-foreground text-background hover:bg-foreground/90 cursor-pointer gap-1.5 shadow-xs"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>{editingReminder ? 'Update Reminder' : 'Set Reminder'}</span>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* List / Empty / Loading */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin mb-2" />
            <span className="text-xs">Loading reminders...</span>
          </div>
        ) : loadError && reminders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
              <AlarmClock className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-foreground">Unable to load reminders</p>
            <p className="text-xs text-muted-foreground max-w-[260px]">{loadError}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => loadReminders(false)}
              className="h-7 px-3 text-xs cursor-pointer"
            >
              Retry
            </Button>
          </div>
        ) : displayedReminders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-full bg-muted/60 flex items-center justify-center mb-3">
              <AlarmClock className="w-5 h-5 text-muted-foreground/70" />
            </div>
            <p className="text-sm font-semibold text-foreground">No reminders found</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-[260px]">
              {searchQuery
                ? 'No reminders match your search.'
                : activeTab === 'Active'
                ? 'Set a reminder to get a popup alert right on your ERP window.'
                : activeTab === 'Completed'
                ? 'No completed reminders yet.'
                : 'No reminders created yet.'}
            </p>
            {!isFormOpen && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openNewForm}
                className="mt-4 text-xs h-8 gap-1.5 rounded-lg border-border cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Set Reminder</span>
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {displayedReminders.map((reminder) => (
              <ReminderCard
                key={reminder.id}
                reminder={reminder}
                onToggleComplete={handleToggleComplete}
                onEdit={openEditForm}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-2 border-t border-border/40 bg-muted/20 flex items-center justify-between text-[11px] text-muted-foreground shrink-0">
        <span>{reminders.length} total reminders</span>
        <span>{activeCount} active</span>
      </div>
    </div>
  )
}
