'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dropdown, DropdownOption } from '@/components/ui/Dropdown';
import { LateEntryBadge, ClockInMeta } from '@/components/eod/LateEntryBadge';
import { submitEodSwapRequestAction } from '@/actions/eod-swap.actions';
import { uploadEodPhotoAction } from '@/lib/actions/secure-uploads';
import { validateClientFile } from '@/lib/security/file-upload-constants';
import { parseHHMM, validateHHMM } from '@/lib/utils/time';
import { cn } from '@/lib/utils';
import type { EligibleMissedEodDate, EodSwapLocation } from '@/types/eod-swap';
import {
  AlertCircle,
  CalendarX2,
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Wifi,
} from 'lucide-react';
import { toast } from 'sonner';

const MAX_FILE_SIZE = 5 * 1024 * 1024;

interface RequestMissingEodModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  eligibleDates: EligibleMissedEodDate[];
  loadingDates?: boolean;
  isMobileRestricted: boolean;
  roleContext: 'Employee' | 'HR';
  employeeId?: string;
}

export function RequestMissingEodModal({
  isOpen,
  onClose,
  onSuccess,
  eligibleDates,
  loadingDates = false,
  isMobileRestricted,
  roleContext,
  employeeId,
}: RequestMissingEodModalProps) {
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [workedHoursInput, setWorkedHoursInput] = useState<string>('');
  const [location, setLocation] = useState<EodSwapLocation>('Office');
  const [swapReason, setSwapReason] = useState<string>('');
  const [tasksAccomplished, setTasksAccomplished] = useState<string>('');
  const [blockers, setBlockers] = useState<string>('None');
  const [jobCardNumbers, setJobCardNumbers] = useState<string>('');
  const [tomorrowsPlan, setTomorrowsPlan] = useState<string>('');
  const [file, setFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const selectedDateInfo = useMemo(
    () => eligibleDates.find((d) => d.date === selectedDate) || null,
    [eligibleDates, selectedDate]
  );

  // Initialize default date when modal opens or eligibleDates update
  useEffect(() => {
    if (!isOpen) return;
    if (eligibleDates.length > 0 && !eligibleDates.some((d) => d.date === selectedDate)) {
      const latest = eligibleDates[0];
      setSelectedDate(latest.date);
      const preferred =
        latest.tracker.has_session && latest.tracker.active_minutes > 0
          ? latest.tracker.active_hhmm
          : latest.tracker.has_session && latest.tracker.worked_minutes > 0
            ? latest.tracker.worked_hhmm
            : '';
      setWorkedHoursInput(preferred);
    } else if (eligibleDates.length === 0) {
      setSelectedDate('');
      setWorkedHoursInput('');
    }
  }, [isOpen, eligibleDates, selectedDate]);

  useEffect(() => {
    if (!file) {
      setFilePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setFilePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const dateOptions: DropdownOption[] = useMemo(
    () =>
      eligibleDates.map((d) => {
        const trackerSummary = d.tracker.has_session
          ? `Tracker: ${d.tracker.active_hhmm} active`
          : 'No Tracker Log';
        const suffix = d.holidayName ? ` · ${d.holidayName}` : '';
        return {
          value: d.date,
          label: `${d.date} (${d.dayLabel}${suffix}) — ${trackerSummary}`,
        };
      }),
    [eligibleDates]
  );

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    setErrorMsg('');
    const info = eligibleDates.find((d) => d.date === nextDate);
    if (info?.tracker.has_session) {
      const suggested =
        info.tracker.active_minutes > 0
          ? info.tracker.active_hhmm
          : info.tracker.worked_minutes > 0
            ? info.tracker.worked_hhmm
            : '';
      setWorkedHoursInput(suggested);
    } else {
      setWorkedHoursInput('');
    }
  };

  const handleSyncTrackerHours = () => {
    if (!selectedDateInfo?.tracker.has_session) return;
    const suggested =
      selectedDateInfo.tracker.active_minutes > 0
        ? selectedDateInfo.tracker.active_hhmm
        : selectedDateInfo.tracker.worked_hhmm;
    if (suggested && parseHHMM(suggested)) {
      setWorkedHoursInput(suggested);
      toast.success(`Synced hours from Time Tracker (${suggested})`);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) {
      setFile(null);
      return;
    }
    const check = validateClientFile(selected, {
      profile: 'IMAGE_ONLY',
      maxSizeBytes: MAX_FILE_SIZE,
    });
    if (!check.valid) {
      toast.error(check.error);
      e.target.value = '';
      setFile(null);
      return;
    }
    setErrorMsg('');
    setFile(selected);
  };

  const resetForm = () => {
    setSwapReason('');
    setTasksAccomplished('');
    setBlockers('None');
    setJobCardNumbers('');
    setTomorrowsPlan('');
    setLocation('Office');
    setFile(null);
    setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (isMobileRestricted) {
      const msg = 'Missing EOD swap requests cannot be submitted from mobile devices.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    if (!selectedDate) {
      setErrorMsg('Please select a missed date to recover.');
      return;
    }

    const timeErr = validateHHMM(workedHoursInput);
    if (timeErr) {
      setErrorMsg(timeErr);
      return;
    }

    if (swapReason.trim().length < 10) {
      setErrorMsg('Please provide a clear reason for the missed EOD (minimum 10 characters).');
      return;
    }

    if (!tasksAccomplished.trim()) {
      setErrorMsg('Tasks accomplished is required.');
      return;
    }

    if (!tomorrowsPlan.trim()) {
      setErrorMsg("Tomorrow's plan is required.");
      return;
    }

    if (location === 'Field' && !file) {
      setErrorMsg('Field location photo proof is required.');
      return;
    }

    setSubmitting(true);
    try {
      let uploadedPhotoUrl = '';
      if (location === 'Field' && file) {
        const uploadForm = new FormData();
        uploadForm.append('file', file);
        if (employeeId) {
          uploadForm.append('employee_id', employeeId);
        }
        const uploadRes = await uploadEodPhotoAction(uploadForm);
        if (!uploadRes.success || !uploadRes.path) {
          throw new Error(uploadRes.error || 'Failed to upload field photo.');
        }
        uploadedPhotoUrl = uploadRes.path;
      }

      const fd = new FormData();
      fd.append('missed_date', selectedDate);
      fd.append('worked_hours', workedHoursInput.trim());
      fd.append('location', location);
      fd.append('swap_reason', swapReason.trim());
      fd.append('tasks_accomplished', tasksAccomplished.trim());
      fd.append('blockers', blockers.trim() || 'None');
      if (jobCardNumbers.trim()) {
        fd.append('job_card_numbers', jobCardNumbers.trim());
      }
      fd.append('tomorrows_plan', tomorrowsPlan.trim());
      fd.append('role_context', roleContext);
      if (uploadedPhotoUrl) {
        fd.append('photo_url', uploadedPhotoUrl);
      }

      const res = await submitEodSwapRequestAction(fd);
      if (!res.success) {
        throw new Error(res.error || 'Failed to submit EOD swap request.');
      }

      toast.success(`Swap request submitted for ${selectedDate}.`);
      resetForm();
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg = err?.message || 'Unable to submit EOD swap request.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !submitting) {
          setErrorMsg('');
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-2xl p-0 gap-0 overflow-hidden flex flex-col max-h-[90dvh]">
        <DialogHeader className="px-6 py-4 border-b border-border/60 bg-surface-subtle/50 shrink-0">
          <DialogTitle className="text-base font-semibold text-foreground">
            Request Missing EOD Swap
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground mt-0.5">
            Submit actual tasks and worked hours for an unsubmitted past date in the current open month.
            Once approved by Admin or HR, it applies to that missed date automatically.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
            {isMobileRestricted && (
              <div
                role="alert"
                className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-start gap-3"
              >
                <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-foreground">
                    Submission Blocked on Mobile Devices
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Missing EOD swap requests can only be submitted from a desktop or laptop computer.
                  </p>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {loadingDates ? (
              <div className="flex items-center justify-center py-10 text-sm text-muted-foreground gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking eligible missed dates...
              </div>
            ) : eligibleDates.length === 0 ? (
              <div className="rounded-xl border border-border/70 bg-muted/20 p-6 text-center space-y-2">
                <CalendarX2 className="w-8 h-8 text-muted-foreground mx-auto" />
                <h4 className="text-sm font-semibold text-foreground">No Eligible Missed Dates Found</h4>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Every working day in the current open payroll month already has an EOD submission,
                  an approved leave, or an active swap request (and finalized payroll months are locked).
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground">
                      Missed Date *
                    </Label>
                    <Dropdown
                      options={dateOptions}
                      value={selectedDate}
                      onChange={handleDateChange}
                      searchable
                      searchPlaceholder="Search date..."
                      placeholder="Select missed date"
                      buttonClassName="h-9"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs font-medium text-foreground">
                        Worked Hours (HH.MM) *
                      </Label>
                      {selectedDateInfo?.tracker.has_session && (
                        <button
                          type="button"
                          onClick={handleSyncTrackerHours}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Sync Tracker
                        </button>
                      )}
                    </div>
                    <Input
                      value={workedHoursInput}
                      onChange={(e) => setWorkedHoursInput(e.target.value)}
                      placeholder="e.g. 8.30"
                      className="h-9"
                      required
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Format HH.MM (e.g. 8.30 = 8h 30m). Cross-checked against Time Tracker.
                    </p>
                  </div>
                </div>

                {/* Time Tracker Snapshot Verification Box */}
                {selectedDateInfo && (
                  <div
                    className={cn(
                      'rounded-xl border p-3.5 text-xs space-y-2',
                      selectedDateInfo.tracker.has_session
                        ? 'border-border/80 bg-muted/25'
                        : 'border-amber-500/30 bg-amber-500/5'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-semibold text-foreground flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                        Time Tracker Record for {selectedDateInfo.date}
                      </span>
                      {selectedDateInfo.tracker.has_session ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                          <CheckCircle2 className="w-3 h-3" />
                          Session Logged
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                          <AlertCircle className="w-3 h-3" />
                          No Tracker Session
                        </span>
                      )}
                    </div>

                    {selectedDateInfo.tracker.has_session ? (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                          <span>Clock-In:</span>
                          <ClockInMeta
                            clockInTime={selectedDateInfo.tracker.clock_in_ist}
                            isOfficeWifi={selectedDateInfo.tracker.is_office_wifi}
                            isLateEntry={selectedDateInfo.tracker.is_late_entry}
                            lateByMinutes={selectedDateInfo.tracker.late_by_minutes}
                            compact
                          />
                        </div>
                        {selectedDateInfo.tracker.is_office_wifi && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-foreground">
                            <Wifi className="w-3 h-3 text-emerald-500" />
                            Office Wi-Fi
                          </span>
                        )}
                        <LateEntryBadge
                          isLateEntry={selectedDateInfo.tracker.is_late_entry}
                          lateByMinutes={selectedDateInfo.tracker.late_by_minutes}
                        />
                        <span>
                          Active: <strong className="text-foreground">{selectedDateInfo.tracker.active_hhmm}</strong>
                        </span>
                        <span>
                          Total Session: <strong className="text-foreground">{selectedDateInfo.tracker.worked_hhmm}</strong>
                        </span>
                      </div>
                    ) : (
                      <p className="text-muted-foreground">
                        No Time Tracker session was recorded for this date. Admin/HR will verify your reason manually.
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground">Work Location *</Label>
                    <Dropdown
                      options={[
                        { value: 'Office', label: 'Office' },
                        { value: 'Work From Home', label: 'Work From Home' },
                        { value: 'Field', label: 'Field' },
                      ]}
                      value={location}
                      onChange={(val) => setLocation(val as EodSwapLocation)}
                      buttonClassName="h-9"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground">
                      Job Card Numbers (Optional)
                    </Label>
                    <Input
                      value={jobCardNumbers}
                      onChange={(e) => setJobCardNumbers(e.target.value)}
                      placeholder="e.g. JC-104, JC-108"
                      className="h-9"
                    />
                  </div>
                </div>

                {location === 'Field' && (
                  <div className="space-y-2 rounded-xl border border-border/70 p-3.5 bg-muted/20">
                    <Label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5" />
                      Field Location Photo Proof *
                    </Label>
                    <div className="flex items-center gap-3 flex-wrap">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-border file:bg-background file:text-xs file:font-medium hover:file:bg-accent cursor-pointer"
                      />
                      {file && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setFile(null)}
                          className="h-8 text-xs text-destructive"
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1" />
                          Remove
                        </Button>
                      )}
                    </div>
                    {filePreviewUrl && (
                      <img
                        src={filePreviewUrl}
                        alt="Field preview"
                        className="mt-2 h-28 w-auto rounded-lg border border-border object-cover"
                      />
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-foreground">
                      Reason for Missing EOD *
                    </Label>
                    <span className="text-[11px] text-muted-foreground">
                      {swapReason.trim().length}/10+ chars
                    </span>
                  </div>
                  <textarea
                    value={swapReason}
                    onChange={(e) => setSwapReason(e.target.value)}
                    rows={2}
                    placeholder="Explain clearly why the EOD could not be submitted on that date (e.g., on-site client visit ended late without laptop access)..."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/40 resize-y"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-foreground">Tasks Accomplished *</Label>
                  <textarea
                    value={tasksAccomplished}
                    onChange={(e) => setTasksAccomplished(e.target.value)}
                    rows={3}
                    placeholder="List the exact tasks you completed on that missed date..."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/40 resize-y"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground">Blockers / Challenges *</Label>
                    <textarea
                      value={blockers}
                      onChange={(e) => setBlockers(e.target.value)}
                      rows={2}
                      placeholder="None"
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/40 resize-y"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground">Next Working Day Plan *</Label>
                    <textarea
                      value={tomorrowsPlan}
                      onChange={(e) => setTomorrowsPlan(e.target.value)}
                      rows={2}
                      placeholder="Planned follow-up work..."
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/40 resize-y"
                      required
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          <DialogFooter className="px-6 py-3.5 border-t border-border/60 bg-surface-subtle/40 shrink-0 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting}
              className="h-9"
            >
              Cancel
            </Button>
            {eligibleDates.length > 0 && (
              <Button
                type="submit"
                disabled={submitting || isMobileRestricted}
                className="h-9 gap-1.5"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Submit Swap Request
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
