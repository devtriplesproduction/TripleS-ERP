import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/server'
import { encryptToken, decryptToken } from '@/lib/utils/token-crypto'
import {
  DEFAULT_MEETING_TIMEZONE,
  type GoogleIntegrationStatus,
  type MeetingMode,
} from '@/types/meetings'

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo'
const GOOGLE_CALENDAR_BASE = 'https://www.googleapis.com/calendar/v3'

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'openid',
  'email',
].join(' ')

export const GOOGLE_GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'openid',
  'email',
].join(' ')

const TOKEN_REFRESH_BUFFER_MS = 2 * 60 * 1000 // Refresh 2 min before expiry

export interface GoogleOAuthConfig {
  clientId: string
  clientSecret: string
  redirectUri: string
}

export interface StoredGoogleIntegrationRow {
  user_id: string
  google_email: string
  encrypted_access_token: string
  encrypted_refresh_token: string
  token_expires_at: string
  scope: string
  sync_enabled: boolean
  created_at?: string
  updated_at?: string
}

export interface GoogleCalendarEventPayloadInput {
  title: string
  description?: string | null
  agenda_notes?: string | null
  meeting_mode: MeetingMode
  start_time: string // ISO string
  end_time: string // ISO string
  timezone?: string
  location?: string | null
  meet_link?: string | null
  auto_create_meet?: boolean
  attendee_emails?: string[]
  requestId?: string
}

export interface GoogleCalendarEventPayload {
  summary: string
  description?: string
  location?: string
  start: {
    dateTime: string
    timeZone: string
  }
  end: {
    dateTime: string
    timeZone: string
  }
  attendees?: Array<{ email: string }>
  conferenceData?: {
    createRequest: {
      requestId: string
      conferenceSolutionKey: { type: 'hangoutsMeet' }
    }
  }
}

export interface GoogleCalendarEventResponse {
  id: string
  status?: string
  summary?: string
  description?: string
  location?: string
  htmlLink?: string
  hangoutLink?: string
  start?: { dateTime?: string; date?: string; timeZone?: string }
  end?: { dateTime?: string; date?: string; timeZone?: string }
  organizer?: { email?: string; displayName?: string }
  attendees?: Array<{ email?: string; responseStatus?: string }>
  conferenceData?: {
    entryPoints?: Array<{
      entryPointType?: string
      uri?: string
      label?: string
    }>
  }
}

export function getGoogleOAuthConfig(): GoogleOAuthConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
  const redirectUri = process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim()

  if (!clientId || !clientSecret || !redirectUri) {
    return null
  }
  return { clientId, clientSecret, redirectUri }
}

export function isGoogleOAuthConfigured(): boolean {
  return getGoogleOAuthConfig() !== null
}

/**
 * Builds the Google OAuth 2.0 consent redirect URL.
 */
export function buildGoogleConsentUrl(state: string, includeGmail: boolean = false): string {
  const config = getGoogleOAuthConfig()
  if (!config) {
    throw new Error('Google OAuth environment variables are not configured')
  }

  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: includeGmail ? GOOGLE_GMAIL_SCOPES : GOOGLE_CALENDAR_SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  })

  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`
}

/**
 * Pure helper to build a Google Calendar REST v3 event body.
 * Exported for unit testing.
 */
export function buildGoogleCalendarEventPayload(
  input: GoogleCalendarEventPayloadInput
): {
  body: GoogleCalendarEventPayload
  conferenceDataVersion: 0 | 1
} {
  const timeZone = input.timezone || DEFAULT_MEETING_TIMEZONE
  const descriptionParts: string[] = []
  if (input.description?.trim()) descriptionParts.push(input.description.trim())
  if (input.agenda_notes?.trim()) descriptionParts.push(`Agenda:\n${input.agenda_notes.trim()}`)
  if (input.meeting_mode === 'ONLINE' && !input.auto_create_meet && input.meet_link?.trim()) {
    descriptionParts.push(`Meeting Link: ${input.meet_link.trim()}`)
  }

  const uniqueEmails = Array.from(
    new Set(
      (input.attendee_emails || [])
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@'))
    )
  )

  const body: GoogleCalendarEventPayload = {
    summary: input.title.trim(),
    ...(descriptionParts.length > 0 ? { description: descriptionParts.join('\n\n') } : {}),
    start: {
      dateTime: input.start_time,
      timeZone,
    },
    end: {
      dateTime: input.end_time,
      timeZone,
    },
    ...(uniqueEmails.length > 0 ? { attendees: uniqueEmails.map((email) => ({ email })) } : {}),
  }

  let conferenceDataVersion: 0 | 1 = 0

  if (input.meeting_mode === 'OFFLINE' || input.meeting_mode === 'SHOOTING') {
    if (input.location?.trim()) {
      body.location = input.location.trim()
    }
  } else if (input.meeting_mode === 'ONLINE' && input.auto_create_meet) {
    conferenceDataVersion = 1
    body.conferenceData = {
      createRequest: {
        requestId: input.requestId || crypto.randomUUID(),
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    }
  }

  return { body, conferenceDataVersion }
}

/**
 * Extracts a Google Meet URL from a Google Calendar event response.
 */
export function extractMeetLinkFromEvent(event: GoogleCalendarEventResponse): string | null {
  if (event.hangoutLink && event.hangoutLink.trim()) {
    return event.hangoutLink.trim()
  }
  const videoEntry = event.conferenceData?.entryPoints?.find(
    (ep) => ep.entryPointType === 'video' && ep.uri
  )
  return videoEntry?.uri?.trim() || null
}

/**
 * Exchanges an OAuth authorization code for tokens and fetches the Google account email.
 */
export async function exchangeCodeForGoogleTokens(code: string): Promise<{
  accessToken: string
  refreshToken: string | null
  expiresAtIso: string
  scope: string
  googleEmail: string
}> {
  const config = getGoogleOAuthConfig()
  if (!config) {
    throw new Error('Google OAuth environment variables are not configured')
  }

  const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: 'authorization_code',
    }),
  })

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => 'Unknown error')
    throw new Error(`Google token exchange failed (${tokenRes.status}): ${errText}`)
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string
    refresh_token?: string
    expires_in?: number
    scope?: string
  }

  if (!tokenData.access_token) {
    throw new Error('Google OAuth response did not include an access_token')
  }

  const expiresInSec = typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600
  const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString()

  const userInfoRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  })
  if (!userInfoRes.ok) {
    throw new Error('Failed to fetch Google account email')
  }
  const userInfo = (await userInfoRes.json()) as { email?: string }
  if (!userInfo.email) {
    throw new Error('Google account response did not include an email address')
  }

  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || null,
    expiresAtIso,
    scope: tokenData.scope || GOOGLE_CALENDAR_SCOPES,
    googleEmail: userInfo.email.toLowerCase(),
  }
}

/**
 * Encrypts and upserts a user's Google OAuth integration into `user_google_integrations`.
 */
export async function saveGoogleIntegration(params: {
  userId: string
  googleEmail: string
  accessToken: string
  refreshToken: string | null
  expiresAtIso: string
  scope: string
}): Promise<void> {
  const admin = await createAdminClient()

  const { data: existing } = await admin
    .from('user_google_integrations')
    .select('google_email, encrypted_refresh_token')
    .eq('user_id', params.userId)
    .maybeSingle()

  let encryptedRefreshToken: string
  if (params.refreshToken) {
    encryptedRefreshToken = encryptToken(params.refreshToken)
  } else {
    // Preserve existing refresh token if Google didn't return a new one on re-consent
    if (!existing?.encrypted_refresh_token) {
      throw new Error('Google did not return a refresh_token. Please reconnect and grant offline access.')
    }
    encryptedRefreshToken = existing.encrypted_refresh_token
  }

  // If the user switched to a different Google account, remove synced meetings from the old account
  const normalizedNewEmail = params.googleEmail.trim().toLowerCase()
  const previousEmail = existing?.google_email?.trim().toLowerCase()
  if (previousEmail && previousEmail !== normalizedNewEmail) {
    await admin
      .from('erp_meetings')
      .delete()
      .eq('organizer_id', params.userId)
      .eq('synced_with_google', true)
  }

  const { error } = await admin.from('user_google_integrations').upsert(
    {
      user_id: params.userId,
      google_email: params.googleEmail,
      encrypted_access_token: encryptToken(params.accessToken),
      encrypted_refresh_token: encryptedRefreshToken,
      token_expires_at: params.expiresAtIso,
      scope: params.scope,
      sync_enabled: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  )

  if (error) {
    throw new Error(`Failed to persist Google integration: ${error.message}`)
  }
}

/**
 * Returns safe (token-free) Google integration status for the UI.
 */
export async function getGoogleIntegrationStatus(userId: string): Promise<GoogleIntegrationStatus> {
  const configured = isGoogleOAuthConfigured()
  try {
    const admin = await createAdminClient()
    const { data, error } = await admin
      .from('user_google_integrations')
      .select('google_email, sync_enabled, updated_at')
      .eq('user_id', userId)
      .maybeSingle()

    if (error || !data) {
      return {
        configured,
        connected: false,
        googleEmail: null,
        syncEnabled: false,
        lastSyncedAt: null,
      }
    }

    return {
      configured,
      connected: true,
      googleEmail: data.google_email,
      syncEnabled: Boolean(data.sync_enabled),
      lastSyncedAt: data.updated_at || null,
    }
  } catch {
    return {
      configured,
      connected: false,
      googleEmail: null,
      syncEnabled: false,
      lastSyncedAt: null,
    }
  }
}

export async function getGoogleGmailStatus(userId: string): Promise<{
  configured: boolean
  connected: boolean
  hasGmail: boolean
  googleEmail: string | null
}> {
  const configured = isGoogleOAuthConfigured()
  try {
    const admin = await createAdminClient()
    const { data, error } = await admin
      .from('user_google_integrations')
      .select('google_email, scope, sync_enabled')
      .eq('user_id', userId)
      .maybeSingle()

    if (error || !data || !data.sync_enabled) {
      return { configured, connected: false, hasGmail: false, googleEmail: null }
    }

    const scopeStr = String(data.scope || '')
    const hasRead = scopeStr.includes('gmail.readonly') || scopeStr.includes('mail.google.com')
    const hasSend = scopeStr.includes('gmail.send') || scopeStr.includes('mail.google.com')

    return {
      configured,
      connected: true,
      hasGmail: hasRead && hasSend,
      googleEmail: data.google_email || null,
    }
  } catch {
    return { configured, connected: false, hasGmail: false, googleEmail: null }
  }
}

/**
 * Removes a user's stored Google integration.
 */
export async function disconnectGoogleIntegration(userId: string): Promise<void> {
  const admin = await createAdminClient()

  // Remove Google-synced meetings for this user so old account events don't linger
  await admin
    .from('erp_meetings')
    .delete()
    .eq('organizer_id', userId)
    .eq('synced_with_google', true)

  const { error } = await admin
    .from('user_google_integrations')
    .delete()
    .eq('user_id', userId)

  if (error) {
    throw new Error(`Failed to disconnect Google integration: ${error.message}`)
  }
}

/**
 * Returns a valid (auto-refreshed if expired/expiring) access token for the user.
 * Returns null if the user has not connected Google or OAuth is unconfigured.
 */
export async function getValidGoogleAccessToken(userId: string): Promise<string | null> {
  const config = getGoogleOAuthConfig()
  if (!config) return null

  const admin = await createAdminClient()
  const { data: row, error } = await admin
    .from('user_google_integrations')
    .select('user_id, google_email, encrypted_access_token, encrypted_refresh_token, token_expires_at, scope, sync_enabled, created_at, updated_at')
    .eq('user_id', userId)
    .maybeSingle<StoredGoogleIntegrationRow>()

  if (error) {
    throw new Error(`Failed to load Google integration: ${error.message}`)
  }
  if (!row || !row.sync_enabled) {
    return null
  }

  const expiresAtMs = new Date(row.token_expires_at).getTime()
  const needsRefresh = !Number.isFinite(expiresAtMs) || expiresAtMs - Date.now() <= TOKEN_REFRESH_BUFFER_MS

  if (!needsRefresh) {
    return decryptToken(row.encrypted_access_token)
  }

  const refreshToken = decryptToken(row.encrypted_refresh_token)
  const refreshRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })

  if (!refreshRes.ok) {
    throw new Error('Google access expired or revoked. Please reconnect Google Calendar.')
  }

  const tokenData = (await refreshRes.json()) as {
    access_token?: string
    expires_in?: number
    refresh_token?: string
  }

  if (!tokenData.access_token) {
    throw new Error('Google refresh response did not return an access token')
  }

  const newExpiresAtIso = new Date(
    Date.now() + (typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600) * 1000
  ).toISOString()

  const updatePayload: Record<string, string> = {
    encrypted_access_token: encryptToken(tokenData.access_token),
    token_expires_at: newExpiresAtIso,
    updated_at: new Date().toISOString(),
  }

  if (tokenData.refresh_token) {
    updatePayload.encrypted_refresh_token = encryptToken(tokenData.refresh_token)
  }

  await admin
    .from('user_google_integrations')
    .update(updatePayload)
    .eq('user_id', userId)

  return tokenData.access_token
}

/**
 * Creates a Google Calendar event (optionally with auto-generated Google Meet link).
 */
export async function createGoogleCalendarEvent(
  userId: string,
  input: GoogleCalendarEventPayloadInput
): Promise<{ event: GoogleCalendarEventResponse; meetLink: string | null }> {
  const accessToken = await getValidGoogleAccessToken(userId)
  if (!accessToken) {
    throw new Error('Google Calendar is not connected')
  }

  const { body, conferenceDataVersion } = buildGoogleCalendarEventPayload(input)
  const url = `${GOOGLE_CALENDAR_BASE}/calendars/primary/events?conferenceDataVersion=${conferenceDataVersion}&sendUpdates=all`

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Google Calendar event creation failed (${res.status}): ${errText}`)
  }

  const event = (await res.json()) as GoogleCalendarEventResponse
  return {
    event,
    meetLink: extractMeetLinkFromEvent(event),
  }
}

/**
 * Updates an existing Google Calendar event (best-effort caller handles warnings).
 */
export async function updateGoogleCalendarEvent(
  userId: string,
  googleEventId: string,
  input: GoogleCalendarEventPayloadInput
): Promise<{ event: GoogleCalendarEventResponse; meetLink: string | null }> {
  const accessToken = await getValidGoogleAccessToken(userId)
  if (!accessToken) {
    throw new Error('Google Calendar is not connected')
  }

  const { body, conferenceDataVersion } = buildGoogleCalendarEventPayload(input)
  const url = `${GOOGLE_CALENDAR_BASE}/calendars/primary/events/${encodeURIComponent(googleEventId)}?conferenceDataVersion=${conferenceDataVersion}&sendUpdates=all`

  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Google Calendar event update failed (${res.status}): ${errText}`)
  }

  const event = (await res.json()) as GoogleCalendarEventResponse
  return {
    event,
    meetLink: extractMeetLinkFromEvent(event),
  }
}

/**
 * Deletes an existing Google Calendar event (best-effort).
 */
export async function deleteGoogleCalendarEvent(
  userId: string,
  googleEventId: string
): Promise<void> {
  const accessToken = await getValidGoogleAccessToken(userId)
  if (!accessToken) {
    throw new Error('Google Calendar is not connected')
  }

  const url = `${GOOGLE_CALENDAR_BASE}/calendars/primary/events/${encodeURIComponent(googleEventId)}?sendUpdates=all`
  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  })

  // 404/410 means already deleted on Google side
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Google Calendar event deletion failed (${res.status}): ${errText}`)
  }
}

/**
 * Lists upcoming Google Calendar events starting from `timeMinIso`.
 */
export async function listGoogleCalendarEvents(
  userId: string,
  timeMinIso: string,
  maxResults: number = 100
): Promise<GoogleCalendarEventResponse[]> {
  const accessToken = await getValidGoogleAccessToken(userId)
  if (!accessToken) {
    throw new Error('Google Calendar is not connected')
  }

  const params = new URLSearchParams({
    timeMin: timeMinIso,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(maxResults),
  })

  const url = `${GOOGLE_CALENDAR_BASE}/calendars/primary/events?${params.toString()}`
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Google Calendar sync failed (${res.status}): ${errText}`)
  }

  const data = (await res.json()) as { items?: GoogleCalendarEventResponse[] }
  return Array.isArray(data.items) ? data.items : []
}
