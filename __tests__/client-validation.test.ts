import { describe, it, expect } from 'vitest'
import {
  validateClientPhoneNumber,
  sanitizePhoneInput,
  getPhoneDigitBadge,
} from '@/lib/validations/client'

describe('Client Phone & WhatsApp Validation (2 Allowed Types)', () => {
  it('allows empty, null, or undefined values (optional fields)', () => {
    expect(validateClientPhoneNumber('')).toEqual({ valid: true })
    expect(validateClientPhoneNumber('   ')).toEqual({ valid: true })
    expect(validateClientPhoneNumber(null)).toEqual({ valid: true })
    expect(validateClientPhoneNumber(undefined)).toEqual({ valid: true })
  })

  it('accepts exact 10-digit number: 4512653225', () => {
    const res = validateClientPhoneNumber('4512653225')
    expect(res.valid).toBe(true)
    expect(res.digits).toBe('4512653225')
  })

  it('accepts +91 with 10 digits: +91 4512653225', () => {
    const res = validateClientPhoneNumber('+91 4512653225')
    expect(res.valid).toBe(true)
    expect(res.digits).toBe('914512653225')
  })

  it('accepts +91 without space: +914512653225', () => {
    const res = validateClientPhoneNumber('+914512653225')
    expect(res.valid).toBe(true)
    expect(res.digits).toBe('914512653225')
  })

  it('rejects numbers with fewer than 10 digits (e.g. 9 digits)', () => {
    const res = validateClientPhoneNumber('451265322')
    expect(res.valid).toBe(false)
    expect(res.message).toContain('must be exactly 10 digits')
  })

  it('rejects numbers with more than 10 digits (e.g. 11 digits)', () => {
    const res = validateClientPhoneNumber('45126532251')
    expect(res.valid).toBe(false)
    expect(res.message).toContain('must be exactly 10 digits')
  })

  it('rejects +91 with fewer than 10 digits', () => {
    const res = validateClientPhoneNumber('+91 451265322')
    expect(res.valid).toBe(false)
    expect(res.message).toContain('with +91 must have exactly 10 digits')
  })

  it('rejects non-+91 country codes (e.g. +1)', () => {
    const res = validateClientPhoneNumber('+1 4512653225')
    expect(res.valid).toBe(false)
    expect(res.message).toContain('must start with +91')
  })

  it('rejects alphabetic characters', () => {
    const res = validateClientPhoneNumber('451265322a')
    expect(res.valid).toBe(false)
  })
})

describe('Phone Input Sanitizer (sanitizePhoneInput)', () => {
  it('allows 10 digits without prefix: 4512653225', () => {
    expect(sanitizePhoneInput('4512653225')).toBe('4512653225')
  })

  it('caps 10 digits without prefix (rejects 11th digit)', () => {
    expect(sanitizePhoneInput('451265322599')).toBe('4512653225')
  })

  it('formats +91 with 10 digits: +91 4512653225', () => {
    expect(sanitizePhoneInput('+91 4512653225')).toBe('+91 4512653225')
  })

  it('auto-inserts space when typing after +91: +914512653225 -> +91 4512653225', () => {
    expect(sanitizePhoneInput('+914512653225')).toBe('+91 4512653225')
  })

  it('caps +91 to 10 digits after prefix', () => {
    expect(sanitizePhoneInput('+91 4512653225999')).toBe('+91 4512653225')
  })

  it('strips non-numeric characters', () => {
    expect(sanitizePhoneInput('abc4512653225xyz')).toBe('4512653225')
    expect(sanitizePhoneInput('+91 #4512653225')).toBe('+91 4512653225')
  })
})

describe('Phone Digit Badge (getPhoneDigitBadge)', () => {
  it('returns default placeholder when empty', () => {
    expect(getPhoneDigitBadge('')).toBe('10 digits or +91')
  })

  it('shows progress for pure 10 digits', () => {
    expect(getPhoneDigitBadge('4512')).toBe('4/10 digits')
    expect(getPhoneDigitBadge('4512653225')).toBe('10/10 digits')
  })

  it('shows progress for +91 prefix', () => {
    expect(getPhoneDigitBadge('+91 ')).toBe('+91 (0/10 digits)')
    expect(getPhoneDigitBadge('+91 4512')).toBe('+91 (4/10 digits)')
    expect(getPhoneDigitBadge('+91 4512653225')).toBe('+91 (10/10 digits)')
  })
})
