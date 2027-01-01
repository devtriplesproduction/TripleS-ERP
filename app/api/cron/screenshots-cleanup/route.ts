import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import {
  DEFAULT_SCREENSHOT_RETENTION_DAYS,
  purgeExpiredScreenshots,
} from '@/lib/services/screenshot-retention.service'
import { withApiTiming } from '@/lib/utils/api-timing'

export const dynamic = 'force-dynamic'

function isValidCronBearer(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim()
  if (!cronSecret) return false
  const authHeader = req.headers.get('authorization') || ''
  if (!authHeader.toLowerCase().startsWith('bearer ')) return false
  const token = authHeader.slice(7).trim()
  const expectedBuf = Buffer.from(cronSecret, 'utf8')
  const actualBuf = Buffer.from(token, 'utf8')
  if (expectedBuf.length !== actualBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, actualBuf)
}

async function handleCleanup(req: NextRequest) {
  if (!isValidCronBearer(req)) {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    if (user.role !== 'Admin') {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }
  }

  const result = await purgeExpiredScreenshots({
    retentionDays: DEFAULT_SCREENSHOT_RETENTION_DAYS,
  })

  return NextResponse.json(result, { status: result.success ? 200 : 500 })
}

export const GET = withApiTiming('/api/cron/screenshots-cleanup', handleCleanup)
export const POST = withApiTiming('/api/cron/screenshots-cleanup', handleCleanup)
