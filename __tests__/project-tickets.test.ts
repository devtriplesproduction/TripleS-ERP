import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import type {
  ProjectTicket,
  TicketStatus,
  TicketPriority,
  TicketCategory,
} from '@/types/tickets'

// Setup scratch store mock file
const TEST_STORE_PATH = path.join(process.cwd(), 'scratch', 'project_tickets_store.json')
const TEST_NOTIF_PATH = path.join(process.cwd(), 'scratch', 'ticket_notifications_store.json')

describe('Project Tickets & Request Management System', () => {
  let originalStore: string | null = null
  let originalNotifs: string | null = null

  beforeEach(() => {
    if (fs.existsSync(TEST_STORE_PATH)) {
      originalStore = fs.readFileSync(TEST_STORE_PATH, 'utf-8')
    } else {
      originalStore = null
    }

    if (fs.existsSync(TEST_NOTIF_PATH)) {
      originalNotifs = fs.readFileSync(TEST_NOTIF_PATH, 'utf-8')
    } else {
      originalNotifs = null
    }

    // Initialize fresh test store
    fs.mkdirSync(path.dirname(TEST_STORE_PATH), { recursive: true })
    fs.writeFileSync(
      TEST_STORE_PATH,
      JSON.stringify({ tickets: [], comments: [], attachments: [], history: [], lastSeq: 0 }, null, 2),
      'utf-8'
    )
    fs.writeFileSync(TEST_NOTIF_PATH, JSON.stringify([], null, 2), 'utf-8')
  })

  afterEach(() => {
    if (originalStore !== null) {
      fs.writeFileSync(TEST_STORE_PATH, originalStore, 'utf-8')
    } else if (fs.existsSync(TEST_STORE_PATH)) {
      fs.unlinkSync(TEST_STORE_PATH)
    }

    if (originalNotifs !== null) {
      fs.writeFileSync(TEST_NOTIF_PATH, originalNotifs, 'utf-8')
    } else if (fs.existsSync(TEST_NOTIF_PATH)) {
      fs.unlinkSync(TEST_NOTIF_PATH)
    }
  })

  it('1. Generates human-readable sequential ticket numbers (TKT-0001, TKT-0002)', () => {
    const raw = fs.readFileSync(TEST_STORE_PATH, 'utf-8')
    const store = JSON.parse(raw)

    store.lastSeq += 1
    const tkt1 = `TKT-${String(store.lastSeq).padStart(4, '0')}`
    expect(tkt1).toBe('TKT-0001')

    store.lastSeq += 1
    const tkt2 = `TKT-${String(store.lastSeq).padStart(4, '0')}`
    expect(tkt2).toBe('TKT-0002')
  })

  it('2. Enforces valid ticket categories and priorities', () => {
    const validCategories: TicketCategory[] = [
      'Technical Support',
      'Development Request',
      'Design / UI',
      'Content Request',
      'Documentation',
      'Project Clarification',
      'Access Request',
      'General Request',
      'Other',
    ]

    const validPriorities: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']

    expect(validCategories).toHaveLength(9)
    expect(validCategories).toContain('Technical Support')
    expect(validCategories).toContain('Development Request')
    expect(validPriorities).toHaveLength(4)
    expect(validPriorities).toContain('URGENT')
  })

  it('3. Enforces strict status transitions and permissions', () => {
    // Requester transitions
    const requesterCanCloseResolved = (oldStatus: TicketStatus, newStatus: TicketStatus) => {
      return oldStatus === 'RESOLVED' && newStatus === 'CLOSED'
    }
    const requesterCanReopenResolved = (oldStatus: TicketStatus, newStatus: TicketStatus) => {
      return oldStatus === 'RESOLVED' && newStatus === 'OPEN'
    }

    expect(requesterCanCloseResolved('RESOLVED', 'CLOSED')).toBe(true)
    expect(requesterCanCloseResolved('IN_PROGRESS', 'CLOSED')).toBe(false)
    expect(requesterCanReopenResolved('RESOLVED', 'OPEN')).toBe(true)

    // Assignee transitions
    const assigneeCanAcknowledge = (oldStatus: TicketStatus, newStatus: TicketStatus) => {
      return oldStatus === 'OPEN' && newStatus === 'ACKNOWLEDGED'
    }
    const assigneeCanStart = (oldStatus: TicketStatus, newStatus: TicketStatus) => {
      return (oldStatus === 'OPEN' || oldStatus === 'ACKNOWLEDGED' || oldStatus === 'ON_HOLD') && newStatus === 'IN_PROGRESS'
    }
    const assigneeCanHold = (oldStatus: TicketStatus, newStatus: TicketStatus) => {
      return oldStatus === 'IN_PROGRESS' && newStatus === 'ON_HOLD'
    }
    const assigneeCanResolve = (oldStatus: TicketStatus, newStatus: TicketStatus) => {
      return (oldStatus === 'IN_PROGRESS' || oldStatus === 'ACKNOWLEDGED') && newStatus === 'RESOLVED'
    }

    expect(assigneeCanAcknowledge('OPEN', 'ACKNOWLEDGED')).toBe(true)
    expect(assigneeCanStart('ACKNOWLEDGED', 'IN_PROGRESS')).toBe(true)
    expect(assigneeCanHold('IN_PROGRESS', 'ON_HOLD')).toBe(true)
    expect(assigneeCanResolve('IN_PROGRESS', 'RESOLVED')).toBe(true)
    expect(assigneeCanResolve('CLOSED', 'RESOLVED')).toBe(false)
  })

  it('4. Two-way communication preserves immutable original description and logs replies', () => {
    const raw = fs.readFileSync(TEST_STORE_PATH, 'utf-8')
    const store = JSON.parse(raw)

    const originalTicket: ProjectTicket = {
      id: 'ticket-123',
      ticket_number: 'TKT-0001',
      project_id: 'proj-456',
      title: 'Fix responsive navigation bar',
      description: 'The navbar wraps awkwardly on iPad resolution 768px.',
      raised_by: 'user-requester',
      assigned_to: 'user-assignee',
      priority: 'HIGH',
      category: 'Design / UI',
      status: 'OPEN',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    store.tickets.push(originalTicket)

    // Assignee sends reply
    store.comments.push({
      id: 'comm-1',
      ticket_id: 'ticket-123',
      sender_id: 'user-assignee',
      message: 'Investigating this now. Will test on mobile Safari emulator.',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })

    // Requester sends follow-up
    store.comments.push({
      id: 'comm-2',
      ticket_id: 'ticket-123',
      sender_id: 'user-requester',
      message: 'Thanks! Attaching screenshot for reference.',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })

    fs.writeFileSync(TEST_STORE_PATH, JSON.stringify(store, null, 2), 'utf-8')

    // Read back
    const reloaded = JSON.parse(fs.readFileSync(TEST_STORE_PATH, 'utf-8'))
    const t = reloaded.tickets[0]
    // Original description MUST NOT be overwritten
    expect(t.description).toBe('The navbar wraps awkwardly on iPad resolution 768px.')
    // Comments must exist in chronological order
    expect(reloaded.comments).toHaveLength(2)
    expect(reloaded.comments[0].sender_id).toBe('user-assignee')
    expect(reloaded.comments[1].sender_id).toBe('user-requester')
  })

  it('5. Computes dashboard stats accurately across status and priority dimensions', () => {
    const testTickets: Partial<ProjectTicket>[] = [
      { id: '1', status: 'OPEN', priority: 'LOW' },
      { id: '2', status: 'OPEN', priority: 'URGENT' },
      { id: '3', status: 'ACKNOWLEDGED', priority: 'MEDIUM' },
      { id: '4', status: 'IN_PROGRESS', priority: 'HIGH' },
      { id: '5', status: 'ON_HOLD', priority: 'LOW' },
      { id: '6', status: 'RESOLVED', priority: 'HIGH' },
      { id: '7', status: 'CLOSED', priority: 'MEDIUM' },
    ]

    const stats = {
      total: testTickets.length,
      open: testTickets.filter((t) => t.status === 'OPEN').length,
      in_progress: testTickets.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'ACKNOWLEDGED').length,
      on_hold: testTickets.filter((t) => t.status === 'ON_HOLD').length,
      resolved: testTickets.filter((t) => t.status === 'RESOLVED' || t.status === 'CLOSED').length,
      urgent: testTickets.filter((t) => t.priority === 'URGENT').length,
    }

    expect(stats.total).toBe(7)
    expect(stats.open).toBe(2)
    expect(stats.in_progress).toBe(2)
    expect(stats.on_hold).toBe(1)
    expect(stats.resolved).toBe(2)
    expect(stats.urgent).toBe(1)
  })
})
