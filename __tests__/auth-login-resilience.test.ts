import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockSignInWithPassword = vi.fn()
const mockSignOut = vi.fn()
const mockRefreshSession = vi.fn()
const mockUpdateUserById = vi.fn()
const mockFrom = vi.fn()
const mockResolveClientMetadata = vi.fn()
const mockParseDetailedUserAgent = vi.fn()
const mockCheckRateLimitDistributed = vi.fn()
const mockLogSecurityEvent = vi.fn()

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers({ 'user-agent': 'vitest-agent' })),
  cookies: vi.fn(async () => ({ getAll: () => [], set: vi.fn() })),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
      signOut: mockSignOut,
      refreshSession: mockRefreshSession,
    },
  })),
  createAdminClient: vi.fn(async () => ({
    from: mockFrom,
    auth: {
      admin: {
        updateUserById: mockUpdateUserById,
      },
    },
  })),
}))

vi.mock('@/lib/utils/device-parser', () => ({
  resolveClientMetadata: (...args: unknown[]) => mockResolveClientMetadata(...args),
  parseDetailedUserAgent: (...args: unknown[]) => mockParseDetailedUserAgent(...args),
}))

vi.mock('@/lib/utils/rate-limiter', () => ({
  checkRateLimitDistributed: (...args: unknown[]) => mockCheckRateLimitDistributed(...args),
}))

vi.mock('@/lib/utils/audit-logger', () => ({
  logSecurityEvent: (...args: unknown[]) => mockLogSecurityEvent(...args),
}))

vi.mock('@/lib/utils/perf-monitor', () => ({
  measureAsync: async (_name: string, fn: () => Promise<unknown>) => fn(),
}))

import { performLogin } from '@/lib/services/auth-login.service'

function setupDefaultMocks() {
  mockResolveClientMetadata.mockResolvedValue({
    ip: '127.0.0.1',
    sourceHeader: 'x-forwarded-for',
    classification: 'Localhost',
    location: 'Localhost',
    city: null,
    region: null,
    country: null,
    latitude: null,
    longitude: null,
    timezone: null,
    isp: null,
    geoStatus: 'private',
    isProxy: false,
    isHosting: false,
  })

  mockParseDetailedUserAgent.mockReturnValue({
    clientType: 'browser',
    appName: null,
    appVersion: null,
    runtime: null,
    displayName: 'Chrome',
    browserName: 'Chrome',
    browserVersion: '120',
    browserMajorVersion: '120',
    browserEngine: 'Blink',
    osName: 'Windows',
    osVersion: '11',
    fullOs: 'Windows 11',
    deviceType: 'Desktop',
    userAgent: 'vitest-agent',
  })

  mockCheckRateLimitDistributed.mockResolvedValue({ success: true })
  mockLogSecurityEvent.mockResolvedValue(undefined)

  mockFrom.mockImplementation((table: string) => {
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      or: vi.fn(() => chain),
      limit: vi.fn(async () => ({ data: [], error: null })),
      maybeSingle: vi.fn(async () => ({
        data:
          table === 'profiles'
            ? {
                role: 'Employee',
                employee_id: 'EMP-001',
                first_name: 'Test',
                last_name: 'User',
                is_hod: false,
              }
            : {
                id: 'ob-1',
                employee_id_number: 'EMP-001',
                is_hod: false,
                department: 'Engineering',
                designation: 'Developer',
                division: 'Tech',
                role: 'Employee',
                employment_status: 'Active',
                profile_photo: null,
              },
        error: null,
      })),
    }
    return chain
  })
}

describe('performLogin resilience', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'valid-service-key'
    setupDefaultMocks()
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('returns clear error when Supabase env vars are missing or placeholder', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-key'
    const res = await performLogin('user@example.com', 'secret')
    expect(res.success).toBe(false)
    expect(res.error).toContain('SUPABASE_SERVICE_ROLE_KEY')
  })

  it('returns structured error for invalid credentials', async () => {
    mockSignInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials' },
    })

    const res = await performLogin('user@example.com', 'wrong-pass')
    expect(res).toEqual({ success: false, error: 'Invalid login credentials' })
  })

  it('succeeds for valid credentials even when geo-IP, rate limiter, metadata trim, and audit log fail', async () => {
    mockResolveClientMetadata.mockRejectedValue(new Error('Geo-IP timeout'))
    mockParseDetailedUserAgent.mockImplementation(() => {
      throw new Error('UA parser error')
    })
    mockCheckRateLimitDistributed.mockRejectedValue(new Error('Redis down'))
    mockLogSecurityEvent.mockRejectedValue(new Error('Audit table unavailable'))
    mockUpdateUserById.mockRejectedValue(new Error('Metadata update failed'))

    mockSignInWithPassword.mockResolvedValue({
      data: {
        user: {
          id: 'user-123',
          email: 'user@example.com',
          app_metadata: {},
          user_metadata: { huge: 'x'.repeat(5000) },
        },
        session: { access_token: 'token-abc' },
      },
      error: null,
    })

    const res = await performLogin('user@example.com', 'correct-pass')
    expect(res).toEqual({ success: true })
  })

  it('catches unexpected errors in signInWithPassword and never throws', async () => {
    mockSignInWithPassword.mockRejectedValue(new Error('Unexpected socket hang up'))
    const res = await performLogin('user@example.com', 'secret')
    expect(res.success).toBe(false)
    expect(res.error).toBeTruthy()
  })
})
