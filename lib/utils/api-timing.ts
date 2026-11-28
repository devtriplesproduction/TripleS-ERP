import { NextRequest, NextResponse } from 'next/server'

/**
 * Wraps a Next.js App Router API handler to log execution time and attach
 * an `X-Response-Time` header for performance observability.
 */
export function withApiTiming<TReq extends Request | NextRequest = NextRequest>(
  routeLabel: string,
  handler: (req: TReq) => Promise<NextResponse>
) {
  return async (req: TReq): Promise<NextResponse> => {
    const start = performance.now()
    const method = req.method || 'GET'

    try {
      const res = await handler(req)
      const durationMs = (performance.now() - start).toFixed(1)
      res.headers.set('X-Response-Time', `${durationMs}ms`)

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
