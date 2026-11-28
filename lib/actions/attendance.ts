"use server"

import { createAdminClient } from "@/lib/supabase/server"
import { guardServerAction } from "@/lib/auth"
import { measureAsync } from "@/lib/utils/perf-monitor"


export type AttendanceStatus = 'Present' | 'Leave' | 'Comp-Off' | 'Casual Leave' | 'Sick Leave' | 'WFH' | 'Half Day + Present' | 'Half Day + WFH' | 'Half Day' | 'Unpaid Leave' | 'Absent' | 'Pending' | 'Holiday' | 'Weekend' | 'Not Marked' | 'Holiday Work';

export interface DerivedAttendance {
  date: string;
  status: AttendanceStatus;
  workedHours: number;
  extraHours: number;
  compOffMinutes: number;
  payrollStatus: string;
  eod?: any;
  leave?: any;
  wfh?: any;
  holiday?: any;
}

import { calculateAttendanceSummary } from "@/lib/utils/attendance-summary"
import { buildAttendanceRecords, extractOffboardingDate } from "@/lib/utils/attendance-builder"

export async function getAttendanceEmployees(month: number, year: number) {
  return measureAsync('getAttendanceEmployees', async () => {
    // Enforce role-based access for this action
    await guardServerAction(['HR', 'Admin', 'Super Admin'] as any);

    const supabaseAdmin = await createAdminClient();

    const startDateStr = `${year}-${String(month).padStart(2, '0')}-01`;
    const endDate = new Date(year, month, 0);
    const endDateStr = `${year}-${String(month).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;

    // Parallel fetch: profiles and employee_onboarding
    const [profilesRes, onboardingRes] = await Promise.all([
      supabaseAdmin.from('profiles').select('id, first_name, last_name, employee_id, deactivated_at').order('first_name'),
      supabaseAdmin.from('employee_onboarding').select('id, employee_id_number, department, profile_photo, designation, employment_type, joining_date, employment_status, deactivated_at, notes, updated_at')
    ]);

    const profiles = profilesRes.data || [];
    const onboardingData = onboardingRes.data || [];

    const onboardingMap = new Map();
    const onboardingByEmpNumMap = new Map();
    onboardingData.forEach(o => {
      if (o.employee_id_number) {
        onboardingByEmpNumMap.set(o.employee_id_number, o);
      }
      if (o.id) {
        onboardingMap.set(o.id, o);
      }
    });

    // Filter out admin profiles
    const filteredProfiles = profiles.filter(p => {
      if (p.first_name?.toLowerCase() === 'admin') return false;
      return true;
    });

    const data = filteredProfiles
      .filter(p => {
        if (!p.employee_id || !onboardingByEmpNumMap.has(p.employee_id)) return false;
        const ob = onboardingByEmpNumMap.get(p.employee_id);
        if (ob?.joining_date && ob.joining_date > endDateStr) return false;
        const s = (ob?.employment_status || '').toLowerCase();
        const isInactive = s === 'inactive' || s === 'terminated' || (p as any).is_active === false;
        if (isInactive) {
          const offDate = extractOffboardingDate({ ...ob, deactivated_at: ob?.deactivated_at || (p as any).deactivated_at });
          if (offDate && offDate < startDateStr) return false;
        }
        return true;
      })
      .map(p => {
        const ob = onboardingByEmpNumMap.get(p.employee_id) || {};
        return {
          ...p,
          onboarding_id: ob.id || p.id,
          department: ob.department || 'General',
          designation: ob.designation || '',
          profile_photo: ob.profile_photo || null,
          employment_type: ob.employment_type || '',
          joining_date: ob.joining_date || null,
          employment_status: ob.employment_status || 'Active',
          deactivated_at: ob.deactivated_at || (p as any).deactivated_at || null,
          notes: ob.notes || null,
          updated_at: ob.updated_at || null,
        };
      });

    if (data.length === 0) return [];

    const allAuthIds = data.map(d => d.id);
    const allEmpIds = Array.from(new Set(data.map(d => d.onboarding_id)));

    // Batch fetch all month EODs, leaves, and holidays in ONE parallel wave (3 queries total)
    const [eodsRes, leavesRes, holidaysRes] = await Promise.all([
      supabaseAdmin
        .from('eod_reports')
        .select('id, employee_id, report_date, office_hours, status')
        .in('employee_id', allAuthIds)
        .gte('report_date', startDateStr)
        .lte('report_date', endDateStr),
      supabaseAdmin
        .from('leave_requests')
        .select('id, employee_id, start_date, end_date, status, request_type, leave_type, is_half_day')
        .in('employee_id', allEmpIds)
        .in('status', ['Approved', 'Approved HR', 'Approved (Auto)'])
        .lte('start_date', endDateStr)
        .gte('end_date', startDateStr),
      supabaseAdmin
        .from('holidays')
        .select('id, date, name, holiday_type')
        .gte('date', startDateStr)
        .lte('date', endDateStr)
    ]);

    // Group EODs by employee (authId)
    const eodsByAuthId = new Map<string, any[]>();
    (eodsRes.data || []).forEach(e => {
      const list = eodsByAuthId.get(e.employee_id) || [];
      list.push(e);
      eodsByAuthId.set(e.employee_id, list);
    });

    // Group leaves by onboarding_id
    const leavesByEmpId = new Map<string, any[]>();
    (leavesRes.data || []).forEach(l => {
      const list = leavesByEmpId.get(l.employee_id) || [];
      list.push(l);
      leavesByEmpId.set(l.employee_id, list);
    });

    const holidays = holidaysRes.data || [];

    try {
      const empsWithSummary = data.map(emp => {
        const empEods = eodsByAuthId.get(emp.id) || [];
        const empLeaves = leavesByEmpId.get(emp.onboarding_id) || [];
        const attendance = _buildAttendanceRecords(year, month, empEods, empLeaves, holidays, {
          joiningDate: emp.joining_date,
          offboardingDate: extractOffboardingDate(emp),
          employmentType: emp.employment_type || null,
        });
        const summary = calculateAttendanceSummary(attendance);

        const hasActivity = attendance.some(a =>
          a.status === 'Present' ||
          a.status === 'Holiday Work' ||
          a.status === 'WFH' ||
          a.status === 'Leave' ||
          a.status === 'Comp-Off' ||
          a.status === 'Casual Leave' ||
          a.status === 'Sick Leave' ||
          a.status === 'Pending' ||
          a.status === 'Unpaid Leave' ||
          a.status === 'Half Day + Present' ||
          a.status === 'Half Day + WFH' ||
          a.status === 'Half Day'
        );
        return { ...emp, summary, hasActivity };
      });

      return empsWithSummary.filter(emp => emp.hasActivity);
    } catch (err) {
      console.error("Error calculating attendance summaries:", err);
      return [];
    }
  })
}

export async function getAttendanceEmployeeProfile(employeeId: string) {
  const caller = await guardServerAction(['HR', 'Admin', 'Employee'] as any);
  if (caller.role === 'Employee' && caller.id !== employeeId) {
    throw new Error('Unauthorized: cannot view other employees profiles');
  }
  const supabaseAdmin = await createAdminClient();

  const { data: profile } = await supabaseAdmin.from('profiles').select('id, first_name, last_name, employee_id').eq('id', employeeId).single();
  if (!profile) return null;

  const { data: obData } = await supabaseAdmin
    .from('employee_onboarding')
    .select('department, designation, profile_photo, employment_type, joining_date, employment_status, notes, updated_at')
    .eq('employee_id_number', profile.employee_id)
    .maybeSingle();

  return {
    ...profile,
    department: obData?.department || 'General',
    designation: obData?.designation || '',
    profile_photo: obData?.profile_photo || null,
    employment_type: obData?.employment_type || '',
    joining_date: obData?.joining_date || null,
    employment_status: obData?.employment_status || 'Active',
    notes: obData?.notes || null,
    updated_at: obData?.updated_at || null,
  };
}

export async function getEmployeeAttendance(employeeId: string, month: number, year: number): Promise<DerivedAttendance[]> {
  const caller = await guardServerAction(['HR', 'Admin', 'Employee'] as any);
  if (caller.role === 'Employee' && caller.id !== employeeId) {
    throw new Error('Unauthorized: cannot view other employees attendance');
  }
  const supabaseAdmin = await createAdminClient();
  return _calculateAttendance(employeeId, month, year, supabaseAdmin);
}

/** Internal calculation for a single employee */
async function _calculateAttendance(employeeId: string, month: number, year: number, supabase: any): Promise<DerivedAttendance[]> {
  const startDateStr = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = new Date(year, month, 0);
  const endDateStr = `${year}-${String(month).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;

  // Robust employee mapping: handles onboarding id (UUID), profiles id (auth UUID), or employee_id_number (EMP-xxx)
  let onboardingRecord: any = null;
  let profileRecord: any = null;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(employeeId);

  if (isUuid) {
    const { data: obData } = await supabase
      .from('employee_onboarding')
      .select('id, employee_id_number, joining_date, employment_status, employment_type, notes, updated_at, created_at')
      .eq('id', employeeId)
      .maybeSingle();

    if (obData) {
      onboardingRecord = obData;
      if (obData.employee_id_number) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('id, employee_id')
          .eq('employee_id', obData.employee_id_number)
          .maybeSingle();
        profileRecord = prof;
      }
    } else {
      const { data: prof } = await supabase
        .from('profiles')
        .select('id, employee_id')
        .eq('id', employeeId)
        .maybeSingle();
      if (prof) {
        profileRecord = prof;
        if (prof.employee_id) {
          const { data: ob } = await supabase
            .from('employee_onboarding')
            .select('id, employee_id_number, joining_date, employment_status, employment_type, notes, updated_at, created_at')
            .eq('employee_id_number', prof.employee_id)
            .maybeSingle();
          onboardingRecord = ob;
        }
      }
    }
  } else {
    const { data: ob } = await supabase
      .from('employee_onboarding')
      .select('id, employee_id_number, joining_date, employment_status, employment_type, notes, updated_at, created_at')
      .eq('employee_id_number', employeeId)
      .maybeSingle();
    onboardingRecord = ob;
    const { data: prof } = await supabase
      .from('profiles')
      .select('id, employee_id')
      .eq('employee_id', employeeId)
      .maybeSingle();
    profileRecord = prof;
  }

  const authUserId = profileRecord?.id || employeeId;
  const onboardingId = onboardingRecord?.id || employeeId;
  const joiningDate = onboardingRecord?.joining_date || null;
  const offboardingDate = extractOffboardingDate(onboardingRecord);

  const [holidaysRes, leaveRequestsRes] = await Promise.all([
    supabase
      .from('holidays')
      .select('id, date, name, holiday_type')
      .gte('date', startDateStr)
      .lte('date', endDateStr),
    supabase
      .from('leave_requests')
      .select('id, employee_id, start_date, end_date, status, request_type, leave_type, is_half_day, reason')
      .or(`employee_id.eq.${onboardingId},employee_id.eq.${authUserId}`)
      .in('status', ['Approved', 'Approved HR', 'Approved (Auto)'])
      .lte('start_date', endDateStr)
      .gte('end_date', startDateStr)
  ]);

  const { data: eods } = await supabase
    .from('eod_reports')
    .select('id, employee_id, report_date, office_hours, status, tasks_accomplished, location, rejection_reason, approved_at, approved_by')
    .or(`employee_id.eq.${authUserId},employee_id.eq.${onboardingId}`)
    .gte('report_date', startDateStr)
    .lte('report_date', endDateStr);

  return _buildAttendanceRecords(year, month, eods || [], leaveRequestsRes.data || [], holidaysRes.data || [], {
    joiningDate,
    offboardingDate,
    employmentType: onboardingRecord?.employment_type || null,
  });
}

const _buildAttendanceRecords = buildAttendanceRecords;
