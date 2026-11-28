import { describe, it, expect, vi, beforeEach } from 'vitest'
import { batchProcessEODCompOff, BatchEODCompOffItem } from '../lib/actions/compoff'

// Mock Supabase admin client
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
}))

describe('Comp-Off Bulk Insert & Idempotency (batchProcessEODCompOff)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('skips processing if no items are approved or hours are zero', async () => {
    const items: BatchEODCompOffItem[] = [
      { id: 'eod-1', employee_id: 'emp-1', office_hours: 0, report_date: '2026-11-20', status: 'Approved' },
      { id: 'eod-2', employee_id: 'emp-2', office_hours: 8, report_date: '2026-11-20', status: 'Pending' },
      { id: 'eod-3', employee_id: 'emp-3', office_hours: 8, report_date: '2026-11-20', status: 'Rejected' },
    ]

    const result = await batchProcessEODCompOff(items)
    expect(result.processed).toBe(0)
    expect(result.credited).toBe(0)
  })

  it('performs single bulk upsert for eligible approved comp-off credits', async () => {
    const upsertSpy = vi.fn().mockResolvedValue({ error: null })
    const selectSpy = vi.fn().mockReturnValue({
      in: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: [] }) // No existing credits
      })
    })

    const mockAdminSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'comp_off_ledger') {
          return {
            select: selectSpy,
            upsert: upsertSpy,
          }
        }
        if (table === 'employee_onboarding') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: [{ id: 'emp-1' }] })
            })
          }
        }
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({ data: [] })
          })
        }
      })
    }

    const { createAdminClient } = await import('@/lib/supabase/server')
    vi.mocked(createAdminClient).mockResolvedValue(mockAdminSupabase as any)

    const items: BatchEODCompOffItem[] = [
      { id: 'eod-101', employee_id: 'emp-1', office_hours: 9, report_date: '2026-11-22', status: 'Approved' },
    ]

    const result = await batchProcessEODCompOff(items, {
      holidays: [{ date: '2026-11-22' }], // Sunday / holiday so all hours are credited
      leaves: [],
      supabaseClient: mockAdminSupabase
    })

    expect(result.processed).toBe(1)
    expect(result.credited).toBe(1)
    expect(upsertSpy).toHaveBeenCalledTimes(1)
    expect(upsertSpy).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          transaction_type: 'CREDIT',
          reference_id: 'eod-101',
          hours: 9
        })
      ]),
      expect.objectContaining({
        onConflict: 'reference_id,transaction_type',
        ignoreDuplicates: true
      })
    )
  })

  it('handles unique constraint fallback via Promise.allSettled without throwing', async () => {
    const insertFallbackSpy = vi.fn().mockResolvedValue({ error: null })
    const upsertSpy = vi.fn().mockResolvedValue({
      error: { code: '23505', message: 'duplicate key value violates unique constraint' }
    })
    const selectSpy = vi.fn().mockReturnValue({
      in: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: [] })
      })
    })

    const mockAdminSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'comp_off_ledger') {
          return {
            select: selectSpy,
            upsert: upsertSpy,
            insert: insertFallbackSpy,
          }
        }
        if (table === 'employee_onboarding') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: [{ id: 'emp-1' }] })
            })
          }
        }
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({ data: [] })
          })
        }
      })
    }

    const { createAdminClient } = await import('@/lib/supabase/server')
    vi.mocked(createAdminClient).mockResolvedValue(mockAdminSupabase as any)

    const items: BatchEODCompOffItem[] = [
      { id: 'eod-201', employee_id: 'emp-1', office_hours: 9, report_date: '2026-11-22', status: 'Approved' },
    ]

    const result = await batchProcessEODCompOff(items, {
      holidays: [{ date: '2026-11-22' }],
      leaves: [],
      supabaseClient: mockAdminSupabase
    })

    expect(result.processed).toBe(1)
    expect(upsertSpy).toHaveBeenCalledTimes(1)
    expect(insertFallbackSpy).toHaveBeenCalledTimes(1)
  })
})
