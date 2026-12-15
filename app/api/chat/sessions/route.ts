import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { listUserChatSessions } from '@/lib/ai/history'
import { withApiTiming } from '@/lib/utils/api-timing'

export const dynamic = 'force-dynamic'

export const GET = withApiTiming('/api/chat/sessions', async (_req: NextRequest) => {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized: Authentication required' },
      { status: 401 }
    )
  }

  const sessions = await listUserChatSessions(user.id, 15)
  return NextResponse.json({ success: true, sessions }, { status: 200 })
})
