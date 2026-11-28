export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'

export type TicketStatus =
  | 'OPEN'
  | 'ACKNOWLEDGED'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'RESOLVED'
  | 'CLOSED'

export type TicketCategory =
  | 'Technical Support'
  | 'Development Request'
  | 'Design / UI'
  | 'Content Request'
  | 'Documentation'
  | 'Project Clarification'
  | 'Access Request'
  | 'General Request'
  | 'Other'

export const TICKET_CATEGORIES: TicketCategory[] = [
  'Technical Support',
  'Development Request',
  'Design / UI',
  'Content Request',
  'Documentation',
  'Project Clarification',
  'Access Request',
  'General Request',
  'Other',
]

export const TICKET_PRIORITIES: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']

export const TICKET_STATUSES: TicketStatus[] = [
  'OPEN',
  'ACKNOWLEDGED',
  'IN_PROGRESS',
  'ON_HOLD',
  'RESOLVED',
  'CLOSED',
]

export interface TicketUserProfile {
  id: string
  name: string
  first_name?: string
  last_name?: string | null
  email?: string | null
  role?: string
  designation?: string | null
  department?: string | null
  profile_photo?: string | null
  employee_id?: string | null
}

export interface ProjectTicketAttachment {
  id: string
  ticket_id: string
  comment_id?: string | null
  uploaded_by: string
  file_name: string
  file_path: string
  file_type?: string | null
  file_size?: number | null
  created_at: string
  uploader_profile?: TicketUserProfile
  download_url?: string
}

export interface ProjectTicketComment {
  id: string
  ticket_id: string
  sender_id: string
  message: string
  created_at: string
  updated_at: string
  sender_profile?: TicketUserProfile
  attachments?: ProjectTicketAttachment[]
}

export interface ProjectTicketHistory {
  id: string
  ticket_id: string
  action: string
  old_value?: string | null
  new_value?: string | null
  changed_by?: string | null
  remarks?: string | null
  created_at: string
  changer_profile?: TicketUserProfile
}

export interface ProjectTicket {
  id: string
  ticket_number: string
  project_id: string
  project_name?: string
  project_code?: string
  title: string
  description: string
  raised_by: string
  assigned_to: string
  priority: TicketPriority
  category: TicketCategory
  status: TicketStatus
  created_at: string
  updated_at: string
  resolved_at?: string | null
  closed_at?: string | null
  requester_profile?: TicketUserProfile
  assignee_profile?: TicketUserProfile
  project_manager_profile?: TicketUserProfile
  attachments?: ProjectTicketAttachment[]
  comments?: ProjectTicketComment[]
  comments_count?: number
  history?: ProjectTicketHistory[]
}

export interface TicketDashboardStats {
  total: number
  open: number
  in_progress: number
  on_hold: number
  resolved: number
  urgent: number
}

export interface TicketFilters {
  status?: string
  priority?: string
  category?: string
  assigned_to?: string
  raised_by?: string
  search?: string
  sort?: 'newest' | 'oldest'
}

export interface CreateTicketInput {
  project_id: string
  title: string
  description: string
  assigned_to: string
  priority: TicketPriority
  category: TicketCategory
}

export interface TicketActionResponse<T = any> {
  success: boolean
  data?: T
  error?: string
}
