import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { isAdminRole } from '@/config/departments'
import { getMeetingsAction } from '@/lib/actions/meetings'
import { MeetingsClient } from '@/components/meetings/MeetingsClient'
import type { MeetingsListPayload } from '@/types/meetings'

export const metadata: Metadata = {
  title: 'Meetings & Schedules | TripleS ERP',
  description: 'Schedule and manage online Google Meet sessions and in-person office meetings.',
}

export const dynamic = 'force-dynamic'

export default async function MeetingsPage() {
  const user = await requireRole('/meetings')

  const res = await getMeetingsAction()

  const fallbackPayload: MeetingsListPayload = {
    meetings: [],
    stats: {
      todayTotal: 0,
      upcomingOnline: 0,
      upcomingOffline: 0,
      upcomingShooting: 0,
      liveNow: 0,
    },
    googleStatus: {
      configured: false,
      connected: false,
      googleEmail: null,
      syncEnabled: false,
      lastSyncedAt: null,
    },
    participants: [],
    viewer: {
      userId: user.id,
      email: user.email,
      name: user.employee_name || user.email,
      role: user.role,
      isAdmin: isAdminRole(user.role),
    },
  }

  return (
    <MeetingsClient
      initialData={res.success && res.data ? res.data : fallbackPayload}
      initialWarning={res.warning}
    />
  )
}
