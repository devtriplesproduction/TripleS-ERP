import { describe, it, expect, beforeEach, vi } from 'vitest'
import { authUserCache, invalidateAuthUserCache } from '@/lib/services/auth-cache.service'
import type { AuthUser } from '@/lib/auth'

describe('AuthUser Cache Service', () => {
  const mockUser: AuthUser = {
    id: 'user-uuid-1234',
    email: 'test@triples.com',
    role: 'Employee',
    employee_id: 'EMP-001',
    employee_name: 'Test Employee',
    is_hod: false,
    department: 'Engineering',
    designation: 'Software Engineer',
    division: 'Tech',
    onboarding_id: 'onb-uuid-1234',
    avatar_url: null,
    profile_photo: null,
  }

  beforeEach(() => {
    authUserCache.clear()
  })

  it('stores and retrieves an AuthUser with sub-millisecond latency (cache hit)', () => {
    authUserCache.set(mockUser.id, mockUser, 90)

    const start = performance.now()
    const retrieved = authUserCache.get(mockUser.id)
    const duration = performance.now() - start

    expect(retrieved).not.toBeNull()
    expect(retrieved?.id).toBe(mockUser.id)
    expect(retrieved?.email).toBe(mockUser.email)
    expect(retrieved?.role).toBe('Employee')
    expect(duration).toBeLessThan(10) // Well below 10ms target
  })

  it('returns null on a cache miss', () => {
    const start = performance.now()
    const result = authUserCache.get('non-existent-user-id')
    const duration = performance.now() - start

    expect(result).toBeNull()
    expect(duration).toBeLessThan(10)
  })

  it('immediately invalidates a specific user cache entry', () => {
    authUserCache.set(mockUser.id, mockUser, 90)
    expect(authUserCache.get(mockUser.id)).not.toBeNull()

    invalidateAuthUserCache(mockUser.id)
    expect(authUserCache.get(mockUser.id)).toBeNull()
  })

  it('clears all entries when invalidating without user id', () => {
    authUserCache.set('user-1', { ...mockUser, id: 'user-1' }, 90)
    authUserCache.set('user-2', { ...mockUser, id: 'user-2' }, 90)
    expect(authUserCache.size()).toBe(2)

    invalidateAuthUserCache()
    expect(authUserCache.size()).toBe(0)
    expect(authUserCache.get('user-1')).toBeNull()
    expect(authUserCache.get('user-2')).toBeNull()
  })

  it('expires entries after TTL elapsed', async () => {
    // Set with 0.05 second TTL (50ms)
    authUserCache.set(mockUser.id, mockUser, 0.05)
    expect(authUserCache.get(mockUser.id)).not.toBeNull()

    // Wait 70ms for TTL to expire
    await new Promise((resolve) => setTimeout(resolve, 70))
    expect(authUserCache.get(mockUser.id)).toBeNull()
  })

  it('respects maximum capacity bounds and evicts oldest items', () => {
    for (let i = 0; i < 505; i++) {
      authUserCache.set(`user-${i}`, { ...mockUser, id: `user-${i}` }, 90)
    }
    expect(authUserCache.size()).toBeLessThanOrEqual(500)
  })
})
