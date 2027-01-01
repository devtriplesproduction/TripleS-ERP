'use client'

interface CacheEntry {
  data: unknown
  expiresAt: number
}

const responseCache = new Map<string, CacheEntry>()
const inflightRequests = new Map<string, Promise<unknown>>()

/**
 * Deduplicates concurrent in-flight GET requests to the same URL and
 * caches successful JSON responses for `ttlMs` milliseconds.
 */
export async function dedupedFetchJson<T = any>(
  url: string,
  ttlMs = 15_000,
  init?: RequestInit
): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase()
  if (method !== 'GET') {
    const res = await fetch(url, init)
    return res.json() as Promise<T>
  }

  const now = Date.now()
  const cached = responseCache.get(url)
  if (cached && cached.expiresAt > now) {
    return cached.data as T
  }

  const existing = inflightRequests.get(url)
  if (existing) {
    return existing as Promise<T>
  }

  const promise = fetch(url, init)
    .then(async (res) => {
      const json = await res.json()
      if (res.ok && ttlMs > 0) {
        responseCache.set(url, { data: json, expiresAt: Date.now() + ttlMs })
      }
      return json as T
    })
    .finally(() => {
      inflightRequests.delete(url)
    })

  inflightRequests.set(url, promise)
  return promise
}

export function invalidateClientFetchCache(urlPrefix?: string) {
  if (!urlPrefix) {
    responseCache.clear()
    return
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(urlPrefix)) {
      responseCache.delete(key)
    }
  }
}

const actionCache = new Map<string, CacheEntry>()
const inflightActions = new Map<string, Promise<unknown>>()

/**
 * Deduplicates concurrent in-flight Server Action / async calls by key
 * and caches successful results for `ttlMs` milliseconds across route transitions.
 */
export async function dedupedAction<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>,
  force = false
): Promise<T> {
  if (!force) {
    const now = Date.now()
    const cached = actionCache.get(key)
    if (cached && cached.expiresAt > now) {
      return cached.data as T
    }
  }

  const existing = inflightActions.get(key)
  if (existing) {
    return existing as Promise<T>
  }

  const promise = fn()
    .then((res) => {
      if (ttlMs > 0) {
        actionCache.set(key, { data: res, expiresAt: Date.now() + ttlMs })
      }
      return res
    })
    .finally(() => {
      inflightActions.delete(key)
    })

  inflightActions.set(key, promise)
  return promise
}

export function invalidateClientActionCache(keyPrefix?: string) {
  if (!keyPrefix) {
    actionCache.clear()
    return
  }
  for (const key of actionCache.keys()) {
    if (key.startsWith(keyPrefix)) {
      actionCache.delete(key)
    }
  }
}
