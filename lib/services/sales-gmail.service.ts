import {
  getGoogleGmailStatus,
  getValidGoogleAccessToken,
} from '@/lib/services/google-calendar.service'
import type { SalesGmailMessage } from '@/types/sales'

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me'

interface GmailMessageListResponse {
  messages?: Array<{ id: string; threadId: string }>
}

interface GmailMessageDetailResponse {
  id: string
  threadId: string
  snippet?: string
  internalDate?: string
  labelIds?: string[]
  payload?: {
    headers?: Array<{ name?: string; value?: string }>
  }
}

function getHeaderValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string
): string {
  if (!headers) return ''
  const target = name.toLowerCase()
  return headers.find((h) => h.name?.toLowerCase() === target)?.value || ''
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

export interface FetchLeadGmailResult {
  connected: boolean
  hasGmail: boolean
  googleEmail: string | null
  messages: SalesGmailMessage[]
  error?: string
}

/**
 * Fetches recent Gmail messages sent to or received from `leadEmail` using the
 * user's connected Google OAuth token. Degrades gracefully if disconnected or lacking Gmail scopes.
 */
export async function fetchLeadGmailMessages(
  userId: string,
  leadEmail: string,
  maxResults: number = 15
): Promise<FetchLeadGmailResult> {
  const status = await getGoogleGmailStatus(userId)
  if (!status.connected) {
    return {
      connected: false,
      hasGmail: false,
      googleEmail: null,
      messages: [],
    }
  }
  if (!status.hasGmail) {
    return {
      connected: true,
      hasGmail: false,
      googleEmail: status.googleEmail,
      messages: [],
      error: 'Reconnect Google to grant Gmail read & send permissions.',
    }
  }

  const accessToken = await getValidGoogleAccessToken(userId)
  if (!accessToken) {
    return {
      connected: false,
      hasGmail: false,
      googleEmail: status.googleEmail,
      messages: [],
      error: 'Google session expired. Please reconnect.',
    }
  }

  const query = `from:${leadEmail} OR to:${leadEmail}`
  const listUrl = `${GMAIL_API_BASE}/messages?q=${encodeURIComponent(query)}&maxResults=${maxResults}`
  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  if (!listRes.ok) {
    if (listRes.status === 401 || listRes.status === 403) {
      return {
        connected: true,
        hasGmail: false,
        googleEmail: status.googleEmail,
        messages: [],
        error: 'Gmail permissions not granted. Please reconnect Google for Gmail.',
      }
    }
    const errText = await listRes.text().catch(() => '')
    throw new Error(`Gmail list failed (${listRes.status}): ${errText}`)
  }

  const listData = (await listRes.json()) as GmailMessageListResponse
  const messageRefs = Array.isArray(listData.messages) ? listData.messages : []
  if (messageRefs.length === 0) {
    return {
      connected: true,
      hasGmail: true,
      googleEmail: status.googleEmail,
      messages: [],
    }
  }

  const details = await Promise.all(
    messageRefs.slice(0, maxResults).map(async (ref) => {
      const detailUrl = `${GMAIL_API_BASE}/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`
      const res = await fetch(detailUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!res.ok) return null
      return (await res.json()) as GmailMessageDetailResponse
    })
  )

  const normalizedLeadEmail = leadEmail.trim().toLowerCase()
  const messages: SalesGmailMessage[] = []

  for (const item of details) {
    if (!item) continue
    const headers = item.payload?.headers
    const subject = getHeaderValue(headers, 'Subject') || '(No Subject)'
    const from = getHeaderValue(headers, 'From')
    const to = getHeaderValue(headers, 'To')
    const headerDate = getHeaderValue(headers, 'Date')
    const isoDate = item.internalDate
      ? new Date(Number(item.internalDate)).toISOString()
      : headerDate || new Date().toISOString()

    const isInbound = from.toLowerCase().includes(normalizedLeadEmail)
    messages.push({
      id: item.id,
      threadId: item.threadId,
      subject,
      from,
      to,
      date: isoDate,
      snippet: item.snippet || '',
      bodyPreview: item.snippet || '',
      direction: isInbound ? 'inbound' : 'outbound',
    })
  }

  messages.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

  return {
    connected: true,
    hasGmail: true,
    googleEmail: status.googleEmail,
    messages,
  }
}

/**
 * Sends an email via Gmail API using the connected Google account.
 */
export async function sendLeadGmailMessage(
  userId: string,
  params: {
    to: string
    subject: string
    body: string
  }
): Promise<{ messageId: string; threadId: string }> {
  const status = await getGoogleGmailStatus(userId)
  if (!status.connected || !status.hasGmail) {
    throw new Error('Gmail is not connected. Please connect Google with Gmail permissions.')
  }

  const accessToken = await getValidGoogleAccessToken(userId)
  if (!accessToken) {
    throw new Error('Google access token is unavailable. Please reconnect Google.')
  }

  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim()
  const safeTo = params.to.replace(/[\r\n]+/g, '').trim()

  const mimeLines = [
    `To: ${safeTo}`,
    ...(status.googleEmail ? [`From: ${status.googleEmail}`] : []),
    `Subject: ${safeSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.body,
  ]

  const raw = encodeBase64Url(mimeLines.join('\r\n'))

  const res = await fetch(`${GMAIL_API_BASE}/messages/send`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Failed to send email via Gmail (${res.status}): ${errText}`)
  }

  const data = (await res.json()) as { id: string; threadId: string }
  return {
    messageId: data.id,
    threadId: data.threadId,
  }
}
