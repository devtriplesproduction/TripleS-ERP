import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { hasRouteAccess } from '@/config/rbac'
import {
  canManageMeeting,
  canViewMeeting,
  computeMeetingStats,
  getEffectiveMeetingStatus,
  getMeetingCountdownLabel,
  selectNavbarMeetings,
  combineISTDateAndTimeToISO,
} from '@/lib/utils/meetings'
import {
  buildGoogleCalendarEventPayload,
  extractMeetLinkFromEvent,
} from '@/lib/services/google-calendar.service'
import {
  encryptToken,
  decryptToken,
  signOAuthState,
  verifyOAuthState,
} from '@/lib/utils/token-crypto'
import type { ErpMeeting } from '@/types/meetings'

function makeMeeting(overrides: Partial<ErpMeeting> = {}): ErpMeeting {
  return {
    id: 'm-1',
    title: 'Sprint Sync',
    description: 'Weekly engineering sync',
    meeting_mode: 'ONLINE',
    status: 'SCHEDULED',
    start_time: '2026-12-12T10:00:00.000Z',
    end_time: '2026-12-12T11:00:00.000Z',
    timezone: 'Asia/Kolkata',
    meet_link: 'https://meet.google.com/abc-defg-hij',
    location: null,
    organizer_id: 'user-org',
    organizer_name: 'Alice Host',
    organizer_email: 'alice@triples.in',
    participant_ids: ['user-part'],
    external_attendee_emails: [],
    department: 'Development',
    project_id: null,
    visibility: 'PARTICIPANTS_ONLY',
    google_event_id: null,
    google_calendar_id: null,
    google_html_link: null,
    synced_with_google: false,
    last_synced_at: null,
    agenda_notes: null,
    created_at: '2026-12-12T08:00:00.000Z',
    updated_at: '2026-12-12T08:00:00.000Z',
    ...overrides,
  }
}

describe('Meetings RBAC & Visibility', () => {
  it('grants /meetings route access to all ERP roles', () => {
    expect(hasRouteAccess('Admin', '/meetings')).toBe(true)
    expect(hasRouteAccess('HR', '/meetings')).toBe(true)
    expect(hasRouteAccess('Manager', '/meetings')).toBe(true)
    expect(hasRouteAccess('Employee', '/meetings')).toBe(true)
  })

  it('allows organizer, participant, organization visibility, and Admin to view meetings', () => {
    const privateMeeting = makeMeeting({ visibility: 'PARTICIPANTS_ONLY' })
    expect(canViewMeeting({ id: 'user-org', role: 'Employee' }, privateMeeting)).toBe(true)
    expect(canViewMeeting({ id: 'user-part', role: 'Employee' }, privateMeeting)).toBe(true)
    expect(canViewMeeting({ id: 'user-admin', role: 'Admin' }, privateMeeting)).toBe(true)
    expect(canViewMeeting({ id: 'user-stranger', role: 'Employee' }, privateMeeting)).toBe(false)

    const orgMeeting = makeMeeting({ visibility: 'ORGANIZATION' })
    expect(canViewMeeting({ id: 'user-stranger', role: 'Employee' }, orgMeeting)).toBe(true)
  })

  it('restricts editing/cancelling strictly to organizer or Admin', () => {
    const meeting = makeMeeting({ organizer_id: 'user-org' })
    expect(canManageMeeting({ id: 'user-org', role: 'Employee' }, meeting)).toBe(true)
    expect(canManageMeeting({ id: 'user-admin', role: 'Admin' }, meeting)).toBe(true)
    expect(canManageMeeting({ id: 'user-part', role: 'Manager' }, meeting)).toBe(false)
    expect(canManageMeeting({ id: 'user-hr', role: 'HR' }, meeting)).toBe(false)
  })
})

describe('Google Calendar Payload Builder', () => {
  it('sets conferenceDataVersion=1 and hangoutsMeet request for ONLINE auto-meet', () => {
    const { body, conferenceDataVersion } = buildGoogleCalendarEventPayload({
      title: 'Client Kickoff',
      description: 'Project scope review',
      agenda_notes: '1. Timeline\n2. Deliverables',
      meeting_mode: 'ONLINE',
      start_time: '2026-12-12T10:00:00.000Z',
      end_time: '2026-12-12T11:00:00.000Z',
      auto_create_meet: true,
      attendee_emails: ['Alice@TripleS.in', 'bob@client.com', 'alice@triples.in'],
      requestId: 'fixed-req-id',
    })

    expect(conferenceDataVersion).toBe(1)
    expect(body.start.timeZone).toBe('Asia/Kolkata')
    expect(body.end.timeZone).toBe('Asia/Kolkata')
    expect(body.conferenceData?.createRequest).toEqual({
      requestId: 'fixed-req-id',
      conferenceSolutionKey: { type: 'hangoutsMeet' },
    })
    expect(body.attendees).toEqual([
      { email: 'alice@triples.in' },
      { email: 'bob@client.com' },
    ])
    expect(body.location).toBeUndefined()
  })

  it('sets location and omits conferenceData for OFFLINE meetings', () => {
    const { body, conferenceDataVersion } = buildGoogleCalendarEventPayload({
      title: 'Board Review',
      meeting_mode: 'OFFLINE',
      start_time: '2026-12-12T12:00:00.000Z',
      end_time: '2026-12-12T13:00:00.000Z',
      location: 'Conference Room A',
      auto_create_meet: true, // must still be ignored for OFFLINE
    })

    expect(conferenceDataVersion).toBe(0)
    expect(body.location).toBe('Conference Room A')
    expect(body.conferenceData).toBeUndefined()
  })

  it('sets location and omits conferenceData for SHOOTING mode', () => {
    const { body, conferenceDataVersion } = buildGoogleCalendarEventPayload({
      title: 'Brand Reel Shoot',
      meeting_mode: 'SHOOTING',
      start_time: '2026-12-21T09:00:00.000Z',
      end_time: '2026-12-21T11:00:00.000Z',
      location: 'Koregaon Park Studio',
      attendee_emails: ['creator@tsp.com'],
    })

    expect(conferenceDataVersion).toBe(0)
    expect(body.location).toBe('Koregaon Park Studio')
    expect(body.conferenceData).toBeUndefined()
    expect(body.attendees).toEqual([{ email: 'creator@tsp.com' }])
  })

  it('extracts hangoutLink or fallback video entryPoint URI', () => {
    expect(
      extractMeetLinkFromEvent({
        id: 'ev1',
        hangoutLink: 'https://meet.google.com/aaa-bbbb-ccc',
      })
    ).toBe('https://meet.google.com/aaa-bbbb-ccc')

    expect(
      extractMeetLinkFromEvent({
        id: 'ev2',
        conferenceData: {
          entryPoints: [
            { entryPointType: 'phone', uri: 'tel:+91123456' },
            { entryPointType: 'video', uri: 'https://meet.google.com/xyz-1234-uvw' },
          ],
        },
      })
    ).toBe('https://meet.google.com/xyz-1234-uvw')
  })

  it('combines IST date and time into accurate UTC ISO string', () => {
    const iso = combineISTDateAndTimeToISO('2026-12-12', '15:30')
    expect(iso).toBe('2026-12-12T10:00:00.000Z')
  })
})

describe('AES-256-GCM Token Crypto & OAuth State', () => {
  const prevSecret = process.env.GOOGLE_TOKEN_ENCRYPTION_SECRET

  beforeEach(() => {
    process.env.GOOGLE_TOKEN_ENCRYPTION_SECRET = 'test-secret-key-32-bytes-minimum-12345'
  })

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.GOOGLE_TOKEN_ENCRYPTION_SECRET
    else process.env.GOOGLE_TOKEN_ENCRYPTION_SECRET = prevSecret
  })

  it('encrypts and decrypts tokens safely with random IVs', () => {
    const raw = 'ya29.a0AfH6SMC_sample_google_access_token'
    const enc1 = encryptToken(raw)
    const enc2 = encryptToken(raw)

    expect(enc1).toMatch(/^v1:/)
    expect(enc1).not.toBe(raw)
    expect(enc1).not.toBe(enc2)
    expect(decryptToken(enc1)).toBe(raw)
    expect(decryptToken(enc2)).toBe(raw)
  })

  it('rejects tampered ciphertext', () => {
    const enc = encryptToken('sensitive-refresh-token')
    const parts = enc.split(':')
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith('aa') ? 'bb' : 'aa')
    expect(() => decryptToken(parts.join(':'))).toThrow()
  })

  it('signs and verifies HMAC OAuth state tokens bound to user and nonce', () => {
    const { state, nonce } = signOAuthState('user-123')
    expect(verifyOAuthState(state, 'user-123', nonce)).toBe(true)
    expect(verifyOAuthState(state, 'user-999', nonce)).toBe(false)
    expect(verifyOAuthState(state, 'user-123', 'wrong-nonce')).toBe(false)
  })
})

describe('Next-Meeting Selector & Countdown Logic', () => {
  const now = new Date('2026-12-12T10:15:00.000Z') // 15:45 IST

  it('detects LIVE vs SCHEDULED vs COMPLETED vs CANCELLED', () => {
    const live = makeMeeting({
      id: 'live',
      start_time: '2026-12-12T10:00:00.000Z',
      end_time: '2026-12-12T11:00:00.000Z',
    })
    const soon = makeMeeting({
      id: 'soon',
      start_time: '2026-12-12T10:33:00.000Z', // 18m from now
      end_time: '2026-12-12T11:30:00.000Z',
      meeting_mode: 'OFFLINE',
      location: 'Conf Room A',
    })
    const later = makeMeeting({
      id: 'later',
      start_time: '2026-12-12T13:00:00.000Z',
      end_time: '2026-12-12T14:00:00.000Z',
    })
    const past = makeMeeting({
      id: 'past',
      start_time: '2026-12-12T06:00:00.000Z',
      end_time: '2026-12-12T07:00:00.000Z',
      status: 'COMPLETED',
    })
    const cancelled = makeMeeting({
      id: 'cancelled',
      start_time: '2026-12-12T10:05:00.000Z',
      end_time: '2026-12-12T10:55:00.000Z',
      status: 'CANCELLED',
    })

    expect(getEffectiveMeetingStatus(live, now)).toBe('LIVE')
    expect(getMeetingCountdownLabel(live, now)).toBe('Live Now')
    expect(getMeetingCountdownLabel(soon, now)).toBe('Starts in 18m')
    expect(getMeetingCountdownLabel(past, now)).toBe('Completed')
    expect(getMeetingCountdownLabel(cancelled, now)).toBe('Cancelled')

    const selected = selectNavbarMeetings([later, past, soon, cancelled, live], now)
    expect(selected.liveMeeting?.id).toBe('live')
    expect(selected.nextMeeting?.id).toBe('soon')
    expect(selected.upcoming.map((m) => m.id)).toEqual(['live', 'soon', 'later'])
    expect(selected.totalToday).toBe(4)

    const shoot = makeMeeting({
      id: 'shoot-1',
      meeting_mode: 'SHOOTING',
      location: 'Studio A',
      start_time: '2026-12-12T12:00:00.000Z',
      end_time: '2026-12-12T13:00:00.000Z',
      department: 'Content',
    })

    const stats = computeMeetingStats([later, past, soon, cancelled, live, shoot], now)
    expect(stats.liveNow).toBe(1)
    expect(stats.upcomingOnline).toBe(2)
    expect(stats.upcomingOffline).toBe(1)
    expect(stats.upcomingShooting).toBe(1)
    expect(stats.todayTotal).toBe(5)
  })
})
