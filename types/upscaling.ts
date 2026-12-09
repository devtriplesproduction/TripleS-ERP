import type { AppRole } from '@/config/rbac'

export const UPSCALING_CATEGORIES = [
  'Frontend',
  'Backend',
  'AI / Tools',
  'Design',
  'Content',
  'Management',
  'Other',
] as const

export type UpscalingCategory = (typeof UPSCALING_CATEGORIES)[number]

export const UPSCALING_STATUSES = [
  'Planned',
  'In Progress',
  'Completed',
  'Carried Forward',
] as const

export type UpscalingStatus = (typeof UPSCALING_STATUSES)[number]

export const HR_AUDIT_STATUSES = [
  'Verified',
  'Unverified',
] as const

export type HrAuditStatus = 'Pending' | 'Verified' | 'Unverified'

export const ADMIN_AUDIT_STATUSES = [
  'Verified',
  'Unverified',
] as const

export type AdminAuditStatus = 'Pending' | 'Verified' | 'Unverified'

export interface UpscalingWindowInfo {
  currentYear: number
  currentMonth: number
  currentDay: number
  targetYear: number
  targetMonth: number
  isCurrentISTMonth: boolean
  isFirstWeekOpen: boolean
  remainingDays: number
  isLastWeekAuditOpen: boolean
  auditWindowStartDay: number
  daysInMonth: number
  isPastMonth: boolean
  isFutureMonth: boolean
}

export interface UpscalingChecklistItem {
  id: string
  item_id: string
  user_id: string
  target_date: string
  title: string
  is_completed: boolean
  completed_at: string | null
  order_index: number
  created_at: string
  updated_at: string
}

export interface UpscalingItem {
  id: string
  employee_id: string | null
  user_id: string
  plan_year: number
  plan_month: number
  title: string
  category: string
  description: string | null
  resource_url: string | null
  estimated_hours: number
  time_spent_minutes: number
  progress_percent: number
  status: UpscalingStatus
  learning_notes: string | null
  completed_at: string | null
  hr_audit_status: HrAuditStatus
  hr_audit_note: string | null
  hr_audited_by: string | null
  hr_audited_at: string | null
  admin_audit_status: AdminAuditStatus
  admin_audit_note: string | null
  admin_audited_by: string | null
  admin_audited_at: string | null
  added_by: string
  added_by_reason: string | null
  created_at: string
  updated_at: string
  checklist?: UpscalingChecklistItem[]
  checklist_total?: number
  checklist_completed?: number
}

export interface UpscalingTimeLog {
  id: string
  item_id: string
  employee_id: string | null
  user_id: string
  logged_minutes: number
  note: string | null
  logged_date: string
  created_at: string
}

export interface UpscalingEmployeeMeta {
  user_id: string
  employee_id: string | null
  employee_code: string | null
  employee_name: string
  email: string
  role: AppRole
  department: string | null
  designation: string | null
  profile_photo: string | null
}

export interface UpscalingAuditItem extends UpscalingItem {
  employee_name: string
  employee_code: string | null
  employee_email: string
  employee_role: AppRole
  department: string | null
  designation: string | null
  profile_photo: string | null
}

export interface UpscalingOrgSummary {
  totalPlansSubmitted: number
  activeLearners: number
  missingThisMonthCount: number
  totalHoursLogged: number
  totalEstimatedHours: number
  completedCount: number
  pendingAuditCount: number
}

export interface UpscalingAuditResult {
  items: UpscalingAuditItem[]
  missingEmployees: UpscalingEmployeeMeta[]
  departments: string[]
  summary: UpscalingOrgSummary
  window: UpscalingWindowInfo
}

export interface UpscalingActionResponse<T = undefined> {
  success: boolean
  data?: T
  error?: string
}
