import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  syncProjectInvoices,
  getInvoices,
  issueInvoiceAction,
} from '@/lib/actions/accounting-documents'

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({
    id: 'emp-user-456',
    email: 'employee@triplesproduction.com',
    role: 'Admin',
    employee_id: 'EMP-001',
    employee_name: 'Admin User',
  }),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

const STORE_PATH = path.join(process.cwd(), 'scratch', 'accounting_store.json')

describe('Project & Milestone Auto-Invoice Sync', () => {
  const createdProjectIds: string[] = []

  afterEach(() => {
    if (fs.existsSync(STORE_PATH) && createdProjectIds.length > 0) {
      const store = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'))
      store.invoices = (store.invoices || []).filter(
        (inv: any) => !createdProjectIds.includes(inv.project_id)
      )
      fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8')
    }
  })

  it('1. creates one Draft invoice per milestone with unique sequence numbers and project_name', async () => {
    const projectId = `proj-test-${Date.now()}`
    createdProjectIds.push(projectId)
    const res = await syncProjectInvoices({
      projectId,
      projectName: 'Brand Launch Campaign',
      clientId: 'client-123',
      clientName: 'Acme Corp',
      allocatedBudget: 100000,
      milestones: [
        { id: 'ms-1', name: 'Kickoff', type: 'percent', value: 40, due_date: '2026-12-01' },
        { id: 'ms-2', name: 'Final Delivery', type: 'remainder', due_date: '2026-12-20' },
      ],
      userId: 'emp-user-456',
    })

    expect(res.success).toBe(true)
    expect(res.data?.createdInvoiceIds.length).toBe(2)

    const invRes = await getInvoices({ projectId })
    expect(invRes.success).toBe(true)
    const created = invRes.data || []
    expect(created.length).toBe(2)

    const ms1Inv = created.find((i) => i.milestone_id === 'ms-1')!
    const ms2Inv = created.find((i) => i.milestone_id === 'ms-2')!

    expect(ms1Inv.status).toBe('DRAFT')
    expect(ms1Inv.grand_total).toBe(40000)
    expect(ms1Inv.due_date).toBe('2026-12-01')
    expect(ms1Inv.project_name).toBe('Brand Launch Campaign')
    expect(ms1Inv.client_id).toBe('client-123')
    expect(ms1Inv.invoice_number).toMatch(/^INV-2026-27-\d{4}$/)

    expect(ms2Inv.status).toBe('DRAFT')
    expect(ms2Inv.grand_total).toBe(60000)
    expect(ms2Inv.due_date).toBe('2026-12-20')
    expect(ms2Inv.invoice_number).toMatch(/^INV-2026-27-\d{4}$/)
    expect(ms2Inv.invoice_number).not.toBe(ms1Inv.invoice_number)
  })

  it('2. creates a single Draft invoice when budget exists without milestones', async () => {
    const projectId = `proj-budget-${Date.now()}`
    createdProjectIds.push(projectId)
    const res = await syncProjectInvoices({
      projectId,
      projectName: 'Retainer Setup',
      clientId: 'client-456',
      clientName: 'Beta Ltd',
      allocatedBudget: 75000,
      milestones: [],
      deadline: '2026-12-15',
      userId: 'emp-user-456',
    })

    expect(res.success).toBe(true)
    expect(res.data?.createdInvoiceIds.length).toBe(1)

    const invRes = await getInvoices({ projectId })
    const created = invRes.data || []
    expect(created.length).toBe(1)
    expect(created[0].status).toBe('DRAFT')
    expect(created[0].grand_total).toBe(75000)
    expect(created[0].due_date).toBe('2026-12-15')
    expect(created[0].project_name).toBe('Retainer Setup')
    expect(created[0].milestone_id).toBeNull()
    expect(created[0].invoice_number).toMatch(/^INV-2026-27-\d{4}$/)
  })

  it('3. updates Draft milestone invoices, adds new ones, and never touches Issued or Paid invoices', async () => {
    const projectId = `proj-edit-${Date.now()}`
    createdProjectIds.push(projectId)
    await syncProjectInvoices({
      projectId,
      projectName: 'Website Redesign',
      clientId: 'client-789',
      clientName: 'Gamma Inc',
      allocatedBudget: 100000,
      milestones: [
        { id: 'ms-a', name: 'Phase 1', type: 'fixed', value: 50000, due_date: '2026-12-01' },
        { id: 'ms-b', name: 'Phase 2', type: 'fixed', value: 50000, due_date: '2026-12-15' },
      ],
      userId: 'emp-user-456',
    })

    const initialList = (await getInvoices({ projectId })).data || []
    const msAInv = initialList.find((i) => i.milestone_id === 'ms-a')!
    const msBInv = initialList.find((i) => i.milestone_id === 'ms-b')!

    // Issue Phase 1 invoice so it must NOT be touched on future edits
    const issueRes = await issueInvoiceAction(msAInv.id)
    expect(issueRes.success).toBe(true)
    expect(issueRes.data?.invoice_number).toBe(msAInv.invoice_number)

    // Now edit Phase 1 (should be ignored), edit Phase 2 (Draft -> updated), and add Phase 3 (new Draft)
    const editRes = await syncProjectInvoices({
      projectId,
      projectName: 'Website Redesign v2',
      clientId: 'client-789',
      clientName: 'Gamma Inc',
      allocatedBudget: 150000,
      milestones: [
        { id: 'ms-a', name: 'Phase 1 Updated', type: 'fixed', value: 99999, due_date: '2026-12-05' },
        { id: 'ms-b', name: 'Phase 2 Updated', type: 'fixed', value: 60000, due_date: '2026-12-18' },
        { id: 'ms-c', name: 'Phase 3', type: 'fixed', value: 40000, due_date: '2026-12-30' },
      ],
      userId: 'emp-user-456',
    })

    expect(editRes.success).toBe(true)
    expect(editRes.data?.createdInvoiceIds.length).toBe(1)

    const afterList = (await getInvoices({ projectId })).data || []
    expect(afterList.length).toBe(3)

    const afterA = afterList.find((i) => i.milestone_id === 'ms-a')!
    const afterB = afterList.find((i) => i.milestone_id === 'ms-b')!
    const afterC = afterList.find((i) => i.milestone_id === 'ms-c')!

    // Issued invoice untouched
    expect(afterA.status).toBe('ISSUED')
    expect(afterA.grand_total).toBe(50000)
    expect(afterA.due_date).toBe('2026-12-01')

    // Draft invoice updated in place (same ID and invoice_number)
    expect(afterB.id).toBe(msBInv.id)
    expect(afterB.invoice_number).toBe(msBInv.invoice_number)
    expect(afterB.status).toBe('DRAFT')
    expect(afterB.grand_total).toBe(60000)
    expect(afterB.due_date).toBe('2026-12-18')
    expect(afterB.project_name).toBe('Website Redesign v2')

    // New milestone added as Draft
    expect(afterC.status).toBe('DRAFT')
    expect(afterC.grand_total).toBe(40000)
    expect(afterC.due_date).toBe('2026-12-30')
  })
})
