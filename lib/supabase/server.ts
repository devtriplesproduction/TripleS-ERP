import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

let cachedAdminClient: { key: string; client: SupabaseClient } | null = null

function sanitizeEnv(value: string | undefined): string {
  if (!value) return ''
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

export async function createClient() {
  const cookieStore = await cookies()
  const url =
    sanitizeEnv(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL) ||
    'https://placeholder.supabase.co'
  const anonKey =
    sanitizeEnv(
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        process.env.SUPABASE_ANON_KEY ||
        process.env.SUPABASE_KEY
    ) || 'placeholder'

  return createServerClient(
    url,
    anonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  )
}

export async function createAdminClient() {
  const rawUrl = sanitizeEnv(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)
  const rawServiceKey = sanitizeEnv(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SERVICE_KEY ||
      process.env.SUPABASE_SECRET_KEY
  )

  const isProdOrServerless = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production')
  if (
    isProdOrServerless &&
    (!rawUrl || !rawServiceKey || rawUrl === 'https://placeholder.supabase.co' || rawServiceKey === 'placeholder')
  ) {
    console.error(
      '[Supabase] CRITICAL: Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in production environment. Admin DB operations cannot run.'
    )
    throw new Error(
      'Server configuration error: SUPABASE_SERVICE_ROLE_KEY is missing or invalid.'
    )
  }

  const url = rawUrl || 'https://placeholder.supabase.co'
  const serviceKey = rawServiceKey || 'placeholder'
  const cacheKey = `${url}::${serviceKey}`

  if (cachedAdminClient && cachedAdminClient.key === cacheKey) {
    return cachedAdminClient.client
  }

  const client = createSupabaseClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })

  cachedAdminClient = { key: cacheKey, client }
  return client
}