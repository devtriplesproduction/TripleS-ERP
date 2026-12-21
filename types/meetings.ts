export type MeetingMode = 'ONLINE' | 'OFFLINE' | 'SHOOTING'
export type MeetingStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'CANCELLED'
export type MeetingVisibility = 'PARTICIPANTS_ONLY' | 'ORGANIZATION'

export const DEFAULT_MEETING_TIMEZONE = 'Asia/Kolkata'

export interface ErpMeeting {
  id: string
  title: string
  description: string | null
  meeting_mode: MeetingMode
  status: MeetingStatus
  start_time: string
  end_time: string
  timezone: string
  meet_link: string | null
  location: string | null
  organizer_id: string
  organizer_name: string
  organizer_email: string
  participant_ids: string[]
  external_attendee_emails: string[]
  department: string | null
  project_id: string | null
  visibility: MeetingVisibility
  google_event_id: string | null
  google_calendar_id: string | null
  google_html_link: string | null
  synced_with_google: boolean
  last_synced_at: string | null
  agenda_notes: string | null
  created_at: string
  updated_at: string
}

export interface MeetingParticipantOption {
  id: string
  name: string
  email: string
  personal_email?: string | null
  department: string | null
  designation: string | null
  avatar_url: string | null
}

export interface GoogleIntegrationStatus {
  configured: boolean
  connected: boolean
  googleEmail: string | null
  syncEnabled: boolean
  lastSyncedAt: string | null
}

export interface MeetingStats {
  todayTotal: number
  upcomingOnline: number
  upcomingOffline: number
  upcomingShooting: number
  liveNow: number
}

export interface MeetingsListPayload {
  meetings: ErpMeeting[]
  stats: MeetingStats
  googleStatus: GoogleIntegrationStatus
  participants: MeetingParticipantOption[]
  viewer: {
    userId: string
    email: string
    name: string
    role: string
    isAdmin: boolean
  }
}

export interface NavbarMeetingsPayload {
  liveMeeting: ErpMeeting | null
  nextMeeting: ErpMeeting | null
  upcoming: ErpMeeting[]
  totalToday: number
}

export interface CreateMeetingInput {
  title: string
  description?: string | null
  meeting_mode: MeetingMode
  date: string // YYYY-MM-DD in IST
  start_time: string // HH:mm in IST
  end_time: string // HH:mm in IST
  timezone?: string
  meet_link?: string | null
  auto_create_meet?: boolean
  location?: string | null
  participant_ids?: string[]
  external_attendee_emails?: string[]
  department?: string | null
  project_id?: string | null
  visibility?: MeetingVisibility
  agenda_notes?: string | null
}

export interface UpdateMeetingInput {
  title?: string
  description?: string | null
  meeting_mode?: MeetingMode
  status?: MeetingStatus
  date?: string
  start_time?: string
  end_time?: string
  meet_link?: string | null
  auto_create_meet?: boolean
  location?: string | null
  participant_ids?: string[]
  external_attendee_emails?: string[]
  department?: string | null
  project_id?: string | null
  visibility?: MeetingVisibility
  agenda_notes?: string | null
}

export interface MeetingActionResponse<T = unknown> {
  success: boolean
  data?: T
  error?: string
  warning?: string
}
