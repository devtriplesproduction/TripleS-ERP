'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import {
  DEFAULT_ACCENT_ID,
  isValidAccentPreference,
  normalizeAccentPreference,
} from '@/lib/theme/accent-colors'

const accentPreferenceSchema = z
  .string()
  .trim()
  .min(1, 'Accent color is required')
  .max(32, 'Accent color is invalid')
  .refine((val) => isValidAccentPreference(val), {
    message: 'Invalid accent color. Select a preset or enter a valid #RRGGBB hex color.',
  })
  .transform((val) => normalizeAccentPreference(val))

export interface AccentPreferenceResult {
  success: boolean
  accentColor: string
  error?: string
}

/**
 * Returns the authenticated user's persisted accent color preference.
 * Falls back gracefully to `'default'` when unauthenticated, unset, or if
 * the preference table has not yet been migrated.
 */
export async function getUserAccentPreferenceAction(): Promise<string> {
  try {
    const user = await getCurrentUser()
    if (!user) return DEFAULT_ACCENT_ID

    const supabase = await createClient()
    const { data, error } = await supabase
      .from('user_ui_preferences')
      .select('accent_color')
      .eq('user_id', user.id)
      .maybeSingle()

    if (error || !data?.accent_color) {
      return DEFAULT_ACCENT_ID
    }

    return normalizeAccentPreference(data.accent_color)
  } catch {
    return DEFAULT_ACCENT_ID
  }
}

/**
 * Validates and persists the authenticated user's accent color preference.
 * Strictly accepts only `'default'`, known preset IDs, or `#RRGGBB` hex colors.
 */
export async function updateUserAccentPreferenceAction(
  accent: string
): Promise<AccentPreferenceResult> {
  const user = await getCurrentUser()
  if (!user) {
    return {
      success: false,
      accentColor: DEFAULT_ACCENT_ID,
      error: 'Authentication required to update appearance preferences.',
    }
  }

  const parsed = accentPreferenceSchema.safeParse(accent)
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message || 'Invalid accent color value.'
    return {
      success: false,
      accentColor: DEFAULT_ACCENT_ID,
      error: message,
    }
  }

  const normalized = parsed.data

  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from('user_ui_preferences')
      .upsert(
        {
          user_id: user.id,
          accent_color: normalized,
        },
        { onConflict: 'user_id' }
      )

    if (error) {
      console.error('[Preferences] Failed to save accent color:', error.message)
      return {
        success: false,
        accentColor: normalized,
        error: 'Could not save accent preference to your account.',
      }
    }

    revalidatePath('/settings')
    return {
      success: true,
      accentColor: normalized,
    }
  } catch (err) {
    console.error('[Preferences] Unexpected error saving accent color:', err)
    return {
      success: false,
      accentColor: normalized,
      error: 'An unexpected error occurred while saving your accent preference.',
    }
  }
}
