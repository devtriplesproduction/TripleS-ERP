/**
 * TripleS ERP — Robust Local Supabase Auth Cookie & JWT Parser
 *
 * Extracts authenticated user claims directly from request cookies in <0.01ms.
 * Safely handles chunked cookies, url-encoded cookies, and ignores PKCE code verifiers.
 */

export interface DecodedAuthToken {
  userId: string
  userEmail: string
  sessionId?: string
  exp?: number
  isDeactivated: boolean
  app_metadata?: Record<string, any>
  banned_until?: string | null
}

/**
 * Extracts the Supabase `session_id` claim from a raw JWT access token.
 */
export function extractSessionIdFromAccessToken(accessToken?: string | null): string | null {
  if (!accessToken) return null
  try {
    const parts = accessToken.split('.')
    if (parts.length < 2) return null
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    return typeof claims?.session_id === 'string' ? claims.session_id : null
  } catch {
    return null
  }
}

/**
 * Extracts and decodes the Supabase access token from chunked or standard request cookies.
 * Returns null if no auth cookies exist, or if the token is malformed or expired.
 */
export function extractUserFromCookies(
  cookies: { name: string; value: string }[] | Iterable<{ name: string; value: string }>
): DecodedAuthToken | null {
  const cookieList = Array.isArray(cookies) ? cookies : Array.from(cookies)

  // Strictly match only actual auth token cookies, excluding -code-verifier and other suffixes
  const authCookies = cookieList
    .filter(c => /^sb-[a-zA-Z0-9_-]+-auth-token(?:\.\d+)?$/.test(c.name))
    .sort((a, b) => {
      const matchA = a.name.match(/\.(\d+)$/)
      const matchB = b.name.match(/\.(\d+)$/)
      const idxA = matchA ? parseInt(matchA[1], 10) : 0
      const idxB = matchB ? parseInt(matchB[1], 10) : 0
      return idxA - idxB
    })

  if (authCookies.length === 0) return null

  // If chunked cookies exist (.0, .1, etc.), use only chunked cookies to prevent concatenating with duplicate unchunked cookie
  const chunkedCookies = authCookies.filter(c => /\.\d+$/.test(c.name))
  const targetCookies = chunkedCookies.length > 0 ? chunkedCookies : authCookies

  if (targetCookies.length === 0) return null

  let rawValue = targetCookies.map(c => c.value).join('')

  // Normalize quotes and url encoding
  if (rawValue.startsWith('"') && rawValue.endsWith('"')) {
    rawValue = rawValue.slice(1, -1)
  }
  if (rawValue.includes('%')) {
    try {
      rawValue = decodeURIComponent(rawValue)
    } catch {}
  }
  if (rawValue.startsWith('"') && rawValue.endsWith('"')) {
    rawValue = rawValue.slice(1, -1)
  }

  let decodedPayload = rawValue
  if (rawValue.startsWith('base64-')) {
    try {
      decodedPayload = Buffer.from(rawValue.slice(7), 'base64url').toString('utf8')
    } catch {
      try {
        decodedPayload = Buffer.from(rawValue.slice(7), 'base64').toString('utf8')
      } catch {}
    }
  }

  let accessToken = ''
  try {
    const parsed = JSON.parse(decodedPayload)
    if (Array.isArray(parsed) && typeof parsed[0] === 'string') {
      accessToken = parsed[0]
    } else if (parsed && typeof parsed.access_token === 'string') {
      accessToken = parsed.access_token
    }
  } catch {}

  if (!accessToken) {
    const match = decodedPayload.match(/eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/)
    if (match) {
      accessToken = match[0]
    }
  }

  if (!accessToken) return null

  try {
    const parts = accessToken.split('.')
    if (parts.length < 2) return null
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    if (claims && claims.sub) {
      if (claims.exp && claims.exp * 1000 < Date.now()) {
        return null // Token expired
      }
      const appMeta = (claims.app_metadata as Record<string, any>) || {}
      const isDeactivated = Boolean(appMeta.deactivated || claims.banned_until)
      return {
        userId: claims.sub as string,
        userEmail: (claims.email as string) || '',
        sessionId: typeof claims.session_id === 'string' ? claims.session_id : undefined,
        exp: typeof claims.exp === 'number' ? claims.exp : undefined,
        isDeactivated,
        app_metadata: appMeta,
        banned_until: claims.banned_until || null,
      }
    }
  } catch {
    return null
  }

  return null
}
