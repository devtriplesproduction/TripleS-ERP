import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/auth';
import { flushAuditQueue } from '@/lib/services/audit-queue.service';
import { sendBulkNotifications } from '@/lib/services/bulk-notification.service';
import { batchReviewEODs } from '@/lib/actions/eod';
import { executeJobWithTracking, JobDefinition } from '@/lib/services/job-queue.service';
import { withApiTiming } from '@/lib/utils/api-timing';

export const dynamic = 'force-dynamic';

function isValidCronBearer(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;
  const authHeader = req.headers.get('authorization') || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const expectedBuf = Buffer.from(cronSecret, 'utf8');
  const actualBuf = Buffer.from(token, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Worker endpoint for executing scheduled / queued background jobs.
 * Fail-closed: requires valid CRON_SECRET bearer token OR an authenticated Admin session.
 */
export const POST = withApiTiming('/api/jobs/worker', async (req: NextRequest) => {
  if (!isValidCronBearer(req)) {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (user.role !== 'Admin') {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
  }

  const results: any[] = [];

  try {
    // 1. Flush any pending non-critical audit log buffers
    const flushedAudits = await flushAuditQueue();

    // 2. Fetch pending background jobs from database
    const supabase = await createAdminClient();
    const { data: jobs, error } = await supabase
      .from('background_jobs')
      .select('id, job_type, status, payload, result, idempotency_key, retry_count, max_retries, last_error, created_at, updated_at')
      .in('status', ['PENDING', 'FAILED'])
      .lt('retry_count', 3)
      .order('created_at', { ascending: true })
      .limit(10);

    if (error || !jobs || jobs.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No pending background jobs to process',
        flushedAudits,
        processed: 0,
      });
    }

    for (const job of jobs as JobDefinition[]) {
      let outcome: any;

      if (job.job_type === 'BULK_NOTIFICATION') {
        outcome = await executeJobWithTracking(job, async (payload) => {
          return await sendBulkNotifications(payload);
        });
      } else if (job.job_type === 'BATCH_EOD_REVIEW') {
        outcome = await executeJobWithTracking(job, async (payload) => {
          return await batchReviewEODs(
            payload.eod_ids,
            payload.action,
            payload.rejection_reason,
            { idempotencyKey: job.idempotency_key }
          );
        });
      } else {
        outcome = { status: 'FAILED', error: `Unknown job_type: ${job.job_type}` };
      }

      results.push({ jobId: job.id, type: job.job_type, outcome });
    }

    return NextResponse.json({
      success: true,
      flushedAudits,
      processed: results.length,
      results,
    });
  } catch (err: any) {
    console.error('[Worker API] Exception:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Worker processing failed' },
      { status: 500 }
    );
  }
});

export async function GET(req: NextRequest) {
  return POST(req);
}
