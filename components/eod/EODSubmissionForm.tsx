// @ts-nocheck
'use client';

import { useState, useEffect, useRef } from 'react';
import { submitEODAction, fetchEODAction, updateEODAction } from '@/actions/eod.actions';
import { uploadEodPhotoAction } from '@/lib/actions/secure-uploads';
import { validateClientFile, UPLOAD_PROFILES } from '@/lib/security/file-upload-constants';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Dropdown } from '@/components/ui/Dropdown';
import { ImagePlus, Clock, X, Plus, User, Key, RefreshCw, ShieldAlert } from 'lucide-react';
import Image from 'next/image';
import { format } from 'date-fns';
import { DatePicker } from '@/components/ui/date-picker';
import { parseHHMM, validateHHMM, formatOfficeHoursAsHHMM, normalizeTrackerToHHMM, minutesToCanonicalDecimalHours, getDayOfWeek, getWorkPolicy } from '@/lib/utils/time';
import { getTodaySyncedQuickTasksForEODAction } from '@/lib/actions/quick-tasks';
import { getTodayISTDateString, mergeSyncedQuickTasksIntoEODText } from '@/lib/utils/eod-quick-tasks';
import { toast } from 'sonner';
import { LateEntryBadge } from './LateEntryBadge';

type EmployeeOption = { id: string; first_name: string; last_name: string; employee_id: string; employment_type?: string | null };

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export function detectClientMobileHardware(env?: {
  userAgent?: string
  userAgentDataMobile?: boolean
  maxTouchPoints?: number
  screenWidth?: number
  screenHeight?: number
  matchesCoarseNoHover?: boolean
  matchesAnyFinePointer?: boolean
}): boolean {
  if (typeof window === 'undefined' && !env) return false

  const ua = env?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '')
  const uaDataMobile =
    env?.userAgentDataMobile ??
    (typeof navigator !== 'undefined'
      ? (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile === true
      : false)
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)

  const maxTouchPoints =
    env?.maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0)

  const hasMatchMedia = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  const coarseNoHover =
    env?.matchesCoarseNoHover ??
    (hasMatchMedia ? window.matchMedia('(pointer: coarse) and (hover: none)').matches : false)
  const anyFinePointer =
    env?.matchesAnyFinePointer ??
    (hasMatchMedia ? window.matchMedia('(any-pointer: fine)').matches : false)

  // Real phones/tablets in "Desktop site" mode still have coarse touch without a fine mouse/hover pointer
  const isTouchOnlyHardware = coarseNoHover && !anyFinePointer

  const screenWidth =
    env?.screenWidth ?? (typeof window !== 'undefined' && window.screen ? window.screen.width || 0 : 0)
  const screenHeight =
    env?.screenHeight ?? (typeof window !== 'undefined' && window.screen ? window.screen.height || 0 : 0)
  const minPhysicalScreen =
    screenWidth > 0 && screenHeight > 0 ? Math.min(screenWidth, screenHeight) : 0
  const isPhonePhysicalScreen = maxTouchPoints > 0 && minPhysicalScreen > 0 && minPhysicalScreen < 600

  return Boolean(uaDataMobile || mobileUa || isTouchOnlyHardware || isPhonePhysicalScreen)
}

export function EODSubmissionForm({
  employeeId,
  canEditDate = false,
  employees,
  canManage = false,
  employeeName = 'Omkar Sawant',
  employeeStringId = 'EMP-001',
  employmentType = null,
  paidHolidayDates = [],
  initialSyncedQuickTasks = [],
  isMobileDevice = false,
}: {
  employeeId: string,
  canEditDate?: boolean,
  employees?: EmployeeOption[],
  canManage?: boolean,
  employeeName?: string,
  employeeStringId?: string,
  employmentType?: string | null,
  paidHolidayDates?: string[],
  initialSyncedQuickTasks?: string[],
  isMobileDevice?: boolean,
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isClientMobile, setIsClientMobile] = useState(false);

  useEffect(() => {
    const checkMobileDevice = () => {
      setIsClientMobile(detectClientMobileHardware())
    };

    checkMobileDevice();
    window.addEventListener('resize', checkMobileDevice);
    return () => window.removeEventListener('resize', checkMobileDevice);
  }, []);

  const isMobileRestricted = Boolean(isMobileDevice || isClientMobile);

  const [location, setLocation] = useState<'Office' | 'Field' | 'Work From Home'>('Office');
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const router = useRouter();
  const supabase = createClient();
  const todayDate = getTodayISTDateString();
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(employeeId);
  useEffect(() => { setSelectedEmployeeId(employeeId); }, [employeeId]);
  const [reportDate, setReportDate] = useState<string>(todayDate);
  const [isUpdate, setIsUpdate] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [tasksAccomplished, setTasksAccomplished] = useState(() =>
    mergeSyncedQuickTasksIntoEODText('', initialSyncedQuickTasks || [])
  );

  useEffect(() => {
    const tasksCompleted = tasksAccomplished
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0)
      .length;
    window.dispatchEvent(new CustomEvent('eod-tasks-changed', { detail: tasksCompleted }));
  }, [tasksAccomplished]);
  const [workedHoursInput, setWorkedHoursInput] = useState<string>('');
  const [isManuallyEdited, setIsManuallyEdited] = useState(false);
  const isManuallyEditedRef = useRef(false);
  useEffect(() => {
    isManuallyEditedRef.current = isManuallyEdited;
  }, [isManuallyEdited]);

  const [trackerLoading, setTrackerLoading] = useState(false);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [trackerData, setTrackerData] = useState<{
    totalActiveMinutes: number;
    formattedActive: string;
    formattedHHMM: string;
    clockInTimeIST?: string | null;
    isOfficeWifi?: boolean;
    isLateEntry?: boolean;
    lateByMinutes?: number;
  } | null>(null);
  const trackerDataRef = useRef<{
    totalActiveMinutes: number;
    formattedActive: string;
    formattedHHMM: string;
    clockInTimeIST?: string | null;
    isOfficeWifi?: boolean;
    isLateEntry?: boolean;
    lateByMinutes?: number;
  } | null>(null);

  const loadTimeTrackerHours = async (force: boolean = false) => {
    // If not forcing and it's an existing EOD update, don't overwrite with tracker hours
    if (!force && isUpdate) return;
    // If user manually edited and we're not forcing, preserve user's edit
    if (!force && isManuallyEditedRef.current) return;

    setTrackerLoading(true);
    setTrackerError(null);
    try {
      const res = await fetch(`/api/time-tracking/summary?employeeId=${selectedEmployeeId}&date=${reportDate}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          const info = {
            totalActiveMinutes: data.totalActiveMinutes || 0,
            formattedActive: data.formattedActive || '0h 00m',
            formattedHHMM: data.formattedHHMM || '0.00',
            clockInTimeIST: data.clockInTimeIST || null,
            isOfficeWifi: Boolean(data.isOfficeWifi),
            isLateEntry: Boolean(data.isLateEntry),
            lateByMinutes: Number(data.lateByMinutes || 0),
          };
          setTrackerData(info);
          trackerDataRef.current = info;

          if (force || !isManuallyEditedRef.current) {
            if (data.isEmpty || data.totalActiveMinutes === 0) {
              setWorkedHoursInput('0.00');
            } else {
              const activeMins = typeof data.totalActiveMinutes === 'number' ? data.totalActiveMinutes : null;
              const hhmm = activeMins !== null && activeMins > 0
                ? normalizeTrackerToHHMM(activeMins)
                : normalizeTrackerToHHMM(data.formattedHHMM || data.formattedActive || data.formattedDisplay);

              if (hhmm && parseHHMM(hhmm) !== null) {
                setWorkedHoursInput(hhmm);
              } else {
                setWorkedHoursInput('0.00');
              }
            }
            if (force) {
              setIsManuallyEdited(false);
              isManuallyEditedRef.current = false;
              toast.success(`Worked hours synced from Tracker: ${data.formattedHHMM} (${data.formattedActive})`);
            }
          }
        } else {
          setTrackerError(data.error || 'Failed to retrieve tracker summary');
        }
      } else {
        const errData = await res.json().catch(() => null);
        setTrackerError(errData?.error || 'Failed to retrieve tracker summary');
      }
    } catch {
      setTrackerError('Failed to load Time Tracker data');
    } finally {
      setTrackerLoading(false);
    }
  };

  // Reset manual edit flag on employee or date change so new tracker data populates
  useEffect(() => {
    setIsManuallyEdited(false);
    isManuallyEditedRef.current = false;
  }, [selectedEmployeeId, reportDate]);

  useEffect(() => {
    if (!isUpdate) {
      loadTimeTrackerHours(false);
    }
  }, [selectedEmployeeId, reportDate, isUpdate]);
  const [blockers, setBlockers] = useState('');
  const [jobCardNumbers, setJobCardNumbers] = useState<string[]>([]);
  const [jobCardInput, setJobCardInput] = useState('');

  const addJobCard = (e?: React.KeyboardEvent<HTMLInputElement> | React.MouseEvent<HTMLButtonElement>) => {
    if (e && 'key' in e && e.key !== 'Enter') return;
    if (e) e.preventDefault();
    const val = jobCardInput.trim();
    if (val && !jobCardNumbers.includes(val)) {
      setJobCardNumbers([...jobCardNumbers, val]);
      setJobCardInput('');
    }
  };

  const removeJobCard = (card: string) => {
    setJobCardNumbers(jobCardNumbers.filter(c => c !== card));
  };
  const [tomorrowsPlan, setTomorrowsPlan] = useState('');
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);

  // Fetch existing EOD if canManage is true and they select an employee/date
  useEffect(() => {
    if (!canManage) return;

    async function fetchExisting() {
      setFetching(true);
      setError('');
      setSuccess('');
      const roleContext = (canManage && selectedEmployeeId === employeeId) ? 'HR' : 'Employee';
      const [res, syncedRes] = await Promise.all([
        fetchEODAction(selectedEmployeeId, reportDate, roleContext),
        getTodaySyncedQuickTasksForEODAction(selectedEmployeeId, reportDate),
      ]);
      const syncedLines =
        syncedRes?.success && Array.isArray(syncedRes.data)
          ? syncedRes.data.map((t) => t.task_text).filter(Boolean)
          : [];
      if (res.success && 'data' in res && res.data) {
        setIsUpdate(true);
        setTasksAccomplished(
          mergeSyncedQuickTasksIntoEODText(res.data.tasks_accomplished || '', syncedLines)
        );

        setWorkedHoursInput(formatOfficeHoursAsHHMM(Number(res.data.office_hours)));
        setLocation(res.data.location as 'Office' | 'Field' | 'Work From Home');
        setBlockers(res.data.blockers || '');
        const jcn = (res.data as Record<string, unknown>).job_card_numbers as string || '';
        setJobCardNumbers(jcn ? jcn.split(',').map(s => s.trim()).filter(Boolean) : []);
        setTomorrowsPlan((res.data as Record<string, unknown>).tomorrows_plan as string || '');
        setExistingPhotoUrl(res.data.photo_url || null);
        // Note: Existing photo preview isn't easily loadable as a File, we'd need public URL to show it.
        // The RPC uses COALESCE so if we send no file, it keeps the old one.
        setFile(null);
      } else {
        setIsUpdate(false);
        setTasksAccomplished(mergeSyncedQuickTasksIntoEODText('', syncedLines));
        setLocation('Office');
        setBlockers('');
        setJobCardNumbers([]);
        setTomorrowsPlan('');
        setExistingPhotoUrl(null);
        setFile(null);
        // Do NOT blindly wipe workedHoursInput; load tracker hours for the report
        loadTimeTrackerHours(false);
      }
      setFetching(false);
    }
    fetchExisting();
  }, [selectedEmployeeId, reportDate, canManage]);

  // Sync completed Quick Tasks on mount / employee / date change for non-manager form
  useEffect(() => {
    if (canManage || !selectedEmployeeId || !reportDate) return;
    let cancelled = false;
    getTodaySyncedQuickTasksForEODAction(selectedEmployeeId, reportDate).then((res) => {
      if (cancelled || !res?.success || !Array.isArray(res.data) || res.data.length === 0) return;
      const lines = res.data.map((t) => t.task_text).filter(Boolean);
      if (lines.length === 0) return;
      setTasksAccomplished((prev) => mergeSyncedQuickTasksIntoEODText(prev, lines));
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedEmployeeId, reportDate, canManage]);

  // Live-sync when a Quick Task is completed in the popover, full view, or another tab
  useEffect(() => {
    const applySyncedTask = (detail?: { employeeId?: string; reportDate?: string; taskText?: string }) => {
      if (!detail?.taskText) return;
      if (detail.employeeId !== selectedEmployeeId || detail.reportDate !== reportDate) return;
      setTasksAccomplished((prev) => mergeSyncedQuickTasksIntoEODText(prev, [detail.taskText!]));
    };

    const handleCustomSync = (event: Event) => {
      const customEvent = event as CustomEvent<{ employeeId?: string; reportDate?: string; taskText?: string }>;
      applySyncedTask(customEvent.detail);
    };

    window.addEventListener('erp-eod-quick-tasks-synced', handleCustomSync);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('erp-notifications-channel');
      bc.onmessage = (msg) => {
        if (msg.data?.type === 'EOD_QUICK_TASK_SYNCED') {
          applySyncedTask(msg.data);
        }
      };
    } catch {
      // ignore
    }

    return () => {
      window.removeEventListener('erp-eod-quick-tasks-synced', handleCustomSync);
      if (bc) bc.close();
    };
  }, [selectedEmployeeId, reportDate]);

  useEffect(() => {
    let url: string | null = null;
    if (file) {
      url = URL.createObjectURL(file);
      Promise.resolve().then(() => setFileUrl(url));
      return () => {
        if (url) URL.revokeObjectURL(url);
      };
    } else {
      Promise.resolve().then(() => setFileUrl(null));
    }
  }, [file]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) {
      setFile(null);
      return;
    }
    const check = validateClientFile(selectedFile, {
      profile: 'IMAGE_ONLY',
      maxSizeBytes: MAX_FILE_SIZE,
    });
    if (!check.valid) {
      toast.error(check.error);
      e.target.value = '';
      setFile(null);
      return;
    }
    setError('');
    setFile(selectedFile);
  };

  const removePhoto = () => {
    setFile(null);
  };

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isMobileRestricted) {
      const msg =
        'EOD submission is disabled on mobile devices. Please use a desktop or laptop computer to submit your EOD.';
      setError(msg);
      toast.error(msg);
      return;
    }
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      if (!selectedEmployeeId) {
        throw new Error("Please select an employee.");
      }

      const workedHoursError = validateHHMM(workedHoursInput);
      if (workedHoursError) {
        throw new Error(workedHoursError);
      }

      const totalMins = parseHHMM(workedHoursInput);
      if (totalMins === null || totalMins <= 0) {
        throw new Error("Please enter valid worked hours.");
      }

      const decimalHours = minutesToCanonicalDecimalHours(totalMins);

      if (location === 'Field' && !file && !existingPhotoUrl) {
        throw new Error("A field photo is required when submitting a Field report.");
      }

      let photoPath = '';

      if (location === 'Field' && file) {
        const photoFd = new FormData();
        photoFd.append('file', file);
        photoFd.append('employee_id', selectedEmployeeId);
        const uploadRes = await uploadEodPhotoAction(photoFd);
        if (!uploadRes.success || !uploadRes.path) {
          throw new Error(`Failed to upload photo: ${uploadRes.error || 'Upload rejected'}`);
        }
        photoPath = uploadRes.path;
      }

      const formData = new FormData(e.currentTarget);
      formData.append('employee_id', selectedEmployeeId);
      formData.set('office_hours', decimalHours.toString());
      formData.set('worked_hours', workedHoursInput);
      if (photoPath) {
        formData.set('photo_url', photoPath);
      } else if (existingPhotoUrl) {
        formData.set('photo_url', existingPhotoUrl);
      } else {
        formData.delete('photo_url');
      }

      if (!canEditDate) {
        // Ensure the correct date is always sent for regular users, ignoring any client manipulations
        formData.set('report_date', todayDate);
      } else {
        formData.set('report_date', reportDate);
      }

      const roleContext = (canManage && selectedEmployeeId === employeeId) ? 'HR' : 'Employee';
      formData.set('role_context', roleContext);
      if (isMobileRestricted || detectClientMobileHardware()) {
        formData.set('client_is_mobile_hardware', '1');
      }

      const res = isUpdate ? await updateEODAction(formData) : await submitEODAction(formData);

      if (!res.success) {
        throw new Error(res.error || 'Failed to submit EOD');
      }

      toast.success(isUpdate ? 'EOD Updated successfully!' : 'EOD Submitted successfully!');
      if (!isUpdate) {
        (e.target as HTMLFormElement).reset();
        setFile(null);
        setExistingPhotoUrl(null);
        setLocation('Office');
        setTasksAccomplished('');
        setWorkedHoursInput('');
        setIsManuallyEdited(false);
        isManuallyEditedRef.current = false;
        setBlockers('');
        setJobCardNumbers([]);
        setTomorrowsPlan('');
      }
      router.refresh();

    } catch (err: unknown) {
      if (err instanceof Error) {
        toast.error(err.message);
      } else {
        toast.error('An unexpected error occurred.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={canManage ? "bg-surface p-4 sm:p-6 rounded-xl shadow-sm border border-border space-y-5 sm:space-y-6 w-full min-w-0" : "p-4 sm:p-6 space-y-5 sm:space-y-6 w-full min-w-0"}>
      {isMobileRestricted && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3"
        >
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1 min-w-0">
            <h3 className="text-sm font-semibold text-foreground leading-tight">
              EOD Submission Not Allowed on Mobile
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              For accuracy and compliance, EOD reports can only be submitted from a desktop or laptop computer. You can still view your submission history below.
            </p>
          </div>
        </div>
      )}
      {canManage && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-2">
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold text-foreground">
              Employee ID *
            </Label>
            <input
              type="text"
              disabled
              value={canManage && employees ? (employees.find(e => e.id === selectedEmployeeId)?.employee_id || employeeStringId) : employeeStringId}
              className="w-full px-4 py-2.5 rounded-xl border border-border bg-input-bg text-muted-foreground cursor-not-allowed focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold text-foreground">
              Employee Name *
            </Label>
            <input
              type="text"
              disabled
              value={canManage && employees ? (employees.find(e => e.id === selectedEmployeeId) ? `${employees.find(e => e.id === selectedEmployeeId)?.first_name} ${employees.find(e => e.id === selectedEmployeeId)?.last_name}` : employeeName) : employeeName}
              className="w-full px-4 py-2.5 rounded-xl border border-border bg-input-bg text-muted-foreground cursor-not-allowed focus:outline-none"
            />
          </div>
        </div>
      )}
      <div className="space-y-4">

        {canEditDate ? (
          <div className="space-y-1.5">
            <Label className="block text-sm font-medium text-foreground">Report Date</Label>
            <DatePicker
              value={reportDate}
              onChange={(date) => setReportDate(date)}
            />
            <input type="hidden" name="report_date" value={reportDate} />
          </div>
        ) : (
          <input type="hidden" name="report_date" value={todayDate} />
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* LEFT COLUMN */}
          <div className="flex flex-col gap-6">
            <div className="space-y-1.5">
              <Label className="block text-sm font-medium text-foreground">What did you accomplish today? *</Label>
              <Textarea
                name="tasks_accomplished"
                required
                rows={6}
                value={tasksAccomplished}
                onChange={(e) => setTasksAccomplished(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent resize-none"
                placeholder={"Write the tasks you completed Today\nenter one task per line"}
               />
            </div>
            
            <div className="space-y-1.5 flex-1 flex flex-col">
              <Label className="block text-sm font-medium text-foreground">Pending Work / Blockers *</Label>
              <Textarea
                name="blockers"
                rows={3}
                value={blockers}
                required
                onChange={(e) => setBlockers(e.target.value)}
                className="flex-1 w-full rounded-lg border border-border bg-surface px-3 py-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent resize-none"
                placeholder='Any issues blocking your work? Write "None" if there are no blockers.'
               />
            </div>
          </div>

          {/* RIGHT COLUMN */}
          <div className="flex flex-col gap-6">
            <div className="space-y-1.5">
              <Label className="block text-sm font-medium text-foreground">Tomorrow&apos;s Plan *</Label>
              <Textarea
                name="tomorrows_plan"
                rows={6}
                value={tomorrowsPlan}
                required
                onChange={(e) => setTomorrowsPlan(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent resize-none"
                placeholder="What is your plan for tomorrow?"
               />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Label className="block text-sm font-medium text-foreground whitespace-nowrap">Worked Hours <span className="text-destructive">*</span></Label>
                    <button
                      type="button"
                      onClick={() => loadTimeTrackerHours(true)}
                      disabled={trackerLoading}
                      title="Sync active hours from Time Tracker"
                      aria-label="Sync active hours from Time Tracker"
                      className="inline-flex items-center justify-center p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${trackerLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                  {(() => {
                    const totalMins = parseHHMM(workedHoursInput);
                    if (totalMins === null || totalMins === 0) return null;

                    const activeEmpType =
                      (employees && employees.find((e) => e.id === selectedEmployeeId)?.employment_type) ??
                      employmentType;
                    const policy = getWorkPolicy(activeEmpType);
                    const isSundayOrHoliday =
                      getDayOfWeek(reportDate) === 0 || paidHolidayDates.includes(reportDate);

                    if (policy.isPartTime) {
                      if (isSundayOrHoliday) {
                        return (
                          <span
                            title="100% Comp-Off Credit"
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0"
                          >
                            Comp-Off
                          </span>
                        );
                      }
                      if (totalMins < policy.fullDayMinMinutes) {
                        return (
                          <span
                            title="Unpaid Day + Comp-Off Credit (<4h)"
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-destructive/10 text-destructive whitespace-nowrap shrink-0"
                          >
                            Unpaid + CO
                          </span>
                        );
                      }
                      if (totalMins > policy.fullDayMaxMinutes) {
                        return (
                          <span
                            title="Full Day + Comp-Off Credit (>6h)"
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0"
                          >
                            Full Day + CO
                          </span>
                        );
                      }
                      return (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                          Full Day
                        </span>
                      );
                    }

                    if (totalMins < 240) { // < 4 hours
                      return (
                        <span
                          title="Unpaid Leave (<4h)"
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-destructive/10 text-destructive whitespace-nowrap shrink-0"
                        >
                          Unpaid (&lt;4h)
                        </span>
                      );
                    } else if (totalMins < 480) { // < 8 hours
                      return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">Half Day</span>;
                    } else {
                      return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">Full Day</span>;
                    }
                  })()}
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={trackerLoading ? "Syncing..." : "8.24"}
                  value={workedHoursInput}
                  onChange={(e) => {
                    setIsManuallyEdited(true);
                    isManuallyEditedRef.current = true;
                    setWorkedHoursInput(e.target.value);
                  }}
                  className="flex w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                />
                {trackerData && trackerData.totalActiveMinutes > 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    Tracker Active: <span className="font-semibold text-foreground">{trackerData.formattedActive}</span> ({trackerData.formattedHHMM} in H.MM)
                  </p>
                )}
                {trackerData?.clockInTimeIST && (
                  <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-muted-foreground pt-0.5">
                    <span>Clock In: <span className="font-semibold text-foreground">{trackerData.clockInTimeIST}</span></span>
                    {trackerData.isOfficeWifi && (
                      <span className="px-1.5 py-0.5 rounded border border-border/70 bg-muted/40 text-[10px]">Office Wi-Fi</span>
                    )}
                    <LateEntryBadge isLateEntry={trackerData.isLateEntry} lateByMinutes={trackerData.lateByMinutes} />
                  </div>
                )}
                {trackerError && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">{trackerError}</p>
                )}
                {workedHoursInput && validateHHMM(workedHoursInput) && (
                  <p className="text-xs text-rose-500">{validateHHMM(workedHoursInput)}</p>
                )}
                <input type="hidden" name="office_hours" value={(() => {
                  const totalMins = parseHHMM(workedHoursInput);
                  return totalMins !== null ? String(minutesToCanonicalDecimalHours(totalMins)) : '';
                })()} />
                <input type="hidden" name="worked_hours" value={workedHoursInput} />
              </div>

              <div className="space-y-1.5">
                <Dropdown
                  label="Location *"
                  buttonClassName="!w-full !h-10 !bg-surface"
                  name="location"
                  value={location}
                  onChange={(val) => setLocation(val as 'Office' | 'Field' | 'Work From Home')}
                  options={[
                    { label: "Office", value: "Office" },
                    { label: "Work From Home", value: "Work From Home" }
                  ]}
                />
              </div>
            </div>

            {location === 'Field' && (
              <div className="space-y-2 p-4 border border-dashed rounded-lg bg-surface relative">
                <div className="flex items-center justify-between mb-2">
                  <Label className="block text-sm font-semibold text-foreground">
                    Field Photo <span className="text-destructive">*</span>
                  </Label>
                  {file && (
                    <Button type="button" variant="ghost" size="sm" onClick={removePhoto} className="text-destructive hover:text-destructive hover:bg-destructive/10 h-8 px-2">
                      <X className="w-4 h-4 mr-1" /> Remove
                    </Button>
                  )}
                </div>

                {!file ? (
                  <div className="flex justify-center items-center w-full">
                    <Label htmlFor="dropzone-file" className="flex flex-col items-center justify-center w-full h-32 border-2 border-border border-dashed rounded-lg cursor-pointer bg-muted/30 hover:bg-muted/50 transition-colors">
                      <div className="flex flex-col items-center justify-center pt-5 pb-6">
                        <ImagePlus className="w-8 h-8 mb-3 text-muted-foreground" />
                        <p className="mb-1 text-sm text-muted-foreground"><span className="font-semibold">Click to upload</span> or drag and drop</p>
                        <p className="text-xs text-muted-foreground">PNG, JPG up to 5MB</p>
                      </div>
                      <input id="dropzone-file" type="file" accept={UPLOAD_PROFILES.IMAGE_ONLY.acceptAttribute} onChange={handleFileChange} className="hidden" required={location === 'Field' && !existingPhotoUrl} />
                    </Label>
                  </div>
                ) : (
                  <div className="relative w-full h-48 rounded-lg overflow-hidden border">
                    {fileUrl && <Image src={fileUrl} alt="Preview" fill className="object-cover" />}
                  </div>
                )}
              </div>
            )}

            <Button type="submit" className="w-full mt-2" disabled={loading || fetching || isMobileRestricted} isLoading={loading}>
              {isUpdate ? 'Update EOD' : 'Submit EOD'}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}










