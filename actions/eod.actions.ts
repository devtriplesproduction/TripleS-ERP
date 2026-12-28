// @ts-nocheck
'use server';

import { z } from 'zod';
import { headers } from 'next/headers';
import { submitEOD, reviewEOD, batchReviewEODs, updateEOD, getEODByEmployeeAndDate } from '@/lib/actions/eod';
import { revalidatePath } from 'next/cache';
import { parseHHMM, minutesToCanonicalDecimalHours } from '@/lib/utils/time';
import { checkRateLimit, checkRateLimitDistributed } from '@/lib/utils/rate-limiter';
import { measureAsync } from '@/lib/utils/perf-monitor';
import { isMobileSubmissionDevice } from '@/lib/utils/device-parser';

const MOBILE_EOD_BLOCK_ERROR =
  'EOD submission is disabled on mobile devices. Please use a desktop or laptop computer to submit your EOD.';



const eodSubmitSchema = z.object({
  employee_id: z.string().uuid(),
  report_date: z.string(),
  tasks_accomplished: z.string().min(1, "Tasks accomplished is required"),
  office_hours: z.number().min(0).max(24, "Office hours must be between 0 and 24").refine(val => {
    // Server-side: ensure the decimal-hours value produces valid total minutes
    const totalMinutes = Math.round(val * 60);
    return totalMinutes >= 0 && totalMinutes <= 1440;
  }, "Invalid office hours value"),
  location: z.enum(['Office', 'Field', 'Work From Home']),
  blockers: z.string().min(1, "Please specify blockers or type 'None'"),
  photo_url: z.string().optional(),
  job_card_numbers: z.string().optional(),
  tomorrows_plan: z.string().min(1, "Tomorrow's plan is required"),
  role_context: z.enum(['Employee', 'HR']).default('Employee'),
}).refine(data => data.location !== 'Field' || Boolean(data.photo_url), {
  message: "Field photo is required when location is Field",
  path: ['photo_url']
});

export async function submitEODAction(formData: FormData) {
  return measureAsync('submitEODAction', async () => {
    try {
      const deviceCheck = isMobileSubmissionDevice(await headers());
      if (deviceCheck.blocked || formData.get('client_is_mobile_hardware') === '1') {
        return { success: false, error: MOBILE_EOD_BLOCK_ERROR };
      }
      let officeHours = Number(formData.get('office_hours'));
      const workedHours = formData.get('worked_hours');
      if (typeof workedHours === 'string' && workedHours.trim()) {
        const parsedMins = parseHHMM(workedHours);
        if (parsedMins !== null) {
          officeHours = minutesToCanonicalDecimalHours(parsedMins);
        }
      }

      const rawData = {
        employee_id: formData.get('employee_id') as string,
        report_date: formData.get('report_date') as string,
        tasks_accomplished: formData.get('tasks_accomplished') as string,
        office_hours: officeHours,
        location: formData.get('location') as "Office" | "Field" | "Work From Home",
        blockers: (formData.get('blockers') as string | null) ?? undefined,
        photo_url: (formData.get('photo_url') as string | null) ?? undefined,
        job_card_numbers: (formData.get('job_card_numbers') as string | null) ?? undefined,
        tomorrows_plan: (formData.get('tomorrows_plan') as string | null) ?? undefined,
        admin_note: (formData.get('admin_note') as string | null) ?? undefined,
        role_context: (formData.get('role_context') as 'Employee' | 'HR') || 'Employee',
      };

      // Server-side rate limit: 10 submits per minute per employee
      const rl = await checkRateLimitDistributed(`eod-submit:${rawData.employee_id}`, 10, 60 * 1000);
      if (!rl.success) {
        return { success: false, error: `Too many submissions. Please wait ${rl.retryAfterSeconds || 5}s.` };
      }

      const validatedData = eodSubmitSchema.parse(rawData);
      const result = await submitEOD(validatedData);

      if (result.success) {
        revalidatePath('/employee-eod');
        revalidatePath('/eod');
        return { success: true };
      }

      return { success: false, error: result.error };
    } catch (error) {
      if (error instanceof z.ZodError) {
        console.error("Zod Validation Error in submitEODAction:", error.errors || error.issues);
        const errs = error.errors || error.issues || [];
        return { success: false, error: errs[0]?.message || "Validation failed" };
      }
      console.error("Unexpected error in submitEODAction:", error);
      return { success: false, error: "An unexpected error occurred" };
    }
  });
}

const eodReviewSchema = z.object({
  eod_id: z.string().uuid(),
  action: z.enum(['Approve', 'Reject']),
  rejection_reason: z.string().optional()
}).refine(data => data.action === 'Approve' || (data.action === 'Reject' && data.rejection_reason && data.rejection_reason.trim().length > 0), {
  message: "Rejection reason is required",
  path: ['rejection_reason']
});

export async function reviewEODAction(formData: FormData) {
  try {
    
    const rawData = {
      eod_id: formData.get('eod_id') as string,
      action: formData.get('action') as 'Approve' | 'Reject',
      rejection_reason: (formData.get('rejection_reason') as string | null) ?? undefined,
    };

    const validatedData = eodReviewSchema.parse(rawData);

    const result = await reviewEOD(validatedData.eod_id, validatedData.action, validatedData.rejection_reason);

    if (result.success) {
      revalidatePath('/admin-eod');
      revalidatePath('/eod');
      return { success: true };
    } else {
      return { success: false, error: result.error };
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: (error.errors || error.issues || [])[0]?.message || "Validation failed" };
    }
    return { success: false, error: "An unexpected error occurred" };
  }
}

const batchEodReviewSchema = z.object({
  eod_ids: z.array(z.string().uuid()).min(1, "At least one EOD report must be selected"),
  action: z.enum(['Approve', 'Reject']),
  rejection_reason: z.string().optional(),
  idempotency_key: z.string().optional()
}).refine(data => data.action === 'Approve' || (data.action === 'Reject' && data.rejection_reason && data.rejection_reason.trim().length > 0), {
  message: "Rejection reason is required",
  path: ['rejection_reason']
});

export async function batchReviewEODAction(payload: {
  eod_ids: string[];
  action: 'Approve' | 'Reject';
  rejection_reason?: string;
  idempotency_key?: string;
}) {
  try {
    const validated = batchEodReviewSchema.parse(payload);
    const result = await batchReviewEODs(
      validated.eod_ids,
      validated.action,
      validated.rejection_reason,
      { idempotencyKey: validated.idempotency_key }
    );

    if (result.succeeded.length > 0) {
      revalidatePath('/eod');
      revalidatePath('/admin-eod');
      revalidatePath('/employee-eod');
      revalidatePath('/leave');
      revalidatePath('/hr/leave');
      revalidatePath('/dashboard');
    }

    return result;
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errs = error.errors || error.issues || [];
      return {
        success: false,
        total: payload?.eod_ids?.length || 0,
        succeeded: [],
        failed: [],
        error: errs[0]?.message || "Validation failed"
      };
    }
    return {
      success: false,
      total: payload?.eod_ids?.length || 0,
      succeeded: [],
      failed: [],
      error: "An unexpected error occurred"
    };
  }
}

export async function fetchEODAction(employeeId: string, reportDate: string, roleContext?: 'Employee' | 'HR') {
  try {
    
    return await getEODByEmployeeAndDate(employeeId, reportDate, roleContext || 'Employee');
  } catch {
    return { success: false, error: "An unexpected error occurred" };
  }
}

export async function updateEODAction(formData: FormData) {
  try {
    const deviceCheck = isMobileSubmissionDevice(await headers());
    if (deviceCheck.blocked || formData.get('client_is_mobile_hardware') === '1') {
      return { success: false, error: MOBILE_EOD_BLOCK_ERROR };
    }
    
    let officeHours = Number(formData.get('office_hours'));
    const workedHours = formData.get('worked_hours');
    if (typeof workedHours === 'string' && workedHours.trim()) {
      const parsedMins = parseHHMM(workedHours);
      if (parsedMins !== null) {
        officeHours = minutesToCanonicalDecimalHours(parsedMins);
      }
    }

    const rawData = {
      employee_id: formData.get('employee_id') as string,
      report_date: formData.get('report_date') as string,
      tasks_accomplished: formData.get('tasks_accomplished') as string,
      office_hours: officeHours,
      location: formData.get('location') as "Office" | "Field" | "Work From Home",
      blockers: (formData.get('blockers') as string | null) ?? undefined,
      photo_url: (formData.get('photo_url') as string | null) ?? undefined,
      job_card_numbers: (formData.get('job_card_numbers') as string | null) ?? undefined,
      tomorrows_plan: (formData.get('tomorrows_plan') as string | null) ?? undefined,
      admin_note: (formData.get('admin_note') as string | null) ?? undefined,
      role_context: (formData.get('role_context') as 'Employee' | 'HR') || 'Employee',
    };

    const rl = await checkRateLimitDistributed(`eod-update:${rawData.employee_id}`, 20, 60 * 1000);
    if (!rl.success) {
      return { success: false, error: `Too many update attempts. Please wait ${rl.retryAfterSeconds || 5}s.` };
    }

    const validatedData = eodSubmitSchema.parse(rawData);

    const result = await updateEOD({ ...validatedData, admin_note: rawData.admin_note });

    if (result.success) {
      revalidatePath('/admin-eod');
      revalidatePath('/eod');
      return { success: true };
    } else {
      return { success: false, error: result.error };
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: (error.errors || error.issues || [])[0]?.message || "Validation failed" };
    }
    return { success: false, error: "An unexpected error occurred" };
  }
}





