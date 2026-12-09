/**
 * TripleS ERP — Quick Tasks Types
 * Lightweight casual task assignment and personal tasks data structures.
 */

export type QuickTaskPriority = 'Low' | 'Medium' | 'High'
export type QuickTaskStatus = 'Pending' | 'Completed' | 'Cancelled'
export type QuickTaskRecurringSchedule = 'daily' | 'mon_sat'

export interface QuickTaskRecurringRule {
  id: string
  title: string
  description?: string | null
  created_by: string
  assigned_to: string
  schedule_type: QuickTaskRecurringSchedule
  priority: QuickTaskPriority
  is_active: boolean
  last_generated_date?: string | null
  created_at: string
  updated_at: string

  // Resolved metadata for UI display
  created_by_name?: string
  assigned_to_name?: string
  assigned_to_department?: string | null
}

export interface QuickTask {
  id: string
  title: string
  description?: string | null
  assigned_by: string
  assigned_to: string
  is_personal?: boolean
  is_read?: boolean
  seen_at?: string | null
  due_date?: string | null
  priority: QuickTaskPriority
  status: QuickTaskStatus
  order_index?: number | null
  completed_at?: string | null
  completed_by?: string | null
  eod_synced_at?: string | null
  eod_report_date?: string | null
  recurring_rule_id?: string | null
  occurrence_date?: string | null
  is_recurring?: boolean
  created_at: string
  updated_at: string

  // Resolved metadata for UI display
  assigned_by_name?: string
  assigned_to_name?: string
  assigned_to_email?: string
  assigned_to_department?: string | null
  completed_by_name?: string
}

export interface SyncedQuickTaskForEOD {
  id: string
  employee_id: string
  quick_task_id: string | null
  task_text: string
  report_date: string
  consumed_in_eod: boolean
  completed_by?: string | null
  created_at: string
}

export interface CompleteAndMoveQuickTaskResult {
  taskId: string
  employeeId: string
  reportDate: string
  taskText: string
  task: QuickTask
}

export interface CreateQuickTaskInput {
  description: string // Primary field: multiline task text or notes
  title?: string // Optional fallback title
  assigned_to?: string[] // Optional array of profile IDs. If omitted or empty, creates personal task
  due_date?: string
  priority?: QuickTaskPriority
  is_recurring?: boolean
  schedule_type?: QuickTaskRecurringSchedule
}

export interface UpdateQuickTaskInput {
  description?: string
  title?: string
  is_read?: boolean
  due_date?: string | null
  priority?: QuickTaskPriority
  status?: QuickTaskStatus
}

export interface QuickTaskFilterOptions {
  status?: 'All' | 'Pending' | 'Completed' | 'Cancelled'
  assigneeId?: string
  type?: 'All' | 'Personal' | 'Assigned'
  dueDate?: string
  search?: string
}

export interface QuickTasksBadgeState {
  pendingCount: number
  hasUnreadAssignment: boolean
  unreadAssignmentCount: number
}

export interface QuickTasksActionResponse<T = any> {
  success: boolean
  data?: T
  error?: string
}

export interface AssignableUser {
  id: string
  name: string
  email?: string
  role: string
  employee_id?: string | null
  department?: string | null
  designation?: string | null
}
