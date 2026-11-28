import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { withApiTiming } from '@/lib/utils/api-timing'

export const GET = withApiTiming('/api/debug', async (_req: NextRequest) => {
  const user = await getCurrentUser()
  if (!user || user.role !== 'Admin') {
    return NextResponse.json({ error: 'Unauthorized: Admin role required' }, { status: 403 })
  }

  const { createClient } = require('@supabase/supabase-js')
  const s = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321',
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'dummy',
    { auth: { persistSession: false } }
  )
  const result = await s.from('eod_reports').select('report_date').limit(200)
  return NextResponse.json(result)
})
