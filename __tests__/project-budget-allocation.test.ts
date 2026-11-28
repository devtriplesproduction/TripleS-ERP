import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { canViewProjectBudget } from '@/lib/permissions/project-management'
import {
  readProjectBudgetsStore,
  saveProjectBudget,
  getProjectBudget,
  writeProjectBudgetsStore,
  type ProjectBudgetData,
} from '@/lib/utils/project-budgets-store'
import type { AuthUser } from '@/lib/auth'
import fs from 'fs'
import path from 'path'

describe('Project Budget Allocation Feature', () => {
  const testProjectId = 'test-proj-budget-uuid-1234'
  let originalStore: Record<string, ProjectBudgetData> = {}

  beforeEach(() => {
    originalStore = readProjectBudgetsStore()
  })

  afterEach(() => {
    writeProjectBudgetsStore(originalStore)
  })

  describe('1. Role-Based Permissions (canViewProjectBudget)', () => {
    it('allows Admin to view and manage budget', () => {
      const adminUser: AuthUser = { id: 'admin-1', email: 'admin@triples.com', role: 'Admin' }
      expect(canViewProjectBudget(adminUser)).toBe(true)
    })

    it('allows Super Admin to view and manage budget', () => {
      const superAdmin: AuthUser = { id: 'super-1', email: 'super@triples.com', role: 'Super Admin' }
      expect(canViewProjectBudget(superAdmin)).toBe(true)
    })

    it('restricts Manager from viewing project budget (Admin/Super Admin only)', () => {
      const managerUser: AuthUser = { id: 'mgr-1', email: 'manager@triples.com', role: 'Manager', employee_id: null, employee_name: null }
      expect(canViewProjectBudget(managerUser)).toBe(false)
    })

    it('restricts Head of Department (HOD) from viewing project budget', () => {
      const hodUser: AuthUser = { id: 'hod-1', email: 'hod@triples.com', role: 'Employee', employee_id: null, employee_name: null, is_hod: true }
      expect(canViewProjectBudget(hodUser)).toBe(false)
    })

    it('restricts regular employees from viewing project budget for financial privacy', () => {
      const empUser: AuthUser = { id: 'emp-1', email: 'emp@triples.com', role: 'Employee', is_hod: false }
      expect(canViewProjectBudget(empUser)).toBe(false)
    })

    it('returns false for null / unauthenticated user', () => {
      expect(canViewProjectBudget(null)).toBe(false)
    })
  })

  describe('2. Project Budget Persistence & Fallback Store', () => {
    it('saves and retrieves allocated budget with category breakdown', () => {
      const sampleBudget: ProjectBudgetData = {
        allocated_budget: 750000,
        budget_currency: 'INR',
        budget_breakdown: [
          { category: 'Development', amount: 450000 },
          { category: 'Design & Creative', amount: 150000 },
          { category: 'Infrastructure & Hosting', amount: 100000 },
          { category: 'Contingency', amount: 50000 },
        ],
      }

      saveProjectBudget(testProjectId, sampleBudget)
      const retrieved = getProjectBudget(testProjectId)

      expect(retrieved).toBeDefined()
      expect(retrieved?.allocated_budget).toBe(750000)
      expect(retrieved?.budget_currency).toBe('INR')
      expect(retrieved?.budget_breakdown).toHaveLength(4)
      expect(retrieved?.budget_breakdown[0].category).toBe('Development')
      expect(retrieved?.budget_breakdown[0].amount).toBe(450000)

      const breakdownSum = retrieved?.budget_breakdown.reduce((sum, item) => sum + item.amount, 0)
      expect(breakdownSum).toBe(750000)
    })

    it('updates existing budget and preserves currency', () => {
      saveProjectBudget(testProjectId, {
        allocated_budget: 1000000,
        budget_currency: 'USD',
        budget_breakdown: [{ category: 'Engineering', amount: 1000000 }],
      })

      const updated = getProjectBudget(testProjectId)
      expect(updated?.allocated_budget).toBe(1000000)
      expect(updated?.budget_currency).toBe('USD')
    })

    it('saves and retrieves dynamic milestones structure alongside budget', () => {
      const budgetWithMilestones: ProjectBudgetData = {
        allocated_budget: 500000,
        budget_currency: 'INR',
        budget_breakdown: [
          { category: 'Development', amount: 350000 },
          { category: 'Design', amount: 150000 },
        ],
        milestones: [
          { name: 'Milestone 1 - Kickoff (50%)', type: 'percent', value: 50, day_offset: 1 },
          { name: 'Milestone 2 - Beta Release (30%)', type: 'percent', value: 30, day_offset: 20 },
          { name: 'Milestone 3 - Final Handover (20%)', type: 'remainder', day_offset: 40 },
        ],
      }

      saveProjectBudget(testProjectId, budgetWithMilestones)
      const retrieved = getProjectBudget(testProjectId)

      expect(retrieved?.milestones).toBeDefined()
      expect(retrieved?.milestones).toHaveLength(3)
      expect(retrieved?.milestones?.[0].name).toBe('Milestone 1 - Kickoff (50%)')
      expect(retrieved?.milestones?.[0].type).toBe('percent')
      expect(retrieved?.milestones?.[0].value).toBe(50)
      expect(retrieved?.milestones?.[2].type).toBe('remainder')
    })
  })
})
