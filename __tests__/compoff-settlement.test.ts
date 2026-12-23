import { describe, it, expect, vi, beforeEach } from 'vitest'
import { calculateCompOffSettlement } from '@/lib/utils/salary'

const {
  mockGetCurrentUser,
  mockFrom,
  mockCreateAdminClient,
  insertedRows,
} = vi.hoisted(() => {
  const insertedRows: any[] = []
  const mockGetCurrentUser = vi.fn()
  const mockFrom = vi.fn()
  const mockCreateAdminClient = vi.fn(async () => ({ from: mockFrom }))
  return { mockGetCurrentUser, mockFrom, mockCreateAdminClient, insertedRows }
})

vi.mock('@/lib/auth', () => ({
  getCurrentUser: mockGetCurrentUser,
}))

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: mockCreateAdminClient,
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

import { settleCompOffEncashmentAction } from '@/lib/actions/compoff'

describe('Comp-Off Hours Final Settlement Encashment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    insertedRows.length = 0
  })

  it('does not trigger encashment payout for active employees', () => {
    const summary = calculateCompOffSettlement({
      employee: {
        employment_status: 'Active',
        is_active: true,
        deactivated_at: null,
        employment_type: 'Full Time',
        basic_salary: 41600,
      },
      salaryHistory: [],
      remainingCompHours: 10,
      divisorDays: 26,
      dailyStandardHours: 8,
    })

    expect(summary.eligibleForEncashment).toBe(false)
    expect(summary.compHoursSalary).toBe(0)
    expect(summary.isAlreadySettled).toBe(false)
  })

  it('computes currentHourlySalary = 200 and compHoursSalary = 2000 for Terminated/Resigned employee (10h, 41600/208)', () => {
    const summary = calculateCompOffSettlement({
      employee: {
        employment_status: 'Terminated',
        is_active: false,
        deactivated_at: '2026-12-20',
        employment_type: 'Full Time',
        basic_salary: 41600,
      },
      salaryHistory: [],
      remainingCompHours: 10,
      divisorDays: 26,
      dailyStandardHours: 8,
    })

    expect(summary.eligibleForEncashment).toBe(true)
    expect(summary.standardMonthlyHours).toBe(208)
    expect(summary.currentMonthlySalary).toBe(41600)
    expect(summary.currentHourlySalary).toBe(200)
    expect(summary.compHoursSalary).toBe(2000)
    expect(summary.isAlreadySettled).toBe(false)
  })

  it('settleCompOffEncashmentAction debits comp_off_ledger cleanly and blocks duplicate payout', async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: 'hr-user-1',
      role: 'HR',
    })

    const empId = '11111111-1111-4111-8111-111111111111'
    const ledgerState: Array<{
      id: string
      employee_id: string
      transaction_type: 'CREDIT' | 'DEBIT' | 'REVERSAL'
      hours: number
      reason?: string
      reference_id: string
      created_at: string
    }> = [
      {
        id: 'credit-1',
        employee_id: empId,
        transaction_type: 'CREDIT',
        hours: 10,
        reference_id: '22222222-2222-4222-8222-222222222222',
        created_at: '2026-12-10T10:00:00Z',
      },
    ]

    mockFrom.mockImplementation((table: string) => {
      if (table === 'employee_onboarding') {
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          maybeSingle: vi.fn(async () => ({
            data: {
              id: empId,
              employee_id_number: 'TSP-099',
              auth_user_id: 'auth-99',
              employment_status: 'Resigned',
              deactivated_at: '2026-12-20',
              is_active: false,
              employment_type: 'Full Time',
              salary: 499200,
              basic_salary: 41600,
              stipend: null,
            },
            error: null,
          })),
        }
        return chain
      }

      if (table === 'salary_history') {
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          order: vi.fn(() => chain),
          then: (resolve: any) => resolve({ data: [], error: null }),
        }
        return chain
      }

      if (table === 'comp_off_ledger') {
        let filterType: string | null = null
        let filterReason = false
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn((col: string, val: any) => {
            if (col === 'transaction_type') filterType = val
            return chain
          }),
          ilike: vi.fn(() => {
            filterReason = true
            return chain
          }),
          order: vi.fn(() => chain),
          limit: vi.fn(() => chain),
          maybeSingle: vi.fn(async () => {
            const matches = ledgerState.filter((r) => {
              if (filterType && r.transaction_type !== filterType) return false
              if (filterReason && !(r.reason || '').startsWith('Final Settlement Payout')) return false
              return true
            })
            return { data: matches[matches.length - 1] ?? null, error: null }
          }),
          insert: vi.fn(async (row: any) => {
            const newRow = {
              id: `debit-${ledgerState.length + 1}`,
              created_at: '2026-12-23T10:00:00Z',
              ...row,
            }
            ledgerState.push(newRow)
            insertedRows.push(newRow)
            return { data: newRow, error: null }
          }),
          then: (resolve: any) => {
            const matches = ledgerState.filter((r) => !filterType || r.transaction_type === filterType)
            return resolve({ data: matches, error: null })
          },
        }
        return chain
      }

      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({ maybeSingle: vi.fn(async () => ({ data: null, error: null })) })),
        })),
      }
    })

    // First payout succeeds and debits 10h
    const firstRes = await settleCompOffEncashmentAction(empId)
    expect(firstRes.success).toBe(true)
    expect(insertedRows).toHaveLength(1)
    expect(insertedRows[0].transaction_type).toBe('DEBIT')
    expect(insertedRows[0].hours).toBe(10)
    expect(insertedRows[0].reason).toContain('Final Settlement Payout (Comp Hours Encashment): 10h @ ₹')
    expect(firstRes.data?.remainingCompHours).toBe(0)
    expect(firstRes.data?.isAlreadySettled).toBe(true)

    // Second payout is blocked (balance is already 0)
    const secondRes = await settleCompOffEncashmentAction(empId)
    expect(secondRes.success).toBe(false)
    expect(secondRes.error).toMatch(/already been settled|balance is 0/i)
    expect(insertedRows).toHaveLength(1)
  })
})
