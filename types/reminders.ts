/**
 * TripleS ERP — Reminders Types
 * Personal scheduled reminders for Admin, HR, and Employees.
 */

export type ReminderStatus = 'Active' | 'Completed' | 'Dismissed'

export interface Reminder {
  id: string
  user_id: string
  subject: string
  remind_date: string // ISO YYYY-MM-DD
  remind_time: string // HH:mm (24h, IST)
  total_count: number // How many times the user wants to be reminded (1..50)
  triggered_count: number // How many times it has been acknowledged/triggered so far
  interval_minutes: number // Interval between repeat reminders in minutes
  status: ReminderStatus
  next_trigger_at: string // ISO timestamp
  last_triggered_at?: string | null
  completed_at?: string | null
  created_at: string
  updated_at: string
}

export interface CreateReminderInput {
  subject: string
  remind_date: string // YYYY-MM-DD
  remind_time?: string // HH:mm
  total_count: number
  interval_minutes?: number
}

export interface UpdateReminderInput {
  subject?: string
  remind_date?: string
  remind_time?: string
  total_count?: number
  interval_minutes?: number
  status?: ReminderStatus
}

export interface RemindersBadgeState {
  activeCount: number
  dueCount: number
  hasActiveDot: boolean
  hasDueReminder: boolean
}

export interface RemindersActionResponse<T = any> {
  success: boolean
  data?: T
  error?: string
}
