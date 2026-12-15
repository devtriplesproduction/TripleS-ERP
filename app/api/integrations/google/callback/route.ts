import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getCurrentUser } from '@/lib/auth'
import {
  exchangeCodeForGoogleTokens,
  saveGoogleIntegration,
} from '@/lib/services/google-calendar.service'
import { verifyOAuthState } from '@/lib/utils/token-crypto'
import { withApiTiming } from '@/lib/utils/api-timing'

const OAUTH_STATE_COOKIE = 'erp_google_oauth_state'
const OAUTH_NEXT_COOKIE = 'erp_google_oauth_next'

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

function redirectWithCleanup(request: Request, query: string, nextPath: string = '/settings') {
  const safePath =
    nextPath.startsWith('/sales') || nextPath.startsWith('/meetings') || nextPath.startsWith('/settings')
      ? nextPath
      : '/settings'
  const sep = safePath.includes('?') ? '&' : '?'
  const response = NextResponse.redirect(new URL(`${safePath}${sep}${query}`, getPublicOrigin(request)))
  response.cookies.set(OAUTH_STATE_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/integrations/google',
    maxAge: 0,
  })
  response.cookies.set(OAUTH_NEXT_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/integrations/google',
    maxAge: 0,
  })
  return response
}

export const GET = withApiTiming('/api/integrations/google/callback', async (request: Request) => {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.redirect(new URL('/login', getPublicOrigin(request)))
  }

  const cookieStore = await cookies()
  const expectedNonce = cookieStore.get(OAUTH_STATE_COOKIE)?.value
  const nextPath = cookieStore.get(OAUTH_NEXT_COOKIE)?.value || '/meetings'

  const { searchParams } = new URL(request.url)
  const oauthError = searchParams.get('error')
  if (oauthError) {
    return redirectWithCleanup(request, 'google=cancelled', nextPath)
  }

  const code = searchParams.get('code')
  const state = searchParams.get('state')

  if (!code || !verifyOAuthState(state, user.id, expectedNonce)) {
    return redirectWithCleanup(request, 'google=invalid_state', nextPath)
  }

  try {
    const tokens = await exchangeCodeForGoogleTokens(code)
    await saveGoogleIntegration({
      userId: user.id,
      googleEmail: tokens.googleEmail,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAtIso: tokens.expiresAtIso,
      scope: tokens.scope,
    })

    return redirectWithCleanup(request, 'google=connected', nextPath)
  } catch (err) {
    console.error('[Google OAuth Callback] Error:', err instanceof Error ? err.message : err)
    return redirectWithCleanup(request, 'google=error', nextPath)
  }
})
