import fs from 'fs'
import os from 'os'
import path from 'path'
import { NextRequest, NextResponse } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withApiTiming } from '@/lib/utils/api-timing'
import {
  invalidateJsonStoreCache,
  readJsonStore,
  readJsonStoreSync,
  writeJsonStore,
  writeJsonStoreSync,
} from '@/lib/utils/file-store-cache'
import {
  dedupedFetchJson,
  invalidateClientFetchCache,
  dedupedAction,
  invalidateClientActionCache,
} from '@/lib/utils/client-fetch-cache'

describe('API & Performance Optimization Regressions', () => {
  const tempFiles: string[] = []

  afterEach(() => {
    for (const file of tempFiles.splice(0)) {
      invalidateJsonStoreCache(file)
      try {
        if (fs.existsSync(file)) fs.unlinkSync(file)
      } catch {
        // ignore cleanup errors
      }
    }
    invalidateClientFetchCache()
    invalidateClientActionCache()
    vi.restoreAllMocks()
  })

  describe('withApiTiming', () => {
    it('attaches X-Response-Time and Server-Timing headers and forwards dynamic context args', async () => {
      const handler = withApiTiming(
        '/api/test/[id]',
        async (_req: NextRequest, context: { params: Promise<{ id: string }> }) => {
          const { id } = await context.params
          return NextResponse.json({ ok: true, id }, { status: 200 })
        }
      )

      const req = new NextRequest('http://localhost/api/test/abc-123')
      const res = await handler(req, { params: Promise.resolve({ id: 'abc-123' }) })
      const body = await res.json()

      expect(res.status).toBe(200)
      expect(body).toEqual({ ok: true, id: 'abc-123' })
      expect(res.headers.get('X-Response-Time')).toMatch(/^\d+\.\d+ms$/)
      expect(res.headers.get('Server-Timing')).toMatch(/^app;dur=\d+\.\d+$/)
    })
  })

  describe('mtime-aware file-store-cache', () => {
    it('caches sync reads, clones returned objects, and invalidates immediately on write', () => {
      const filePath = path.join(os.tmpdir(), `triples-opt-sync-${Date.now()}-${Math.random().toString(36).slice(2)}.json`)
      tempFiles.push(filePath)

      writeJsonStoreSync(filePath, [{ id: '1', name: 'Alpha' }])
      const readSpy = vi.spyOn(fs, 'readFileSync')

      const first = readJsonStoreSync<Array<{ id: string; name: string }>>(filePath, [])
      const second = readJsonStoreSync<Array<{ id: string; name: string }>>(filePath, [])

      expect(first).toEqual([{ id: '1', name: 'Alpha' }])
      expect(second).toEqual([{ id: '1', name: 'Alpha' }])
      // Both reads hit the in-memory cache populated by writeJsonStoreSync
      expect(readSpy).not.toHaveBeenCalled()

      // Mutating returned array must not corrupt cached entry
      first[0].name = 'Mutated'
      const third = readJsonStoreSync<Array<{ id: string; name: string }>>(filePath, [])
      expect(third[0].name).toBe('Alpha')

      // Writing updates cache immediately
      writeJsonStoreSync(filePath, [{ id: '2', name: 'Beta' }])
      const fourth = readJsonStoreSync<Array<{ id: string; name: string }>>(filePath, [])
      expect(fourth).toEqual([{ id: '2', name: 'Beta' }])
    })

    it('deduplicates concurrent async reads and invalidates on writeJsonStore', async () => {
      const filePath = path.join(os.tmpdir(), `triples-opt-async-${Date.now()}-${Math.random().toString(36).slice(2)}.json`)
      tempFiles.push(filePath)

      fs.writeFileSync(filePath, JSON.stringify({ count: 42 }), 'utf-8')
      const readPromiseSpy = vi.spyOn(fs.promises, 'readFile')

      const [a, b, c] = await Promise.all([
        readJsonStore(filePath, { count: 0 }),
        readJsonStore(filePath, { count: 0 }),
        readJsonStore(filePath, { count: 0 }),
      ])

      expect(a).toEqual({ count: 42 })
      expect(b).toEqual({ count: 42 })
      expect(c).toEqual({ count: 42 })
      expect(readPromiseSpy).toHaveBeenCalledTimes(1)

      await writeJsonStore(filePath, { count: 99 })
      const afterWrite = await readJsonStore(filePath, { count: 0 })
      expect(afterWrite).toEqual({ count: 99 })
    })
  })

  describe('dedupedFetchJson', () => {
    it('deduplicates concurrent GET calls and invalidates cleanly', async () => {
      const fetchMock = vi.fn().mockImplementation(async () => ({
        ok: true,
        json: async () => ({ sessions: [{ id: 's1' }] }),
      }))
      vi.stubGlobal('fetch', fetchMock)

      const [r1, r2] = await Promise.all([
        dedupedFetchJson('/api/chat/sessions', 10_000),
        dedupedFetchJson('/api/chat/sessions', 10_000),
      ])

      expect(r1).toEqual({ sessions: [{ id: 's1' }] })
      expect(r2).toEqual({ sessions: [{ id: 's1' }] })
      expect(fetchMock).toHaveBeenCalledTimes(1)

      // Cached hit within TTL
      const r3 = await dedupedFetchJson('/api/chat/sessions', 10_000)
      expect(r3).toEqual({ sessions: [{ id: 's1' }] })
      expect(fetchMock).toHaveBeenCalledTimes(1)

      // Invalidate forces fresh fetch
      invalidateClientFetchCache('/api/chat/sessions')
      await dedupedFetchJson('/api/chat/sessions', 10_000)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })
  })

  describe('dedupedAction', () => {
    it('deduplicates concurrent Server Action calls and supports force/invalidation', async () => {
      const actionMock = vi.fn().mockResolvedValue({ success: true, count: 3 })

      const [a, b] = await Promise.all([
        dedupedAction('navbar:test', 10_000, actionMock),
        dedupedAction('navbar:test', 10_000, actionMock),
      ])

      expect(a).toEqual({ success: true, count: 3 })
      expect(b).toEqual({ success: true, count: 3 })
      expect(actionMock).toHaveBeenCalledTimes(1)

      // Cached hit within TTL
      await dedupedAction('navbar:test', 10_000, actionMock)
      expect(actionMock).toHaveBeenCalledTimes(1)

      // Force bypasses TTL cache
      await dedupedAction('navbar:test', 10_000, actionMock, true)
      expect(actionMock).toHaveBeenCalledTimes(2)

      // Invalidate prefix clears cache
      invalidateClientActionCache('navbar:')
      await dedupedAction('navbar:test', 10_000, actionMock)
      expect(actionMock).toHaveBeenCalledTimes(3)
    })
  })
})
