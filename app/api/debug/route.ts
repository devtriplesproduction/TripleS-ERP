import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { withApiTiming } from '@/lib/utils/api-timing'

export const GET = withApiTiming('/api/debug', async (_req: NextRequest) => {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Not Found' }, { status: 404 })
  }

  const user = await getCurrentUser()
  if (!user || user.role !== 'Admin') {
    return NextResponse.json({ error: 'Unauthorized: Admin role required' }, { status: 403 })
  }

  const admin = await createAdminClient()
  const { data, error } = await admin.from('eod_reports').select('report_date').limit(200)
  if (error) {
    return NextResponse.json({ ok: false, error: 'Query failed' }, { status: 500 })
  }
  return NextResponse.json({ ok: true, count: data?.length ?? 0 })
})
