'use server';

import { cache } from 'react';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { revalidatePath, revalidateTag, unstable_cache } from 'next/cache';
import { invalidateNotificationCache } from '@/actions/notifications.actions';
import { guardServerAction } from '@/lib/auth';

export type ActionResponse = {
  success: boolean;
  data?: any;
  error?: string;
};

const getCachedHolidays = unstable_cache(
  async () => {
    const admin = await createAdminClient();
    const { data, error } = await admin
      .from('holidays')
      .select('id, date, name, is_optional, holiday_type, created_at')
      .order('date', { ascending: true });

    if (error) throw error;
    return data ?? [];
  },
  ['holidays-list'],
  { tags: ['holidays'], revalidate: 300 }
);

function safeRevalidateHolidaysTag() {
  try {
    revalidateTag('holidays', { expire: 0 });
  } catch {
    // Ignore outside Next.js request context (e.g. unit tests)
  }
}

const internalGetHolidaysAction = cache(async (): Promise<ActionResponse> => {
  try {
    try {
      const data = await getCachedHolidays();
      return { success: true, data };
    } catch {
      const supabase = await createClient();
      const { data, error } = await supabase
        .from('holidays')
        .select('id, date, name, is_optional, holiday_type, created_at')
        .order('date', { ascending: true });

      if (error) throw error;
      return { success: true, data };
    }
  } catch (err: any) {
    return { success: false, error: err.message };
  }
});

export async function getHolidaysAction(): Promise<ActionResponse> {
  return internalGetHolidaysAction();
}

export async function createHolidayAction(payload: {
  date: string;
  name: string;
  is_optional: boolean;
  holiday_type: 'PAID' | 'UNPAID';
}): Promise<ActionResponse> {
  try {
    await guardServerAction(['HR', 'Admin']);
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from('holidays')
      .insert({
        date: payload.date,
        name: payload.name,
        is_optional: payload.is_optional,
        holiday_type: 'PAID',
        created_by: user?.id || null,
      })
      .select()
      .single();

    if (error) throw error;
    
    await invalidateNotificationCache();
    safeRevalidateHolidaysTag();
    revalidatePath('/holidays');
    revalidatePath('/hr/holidays');
    revalidatePath('/admin-holiday');
    revalidatePath('/employee-holiday');
    revalidatePath('/', 'layout');
    return { success: true, data };
  } catch (err: any) {
    if (err.message?.includes('unique constraint')) {
      return { success: false, error: 'A holiday is already scheduled for this date. Please select a different date.' };
    }
    return { success: false, error: err.message };
  }
}

export async function deleteHolidayAction(id: string): Promise<ActionResponse> {
  try {
    await guardServerAction(['HR', 'Admin']);
    const supabase = await createClient();
    const { error } = await supabase
      .from('holidays')
      .delete()
      .eq('id', id);

    if (error) throw error;

    await invalidateNotificationCache();
    safeRevalidateHolidaysTag();
    revalidatePath('/holidays');
    revalidatePath('/hr/holidays');
    revalidatePath('/admin-holiday');
    revalidatePath('/employee-holiday');
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function updateHolidayAction(
  id: string,
  payload: {
    date: string;
    name: string;
    is_optional: boolean;
    holiday_type: 'PAID' | 'UNPAID';
  }
): Promise<ActionResponse> {
  try {
    await guardServerAction(['HR', 'Admin']);
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('holidays')
      .update({
        date: payload.date,
        name: payload.name,
        is_optional: payload.is_optional,
        holiday_type: 'PAID',
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    await invalidateNotificationCache();
    safeRevalidateHolidaysTag();
    revalidatePath('/holidays');
    revalidatePath('/hr/holidays');
    revalidatePath('/admin-holiday');
    revalidatePath('/employee-holiday');
    revalidatePath('/', 'layout');
    return { success: true, data };
  } catch (err: any) {
    if (err.message?.includes('unique constraint')) {
      return { success: false, error: 'A holiday is already scheduled for this date. Please select a different date.' };
    }
    return { success: false, error: err.message };
  }
}
