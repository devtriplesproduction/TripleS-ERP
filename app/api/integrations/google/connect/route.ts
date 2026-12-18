import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import {
  buildGoogleConsentUrl,
  isGoogleOAuthConfigured,
} from '@/lib/services/google-calendar.service'
import { signOAuthState } from '@/lib/utils/token-crypto'
import { withApiTiming } from '@/lib/utils/api-timing'

const OAUTH_STATE_COOKIE = 'erp_google_oauth_state'
const OAUTH_NEXT_COOKIE = 'erp_google_oauth_next'
const OAUTH_COOKIE_MAX_AGE = 600 // 10 minutes

function clearOAuthCookies(response: NextResponse) {
  const cookieOpts = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  }
  response.cookies.set(OAUTH_STATE_COOKIE, '', cookieOpts)
  response.cookies.set(OAUTH_NEXT_COOKIE, '', cookieOpts)
  return response
}

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/settings'
  }
  if (raw.startsWith('/sales') || raw.startsWith('/meetings') || raw.startsWith('/settings')) {
    return raw
  }
  return '/settings'
}

function getPublicOrigin(request: Request): string {
  const configured = process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim()
  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      // Fallback to forwarded headers
    }
  }
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const host = forwardedHost || request.headers.get('host')?.split(',')[0]?.trim()
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  if (host && !host.startsWith('0.0.0.0')) {
    const proto = forwardedProto || (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https')
    return `${proto}://${host}`
  }
  return new URL(request.url).origin
}

export const GET = withApiTiming('/api/integrations/google/connect', async (request: Request) => {
  const origin = getPublicOrigin(request)
  const user = await getCurrentUser()
  if (!user) {
    return clearOAuthCookies(NextResponse.redirect(new URL('/login', origin)))
  }

  const { searchParams } = new URL(request.url)
  const includeGmail = searchParams.get('gmail') === '1' || searchParams.get('scope') === 'sales'
  const nextPath = sanitizeNextPath(searchParams.get('next'))

  if (!isGoogleOAuthConfigured()) {
    return clearOAuthCookies(NextResponse.redirect(new URL(`${nextPath}?google=not_configured`, origin)))
  }

  try {
    const { state, nonce } = signOAuthState(user.id)
    const consentUrl = buildGoogleConsentUrl(state, includeGmail)

    const response = NextResponse.redirect(consentUrl)
    response.cookies.set(OAUTH_STATE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: OAUTH_COOKIE_MAX_AGE,
    })
    response.cookies.set(OAUTH_NEXT_COOKIE, nextPath, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: OAUTH_COOKIE_MAX_AGE,
    })
    return response
  } catch (err) {
    console.error('[Google OAuth Connect] Error:', err instanceof Error ? err.message : err)
    return clearOAuthCookies(NextResponse.redirect(new URL(`${nextPath}?google=error`, origin)))
  }
})
