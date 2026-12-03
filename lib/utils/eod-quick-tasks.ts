/**
 * Shared helpers for Quick Tasks -> Today's EOD ("What did you accomplish today?") sync.
 */

/**
 * Returns today's date in Asia/Kolkata (IST) as YYYY-MM-DD.
 */
export function getTodayISTDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/**
 * Normalizes a Quick Task's description or title into a clean single-line EOD entry.
 */
export function normalizeQuickTaskForEOD(
  description?: string | null,
  title?: string | null
): string {
  const raw = (description || title || '').trim()
  if (!raw) return ''
  return raw.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
}

/**
 * Merges synced Quick Task lines into existing `tasks_accomplished` text,
 * preserving one task per line, keeping manual/existing lines intact,
 * and deduplicating case-insensitively.
 */
export function mergeSyncedQuickTasksIntoEODText(
  existingText: string,
  syncedLines: string[]
): string {
  const existingLines = (existingText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  const seen = new Set(existingLines.map((line) => line.toLowerCase()))
  const merged = [...existingLines]

  for (const rawLine of syncedLines) {
    const cleaned = normalizeQuickTaskForEOD(rawLine, null)
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      merged.push(cleaned)
    }
  }

  return merged.join('\n')
}
