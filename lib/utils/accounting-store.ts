import fs from 'fs'
import os from 'os'
import path from 'path'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { invalidateJsonStoreCache, readJsonStoreSync } from '@/lib/utils/file-store-cache'

function resolveStoreDir(): string {
  return path.join(os.tmpdir(), 'triples-accounting')
}

export const ACCOUNTING_STORE_DIR = resolveStoreDir()
export const ACCOUNTING_STORE_PATH = path.join(ACCOUNTING_STORE_DIR, 'accounting_store.json')

const CLOUD_BUCKET = 'accounting-attachments'
const CLOUD_OBJECT_PATH = 'system/accounting_store.json'
let lastCloudSyncAt = 0
let inFlightCloudSync: Promise<boolean> | null = null
let inFlightCloudPush: Promise<void> | null = null
let cloudPushSeq = 0
let hasPendingCloudPush = false
let lastKnownPayload: string | null = null

function sleepSync(ms: number): void {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
  } catch {
    const end = Date.now() + ms
    while (Date.now() < end) {
      // busy-wait fallback
    }
  }
}

export function ensureAccountingStoreDir(): void {
  if (!fs.existsSync(ACCOUNTING_STORE_DIR)) {
    fs.mkdirSync(ACCOUNTING_STORE_DIR, { recursive: true })
  }
}

export function getAccountingStoreMtimeMs(): number {
  try {
    if (!fs.existsSync(ACCOUNTING_STORE_PATH)) return 0
    return fs.statSync(ACCOUNTING_STORE_PATH).mtimeMs
  } catch {
    return 0
  }
}

/**
 * Reads and parses scratch/accounting_store.json safely.
 * Returns null if the file does not exist yet.
 * Throws if the file exists and is corrupted after brief retries, so callers
 * never silently overwrite existing accounting data with an empty store.
 */
export function readAccountingStoreRaw<T = Record<string, any>>(
  filePath: string = ACCOUNTING_STORE_PATH
): T | null {
  if (!fs.existsSync(filePath)) {
    return null
  }

  let lastErr: unknown = null
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const parsed = readJsonStoreSync<T | null>(filePath, null)
      if (!parsed) {
        throw new Error('Accounting store file is empty')
      }
      return parsed
    } catch (err) {
      lastErr = err
      invalidateJsonStoreCache(filePath)
      if (attempt < 4) {
        sleepSync(15)
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Failed to parse accounting store file')
}

function writeLocalAtomic(
  payload: string,
  filePath: string
): number {
  const dir = path.dirname(filePath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }

  const tmpPath = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`

  try {
    fs.writeFileSync(tmpPath, payload, 'utf-8')

    let renamed = false
    let lastErr: unknown = null
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        fs.renameSync(tmpPath, filePath)
        invalidateJsonStoreCache(filePath)
        renamed = true
        break
      } catch (err: any) {
        lastErr = err
        if (err?.code === 'EPERM' || err?.code === 'EBUSY' || err?.code === 'EACCES') {
          sleepSync(10 + attempt * 5)
          continue
        }
        throw err
      }
    }

    if (!renamed) {
      throw lastErr instanceof Error ? lastErr : new Error('Failed to rename accounting store temp file')
    }

    try {
      return fs.statSync(filePath).mtimeMs
    } catch {
      return Date.now()
    }
  } finally {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath)
      }
    } catch {
      // ignore cleanup failure
    }
  }
}

export async function pushAccountingStoreToCloud(store: unknown): Promise<void> {
  const seq = ++cloudPushSeq
  const pushPromise = (async () => {
    try {
      const admin = await createAdminClient()
      const payload = typeof store === 'string' ? store : JSON.stringify(store)
      const { error } = await admin.storage
        .from(CLOUD_BUCKET)
        .upload(CLOUD_OBJECT_PATH, Buffer.from(payload, 'utf-8'), {
          contentType: 'application/json',
          upsert: true,
        })
      if (error) {
        console.error('[AccountingStore] Cloud upload failed:', error.message)
      } else {
        lastCloudSyncAt = Date.now()
        if (cloudPushSeq === seq) {
          hasPendingCloudPush = false
          lastKnownPayload = null
        }
      }
    } catch (err) {
      console.error('[AccountingStore] Cloud upload error:', err)
    } finally {
      if (cloudPushSeq === seq) {
        inFlightCloudPush = null
      }
    }
  })()

  inFlightCloudPush = pushPromise
  return pushPromise
}

export async function syncAccountingStoreFromCloud(force = false): Promise<boolean> {
  if (inFlightCloudPush) {
    await inFlightCloudPush
  }
  const localExists = fs.existsSync(ACCOUNTING_STORE_PATH)
  // Never overwrite newer local writes that have not finished uploading to cloud yet
  if (hasPendingCloudPush && localExists) {
    if (lastKnownPayload) {
      await pushAccountingStoreToCloud(lastKnownPayload)
    }
    return false
  }
  if (!force && localExists && Date.now() - lastCloudSyncAt < 2000) {
    return false
  }
  if (inFlightCloudSync) {
    return inFlightCloudSync
  }

  inFlightCloudSync = (async () => {
    try {
      const admin = await createAdminClient()
      const { data, error } = await admin.storage
        .from(CLOUD_BUCKET)
        .download(CLOUD_OBJECT_PATH)

      if (error || !data) {
        return false
      }

      const text = await data.text()
      if (!text.trim()) return false
      const cloudJson = JSON.parse(text) // validate JSON before overwriting local store
      const localJson = readAccountingStoreRaw<Record<string, any>>(ACCOUNTING_STORE_PATH)
      const localTs = Number(localJson?._metaUpdatedAt || 0)
      const cloudTs = Number(cloudJson?._metaUpdatedAt || 0)
      if (localJson && localTs > cloudTs) {
        // Local store is newer than cloud snapshot; push local instead of overwriting
        void pushAccountingStoreToCloud(JSON.stringify(localJson))
        lastCloudSyncAt = Date.now()
        return false
      }
      writeLocalAtomic(text, ACCOUNTING_STORE_PATH)
      lastCloudSyncAt = Date.now()
      return true
    } catch (err) {
      console.error('[AccountingStore] Cloud sync error:', err)
      return false
    } finally {
      inFlightCloudSync = null
    }
  })()

  return inFlightCloudSync
}

/**
 * Atomically writes data to the accounting store file using a temporary
 * file + rename in the same directory so readers never observe truncated JSON,
 * and schedules a cloud backup to Supabase Storage so serverless deployments persist data.
 */
export function writeAccountingStoreRaw(
  store: unknown,
  filePath: string = ACCOUNTING_STORE_PATH,
  pretty: boolean = false
): number {
  const stamped =
    filePath === ACCOUNTING_STORE_PATH && store && typeof store === 'object' && !Array.isArray(store)
      ? { ...(store as Record<string, unknown>), _metaUpdatedAt: Date.now() }
      : store
  const payload = pretty ? JSON.stringify(stamped, null, 2) : JSON.stringify(stamped)
  const mtimeMs = writeLocalAtomic(payload, filePath)

  if (filePath === ACCOUNTING_STORE_PATH) {
    lastCloudSyncAt = Date.now()
    hasPendingCloudPush = true
    lastKnownPayload = payload
    try {
      after(() => pushAccountingStoreToCloud(payload))
    } catch {
      void pushAccountingStoreToCloud(payload)
    }
  }

  return mtimeMs
}
