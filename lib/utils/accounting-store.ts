import fs from 'fs'
import path from 'path'

export const ACCOUNTING_STORE_DIR = path.join(process.cwd(), 'scratch')
export const ACCOUNTING_STORE_PATH = path.join(ACCOUNTING_STORE_DIR, 'accounting_store.json')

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
      const raw = fs.readFileSync(filePath, 'utf-8')
      if (!raw.trim()) {
        throw new Error('Accounting store file is empty')
      }
      return JSON.parse(raw) as T
    } catch (err) {
      lastErr = err
      if (attempt < 4) {
        sleepSync(15)
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Failed to parse accounting store file')
}

/**
 * Atomically writes data to scratch/accounting_store.json using a temporary
 * file + rename in the same directory so readers never observe truncated JSON.
 */
export function writeAccountingStoreRaw(
  store: unknown,
  filePath: string = ACCOUNTING_STORE_PATH,
  pretty: boolean = false
): number {
  const dir = path.dirname(filePath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }

  const payload = pretty ? JSON.stringify(store, null, 2) : JSON.stringify(store)
  const tmpPath = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`

  try {
    fs.writeFileSync(tmpPath, payload, 'utf-8')

    let renamed = false
    let lastErr: unknown = null
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        fs.renameSync(tmpPath, filePath)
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
