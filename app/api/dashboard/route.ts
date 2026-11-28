import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { parseRequestedDashboardView } from '@/config/dashboard'
import { loadDashboardViewDataForUser } from '@/lib/actions/dashboard'
import { withApiTiming } from '@/lib/utils/api-timing'

export const dynamic = 'force-dynamic'

export const GET = withApiTiming('/api/dashboard', async (req: NextRequest) => {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Authentication required' },
        { status: 401 }
      )
    }

    const parsedView = parseRequestedDashboardView(req.nextUrl.searchParams)
    if (parsedView === 'INVALID') {
      return NextResponse.json(
        { success: false, error: 'Bad Request: Invalid dashboard view parameter' },
        { status: 400 }
      )
    }

    const result = await loadDashboardViewDataForUser(user, parsedView ?? undefined)
    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error || 'Forbidden' },
        { status: result.status || 403 }
      )
    }

    return NextResponse.json(result, { status: 200 })
  } catch (err: any) {
    console.error('[API /api/dashboard] error:', err)
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error' },
      { status: 500 }
    )
  }
})
