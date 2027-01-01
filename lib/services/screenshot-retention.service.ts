import { createAdminClient } from '@/lib/supabase/server'
import { extractStoragePathFromUrl, normalizeStoragePath } from '@/lib/utils/time-tracking'

export const DEFAULT_SCREENSHOT_RETENTION_DAYS = 15
const DEFAULT_BATCH_SIZE = 500
const STORAGE_REMOVE_CHUNK_SIZE = 100
const MAX_BATCHES_PER_RUN = 20

export interface PurgeExpiredScreenshotsOptions {
  retentionDays?: number
  batchSize?: number
  maxBatches?: number
  now?: Date
}

export interface PurgeExpiredScreenshotsResult {
  success: boolean
  retentionDays: number
  cutoffIso: string
  deletedCount: number
  storageRemovedCount: number
  batchesProcessed: number
  hasMore: boolean
  warnings: string[]
  error?: string
}

/**
 * Purges desktop screenshots older than `retentionDays` (default: 15 days)
 * from both Supabase Storage (`screenshots` bucket) and `public.session_screenshots`.
 * Preserves time_sessions, session_breaks, and activity_logs.
 */
export async function purgeExpiredScreenshots(
  options: PurgeExpiredScreenshotsOptions = {}
): Promise<PurgeExpiredScreenshotsResult> {
  const retentionDays = Math.max(1, Math.floor(options.retentionDays ?? DEFAULT_SCREENSHOT_RETENTION_DAYS))
  const batchSize = Math.max(1, Math.min(1000, Math.floor(options.batchSize ?? DEFAULT_BATCH_SIZE)))
  const maxBatches = Math.max(1, Math.floor(options.maxBatches ?? MAX_BATCHES_PER_RUN))
  const now = options.now ?? new Date()
  const cutoffIso = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000).toISOString()

  const warnings: string[] = []
  let deletedCount = 0
  let storageRemovedCount = 0
  let batchesProcessed = 0
  let hasMore = false

  try {
    const adminSupa = await createAdminClient()

    for (let batch = 0; batch < maxBatches; batch++) {
      const { data: expiredRows, error: fetchErr } = await adminSupa
        .from('session_screenshots')
        .select('id, storage_path, image_url')
        .lt('captured_at', cutoffIso)
        .order('captured_at', { ascending: true })
        .limit(batchSize)

      if (fetchErr) {
        return {
          success: false,
          retentionDays,
          cutoffIso,
          deletedCount,
          storageRemovedCount,
          batchesProcessed,
          hasMore: false,
          warnings,
          error: `Failed to query expired screenshots: ${fetchErr.message}`,
        }
      }

      if (!expiredRows || expiredRows.length === 0) {
        break
      }

      batchesProcessed += 1

      // Resolve unique storage paths in this batch
      const storagePaths: string[] = []
      for (const row of expiredRows) {
        let path = row.storage_path ? normalizeStoragePath(row.storage_path) : null
        if (!path && row.image_url) {
          path = extractStoragePathFromUrl(row.image_url)
        }
        if (path && !storagePaths.includes(path)) {
          storagePaths.push(path)
        }
      }

      // Remove storage files in safe chunks; storage warnings are non-fatal
      for (let i = 0; i < storagePaths.length; i += STORAGE_REMOVE_CHUNK_SIZE) {
        const chunk = storagePaths.slice(i, i + STORAGE_REMOVE_CHUNK_SIZE)
        try {
          const { error: storageErr } = await adminSupa.storage
            .from('screenshots')
            .remove(chunk)
          if (storageErr) {
            warnings.push(`Storage remove warning: ${storageErr.message}`)
          } else {
            storageRemovedCount += chunk.length
          }
        } catch (stErr: any) {
          warnings.push(`Storage remove exception: ${stErr?.message || 'Unknown storage error'}`)
        }
      }

      // Delete DB rows from session_screenshots only
      const idsToDelete = expiredRows.map((r: { id: string }) => r.id)
      const { error: deleteErr } = await adminSupa
        .from('session_screenshots')
        .delete()
        .in('id', idsToDelete)

      if (deleteErr) {
        return {
          success: false,
          retentionDays,
          cutoffIso,
          deletedCount,
          storageRemovedCount,
          batchesProcessed,
          hasMore: true,
          warnings,
          error: `Failed to delete expired screenshot records: ${deleteErr.message}`,
        }
      }

      deletedCount += idsToDelete.length

      if (expiredRows.length < batchSize) {
        break
      }

      if (batch === maxBatches - 1) {
        hasMore = true
      }
    }

    // Write append-only audit log entry when records were purged
    if (deletedCount > 0) {
      try {
        await adminSupa.from('security_audit_logs').insert({
          event_type: 'screenshot_retention_purged',
          status: 'Success',
          auth_method: 'Cron',
          flag_reason: `Automatically purged ${deletedCount} screenshot(s) older than ${retentionDays} days (before ${cutoffIso})`,
          metadata: {
            action: 'purge_expired_screenshots',
            retention_days: retentionDays,
            cutoff_iso: cutoffIso,
            deleted_count: deletedCount,
            storage_removed_count: storageRemovedCount,
            batches_processed: batchesProcessed,
            has_more: hasMore,
            warnings: warnings.length > 0 ? warnings : undefined,
          },
          created_at: new Date().toISOString(),
        })
      } catch (auditErr: any) {
        warnings.push(`Audit log warning: ${auditErr?.message || 'Failed to record audit log'}`)
      }
    }

    return {
      success: true,
      retentionDays,
      cutoffIso,
      deletedCount,
      storageRemovedCount,
      batchesProcessed,
      hasMore,
      warnings,
    }
  } catch (err: any) {
    return {
      success: false,
      retentionDays,
      cutoffIso,
      deletedCount,
      storageRemovedCount,
      batchesProcessed,
      hasMore: false,
      warnings,
      error: err?.message || 'Unexpected error during screenshot retention purge',
    }
  }
}
