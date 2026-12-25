import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { performLogin, validateSupabaseEnv } from '@/lib/services/auth-login.service'
import { isClientLoginSweepCookie, isSupabaseAuthCookie } from '@/lib/utils/cookie-hygiene'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const email = typeof body?.email === 'string' ? body.email : ''
    const password = typeof body?.password === 'string' ? body.password : ''

    const envCheck = validateSupabaseEnv()
    if (!envCheck.ok) {
      return NextResponse.json(
        { success: false, error: envCheck.error },
        { status: 500 }
      )
    }

    const pendingCookies = new Map<string, { name: string; value: string; options?: CookieOptions }>()

    const supabase = createServerClient(envCheck.url, envCheck.anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          const setsAuthCookie = cookiesToSet.some(({ name }) =>
            /^sb-[a-zA-Z0-9_-]+-auth-token(?:\.\d+)?$/.test(name)
          )
          if (setsAuthCookie) {
            for (const key of Array.from(pendingCookies.keys())) {
              if (/^sb-[a-zA-Z0-9_-]+-auth-token(?:\.\d+)?$/.test(key)) {
                pendingCookies.delete(key)
              }
            }
          }
          cookiesToSet.forEach(({ name, value, options }) => {
            pendingCookies.set(name, { name, value, options })
          })
        },
      },
    })

    const result = await performLogin(email, password, {
      supabase,
      headerStore: request.headers,
      includeSessionTokens: true,
    })

    const totalCookieBytes = Array.from(pendingCookies.values()).reduce(
      (sum, c) => sum + c.name.length + c.value.length + 128,
      0
    )

    // Hostinger hcdn/Nginx returns HTTP 500 HTML when Set-Cookie headers exceed ~4KB.
    // When auth cookies exceed 3KB, defer cookie writing to the browser client via setSession().
    const deferCookiesToClient =
      result.success &&
      totalCookieBytes > 3000 &&
      Boolean(result.sessionTokens?.access_token && result.sessionTokens?.refresh_token)

    const responseBody = deferCookiesToClient
      ? { success: true, session: result.sessionTokens }
      : { success: result.success, ...(result.error ? { error: result.error } : {}) }

    const response = NextResponse.json(responseBody, {
      status: result.success ? 200 : 401,
    })

    if (!deferCookiesToClient) {
      for (const { name, value, options } of pendingCookies.values()) {
        response.cookies.set(name, value, options)
      }

      const isProd = process.env.NODE_ENV === 'production'
      const hasNewAuthCookies = Array.from(pendingCookies.keys()).some(isSupabaseAuthCookie)
      const swept = new Set<string>()
      for (const cookie of request.cookies.getAll()) {
        if (swept.has(cookie.name) || pendingCookies.has(cookie.name)) continue
        const isObsolete = isClientLoginSweepCookie(cookie.name)
        const isOrphanAuthChunk = hasNewAuthCookies && isSupabaseAuthCookie(cookie.name)
        if (isObsolete || isOrphanAuthChunk) {
          swept.add(cookie.name)
          response.cookies.set(cookie.name, '', {
            path: '/',
            maxAge: 0,
            secure: isProd,
          })
        }
      }
    }

    return response
  } catch (err) {
    const errorObj = err as { message?: string; code?: string | number; stack?: string } | null
    console.error('[POST /api/auth/login] Unhandled error:', {
      message: errorObj?.message,
      code: errorObj?.code,
      stack: errorObj?.stack,
    })
    return NextResponse.json(
      {
        success: false,
        error: 'Unable to complete sign-in right now. Please try again or contact support.',
      },
      { status: 500 }
    )
  }
}
