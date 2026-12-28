import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import robots from '@/app/robots'
import nextConfig from '@/next.config'

const mockGetCurrentUser = vi.fn()
const mockCreateAdminClient = vi.fn()

vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => mockCreateAdminClient(),
}))

vi.mock('@/lib/services/audit-queue.service', () => ({
  flushAuditQueue: vi.fn().mockResolvedValue(0),
}))

vi.mock('@/lib/services/bulk-notification.service', () => ({
  sendBulkNotifications: vi.fn().mockResolvedValue({}),
}))

vi.mock('@/lib/actions/eod', () => ({
  batchReviewEODs: vi.fn().mockResolvedValue({}),
}))

describe('Security Audit & Google Search Console Blocking', () => {
  const originalEnv = process.env

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('disallows all search engine crawlers in robots.txt', () => {
    const rules = robots()
    expect(rules).toEqual({
      rules: [
        {
          userAgent: '*',
          disallow: '/',
        },
      ],
    })
  })

  it('configures global X-Robots-Tag and security headers in next.config.ts', async () => {
    const headersList = await nextConfig.headers?.()
    expect(Array.isArray(headersList)).toBe(true)
    const globalRule = headersList?.find((h) => h.source === '/:path*')
    expect(globalRule).toBeDefined()

    const headerMap = Object.fromEntries(
      (globalRule?.headers || []).map((h) => [h.key, h.value])
    )
    expect(headerMap['X-Robots-Tag']).toContain('noindex')
    expect(headerMap['X-Robots-Tag']).toContain('nofollow')
    expect(headerMap['X-Content-Type-Options']).toBe('nosniff')
    expect(headerMap['X-Frame-Options']).toBe('SAMEORIGIN')
    expect(headerMap['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
    expect(headerMap['Permissions-Policy']).toContain('camera=()')
  })

  it('fails closed on /api/jobs/worker when CRON_SECRET is unset and caller is unauthenticated', async () => {
    delete process.env.CRON_SECRET
    mockGetCurrentUser.mockResolvedValue(null)

    const { POST } = await import('@/app/api/jobs/worker/route')
    const req = new NextRequest('http://localhost:3000/api/jobs/worker', { method: 'POST' })
    const res = await POST(req)
    expect(res.status).toBe(401)
  })

  it('rejects non-Admin users on /api/jobs/worker with 403 when CRON_SECRET is unset', async () => {
    delete process.env.CRON_SECRET
    mockGetCurrentUser.mockResolvedValue({ id: 'u1', role: 'Employee', email: 'e@tsp.com' })

    const { POST } = await import('@/app/api/jobs/worker/route')
    const req = new NextRequest('http://localhost:3000/api/jobs/worker', { method: 'POST' })
    const res = await POST(req)
    expect(res.status).toBe(403)
  })

  it('allows /api/jobs/worker when valid CRON_SECRET bearer token is provided', async () => {
    process.env.CRON_SECRET = 'super-secret-cron-token'
    mockCreateAdminClient.mockResolvedValue({
      from: () => ({
        select: () => ({
          in: () => ({
            lt: () => ({
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        }),
      }),
    })

    const { POST } = await import('@/app/api/jobs/worker/route')
    const req = new NextRequest('http://localhost:3000/api/jobs/worker', {
      method: 'POST',
      headers: { authorization: 'Bearer super-secret-cron-token' },
    })
    const res = await POST(req)
    expect(res.status).toBe(200)
  })

  it('returns 404 on /api/debug in production', async () => {
    ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
    const { GET } = await import('@/app/api/debug/route')
    const req = new NextRequest('http://localhost:3000/api/debug', { method: 'GET' })
    const res = await GET(req)
    expect(res.status).toBe(404)
  })

  it('responds cleanly to HEAD requests on /api/chat', async () => {
    const { HEAD } = await import('@/app/api/chat/route')
    const res = await HEAD()
    expect(res.status).toBe(204)
  })

  it('passes /robots.txt directly through proxy with X-Robots-Tag header', async () => {
    const { proxy } = await import('@/proxy')
    const req = new NextRequest('http://localhost:3000/robots.txt')
    const res = await proxy(req)
    expect(res.status).toBe(200)
    expect(res.headers.get('X-Robots-Tag')).toContain('noindex')
  })
})
