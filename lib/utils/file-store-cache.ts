import fs from 'fs'
import path from 'path'

interface FileCacheEntry<T = unknown> {
  value: T
  mtimeMs: number
  ctimeMs: number
  size: number
  cachedAt: number
}

const storeCache = new Map<string, FileCacheEntry>()
const inflightReads = new Map<string, Promise<unknown>>()
const ensuredDirs = new Set<string>()

function cloneValue<T>(val: T): T {
  if (val === null || typeof val !== 'object') return val
  return structuredClone(val)
}

async function ensureDirAsync(dirPath: string): Promise<void> {
  if (ensuredDirs.has(dirPath)) return
  await fs.promises.mkdir(dirPath, { recursive: true })
  ensuredDirs.add(dirPath)
}

function ensureDirSync(dirPath: string): void {
  if (ensuredDirs.has(dirPath)) return
  if (!fs.existsSync(/*turbopackIgnore: true*/ dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true })
  }
  ensuredDirs.add(dirPath)
}

/**
 * Non-blocking, mtime-aware cached JSON file reader.
 * Deduplicates concurrent reads to the same path and avoids re-parsing
 * unchanged files on hot request paths.
 */
export async function readJsonStore<T>(filePath: string, fallback: T): Promise<T> {
  const resolved = path.resolve(filePath)
  try {
    const stat = await fs.promises.stat(/*turbopackIgnore: true*/ resolved)
    const cached = storeCache.get(resolved)
    if (
      cached &&
      cached.mtimeMs === stat.mtimeMs &&
      cached.ctimeMs === stat.ctimeMs &&
      cached.size === stat.size
    ) {
      return cloneValue(cached.value as T)
    }

    const existingInflight = inflightReads.get(resolved)
    if (existingInflight) {
      const val = (await existingInflight) as T
      return cloneValue(val)
    }

    const readPromise = (async () => {
      const raw = await fs.promises.readFile(/*turbopackIgnore: true*/ resolved, 'utf-8')
      const parsed = JSON.parse(raw) as T
      const postStat = await fs.promises.stat(/*turbopackIgnore: true*/ resolved).catch(() => stat)
      storeCache.set(resolved, {
        value: parsed,
        mtimeMs: postStat.mtimeMs,
        ctimeMs: postStat.ctimeMs,
        size: postStat.size,
        cachedAt: Date.now(),
      })
      return parsed
    })().finally(() => {
      inflightReads.delete(resolved)
    })

    inflightReads.set(resolved, readPromise)
    const result = await readPromise
    return cloneValue(result)
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      storeCache.delete(resolved)
    }
    return cloneValue(fallback)
  }
}

/**
 * Non-blocking JSON file writer that immediately updates the in-memory cache.
 */
export async function writeJsonStore<T>(filePath: string, data: T): Promise<void> {
  const resolved = path.resolve(filePath)
  await ensureDirAsync(path.dirname(resolved))
  const serialized = JSON.stringify(data, null, 2)
  await fs.promises.writeFile(/*turbopackIgnore: true*/ resolved, serialized, 'utf-8')
  try {
    const stat = await fs.promises.stat(/*turbopackIgnore: true*/ resolved)
    storeCache.set(resolved, {
      value: cloneValue(data),
      mtimeMs: stat.mtimeMs,
      ctimeMs: stat.ctimeMs,
      size: stat.size,
      cachedAt: Date.now(),
    })
  } catch {
    storeCache.delete(resolved)
  }
}

/**
 * Synchronous mtime-aware cached JSON file reader for legacy sync helpers.
 */
export function readJsonStoreSync<T>(filePath: string, fallback: T): T {
  const resolved = path.resolve(filePath)
  try {
    const stat = fs.statSync(/*turbopackIgnore: true*/ resolved)
    const cached = storeCache.get(resolved)
    if (
      cached &&
      cached.mtimeMs === stat.mtimeMs &&
      cached.ctimeMs === stat.ctimeMs &&
      cached.size === stat.size
    ) {
      return cloneValue(cached.value as T)
    }
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ resolved, 'utf-8')
    const parsed = JSON.parse(raw) as T
    storeCache.set(resolved, {
      value: parsed,
      mtimeMs: stat.mtimeMs,
      ctimeMs: stat.ctimeMs,
      size: stat.size,
      cachedAt: Date.now(),
    })
    return cloneValue(parsed)
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      storeCache.delete(resolved)
    }
    return cloneValue(fallback)
  }
}

/**
 * Synchronous JSON file writer that immediately updates the in-memory cache.
 */
export function writeJsonStoreSync<T>(filePath: string, data: T): void {
  const resolved = path.resolve(filePath)
  ensureDirSync(path.dirname(resolved))
  const serialized = JSON.stringify(data, null, 2)
  fs.writeFileSync(/*turbopackIgnore: true*/ resolved, serialized, 'utf-8')
  try {
    const stat = fs.statSync(/*turbopackIgnore: true*/ resolved)
    storeCache.set(resolved, {
      value: cloneValue(data),
      mtimeMs: stat.mtimeMs,
      ctimeMs: stat.ctimeMs,
      size: stat.size,
      cachedAt: Date.now(),
    })
  } catch {
    storeCache.delete(resolved)
  }
}

export function invalidateJsonStoreCache(filePath?: string): void {
  if (!filePath) {
    storeCache.clear()
    return
  }
  storeCache.delete(path.resolve(filePath))
}
