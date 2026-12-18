import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import {
  buildCompactUserMetadata,
  isSafeInternalRedirectPath,
  isStaleAuthOrErpCookie,
  isLogoutSweepCookie,
  isClientLoginSweepCookie,
} from '@/lib/utils/cookie-hygiene'

// Mock cookies & headers for server actions
const mockCookieSet = vi.fn()
let mockCookieList: Array<{ name: string; value: string }> = []

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers({
    'x-forwarded-for': '127.0.0.1',
    'user-agent': 'Vitest-Test-Agent',
  })),
  cookies: vi.fn(async () => ({
    getAll: () => mockCookieList,
    set: mockCookieSet,
  })),
}))

const mockRedirect = vi.fn()
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    mockRedirect(url)
    throw new Error(`NEXT_REDIRECT:${url}`)
  },
}))

let mockLoginUser: any = null
const mockSignOut = vi.fn(async () => ({ error: null }))
const mockRefreshSession = vi.fn(async () => ({ data: { session: null }, error: null }))
const mockUpdateUserById = vi.fn(async () => ({ data: { user: null }, error: null }))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: vi.fn(async ({ email }) => ({
        data: {
          user: mockLoginUser || { id: 'user-1', email, app_metadata: {}, user_metadata: {} },
          session: { access_token: 'valid-token' },
        },
        error: null,
      })),
      signOut: mockSignOut,
      refreshSession: mockRefreshSession,
      getUser: vi.fn(async () => ({
        data: { user: null },
        error: null,
      })),
    },
  })),
  createAdminClient: vi.fn(async () => ({
    auth: {
      admin: {
        updateUserById: mockUpdateUserById,
      },
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({
            data: { role: 'Admin', employee_id: 'EMP-001', first_name: 'Test', last_name: 'User', is_hod: false },
            error: null,
          })),
        })),
        or: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        })),
      })),
    })),
  })),
}))

vi.mock('@/lib/utils/audit-logger', () => ({
  logSecurityEvent: vi.fn(async () => ({ id: 'mock-audit-id' })),
  isSessionRevokedDistributed: vi.fn(async () => false),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => null),
}))

vi.mock('@/lib/utils/rate-limiter', () => ({
  checkRateLimit: vi.fn(() => ({ success: true })),
  checkRateLimitDistributed: vi.fn(async () => ({ success: true })),
}))

import { loginAction, logoutAction } from '@/actions/auth.actions'
import { proxy } from '@/proxy'

describe('Cookie & Header Hygiene', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCookieList = []
    mockLoginUser = null
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
  })

  describe('Cookie classification & path validation helpers', () => {
    it('identifies stale auth, verifier, and erp_* cookies', () => {
      expect(isStaleAuthOrErpCookie('sb-abc123-auth-token')).toBe(true)
      expect(isStaleAuthOrErpCookie('sb-abc123-auth-token.0')).toBe(true)
      expect(isStaleAuthOrErpCookie('sb-abc123-auth-token.1')).toBe(true)
      expect(isStaleAuthOrErpCookie('sb-abc123-code-verifier')).toBe(true)
      expect(isStaleAuthOrErpCookie('erp_cleared_notifs')).toBe(true)
      expect(isStaleAuthOrErpCookie('erp_google_oauth_state')).toBe(true)
      expect(isStaleAuthOrErpCookie('erp_google_oauth_next')).toBe(true)
      expect(isStaleAuthOrErpCookie('unrelated_cookie')).toBe(false)

      expect(isLogoutSweepCookie('erp_custom_flag')).toBe(true)
      expect(isClientLoginSweepCookie('erp_cleared_notifs')).toBe(true)
      expect(isClientLoginSweepCookie('sb-xyz-code-verifier')).toBe(true)
      expect(isClientLoginSweepCookie('sb-xyz-auth-token')).toBe(false)
    })

    it('bounds redirect paths to <= 256 chars and safe internal ERP paths', () => {
      expect(isSafeInternalRedirectPath('/dashboard')).toBe(true)
      expect(isSafeInternalRedirectPath('/employees/123')).toBe(true)
      expect(isSafeInternalRedirectPath('/')).toBe(false)
      expect(isSafeInternalRedirectPath('/login')).toBe(false)
      expect(isSafeInternalRedirectPath('//evil.com')).toBe(false)
      expect(isSafeInternalRedirectPath('/\\evil.com')).toBe(false)
      expect(isSafeInternalRedirectPath(`/${'a'.repeat(256)}`)).toBe(false)
      expect(isSafeInternalRedirectPath(`/${'a'.repeat(255)}`)).toBe(true)
    })
  })

  describe('logoutAction cookie sweep', () => {
    it('expires all sb-*-auth-token* chunks, code-verifier, and erp_* cookies', async () => {
      mockCookieList = [
        { name: 'sb-proj-auth-token.0', value: 'chunk0' },
        { name: 'sb-proj-auth-token.1', value: 'chunk1' },
        { name: 'sb-proj-code-verifier', value: 'verifier' },
        { name: 'erp_cleared_notifs', value: '1,2,3' },
        { name: 'erp_google_oauth_state', value: 'state' },
        { name: 'erp_google_oauth_next', value: '/meetings' },
        { name: 'theme', value: 'dark' },
      ]

      await expect(logoutAction()).rejects.toThrow('NEXT_REDIRECT:/login')
      expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' })

      const clearedNames = mockCookieSet.mock.calls.map(([name]) => name)
      expect(clearedNames).toEqual([
        'sb-proj-auth-token.0',
        'sb-proj-auth-token.1',
        'sb-proj-code-verifier',
        'erp_cleared_notifs',
        'erp_google_oauth_state',
        'erp_google_oauth_next',
      ])
      expect(clearedNames).not.toContain('theme')
      for (const [, value, options] of mockCookieSet.mock.calls) {
        expect(value).toBe('')
        expect(options).toMatchObject({ path: '/', maxAge: 0 })
      }
    })
  })

  describe('user_metadata size trimmer', () => {
    it('returns null when user_metadata is compact (<= 1 KB)', () => {
      expect(buildCompactUserMetadata({ role: 'Admin', employee_id: 'EMP-001' })).toBeNull()
    })

    it('preserves role and employee_id while stripping oversized blobs (> 1 KB)', () => {
      const bloated = {
        role: 'Admin',
        employee_id: 'EMP-001',
        first_name: 'Jane',
        last_name: 'Doe',
        avatar_url: `data:image/png;base64,${'A'.repeat(2048)}`,
        profile_photo: 'B'.repeat(1500),
      }
      const compacted = buildCompactUserMetadata(bloated)
      expect(compacted).toEqual({
        role: 'Admin',
        employee_id: 'EMP-001',
        first_name: 'Jane',
        last_name: 'Doe',
      })
    })

    it('loginAction automatically trims oversized user_metadata via updateUserById', async () => {
      mockLoginUser = {
        id: 'bloated-user-1',
        email: 'bloated@triplesproduction.com',
        app_metadata: {},
        user_metadata: {
          role: 'Employee',
          employee_id: 'EMP-042',
          avatar_url: `data:image/png;base64,${'X'.repeat(2048)}`,
        },
      }

      const result = await loginAction('bloated@triplesproduction.com', 'ValidPass123!')
      expect(result.success).toBe(true)
      expect(mockUpdateUserById).toHaveBeenCalledWith('bloated-user-1', {
        user_metadata: {
          role: 'Employee',
          employee_id: 'EMP-042',
        },
      })
      expect(mockRefreshSession).toHaveBeenCalled()
    })
  })

  describe('proxy.ts redirect bounding and stale cookie cleanup', () => {
    it('omits oversized redirect query param (>256 chars) and expires stale erp_* cookies', async () => {
      const longPath = `/projects/${'a'.repeat(300)}`
      const req = new NextRequest(`https://office.triplesproduction.com${longPath}`, {
        headers: {
          cookie: 'erp_cleared_notifs=abc; erp_google_oauth_state=stale; sb-proj-code-verifier=cv',
        },
      })

      const res = await proxy(req)
      expect(res.status).toBe(307)
      const location = res.headers.get('location') || ''
      expect(location).toBe('https://office.triplesproduction.com/login')
      expect(location).not.toContain('redirect=')

      const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : []
      const cookieHeaderText = setCookies.join('\n')
      expect(cookieHeaderText).toContain('erp_cleared_notifs=;')
      expect(cookieHeaderText).toContain('erp_google_oauth_state=;')
      expect(cookieHeaderText).toContain('sb-proj-code-verifier=;')
    })

    it('attaches bounded redirect path without copying huge query strings', async () => {
      const req = new NextRequest(
        `https://office.triplesproduction.com/employees?huge=${'q'.repeat(2000)}`
      )

      const res = await proxy(req)
      expect(res.status).toBe(307)
      const location = res.headers.get('location') || ''
      expect(location).toBe('https://office.triplesproduction.com/login?redirect=%2Femployees')
    })
  })
})
