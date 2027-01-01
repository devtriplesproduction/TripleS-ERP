'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { getCurrentUser } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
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

const ACCENT_CACHE_TTL_MS = 60 * 1000
const accentPrefCache = new Map<string, { value: string | null; expiresAt: number }>()

export interface AccentPreferenceResult {
  success: boolean
  accentColor: string
  persistedToDb?: boolean
  error?: string
}

/**
 * Returns the authenticated user's persisted accent color preference, or `null`
 * when no preference row exists yet (or the table has not been migrated), so
 * existing browser-local preferences are preserved until a DB value is saved.
 */
export async function getUserAccentPreferenceAction(userId?: string): Promise<string | null> {
  try {
    const resolvedUserId = userId ?? (await getCurrentUser())?.id
    if (!resolvedUserId) return null

    const cached = accentPrefCache.get(resolvedUserId)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value
    }

    const supabase = await createAdminClient()
    const { data, error } = await supabase
      .from('user_ui_preferences')
      .select('accent_color')
      .eq('user_id', resolvedUserId)
      .maybeSingle()

    if (error || !data?.accent_color) {
      accentPrefCache.set(resolvedUserId, { value: null, expiresAt: Date.now() + ACCENT_CACHE_TTL_MS })
      return null
    }

    const normalized = normalizeAccentPreference(data.accent_color)
    accentPrefCache.set(resolvedUserId, { value: normalized, expiresAt: Date.now() + ACCENT_CACHE_TTL_MS })
    return normalized
  } catch {
    return null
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
    const supabase = await createAdminClient()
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
      const isMissingTable =
        error.code === 'PGRST205' ||
        error.code === '42P01' ||
        error.message?.includes('Could not find the table')

      if (isMissingTable) {
        console.warn('[Preferences] user_ui_preferences table not migrated yet; saved locally only.')
        return {
          success: true,
          accentColor: normalized,
          persistedToDb: false,
        }
      }

      console.error('[Preferences] Failed to save accent color:', error.message)
      return {
        success: false,
        accentColor: normalized,
        error: 'Could not save accent preference to your account.',
      }
    }

    accentPrefCache.set(user.id, { value: normalized, expiresAt: Date.now() + ACCENT_CACHE_TTL_MS })
    revalidatePath('/settings')
    return {
      success: true,
      accentColor: normalized,
      persistedToDb: true,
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
