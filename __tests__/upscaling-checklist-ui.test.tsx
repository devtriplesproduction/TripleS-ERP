import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('@/lib/actions/upscaling', () => ({
  auditUpscalingItemAction: vi.fn(),
}))

// Render Dialog portals inline for static markup inspection
vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ open, children }: any) => (open ? <div data-testid="dialog">{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}))

import { UpscalingAuditModal } from '@/components/upscaling/UpscalingAuditModal'
import type { UpscalingAuditItem } from '@/types/upscaling'

const sampleAuditItem: UpscalingAuditItem = {
  id: 'item-1',
  employee_id: 'onb-1',
  user_id: 'emp-1',
  plan_year: 2026,
  plan_month: 12,
  title: 'Next.js 16 Patterns',
  category: 'Frontend',
  description: 'Master server actions',
  resource_url: null,
  estimated_hours: 0,
  time_spent_minutes: 0,
  progress_percent: 50,
  status: 'In Progress',
  learning_notes: null,
  completed_at: null,
  hr_audit_status: 'Pending',
  hr_audit_note: null,
  hr_audited_by: null,
  hr_audited_at: null,
  admin_audit_status: 'Pending',
  admin_audit_note: null,
  admin_audited_by: null,
  admin_audited_at: null,
  added_by: 'emp-1',
  added_by_reason: null,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-09T10:00:00Z',
  employee_name: 'Omkar Sawant',
  employee_code: 'EMP-003',
  employee_email: 'omkar@tsp.com',
  employee_role: 'Employee',
  department: 'Development',
  designation: 'Full-Stack Developer',
  profile_photo: null,
  checklist: [
    {
      id: 'cl-1',
      item_id: 'item-1',
      user_id: 'emp-1',
      target_date: '2026-12-10',
      title: 'Read Server Actions docs',
      is_completed: true,
      completed_at: '2026-12-09T09:00:00Z',
      order_index: 0,
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-09T09:00:00Z',
    },
    {
      id: 'cl-2',
      item_id: 'item-1',
      user_id: 'emp-1',
      target_date: '2026-12-15',
      title: 'Build demo module',
      is_completed: false,
      completed_at: null,
      order_index: 1,
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
    },
  ],
}

describe('UpscalingAuditModal Read-Only Checklist UI', () => {
  it('renders checked and unchecked checklist checkboxes strictly disabled / read-only for Admin and HR', () => {
    for (const role of ['Admin', 'HR'] as const) {
      const html = renderToStaticMarkup(
        <UpscalingAuditModal
          open={true}
          onOpenChange={() => {}}
          item={sampleAuditItem}
          viewerRole={role}
          onAudited={() => {}}
        />
      )

      expect(html).toContain('Date-Wise Learning Checklist (1/2)')
      expect(html).toContain('Read-only')
      expect(html).toContain('Read Server Actions docs')
      expect(html).toContain('Build demo module')
      expect(html).toContain('pointer-events-none')

      // Every rendered checkbox must have disabled / data-disabled
      const checkboxMatches = html.match(/data-slot="checkbox"[^>]*>/g) || []
      expect(checkboxMatches).toHaveLength(2)
      for (const tag of checkboxMatches) {
        expect(tag).toContain('disabled')
      }
      expect(html).toContain('aria-readonly="true"')
    }
  })
})
