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
