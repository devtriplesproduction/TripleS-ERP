import type { ScreenshotItem } from '@/lib/actions/time-tracking'

export type ActivityFilter = 'all' | 'active' | 'idle'

export interface ScreenshotFilterOptions {
  searchQuery?: string
  appFilter?: string
  activityFilter?: ActivityFilter
  startTime?: string // HH:mm in Asia/Kolkata
  endTime?: string   // HH:mm in Asia/Kolkata
  sortOrder?: 'asc' | 'desc'
}

export interface ScreenshotEmployeeMeta {
  id: string
  name: string
  employee_id?: string | null
  department?: string | null
  count?: number
}

export interface ScreenshotPdfMetadata {
  isSingleEmployee: boolean
  employeeName: string
  employeeId: string
  department: string
  reportDate: string
  reportDateFormatted: string
  generatedDateFormatted: string
  totalScreenshots: number
  filterSummary: string
  filename: string
}

/**
 * Determine whether a screenshot represents an idle capture.
 */
export function isIdleScreenshot(shot: Pick<ScreenshotItem, 'isIdle' | 'appName' | 'windowTitle'>): boolean {
  return Boolean(
    shot.isIdle === true ||
    shot.appName?.toLowerCase().includes('idle') ||
    shot.windowTitle?.toLowerCase().includes('idle')
  )
}

/**
 * Parse an HH:mm (24h) string into minutes since midnight [0..1439].
 */
export function parseTimeToMinutes(timeStr?: string): number | null {
  if (!timeStr || !timeStr.trim()) return null
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  const hours = Number(match[1])
  const mins = Number(match[2])
  if (!Number.isFinite(hours) || !Number.isFinite(mins) || hours < 0 || hours > 23 || mins < 0 || mins > 59) {
    return null
  }
  return hours * 60 + mins
}

/**
 * Extract minutes since midnight in Asia/Kolkata (IST) from an ISO timestamp.
 */
export function getISTMinutesFromIso(iso: string): number | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)
  const [hh, mm] = formatted.split(':').map(Number)
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null
  return (hh % 24) * 60 + mm
}

/**
 * Extract sorted unique app names from a list of screenshots.
 */
export function getUniqueAppNames(screenshots: ScreenshotItem[]): string[] {
  const apps = new Set<string>()
  for (const s of screenshots) {
    const name = s.appName?.trim()
    if (name) apps.add(name)
  }
  return Array.from(apps).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

/**
 * Apply all screenshot filters (app, activity, IST time range, search) and sorting.
 */
export function filterAndSortScreenshots(
  screenshots: ScreenshotItem[],
  options: ScreenshotFilterOptions = {}
): ScreenshotItem[] {
  const {
    searchQuery = '',
    appFilter = 'All',
    activityFilter = 'all',
    startTime = '',
    endTime = '',
    sortOrder = 'desc',
  } = options

  let list = [...screenshots]

  // 1. App filter
  if (appFilter && appFilter !== 'All') {
    list = list.filter((s) => (s.appName || '').trim() === appFilter)
  }

  // 2. Activity filter (Active / Idle)
  if (activityFilter === 'active') {
    list = list.filter((s) => !isIdleScreenshot(s))
  } else if (activityFilter === 'idle') {
    list = list.filter((s) => isIdleScreenshot(s))
  }

  // 3. Time-of-day filter in Asia/Kolkata (IST)
  const startMin = parseTimeToMinutes(startTime)
  const endMin = parseTimeToMinutes(endTime)
  if (startMin !== null || endMin !== null) {
    const min = startMin !== null ? startMin : 0
    const max = endMin !== null ? endMin : 24 * 60 - 1
    list = list.filter((s) => {
      const shotMin = getISTMinutesFromIso(s.capturedAt)
      if (shotMin === null) return false
      if (min <= max) {
        return shotMin >= min && shotMin <= max
      }
      // Overnight boundary (e.g., 22:00 to 06:00)
      return shotMin >= min || shotMin <= max
    })
  }

  // 4. Search query (matches app name, window title, or employee name)
  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim()
    list = list.filter((s) => {
      const matchApp = s.appName?.toLowerCase().includes(q)
      const matchTitle = s.windowTitle?.toLowerCase().includes(q)
      const matchEmp = s.employeeName?.toLowerCase().includes(q)
      return Boolean(matchApp || matchTitle || matchEmp)
    })
  }

  // 5. Sort by capturedAt
  list.sort((a, b) => {
    const timeA = new Date(a.capturedAt).getTime()
    const timeB = new Date(b.capturedAt).getTime()
    return sortOrder === 'desc' ? timeB - timeA : timeA - timeB
  })

  return list
}

/**
 * Return selected screenshots (preserving filtered sort order) if any are checked,
 * otherwise return all filtered screenshots.
 */
export function getTargetScreenshotsForExport(
  filteredScreenshots: ScreenshotItem[],
  selectedIds: Set<string>
): ScreenshotItem[] {
  if (selectedIds.size > 0) {
    return filteredScreenshots.filter((s) => selectedIds.has(s.id))
  }
  return filteredScreenshots
}

/**
 * Format YYYY-MM-DD into readable "07 Dec 2026".
 */
export function formatReportDate(dateStr: string): string {
  if (!dateStr) return 'N/A'
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return dateStr
  const [, y, m, d] = match
  const utcDate = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)))
  if (Number.isNaN(utcDate.getTime())) return dateStr
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate)
}

/**
 * Format a Date into current IST date string, e.g. "08 Dec 2026 (IST)".
 */
export function formatCurrentISTDate(now: Date = new Date()): string {
  const formatted = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(now)
  return `${formatted} (IST)`
}

function sanitizeFilenamePart(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'Export'
}

export interface BuildPdfMetadataParams {
  selectedEmployeeId?: string
  availableEmployees?: ScreenshotEmployeeMeta[]
  fallbackEmployeeName?: string
  fallbackEmployeeMeta?: {
    name?: string
    employee_id?: string | null
    department?: string | null
  }
  reportDate: string
  totalScreenshots: number
  filters?: ScreenshotFilterOptions
  selectedCount?: number
  now?: Date
}

/**
 * Build PDF header metadata and output filename for either a single employee or All Users.
 */
export function buildScreenshotPdfMetadata(params: BuildPdfMetadataParams): ScreenshotPdfMetadata {
  const {
    selectedEmployeeId,
    availableEmployees = [],
    fallbackEmployeeName,
    fallbackEmployeeMeta,
    reportDate,
    totalScreenshots,
    filters = {},
    selectedCount = 0,
    now = new Date(),
  } = params

  const isSingleEmployee = Boolean(selectedEmployeeId && selectedEmployeeId !== 'All')
  const matchedEmp = isSingleEmployee
    ? availableEmployees.find((e) => e.id === selectedEmployeeId || e.employee_id === selectedEmployeeId)
    : undefined

  const employeeName = isSingleEmployee
    ? (matchedEmp?.name || fallbackEmployeeMeta?.name || fallbackEmployeeName || 'Employee')
    : 'All Employees'
  const employeeId = isSingleEmployee
    ? (matchedEmp?.employee_id || fallbackEmployeeMeta?.employee_id || 'N/A')
    : 'All'
  const department = isSingleEmployee
    ? (matchedEmp?.department || fallbackEmployeeMeta?.department || 'N/A')
    : 'All'

  const filterParts: string[] = []
  if (selectedCount > 0) filterParts.push(`Selected: ${selectedCount}`)
  if (filters.appFilter && filters.appFilter !== 'All') filterParts.push(`App: ${filters.appFilter}`)
  if (filters.activityFilter === 'active') filterParts.push('Activity: Active Only')
  if (filters.activityFilter === 'idle') filterParts.push('Activity: Idle Only')
  if (filters.startTime || filters.endTime) {
    filterParts.push(`Time: ${filters.startTime || '00:00'}-${filters.endTime || '23:59'} IST`)
  }
  if (filters.searchQuery?.trim()) filterParts.push(`Search: "${filters.searchQuery.trim()}"`)

  const filterSummary = filterParts.length > 0 ? filterParts.join(' • ') : 'None (All screenshots)'

  const empFilePart = isSingleEmployee
    ? sanitizeFilenamePart(employeeId !== 'N/A' ? employeeId : employeeName)
    : 'All'
  const dateFilePart = sanitizeFilenamePart(reportDate || 'UnknownDate')

  return {
    isSingleEmployee,
    employeeName,
    employeeId,
    department,
    reportDate,
    reportDateFormatted: formatReportDate(reportDate),
    generatedDateFormatted: formatCurrentISTDate(now),
    totalScreenshots,
    filterSummary,
    filename: `Screenshots-${empFilePart}-${dateFilePart}.pdf`,
  }
}
