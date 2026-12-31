import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '@/lib/auth'
import { getISTDateString } from '@/lib/utils/time'

const mockGetRules = vi.fn()
const mockGetHolidaysAction = vi.fn()

vi.mock('@/lib/actions/rulebook', () => ({
  getRules: (...args: any[]) => mockGetRules(...args),
}))

vi.mock('@/actions/holiday.actions', () => ({
  getHolidaysAction: (...args: any[]) => mockGetHolidaysAction(...args),
}))

import { buildErpAssistantSystemPrompt } from '@/lib/ai/erp-context'
import { AI_MODEL_ID, assertAiConfigured } from '@/lib/ai/config'

const baseEmployee: AuthUser = {
  id: 'user-emp-1',
  email: 'emp@triples.test',
  role: 'Employee',
  employee_id: 'TSP001',
  employee_name: 'Asha Rao',
  is_hod: false,
  department: 'Development',
  designation: 'Software Engineer',
}

const contentHodEmployee: AuthUser = {
  id: 'user-hod-1',
  email: 'hod.content@triples.test',
  role: 'Employee',
  employee_id: 'TSP002',
  employee_name: 'Riya Sharma',
  is_hod: true,
  department: 'Content',
  designation: 'Content Lead',
}

const adminUser: AuthUser = {
  id: 'user-admin-1',
  email: 'admin@triples.test',
  role: 'Admin',
  employee_id: 'ADMIN01',
  employee_name: 'Vikram Mehta',
  is_hod: false,
  department: 'Management',
  designation: 'Director',
}

describe('lib/ai/config', () => {
  it('defaults AI_MODEL_ID to a Gemini flash model and validates GEMINI_API_KEY', () => {
    expect(AI_MODEL_ID).toBe('gemini-3.5-flash-lite')

    const originalKey = process.env.GEMINI_API_KEY
    try {
      delete process.env.GEMINI_API_KEY
      expect(assertAiConfigured()).toContain('GEMINI_API_KEY')

      process.env.GEMINI_API_KEY = 'test-key-value'
      expect(assertAiConfigured()).toBeNull()
    } finally {
      if (originalKey === undefined) {
        delete process.env.GEMINI_API_KEY
      } else {
        process.env.GEMINI_API_KEY = originalKey
      }
    }
  })
})

describe('buildErpAssistantSystemPrompt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetRules.mockResolvedValue([
      {
        id: 'rule-1',
        title: 'Remote Work & EOD Policy',
        category: 'Work Policy',
        description: '<p>All employees must submit EOD reports same-day in IST using HH.MM format.</p>',
        version: '2.0',
        status: 'Published',
        created_by: 'admin',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'rule-2',
        title: 'Internal Draft Policy',
        category: 'Human Resources',
        description: 'Should not appear when status is Draft.',
        version: '0.1',
        status: 'Draft',
        created_by: 'hr',
        created_at: '2026-01-02T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
      },
    ])

    mockGetHolidaysAction.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'hol-past',
          date: '2020-01-26',
          name: 'Past Republic Day',
          is_optional: false,
          holiday_type: 'PAID',
        },
        {
          id: 'hol-future',
          date: '2099-12-25',
          name: 'Christmas Day',
          is_optional: false,
          holiday_type: 'PAID',
        },
      ],
    })
  })

  it('includes IST date, live published rulebook policies, upcoming holidays, and Full-Time/Part-Time guidance', async () => {
    const prompt = await buildErpAssistantSystemPrompt(baseEmployee)
    const todayIST = getISTDateString()

    expect(prompt).toContain('You are Onki AI, the TripleS ERP Assistant.')
    expect(prompt).toContain(todayIST)
    expect(prompt).toContain('Remote Work & EOD Policy')
    expect(prompt).toContain('All employees must submit EOD reports same-day in IST using HH.MM format.')
    expect(prompt).not.toContain('Internal Draft Policy')
    expect(prompt).toContain('2099-12-25: **Christmas Day**')
    expect(prompt).not.toContain('Past Republic Day')

    // Quick reference checks
    expect(prompt).toContain('HH.MM')
    expect(prompt).toContain('desktop/laptop-only')
    expect(prompt).toContain('Full Time')
    expect(prompt).toContain('Part Time')
    expect(prompt).toContain('4h–6h')
    expect(prompt).toContain('1st–7th')
    expect(prompt).toContain('Grounding & Security Rules')
  })

  it('excludes /accounting and /employees for Employee role', async () => {
    const prompt = await buildErpAssistantSystemPrompt(baseEmployee)

    expect(prompt).toContain('[EOD Reports](/eod)')
    expect(prompt).toContain('[Leave & WFH](/leave)')
    expect(prompt).toContain('[Meetings & Schedules](/meetings)')
    expect(prompt).toContain('[Feature & Bug Tickets](/support-tickets)')
    expect(prompt).toContain('[Deadlines](/deadlines)')
    expect(prompt).toContain('Developer View (DEVELOPER)')
    expect(prompt).not.toContain('/accounting')
    expect(prompt).not.toContain('/accounting/campaigns')
    expect(prompt).not.toContain('/accounting/treasury')
    expect(prompt).not.toContain('/employees')
    expect(prompt).not.toContain('/time-tracking')
    expect(prompt).not.toContain('/sales')
  })

  it('excludes /accounting and /employees for Content Employee • HOD while allowing Content & Project routes', async () => {
    const prompt = await buildErpAssistantSystemPrompt(contentHodEmployee)

    expect(prompt).toContain('Content View (CONTENT)')
    expect(prompt).not.toContain('Accounting (ACCOUNTING)')
    expect(prompt).toContain('[Content Management](/content-management)')
    expect(prompt).toContain('[Tasks](/tasks)')
    expect(prompt).not.toContain('/accounting')
    expect(prompt).not.toContain('/accounting/campaigns')
    expect(prompt).not.toContain('/accounting/treasury')
    expect(prompt).not.toContain('/employees')
  })

  it('includes full modules including /accounting and /employees for Admin', async () => {
    const prompt = await buildErpAssistantSystemPrompt(adminUser)

    expect(prompt).toContain('[Accounting](/accounting)')
    expect(prompt).toContain('/accounting/campaigns')
    expect(prompt).toContain('/accounting/treasury')
    expect(prompt).toContain('query_projects_and_services')
    expect(prompt).toContain('[Sales CRM](/sales)')
    expect(prompt).toContain('[Employees](/employees)')
    expect(prompt).toContain('[Time Tracking](/time-tracking)')
    expect(prompt).toContain('Admin View (ADMIN)')
    expect(prompt).toContain('Accounting (ACCOUNTING)')
    expect(prompt).toContain('get_retainer_contracts')
    expect(prompt).toContain("IS fully authorized to view any employee's base salary")
  })

  it('includes currentPath page context when provided', async () => {
    const prompt = await buildErpAssistantSystemPrompt(adminUser, { currentPath: '/sales/lead-123' })
    expect(prompt).toContain('Current Page Path: /sales/lead-123')
  })

  it('authorizes HR salary lookups while keeping Employee/Manager strictly blocked from colleagues salaries', async () => {
    const hrPrompt = await buildErpAssistantSystemPrompt({
      ...baseEmployee,
      role: 'HR',
      employee_name: 'Neha Patel',
    })
    expect(hrPrompt).toContain("IS fully authorized to view any employee's base salary")

    const empPrompt = await buildErpAssistantSystemPrompt(baseEmployee)
    expect(empPrompt).toContain("NOT authorized to view any other employee's salary")
    expect(empPrompt).not.toContain('get_retainer_contracts')

    const mgrPrompt = await buildErpAssistantSystemPrompt({
      ...baseEmployee,
      role: 'Manager',
    })
    expect(mgrPrompt).toContain("NOT authorized to view any other employee's salary")
  })

  it('falls back gracefully when live rulebook or holidays fail to load', async () => {
    mockGetRules.mockRejectedValueOnce(new Error('DB connection failed'))
    mockGetHolidaysAction.mockResolvedValueOnce({ success: false, error: 'Timeout' })

    const prompt = await buildErpAssistantSystemPrompt(baseEmployee)

    expect(prompt).toContain('Live Rulebook policies could not be loaded right now')
    expect(prompt).toContain('Live company holiday calendar could not be loaded right now')
    expect(prompt).toContain('[EOD Reports](/eod)')
  })
})
