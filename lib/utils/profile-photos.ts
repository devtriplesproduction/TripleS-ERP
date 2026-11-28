import { SupabaseClient } from '@supabase/supabase-js'

/**
 * Converts a relative employee storage path (e.g. 'profile-photos/xxx.jpg' or 'onboarding/yyy.png')
 * into a fully-qualified public URL pointing to the employee-documents bucket.
 */
export function getProfilePhotoUrl(photoPath: string | null | undefined): string | null {
  if (!photoPath) return null
  const trimmed = photoPath.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed
  }
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://sfjerymoxnolxblhelho.supabase.co').replace(/\/+$/, '')
  let cleanPath = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed
  if (cleanPath.startsWith('employee-documents/')) {
    cleanPath = cleanPath.replace(/^employee-documents\//, '')
  }
  return `${supabaseUrl}/storage/v1/object/public/employee-documents/${cleanPath}`
}

// In-memory cache for profile photos (60s TTL) to eliminate redundant database queries
interface PhotoCacheEntry {
  url: string | null
  expiresAt: number
}
const photoCache = new Map<string, PhotoCacheEntry>()
const PHOTO_CACHE_TTL_MS = 60 * 1000 // 60 seconds

export function invalidateProfilePhotoCache(employeeId?: string) {
  if (employeeId) {
    photoCache.delete(employeeId)
  } else {
    photoCache.clear()
  }
}

/**
 * Attaches profile photos from employee_onboarding to a list of profile objects.
 * Modifies the profile objects in place.
 */
export async function attachProfilePhotos(admin: SupabaseClient, profilesInput: any[]) {
  // PostgREST sometimes returns 1:1 relations as arrays, so we flatten first
  const profiles = profilesInput.flat(Infinity).filter(Boolean)
  const employeeIds = Array.from(new Set(profiles.map(p => p?.employee_id).filter(Boolean)))
  if (employeeIds.length === 0) return

  const now = Date.now()
  const missingIds: string[] = []

  // Check in-memory cache first
  for (const empId of employeeIds) {
    const cached = photoCache.get(empId)
    if (!cached || now > cached.expiresAt) {
      missingIds.push(empId)
    }
  }

  // Only query Supabase for uncached employee IDs
  if (missingIds.length > 0) {
    try {
      const { data } = await admin
        .from('employee_onboarding')
        .select('employee_id_number, profile_photo')
        .in('employee_id_number', missingIds)

      const fetchedMap = new Map<string, string | null>()
      if (data) {
        data.forEach((row: any) => {
          const url = getProfilePhotoUrl(row.profile_photo)
          fetchedMap.set(row.employee_id_number, url)
        })
      }

      // Populate cache for all missing IDs (even if null, to avoid re-querying)
      for (const empId of missingIds) {
        const url = fetchedMap.get(empId) || null
        photoCache.set(empId, { url, expiresAt: now + PHOTO_CACHE_TTL_MS })
      }
    } catch (err) {
      console.warn('[ProfilePhotos] Error fetching profile photos:', err)
    }
  }

  // Attach resolved URLs to profile objects
  profiles.forEach(p => {
    if (p && p.employee_id) {
      const cached = photoCache.get(p.employee_id)
      p.profile_photo = cached ? cached.url : null
    }
  })
}

