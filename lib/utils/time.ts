/**
 * TripleS ERP — Shared Time Utility
 * 
 * Single source of truth for all time calculations across EOD, Attendance,
 * Payroll, Comp Off, and Leave modules.
 * 
 * RULES:
 * - 1 hour = 60 minutes
 * - Standard working day = 8 hours = 480 minutes
 * - Working days: Monday–Saturday
 * - Weekly off: Sunday
 * - Business timezone: Asia/Kolkata
 * - NO floating-point arithmetic for business-hour calculations
 * - User-facing time format: HH.MM (e.g. 8.19 = 8h 19m, NOT decimal hours)
 * - Database storage: decimal hours (for backward compat)
 */

/** Standard working day in minutes */
export const STANDARD_WORK_MINUTES = 480;

/** Standard working day in hours (display only) */
export const STANDARD_WORK_HOURS = 8;

/** Part-Time standard working day in minutes (6 hours) */
export const PART_TIME_WORK_MINUTES = 360;

/** Part-Time standard working day in hours (6 hours) */
export const PART_TIME_WORK_HOURS = 6;

export interface WorkPolicy {
  employmentType: string;
  isPartTime: boolean;
  standardMinutes: number;
  standardHours: number;
  fullDayMinMinutes: number;
  fullDayMaxMinutes: number;
  halfDaySupported: boolean;
  compOffDayHours: number;
  creditShortShiftBelowMin: boolean;
  paidLeaveEnabled: boolean;
}

export function isPartTimeEmployment(employmentType?: string | null): boolean {
  return (employmentType || '').trim().toLowerCase() === 'part time';
}

/**
 * Centralized employment work-policy resolver.
 * Keeps Full Time / Contract / Intern behavior unchanged while enforcing Part-Time rules.
 */
export function getWorkPolicy(employmentType?: string | null): WorkPolicy {
  const normalized = (employmentType || '').trim();
  const lower = normalized.toLowerCase();

  if (lower === 'part time') {
    return {
      employmentType: 'Part Time',
      isPartTime: true,
      standardMinutes: PART_TIME_WORK_MINUTES,
      standardHours: PART_TIME_WORK_HOURS,
      fullDayMinMinutes: HALF_DAY_THRESHOLD, // 240 mins (4h)
      fullDayMaxMinutes: PART_TIME_WORK_MINUTES, // 360 mins (6h)
      halfDaySupported: false,
      compOffDayHours: PART_TIME_WORK_HOURS,
      creditShortShiftBelowMin: true,
      paidLeaveEnabled: true,
    };
  }

  return {
    employmentType: normalized || 'Full Time',
    isPartTime: false,
    standardMinutes: STANDARD_WORK_MINUTES,
    standardHours: STANDARD_WORK_HOURS,
    fullDayMinMinutes: STANDARD_WORK_MINUTES,
    fullDayMaxMinutes: STANDARD_WORK_MINUTES,
    halfDaySupported: true,
    compOffDayHours: STANDARD_WORK_HOURS,
    creditShortShiftBelowMin: false,
    paidLeaveEnabled: lower !== 'intern',
  };
}

/**
 * Shared paid-leave policy evaluator across LeaveForm, leave actions, and Payroll.
 */
export function isEmploymentLeavePaid(
  leave: { request_type?: string | null; leave_type?: string | null; is_paid?: boolean | null } | null | undefined,
  employee?: { employment_type?: string | null; stipend?: number | string | null; basic_salary?: number | string | null } | null
): boolean {
  if (!leave) return false;
  if (leave.request_type === 'WFH') return false;
  const lType = (leave.leave_type || '').toLowerCase();
  if (lType.includes('comp')) return true;
  if (lType.includes('unpaid')) return false;
  if (leave.is_paid === false) return false;
  if (leave.is_paid === true) return true;

  const isInternByComp = Boolean(employee?.stipend && (!employee?.basic_salary || Number(employee?.basic_salary) === 0));
  if (isInternByComp && (employee?.employment_type || '').trim().toLowerCase() !== 'part time') {
    return false;
  }

  return getWorkPolicy(employee?.employment_type).paidLeaveEnabled;
}

// ─── Conversion ──────────────────────────────────────────────────────

/** Convert hours + minutes to total minutes. Normalizes overflow (e.g. 1h 75m → 135 min). */
export function toTotalMinutes(hours: number, minutes: number): number {
  return Math.round(hours) * 60 + Math.round(minutes);
}

/** Convert total minutes to hours + minutes (remainder). */
export function fromTotalMinutes(totalMinutes: number): { hours: number; minutes: number } {
  const m = Math.round(Math.max(0, totalMinutes));
  return { hours: Math.floor(m / 60), minutes: m % 60 };
}

/** Convert a decimal office_hours value (e.g. 9.75) to total minutes. Used for backward compat with existing DB records. */
export function decimalHoursToMinutes(decimalHours: number): number {
  return canonicalOfficeHoursToMinutes(decimalHours);
}

/** Convert total minutes to decimal hours (for backward compat DB writes). */
export function minutesToDecimalHours(totalMinutes: number): number {
  return Number((totalMinutes / 60).toFixed(6));
}

/**
 * Known legacy HH.MM values in database that were stored directly as decimal hours
 * instead of converting minutes to true decimal hours.
 */
export const LEGACY_HHMM_VALUES: Record<string, number> = {
  '8.05': 8 * 60 + 5,   // 8h 5m = 485 min (true decimal 8.083333)
  '8.15': 8 * 60 + 15,  // 8h 15m = 495 min (true decimal 8.25)
  '8.45': 8 * 60 + 45,  // 8h 45m = 525 min (true decimal 8.75)
  '10.47': 10 * 60 + 47,// 10h 47m = 647 min (true decimal 10.783333)
  '8.3': 8 * 60 + 30,   // 8h 30m = 510 min (stored from 8.30, true decimal 8.5)
  '11.3': 11 * 60 + 30, // 11h 30m = 690 min (stored from 11.30, true decimal 11.5)
};

/**
 * Convert integer minutes to canonical decimal hours for database storage.
 * e.g. 485 minutes (8h 5m) -> 8.083333 decimal hours.
 */
export function minutesToCanonicalDecimalHours(totalMinutes: number): number {
  return Number((totalMinutes / 60).toFixed(6));
}

/**
 * Convert database office_hours to canonical integer minutes.
 * Handles both legacy HH.MM values and true decimal hours safely.
 */
export function canonicalOfficeHoursToMinutes(officeHours: number): number {
  if (!Number.isFinite(officeHours) || officeHours <= 0) return 0;
  const key = String(officeHours);
  if (LEGACY_HHMM_VALUES[key] !== undefined) {
    return LEGACY_HHMM_VALUES[key];
  }
  return Math.round(officeHours * 60);
}

/**
 * Format canonical office hours into standard duration display string (e.g. "8h 5m", "8h 30m", "8h").
 * Single source of truth for Review EOD, Comp-Off Ledger, and Attendance logs.
 */
export function formatCanonicalDuration(officeHours: number): string {
  const totalMinutes = canonicalOfficeHoursToMinutes(officeHours);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}


// ─── HH.MM Format (Primary User-Facing Format) ─────────────────────

/**
 * Parse an HH.MM formatted string into total minutes.
 * 
 * The value is NOT a mathematical decimal. It is an hours-and-minutes representation:
 *   8.19  = 8 hours 19 minutes = 499 total minutes
 *   9.05  = 9 hours 05 minutes = 545 total minutes
 *   9.30  = 9 hours 30 minutes = 570 total minutes
 *   10.45 = 10 hours 45 minutes = 645 total minutes
 * 
 * Returns null if the input is invalid.
 */
export function parseHHMM(value: string): number | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;

  // Allow integer-only input (e.g. "8" means 8h 00m)
  if (/^\d+$/.test(trimmed)) {
    const h = parseInt(trimmed, 10);
    if (h < 0 || h > 24) return null;
    return h * 60;
  }

  // Must match HH.MM pattern (one dot, digits on both sides)
  if (!/^\d+\.\d{1,2}$/.test(trimmed)) return null;

  const [hoursPart, minutesPart] = trimmed.split('.');
  const h = parseInt(hoursPart, 10);
  
  // As per rules: 8.5 -> 5 mins, 8.05 -> 5 mins, 8.30 -> 30 mins
  const m = parseInt(minutesPart, 10);

  if (h < 0 || h > 24) return null;
  if (m < 0 || m > 59) return null;
  if (h === 24 && m > 0) return null;

  return h * 60 + m;
}

/**
 * Format total minutes as HH.MM string for user display.
 * 
 * Examples:
 *   499  → "8.19"
 *   545  → "9.05"
 *   570  → "9.30"
 *   480  → "8.00"
 *   30   → "0.30"
 *   1440 → "24.00"
 */
export function formatMinutesAsHHMM(totalMinutes: number): string {
  const m = Math.round(Math.max(0, totalMinutes));
  const hours = Math.floor(m / 60);
  const minutes = m % 60;
  return `${hours}.${String(minutes).padStart(2, '0')}`;
}

/**
 * Convert a database office_hours decimal value to HH.MM display format.
 * 
 * Existing DB values are stored as decimal hours:
 *   DB 8.4  → 504 minutes → "8.24"
 *   DB 8.5  → 510 minutes → "8.30"
 *   DB 7.2  → 432 minutes → "7.12"
 *   DB 9.75 → 585 minutes → "9.45"
 */
export function formatOfficeHoursAsHHMM(decimalHours: number): string {
  const totalMinutes = canonicalOfficeHoursToMinutes(decimalHours);
  return formatMinutesAsHHMM(totalMinutes);
}

/**
 * Validate an HH.MM string input. Returns error message or null if valid.
 * Enforces that minutes must be between 00 and 59.
 */
export function validateHHMM(value: string): string | null {
  if (!value || !value.trim()) return 'Worked hours are required.';
  const result = parseHHMM(value);
  if (result === null) {
    return 'Enter valid hours and minutes in HH.MM format. Minutes must be between 00 and 59.';
  }
  if (result === 0) return 'Worked time cannot be zero.';
  if (result > 24 * 60) return 'Worked time exceeds maximum (24.00).';
  return null;
}

/**
 * Normalizes duration or tracker value into H.MM format.
 * 
 * Examples:
 * - 1 hour 28 minutes → "1.28"
 * - 8 hours 24 minutes → "8.24"
 * - 3 hours 65 minutes is INVALID; normalizes duration → "4.05"
 * - 8 hours 04 minutes → "8.04"
 * - 10 hours 45 minutes → "10.45"
 * - 3 hours 45 minutes → "3.45"
 * - 88 minutes → "1.28"
 * - 504 minutes → "8.24"
 * - "1.28" → "1.28"
 * - "8.24" → "8.24"
 * - "1h 28m" → "1.28"
 * - "8h 24m" → "8.24"
 */
export function normalizeTrackerToHHMM(
  input: number | string | { hours?: number; minutes?: number } | null | undefined
): string | null {
  if (input === null || input === undefined) return null;

  if (typeof input === 'number') {
    if (isNaN(input) || input <= 0) return null;
    return formatMinutesAsHHMM(input);
  }

  if (typeof input === 'object') {
    const h = Number(input.hours) || 0;
    const m = Number(input.minutes) || 0;
    const total = h * 60 + m;
    if (total <= 0) return null;
    return formatMinutesAsHHMM(total);
  }

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;

    // Check "X hours Y minutes" or "Xh Ym" or "X hrs Y mins" or "X hour Y minute"
    const textPattern = /^(\d+)\s*(?:hours?|hrs?|h)\s*(?:and\s*)?(\d+)\s*(?:minutes?|mins?|m)?$/i;
    const textMatch = trimmed.match(textPattern);
    if (textMatch) {
      const h = parseInt(textMatch[1], 10);
      const m = parseInt(textMatch[2], 10);
      const total = h * 60 + m;
      if (total <= 0) return null;
      return formatMinutesAsHHMM(total);
    }

    // Check "X hours" or "Xh"
    const hoursOnlyPattern = /^(\d+)\s*(?:hours?|hrs?|h)$/i;
    const hoursMatch = trimmed.match(hoursOnlyPattern);
    if (hoursMatch) {
      const h = parseInt(hoursMatch[1], 10);
      if (h <= 0) return null;
      return formatMinutesAsHHMM(h * 60);
    }

    // Check "Y minutes" or "Ym"
    const minsOnlyPattern = /^(\d+)\s*(?:minutes?|mins?|m)$/i;
    const minsMatch = trimmed.match(minsOnlyPattern);
    if (minsMatch) {
      const m = parseInt(minsMatch[1], 10);
      if (m <= 0) return null;
      return formatMinutesAsHHMM(m);
    }

    // Check "H.MM" pattern: if minutes >= 60, normalize duration (e.g. "3.65" -> 3h 65m -> 4h 05m -> "4.05")
    const dotPattern = /^(\d+)\.(\d{1,2})$/;
    const dotMatch = trimmed.match(dotPattern);
    if (dotMatch) {
      const h = parseInt(dotMatch[1], 10);
      const m = parseInt(dotMatch[2], 10);
      const total = h * 60 + m;
      if (total <= 0) return null;
      return formatMinutesAsHHMM(total);
    }

    // Check "HH:MM"
    const colonPattern = /^(\d+):(\d{1,2})$/;
    const colonMatch = trimmed.match(colonPattern);
    if (colonMatch) {
      const h = parseInt(colonMatch[1], 10);
      const m = parseInt(colonMatch[2], 10);
      const total = h * 60 + m;
      if (total <= 0) return null;
      return formatMinutesAsHHMM(total);
    }

    // Integer only string (hours)
    if (/^\d+$/.test(trimmed)) {
      const h = parseInt(trimmed, 10);
      if (h <= 0) return null;
      return formatMinutesAsHHMM(h * 60);
    }
  }

  return null;
}

/**
 * Convert valid HH.MM string to canonical decimal hours for database storage.
 * e.g. "8.24" -> 504 minutes -> 8.4 decimal hours
 * e.g. "1.28" -> 88 minutes -> 1.466667 decimal hours
 * e.g. "3.45" -> 225 minutes -> 3.75 decimal hours
 * e.g. "8.04" -> 484 minutes -> 8.066667 decimal hours
 * e.g. "10.45" -> 645 minutes -> 10.75 decimal hours
 * Returns null if the HH.MM string is invalid (e.g. "8.75", minutes > 59).
 */
export function hhmmToDecimalHours(value: string): number | null {
  const totalMinutes = parseHHMM(value);
  if (totalMinutes === null) return null;
  return minutesToCanonicalDecimalHours(totalMinutes);
}

/**
 * Convert canonical decimal hours back to HH.MM display string.
 * e.g. 8.4 decimal hours -> 504 minutes -> "8.24"
 * e.g. 1.466667 decimal hours -> 88 minutes -> "1.28"
 * e.g. 3.75 decimal hours -> 225 minutes -> "3.45"
 * e.g. 8.066667 decimal hours -> 484 minutes -> "8.04"
 * e.g. 10.75 decimal hours -> 645 minutes -> "10.45"
 */
export function decimalHoursToHHMM(decimalHours: number): string {
  return formatOfficeHoursAsHHMM(decimalHours);
}

// ─── Formatting ─────────────────────────────────────────────────────

/** Format total minutes as HH.MM string (primary user-facing format). */
export function formatWorkedTime(totalMinutes: number): string {
  return formatMinutesAsHHMM(totalMinutes);
}

/** Format total minutes with days: "1d 2h 30m" */
export function formatWorkedTimeLong(totalMinutes: number, employmentType?: string | null): string {
  const dayMinutes = getWorkPolicy(employmentType).standardMinutes;
  const m = Math.abs(Math.round(totalMinutes));
  const days = Math.floor(m / dayMinutes);
  const remaining = m % dayMinutes;
  const hours = Math.floor(remaining / 60);
  const minutes = remaining % 60;
  const sign = totalMinutes < 0 ? '-' : '';

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0 || parts.length === 0) parts.push(`${String(minutes).padStart(2, '0')}m`);

  return `${sign}${parts.join(' ')}`;
}

// ─── Comp Off Conversion ────────────────────────────────────────────

/** Convert total minutes to comp-off days + remainder. 360m = 1 day for Part Time, 480m otherwise. */
export function minutesToCompOffDays(
  totalMinutes: number,
  employmentType?: string | null
): { days: number; hours: number; minutes: number } {
  const dayMinutes = getWorkPolicy(employmentType).standardMinutes;
  const m = Math.round(Math.max(0, totalMinutes));
  const days = Math.floor(m / dayMinutes);
  const remaining = m % dayMinutes;
  const hours = Math.floor(remaining / 60);
  const minutes = remaining % 60;
  return { days, hours, minutes };
}

/** Format comp-off balance as human string: "1 day 2h 30m", "4h 00m", "0h 00m" */
export function formatCompOffBalance(totalMinutes: number, employmentType?: string | null): string {
  const { days, hours, minutes } = minutesToCompOffDays(totalMinutes, employmentType);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} day${days > 1 ? 's' : ''}`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${String(minutes).padStart(2, '0')}m`);
  return parts.join(' ');
}

/** Format hours into an exact string like "126h 52m" */
export function formatHoursMinutes(decimalHours: number): string {
  const totalMinutes = Math.round(decimalHours * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

/**
 * Converts decimal hours into display format (e.g., 29.5 -> "29.5 hrs", 10.0 -> "10 hrs")
 * and detailed duration string (e.g., "29 hours 30 minutes") for accessibility / tooltip.
 */
export function formatHours(hours: number): { formatted: string; detailed: string } {
  const rounded = Math.round(hours * 10) / 10;
  const isWhole = rounded % 1 === 0;
  const formatted = `${isWhole ? rounded.toFixed(0) : rounded.toFixed(1)} hrs`;

  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;

  let detailed = '';
  if (h === 0 && m === 0) {
    detailed = '0 hours';
  } else if (m === 0) {
    detailed = `${h} ${h === 1 ? 'hour' : 'hours'}`;
  } else if (h === 0) {
    detailed = `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  } else {
    detailed = `${h} ${h === 1 ? 'hour' : 'hours'} ${m} ${m === 1 ? 'minute' : 'minutes'}`;
  }

  return { formatted, detailed };
}

// ─── Validation ─────────────────────────────────────────────────────

/** Validate hours + minutes input. Returns error string or null. */
export function validateWorkedTime(hours: number, minutes: number): string | null {
  if (!Number.isFinite(hours) || hours < 0) return 'Hours must be 0 or greater.';
  if (!Number.isFinite(minutes) || minutes < 0) return 'Minutes must be 0 or greater.';
  if (minutes > 59) return 'Minutes must be between 0 and 59.';
  if (hours > 23) return 'Hours must be between 0 and 23.';
  const total = toTotalMinutes(hours, minutes);
  if (total === 0) return 'Worked time cannot be zero.';
  if (total > 23 * 60 + 59) return 'Worked time exceeds maximum (23h 59m).';
  return null;
}

/** Normalize invalid minutes (e.g. 1h 75m → 2h 15m). Used as safety net. */
export function normalizeTime(hours: number, minutes: number): { hours: number; minutes: number } {
  const total = toTotalMinutes(hours, minutes);
  return fromTotalMinutes(total);
}

// ─── Date / Timezone ────────────────────────────────────────────────

/** Get current business date string in Asia/Kolkata (YYYY-MM-DD). */
export function getISTDateString(date?: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date || new Date());
}

/**
 * Format timestamp in Asia/Kolkata timezone standard: "DD MMM YYYY, h:mm a"
 * e.g. "14 Oct 2026, 10:58 PM"
 * Returns "Unavailable" if dateInput is null, undefined, or invalid.
 */
export function formatKolkataDateTime(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "Unavailable";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return "Unavailable";

  const formatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  return formatter.format(d);
}

/** Get day of week for a date string (YYYY-MM-DD). 0=Sunday, 6=Saturday. */
export function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

/** Check if a date string is a Sunday (weekly off). */
export function isSunday(dateStr: string): boolean {
  return getDayOfWeek(dateStr) === 0;
}

/** Check if a date string is a working day (Mon–Sat). */
export function isWorkingDay(dateStr: string): boolean {
  return getDayOfWeek(dateStr) !== 0; // Sunday is the only weekly off
}

/**
 * Get total calendar days in a month.
 */
export function getCalendarDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * Get the count of Sundays (weekly offs) in a month using Asia/Kolkata calendar.
 */
export function getSundaysCountInMonth(year: number, month: number): number {
  const lastDay = getCalendarDaysInMonth(year, month);
  let sundays = 0;
  for (let d = 1; d <= lastDay; d++) {
    const dStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (isSunday(dStr)) {
      sundays++;
    }
  }
  return sundays;
}

/**
 * Calculate each month's standard working days dynamically:
 * total calendar days minus Sundays, using the Asia/Kolkata calendar (Monday–Saturday standard).
 * Does not hardcode 26 days.
 */
export function getStandardWorkingDaysInMonth(year: number, month: number): number {
  const totalDays = getCalendarDaysInMonth(year, month);
  const sundays = getSundaysCountInMonth(year, month);
  return totalDays - sundays;
}

// ─── Constants ──────────────────────────────────────────────────────

/** Full working day in minutes (8 hours) */
export const FULL_DAY_MINUTES = 480;

/** Half day threshold in minutes (4 hours) */
export const HALF_DAY_THRESHOLD = 240;

/** Standard working day in hours (display only) */
export const WORKING_DAY_HOURS = 8;

// ─── Extra Hours Calculation ────────────────────────────────────────

export type WorkDayContext = 'normal' | 'sunday' | 'paid_holiday' | 'approved_leave' | 'half_day';

/**
 * Calculate extra minutes earned from an approved EOD.
 * 
 * Rules:
 * - Normal Mon-Sat: extra = worked - 480 (only if positive)
 * - Sunday: ALL worked time is extra
 * - Paid Holiday: ALL worked time is extra
 * - Approved Leave day with EOD: ALL worked time is extra
 */
export function calculateExtraMinutes(
  workedMinutes: number,
  context: WorkDayContext,
  employmentType?: string | null
): number {
  if (workedMinutes <= 0) return 0;
  const policy = getWorkPolicy(employmentType);

  switch (context) {
    case 'sunday':
    case 'paid_holiday':
    case 'approved_leave':
      return workedMinutes; // ALL time is extra
    case 'normal':
    default:
      if (!policy.isPartTime && policy.halfDaySupported && workedMinutes >= HALF_DAY_THRESHOLD && workedMinutes < policy.standardMinutes) {
        return workedMinutes - HALF_DAY_THRESHOLD;
      }
      return Math.max(0, workedMinutes - policy.standardMinutes);
  }
}

/**
 * Calculate short-fall minutes on a normal working day.
 * Only applicable for normal Mon-Sat working days.
 */
export function calculateShortMinutes(
  workedMinutes: number,
  context: WorkDayContext,
  employmentType?: string | null
): number {
  if (context !== 'normal') return 0;
  const policy = getWorkPolicy(employmentType);
  if (workedMinutes >= policy.standardMinutes) return 0;
  return policy.standardMinutes - workedMinutes;
}

/**
 * Determine the work day context for a given date.
 * Needs holiday and leave data to be passed in.
 */
export function determineWorkDayContext(
  dateStr: string,
  paidHolidayDates: Set<string>,
  approvedLeaveDates: Set<string>
): WorkDayContext {
  if (isSunday(dateStr)) return 'sunday';
  if (paidHolidayDates.has(dateStr)) return 'paid_holiday';
  if (approvedLeaveDates.has(dateStr)) return 'approved_leave';
  return 'normal';
}

// ─── Work Day Classification (Centralized Business Logic) ───────────

/**
 * Classification result for a work day.
 * Single source of truth used by EOD, Attendance, Payroll, and Comp Off modules.
 */
export type PayrollDayStatus = 'FULL_DAY' | 'HALF_DAY' | 'UNPAID_LEAVE' | 'COMP_OFF_DAY';

export interface WorkDayClassification {
  /** The context in which work was done */
  context: WorkDayContext;
  /** Total worked minutes from approved EOD */
  workedMinutes: number;
  /** Payroll classification for the day */
  payrollStatus: PayrollDayStatus;
  /** Whether this day should count towards payroll calculation */
  isPayableDay: boolean;
  /** Minutes to credit as Comp Off (never negative) */
  compOffMinutes: number;
  /** Human-readable attendance status */
  attendanceStatus: string;
}

/**
 * Classify a work day based on approved EOD worked minutes, context, and employment type.
 *
 * Full Time / Contract / Intern Priority:
 * A. Sunday / Paid Holiday / Approved Leave + EOD → ALL worked → Comp Off
 * B. Normal <4h → Unpaid Leave, 0 Comp Off, excluded from payroll
 * C. Normal ≥4h & <8h → Half Day, 0 Comp Off
 * D. Normal =8h → Full Day, 0 Comp Off
 * E. Normal >8h → Full Day, extra → Comp Off
 *
 * Part Time Priority:
 * A. Sunday / Paid Holiday / Approved Leave + EOD → ALL worked → Comp Off
 * B. Normal <4h (<240m) → Unpaid Leave, ALL worked → Comp Off, excluded from payroll
 * C. Normal 4h–6h (240m–360m inclusive) → Full Day, 0 Comp Off
 * D. Normal >6h (>360m) → Full Day, (worked - 360) → Comp Off
 *
 * CRITICAL: Comp Off can NEVER be negative. No subtraction, no deduction from
 * missing hours, no negative balance calculations.
 */
export function classifyWorkDay(
  workedMinutes: number,
  context: WorkDayContext,
  employmentType?: string | null
): WorkDayClassification {
  // Ensure non-negative
  const wm = Math.max(0, Math.round(workedMinutes));
  const policy = getWorkPolicy(employmentType);

  // Sunday, Paid Holiday, or Approved Leave: ALL worked time → Comp Off
  if (context === 'sunday' || context === 'paid_holiday' || context === 'approved_leave') {
    return {
      context,
      workedMinutes: wm,
      payrollStatus: 'COMP_OFF_DAY',
      isPayableDay: context !== 'approved_leave', // Leave days already handled by leave system
      compOffMinutes: wm, // ALL time → Comp Off
      attendanceStatus: context === 'sunday' ? 'Weekly Off' :
                        context === 'paid_holiday' ? 'Paid Holiday' : 'Comp Off Leave',
    };
  }

  // Part-Time normal working day (Mon-Sat): Full-day only (4h-6h), no Half Day
  if (policy.isPartTime) {
    if (wm < policy.fullDayMinMinutes) {
      // < 4h: Unpaid Day in payroll AND all worked minutes credited to Comp-Off
      return {
        context,
        workedMinutes: wm,
        payrollStatus: 'UNPAID_LEAVE',
        isPayableDay: false,
        compOffMinutes: wm,
        attendanceStatus: 'Unpaid Leave',
      };
    }

    if (wm <= policy.fullDayMaxMinutes) {
      // 4h to 6h inclusive: Full Day, 0 Comp-Off
      return {
        context,
        workedMinutes: wm,
        payrollStatus: 'FULL_DAY',
        isPayableDay: true,
        compOffMinutes: 0,
        attendanceStatus: 'Present',
      };
    }

    // > 6h: Full Day + excess minutes above 6h -> Comp-Off
    return {
      context,
      workedMinutes: wm,
      payrollStatus: 'FULL_DAY',
      isPayableDay: true,
      compOffMinutes: wm - policy.fullDayMaxMinutes,
      attendanceStatus: 'Present',
    };
  }

  // Default (Full Time / Contract / Intern) normal working day (Mon-Sat)
  if (wm < HALF_DAY_THRESHOLD) {
    // Case A: Less than 4 hours → Unpaid Leave with 0 Comp-Off credit
    return {
      context,
      workedMinutes: wm,
      payrollStatus: 'UNPAID_LEAVE',
      isPayableDay: false, // Excluded from payroll
      compOffMinutes: 0,
      attendanceStatus: 'Unpaid Leave',
    };
  }

  if (wm < FULL_DAY_MINUTES) {
    // Case B: 4h to 7h59m → Half Day + excess above 4h as Comp Off
    return {
      context,
      workedMinutes: wm,
      payrollStatus: 'HALF_DAY',
      isPayableDay: true,
      compOffMinutes: wm - HALF_DAY_THRESHOLD,
      attendanceStatus: 'Half Day',
    };
  }

  if (wm === FULL_DAY_MINUTES) {
    // Case C: Exactly 8h → Full Day
    return {
      context,
      workedMinutes: wm,
      payrollStatus: 'FULL_DAY',
      isPayableDay: true,
      compOffMinutes: 0,
      attendanceStatus: 'Present',
    };
  }

  // Case D: More than 8h → Full Day + Extra → Comp Off
  return {
    context,
    workedMinutes: wm,
    payrollStatus: 'FULL_DAY',
    isPayableDay: true,
    compOffMinutes: wm - FULL_DAY_MINUTES, // Only extra time
    attendanceStatus: 'Present',
  };
}

/**
 * Calculate comp off minutes to credit for an approved EOD.
 * Convenience wrapper around classifyWorkDay.
 * Returns 0 for non-approved statuses.
 * NEVER returns negative values.
 */
export function calculateCompOffMinutes(
  workedMinutes: number,
  context: WorkDayContext,
  eodStatus: string,
  employmentType?: string | null
): number {
  if (eodStatus !== 'Approved') return 0;
  if (workedMinutes <= 0) return 0;
  return classifyWorkDay(workedMinutes, context, employmentType).compOffMinutes;
}

/**
 * Determine the attendance status string for a given work day.
 * Convenience wrapper around classifyWorkDay.
 */
export function determineAttendanceStatus(
  workedMinutes: number,
  context: WorkDayContext,
  eodStatus: string,
  employmentType?: string | null
): string {
  if (context === 'sunday' || context === 'paid_holiday') {
    if (eodStatus === 'Approved' && workedMinutes > 0) return 'Holiday Work';
    return 'Holiday';
  }
  if (eodStatus === 'Pending') return 'Pending';
  if (eodStatus === 'Rejected') return 'Absent';
  if (eodStatus !== 'Approved') return 'Absent';
  return classifyWorkDay(workedMinutes, context, employmentType).attendanceStatus;
}
