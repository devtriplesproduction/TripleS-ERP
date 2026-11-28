/**
 * Client Phone & WhatsApp Number Validation & Normalization
 *
 * Supported formats (2 types):
 * 1. 10-digit mobile number: e.g. 4512653225
 * 2. +91 prefix with 10 digits: e.g. +91 4512653225 (or +914512653225)
 */

export interface PhoneValidationResult {
  valid: boolean
  message?: string
  digits?: string
  normalized?: string
}

export const INDIAN_PHONE_REGEX = /^(\+91\s?)?[6-9]\d{9}$/

/**
 * Validates a client contact or WhatsApp number strictly to:
 * - Exactly 10 digits starting with 6-9 (e.g. 9876543210)
 * - Or +91 followed by 10 digits starting with 6-9 (e.g. +91 9876543210)
 */
export function validateClientPhoneNumber(
  val: string | null | undefined,
  fieldLabel = 'Contact number'
): PhoneValidationResult {
  if (!val || !val.trim()) {
    return { valid: true } // Optional field
  }

  const trimmed = val.trim()
  if (!INDIAN_PHONE_REGEX.test(trimmed)) {
    return {
      valid: false,
      message: 'Enter a valid 10-digit number',
    }
  }

  const national = trimmed.replace(/^\+91\s?/, '')
  return {
    valid: true,
    digits: national,
    normalized: `+91 ${national}`,
  }
}

/**
 * Real-time input sanitizer for phone input fields (onChange & onPaste):
 * - Strips spaces, dashes, brackets and any non-digit characters (keeps leading '+')
 * - Drops leading +91, 91 or 0 when more than 10 digits remain
 * - Caps digits at 10 (anything beyond 10th digit is ignored)
 */
export function sanitizePhoneInput(val: string): string {
  const trimmed = val.trimStart()
  const hasPlusPrefix = /^\(?\s*\+/.test(trimmed)
  const hasPlus91Prefix = /^\(?\s*\+91/.test(trimmed)

  if (hasPlusPrefix) {
    const digitsOnly = trimmed.replace(/\D/g, '')
    if (!hasPlus91Prefix && digitsOnly.length <= 2) {
      return `+${digitsOnly}`
    }

    let national = digitsOnly
    if (hasPlus91Prefix && national.startsWith('91')) {
      national = national.slice(2)
    } else if (national.length > 10 && national.startsWith('91')) {
      national = national.slice(2)
    } else if (national.length > 10 && national.startsWith('0')) {
      national = national.slice(1)
    }
    national = national.slice(0, 10)

    if (national.length === 0) {
      return trimmed.includes(' ') ? '+91 ' : '+91'
    }
    return `+91 ${national}`
  }

  let digits = val.replace(/\D/g, '')
  if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2)
  } else if (digits.length > 10 && digits.startsWith('0')) {
    digits = digits.slice(1)
  }
  return digits.slice(0, 10)
}

/**
 * Helper to display live digit status in the form label:
 * Always shows "x/10 digits" based on digits only, excluding +91.
 */
export function getPhoneDigitBadge(val: string): string {
  if (!val) return '0/10 digits'

  const trimmed = val.trimStart()
  const withoutCountry = trimmed.startsWith('+91')
    ? trimmed.slice(3)
    : trimmed.startsWith('+')
      ? trimmed.slice(1)
      : trimmed
  const count = Math.min(10, withoutCountry.replace(/\D/g, '').length)
  return `${count}/10 digits`
}
