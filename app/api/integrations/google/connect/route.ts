import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import {
  buildGoogleConsentUrl,
  isGoogleOAuthConfigured,
} from '@/lib/services/google-calendar.service'
import { signOAuthState } from '@/lib/utils/token-crypto'

const OAUTH_STATE_COOKIE = 'erp_google_oauth_state'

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

export async function GET(request: Request) {
  const origin = getPublicOrigin(request)
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.redirect(new URL('/login', origin))
  }

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(new URL('/meetings?google=not_configured', origin))
  }

  try {
    const { state, nonce } = signOAuthState(user.id)
    const consentUrl = buildGoogleConsentUrl(state)

    const response = NextResponse.redirect(consentUrl)
    response.cookies.set(OAUTH_STATE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/api/integrations/google',
      maxAge: 60 * 15, // 15 minutes
    })
    return response
  } catch (err) {
    console.error('[Google OAuth Connect] Error:', err instanceof Error ? err.message : err)
    return NextResponse.redirect(new URL('/meetings?google=error', origin))
  }
}
