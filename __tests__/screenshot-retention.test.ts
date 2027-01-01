import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const mockCreateAdminClient = vi.fn()
const mockGetCurrentUser = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: (...args: any[]) => mockCreateAdminClient(...args),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: (...args: any[]) => mockGetCurrentUser(...args),
}))

vi.mock('@/lib/utils/api-timing', () => ({
  withApiTiming: (_name: string, handler: any) => handler,
}))

import { purgeExpiredScreenshots } from '@/lib/services/screenshot-retention.service'
import { GET } from '@/app/api/cron/screenshots-cleanup/route'

describe('15-day automatic screenshot retention', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.CRON_SECRET
  })

  it('purges screenshots older than 15 days from storage and session_screenshots and logs audit event', async () => {
    const now = new Date('2027-01-16T02:00:00.000Z')
    const expectedCutoff = '2027-01-01T02:00:00.000Z'

    const expiredRows = [
      {
        id: 'old-1',
        storage_path: 'emp-1/2026-12-30/shot-1.jpg',
        image_url: 'https://example.supabase.co/storage/v1/object/public/screenshots/emp-1/2026-12-30/shot-1.jpg',
      },
      {
        id: 'old-2',
        storage_path: null,
        image_url: 'https://example.supabase.co/storage/v1/object/public/screenshots/emp-2/2026-12-31/shot-2.jpg',
      },
    ]

    const ltMock = vi.fn()
    const deleteInMock = vi.fn().mockResolvedValue({ error: null })
    const storageRemoveMock = vi.fn().mockResolvedValue({ error: null })
    const auditInsertMock = vi.fn().mockResolvedValue({ error: null })

    const selectChain = {
      select: vi.fn().mockReturnThis(),
      lt: ltMock.mockReturnValue({
        order: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue({ data: expiredRows, error: null }),
        }),
      }),
    }

    const deleteChain = {
      delete: vi.fn().mockReturnValue({
        in: deleteInMock,
      }),
    }

    const fromMock = vi.fn((table: string) => {
      if (table === 'session_screenshots') {
        return {
          ...selectChain,
          ...deleteChain,
        }
      }
      if (table === 'security_audit_logs') {
        return { insert: auditInsertMock }
      }
      throw new Error(`Unexpected table ${table}`)
    })

    mockCreateAdminClient.mockResolvedValue({
      from: fromMock,
      storage: {
        from: vi.fn(() => ({
          remove: storageRemoveMock,
        })),
      },
    })

    const result = await purgeExpiredScreenshots({ retentionDays: 15, batchSize: 500, now })

    expect(result.success).toBe(true)
    expect(result.retentionDays).toBe(15)
    expect(result.cutoffIso).toBe(expectedCutoff)
    expect(result.deletedCount).toBe(2)
    expect(result.storageRemovedCount).toBe(2)
    expect(result.hasMore).toBe(false)
    expect(ltMock).toHaveBeenCalledWith('captured_at', expectedCutoff)
    expect(storageRemoveMock).toHaveBeenCalledWith([
      'emp-1/2026-12-30/shot-1.jpg',
      'emp-2/2026-12-31/shot-2.jpg',
    ])
    expect(deleteInMock).toHaveBeenCalledWith('id', ['old-1', 'old-2'])
    expect(auditInsertMock).toHaveBeenCalledTimes(1)
    expect(auditInsertMock.mock.calls[0][0].event_type).toBe('screenshot_retention_purged')
  })

  it('returns 0 deletedCount and skips storage/audit when no expired screenshots exist', async () => {
    const storageRemoveMock = vi.fn()
    const auditInsertMock = vi.fn()

    mockCreateAdminClient.mockResolvedValue({
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        lt: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
        insert: auditInsertMock,
      })),
      storage: {
        from: vi.fn(() => ({ remove: storageRemoveMock })),
      },
    })

    const result = await purgeExpiredScreenshots({ retentionDays: 15 })

    expect(result.success).toBe(true)
    expect(result.deletedCount).toBe(0)
    expect(result.storageRemovedCount).toBe(0)
    expect(storageRemoveMock).not.toHaveBeenCalled()
    expect(auditInsertMock).not.toHaveBeenCalled()
  })

  it('still deletes DB rows and records a warning if storage removal fails', async () => {
    const deleteInMock = vi.fn().mockResolvedValue({ error: null })
    const auditInsertMock = vi.fn().mockResolvedValue({ error: null })

    mockCreateAdminClient.mockResolvedValue({
      from: vi.fn((table: string) => {
        if (table === 'session_screenshots') {
          return {
            select: vi.fn().mockReturnThis(),
            lt: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({
                  data: [{ id: 'old-1', storage_path: 'emp-1/old.jpg', image_url: null }],
                  error: null,
                }),
              }),
            }),
            delete: vi.fn().mockReturnValue({ in: deleteInMock }),
          }
        }
        return { insert: auditInsertMock }
      }),
      storage: {
        from: vi.fn(() => ({
          remove: vi.fn().mockResolvedValue({ error: { message: 'Bucket timeout' } }),
        })),
      },
    })

    const result = await purgeExpiredScreenshots({ retentionDays: 15, batchSize: 500 })

    expect(result.success).toBe(true)
    expect(result.deletedCount).toBe(1)
    expect(result.storageRemovedCount).toBe(0)
    expect(result.warnings[0]).toContain('Bucket timeout')
    expect(deleteInMock).toHaveBeenCalledWith('id', ['old-1'])
  })

  it('rejects unauthenticated and non-Admin requests on cron endpoint, and allows valid CRON_SECRET', async () => {
    mockGetCurrentUser.mockResolvedValue(null)
    const unauthReq = new NextRequest('http://localhost/api/cron/screenshots-cleanup')
    const unauthRes = await GET(unauthReq)
    expect(unauthRes.status).toBe(401)

    mockGetCurrentUser.mockResolvedValue({ id: 'u1', role: 'Employee' })
    const forbiddenRes = await GET(unauthReq)
    expect(forbiddenRes.status).toBe(403)

    process.env.CRON_SECRET = 'super-secret-cron-token'
    mockCreateAdminClient.mockResolvedValue({
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        lt: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      })),
      storage: { from: vi.fn(() => ({ remove: vi.fn() })) },
    })

    const cronReq = new NextRequest('http://localhost/api/cron/screenshots-cleanup', {
      headers: { authorization: 'Bearer super-secret-cron-token' },
    })
    const cronRes = await GET(cronReq)
    expect(cronRes.status).toBe(200)
    const json = await cronRes.json()
    expect(json.success).toBe(true)
    expect(json.retentionDays).toBe(15)
  })
})
