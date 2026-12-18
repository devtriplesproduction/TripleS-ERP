'use client'

import { useEffect } from 'react'
import { isClientLoginSweepCookie } from '@/lib/utils/cookie-hygiene'

/**
 * Sweeps obsolete non-HttpOnly legacy cookies (e.g. `erp_cleared_*` and stale
 * `sb-*-code-verifier*` entries) on `/login` mount when the user is unauthenticated.
 */
export function LoginCookieCleanup() {
  useEffect(() => {
    if (typeof document === 'undefined' || !document.cookie) return

    const secureAttr =
      typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : ''

    const seen = new Set<string>()
    for (const part of document.cookie.split(';')) {
      const eqIdx = part.indexOf('=')
      const rawName = (eqIdx >= 0 ? part.slice(0, eqIdx) : part).trim()
      if (!rawName || seen.has(rawName)) continue
      seen.add(rawName)

      if (isClientLoginSweepCookie(rawName)) {
        document.cookie = `${rawName}=; Path=/; Max-Age=0; SameSite=Lax${secureAttr}`
      }
    }
  }, [])

  return null
}
