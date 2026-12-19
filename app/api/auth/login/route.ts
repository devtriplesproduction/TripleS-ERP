import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { performLogin, validateSupabaseEnv } from '@/lib/services/auth-login.service'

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

    const pendingCookies: Array<{ name: string; value: string; options?: CookieOptions }> = []

    const supabase = createServerClient(envCheck.url, envCheck.anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            pendingCookies.push({ name, value, options })
          })
        },
      },
    })

    const result = await performLogin(email, password, {
      supabase,
      headerStore: request.headers,
    })

    const response = NextResponse.json(result, {
      status: result.success ? 200 : 401,
    })

    for (const { name, value, options } of pendingCookies) {
      response.cookies.set(name, value, options)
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
