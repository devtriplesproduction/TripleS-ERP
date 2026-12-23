// @ts-nocheck

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { format } from "date-fns";
import { processEODCompOff, batchProcessEODCompOff } from "./compoff";
import { queueEodActivity } from "@/lib/services/audit-queue.service";
import { createConcurrencyLimiter, withRetry } from "@/lib/services/job-queue.service";
import { markSyncedQuickTasksConsumedForEOD } from "./quick-tasks";
import {
  evaluateLateClockInIST,
  formatClockInIST,
  getClockInISTMinutes,
  isOfficeWifiIp,
  OFFICE_LATE_THRESHOLD_MINUTES,
} from "@/lib/utils/office-network";

export type EODReport = any;

export function canManageEOD(roles: string[] = []) {
  return roles.includes('SUPER_ADMIN') || roles.includes('ADMIN') || roles.includes('HR');
}

export function isSuperAdminOrHR(roles: string[] = []) {
  return canManageEOD(roles);
}

// In-flight concurrency lock to prevent duplicate submissions and race conditions
const inFlightEODSubmissions = new Map<string, Promise<any>>();

async function resolveCurrentEODUser(client?: any) {
  try {
    const cachedUser = await getCurrentUser();
    if (cachedUser) {
      return {
        id: cachedUser.id,
        email: cachedUser.email || 'unknown',
        roles: cachedUser.role ? [cachedUser.role.toUpperCase()] : ['EMPLOYEE']
      };
    }
  } catch {
    // Fallback if called outside React server component request lifecycle
  }

  if (client) {
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return null;

    const adminSupa = await createAdminClient();
    const { data: profile } = await adminSupa.from('profiles').select('role').eq('id', user.id).single();
    return {
      id: user.id,
      email: user.email || 'unknown',
      roles: profile?.role ? [profile.role.toUpperCase()] : ['EMPLOYEE']
    };
  }
  return null;
}

/**
 * Submit an EOD report
 * Handles self-submission (Pending) and proxy submission (Approved)
 */
export async function submitEOD(payload: Omit<EODReport, 'id' | 'status' | 'submitted_at' | 'reviewed_by' | 'reviewed_at' | 'review_remarks'> & { role_context?: 'Employee' | 'HR' }) {
  const flightKey = `eod_submit_${payload.employee_id}_${payload.report_date}_${payload.role_context || 'Employee'}`;
  if (inFlightEODSubmissions.has(flightKey)) {
    return inFlightEODSubmissions.get(flightKey)!;
  }

  const execution = (async () => {
    try {
      const _authSupabase = await createClient();
      const currentUser = await resolveCurrentEODUser(_authSupabase);
      if (!currentUser) return { success: false, error: "Unauthorized: Authentication required" };
      const supabase = _authSupabase;

      const canManage = canManageEOD(currentUser.roles);

      // Verify that the employee is active and not deactivated
      const adminSupa = await createAdminClient();
      const { data: targetProfile } = await adminSupa
        .from('profiles')
        .select('employee_id')
        .eq('id', payload.employee_id)
        .maybeSingle();

      if (targetProfile?.employee_id) {
        const { data: targetOb } = await adminSupa
          .from('employee_onboarding')
          .select('employment_status')
          .eq('employee_id_number', targetProfile.employee_id)
          .maybeSingle();
        const s = (targetOb?.employment_status || '').toLowerCase();
        if (s === 'inactive' || s === 'terminated') {
          return { success: false, error: "Cannot submit EOD report for a deactivated or inactive employee." };
        }
      }

      let status = 'Pending';
      if (payload.employee_id !== currentUser.id) {
        if (!canManage) {
          return { success: false, error: "Unauthorized to submit proxy EOD" };
        }
        status = 'Approved';
      } else {
        if (!canManage) {
          const getISTDateString = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
          const todayLocal = getISTDateString();
          if (payload.report_date !== todayLocal) {
            return { success: false, error: "You can only submit EOD for today's date." };
          }
        }
      }

      // Snapshot earliest clock-in & office Wi-Fi late-entry status for this date
      let clockInSnapshot: {
        clock_in_time: string | null;
        is_office_wifi: boolean;
        is_late_entry: boolean;
        late_by_minutes: number;
      } = {
        clock_in_time: null,
        is_office_wifi: false,
        is_late_entry: false,
        late_by_minutes: 0,
      };

      try {
        const { data: earliestSession } = await adminSupa
          .from('time_sessions')
          .select('clock_in, ip_address, is_office_wifi')
          .eq('employee_id', payload.employee_id)
          .eq('session_date', payload.report_date)
          .order('clock_in', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (earliestSession?.clock_in) {
          const evalRes = evaluateLateClockInIST(earliestSession.clock_in, earliestSession.ip_address);
          const isOfficeWifi = Boolean(earliestSession.is_office_wifi) || evalRes.isOfficeWifi;
          let isLateEntry = evalRes.isLateEntry;
          let lateByMinutes = evalRes.lateByMinutes;
          if (isOfficeWifi && !evalRes.isOfficeWifi) {
            const istMins = getClockInISTMinutes(earliestSession.clock_in);
            if (istMins !== null && istMins > OFFICE_LATE_THRESHOLD_MINUTES) {
              isLateEntry = true;
              lateByMinutes = istMins - OFFICE_LATE_THRESHOLD_MINUTES;
            }
          }
          clockInSnapshot = {
            clock_in_time: earliestSession.clock_in,
            is_office_wifi: isOfficeWifi,
            is_late_entry: isLateEntry,
            late_by_minutes: lateByMinutes,
          };
        }
      } catch {
        // Non-blocking: proceed even if time_sessions snapshot lookup fails
      }

      const baseInsertPayload = {
        employee_id: payload.employee_id,
        report_date: payload.report_date,
        tasks_accomplished: payload.tasks_accomplished,
        office_hours: payload.office_hours,
        location: payload.location,
        blockers: payload.blockers || '',
        photo_url: payload.photo_url || null,
        status: status,
        submitted_by: payload.employee_id,
        job_card_numbers: payload.job_card_numbers || '',
        tomorrows_plan: payload.tomorrows_plan || '',
        role_context: payload.role_context || 'Employee'
      };

      let { data: insertedData, error: insertError } = await supabase
        .from('eod_reports')
        .insert({
          ...baseInsertPayload,
          ...clockInSnapshot,
        })
        .select('id')
        .single();

      if (
        insertError &&
        (insertError.code === 'PGRST204' ||
          insertError.code === '42703' ||
          insertError.message?.includes('does not exist'))
      ) {
        const fallbackRes = await supabase
          .from('eod_reports')
          .insert(baseInsertPayload)
          .select('id')
          .single();
        insertedData = fallbackRes.data;
        insertError = fallbackRes.error;
      }

      if (insertError) {
        if (insertError.message.includes('unique constraint') || insertError.code === '23505') {
          return { success: false, error: "An EOD report already exists for this date." };
        }
        console.error("EOD submit insert error:", insertError);
        return { success: false, error: insertError.message || "Failed to submit EOD" };
      }
      const eodId = insertedData.id;

      // Queue non-critical audit log in background queue without blocking response!
      queueEodActivity(
        status === 'Approved' ? 'PROXY_EOD_SUBMITTED' : 'EOD_SUBMITTED',
        currentUser.email || 'unknown',
        currentUser.id,
        payload.employee_id,
        { report_date: payload.report_date, location: payload.location } as any
      );

      // If it was automatically approved (proxy submission), calculate Comp-Off
      if (status === 'Approved') {
        await processEODCompOff(eodId, payload.employee_id, payload.office_hours, 'Approved', {
          reportDate: payload.report_date,
          supabaseClient: supabase
        });
      }

      await markSyncedQuickTasksConsumedForEOD(payload.employee_id, payload.report_date, supabase);
      
      return { success: true, data: eodId };
    } catch (error: any) {
      console.error("Failed to submit EOD exception:", error);
      return { success: false, error: error?.message || "Failed to submit EOD (unknown JS exception)" };
    }
  })();

  inFlightEODSubmissions.set(flightKey, execution);
  try {
    return await execution;
  } finally {
    inFlightEODSubmissions.delete(flightKey);
  }
}

/**
 * Approve or Reject an EOD Report
 */
export async function reviewEOD(eodId: string, action: 'Approve' | 'Reject', rejectionReason?: string) {
  try {
    const _authSupabase = await createClient();
    const currentUser = await resolveCurrentEODUser(_authSupabase);
    if (!currentUser) return { success: false, error: "Unauthorized: Authentication required" };
    const supabase = _authSupabase;

    const isSuperAdmin = currentUser.roles.includes('SUPER_ADMIN');

    if (!canManageEOD(currentUser.roles)) {
      return { success: false, error: "Insufficient permissions to review EODs" };
    }

    // Get EOD with report_date to avoid extra round trip in comp off processor
    const { data: eod } = await supabase
      .from('eod_reports')
      .select('employee_id, status, office_hours, report_date')
      .eq('id', eodId)
      .single();

    if (!eod) return { success: false, error: "EOD not found" };

    if (eod.employee_id === currentUser.id && !isSuperAdmin) {
      return { success: false, error: "You cannot review your own EOD." };
    }

    const newStatus = action === 'Approve' ? 'Approved' : 'Rejected';

    // Idempotency: If already in target status, heal comp-off if approved, then return success immediately
    if (eod.status === newStatus) {
      if (newStatus === 'Approved') {
        await processEODCompOff(eodId, eod.employee_id, eod.office_hours, newStatus, {
          reportDate: eod.report_date,
          supabaseClient: supabase
        });
      }
      return { success: true };
    }

    if (action === 'Reject' && !rejectionReason) {
      return { success: false, error: "Rejection reason is required." };
    }

    const { error } = await supabase.rpc('review_eod_rpc', {
      p_eod_id: eodId,
      p_status: newStatus,
      p_rejection_reason: action === 'Approve' ? null : (rejectionReason || null)
    });

    if (error) {
      // Fallback: direct update if RPC fails
      const { error: fallbackErr } = await supabase
        .from('eod_reports')
        .update({
          status: newStatus,
          rejection_reason: action === 'Approve' ? null : (rejectionReason || null),
          approved_by: currentUser.id,
          approved_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('id', eodId);

      if (fallbackErr) {
        console.error("Failed to update EOD report:", error, fallbackErr);
        return { success: false, error: "Failed to review EOD" };
      }
    }

    // Queue non-critical audit log in background queue without blocking response
    queueEodActivity(
      action === 'Approve' ? 'EOD_APPROVED' : 'EOD_REJECTED',
      currentUser.email || 'unknown',
      currentUser.id,
      eod.employee_id,
      { eod_id: eodId, reason: rejectionReason } as Json
    );

    // Commit critical Comp-Off balance update BEFORE reporting success
    if (newStatus === 'Approved') {
      await processEODCompOff(eodId, eod.employee_id, eod.office_hours, newStatus, {
        reportDate: eod.report_date,
        supabaseClient: supabase
      });
    } else if (newStatus === 'Rejected') {
      await supabase
        .from('comp_off_ledger')
        .delete()
        .eq('reference_id', eodId)
        .eq('transaction_type', 'CREDIT');
    }

    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to review EOD:", error);
    return { success: false, error: "Failed to review EOD" };
  }
}

/**
 * Batch Approve or Reject multiple EOD reports with bounded concurrency and atomic idempotency
 */
export async function batchReviewEODs(
  eodIds: string[],
  action: 'Approve' | 'Reject',
  rejectionReason?: string,
  options?: { idempotencyKey?: string }
) {
  if (!Array.isArray(eodIds) || eodIds.length === 0) {
    return { success: true, total: 0, succeeded: [], failed: [] };
  }

  try {
    const _authSupabase = await createClient();
    const currentUser = await resolveCurrentEODUser(_authSupabase);

    if (!currentUser || !canManageEOD(currentUser.roles)) {
      return { success: false, total: eodIds.length, succeeded: [], failed: [], error: "Insufficient permissions to review EODs" };
    }

    const isSuperAdmin = currentUser.roles.includes('SUPER_ADMIN');
    const supabase = _authSupabase;
    const newStatus = action === 'Approve' ? 'Approved' : 'Rejected';

    if (action === 'Reject' && (!rejectionReason || !rejectionReason.trim())) {
      return { success: false, total: eodIds.length, succeeded: [], failed: [], error: "Rejection reason is required." };
    }

    // 1. Batch fetch target EODs
    const { data: targetEods, error: fetchErr } = await supabase
      .from('eod_reports')
      .select('id, employee_id, status, office_hours, report_date')
      .in('id', eodIds);

    if (fetchErr || !targetEods) {
      return { success: false, total: eodIds.length, succeeded: [], failed: [], error: "Failed to fetch EOD reports for review" };
    }

    const succeeded: string[] = [];
    const failed: { id: string; error: string }[] = [];
    const toUpdate: typeof targetEods = [];

    for (const eod of targetEods) {
      if (eod.employee_id === currentUser.id && !isSuperAdmin) {
        failed.push({ id: eod.id, error: "You cannot review your own EOD." });
        continue;
      }
      if (eod.status === newStatus) {
        // Idempotency: already reviewed
        succeeded.push(eod.id);
        continue;
      }
      toUpdate.push(eod);
    }

    if (toUpdate.length > 0) {
      const toUpdateIds = toUpdate.map(e => e.id);

      // Attempt atomic batch review RPC
      let rpcSucceeded = false;
      try {
        const { data: updatedRpcIds, error: rpcError } = await supabase.rpc('batch_review_eods_rpc', {
          p_eod_ids: toUpdateIds,
          p_status: newStatus,
          p_rejection_reason: action === 'Approve' ? null : (rejectionReason || null)
        });

        if (!rpcError && Array.isArray(updatedRpcIds)) {
          rpcSucceeded = true;
          succeeded.push(...toUpdateIds);
        }
      } catch {
        rpcSucceeded = false;
      }

      // Fallback: bounded concurrency review if batch RPC is not provisioned
      if (!rpcSucceeded) {
        const limiter = createConcurrencyLimiter(5);
        await Promise.all(
          toUpdate.map(eod =>
            limiter(async () => {
              try {
                await withRetry(
                  async () => {
                    const { error } = await supabase.rpc('review_eod_rpc', {
                      p_eod_id: eod.id,
                      p_status: newStatus,
                      p_rejection_reason: action === 'Approve' ? null : (rejectionReason || null)
                    });
                    if (error) throw error;
                  },
                  { maxRetries: 2, initialDelayMs: 150 }
                );
                succeeded.push(eod.id);
              } catch (err: any) {
                failed.push({ id: eod.id, error: err?.message || "Failed to update EOD" });
              }
            })
          )
        );
      }

      if (newStatus === 'Rejected') {
        const rejectedSuccessEods = toUpdate.filter(e => succeeded.includes(e.id));
        if (rejectedSuccessEods.length > 0) {
          await supabase
            .from('comp_off_ledger')
            .delete()
            .in('reference_id', rejectedSuccessEods.map(e => e.id))
            .eq('transaction_type', 'CREDIT');
        }
      }
    }

    // If approved, commit Comp-Off ledger updates using batch processor for all succeeded items (including healed ones)
    if (newStatus === 'Approved') {
      const approvedSuccessEods = targetEods.filter(e => succeeded.includes(e.id));
      if (approvedSuccessEods.length > 0) {
        await batchProcessEODCompOff(
          approvedSuccessEods.map(e => ({
            id: e.id,
            employee_id: e.employee_id,
            office_hours: e.office_hours,
            report_date: e.report_date,
            status: 'Approved'
          })),
          { supabaseClient: supabase }
        );
      }
    }

    // Queue non-critical audit log in background
    if (succeeded.length > 0) {
      queueEodActivity(
        action === 'Approve' ? 'BATCH_EOD_APPROVED' : 'BATCH_EOD_REJECTED',
        currentUser.email || 'unknown',
        currentUser.id,
        null,
        {
          count: succeeded.length,
          succeeded_ids: succeeded,
          action,
          reason: rejectionReason
        } as Json
      );
    }

    return {
      success: failed.length === 0,
      total: eodIds.length,
      succeeded,
      failed
    };
  } catch (error: any) {
    console.error("Failed in batchReviewEODs:", error);
    return {
      success: false,
      total: eodIds.length,
      succeeded: [],
      failed: [],
      error: error?.message || "Unexpected error in batch review"
    };
  }
}

/**
 * Get EOD history for an employee
 */
export async function getEODHistory(employeeId: string, roleContext: 'Employee' | 'HR' = 'Employee') {
  const supabase = await createClient();
  try {
    const _authSupabase = await createClient();
    const currentUser = await resolveCurrentEODUser(_authSupabase);
    if (!currentUser) return { success: false, error: "Unauthorized: Authentication required" };
    const supabase = _authSupabase;

    const isAuthorized = currentUser.id === employeeId || isSuperAdminOrHR(currentUser.roles);
    if (!isAuthorized) return { success: false, error: "Unauthorized to view this employee's EOD history" };

    
    const { data, error } = await supabase
      .from('eod_reports')
      .select('id, employee_id, report_date, tasks_accomplished, office_hours, location, blockers, photo_url, status, submitted_by, approved_by, approved_at, rejection_reason, submitted_at, tomorrows_plan')
      .eq('employee_id', employeeId)
      .ilike('role_context', roleContext)
      .order('report_date', { ascending: false });

    if (error) {
      console.error("Failed to fetch EOD history:", error);
      return { success: false, error: "Failed to retrieve EOD history" };
    }
    const enrichedData = await enrichEODsWithTimeTracking(data);
    return { success: true, data: enrichedData };
  } catch (error: unknown) {
    console.error("Failed to fetch EOD history:", error);
    return { success: false, error: "Failed to retrieve EOD history" };
  }
}

/**
 * Format minutes to "HHh MMm" (e.g. 524 -> "08h 44m")
 */
function formatTrackedMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h.toString().padStart(2, '0')}h ${m.toString().padStart(2, '0')}m`;
}

/**
 * Enrich EOD reports with verified time tracking data from time_sessions table
 */
async function enrichEODsWithTimeTracking(eodList: any[], _client?: any) {
  if (!eodList || eodList.length === 0) return eodList;

  const employeeIds = Array.from(new Set(eodList.map(e => e.employee_id).filter(Boolean)));
  const dates = Array.from(new Set(eodList.map(e => e.report_date).filter(Boolean)));

  const buildFallbackItem = (e: any) => {
    const snapshotIso = e.clock_in_time || null;
    const snapshotTime = snapshotIso ? formatClockInIST(snapshotIso) : null;
    return {
      ...e,
      tracked_worked_minutes: 0,
      tracked_active_minutes: 0,
      tracked_worked_formatted: null,
      tracked_active_formatted: null,
      active_efficiency_percent: 0,
      clock_in_time: snapshotTime || null,
      clock_in_iso: snapshotIso,
      is_office_wifi: Boolean(e.is_office_wifi),
      is_late_entry: Boolean(e.is_late_entry),
      late_by_minutes: Number(e.late_by_minutes || 0),
    };
  };

  if (employeeIds.length === 0 || dates.length === 0) {
    return eodList.map(buildFallbackItem);
  }

  try {
    const supabase = await createAdminClient();
    let { data: sessions, error } = await supabase
      .from('time_sessions')
      .select('employee_id, session_date, worked_minutes, active_minutes, clock_in, ip_address, is_office_wifi, is_late_entry, late_by_minutes')
      .in('employee_id', employeeIds)
      .in('session_date', dates);

    if (
      error &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        error.message?.includes('does not exist'))
    ) {
      const fallback = await supabase
        .from('time_sessions')
        .select('employee_id, session_date, worked_minutes, active_minutes, clock_in')
        .in('employee_id', employeeIds)
        .in('session_date', dates);
      sessions = fallback.data as any;
      error = fallback.error;
    }

    if (error || !sessions) {
      return eodList.map(buildFallbackItem);
    }

    // Group worked/active minutes and pick the earliest clock_in per (employee_id, session_date)
    const sessionMap = new Map<string, {
      workedMinutes: number;
      activeMinutes: number;
      earliestSession: any | null;
    }>();

    for (const s of sessions) {
      const key = `${s.employee_id}_${s.session_date}`;
      const existing = sessionMap.get(key) || { workedMinutes: 0, activeMinutes: 0, earliestSession: null };
      existing.workedMinutes += (s.worked_minutes || 0);
      existing.activeMinutes += (s.active_minutes || 0);

      if (s.clock_in) {
        if (!existing.earliestSession?.clock_in) {
          existing.earliestSession = s;
        } else {
          const sTime = new Date(s.clock_in).getTime();
          const curTime = new Date(existing.earliestSession.clock_in).getTime();
          if (!Number.isNaN(sTime) && (Number.isNaN(curTime) || sTime < curTime)) {
            existing.earliestSession = s;
          }
        }
      }
      sessionMap.set(key, existing);
    }

    return eodList.map(eod => {
      const key = `${eod.employee_id}_${eod.report_date}`;
      const tracked = sessionMap.get(key);
      const workedMinutes = tracked?.workedMinutes || 0;
      const activeMinutes = tracked?.activeMinutes || 0;
      const efficiency = workedMinutes > 0 ? Math.round((activeMinutes / workedMinutes) * 100) : 0;

      const earliest = tracked?.earliestSession;
      if (earliest?.clock_in) {
        const evalRes = evaluateLateClockInIST(earliest.clock_in, earliest.ip_address);
        const isOfficeWifi = Boolean(earliest.is_office_wifi) || evalRes.isOfficeWifi;
        let isLateEntry = evalRes.isLateEntry;
        let lateByMinutes = evalRes.lateByMinutes;

        if (isOfficeWifi && !evalRes.isOfficeWifi) {
          const istMins = getClockInISTMinutes(earliest.clock_in);
          if (istMins !== null && istMins > OFFICE_LATE_THRESHOLD_MINUTES) {
            isLateEntry = true;
            lateByMinutes = istMins - OFFICE_LATE_THRESHOLD_MINUTES;
          }
        }

        return {
          ...eod,
          tracked_worked_minutes: workedMinutes,
          tracked_active_minutes: activeMinutes,
          tracked_worked_formatted: workedMinutes > 0 ? formatTrackedMinutes(workedMinutes) : null,
          tracked_active_formatted: activeMinutes > 0 ? formatTrackedMinutes(activeMinutes) : null,
          active_efficiency_percent: efficiency,
          clock_in_time: evalRes.clockInTimeIST || null,
          clock_in_iso: earliest.clock_in,
          is_office_wifi: isOfficeWifi,
          is_late_entry: isLateEntry,
          late_by_minutes: lateByMinutes,
        };
      }

      const fallback = buildFallbackItem(eod);
      return {
        ...fallback,
        tracked_worked_minutes: workedMinutes,
        tracked_active_minutes: activeMinutes,
        tracked_worked_formatted: workedMinutes > 0 ? formatTrackedMinutes(workedMinutes) : null,
        tracked_active_formatted: activeMinutes > 0 ? formatTrackedMinutes(activeMinutes) : null,
        active_efficiency_percent: efficiency,
      };
    });
  } catch (err) {
    console.warn("Failed to enrich EOD reports with time tracking data:", err);
    return eodList.map(buildFallbackItem);
  }
}

/**
 * Get pending EODs for review
 */
export async function getPendingEODs() {
  try {
    const _authSupabase = await createClient();
    const currentUser = await resolveCurrentEODUser(_authSupabase);
    if (!currentUser) return { success: false, error: "Unauthorized: Authentication required" };
    const supabase = _authSupabase;

    const isSuperAdmin = currentUser.roles.includes('SUPER_ADMIN');

    if (!canReviewEOD(currentUser.roles)) {
      return { success: false, error: "Unauthorized: " + (currentUser ? JSON.stringify(currentUser) : "No User") };
    }

    
    
    // Fetch only pending, order by oldest first
    const { data, error } = await supabase
      .from('eod_reports')
      .select(`
        id, employee_id, report_date, tasks_accomplished, office_hours, location, blockers, photo_url, status, submitted_by, approved_by, approved_at, rejection_reason, submitted_at, tomorrows_plan,
        profiles!eod_reports_employee_id_fkey(first_name, last_name, employee_id, department)
      `)
      .eq('status', 'Pending')
      .order('report_date', { ascending: true });

    if (error) {
      console.error("Failed to fetch pending EODs:", error);
      return { success: false, error: "Failed to retrieve pending EODs" };
    }

    // HR can't approve their own, so filter them out if they are just HR
    let filteredData = data;
    if (!isSuperAdmin) {
      filteredData = data.filter(eod => eod.employee_id !== currentUser.id);
    }

    filteredData = await enrichEODsWithTimeTracking(filteredData, supabase);

    return { success: true, data: filteredData };
  } catch (error: unknown) {
    console.error("Failed to fetch pending EODs:", error);
    return { success: false, error: "Failed to retrieve pending EODs" };
  }
}

/**
 * Calculate consecutive EOD streak for an employee
 */
export async function getEODStreak(
  employeeId: string,
  roleContext: 'Employee' | 'HR' = 'Employee',
  preloadedDates?: string[]
) {
  try {
    let rawDates: string[] = [];

    if (Array.isArray(preloadedDates) && preloadedDates.length > 0) {
      rawDates = preloadedDates;
    } else {
      const _authSupabase = await createClient();
      const currentUser = await resolveCurrentEODUser(_authSupabase);
      if (!currentUser) return { success: false, streak: 0 };

      const isAuthorized = currentUser.id === employeeId || isSuperAdminOrHR(currentUser.roles);
      if (!isAuthorized) return { success: false, streak: 0 };
      const supabase = _authSupabase;

      // Get approved/pending EODs for the last 90 days, ordered by date descending
      const { data, error } = await supabase
        .from('eod_reports')
        .select('report_date')
        .eq('employee_id', employeeId)
        .in('status', ['Approved', 'Pending'])
        .eq('role_context', roleContext)
        .order('report_date', { ascending: false })
        .limit(90);

      if (error || !data || data.length === 0) return { success: true, streak: 0 };
      rawDates = data.map((d: any) => d.report_date);
    }

    if (rawDates.length === 0) return { success: true, streak: 0 };

    let streak = 0;
    const getISTDateString = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const todayStr = getISTDateString();
    const today = new Date(todayStr + "T00:00:00");

    // Strip time from report dates
    const dates = rawDates.filter(Boolean).map(d => {
      const date = new Date(d + "T00:00:00");
      date.setHours(0, 0, 0, 0);
      return date.getTime();
    });

    // Remove duplicates and sort descending
    const uniqueDates = Array.from(new Set(dates)).sort((a, b) => b - a);

    // If latest report is not today or yesterday, streak is broken
    const oneDayMs = 24 * 60 * 60 * 1000;
    const todayMs = today.getTime();

    if (uniqueDates[0] < todayMs - oneDayMs) {
      return { success: true, streak: 0 };
    }

    // Count consecutive days
    let expectedNext = uniqueDates[0];
    for (const d of uniqueDates) {
      if (d === expectedNext) {
        streak++;
        expectedNext -= oneDayMs;
      } else {
        break;
      }
    }

    return { success: true, streak };
  } catch {
    return { success: false, streak: 0 };
  }
}

/**
 * Count total approved EODs for an employee
 */
export async function getApprovedEODCount(
  employeeId: string,
  roleContext: 'Employee' | 'HR' = 'Employee'
) {
  try {
    const _authSupabase = await createClient();
    const currentUser = await resolveCurrentEODUser(_authSupabase);
    if (!currentUser) return { success: false, count: 0 };

    const isAuthorized = currentUser.id === employeeId || isSuperAdminOrHR(currentUser.roles);
    if (!isAuthorized) return { success: false, count: 0 };

    const { count, error } = await _authSupabase
      .from('eod_reports')
      .select('id', { count: 'exact', head: true })
      .eq('employee_id', employeeId)
      .eq('status', 'Approved')
      .ilike('role_context', roleContext);

    if (error) {
      console.error("Failed to fetch approved EOD count:", error);
      return { success: false, count: 0 };
    }

    return { success: true, count: count || 0 };
  } catch {
    return { success: false, count: 0 };
  }
}

/**
 * Get all EODs for management dashboard with optional filters
 */
export async function getAllEODs(filters?: { employeeId?: string; startDate?: string; endDate?: string; searchString?: string; branchId?: string; page?: number; limit?: number; roleContextFilter?: 'Employee' | 'HR'; includeInactive?: boolean; }) {
  try {
    const _authSupabase = await createClient();
    const currentUser = await resolveCurrentEODUser(_authSupabase);
    if (!currentUser) return { success: false, error: "Unauthorized: Authentication required" };
    const supabase = await createAdminClient();

    if (!canManageEOD(currentUser.roles)) {
      return { success: false, error: "Unauthorized: " + (currentUser ? JSON.stringify(currentUser) : "No User") };
    }

    
    
    const hasPagination = filters?.page !== undefined && filters?.limit !== undefined;

    let query = supabase
      .from('eod_reports')
      .select(`
        id, employee_id, report_date, tasks_accomplished, office_hours, location, blockers, photo_url, status, submitted_by, approved_by, approved_at, rejection_reason, submitted_at, tomorrows_plan, role_context,
        profiles!eod_reports_employee_id_fkey(first_name, last_name, employee_id, branch_id, department)
      `, hasPagination ? { count: 'exact' } : undefined);

    // Filter by role_context: HR review page only sees Employee EODs, Admin sees all
    if (filters?.roleContextFilter) {
      query = query.eq('role_context', filters.roleContextFilter);
    }

    if (filters?.employeeId && filters.employeeId !== 'all') {
      query = query.eq('employee_id', filters.employeeId);
    }

    // Exclude inactive / terminated employees unless explicitly requested
    if (filters?.includeInactive !== true) {
      const { data: inactiveOnboarding } = await supabase
        .from('employee_onboarding')
        .select('employee_id_number')
        .in('employment_status', ['Inactive', 'Terminated', 'inactive', 'terminated']);

      if (inactiveOnboarding && inactiveOnboarding.length > 0) {
        const inactiveNumbers = inactiveOnboarding.map((o: any) => o.employee_id_number).filter(Boolean);
        if (inactiveNumbers.length > 0) {
          const { data: inactiveProfiles } = await supabase
            .from('profiles')
            .select('id')
            .in('employee_id', inactiveNumbers);

          const inactiveIds = (inactiveProfiles || []).map((p: any) => p.id).filter(Boolean);
          if (inactiveIds.length > 0) {
            query = query.not('employee_id', 'in', `(${inactiveIds.join(',')})`);
          }
        }
      }
    }
    if (filters?.startDate) {
      if (filters.startDate !== 'all') {
        query = query.gte('report_date', filters.startDate);
      }
    } else if (!hasPagination && !filters?.endDate && (!filters?.employeeId || filters.employeeId === 'all')) {
      // Protect against full-table scan on unpaginated initial dashboard by defaulting to the last 60 days
      const d = new Date();
      d.setDate(d.getDate() - 60);
      const defaultStart = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
      query = query.gte('report_date', defaultStart);
    }

    if (filters?.endDate) {
      query = query.lte('report_date', filters.endDate);
    }
    if (filters?.searchString) {
      // Basic text search on tasks_accomplished, blockers, and joined profile names
      query = query.or(`tasks_accomplished.ilike.%${filters.searchString}%,blockers.ilike.%${filters.searchString}%,profiles.first_name.ilike.%${filters.searchString}%,profiles.last_name.ilike.%${filters.searchString}%`);
    }
    if (filters?.branchId && filters.branchId !== 'all') {
      query = query.eq('profiles.branch_id', filters.branchId);
    }

    // Pagination
    if (hasPagination) {
      const from = (filters!.page! - 1) * filters!.limit!;
      const to = from + filters!.limit! - 1;
      query = query.range(from, to);
    } else if ((!filters?.employeeId || filters.employeeId === 'all') && filters?.startDate !== 'all') {
      // Safety limit on unbounded review fetches
      query = query.limit(200);
    }

    // Order by date descending
    query = query.order('report_date', { ascending: false });

    const { data: rawData, error, count } = await query;

    let data = rawData || [];

    // If any EOD is missing its profile, patch it!
    data = data.map(eod => {
      const fallbackProfile = { first_name: 'Unknown', last_name: 'Employee', employee_id: '', branch_id: '', department: '' };
      return {
        ...eod,
        profiles: eod.profiles || fallbackProfile
      };
    });

    data = await enrichEODsWithTimeTracking(data, supabase);

    if (error) {
      console.error("Failed to fetch all EODs:", error);
      return { success: false, error: "Failed to retrieve EOD reports" };
    }

    return { success: true, data, count };
  } catch (error: unknown) {
    console.error("Failed to fetch all EODs:", error);
    return { success: false, error: "Failed to retrieve EOD reports" };
  }
}

/**
 * Get an existing EOD for a specific employee and date
 */
export async function getEODByEmployeeAndDate(employeeId: string, reportDate: string, roleContext: 'Employee' | 'HR' = 'Employee') {
  const supabase = await createClient();
  try {
    const _authSupabase = await createClient();
    const currentUser = await resolveCurrentEODUser(_authSupabase);
    if (!currentUser) return { success: false, error: "Unauthorized: Authentication required" };
    const supabase = _authSupabase;

    const isAuthorized = currentUser.id === employeeId || canManageEOD(currentUser.roles);
    if (!isAuthorized) return { success: false, error: "Unauthorized: " + (currentUser ? JSON.stringify(currentUser) : "No User") };

    
    const { data, error } = await supabase
      .from('eod_reports')
      .select('id, employee_id, report_date, tasks_accomplished, office_hours, location, blockers, photo_url, status, submitted_by, approved_by, approved_at, rejection_reason, submitted_at, tomorrows_plan')
      .eq('employee_id', employeeId)
      .eq('report_date', reportDate)
      .eq('role_context', roleContext)
      .single();

    if (error && error.code !== 'PGRST116') {
      console.error("Failed to fetch EOD by date:", error);
      return { success: false, error: "Failed to retrieve EOD" };
    }
    
    return { success: true, data: data || null };
  } catch (error) {
    console.error("Failed to fetch EOD by date:", error);
    return { success: false, error: "Failed to retrieve EOD" };
  }
}

/**
 * Update an EOD report (Administrative users only)
 */
export async function updateEOD(payload: {
  role_context?: 'Employee' | 'HR';
  employee_id: string;
  report_date: string;
  tasks_accomplished: string;
  office_hours: number;
  location: "Office" | "Field" | "Work From Home";
  blockers?: string;
  photo_url?: string;
  job_card_numbers?: string;
  tomorrows_plan?: string;
  admin_note?: string;
}) {
  try {
    const _authSupabase = await createClient();
    const currentUser = await resolveCurrentEODUser(_authSupabase);
    if (!currentUser) return { success: false, error: "Unauthorized: Authentication required" };
    const supabase = _authSupabase;

    if (!canManageEOD(currentUser.roles)) {
      return { success: false, error: "Unauthorized to update EOD" };
    }

    
    
    // Fetch the existing EOD to preserve its status
    const { data: existingEod } = await supabase
      .from('eod_reports')
      .select('status, tasks_accomplished, blockers, tomorrows_plan, location, job_card_numbers, photo_url')
      .eq('employee_id', payload.employee_id)
      .eq('report_date', payload.report_date)
      .single();
      
    const status = existingEod?.status || 'Approved';

    const { data: eodId, error: rpcError } = await supabase.rpc('update_eod_rpc', {
      p_employee_id: payload.employee_id,
      p_report_date: payload.report_date,
      p_tasks_accomplished: existingEod?.tasks_accomplished || payload.tasks_accomplished,
      p_office_hours: payload.office_hours,
      p_location: existingEod?.location || payload.location,
      p_blockers: existingEod?.blockers || '',
      p_photo_url: existingEod?.photo_url || '',
      p_status: status,
      p_submitted_by: payload.employee_id,
      p_job_card_numbers: existingEod?.job_card_numbers || '',
      p_tomorrows_plan: existingEod?.tomorrows_plan || ''
    });

    if (payload.admin_note !== undefined) {
      await supabase.from('eod_reports').update({ rejection_reason: payload.admin_note }).eq('id', eodId);
    }

    if (rpcError) {
      console.error("EOD update RPC error:", rpcError);
      return { success: false, error: "Failed to update EOD" };
    }

    if (payload.role_context) {
      await supabase.from('eod_reports').update({ role_context: payload.role_context }).eq('id', eodId);
    }

    // If EOD is approved, immediately recalculate and synchronize Comp-Off credit
    if (status === 'Approved' && eodId) {
      await processEODCompOff(eodId, payload.employee_id, payload.office_hours, 'Approved', {
        reportDate: payload.report_date,
        supabaseClient: supabase
      });
    }

    queueEodActivity(
      'EOD_UPDATED',
      currentUser.email || 'unknown',
      currentUser.id,
      payload.employee_id,
      { report_date: payload.report_date, location: payload.location } as any
    );

    await markSyncedQuickTasksConsumedForEOD(payload.employee_id, payload.report_date, supabase);

    return { success: true, data: eodId };
  } catch (error) {
    console.error("Failed to update EOD:", error);
    return { success: false, error: "Failed to update EOD" };
  }
}

async function logEodActivity(action: string, actor_email: string, user_id: string, target_user_id: string, details: any) {
  queueEodActivity(action, actor_email, user_id, target_user_id, details);
}


























