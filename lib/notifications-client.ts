'use client'

/**
 * Utility to broadcast notification updates across components and browser tabs.
 */
export function broadcastNotificationUpdate() {
  if (typeof window === 'undefined') return
  try {
    const bc = new BroadcastChannel('erp-notifications-channel')
    bc.postMessage({ type: 'REFRESH_NOTIFICATIONS', timestamp: Date.now() })
    bc.close()
  } catch {
    // BroadcastChannel might not be supported in older environments
  }

  try {
    window.dispatchEvent(new CustomEvent('erp-notification-update', {
      detail: { timestamp: Date.now() }
    }))
  } catch {
    // Ignore error
  }
}

/**
 * Clear all user-scoped and legacy notification sessionStorage cache keys on sign-out.
 */
export function clearNotificationSessionCache() {
  if (typeof window === 'undefined') return
  try {
    const keysToRemove: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)
      if (
        key &&
        (key.startsWith('erp_cached_notifications') ||
          key.startsWith('erp_cached_unread_count'))
      ) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      sessionStorage.removeItem(key)
    }
  } catch {
    // Ignore storage errors
  }
}