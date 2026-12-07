import { describe, expect, it } from 'vitest';
import type { DerivedAttendance } from '@/lib/actions/attendance';
import {
  buildMonthlyEodReportData,
  formatAttendanceDateLabel,
  parseEodTasks,
} from '@/lib/utils/attendance-eod-pdf';

const sampleEmployee = {
  first_name: 'Aarav',
  last_name: 'Sharma',
  employee_id: 'EMP-003',
  department: 'Engineering',
  designation: 'Full Stack Developer',
};

function makeAttendanceRow(
  overrides: Partial<DerivedAttendance> & { date: string }
): DerivedAttendance {
  return {
    status: 'Present',
    workedHours: 0,
    extraHours: 0,
    compOffMinutes: 0,
    payrollStatus: 'Present',
    ...overrides,
  };
}

describe('parseEodTasks', () => {
  it('splits multi-line tasks and strips redundant leading bullets', () => {
    const tasks = parseEodTasks('• Built PDF export\r\n- Fixed pagination\n* Added tests\n\n   Plain task  ');
    expect(tasks).toEqual([
      'Built PDF export',
      'Fixed pagination',
      'Added tests',
      'Plain task',
    ]);
  });

  it('returns empty array for null, undefined, or whitespace-only text', () => {
    expect(parseEodTasks(null)).toEqual([]);
    expect(parseEodTasks(undefined)).toEqual([]);
    expect(parseEodTasks('   \n  ')).toEqual([]);
  });
});

describe('formatAttendanceDateLabel', () => {
  it('formats YYYY-MM-DD deterministically as DD MMM YYYY (Weekday)', () => {
    expect(formatAttendanceDateLabel('2026-12-02')).toBe('02 Dec 2026 (Wed)');
    expect(formatAttendanceDateLabel('2026-12-06')).toBe('06 Dec 2026 (Sun)');
  });
});

describe('buildMonthlyEodReportData', () => {
  it('sums exact approved minutes without float drift and ignores Pending/Rejected/other-month EODs', () => {
    const attendance: DerivedAttendance[] = [
      // Out-of-order dates to verify chronological sorting
      makeAttendanceRow({
        date: '2026-12-10',
        status: 'Holiday Work',
        workedHours: 8.5, // 8h 30m
        eod: {
          status: 'Approved',
          office_hours: 8.5,
          location: 'Work From Home',
          tasks_accomplished: 'Deployed hotfix\nReviewed PR #42',
        },
      }),
      makeAttendanceRow({
        date: '2026-12-02',
        status: 'Present',
        workedHours: 8.25, // 8h 15m
        eod: {
          status: 'Approved',
          office_hours: 8.25,
          location: 'Office',
          tasks_accomplished: '- Implemented Attendance PDF\n- Verified mobile layout\n- Updated docs',
        },
      }),
      makeAttendanceRow({
        date: '2026-12-03',
        status: 'Pending',
        workedHours: 9,
        eod: {
          status: 'Pending',
          office_hours: 9,
          location: 'Office',
          tasks_accomplished: 'Should not be included',
        },
      }),
      makeAttendanceRow({
        date: '2026-12-04',
        status: 'Absent',
        workedHours: 0,
        eod: {
          status: 'Rejected',
          office_hours: 8,
          location: 'Office',
          tasks_accomplished: 'Rejected task',
        },
      }),
      makeAttendanceRow({
        date: '2026-11-30',
        status: 'Present',
        workedHours: 8,
        eod: {
          status: 'Approved',
          office_hours: 8,
          location: 'Office',
          tasks_accomplished: 'Previous month task',
        },
      }),
    ];

    const report = buildMonthlyEodReportData({
      employee: sampleEmployee,
      attendance,
      month: 12,
      year: 2026,
    });

    expect(report.employeeName).toBe('Aarav Sharma');
    expect(report.employeeCode).toBe('EMP-003');
    expect(report.department).toBe('Engineering');
    expect(report.designation).toBe('Full Stack Developer');
    expect(report.periodLabel).toBe('December 2026');

    // 8h 15m (495m) + 8h 30m (510m) = 1005m = 16h 45m
    expect(report.totalApprovedMinutes).toBe(1005);
    expect(report.totalApprovedHoursFormatted).toBe('16h 45m');
    expect(report.totalApprovedHoursHHMM).toBe('16.45');
    expect(report.totalApprovedEodDays).toBe(2);
    expect(report.totalTasksLogged).toBe(5);

    expect(report.rows.map((r) => r.date)).toEqual(['2026-12-02', '2026-12-10']);
    expect(report.rows[0]).toMatchObject({
      dateLabel: '02 Dec 2026 (Wed)',
      statusLocationLabel: 'Present • Office',
      workedHoursLabel: '8.15 hrs',
      taskCount: 3,
      tasks: ['Implemented Attendance PDF', 'Verified mobile layout', 'Updated docs'],
    });
    expect(report.rows[1]).toMatchObject({
      dateLabel: '10 Dec 2026 (Thu)',
      statusLocationLabel: 'Holiday Work • Work From Home',
      workedHoursLabel: '8.30 hrs',
      taskCount: 2,
      tasks: ['Deployed hotfix', 'Reviewed PR #42'],
    });
  });

  it('handles empty months with zero approved EODs cleanly', () => {
    const attendance: DerivedAttendance[] = [
      makeAttendanceRow({
        date: '2026-12-01',
        status: 'Pending',
        eod: { status: 'Pending', office_hours: 8, tasks_accomplished: 'Pending task' },
      }),
      makeAttendanceRow({
        date: '2026-12-05',
        status: 'Holiday',
      }),
    ];

    const report = buildMonthlyEodReportData({
      employee: sampleEmployee,
      attendance,
      month: 12,
      year: 2026,
    });

    expect(report.totalApprovedMinutes).toBe(0);
    expect(report.totalApprovedHoursFormatted).toBe('0h 0m');
    expect(report.totalApprovedHoursHHMM).toBe('0.00');
    expect(report.totalApprovedEodDays).toBe(0);
    expect(report.totalTasksLogged).toBe(0);
    expect(report.rows).toEqual([]);
  });
});
