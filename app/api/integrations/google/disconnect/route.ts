import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { disconnectGoogleIntegration } from '@/lib/services/google-calendar.service'

export async function POST() {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 })
  }

  try {
    await disconnectGoogleIntegration(user.id)
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[Google OAuth Disconnect] Error:', err instanceof Error ? err.message : err)
    return NextResponse.json(
      { success: false, error: 'Failed to disconnect Google Calendar' },
      { status: 500 }
    )
  }
}
