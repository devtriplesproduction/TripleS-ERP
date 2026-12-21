import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  getPersonalNotesAction,
  createPersonalNoteAction,
  updatePersonalNoteAction,
  deletePersonalNoteAction,
  leaveSharedNoteAction,
} from '@/lib/actions/notes'
import fs from 'fs'
import path from 'path'

const mockCurrentUser = vi.fn()
vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => mockCurrentUser(),
}))

const { mockSupabase } = vi.hoisted(() => ({
  mockSupabase: vi.fn().mockImplementation(async () => ({
    from: () => ({
      select: () => ({
        or: () => ({
          is: () => ({
            eq: () => ({
              order: () => ({
                order: () => Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'Table missing' } }),
              }),
            }),
            order: () => ({
              order: () => Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'Table missing' } }),
            }),
          }),
        }),
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'Table missing' } }),
        }),
      }),
      insert: () => ({
        select: () => ({
          single: () => Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'Table missing' } }),
        }),
      }),
      update: () => ({
        eq: () => ({
          eq: () => ({
            select: () => ({
              single: () => Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'Table missing' } }),
            }),
          }),
        }),
      }),
      delete: () => ({
        eq: () => ({
          eq: () => Promise.resolve({ error: { code: 'PGRST205', message: 'Table missing' } }),
        }),
      }),
    }),
  })),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: mockSupabase,
  createAdminClient: mockSupabase,
}))

const STORE_PATH = path.join(process.cwd(), 'scratch', 'personal_notes_sharing_test_store.json')
process.env.PERSONAL_NOTES_STORE_PATH = STORE_PATH

describe('Personal Notes Sharing & Isolation', () => {
  const userA = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'userA@triples.com',
    role: 'Employee' as const,
    employee_id: 'EMP-001',
    employee_name: 'User A',
  }

  const userB = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'userB@triples.com',
    role: 'Admin' as const,
    employee_id: 'EMP-002',
    employee_name: 'User B',
  }

  const userC = {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'userC@triples.com',
    role: 'HR' as const,
    employee_id: 'EMP-003',
    employee_name: 'User C',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockCurrentUser.mockResolvedValue(userA)
    if (fs.existsSync(STORE_PATH)) {
      try {
        fs.writeFileSync(STORE_PATH, '[]', 'utf8')
      } catch {}
    }
  })

  it('keeps unshared notes private while making shared notes visible only to selected recipients', async () => {
    const priv = await createPersonalNoteAction({
      title: 'Private Note',
      content: 'Secret details',
      shared_with: [],
    })
    expect(priv.success).toBe(true)

    const shared = await createPersonalNoteAction({
      title: 'Team Sync Note',
      content: 'Shared agenda',
      shared_with: [userB.id, userA.id], // userA should be stripped out
    })
    expect(shared.success).toBe(true)
    expect(shared.data?.shared_with).toEqual([userB.id])

    // User B sees ONLY the shared note
    mockCurrentUser.mockResolvedValue(userB)
    const userBNotes = await getPersonalNotesAction()
    expect(userBNotes.success).toBe(true)
    expect(userBNotes.data?.map((n) => n.title)).toEqual(['Team Sync Note'])

    // User C sees NEITHER note
    mockCurrentUser.mockResolvedValue(userC)
    const userCNotes = await getPersonalNotesAction()
    expect(userCNotes.success).toBe(true)
    expect(userCNotes.data).toEqual([])
  })

  it('prevents recipients from editing or deleting owner notes, and allows leaving a shared note', async () => {
    const shared = await createPersonalNoteAction({
      title: 'Owner Note',
      content: 'Original content',
      shared_with: [userB.id],
    })
    const noteId = shared.data!.id

    // Recipient B cannot edit or delete Owner A's note
    mockCurrentUser.mockResolvedValue(userB)
    const editRes = await updatePersonalNoteAction(noteId, { content: 'Tampered' })
    expect(editRes.success).toBe(false)
    expect(editRes.error).toBe('Only the note owner can edit this note')

    const delRes = await deletePersonalNoteAction(noteId, false)
    expect(delRes.success).toBe(false)
    expect(delRes.error).toBe('Only the note owner can delete this note')

    // Recipient B can leave the shared note without deleting it for Owner A
    const leaveRes = await leaveSharedNoteAction(noteId)
    expect(leaveRes.success).toBe(true)

    const userBNotes = await getPersonalNotesAction()
    expect(userBNotes.data).toEqual([])

    mockCurrentUser.mockResolvedValue(userA)
    const userANotes = await getPersonalNotesAction()
    expect(userANotes.data?.length).toBe(1)
    expect(userANotes.data?.[0].shared_with).toEqual([])
  })
})
