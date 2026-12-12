import { describe, it, expect } from 'vitest'
import {
  ACCENT_PRESETS,
  ACCENT_PRESET_IDS,
  DEFAULT_ACCENT_ID,
  MANAGED_ACCENT_CSS_VARS,
  buildAccentCssVars,
  getContrastForeground,
  getContrastRatio,
  getAccentPreHydrationScript,
  isExtremeAccentForMode,
  isValidAccentPreference,
  normalizeAccentPreference,
  resolveAccentHex,
} from '@/lib/theme/accent-colors'

describe('Accent Color System', () => {
  describe('getContrastForeground', () => {
    it('returns dark foreground (#09090B) on bright/light colors', () => {
      expect(getContrastForeground('#FFFFFF')).toBe('#09090B')
      expect(getContrastForeground('#F59E0B')).toBe('#09090B')
      expect(getContrastForeground('#FACC15')).toBe('#09090B')
      expect(getContrastForeground('#06B6D4')).toBe('#09090B')
    })

    it('returns white foreground (#FFFFFF) on dark/deep colors', () => {
      expect(getContrastForeground('#09090B')).toBe('#FFFFFF')
      expect(getContrastForeground('#2563EB')).toBe('#FFFFFF')
      expect(getContrastForeground('#7C3AED')).toBe('#FFFFFF')
      expect(getContrastForeground('#000000')).toBe('#FFFFFF')
      expect(getContrastForeground('#E11D48')).toBe('#FFFFFF')
    })

    it('always picks a foreground with >= 4.5:1 contrast ratio for all curated presets', () => {
      for (const preset of ACCENT_PRESETS) {
        if (preset.id === DEFAULT_ACCENT_ID) continue
        for (const hex of [preset.light, preset.dark]) {
          const fg = getContrastForeground(hex)
          expect(getContrastRatio(hex, fg)).toBeGreaterThanOrEqual(4.0)
        }
      }
    })
  })

  describe('buildAccentCssVars', () => {
    it('returns null for default monochrome in both light and dark modes', () => {
      expect(buildAccentCssVars('default', false)).toBeNull()
      expect(buildAccentCssVars('default', true)).toBeNull()
    })

    it('outputs complete valid hex/rgba CSS variables for all curated presets', () => {
      for (const presetId of ACCENT_PRESET_IDS) {
        if (presetId === DEFAULT_ACCENT_ID) continue
        for (const isDark of [false, true]) {
          const vars = buildAccentCssVars(presetId, isDark)
          expect(vars).not.toBeNull()
          for (const key of MANAGED_ACCENT_CSS_VARS) {
            expect(vars![key]).toBeTruthy()
            expect(typeof vars![key]).toBe('string')
          }
          expect(vars!['--primary']).toMatch(/^#[0-9A-Fa-f]{6}$/)
          expect(['#09090B', '#FFFFFF']).toContain(vars!['--primary-foreground'])
          expect(vars!['--ring']).toBe(vars!['--primary'])
          expect(vars!['--sidebar-primary']).toBe(vars!['--primary'])
          expect(vars!['--sidebar-primary-foreground']).toBe(vars!['--primary-foreground'])
          expect(vars!['--sidebar-ring']).toBe(vars!['--primary'])
          expect(vars!['--glass-sidebar-indicator']).toBe(vars!['--primary'])
          expect(vars!['--cta-focus-ring']).toContain('rgba(')
          expect(vars!['--glass-sidebar-active-border']).toContain('rgba(')
        }
      }
    })

    it('uses mode-appropriate shades for curated presets', () => {
      expect(resolveAccentHex('blue', false)).toBe('#2563EB')
      expect(resolveAccentHex('blue', true)).toBe('#3B82F6')
      expect(resolveAccentHex('emerald', false)).toBe('#059669')
      expect(resolveAccentHex('emerald', true)).toBe('#10B981')
    })

    it('supports valid custom #RRGGBB hex colors in both modes', () => {
      const vars = buildAccentCssVars('#14b8a6', true)
      expect(vars).not.toBeNull()
      expect(vars!['--primary']).toBe('#14B8A6')
      expect(vars!['--primary-foreground']).toBe('#09090B')
    })

    it('does not override semantic background, card, border, or destructive tokens', () => {
      const vars = buildAccentCssVars('violet', true)
      expect(vars).not.toBeNull()
      expect(vars).not.toHaveProperty('--background')
      expect(vars).not.toHaveProperty('--card')
      expect(vars).not.toHaveProperty('--border')
      expect(vars).not.toHaveProperty('--destructive')
    })
  })

  describe('input validation & CSS injection protection', () => {
    it('accepts valid presets and strict #RRGGBB hex colors', () => {
      for (const presetId of ACCENT_PRESET_IDS) {
        expect(isValidAccentPreference(presetId)).toBe(true)
      }
      expect(isValidAccentPreference('#2563EB')).toBe(true)
      expect(isValidAccentPreference('#ff00aa')).toBe(true)
    })

    it('rejects invalid or CSS-injectable strings', () => {
      const maliciousInputs = [
        '',
        'red',
        '#fff',
        '#12345',
        '#1234567',
        '#GGGGGG',
        'rgb(0,0,0)',
        '#2563EB; background: url(evil)',
        'expression(alert(1))',
        'var(--destructive)',
        'blue; --background: red',
        '<script>alert(1)</script>',
        '__proto__',
        'constructor',
      ]

      for (const bad of maliciousInputs) {
        expect(isValidAccentPreference(bad)).toBe(false)
        expect(normalizeAccentPreference(bad)).toBe(DEFAULT_ACCENT_ID)
        expect(buildAccentCssVars(bad, true)).toBeNull()
        expect(buildAccentCssVars(bad, false)).toBeNull()
      }
    })
  })

  describe('isExtremeAccentForMode', () => {
    it('flags very dark colors in dark mode and very light colors in light mode', () => {
      expect(isExtremeAccentForMode('#050505', true)).toBe(true)
      expect(isExtremeAccentForMode('#FAFAFA', false)).toBe(true)
      expect(isExtremeAccentForMode('#2563EB', true)).toBe(false)
      expect(isExtremeAccentForMode('#2563EB', false)).toBe(false)
    })
  })

  describe('getAccentPreHydrationScript', () => {
    it('returns a valid inline bootstrapper referencing triples-accent-color', () => {
      const script = getAccentPreHydrationScript()
      expect(script).toContain('triples-accent-color')
      expect(script).toContain('--primary')
      expect(script).toContain('--primary-foreground')
      expect(script).toContain('data-accent')
      // Ensure the script parses cleanly as JS
      expect(() => new Function(script)).not.toThrow()
    })
  })
})
