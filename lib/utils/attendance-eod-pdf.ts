import type { DerivedAttendance } from '@/lib/actions/attendance';
import {
  canonicalOfficeHoursToMinutes,
  formatMinutesAsHHMM,
  formatOfficeHoursAsHHMM,
} from '@/lib/utils/time';

export const REPORT_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const REPORT_MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const WEEKDAY_SHORT_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface AttendancePdfEmployee {
  first_name?: string | null;
  last_name?: string | null;
  employee_id?: string | null;
  department?: string | null;
  designation?: string | null;
}

export interface ApprovedEodReportRow {
  date: string;
  dateLabel: string;
  status: string;
  location: string | null;
  statusLocationLabel: string;
  approvedMinutes: number;
  workedHoursLabel: string;
  tasks: string[];
  taskCount: number;
}

export interface MonthlyEodReportData {
  month: number;
  year: number;
  monthName: string;
  periodLabel: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  designation: string;
  totalApprovedMinutes: number;
  totalApprovedHoursFormatted: string;
  totalApprovedHoursHHMM: string;
  totalApprovedHoursSummary: string;
  totalApprovedEodDays: number;
  totalTasksLogged: number;
  rows: ApprovedEodReportRow[];
}

/**
 * Split multi-line EOD tasks_accomplished text into clean individual task lines.
 * Strips redundant leading bullet symbols so callers can render uniform bullets.
 */
export function parseEodTasks(rawTasks: unknown): string[] {
  if (typeof rawTasks !== 'string' || !rawTasks.trim()) {
    return [];
  }

  return rawTasks
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-•*]\s+/, '').trim())
    .filter((line) => line.length > 0);
}

/**
 * Format a YYYY-MM-DD date string deterministically as "02 Dec 2026 (Wed)".
 */
export function formatAttendanceDateLabel(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));

  if (
    Number.isNaN(utcDate.getTime()) ||
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return dateStr;
  }

  const dd = String(day).padStart(2, '0');
  const mmm = REPORT_MONTH_SHORT_NAMES[month - 1];
  const weekday = WEEKDAY_SHORT_NAMES[utcDate.getUTCDay()];
  return `${dd} ${mmm} ${year} (${weekday})`;
}

/**
 * Aggregate approved EOD attendance rows and exact worked minutes for a given month/year.
 * Strictly includes rows where `att.eod?.status === 'Approved'` and `att.date` falls in the selected month.
 */
export function buildMonthlyEodReportData(params: {
  employee: AttendancePdfEmployee | null | undefined;
  attendance: DerivedAttendance[];
  month: number;
  year: number;
}): MonthlyEodReportData {
  const { employee, attendance, month, year } = params;
  const monthName = REPORT_MONTH_NAMES[month - 1] ?? 'Unknown';
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;

  const firstName = (employee?.first_name || '').trim();
  const lastName = (employee?.last_name || '').trim();
  const employeeName = `${firstName} ${lastName}`.trim() || 'Employee';
  const employeeCode = (employee?.employee_id || '').trim() || 'N/A';
  const department = (employee?.department || '').trim() || 'General';
  const designation = (employee?.designation || '').trim();

  const approvedRows = (attendance || [])
    .filter((att) => att?.date?.startsWith(monthPrefix) && att.eod?.status === 'Approved')
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  let totalApprovedMinutes = 0;
  let totalTasksLogged = 0;

  const rows: ApprovedEodReportRow[] = approvedRows.map((att) => {
    const rawOfficeHours = Number(att.eod?.office_hours ?? 0);
    const approvedMinutes = canonicalOfficeHoursToMinutes(rawOfficeHours);
    totalApprovedMinutes += approvedMinutes;

    const tasks = parseEodTasks(att.eod?.tasks_accomplished);
    totalTasksLogged += tasks.length;

    const locationRaw = typeof att.eod?.location === 'string' ? att.eod.location.trim() : '';
    const location = locationRaw || null;
    const statusLocationLabel = location ? `${att.status} • ${location}` : att.status;

    const rowHoursSource =
      typeof att.workedHours === 'number' && Number.isFinite(att.workedHours)
        ? att.workedHours
        : rawOfficeHours;

    return {
      date: att.date,
      dateLabel: formatAttendanceDateLabel(att.date),
      status: att.status,
      location,
      statusLocationLabel,
      approvedMinutes,
      workedHoursLabel: `${formatOfficeHoursAsHHMM(rowHoursSource)} hrs`,
      tasks,
      taskCount: tasks.length,
    };
  });

  const totalHours = Math.floor(totalApprovedMinutes / 60);
  const totalRemMinutes = totalApprovedMinutes % 60;
  const totalApprovedHoursFormatted = `${totalHours}h ${totalRemMinutes}m`;
  const totalApprovedHoursHHMM = formatMinutesAsHHMM(totalApprovedMinutes);
  const totalApprovedHoursSummary = `${totalApprovedHoursFormatted} (${totalApprovedHoursHHMM} hrs)`;

  return {
    month,
    year,
    monthName,
    periodLabel: `${monthName} ${year}`,
    employeeName,
    employeeCode,
    department,
    designation,
    totalApprovedMinutes,
    totalApprovedHoursFormatted,
    totalApprovedHoursHHMM,
    totalApprovedHoursSummary,
    totalApprovedEodDays: rows.length,
    totalTasksLogged,
    rows,
  };
}

/**
 * Format current timestamp in Asia/Kolkata (IST) for PDF metadata.
 */
function formatISTTimestamp(date = new Date()): string {
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date) + ' IST'
  );
}

interface LoadedPdfImage {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Load a public image asset in the browser as a PNG data URL with natural dimensions.
 * Returns null gracefully if running outside a browser or if the asset fails to load.
 */
async function loadPdfImageAsset(url: string): Promise<LoadedPdfImage | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return null;
  }

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image asset'));
      reader.readAsDataURL(blob);
    });

    const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new window.Image();
      img.onload = () =>
        resolve({
          width: img.naturalWidth || 1,
          height: img.naturalHeight || 1,
        });
      img.onerror = () => reject(new Error('Failed to decode image asset'));
      img.src = dataUrl;
    });

    return { dataUrl, ...dims };
  } catch {
    return null;
  }
}

/**
 * Generate and download a vector A4 PDF for the employee's monthly approved EODs and worked hours.
 */
export async function generateMonthlyEodPdf(report: MonthlyEodReportData): Promise<string> {
  const [{ jsPDF, GState }, headerLogo, watermarkLogo] = await Promise.all([
    import('jspdf'),
    loadPdfImageAsset('/payslip-header-logo.png'),
    loadPdfImageAsset('/payslip-watermark.png'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 182mm
  const bottomLimit = pageHeight - 20; // leave space for footer

  const primaryColor: [number, number, number] = [24, 24, 27]; // Zinc 900
  const accentColor: [number, number, number] = [16, 185, 129]; // Emerald 500
  const mutedColor: [number, number, number] = [113, 113, 122]; // Zinc 500
  const cardBg: [number, number, number] = [248, 250, 252]; // Slate 50
  const borderColor: [number, number, number] = [226, 232, 240]; // Slate 200
  const headerBg: [number, number, number] = [241, 245, 249]; // Slate 100

  const generatedAtIST = formatISTTimestamp();

  const drawPageWatermark = () => {
    if (!watermarkLogo) return;
    const ratio = watermarkLogo.width / Math.max(1, watermarkLogo.height);
    const maxWmSize = 84;
    let wmW = maxWmSize;
    let wmH = wmW / ratio;
    if (wmH > maxWmSize) {
      wmH = maxWmSize;
      wmW = wmH * ratio;
    }
    const wmX = (pageWidth - wmW) / 2;
    const wmY = (pageHeight - wmH) / 2 + 12;

    doc.setGState(new GState({ opacity: 0.06 }));
    doc.addImage(watermarkLogo.dataUrl, 'PNG', wmX, wmY, wmW, wmH, 'company-watermark', 'FAST');
    doc.setGState(new GState({ opacity: 1 }));
  };

  // --- Header Banner ---
  doc.setFillColor(...primaryColor);
  doc.rect(0, 0, pageWidth, 32, 'F');

  if (headerLogo) {
    const ratio = headerLogo.width / Math.max(1, headerLogo.height);
    const maxLogoW = 58;
    const maxLogoH = 14;
    let logoW = maxLogoW;
    let logoH = logoW / ratio;
    if (logoH > maxLogoH) {
      logoH = maxLogoH;
      logoW = logoH * ratio;
    }
    doc.addImage(headerLogo.dataUrl, 'PNG', marginX, 5.5, logoW, logoH, 'company-header-logo', 'FAST');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(200, 200, 200);
    doc.text('Monthly Attendance & EOD Task Report', marginX, 25);
  } else {
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('TRIPLE S PRODUCTION', marginX, 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(200, 200, 200);
    doc.text('Monthly Attendance & EOD Task Report', marginX, 20);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text(report.periodLabel.toUpperCase(), pageWidth - marginX, 14, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(200, 200, 200);
  doc.text(`Generated: ${generatedAtIST}`, pageWidth - marginX, 21, { align: 'right' });

  // Subtle centered company logo watermark behind page 1 content
  drawPageWatermark();

  // --- Employee & Monthly Summary Card ---
  const summaryTop = 38;
  const summaryHeight = 38;
  doc.setFillColor(...cardBg);
  doc.roundedRect(marginX, summaryTop, contentWidth, summaryHeight, 2, 2, 'F');
  doc.setDrawColor(...borderColor);
  doc.roundedRect(marginX, summaryTop, contentWidth, summaryHeight, 2, 2, 'S');

  doc.setFontSize(8.5);
  const leftLabelX = marginX + 4;
  const leftValueX = marginX + 36;
  const rightLabelX = marginX + 96;
  const rightValueX = marginX + 142;

  const drawSummaryField = (label: string, value: string, lx: number, vx: number, y: number, highlight = false) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...mutedColor);
    doc.text(label, lx, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...(highlight ? accentColor : primaryColor));
    doc.text(value, vx, y);
  };

  drawSummaryField('Employee Name:', report.employeeName, leftLabelX, leftValueX, summaryTop + 9);
  drawSummaryField('Employee ID:', report.employeeCode, leftLabelX, leftValueX, summaryTop + 17);
  drawSummaryField('Department:', report.department, leftLabelX, leftValueX, summaryTop + 25);
  if (report.designation) {
    drawSummaryField('Designation:', report.designation, leftLabelX, leftValueX, summaryTop + 33);
  }

  drawSummaryField(
    'Approved Hours:',
    report.totalApprovedHoursSummary,
    rightLabelX,
    rightValueX,
    summaryTop + 9,
    true
  );
  drawSummaryField(
    'Approved EOD Days:',
    String(report.totalApprovedEodDays),
    rightLabelX,
    rightValueX,
    summaryTop + 17
  );
  drawSummaryField(
    'Tasks Logged:',
    String(report.totalTasksLogged),
    rightLabelX,
    rightValueX,
    summaryTop + 25
  );
  drawSummaryField('Report Period:', report.periodLabel, rightLabelX, rightValueX, summaryTop + 33);

  // --- Section Title ---
  let cursorY = summaryTop + summaryHeight + 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...primaryColor);
  doc.text('APPROVED EOD LOGS & WORKED HOURS', marginX, cursorY);
  cursorY += 4;

  // Column layout (total = 182mm)
  const colDateW = 34;
  const colStatusW = 38;
  const colHoursW = 24;
  const colTasksW = contentWidth - colDateW - colStatusW - colHoursW; // 86mm

  const colDateX = marginX;
  const colStatusX = colDateX + colDateW;
  const colHoursX = colStatusX + colStatusW;
  const colTasksX = colHoursX + colHoursW;

  const drawTableHeader = (y: number): number => {
    const headerH = 8;
    doc.setFillColor(...headerBg);
    doc.rect(marginX, y, contentWidth, headerH, 'F');
    doc.setDrawColor(...borderColor);
    doc.rect(marginX, y, contentWidth, headerH, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...primaryColor);
    doc.text('DATE', colDateX + 2.5, y + 5.3);
    doc.text('STATUS / LOCATION', colStatusX + 2.5, y + 5.3);
    doc.text('HOURS', colHoursX + 2.5, y + 5.3);
    doc.text('TASKS ACCOMPLISHED', colTasksX + 2.5, y + 5.3);

    return y + headerH;
  };

  cursorY = drawTableHeader(cursorY);

  if (report.rows.length === 0) {
    const emptyH = 14;
    doc.setDrawColor(...borderColor);
    doc.rect(marginX, cursorY, contentWidth, emptyH, 'S');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...mutedColor);
    doc.text(
      `No approved EOD reports recorded for ${report.periodLabel}.`,
      pageWidth / 2,
      cursorY + 8.5,
      { align: 'center' }
    );
  } else {
    const lineHeight = 4.2;
    const cellPadY = 3.5;

    for (const row of report.rows) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);

      const dateLines = doc.splitTextToSize(row.dateLabel, colDateW - 4) as string[];
      const statusLines = doc.splitTextToSize(row.statusLocationLabel, colStatusW - 4) as string[];
      const hoursLines = [row.workedHoursLabel];

      const taskLines: string[] = [];
      if (row.tasks.length === 0) {
        taskLines.push('No tasks listed.');
      } else {
        if (row.taskCount > 0) {
          taskLines.push(`[${row.taskCount} ${row.taskCount === 1 ? 'task' : 'tasks'}]`);
        }
        for (const task of row.tasks) {
          const wrapped = doc.splitTextToSize(`• ${task}`, colTasksW - 5) as string[];
          taskLines.push(...wrapped);
        }
      }

      const maxLines = Math.max(dateLines.length, statusLines.length, hoursLines.length, taskLines.length);
      const rowHeight = Math.max(10, maxLines * lineHeight + cellPadY * 2);

      if (cursorY + rowHeight > bottomLimit) {
        doc.addPage();
        drawPageWatermark();
        cursorY = 16;
        cursorY = drawTableHeader(cursorY);
      }

      // Row border & vertical dividers
      doc.setDrawColor(...borderColor);
      doc.rect(marginX, cursorY, contentWidth, rowHeight, 'S');
      doc.line(colStatusX, cursorY, colStatusX, cursorY + rowHeight);
      doc.line(colHoursX, cursorY, colHoursX, cursorY + rowHeight);
      doc.line(colTasksX, cursorY, colTasksX, cursorY + rowHeight);

      const textStartY = cursorY + cellPadY + 2.8;

      // Date
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...primaryColor);
      dateLines.forEach((line, idx) => {
        doc.text(line, colDateX + 2.5, textStartY + idx * lineHeight);
      });

      // Status / Location
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...primaryColor);
      statusLines.forEach((line, idx) => {
        doc.text(line, colStatusX + 2.5, textStartY + idx * lineHeight);
      });

      // Worked Hours
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...accentColor);
      doc.text(row.workedHoursLabel, colHoursX + 2.5, textStartY);

      // Tasks
      taskLines.forEach((line, idx) => {
        const isBadgeLine = row.tasks.length > 0 && idx === 0 && line.startsWith('[') && line.endsWith(']');
        if (isBadgeLine) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(...mutedColor);
        } else if (row.tasks.length === 0) {
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(8);
          doc.setTextColor(...mutedColor);
        } else {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(...primaryColor);
        }
        doc.text(line, colTasksX + 2.5, textStartY + idx * lineHeight);
      });

      cursorY += rowHeight;
    }
  }

  // --- Page Footers (Page X of Y) ---
  const totalPages = doc.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    doc.setPage(pageNum);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...mutedColor);
    doc.text(
      'System-generated report from Triple S Production ERP.',
      marginX,
      pageHeight - 10
    );
    doc.text(
      `Page ${pageNum} of ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 10,
      { align: 'right' }
    );
  }

  const safeEmpCode = report.employeeCode.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `Attendance-EOD-Report-${safeEmpCode}-${report.monthName}-${report.year}.pdf`;
  doc.save(fileName);
  return fileName;
}
