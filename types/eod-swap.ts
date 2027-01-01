export type EodSwapStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled'

export type EodSwapLocation = 'Office' | 'Field' | 'Work From Home'

export interface TrackerVerificationSnapshot {
  has_session: boolean
  clock_in_time: string | null
  clock_in_ist: string | null
  clock_out_time: string | null
  clock_out_ist: string | null
  worked_minutes: number
  active_minutes: number
  worked_hhmm: string
  active_hhmm: string
  is_office_wifi: boolean
  is_late_entry: boolean
  late_by_minutes: number
}

export interface EligibleMissedEodDate {
  date: string
  dayLabel: string
  isSundayOrHoliday: boolean
  holidayName?: string | null
  tracker: TrackerVerificationSnapshot
}

export interface EodSwapEmployeeProfile {
  first_name: string | null
  last_name: string | null
  employee_id: string | null
  department?: string | null
}

export interface EodSwapRequest {
  id: string
  employee_id: string
  missed_date: string
  tasks_accomplished: string
  office_hours: number
  location: EodSwapLocation
  blockers: string
  job_card_numbers?: string | null
  tomorrows_plan: string
  photo_url?: string | null
  role_context?: 'Employee' | 'HR' | string
  swap_reason: string
  tracker_snapshot?: TrackerVerificationSnapshot | null
  status: EodSwapStatus
  reviewed_by?: string | null
  reviewed_at?: string | null
  review_remarks?: string | null
  resulting_eod_id?: string | null
  created_at: string
  updated_at: string
  profiles?: EodSwapEmployeeProfile | null
  reviewer_name?: string | null
  is_payroll_locked?: boolean
}

export interface CreateEodSwapInput {
  missed_date: string
  tasks_accomplished: string
  office_hours: number
  location: EodSwapLocation
  blockers: string
  job_card_numbers?: string
  tomorrows_plan: string
  photo_url?: string
  swap_reason: string
  role_context?: 'Employee' | 'HR'
}

export interface ReviewEodSwapInput {
  requestId: string
  action: 'Approve' | 'Reject'
  reviewRemarks?: string
}

export interface EodSwapActionResponse<T = unknown> {
  success: boolean
  data?: T
  error?: string
}
