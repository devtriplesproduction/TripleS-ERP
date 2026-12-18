export const MAX_REDIRECT_PATH_LENGTH = 256
export const MAX_FORWARDED_SEARCH_LENGTH = 1024
export const MAX_USER_METADATA_BYTES = 1024

const SB_AUTH_COOKIE_REGEX = /^sb-[a-zA-Z0-9_-]+-auth-token(?:\.\d+)?$/
const SB_CODE_VERIFIER_REGEX = /^sb-[a-zA-Z0-9_-]+-code-verifier(?:\.\d+)?$/

/**
 * Returns true for cookie names that should be swept when clearing stale/broken
 * auth or temporary ERP state (logout, unauthenticated /login redirect, revoked session).
 */
export function isStaleAuthOrErpCookie(name: string): boolean {
  return (
    name === 'erp_cleared_notifs' ||
    name.startsWith('erp_cleared_') ||
    name.startsWith('erp_google_oauth_') ||
    SB_AUTH_COOKIE_REGEX.test(name) ||
    SB_CODE_VERIFIER_REGEX.test(name)
  )
}

/**
 * Returns true for any `erp_*` or Supabase auth/verifier cookie that should be
 * expired on explicit logout.
 */
export function isLogoutSweepCookie(name: string): boolean {
  return (
    name.startsWith('erp_') ||
    SB_AUTH_COOKIE_REGEX.test(name) ||
    SB_CODE_VERIFIER_REGEX.test(name)
  )
}

/**
 * Returns true for non-HttpOnly legacy cookies safe to sweep from `document.cookie`
 * on the unauthenticated `/login` screen.
 */
export function isClientLoginSweepCookie(name: string): boolean {
  return name.startsWith('erp_cleared_') || SB_CODE_VERIFIER_REGEX.test(name)
}

/**
 * Validates that a pathname is a safe, bounded internal ERP path suitable for
 * `/login?redirect=...` without risking open redirects or Hostinger 400 header bloat.
 */
export function isSafeInternalRedirectPath(pathname: string): boolean {
  if (!pathname || pathname === '/' || pathname.length > MAX_REDIRECT_PATH_LENGTH) {
    return false
  }
  if (!pathname.startsWith('/') || pathname.startsWith('//')) {
    return false
  }
  if (pathname.includes('\\') || /[\x00-\x1f\x7f<>"']/.test(pathname)) {
    return false
  }
  const lower = pathname.toLowerCase()
  if (
    lower === '/login' ||
    lower.startsWith('/login/') ||
    lower === '/unauthorized' ||
    lower === '/access-disabled'
  ) {
    return false
  }
  return true
}

const COMPACT_METADATA_KEYS = ['role', 'employee_id', 'first_name', 'last_name'] as const

/**
 * Inspects `user_metadata` and returns a compacted object if its serialized JSON
 * exceeds `MAX_USER_METADATA_BYTES`, preserving essential small fields (`role`,
 * `employee_id`, `first_name`, `last_name`) and stripping oversized blobs.
 * Returns `null` when no trimming is needed.
 */
export function buildCompactUserMetadata(
  metadata: Record<string, unknown> | null | undefined
): Record<string, string> | null {
  const safeMeta = metadata && typeof metadata === 'object' ? metadata : {}
  if (JSON.stringify(safeMeta).length <= MAX_USER_METADATA_BYTES) {
    return null
  }

  const compacted: Record<string, string> = {}
  for (const key of COMPACT_METADATA_KEYS) {
    const val = safeMeta[key]
    if (typeof val === 'string' && val.length > 0 && val.length <= 128) {
      compacted[key] = val
    }
  }
  return compacted
}
