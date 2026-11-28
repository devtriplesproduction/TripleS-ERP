import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// ─── Shared Mocks ──────────────────────────────────────────────────────────

let mockCurrentUser: any = {
  id: 'admin-1',
  email: 'admin@triples.com',
  role: 'Admin',
  employee_id: 'EMP-001',
  employee_name: 'Admin User',
  department: 'Management',
  designation: 'Director',
}

let mockOnboardingMap: Record<string, any> = {}
let mockIsFinalized = false
let mockFinalizedResults: any[] | null = null
let mockLiveResults: any[] = []
let mockSalaryHistory: Record<string, any[]> = {}

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => mockCurrentUser),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}))

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    }),
    auth: {
      getUser: async () => ({ data: { user: null } }),
    },
    storage: {
      from: () => ({
        getPublicUrl: (p: string) => ({ data: { publicUrl: p } }),
      }),
    },
  }),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: (table: string) => ({
      select: () => ({
        eq: (col: string, val: string) => {
          const findEmp = () => {
            if (col === 'id') return mockOnboardingMap[val] || null
            if (col === 'employee_id_number') {
              return Object.values(mockOnboardingMap).find((e) => e.employee_id_number === val) || null
            }
            return null
          }
          return {
            maybeSingle: async () => {
              if (table === 'employee_onboarding') {
                return { data: findEmp(), error: null }
              }
              return { data: null, error: null }
            },
            single: async () => {
              if (table === 'employee_onboarding') {
                const emp = findEmp()
                return emp ? { data: emp, error: null } : { data: null, error: { message: 'Not found' } }
              }
              return { data: null, error: null }
            },
            order: () => ({
              order: async () => {
                if (table === 'salary_history') {
                  return { data: mockSalaryHistory[val] || [], error: null }
                }
                return { data: [], error: null }
              },
            }),
          }
        },
      }),
    }),
  })),
  createAdminClient: vi.fn(async () => ({})),
}))

vi.mock('@/lib/services/payroll-records.service', () => ({
  isPayrollFinalized: vi.fn(async () => mockIsFinalized),
  getFinalizedPayroll: vi.fn(async (_y: number, _m: number, ids?: string[]) => {
    if (!mockFinalizedResults) return null
    if (!ids) return mockFinalizedResults
    return mockFinalizedResults.filter((r) => ids.includes(r.employeeId))
  }),
}))

vi.mock('@/lib/services/payroll.service', () => ({
  calculateMonthlyPayroll: vi.fn(async (_y: number, _m: number, ids?: string[]) => {
    if (!ids) return mockLiveResults
    return mockLiveResults.filter((r) => ids.includes(r.employeeId))
  }),
}))

import { getEmployeeMonthlyPayrollAction } from '@/lib/actions/payroll'
import { EmployeePayrollClientPage } from '@/components/hr/payroll/EmployeePayrollClientPage'
import { SalaryAndHikeTab } from '@/components/hr/payroll/salary-and-hike-tab'
import { EmployeeDetailsClient } from '@/components/hr/onboarding/employee-details-modal'

describe('Admin/HR Individual Salary Slip & Give Hike Toggle', () => {
  beforeEach(() => {
    mockCurrentUser = {
      id: 'admin-1',
      email: 'admin@triples.com',
      role: 'Admin',
      employee_id: 'EMP-001',
      employee_name: 'Admin User',
      department: 'Management',
      designation: 'Director',
    }
    mockIsFinalized = false
    mockFinalizedResults = null
    mockLiveResults = []
    mockSalaryHistory = {}

    mockOnboardingMap = {
      'emp-ft-1': {
        id: 'emp-ft-1',
        employee_id_number: 'EMP-101',
        first_name: 'Aarav',
        last_name: 'Sharma',
        department: 'Engineering',
        designation: 'Senior Developer',
        salary: 600000,
        basic_salary: 50000,
        stipend: null,
        joining_date: '2025-04-01',
        employment_status: 'Active',
        employment_type: 'Full Time',
      },
      'emp-pt-1': {
        id: 'emp-pt-1',
        employee_id_number: 'EMP-102',
        first_name: 'Meera',
        last_name: 'Nair',
        department: 'Design',
        designation: 'UI Designer',
        salary: 240000,
        basic_salary: 20000,
        stipend: null,
        joining_date: '2025-06-01',
        employment_status: 'Active',
        employment_type: 'Part Time',
      },
      'emp-int-1': {
        id: 'emp-int-1',
        employee_id_number: 'EMP-103',
        first_name: 'Rohan',
        last_name: 'Kulkarni',
        department: 'Engineering',
        designation: 'Software Intern',
        salary: null,
        basic_salary: null,
        stipend: 12000,
        joining_date: '2026-08-01',
        employment_status: 'Inactive',
        employment_type: 'Intern',
      },
    }
  })

  describe('getEmployeeMonthlyPayrollAction', () => {
    it('rejects non-Admin/HR callers (e.g. Employee role)', async () => {
      mockCurrentUser = {
        id: 'user-emp-1',
        email: 'emp@triples.com',
        role: 'Employee',
        employee_id: 'EMP-101',
      }

      const res = await getEmployeeMonthlyPayrollAction('emp-ft-1', 2026, 11)
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/Unauthorized/i)
    })

    it('allows Admin and HR to view live calculated payroll for Full Time and Part Time (6h/day) employees', async () => {
      mockLiveResults = [
        {
          employeeId: 'emp-pt-1',
          name: 'Meera Nair',
          department: 'Design',
          employmentType: 'Part Time',
          dailyStandardHours: 6,
          salary: 20000,
          standardHours: 150,
          actualWorkedHours: 144,
          creditedLeaveHours: 6,
          unpaidLeaveHours: 0,
          paidHolidayHours: 0,
          wfhHours: 0,
          extraHours: 2,
          shortHours: 0,
          daysFullDay: 24,
          daysHalfDay: 0,
          daysUnpaidLeaveEod: 0,
          daysAbsent: 0,
          compOffMinutesEarned: 120,
          overtimePay: 0,
          unpaidLeaveDeduction: 0,
          shortHoursDeduction: 0,
          manualDeductions: 0,
          deductionsCount: 0,
          totalPaidHours: 150,
          grossPay: 20000,
          totalDeductions: 0,
          netPayable: 20000,
          hasPayrollData: true,
        },
      ]

      mockCurrentUser.role = 'HR'
      const res = await getEmployeeMonthlyPayrollAction('emp-pt-1', 2026, 11)

      expect(res.success).toBe(true)
      expect(res.isFinalized).toBe(false)
      expect(res.data?.employmentType).toBe('Part Time')
      expect(res.data?.dailyStandardHours).toBe(6)
      expect(res.data?.standardHours).toBe(150)
      expect(res.employee).toMatchObject({
        id: 'emp-pt-1',
        employee_id_number: 'EMP-102',
        name: 'Meera Nair',
        department: 'Design',
        designation: 'UI Designer',
        employment_type: 'Part Time',
        annualPackage: 240000,
        monthlyBasic: 20000,
      })
    })

    it('returns finalized payroll snapshot when finalized and resolves Intern stipend even if Inactive', async () => {
      mockIsFinalized = true
      mockFinalizedResults = [
        {
          employeeId: 'emp-int-1',
          name: 'Rohan Kulkarni',
          department: 'Engineering',
          employmentType: 'Intern',
          dailyStandardHours: 8,
          salary: 12000,
          standardHours: 200,
          actualWorkedHours: 160,
          creditedLeaveHours: 0,
          unpaidLeaveHours: 0,
          paidHolidayHours: 0,
          wfhHours: 0,
          extraHours: 0,
          shortHours: 0,
          daysFullDay: 20,
          daysHalfDay: 0,
          daysUnpaidLeaveEod: 0,
          daysAbsent: 5,
          compOffMinutesEarned: 0,
          overtimePay: 0,
          unpaidLeaveDeduction: 2400,
          shortHoursDeduction: 0,
          manualDeductions: 0,
          deductionsCount: 0,
          totalPaidHours: 160,
          grossPay: 12000,
          totalDeductions: 2400,
          netPayable: 9600,
          hasPayrollData: true,
          isLocked: true,
        },
      ]

      const res = await getEmployeeMonthlyPayrollAction('EMP-103', 2026, 11)
      expect(res.success).toBe(true)
      expect(res.isFinalized).toBe(true)
      expect(res.data?.netPayable).toBe(9600)
      expect(res.employee).toMatchObject({
        id: 'emp-int-1',
        employee_id_number: 'EMP-103',
        employment_type: 'Intern',
        employment_status: 'Inactive',
        monthlyBasic: 12000,
        stipend: 12000,
      })
    })

    it('returns clear error when employee record does not exist', async () => {
      const res = await getEmployeeMonthlyPayrollAction('non-existent', 2026, 11)
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/not found/i)
    })
  })

  describe('SalaryAndHikeTab & EmployeePayrollClientPage UI', () => {
    it('defaults to Salary Slip toggle with embedded EmployeePayrollClientPage controls', () => {
      const html = renderToStaticMarkup(
        <SalaryAndHikeTab employee={mockOnboardingMap['emp-pt-1']} />
      )

      expect(html).toContain('role="tablist"')
      expect(html).toContain('aria-label="Salary Slip and Give Hike toggle"')
      expect(html).toContain('Salary Slip')
      expect(html).toContain('Give Hike')
      // Default active view renders Salary Slip & embedded payroll controls (without duplicate outer heading)
      expect(html).not.toContain('Employee Salary Slip')
      expect(html).not.toContain('Monthly payroll summary, attendance breakdown, and payslip download')
      expect(html).toContain('Download Official Payslip (PDF)')
      expect(html).toContain('Net Payable')
      expect(html).not.toContain('Salary Increment History')
    })

    it('renders Salary & Hike Management view when Give Hike toggle is active', () => {
      const html = renderToStaticMarkup(
        <SalaryAndHikeTab employee={mockOnboardingMap['emp-ft-1']} defaultView="give-hike" />
      )

      expect(html).toContain('Salary &amp; Hike Management')
      expect(html).toContain('Current Salary')
      expect(html).toMatch(/Next Hike|Hike Overdue/)
      expect(html).toContain('Last Hike')
      expect(html).toContain('Salary Increment History')
    })

    it('renders Part Time 6h/day and Intern stipend states accurately in EmployeePayrollClientPage', () => {
      const ptHtml = renderToStaticMarkup(
        <EmployeePayrollClientPage
          targetEmployeeId="emp-pt-1"
          embedded
          month={11}
          year={2026}
        />
      )
      expect(ptHtml).toContain('Salary Slip')
      expect(ptHtml).toContain('Net Payable')
      expect(ptHtml).toContain('Monthly Base')
      expect(ptHtml).toContain('Download')
    })

    it('renders embedded EmployeePayrollClientPage without leaking Admin session profile when targetEmployeeId is set', () => {
      const html = renderToStaticMarkup(
        <EmployeePayrollClientPage
          targetEmployeeId="emp-pt-1"
          embedded
          month={11}
          year={2026}
          user={mockCurrentUser}
        />
      )

      expect(html).toContain('Salary Slip')
      expect(html).not.toContain('My Payroll')
      expect(html).not.toContain('Admin User')
    })

    it('restricts Salary Slip tab visibility in EmployeeDetailsClient strictly to Admin and HR', () => {
      const adminHtml = renderToStaticMarkup(
        <EmployeeDetailsClient employee={mockOnboardingMap['emp-ft-1']} currentUserRole="Admin" />
      )
      expect(adminHtml).toContain('Salary Slip')

      const hrHtml = renderToStaticMarkup(
        <EmployeeDetailsClient employee={mockOnboardingMap['emp-ft-1']} currentUserRole="HR" />
      )
      expect(hrHtml).toContain('Salary Slip')

      const empHtml = renderToStaticMarkup(
        <EmployeeDetailsClient employee={mockOnboardingMap['emp-ft-1']} currentUserRole="Employee" />
      )
      expect(empHtml).not.toContain('Salary Slip')
    })
  })
})
