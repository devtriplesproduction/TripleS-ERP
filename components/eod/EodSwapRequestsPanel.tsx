'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dropdown, DropdownOption } from '@/components/ui/Dropdown';
import { EmployeePagination } from '@/components/ui/pagination';
import { useUrlPagination } from '@/hooks/useUrlPagination';
import { ConfirmModal } from '@/components/ui/confirm-modal';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { LateEntryBadge, ClockInMeta } from '@/components/eod/LateEntryBadge';
import { RequestMissingEodModal } from '@/components/eod/RequestMissingEodModal';
import {
  cancelEodSwapRequestAction,
  getEligibleMissedEodDatesAction,
  getEodSwapRequestsAction,
  reviewEodSwapRequestAction,
} from '@/actions/eod-swap.actions';
import { detectClientMobileHardware } from '@/components/eod/EODSubmissionForm';
import { canonicalOfficeHoursToMinutes, formatMinutesAsHHMM } from '@/lib/utils/time';
import { cn } from '@/lib/utils';
import type {
  EligibleMissedEodDate,
  EodSwapRequest,
  EodSwapStatus,
} from '@/types/eod-swap';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  History,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Search,
  ThumbsDown,
  ThumbsUp,
  Wifi,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

type SimpleEmployee = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  employee_id: string | null;
};

interface EodSwapRequestsPanelProps {
  initialRequests: EodSwapRequest[];
  initialEligibleDates: EligibleMissedEodDate[];
  employees?: SimpleEmployee[];
  canReview: boolean;
  isSuperAdmin: boolean;
  currentUserId: string;
  isMobileDevice?: boolean;
  roleContext: 'Employee' | 'HR';
  tabs?: React.ReactNode;
  branchSelector?: React.ReactNode;
}

const STATUS_BADGE_MAP: Record<EodSwapStatus, string> = {
  Pending: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
  Approved: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  Rejected: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30',
  Cancelled: 'bg-muted/60 text-muted-foreground border-border',
};

function formatDateDisplay(dateStr: string) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getEmployeeDisplayName(req: EodSwapRequest) {
  const first = req.profiles?.first_name || '';
  const last = req.profiles?.last_name || '';
  const full = `${first} ${last}`.trim();
  return full || req.profiles?.employee_id || 'Employee';
}

export function EodSwapRequestsPanel({
  initialRequests,
  initialEligibleDates,
  employees = [],
  canReview,
  isSuperAdmin,
  currentUserId,
  isMobileDevice = false,
  roleContext,
  tabs,
  branchSelector,
}: EodSwapRequestsPanelProps) {
  const [requests, setRequests] = useState<EodSwapRequest[]>(initialRequests);
  const [eligibleDates, setEligibleDates] = useState<EligibleMissedEodDate[]>(initialEligibleDates);
  const [loadingDates, setLoadingDates] = useState(false);

  const [isClientMobile, setIsClientMobile] = useState(false);
  useEffect(() => {
    const check = () => setIsClientMobile(detectClientMobileHardware());
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);
  const isMobileRestricted = Boolean(isMobileDevice || isClientMobile);

  useEffect(() => {
    setRequests(initialRequests);
  }, [initialRequests]);

  useEffect(() => {
    setEligibleDates(initialEligibleDates);
  }, [initialEligibleDates]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | EodSwapStatus>('All');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('all');

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<EodSwapRequest | null>(null);
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);

  const refreshData = async () => {
    try {
      const [reqRes, datesRes] = await Promise.all([
        getEodSwapRequestsAction({ status: 'All' }),
        isSuperAdmin ? Promise.resolve({ success: true, data: [] as EligibleMissedEodDate[] }) : getEligibleMissedEodDatesAction(),
      ]);
      if (reqRes.success && Array.isArray(reqRes.data)) {
        setRequests(reqRes.data);
      }
      if (datesRes.success && Array.isArray(datesRes.data)) {
        setEligibleDates(datesRes.data);
      }
    } catch {
      // Non-fatal background refresh error
    }
  };

  // Refresh when notification realtime event fires
  useEffect(() => {
    const handler = () => {
      refreshData();
    };
    window.addEventListener('erp-eod-swap-update', handler);
    return () => window.removeEventListener('erp-eod-swap-update', handler);
  });

  const handleOpenCreateModal = async () => {
    setIsCreateModalOpen(true);
    setLoadingDates(true);
    try {
      const res = await getEligibleMissedEodDatesAction();
      if (res.success && Array.isArray(res.data)) {
        setEligibleDates(res.data);
      }
    } finally {
      setLoadingDates(false);
    }
  };

  const filteredRequests = useMemo(() => {
    const term = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (canReview && selectedEmployeeId !== 'all' && r.employee_id !== selectedEmployeeId) {
        return false;
      }
      if (!term) return true;

      const empName = getEmployeeDisplayName(r).toLowerCase();
      const empCode = (r.profiles?.employee_id || '').toLowerCase();
      return (
        empName.includes(term) ||
        empCode.includes(term) ||
        r.missed_date.toLowerCase().includes(term) ||
        r.swap_reason.toLowerCase().includes(term) ||
        r.tasks_accomplished.toLowerCase().includes(term)
      );
    });
  }, [requests, statusFilter, canReview, selectedEmployeeId, search]);

  const {
    page,
    pageSize,
    setPage,
    setPageSize,
    resetPage,
  } = useUrlPagination({
    defaultPageSize: 10,
    paramPrefix: 'swap',
    total: filteredRequests.length,
  });

  const paginatedRequests = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRequests.slice(start, start + pageSize);
  }, [filteredRequests, page, pageSize]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejectedOrCancelled = 0;
    for (const r of requests) {
      if (r.status === 'Pending') pending++;
      else if (r.status === 'Approved') approved++;
      else rejectedOrCancelled++;
    }
    return { pending, approved, rejectedOrCancelled, total: requests.length };
  }, [requests]);

  const employeeOptions: DropdownOption[] = useMemo(() => {
    const opts: DropdownOption[] = [{ value: 'all', label: 'All Employees' }];
    employees.forEach((emp) => {
      const name = `${emp.first_name || ''} ${emp.last_name || ''}`.trim() || emp.employee_id || 'Employee';
      opts.push({
        value: emp.id,
        label: emp.employee_id ? `${name} (${emp.employee_id})` : name,
      });
    });
    return opts;
  }, [employees]);

  const statusOptions: DropdownOption[] = [
    { value: 'All', label: 'All Statuses' },
    { value: 'Pending', label: 'Pending' },
    { value: 'Approved', label: 'Approved' },
    { value: 'Rejected', label: 'Rejected' },
    { value: 'Cancelled', label: 'Cancelled' },
  ];

  const handleOpenDetail = (req: EodSwapRequest) => {
    setSelectedRequest(req);
    setReviewRemarks(req.review_remarks || '');
  };

  const handleReviewDecision = async (action: 'Approve' | 'Reject') => {
    if (!selectedRequest) return;
    if (action === 'Reject' && !reviewRemarks.trim()) {
      toast.error('Please enter rejection remarks before rejecting.');
      return;
    }

    setActionLoading(true);
    try {
      const res = await reviewEodSwapRequestAction({
        requestId: selectedRequest.id,
        action,
        reviewRemarks: reviewRemarks.trim() || undefined,
      });

      if (!res.success) {
        toast.error(res.error || `Failed to ${action.toLowerCase()} swap request.`);
        return;
      }

      toast.success(
        action === 'Approve'
          ? `Approved! Backdated EOD created for ${selectedRequest.missed_date}.`
          : 'Swap request rejected.'
      );
      setSelectedRequest(null);
      setReviewRemarks('');
      await refreshData();
    } catch (err: any) {
      toast.error(err?.message || 'Unexpected error processing review.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTargetId) return;
    setActionLoading(true);
    try {
      const res = await cancelEodSwapRequestAction(cancelTargetId);
      if (!res.success) {
        toast.error(res.error || 'Unable to cancel swap request.');
        return;
      }
      toast.success('Swap request cancelled.');
      setCancelTargetId(null);
      if (selectedRequest?.id === cancelTargetId) {
        setSelectedRequest(null);
      }
      await refreshData();
    } finally {
      setActionLoading(false);
    }
  };

  const canActorReviewTarget = (req: EodSwapRequest) => {
    if (!canReview) return false;
    if (req.status !== 'Pending') return false;
    if (req.is_payroll_locked) return false;
    // HR cannot self-approve/reject their own request
    if (req.employee_id === currentUserId && !isSuperAdmin) return false;
    return true;
  };

  const canOwnerCancelTarget = (req: EodSwapRequest) => {
    return req.employee_id === currentUserId && req.status === 'Pending' && !req.is_payroll_locked;
  };

  return (
    <div className="space-y-6 w-full min-w-0">
      <PageHeader
        title="Missing EOD Swap Requests"
        mobileTitle="EOD Swaps"
        subtitle={
          canReview
            ? 'Review backdated EOD recovery requests against Time Tracker logs.'
            : 'Request backdated EOD recovery for missed dates in the current open payroll month.'
        }
        icon={History}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {branchSelector}
            {tabs}
            {!isSuperAdmin && (
              <Button
                type="button"
                onClick={handleOpenCreateModal}
                disabled={isMobileRestricted}
                className="h-9 gap-1.5"
                title={
                  isMobileRestricted
                    ? 'Swap requests must be submitted from a desktop or laptop browser'
                    : 'Submit a swap request for a missed EOD date'
                }
              >
                <Plus className="w-4 h-4" />
                Request Missing EOD
              </Button>
            )}
          </div>
        }
      />

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-border bg-surface p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Pending Approval</p>
            <p className="text-2xl font-bold text-foreground mt-1">{counts.pending}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Awaiting Admin / HR review</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Approved & Applied</p>
            <p className="text-2xl font-bold text-foreground mt-1">{counts.approved}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Synced to Attendance & Payroll</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              {!isSuperAdmin ? 'Eligible Dates Open' : 'Rejected / Cancelled'}
            </p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {!isSuperAdmin ? eligibleDates.length : counts.rejectedOrCancelled}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {!isSuperAdmin ? 'Unclaimed dates this month' : 'Closed swap requests'}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-muted/60 text-muted-foreground border border-border flex items-center justify-center">
            <ClipboardList className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter Bar — uniform 36px (h-9) height */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-surface p-3.5 rounded-xl border border-border">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              resetPage();
            }}
            placeholder={
              canReview
                ? 'Search employee, date, reason, or tasks...'
                : 'Search missed date, reason, or tasks...'
            }
            className="h-9 pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canReview && (
            <Dropdown
              options={employeeOptions}
              value={selectedEmployeeId}
              onChange={(val) => {
                setSelectedEmployeeId(val);
                resetPage();
              }}
              searchable
              searchPlaceholder="Filter employee..."
              className="!space-y-0"
              buttonClassName="!h-9 min-w-[190px]"
            />
          )}

          <Dropdown
            options={statusOptions}
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter(val as 'All' | EodSwapStatus);
              resetPage();
            }}
            className="!space-y-0"
            buttonClassName="!h-9 min-w-[145px]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-surface overflow-hidden">
        {paginatedRequests.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="w-9 h-9 text-muted-foreground/60 mx-auto" />
            <h3 className="text-sm font-semibold text-foreground">No Swap Requests Found</h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              {requests.length === 0
                ? canReview
                  ? 'No employees have submitted a missing EOD swap request yet.'
                  : 'You have not submitted any missing EOD swap requests yet.'
                : 'No swap requests match the active search or status filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-surface-subtle/60 text-xs font-semibold text-muted-foreground">
                  {canReview && <th className="py-3 px-4 whitespace-nowrap">Employee</th>}
                  <th className="py-3 px-4 whitespace-nowrap">Missed Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Claimed Hours</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tracker Match</th>
                  <th className="py-3 px-4 min-w-[240px]">Reason &amp; Summary</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {paginatedRequests.map((req) => {
                  const claimedMins = canonicalOfficeHoursToMinutes(Number(req.office_hours) || 0);
                  const claimedHHMM = formatMinutesAsHHMM(claimedMins);
                  const tracker = req.tracker_snapshot;
                  const canApproveHere = canActorReviewTarget(req);
                  const canCancelHere = canOwnerCancelTarget(req);

                  return (
                    <tr
                      key={req.id}
                      className="hover:bg-muted/25 transition-colors align-top"
                    >
                      {canReview && (
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-medium text-foreground">
                            {getEmployeeDisplayName(req)}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {req.profiles?.employee_id || req.role_context || 'Employee'}
                          </div>
                        </td>
                      )}

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-foreground flex items-center gap-1.5">
                          <CalendarClock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          {formatDateDisplay(req.missed_date)}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                          <MapPin className="w-3 h-3 shrink-0" />
                          {req.location}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-muted/50 border border-border text-xs font-semibold text-foreground">
                          {claimedHHMM} hrs
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {tracker?.has_session ? (
                          <div className="space-y-1">
                            <ClockInMeta
                              clockInTime={tracker.clock_in_ist}
                              isOfficeWifi={tracker.is_office_wifi}
                              isLateEntry={tracker.is_late_entry}
                              lateByMinutes={tracker.late_by_minutes}
                              compact
                            />
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span>Active {tracker.active_hhmm}</span>
                              <LateEntryBadge
                                isLateEntry={tracker.is_late_entry}
                                lateByMinutes={tracker.late_by_minutes}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            No Tracker Log
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="text-xs font-medium text-foreground line-clamp-2">
                          {req.swap_reason}
                        </p>
                        <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                          {req.tasks_accomplished}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={cn(
                              'inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full border',
                              STATUS_BADGE_MAP[req.status]
                            )}
                          >
                            {req.status}
                          </span>
                          {req.is_payroll_locked && req.status === 'Pending' && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                              <Lock className="w-3 h-3" />
                              Payroll Finalized
                            </span>
                          )}
                          {req.reviewer_name && req.status !== 'Pending' && (
                            <span className="text-[11px] text-muted-foreground">
                              By {req.reviewer_name}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenDetail(req)}
                            className="h-8 px-2.5 text-xs gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {canApproveHere ? 'Review' : 'View'}
                          </Button>

                          {canCancelHere && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setCancelTargetId(req.id)}
                              className="h-8 px-2.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                            >
                              Cancel
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {filteredRequests.length > 0 && (
        <EmployeePagination
          total={filteredRequests.length}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          itemLabel="swap requests"
        />
      )}

      {/* Create Swap Modal */}
      {!isSuperAdmin && (
        <RequestMissingEodModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onSuccess={refreshData}
          eligibleDates={eligibleDates}
          loadingDates={loadingDates}
          isMobileRestricted={isMobileRestricted}
          roleContext={roleContext}
          employeeId={currentUserId}
        />
      )}

      {/* Review / Detail Dialog */}
      <Dialog
        open={Boolean(selectedRequest)}
        onOpenChange={(open) => {
          if (!open && !actionLoading) {
            setSelectedRequest(null);
            setReviewRemarks('');
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl p-0 gap-0 overflow-hidden flex flex-col max-h-[90dvh]">
          {selectedRequest && (
            <>
              <DialogHeader className="px-6 py-4 border-b border-border/60 bg-surface-subtle/50 shrink-0">
                <div className="flex items-start justify-between gap-3 pr-6">
                  <div>
                    <DialogTitle className="text-base font-semibold text-foreground">
                      EOD Swap Request — {formatDateDisplay(selectedRequest.missed_date)}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                      {getEmployeeDisplayName(selectedRequest)}
                      {selectedRequest.profiles?.employee_id
                        ? ` (${selectedRequest.profiles.employee_id})`
                        : ''}
                      {' · '}Location: {selectedRequest.location}
                    </DialogDescription>
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border shrink-0',
                      STATUS_BADGE_MAP[selectedRequest.status]
                    )}
                  >
                    {selectedRequest.status}
                  </span>
                </div>
              </DialogHeader>

              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4 text-sm">
                {/* Missing Reason */}
                <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-1">
                  <p className="text-xs font-semibold text-muted-foreground">Reason for Missing EOD</p>
                  <p className="text-sm text-foreground whitespace-pre-wrap">
                    {selectedRequest.swap_reason}
                  </p>
                </div>

                {/* Comparison Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5">
                    <p className="text-xs font-semibold text-muted-foreground">Claimed EOD Hours</p>
                    <p className="text-lg font-bold text-foreground">
                      {formatMinutesAsHHMM(
                        canonicalOfficeHoursToMinutes(Number(selectedRequest.office_hours) || 0)
                      )}{' '}
                      hrs
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Location: {selectedRequest.location}
                      {selectedRequest.job_card_numbers
                        ? ` · Job Cards: ${selectedRequest.job_card_numbers}`
                        : ''}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5">
                    <p className="text-xs font-semibold text-muted-foreground">Time Tracker Snapshot</p>
                    {selectedRequest.tracker_snapshot?.has_session ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-foreground">
                            Active: {selectedRequest.tracker_snapshot.active_hhmm} hrs
                          </span>
                          <span className="text-xs text-muted-foreground">
                            (Session: {selectedRequest.tracker_snapshot.worked_hhmm})
                          </span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                          <span>In: {selectedRequest.tracker_snapshot.clock_in_ist || '—'}</span>
                          <span>Out: {selectedRequest.tracker_snapshot.clock_out_ist || '—'}</span>
                          {selectedRequest.tracker_snapshot.is_office_wifi && (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                              <Wifi className="w-3 h-3" />
                              Office Wi-Fi
                            </span>
                          )}
                          <LateEntryBadge
                            isLateEntry={selectedRequest.tracker_snapshot.is_late_entry}
                            lateByMinutes={selectedRequest.tracker_snapshot.late_by_minutes}
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5 pt-1">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        No Time Tracker session logged for this date.
                      </p>
                    )}
                  </div>
                </div>

                {/* Tasks & Plans */}
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1">
                      Tasks Accomplished
                    </p>
                    <div className="rounded-lg border border-border bg-muted/15 p-3 text-sm text-foreground whitespace-pre-wrap">
                      {selectedRequest.tasks_accomplished}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground mb-1">Blockers</p>
                      <div className="rounded-lg border border-border bg-muted/15 p-3 text-xs text-foreground whitespace-pre-wrap">
                        {selectedRequest.blockers || 'None'}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground mb-1">
                        Next Working Day Plan
                      </p>
                      <div className="rounded-lg border border-border bg-muted/15 p-3 text-xs text-foreground whitespace-pre-wrap">
                        {selectedRequest.tomorrows_plan}
                      </div>
                    </div>
                  </div>

                  {selectedRequest.photo_url && (
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground mb-1">
                        Field Location Proof
                      </p>
                      <a
                        href={selectedRequest.photo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block"
                      >
                        <img
                          src={selectedRequest.photo_url}
                          alt="Field location proof"
                          className="max-h-48 rounded-lg border border-border object-cover"
                        />
                      </a>
                    </div>
                  )}
                </div>

                {/* Existing Review Info or Review Input */}
                {selectedRequest.status !== 'Pending' && selectedRequest.review_remarks && (
                  <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-1">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Reviewer Remarks ({selectedRequest.reviewer_name || 'Reviewer'})
                    </p>
                    <p className="text-sm text-foreground whitespace-pre-wrap">
                      {selectedRequest.review_remarks}
                    </p>
                  </div>
                )}

                {selectedRequest.status === 'Pending' && selectedRequest.is_payroll_locked && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-foreground flex items-start gap-2">
                    <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      Payroll for this month is finalized. This request cannot be approved or modified.
                    </span>
                  </div>
                )}

                {selectedRequest.status === 'Pending' &&
                  canReview &&
                  selectedRequest.employee_id === currentUserId &&
                  !isSuperAdmin && (
                    <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs text-muted-foreground">
                      HR cannot self-approve their own EOD swap request. An Admin must review this request.
                    </div>
                  )}

                {canActorReviewTarget(selectedRequest) && (
                  <div className="space-y-1.5 pt-1">
                    <Label className="text-xs font-medium text-foreground">
                      Review Remarks (Optional for Approve, Required for Reject)
                    </Label>
                    <textarea
                      value={reviewRemarks}
                      onChange={(e) => setReviewRemarks(e.target.value)}
                      rows={2}
                      placeholder="Add verification note or reason for rejection..."
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/40 resize-y"
                    />
                  </div>
                )}
              </div>

              <DialogFooter className="px-6 py-3.5 border-t border-border/60 bg-surface-subtle/40 shrink-0 flex items-center justify-between gap-2 flex-wrap">
                <div>
                  {canOwnerCancelTarget(selectedRequest) && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setCancelTargetId(selectedRequest.id)}
                      disabled={actionLoading}
                      className="h-9 text-destructive border-destructive/30 hover:bg-destructive/10"
                    >
                      <XCircle className="w-4 h-4 mr-1.5" />
                      Cancel Request
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedRequest(null)}
                    disabled={actionLoading}
                    className="h-9"
                  >
                    Close
                  </Button>

                  {canActorReviewTarget(selectedRequest) && (
                    <>
                      <Button
                        type="button"
                        variant="destructive"
                        onClick={() => handleReviewDecision('Reject')}
                        disabled={actionLoading}
                        className="h-9 gap-1.5"
                      >
                        {actionLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ThumbsDown className="w-4 h-4" />
                        )}
                        Reject
                      </Button>
                      <Button
                        type="button"
                        onClick={() => handleReviewDecision('Approve')}
                        disabled={actionLoading}
                        className="h-9 gap-1.5"
                      >
                        {actionLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ThumbsUp className="w-4 h-4" />
                        )}
                        Approve &amp; Backdate EOD
                      </Button>
                    </>
                  )}
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Cancel Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(cancelTargetId)}
        onClose={() => {
          if (!actionLoading) setCancelTargetId(null);
        }}
        onConfirm={handleConfirmCancel}
        title="Cancel Swap Request"
        description="Are you sure you want to cancel this missing EOD swap request? You can still submit a new request later while the payroll month remains open."
        confirmText="Cancel Request"
        variant="danger"
        isLoading={actionLoading}
      />
    </div>
  );
}
