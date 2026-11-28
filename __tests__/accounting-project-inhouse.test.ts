import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  createExpenseAction,
  createIncomeAction,
  getExpenseRecords,
  getIncomeRecords,
  getCostCenters,
  createCostCenterAction,
  getVendors,
  createVendorAction,
  getUnmappedAccountingEntriesAction,
  mapAccountingEntryProjectAction,
  getProjectFinancialSummaryAction,
  getProjectExpenseByCategoryAction,
} from '@/lib/actions/accounting'
import { saveProjectBudget } from '@/lib/utils/project-budgets-store'

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({
    id: 'emp-user-456',
    email: 'employee@triplesproduction.com',
    role: 'Employee',
    employee_id: 'EMP-005',
    employee_name: 'Staff Employee',
  }),
  requireRole: vi.fn().mockResolvedValue({
    id: 'emp-user-456',
    email: 'employee@triplesproduction.com',
    role: 'Employee',
    employee_id: 'EMP-005',
    employee_name: 'Staff Employee',
  }),
}))

describe('Phase 1: Project-Wise and In-House Accounting Unit Tests', () => {
  const testProjectId = 'prj-test-audit-uuid-001'

  beforeEach(() => {
    // Seed project budget in fallback store for consistent test environment
    saveProjectBudget(testProjectId, {
      allocated_budget: 100000,
      budget_currency: 'INR',
      budget_breakdown: [
        { category: 'Development', amount: 60000 },
        { category: 'Hosting & Domain', amount: 40000 },
      ],
      milestones: [
        { name: 'Kickoff (50%)', type: 'percent', value: 50, day_offset: 1 },
        { name: 'Completion (50%)', type: 'percent', value: 50, day_offset: 30 },
      ],
    })
  })

  describe('1. Scope Validation on Expenses', () => {
    it('rejects PROJECT_DIRECT expense when neither project_id nor project name is provided', async () => {
      const res = await createExpenseAction({
        expense_date: '2026-11-23',
        vendor_payee: 'AWS India',
        category: 'Hosting & Domain',
        amount: 5000,
        expense_scope: 'PROJECT_DIRECT',
        project_id: undefined,
        campaign_project: undefined,
      })
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/Project is required/i)
    })

    it('rejects CLIENT_BILLABLE expense when project is missing', async () => {
      const res = await createExpenseAction({
        expense_date: '2026-11-23',
        vendor_payee: 'Freelancer Design',
        category: 'Professional Services',
        amount: 8000,
        expense_scope: 'CLIENT_BILLABLE',
      })
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/Project is required/i)
    })

    it('creates IN_HOUSE_OVERHEAD expense and guarantees project_id is null', async () => {
      const res = await createExpenseAction({
        expense_date: '2026-11-23',
        vendor_payee: 'Office Supplies Mart',
        category: 'Office Supplies',
        amount: 3500,
        expense_scope: 'IN_HOUSE_OVERHEAD',
        project_id: 'should-be-stripped-id',
      })
      expect(res.success).toBe(true)
      expect(res.data?.expense_scope).toBe('IN_HOUSE_OVERHEAD')
      expect(res.data?.project_id).toBeNull()
    })

    it('successfully creates PROJECT_DIRECT expense with project_id and cost_center_id', async () => {
      const res = await createExpenseAction({
        expense_date: '2026-11-23',
        vendor_payee: 'Google Cloud Platform',
        category: 'Hosting & Domain',
        amount: 15000,
        expense_scope: 'PROJECT_DIRECT',
        project_id: testProjectId,
        project_name: 'Audit Test Project',
        cost_center_id: 'cc-tech',
      })
      expect(res.success).toBe(true)
      expect(res.data?.project_id).toBe(testProjectId)
      expect(res.data?.expense_scope).toBe('PROJECT_DIRECT')
      expect(res.data?.cost_center_id).toBe('cc-tech')
    })
  })

  describe('2. Scope Validation and In-House Income Handling', () => {
    it('rejects PROJECT_SERVICE income when project is missing', async () => {
      const res = await createIncomeAction({
        income_date: '2026-11-23',
        customer_name: 'Client Beta',
        category: 'Software Development',
        amount: 50000,
        income_scope: 'PROJECT_SERVICE',
      })
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/Project is required/i)
    })

    it('rejects PROJECT_SERVICE income when customer_name is missing', async () => {
      const res = await createIncomeAction({
        income_date: '2026-11-23',
        customer_name: '',
        category: 'Software Development',
        amount: 50000,
        income_scope: 'PROJECT_SERVICE',
        project_id: testProjectId,
      })
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/Client Name is required/i)
    })

    it('allows IN_HOUSE_OTHER income WITHOUT a customer name and sets NON_OPERATING nature', async () => {
      const res = await createIncomeAction({
        income_date: '2026-11-23',
        category: 'Other Income',
        amount: 12500,
        income_scope: 'IN_HOUSE_OTHER',
      })
      expect(res.success).toBe(true)
      expect(res.data?.income_scope).toBe('IN_HOUSE_OTHER')
      expect(res.data?.income_nature).toBe('NON_OPERATING')
      expect(res.data?.customer_name).toBe('In-House / Non-Client')
      expect(res.data?.project_id).toBeNull()
    })

    it('successfully creates PROJECT_SERVICE income tied to project_id', async () => {
      const res = await createIncomeAction({
        income_date: '2026-11-23',
        customer_name: 'Global Tech Corp',
        category: 'Software Development',
        amount: 40000,
        income_scope: 'PROJECT_SERVICE',
        project_id: testProjectId,
        project_name: 'Audit Test Project',
      })
      expect(res.success).toBe(true)
      expect(res.data?.project_id).toBe(testProjectId)
      expect(res.data?.income_scope).toBe('PROJECT_SERVICE')
      expect(res.data?.income_nature).toBe('OPERATING')
    })
  })

  describe('3. Cost Centers and Vendors Directory', () => {
    it('retrieves default active cost centers', async () => {
      const res = await getCostCenters()
      expect(res.success).toBe(true)
      expect(res.data && res.data.length).toBeGreaterThanOrEqual(1)
      expect(res.data?.some((c) => c.code === 'CC-GEN')).toBe(true)
    })

    it('creates a new custom cost center and prevents duplicate codes', async () => {
      const uniqueCode = `CC-TEST-${Date.now().toString().slice(-4)}`
      const createRes = await createCostCenterAction({
        code: uniqueCode,
        name: 'Quality Assurance Testing',
        department: 'QA',
      })
      expect(createRes.success).toBe(true)
      expect(createRes.data?.code).toBe(uniqueCode)

      const dupRes = await createCostCenterAction({
        code: uniqueCode,
        name: 'Duplicate QA',
      })
      expect(dupRes.success).toBe(false)
      expect(dupRes.error).toMatch(/already exists/i)
    })

    it('retrieves default active vendors and creates a new vendor', async () => {
      const res = await getVendors()
      expect(res.success).toBe(true)
      expect(res.data && res.data.length).toBeGreaterThanOrEqual(1)

      const newVendorRes = await createVendorAction({
        name: 'Apex Hosting Solutions Pvt Ltd',
        gstin: '07AAACA1111B1Z9',
        payment_terms: 'Net 15',
      })
      expect(newVendorRes.success).toBe(true)
      expect(newVendorRes.data?.name).toBe('Apex Hosting Solutions Pvt Ltd')
    })
  })

  describe('4. Project Financial Summaries & Category Expense Analytics', () => {
    it('accurately computes project financial metrics (budget, spend, invoice, net profit, margin)', async () => {
      const summaryRes = await getProjectFinancialSummaryAction(testProjectId)
      expect(summaryRes.success).toBe(true)
      expect(summaryRes.data).toBeDefined()

      const d = summaryRes.data!
      expect(d.project_id).toBe(testProjectId)
      expect(d.allocated_budget).toBe(100000)
      expect(d.total_expenses).toBeGreaterThanOrEqual(15000)
      expect(d.total_received).toBeGreaterThanOrEqual(40000)
      expect(d.net_profit).toBe(d.total_received - d.total_expenses)
      expect(d.budget_remaining).toBe(d.allocated_budget - d.total_expenses)
      expect(d.budget_utilization_pct).toBeGreaterThan(0)
    })

    it('returns project expenses grouped by category for comparison with budget breakdown', async () => {
      const catRes = await getProjectExpenseByCategoryAction(testProjectId)
      expect(catRes.success).toBe(true)
      expect(catRes.data).toBeDefined()
      expect(Array.isArray(catRes.data)).toBe(true)

      const hostingCat = catRes.data?.find((c) => c.category === 'Hosting & Domain')
      expect(hostingCat).toBeDefined()
      expect(hostingCat?.actual_spent).toBeGreaterThanOrEqual(15000)
      expect(hostingCat?.expense_count).toBeGreaterThanOrEqual(1)
    })
  })

  describe('5. Unmapped Entries Review and Project Remapping', () => {
    it('lists unmapped entries needing review and remaps an entry to a project', async () => {
      // Create an unmapped entry flagged for review
      const unmappedExp = await createExpenseAction({
        expense_date: '2026-11-23',
        vendor_payee: 'Freelance Consultant',
        category: 'Professional Services',
        amount: 10000,
        expense_scope: 'IN_HOUSE_OVERHEAD',
        needs_project_review: true,
      })
      expect(unmappedExp.success).toBe(true)
      const expId = unmappedExp.data!.id

      const reviewList = await getUnmappedAccountingEntriesAction()
      expect(reviewList.success).toBe(true)
      expect(reviewList.data?.unmappedExpenses.some((e) => e.id === expId)).toBe(true)

      // Remap entry to test project
      const mapRes = await mapAccountingEntryProjectAction({
        type: 'expense',
        id: expId,
        project_id: testProjectId,
        project_name: 'Audit Test Project',
        scope: 'PROJECT_DIRECT',
      })
      expect(mapRes.success).toBe(true)

      // Verify it is no longer in unmapped list
      const updatedReviewList = await getUnmappedAccountingEntriesAction()
      expect(updatedReviewList.data?.unmappedExpenses.some((e) => e.id === expId)).toBe(false)
    })
  })
})
