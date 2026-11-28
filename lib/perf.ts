/**
 * TripleS ERP — Lightweight Performance Timing Helper
 *
 * Dev-only performance telemetry using `performance.now()`.
 * Used to measure and record execution times for Server Actions, API routes,
 * database queries, and layout rendering without adding runtime overhead in production.
 *
 * Never logs sensitive data, tokens, passwords, or personal credentials.
 */

export interface PerfMeasurement<T> {
  result: T
  durationMs: number
}

const isDev = process.env.NODE_ENV !== 'production'

/**
 * Measure the duration of an asynchronous function.
 * In development, logs duration to the console.
 */
export async function measurePerf<T>(
  name: string,
  fn: () => Promise<T>,
  metadata?: Record<string, string | number | boolean>
): Promise<T> {
  const start = performance.now()
  try {
    return await fn()
  } finally {
    const durationMs = Math.round((performance.now() - start) * 100) / 100
    if (isDev) {
      const metaStr = metadata ? ` ${JSON.stringify(metadata)}` : ''
      const tag = durationMs > 1000 ? '⚠️ SLOW' : durationMs > 350 ? '⏱️ MODERATE' : '⚡ FAST'
      console.log(`[PERF][${tag}] ${name}: ${durationMs}ms${metaStr}`)
    }
  }
}

/**
 * Synchronous variant for measuring CPU-bound blocks (e.g. JSON parsing/serialization).
 */
export function measureSync<T>(name: string, fn: () => T): T {
  const start = performance.now()
  try {
    return fn()
  } finally {
    const durationMs = Math.round((performance.now() - start) * 100) / 100
    if (isDev) {
      console.log(`[PERF][SYNC] ${name}: ${durationMs}ms`)
    }
  }
}
