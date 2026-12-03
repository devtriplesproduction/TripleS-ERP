import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  isProjectsBudgetSchemaError,
  markProjectsBudgetColumnsMissing,
  shouldSkipProjectsBudgetColumns,
  resetProjectsBudgetSchemaCache,
} from '@/lib/utils/projects-schema-cache'

const { mockRpc, mockSingle, mockEq, mockSelect } = vi.hoisted(() => {
  const mockSingle = vi.fn()
  const mockEq = vi.fn(() => ({ single: mockSingle }))
  const mockSelect = vi.fn(() => ({ eq: mockEq }))
  const mockRpc = vi.fn()
  return { mockRpc, mockSingle, mockEq, mockSelect }
})

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({})),
  createAdminClient: vi.fn(async () => ({
    rpc: mockRpc,
    from: vi.fn(() => ({
      select: mockSelect,
    })),
  })),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => ({
    id: 'user-1',
    role: 'admin',
    email: 'admin@example.com',
  })),
}))

vi.mock('@/lib/utils/project-budgets-store', () => ({
  getProjectBudget: vi.fn(() => ({
    allocated_budget: 50000,
    budget_currency: 'INR',
    budget_breakdown: [],
  })),
  readProjectBudgetsStore: vi.fn(() => ({})),
}))

import { getProjectFinancialSummaryAction } from '@/lib/actions/accounting'

describe('projects-schema-cache & 42703 suppression', () => {
  beforeEach(() => {
    resetProjectsBudgetSchemaCache()
    mockRpc.mockReset()
    mockSelect.mockReset()
  })

  it('detects 42703 and budget column error messages', () => {
    expect(isProjectsBudgetSchemaError({ code: '42703', message: 'column projects.allocated_budget does not exist' })).toBe(true)
    expect(isProjectsBudgetSchemaError({ message: 'column "allocated_budget" of relation "projects" does not exist' })).toBe(true)
    expect(isProjectsBudgetSchemaError({ code: '23505', message: 'duplicate key' })).toBe(false)
    expect(isProjectsBudgetSchemaError(null)).toBe(false)
  })

  it('caches missing budget columns for TTL and resets cleanly', () => {
    expect(shouldSkipProjectsBudgetColumns()).toBe(false)
    markProjectsBudgetColumnsMissing()
    expect(shouldSkipProjectsBudgetColumns()).toBe(true)
    resetProjectsBudgetSchemaCache()
    expect(shouldSkipProjectsBudgetColumns()).toBe(false)
  })

  it('stops querying projects.allocated_budget after first 42703 error in getProjectFinancialSummaryAction', async () => {
    mockSingle.mockResolvedValue({
      data: null,
      error: { code: '42703', message: 'column projects.allocated_budget does not exist' },
    })

    const res1 = await getProjectFinancialSummaryAction('proj-test-1')
    expect(res1.success).toBe(true)
    expect(res1.data?.allocated_budget).toBe(50000)
    // .from('projects').select(...) was called once and saw 42703
    expect(mockSelect).toHaveBeenCalledTimes(1)

    // Subsequent call should skip querying projects.allocated_budget completely
    const res2 = await getProjectFinancialSummaryAction('proj-test-1')
    expect(res2.success).toBe(true)
    expect(res2.data?.allocated_budget).toBe(50000)
    expect(mockSelect).toHaveBeenCalledTimes(1)
    expect(mockRpc).not.toHaveBeenCalled()
  })
})
