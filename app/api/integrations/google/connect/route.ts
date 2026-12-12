import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import {
  buildGoogleConsentUrl,
  isGoogleOAuthConfigured,
} from '@/lib/services/google-calendar.service'
import { signOAuthState } from '@/lib/utils/token-crypto'

const OAUTH_STATE_COOKIE = 'erp_google_oauth_state'

export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(new URL('/meetings?google=not_configured', request.url))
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
    return NextResponse.redirect(new URL('/meetings?google=error', request.url))
  }
}
