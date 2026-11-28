/**
 * Generic localStorage helper for auto-saving and restoring form drafts.
 * Handles client/server safety and JSON serialization with error handling.
 */

export function saveDraft<T>(key: string, data: T): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify({ data, savedAt: Date.now() }))
  } catch (err) {
    console.warn(`[draft-storage] Failed to save draft for "${key}":`, err)
  }
}

export function getDraft<T>(key: string): T | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return (parsed?.data as T) ?? null
  } catch (err) {
    console.warn(`[draft-storage] Failed to read draft for "${key}":`, err)
    return null
  }
}

export function clearDraft(key: string): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(key)
  } catch (err) {
    console.warn(`[draft-storage] Failed to clear draft for "${key}":`, err)
  }
}
