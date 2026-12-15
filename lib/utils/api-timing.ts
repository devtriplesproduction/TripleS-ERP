import { NextRequest, NextResponse } from 'next/server'

/**
 * Wraps a Next.js App Router API handler to log execution time and attach
 * `X-Response-Time` and `Server-Timing` headers for performance observability.
 */
export function withApiTiming<
  TReq extends Request | NextRequest = NextRequest,
  TArgs extends unknown[] = unknown[],
  TRes extends Response = NextResponse,
>(
  routeLabel: string,
  handler: (req: TReq, ...args: TArgs) => Promise<TRes>
) {
  return async (req: TReq, ...args: TArgs): Promise<TRes> => {
    const start = performance.now()
    const method = req.method || 'GET'

    try {
      const res = await handler(req, ...args)
      const durationMs = (performance.now() - start).toFixed(1)
      try {
        res.headers.set('X-Response-Time', `${durationMs}ms`)
        const existingServerTiming = res.headers.get('Server-Timing')
        const metric = `app;dur=${durationMs}`
        res.headers.set(
          'Server-Timing',
          existingServerTiming ? `${existingServerTiming}, ${metric}` : metric
        )
      } catch {
        // Ignore immutable headers on synthetic/redirect responses
      }

      if (Number(durationMs) >= 500) {
        console.warn(`[API PERF][SLOW] ${method} ${routeLabel} -> ${res.status} (${durationMs}ms)`)
      } else {
        console.info(`[API PERF] ${method} ${routeLabel} -> ${res.status} (${durationMs}ms)`)
      }

      return res
    } catch (err) {
      const durationMs = (performance.now() - start).toFixed(1)
      console.error(`[API PERF][ERR] ${method} ${routeLabel} failed after ${durationMs}ms`, err)
      throw err
    }
  }
}
