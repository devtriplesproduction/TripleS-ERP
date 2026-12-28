import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isPublicRoute } from '@/config/rbac'
import { extractUserFromCookies } from '@/lib/utils/auth-token'
import { isSessionRevokedDistributed } from '@/lib/utils/audit-logger'
import {
  isClientLoginSweepCookie,
  isSafeInternalRedirectPath,
  isStaleAuthOrErpCookie,
  isSupabaseAuthCookie,
  MAX_FORWARDED_SEARCH_LENGTH,
} from '@/lib/utils/cookie-hygiene'

function redirectToLogin(
  request: NextRequest,
  pathname: string,
  options?: { revoked?: boolean }
): NextResponse {
  const loginUrl = new URL('/login', request.url)
  if (options?.revoked) {
    loginUrl.searchParams.set('revoked', '1')
  } else if (isSafeInternalRedirectPath(pathname)) {
    loginUrl.searchParams.set('redirect', pathname)
  }

  const redirectResponse = NextResponse.redirect(loginUrl)
  const isProd = process.env.NODE_ENV === 'production'
  const seen = new Set<string>()
  for (const cookie of request.cookies.getAll()) {
    if (!seen.has(cookie.name) && isStaleAuthOrErpCookie(cookie.name)) {
      seen.add(cookie.name)
      redirectResponse.cookies.set(cookie.name, '', {
        path: '/',
        maxAge: 0,
        secure: isProd,
      })
    }
  }
  return redirectResponse
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Allow robots.txt, PWA manifest, service worker, offline fallback, and Digital Asset Links
  if (
    pathname === '/robots.txt' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/sw.js' ||
    pathname === '/offline.html' ||
    pathname.startsWith('/.well-known/')
  ) {
    const res = NextResponse.next()
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet, noimageindex')
    return res
  }

  // Allow public routes
  if (isPublicRoute(pathname)) {
    const res = NextResponse.next()
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet, noimageindex')
    return res
  }

  // Allow static assets and API routes
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/favicon') ||
    pathname.match(/\.(png|jpg|jpeg|gif|svg|ico|webp|css|js|apk)$/)
  ) {
    return NextResponse.next()
  }

  const supabaseUrl = (
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
  )?.trim().replace(/^["']|["']$/g, '')
  const supabaseAnonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_KEY
  )?.trim().replace(/^["']|["']$/g, '')

  // If Supabase environment variables are missing, redirect to /login instead of crashing
  if (!supabaseUrl || !supabaseAnonKey) {
    console.warn('[Proxy] Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY')
    if (pathname === '/login') {
      return NextResponse.next()
    }
    return redirectToLogin(request, pathname)
  }

  try {
    let response = NextResponse.next({
      request: { headers: request.headers },
    })

    const supabase = createServerClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              request.cookies.set(name, value)
            )
            response = NextResponse.next({
              request: { headers: request.headers },
            })
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            )
          },
        },
      }
    )

    // Server Actions handling:
    // If request is a Server Action (contains 'next-action' header), NEVER issue NextResponse.redirect().
    // Next.js Server Actions communicate using Flight RSC protocol over POST requests.
    // Returning an HTTP redirect (307/308) or HTML from middleware causes the client router
    // to fail with: "An unexpected response was received from the server."
    // All Server Actions enforce auth and authorization internally via getCurrentUser/requireAuth/requireRole.
    const isServerAction = request.headers.has('next-action')
    if (isServerAction) {
      const allCookies = request.cookies.getAll()
      const cookieUser = extractUserFromCookies(allCookies)
      if (cookieUser && !cookieUser.isDeactivated) {
        const actionHeaders = new Headers(request.headers)
        if (cookieUser.sessionId) {
          actionHeaders.set('x-session-id', cookieUser.sessionId)
        }
        if (!cookieUser.sessionId || !(await isSessionRevokedDistributed(cookieUser.sessionId))) {
          actionHeaders.set('x-user-id', cookieUser.userId)
          if (cookieUser.userEmail) {
            actionHeaders.set('x-user-email', cookieUser.userEmail)
          }
        }
        return NextResponse.next({
          request: { headers: actionHeaders },
        })
      }
      return response
    }

    // Fast-path: Check for presence of valid Supabase auth cookie before performing remote network call
    const allCookies = request.cookies.getAll()
    const hasAuthCookie = allCookies.some(c => /^sb-[a-zA-Z0-9_-]+-auth-token(?:\.\d+)?$/.test(c.name))

    // Not authenticated -> redirect to login immediately without remote network round-trip
    if (!hasAuthCookie) {
      return redirectToLogin(request, pathname)
    }

    const cookieUser = extractUserFromCookies(allCookies)

    // Deactivated account -> revoke ERP access and redirect
    if (cookieUser?.isDeactivated) {
      return NextResponse.redirect(new URL('/access-disabled', request.url))
    }

    // Revoked session -> clear auth cookies and force immediate re-login
    if (cookieUser?.sessionId && (await isSessionRevokedDistributed(cookieUser.sessionId))) {
      return redirectToLogin(request, pathname, { revoked: true })
    }

    let activeUser: { id: string; email?: string } | null = null

    // If local token is valid and not expiring soon (>2 mins remaining), bypass remote getUser() network call
    if (cookieUser && cookieUser.exp && cookieUser.exp * 1000 - Date.now() > 120_000) {
      activeUser = {
        id: cookieUser.userId,
        email: cookieUser.userEmail,
      }
    } else {
      // Local token missing, expired, expiring soon, or failed to parse:
      // Delegate to official Supabase server client (safe fallback)
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        return redirectToLogin(request, pathname)
      }
      if (user.app_metadata?.deactivated || user.banned_until) {
        return NextResponse.redirect(new URL('/access-disabled', request.url))
      }
      activeUser = {
        id: user.id,
        email: user.email || (cookieUser?.userEmail || ''),
      }
    }

    // For root path, redirect authenticated users directly to dashboard
    if (pathname === '/') {
      return NextResponse.redirect(new URL('/dashboard', request.url))
    }

    // Canonical Route Migration Redirections
    const legacyToCanonicalMap: Record<string, string> = {
      '/hr/onboarding': '/employees',
      '/hr/onboarding/add': '/employees/add',
      '/hr/leave': '/leave',
      '/super-admin/leave': '/leave',
      '/hr/employee-leave': '/leave',
      '/hr/holidays': '/holidays',
      '/admin-holiday': '/holidays',
      '/employee-holiday': '/holidays',
      '/hr/payroll': '/payroll',
      '/admin-payroll': '/payroll',
      '/hr/attendance': '/attendance',
      '/super-admin/attendance': '/attendance',
      '/admin-eod': '/eod',
      '/employee-eod': '/eod',
    }

    let targetCanonical: string | null = legacyToCanonicalMap[pathname] || null
    if (!targetCanonical) {
      if (pathname.startsWith('/hr/onboarding/')) {
        targetCanonical = pathname.replace('/hr/onboarding/', '/employees/')
      } else if (pathname.startsWith('/hr/attendance/')) {
        targetCanonical = pathname.replace('/hr/attendance/', '/attendance/')
      } else if (pathname.startsWith('/super-admin/attendance/')) {
        targetCanonical = pathname.replace('/super-admin/attendance/', '/attendance/')
      }
    }

    if (targetCanonical) {
      const targetUrl = new URL(targetCanonical, request.url)
      targetUrl.search = request.nextUrl.search
      return NextResponse.redirect(targetUrl)
    }

    // Forward verified user identity and request path/query via request headers so downstream
    // Server Components (e.g. ERPLayout and page components) can enforce view-level access
    // before streaming starts and avoid redundant getUser network round-trips.
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set('x-user-id', activeUser.id)
    requestHeaders.set('x-pathname', pathname)
    if (request.nextUrl.search && request.nextUrl.search.length <= MAX_FORWARDED_SEARCH_LENGTH) {
      requestHeaders.set('x-search', request.nextUrl.search)
    } else {
      requestHeaders.delete('x-search')
    }
    if (activeUser.email) {
      requestHeaders.set('x-user-email', activeUser.email)
    }
    if (cookieUser?.sessionId) {
      requestHeaders.set('x-session-id', cookieUser.sessionId)
    }

    const finalResponse = NextResponse.next({
      request: { headers: requestHeaders },
    })

    // Preserve any cookies set/refreshed by Supabase client (deduplicated by name)
    const dedupedCookies = new Map<string, ReturnType<typeof response.cookies.getAll>[number]>()
    for (const cookie of response.cookies.getAll()) {
      dedupedCookies.set(cookie.name, cookie)
    }
    const refreshedAuthCookieNames = new Set<string>()
    for (const { name, value, ...options } of dedupedCookies.values()) {
      if (isSupabaseAuthCookie(name)) {
        refreshedAuthCookieNames.add(name)
      }
      finalResponse.cookies.set(name, value, options as any)
    }

    // Proactively sweep obsolete non-auth cookies (erp_cleared_*, sb-*-code-verifier*) and any
    // orphan auth chunks left behind after JWT compaction so Cookie headers never bloat past
    // Hostinger hcdn's limit and trigger 400 Bad Request.
    const isProd = process.env.NODE_ENV === 'production'
    const swept = new Set<string>()
    for (const cookie of allCookies) {
      if (swept.has(cookie.name) || dedupedCookies.has(cookie.name)) continue
      const isObsolete = isClientLoginSweepCookie(cookie.name)
      const isOrphanAuthChunk =
        refreshedAuthCookieNames.size > 0 &&
        isSupabaseAuthCookie(cookie.name) &&
        !refreshedAuthCookieNames.has(cookie.name)
      if (isObsolete || isOrphanAuthChunk) {
        swept.add(cookie.name)
        finalResponse.cookies.set(cookie.name, '', {
          path: '/',
          maxAge: 0,
          secure: isProd,
        })
      }
    }

    return finalResponse
  } catch (err) {
    console.error('[Proxy] Error executing proxy:', err)
    return redirectToLogin(request, pathname)
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (logo.png etc.)
     */
    '/((?!_next/static|_next/image|favicon\\.ico|\\.well-known|manifest\\.webmanifest|sw\\.js|offline\\.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|apk)$).*)',
  ],
}