'use server'

import { z } from 'zod'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { getCurrentUser } from '@/lib/auth'
import { parseHHMM, minutesToCanonicalDecimalHours } from '@/lib/utils/time'
import { checkRateLimitDistributed } from '@/lib/utils/rate-limiter'
import { isMobileSubmissionDevice } from '@/lib/utils/device-parser'
import {
  cancelEodSwapRequest,
  getEligibleMissedEodDates,
  getEodSwapRequests,
  reviewEodSwapRequest,
  submitEodSwapRequest,
} from '@/lib/actions/eod-swap'
import type { EodSwapLocation, EodSwapStatus } from '@/types/eod-swap'

const MOBILE_SWAP_BLOCK_ERROR =
  'Missing EOD swap submission is disabled on mobile devices. Please use a desktop or laptop computer.'

const swapSubmitSchema = z
  .object({
    missed_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid missed date'),
    tasks_accomplished: z.string().trim().min(1, 'Tasks accomplished is required'),
    office_hours: z.number().gt(0, 'Worked hours must be greater than 0').max(24, 'Worked hours cannot exceed 24'),
    location: z.enum(['Office', 'Field', 'Work From Home']),
    blockers: z.string().trim().min(1, "Please specify blockers or type 'None'"),
    photo_url: z.string().optional(),
    job_card_numbers: z.string().optional(),
    tomorrows_plan: z.string().trim().min(1, "Tomorrow's plan is required"),
    swap_reason: z
      .string()
      .trim()
      .min(10, 'Please explain why the EOD was missed (minimum 10 characters)'),
    role_context: z.enum(['Employee', 'HR']).optional(),
  })
  .refine((data) => data.location !== 'Field' || Boolean(data.photo_url), {
    message: 'Field photo is required when location is Field',
    path: ['photo_url'],
  })

function revalidateSwapPaths() {
  try {
    revalidatePath('/eod')
    revalidatePath('/attendance')
    revalidatePath('/leave')
    revalidatePath('/payroll')
    revalidatePath('/dashboard')
  } catch {
    // Ignore outside request context
  }
}

export async function getEligibleMissedEodDatesAction() {
  return getEligibleMissedEodDates()
}

export async function getEodSwapRequestsAction(options?: {
  status?: EodSwapStatus | 'All'
  employeeId?: string
}) {
  return getEodSwapRequests(options)
}

export async function submitEodSwapRequestAction(formData: FormData) {
  try {
    const deviceCheck = isMobileSubmissionDevice(await headers())
    if (deviceCheck.blocked) {
      return { success: false, error: MOBILE_SWAP_BLOCK_ERROR }
    }

    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized: Authentication required' }
    }

    const rl = await checkRateLimitDistributed(`eod-swap-submit:${user.id}`, 10, 60 * 1000)
    if (!rl.success) {
      return {
        success: false,
        error: `Too many requests. Please wait ${rl.retryAfterSeconds || 5}s.`,
      }
    }

    let officeHours = Number(formData.get('office_hours'))
    const workedHoursStr = formData.get('worked_hours')
    if (typeof workedHoursStr === 'string' && workedHoursStr.trim()) {
      const parsedMins = parseHHMM(workedHoursStr)
      if (parsedMins !== null) {
        officeHours = minutesToCanonicalDecimalHours(parsedMins)
      } else {
        return { success: false, error: 'Enter worked hours in valid HH.MM format (e.g. 8.30).' }
      }
    }

    const raw = {
      missed_date: String(formData.get('missed_date') || ''),
      tasks_accomplished: String(formData.get('tasks_accomplished') || ''),
      office_hours: officeHours,
      location: (formData.get('location') as EodSwapLocation) || 'Office',
      blockers: String(formData.get('blockers') || ''),
      photo_url: (formData.get('photo_url') as string | null) || undefined,
      job_card_numbers: (formData.get('job_card_numbers') as string | null) || undefined,
      tomorrows_plan: String(formData.get('tomorrows_plan') || ''),
      swap_reason: String(formData.get('swap_reason') || ''),
      role_context: (formData.get('role_context') as 'Employee' | 'HR' | null) || undefined,
    }

    const validated = swapSubmitSchema.safeParse(raw)
    if (!validated.success) {
      return {
        success: false,
        error: validated.error.issues[0]?.message || 'Validation failed',
      }
    }

    const res = await submitEodSwapRequest(validated.data, user)
    if (res.success) {
      revalidateSwapPaths()
    }
    return res
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to submit EOD swap request.' }
  }
}

export async function cancelEodSwapRequestAction(requestId: string) {
  const res = await cancelEodSwapRequest(requestId)
  if (res.success) {
    revalidateSwapPaths()
  }
  return res
}

export async function reviewEodSwapRequestAction(payload: {
  requestId: string
  action: 'Approve' | 'Reject'
  reviewRemarks?: string
}) {
  const schema = z.object({
    requestId: z.string().uuid('Invalid swap request ID'),
    action: z.enum(['Approve', 'Reject']),
    reviewRemarks: z.string().optional(),
  })
  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid review request' }
  }

  const res = await reviewEodSwapRequest(parsed.data)
  if (res.success) {
    revalidateSwapPaths()
  }
  return res
}
