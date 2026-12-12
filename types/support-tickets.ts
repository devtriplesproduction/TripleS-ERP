export type ErpTicketType = 'FEATURE_REQUEST' | 'BUG_REPORT'

export type ErpTicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export type ErpTicketSeverity = 'MINOR' | 'MAJOR' | 'BLOCKER'

export type ErpTicketStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'RESOLVED'
  | 'CLOSED'
  | 'REJECTED'

export type ErpTicketApprovalStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'NOT_REQUIRED'

export const ERP_TICKET_TYPES: readonly ErpTicketType[] = [
  'FEATURE_REQUEST',
  'BUG_REPORT',
] as const

export const ERP_TICKET_PRIORITIES: readonly ErpTicketPriority[] = [
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL',
] as const

export const ERP_TICKET_SEVERITIES: readonly ErpTicketSeverity[] = [
  'MINOR',
  'MAJOR',
  'BLOCKER',
] as const

export const ERP_TICKET_STATUSES: readonly ErpTicketStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'ON_HOLD',
  'RESOLVED',
  'CLOSED',
  'REJECTED',
] as const

export const ERP_TICKET_WORK_STATUSES: readonly ErpTicketStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'ON_HOLD',
  'RESOLVED',
  'CLOSED',
] as const

export const ERP_TICKET_APPROVAL_STATUSES: readonly ErpTicketApprovalStatus[] = [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'NOT_REQUIRED',
] as const

export const ERP_MODULE_AREAS = [
  'Dashboard',
  'Attendance',
  'Payroll',
  'Leave',
  'Projects',
  'Time Tracking',
  'Upscaling',
  'Mobile App',
  'Onki AI',
  'Other',
] as const

export type ErpModuleArea = (typeof ERP_MODULE_AREAS)[number]

export interface ErpTicket {
  id: string
  ticket_code: string
  type: ErpTicketType
  title: string
  description: string
  module_area: string
  priority: ErpTicketPriority
  severity: ErpTicketSeverity | null
  status: ErpTicketStatus
  approval_status: ErpTicketApprovalStatus

  submitted_by: string
  submitter_name: string
  submitter_department: string | null
  submitter_role: string

  approved_by: string | null
  approved_at: string | null
  approval_note: string | null
  approver_name?: string | null

  assigned_to: string | null
  assigned_at: string | null
  assignee_name?: string | null
  assignee_department?: string | null

  steps_to_reproduce: string | null
  expected_behavior: string | null
  actual_behavior: string | null

  attachment_urls: string[]

  resolution_note: string | null
  resolved_by: string | null
  resolved_at: string | null
  resolver_name?: string | null

  created_at: string
  updated_at: string
}

export interface ErpTicketComment {
  id: string
  ticket_id: string
  author_id: string
  author_name: string
  author_role: string
  message: string
  created_at: string
}

export interface ErpTicketActivity {
  id: string
  ticket_id: string
  actor_id: string | null
  actor_name: string
  actor_role: string | null
  action_type: string
  summary: string
  metadata: Record<string, unknown>
  created_at: string
}

export interface ErpTicketDeveloperOption {
  id: string
  name: string
  department: string
  designation: string | null
  employee_id: string | null
}

export interface ErpTicketStats {
  openBugs: number
  pendingFeatureApprovals: number
  activeDevWork: number
  resolved: number
  total: number
}

export interface ErpTicketViewerContext {
  userId: string
  role: string
  isAdmin: boolean
  isDevHod: boolean
  isDevMember: boolean
  canViewAll: boolean
  canTriage: boolean
}

export interface ErpTicketDetail {
  ticket: ErpTicket
  comments: ErpTicketComment[]
  activity: ErpTicketActivity[]
  developers: ErpTicketDeveloperOption[]
}

export interface ErpTicketFilters {
  tab?: 'all' | 'features' | 'bugs' | 'my_submissions' | 'assigned_to_me'
  type?: 'ALL' | ErpTicketType
  approvalStatus?: 'ALL' | ErpTicketApprovalStatus
  status?: 'ALL' | ErpTicketStatus
  priority?: 'ALL' | ErpTicketPriority
  search?: string
}

export interface ErpTicketListPayload {
  tickets: ErpTicket[]
  stats: ErpTicketStats
  viewer: ErpTicketViewerContext
}

export interface SupportTicketActionResponse<T = undefined> {
  success: boolean
  data?: T
  error?: string
  status?: number
}
