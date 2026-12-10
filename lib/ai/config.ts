/**
 * Server-only AI configuration helper for TripleS-ERP.
 * Reads GEMINI_API_KEY and GEMINI_MODEL strictly from server environment variables.
 */

export const DEFAULT_AI_MODEL_ID = 'gemini-3.5-flash-lite'

function cleanEnvValue(val: string | undefined): string | undefined {
  const cleaned = val?.trim().replace(/^["']|["']$/g, '').trim()
  return cleaned || undefined
}

export const AI_MODEL_ID: string =
  cleanEnvValue(process.env.GEMINI_MODEL) || DEFAULT_AI_MODEL_ID

export function getGeminiApiKey(): string | undefined {
  return (
    cleanEnvValue(process.env.GEMINI_API_KEY) ||
    cleanEnvValue(process.env.GOOGLE_GENERATIVE_AI_API_KEY)
  )
}

/**
 * Validates that server-side AI credentials are configured.
 * Returns a clean error message if GEMINI_API_KEY is missing, or null when ready.
 */
export function assertAiConfigured(): string | null {
  if (!getGeminiApiKey()) {
    return 'AI Assistant is not configured: GEMINI_API_KEY is missing on the server.'
  }
  return null
}

function extractErrorDetails(error: unknown): { status?: number; message: string } {
  if (!error) return { message: '' }
  if (typeof error === 'string') return { message: error }
  if (error instanceof Error) {
    const anyErr = error as any
    const status =
      typeof anyErr.statusCode === 'number'
        ? anyErr.statusCode
        : typeof anyErr.status === 'number'
          ? anyErr.status
          : undefined
    const bodyMsg =
      typeof anyErr.responseBody === 'string' ? anyErr.responseBody : ''
    const causeMsg =
      anyErr.cause instanceof Error ? anyErr.cause.message : ''
    return {
      status,
      message: [error.message, causeMsg, bodyMsg].filter(Boolean).join(' | '),
    }
  }
  return { message: String(error) }
}

/**
 * Maps provider/stream errors to safe, actionable user-facing messages
 * so `toUIMessageStreamResponse` does not mask them as "An error occurred.".
 */
export function formatStreamErrorMessage(error: unknown): string {
  const { status, message } = extractErrorDetails(error)
  const lower = message.toLowerCase()

  console.error('[API /api/chat] stream error:', {
    status,
    message: message.replace(/AIza[0-9A-Za-z_-]+/g, '[REDACTED_KEY]'),
  })

  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('429')
  ) {
    return 'AI quota/rate limit reached. Please wait a moment and try again.'
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return 'Gemini API key is invalid or unauthorized. Please check GEMINI_API_KEY in .env.local and restart the dev server.'
  }

  if (
    status === 404 ||
    lower.includes('not_found') ||
    lower.includes('is not found for api version') ||
    lower.includes('model not found') ||
    lower.includes('404')
  ) {
    return 'Configured Gemini model is unavailable. Try setting GEMINI_MODEL in .env.local.'
  }

  const sanitized = message
    .split('|')[0]
    .replace(/AIza[0-9A-Za-z_-]+/g, '[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)

  return sanitized || 'Unable to complete the response right now. Please try again.'
}
