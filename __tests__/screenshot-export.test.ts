import { describe, expect, it } from 'vitest'
import type { ScreenshotItem } from '@/lib/actions/time-tracking'
import {
  buildScreenshotPdfMetadata,
  filterAndSortScreenshots,
  getISTMinutesFromIso,
  getTargetScreenshotsForExport,
  getUniqueAppNames,
  type ScreenshotEmployeeMeta,
} from '@/lib/utils/screenshot-export'

const SAMPLE_SHOTS: ScreenshotItem[] = [
  {
    id: 's1',
    sessionId: 'sess-1',
    employeeId: 'emp-1',
    employeeName: 'Omkar Sawant',
    sessionDate: '2026-12-07',
    // 10:00 IST = 04:30 UTC
    capturedAt: '2026-12-07T04:30:00.000Z',
    capturedAtFormatted: '10:00 AM',
    imageUrl: 'https://example.com/s1.jpg',
    fileSizeBytes: 120000,
    fileSizeFormatted: '120 KB',
    appName: 'chrome',
    windowTitle: 'TripleS ERP - Deployments',
    isIdle: false,
  },
  {
    id: 's2',
    sessionId: 'sess-1',
    employeeId: 'emp-1',
    employeeName: 'Omkar Sawant',
    sessionDate: '2026-12-07',
    // 13:30 IST = 08:00 UTC
    capturedAt: '2026-12-07T08:00:00.000Z',
    capturedAtFormatted: '01:30 PM',
    imageUrl: 'https://example.com/s2.jpg',
    fileSizeBytes: 140000,
    fileSizeFormatted: '140 KB',
    appName: 'Antigravity IDE',
    windowTitle: 'EmployeeScreenshotsGallery.tsx - Idle timeout',
    isIdle: true,
  },
  {
    id: 's3',
    sessionId: 'sess-2',
    employeeId: 'emp-2',
    employeeName: 'Prince Nandagawali',
    sessionDate: '2026-12-07',
    // 18:15 IST = 12:45 UTC
    capturedAt: '2026-12-07T12:45:00.000Z',
    capturedAtFormatted: '06:15 PM',
    imageUrl: 'https://example.com/s3.jpg',
    fileSizeBytes: 180000,
    fileSizeFormatted: '180 KB',
    appName: 'Photoshop',
    windowTitle: 'Banner-Final.psd',
    isIdle: false,
  },
  {
    id: 's4',
    sessionId: 'sess-2',
    employeeId: 'emp-2',
    employeeName: 'Prince Nandagawali',
    sessionDate: '2026-12-07',
    // 19:00 IST = 13:30 UTC
    capturedAt: '2026-12-07T13:30:00.000Z',
    capturedAtFormatted: '07:00 PM',
    imageUrl: 'https://example.com/s4.jpg',
    fileSizeBytes: 150000,
    fileSizeFormatted: '150 KB',
    appName: 'chrome',
    windowTitle: 'Design Inspiration',
    isIdle: true,
  },
]

const SAMPLE_EMPLOYEES: ScreenshotEmployeeMeta[] = [
  {
    id: 'emp-1',
    name: 'Omkar Sawant',
    employee_id: 'EMP-003',
    department: 'Development',
    count: 2,
  },
  {
    id: 'emp-2',
    name: 'Prince Nandagawali',
    employee_id: 'EMP-008',
    department: 'Design',
    count: 2,
  },
]

describe('screenshot-export multi-filter logic', () => {
  it('extracts sorted unique app names', () => {
    expect(getUniqueAppNames(SAMPLE_SHOTS)).toEqual(['Antigravity IDE', 'chrome', 'Photoshop'])
  })

  it('parses IST minutes accurately from ISO timestamps', () => {
    expect(getISTMinutesFromIso('2026-12-07T04:30:00.000Z')).toBe(10 * 60)
    expect(getISTMinutesFromIso('2026-12-07T08:00:00.000Z')).toBe(13 * 60 + 30)
    expect(getISTMinutesFromIso('invalid')).toBeNull()
  })

  it('filters by appName', () => {
    const res = filterAndSortScreenshots(SAMPLE_SHOTS, { appFilter: 'chrome' })
    expect(res.map((s) => s.id)).toEqual(['s4', 's1'])
  })

  it('filters by activity status (active vs idle)', () => {
    const active = filterAndSortScreenshots(SAMPLE_SHOTS, { activityFilter: 'active', sortOrder: 'asc' })
    expect(active.map((s) => s.id)).toEqual(['s1', 's3'])

    const idle = filterAndSortScreenshots(SAMPLE_SHOTS, { activityFilter: 'idle', sortOrder: 'asc' })
    expect(idle.map((s) => s.id)).toEqual(['s2', 's4'])
  })

  it('filters by IST time range (From - To)', () => {
    const res = filterAndSortScreenshots(SAMPLE_SHOTS, {
      startTime: '12:00',
      endTime: '18:30',
      sortOrder: 'asc',
    })
    expect(res.map((s) => s.id)).toEqual(['s2', 's3'])
  })

  it('combines app, activity, time range, searchQuery, and sortOrder', () => {
    const res = filterAndSortScreenshots(SAMPLE_SHOTS, {
      appFilter: 'chrome',
      activityFilter: 'active',
      startTime: '09:00',
      endTime: '11:00',
      searchQuery: 'deployments',
      sortOrder: 'desc',
    })
    expect(res.map((s) => s.id)).toEqual(['s1'])
  })

  it('returns only selectedIds (in filtered order) when checkboxes are selected, else all filtered', () => {
    const filtered = filterAndSortScreenshots(SAMPLE_SHOTS, { sortOrder: 'desc' })
    expect(getTargetScreenshotsForExport(filtered, new Set()).map((s) => s.id)).toEqual(['s4', 's3', 's2', 's1'])

    const selected = getTargetScreenshotsForExport(filtered, new Set(['s1', 's3']))
    expect(selected.map((s) => s.id)).toEqual(['s3', 's1'])
  })
})

describe('buildScreenshotPdfMetadata', () => {
  const fixedNow = new Date('2026-12-08T05:20:00.000Z') // 08 Dec 2026 10:50 IST

  it('populates Employee Name, Employee ID, Department, and Date when a specific employee is selected', () => {
    const meta = buildScreenshotPdfMetadata({
      selectedEmployeeId: 'emp-1',
      availableEmployees: SAMPLE_EMPLOYEES,
      reportDate: '2026-12-07',
      totalScreenshots: 14,
      filters: {
        appFilter: 'chrome',
        activityFilter: 'active',
        startTime: '09:00',
        endTime: '18:00',
      },
      now: fixedNow,
    })

    expect(meta.isSingleEmployee).toBe(true)
    expect(meta.employeeName).toBe('Omkar Sawant')
    expect(meta.employeeId).toBe('EMP-003')
    expect(meta.department).toBe('Development')
    expect(meta.reportDate).toBe('2026-12-07')
    expect(meta.reportDateFormatted).toBe('07 Dec 2026')
    expect(meta.generatedDateFormatted).toBe('08 Dec 2026 (IST)')
    expect(meta.totalScreenshots).toBe(14)
    expect(meta.filterSummary).toContain('App: chrome')
    expect(meta.filterSummary).toContain('Activity: Active Only')
    expect(meta.filterSummary).toContain('Time: 09:00-18:00 IST')
    expect(meta.filename).toBe('Screenshots-EMP-003-2026-12-07.pdf')
  })

  it('uses fallbackEmployeeMeta when availableEmployees is not provided (detail view)', () => {
    const meta = buildScreenshotPdfMetadata({
      selectedEmployeeId: 'emp-2',
      fallbackEmployeeMeta: {
        name: 'Prince Nandagawali',
        employee_id: null,
        department: 'Design',
      },
      reportDate: '2026-12-07',
      totalScreenshots: 8,
      now: fixedNow,
    })

    expect(meta.isSingleEmployee).toBe(true)
    expect(meta.employeeName).toBe('Prince Nandagawali')
    expect(meta.employeeId).toBe('N/A')
    expect(meta.department).toBe('Design')
    expect(meta.filename).toBe('Screenshots-Prince-Nandagawali-2026-12-07.pdf')
  })

  it('falls back cleanly when All Users is selected', () => {
    const meta = buildScreenshotPdfMetadata({
      selectedEmployeeId: 'All',
      availableEmployees: SAMPLE_EMPLOYEES,
      reportDate: '2026-12-07',
      totalScreenshots: 40,
      selectedCount: 5,
      now: fixedNow,
    })

    expect(meta.isSingleEmployee).toBe(false)
    expect(meta.employeeName).toBe('All Employees')
    expect(meta.employeeId).toBe('All')
    expect(meta.department).toBe('All')
    expect(meta.reportDateFormatted).toBe('07 Dec 2026')
    expect(meta.generatedDateFormatted).toBe('08 Dec 2026 (IST)')
    expect(meta.filterSummary).toBe('Selected: 5')
    expect(meta.filename).toBe('Screenshots-All-2026-12-07.pdf')
  })
})
