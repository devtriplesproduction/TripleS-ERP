/**
 * TripleS ERP — Enterprise Server-Side AuthUser Cache Service
 *
 * Provides a low-latency, in-memory LRU/TTL cache for resolved AuthUser profiles.
 * Eliminates repetitive cross-continent network round-trips to Supabase
 * Auth and database tables on every Server Action invocation.
 *
 * Designed with a clean interface so that an external store (e.g. Redis / Upstash)
 * can be plugged in without changing the calling signature.
 */

import type { AuthUser } from '@/lib/auth'

export interface CacheEntry<T> {
  value: T
  expiresAt: number
}

export interface IAuthUserCache {
  get(userId: string): Promise<AuthUser | null> | AuthUser | null
  set(userId: string, user: AuthUser, ttlSeconds?: number): Promise<void> | void
  delete(userId: string): Promise<void> | void
  clear(): Promise<void> | void
  size(): number
}

// Default TTL: 90 seconds (balance between immediate role reflection and low latency)
const DEFAULT_TTL_SECONDS = 90
const MAX_CACHE_ENTRIES = 500

class InMemoryAuthUserCache implements IAuthUserCache {
  private cache = new Map<string, CacheEntry<AuthUser>>()

  get(userId: string): AuthUser | null {
    if (!userId) return null
    const entry = this.cache.get(userId)
    if (!entry) return null

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(userId)
      return null
    }

    return entry.value
  }

  set(userId: string, user: AuthUser, ttlSeconds: number = DEFAULT_TTL_SECONDS): void {
    if (!userId || !user) return

    // Evict oldest if reaching capacity bounds
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value
      if (oldestKey) this.cache.delete(oldestKey)
    }

    this.cache.set(userId, {
      value: user,
      expiresAt: Date.now() + ttlSeconds * 1000,
    })
  }

  delete(userId: string): void {
    if (userId) {
      this.cache.delete(userId)
    }
  }

  clear(): void {
    this.cache.clear()
  }

  size(): number {
    return this.cache.size
  }
}

// Global singleton instance across server action invocations in the Node process
export const authUserCache = new InMemoryAuthUserCache()

/**
 * Invalidate the cached AuthUser for a specific user ID or clear all entries.
 * Must be invoked whenever roles, permissions, employment status, or profile details change.
 */
export function invalidateAuthUserCache(userId?: string): void {
  if (userId) {
    authUserCache.delete(userId)
  } else {
    authUserCache.clear()
  }
}
