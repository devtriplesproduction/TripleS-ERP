/**
 * Centralized Accent Color System for TripleS-ERP.
 *
 * Provides curated presets tuned for TripleS-ERP's dark/light glass aesthetic,
 * strict custom hex validation, WCAG relative luminance contrast foreground
 * calculation, and derived CSS custom property generation.
 *
 * Security: Only known preset keys or strict `#RRGGBB` hex values are ever
 * accepted so arbitrary CSS strings can never be injected into document styles.
 */

export const ACCENT_STORAGE_KEY = 'triples-accent-color'
export const ACCENT_UPDATED_EVENT = 'erp-accent-updated'
export const DEFAULT_ACCENT_ID = 'default'

export const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/

export type AccentPresetId =
  | 'default'
  | 'blue'
  | 'emerald'
  | 'violet'
  | 'amber'
  | 'rose'
  | 'cyan'
  | 'indigo'

export interface AccentPreset {
  id: AccentPresetId
  label: string
  description: string
  light: string
  dark: string
  /** Representative swatch preview color shown in Settings */
  swatchLight: string
  swatchDark: string
}

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  {
    id: 'default',
    label: 'Monochrome',
    description: 'Default high-contrast black & white',
    light: '#09090B',
    dark: '#FFFFFF',
    swatchLight: '#09090B',
    swatchDark: '#FFFFFF',
  },
  {
    id: 'blue',
    label: 'Cobalt Blue',
    description: 'Crisp enterprise blue',
    light: '#2563EB',
    dark: '#3B82F6',
    swatchLight: '#2563EB',
    swatchDark: '#3B82F6',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    description: 'Balanced forest green',
    light: '#059669',
    dark: '#10B981',
    swatchLight: '#059669',
    swatchDark: '#10B981',
  },
  {
    id: 'violet',
    label: 'Violet',
    description: 'Modern royal purple',
    light: '#7C3AED',
    dark: '#8B5CF6',
    swatchLight: '#7C3AED',
    swatchDark: '#8B5CF6',
  },
  {
    id: 'amber',
    label: 'Amber',
    description: 'Warm energetic gold',
    light: '#D97706',
    dark: '#F59E0B',
    swatchLight: '#D97706',
    swatchDark: '#F59E0B',
  },
  {
    id: 'rose',
    label: 'Rose',
    description: 'Bold modern crimson',
    light: '#E11D48',
    dark: '#F43F5E',
    swatchLight: '#E11D48',
    swatchDark: '#F43F5E',
  },
  {
    id: 'cyan',
    label: 'Cyan',
    description: 'Sharp electric teal',
    light: '#0891B2',
    dark: '#06B6D4',
    swatchLight: '#0891B2',
    swatchDark: '#06B6D4',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    description: 'Deep twilight indigo',
    light: '#4F46E5',
    dark: '#6366F1',
    swatchLight: '#4F46E5',
    swatchDark: '#6366F1',
  },
] as const

export const ACCENT_PRESET_MAP: Readonly<Record<AccentPresetId, AccentPreset>> =
  ACCENT_PRESETS.reduce(
    (acc, preset) => {
      acc[preset.id] = preset
      return acc
    },
    {} as Record<AccentPresetId, AccentPreset>
  )

export const ACCENT_PRESET_IDS: readonly AccentPresetId[] = ACCENT_PRESETS.map((p) => p.id)

/**
 * List of CSS custom properties managed dynamically by the accent system.
 * Used both when applying overrides and when resetting cleanly to `default`.
 */
export const MANAGED_ACCENT_CSS_VARS = [
  '--primary',
  '--primary-foreground',
  '--ring',
  '--sidebar-primary',
  '--sidebar-primary-foreground',
  '--sidebar-ring',
  '--glass-sidebar-indicator',
  '--glass-sidebar-active-border',
  '--cta-focus-ring',
  '--cta-glow',
  '--cta-glow-hover',
  '--cta-glow-intro',
] as const

export type ManagedAccentCssVar = (typeof MANAGED_ACCENT_CSS_VARS)[number]

/**
 * Checks whether a value is a known accent preset ID.
 */
export function isAccentPresetId(value: unknown): value is AccentPresetId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ACCENT_PRESET_MAP, value)
}

/**
 * Checks whether a value is a strict 6-digit `#RRGGBB` hex color.
 */
export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_REGEX.test(value.trim())
}

/**
 * Checks whether a raw string is a valid accent preference
 * (`'default'`, a known preset key, or a strict `#RRGGBB` hex color).
 */
export function isValidAccentPreference(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (isAccentPresetId(trimmed)) return true
  return HEX_COLOR_REGEX.test(trimmed)
}

/**
 * Normalizes any untrusted input to a safe canonical accent preference.
 * Preset keys are lowercase; custom hex strings are uppercased (`#RRGGBB`).
 * Invalid values fall back to `'default'`.
 */
export function normalizeAccentPreference(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_ACCENT_ID
  const trimmed = value.trim()
  const lower = trimmed.toLowerCase()
  if (isAccentPresetId(lower)) return lower
  if (HEX_COLOR_REGEX.test(trimmed)) return trimmed.toUpperCase()
  return DEFAULT_ACCENT_ID
}

/**
 * Parses a valid `#RRGGBB` hex string into RGB channels (0..255).
 * Returns null if the input is not a valid 6-digit hex color.
 */
export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const trimmed = hex.trim()
  if (!HEX_COLOR_REGEX.test(trimmed)) return null
  const r = parseInt(trimmed.slice(1, 3), 16)
  const g = parseInt(trimmed.slice(3, 5), 16)
  const b = parseInt(trimmed.slice(5, 7), 16)
  return { r, g, b }
}

/**
 * Converts a valid `#RRGGBB` hex string to an `rgba(r, g, b, alpha)` CSS value.
 */
export function hexToRgba(hex: string, alpha: number): string | null {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  const clamped = Math.max(0, Math.min(1, alpha))
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamped})`
}

/**
 * Computes WCAG 2.1 relative luminance for a `#RRGGBB` hex color (range 0..1).
 */
export function getRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex)
  if (!rgb) return 0
  const toLinear = (channel: number) => {
    const s = channel / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  const r = toLinear(rgb.r)
  const g = toLinear(rgb.g)
  const b = toLinear(rgb.b)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * Computes WCAG 2.1 contrast ratio between two `#RRGGBB` hex colors (1..21).
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const lA = getRelativeLuminance(hexA)
  const lB = getRelativeLuminance(hexB)
  const lighter = Math.max(lA, lB)
  const darker = Math.min(lA, lB)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * Selects an accessible foreground color (`#09090B` dark text or `#FFFFFF` white text)
 * for any given `#RRGGBB` background accent color using WCAG contrast ratio comparison.
 */
export function getContrastForeground(hex: string): '#09090B' | '#FFFFFF' {
  if (!isValidHexColor(hex)) return '#FFFFFF'
  const darkText = '#09090B'
  const whiteText = '#FFFFFF'
  const contrastWithDark = getContrastRatio(hex, darkText)
  const contrastWithWhite = getContrastRatio(hex, whiteText)
  return contrastWithDark >= contrastWithWhite ? darkText : whiteText
}

/**
 * Returns true when a custom accent color has unusually low contrast against
 * the current mode's surface (`#FFFFFF` in light mode, `#0D0D0D` in dark mode).
 */
export function isExtremeAccentForMode(hex: string, isDark: boolean): boolean {
  if (!isValidHexColor(hex)) return false
  const surface = isDark ? '#0D0D0D' : '#FFFFFF'
  return getContrastRatio(hex, surface) < 2.2
}

/**
 * Resolves an accent preference into its concrete `#RRGGBB` accent hex for the
 * given color mode (`light` or `dark`). Returns `null` for `default` monochrome
 * or invalid inputs so existing `:root` / `.dark` tokens remain untouched.
 */
export function resolveAccentHex(preference: string, isDark: boolean): string | null {
  const normalized = normalizeAccentPreference(preference)
  if (normalized === DEFAULT_ACCENT_ID) return null
  if (isAccentPresetId(normalized)) {
    const preset = ACCENT_PRESET_MAP[normalized]
    return isDark ? preset.dark : preset.light
  }
  if (HEX_COLOR_REGEX.test(normalized)) {
    return normalized
  }
  return null
}

/**
 * Builds the exact CSS custom property overrides for a non-default accent color.
 * Returns `null` when `preference` is `'default'` (or invalid) so existing
 * `:root` and `.dark` monochrome tokens remain completely untouched.
 *
 * Intentionally leaves `--background`, `--card`, `--border`, `--destructive`,
 * and semantic status badge colors untouched.
 */
export function buildAccentCssVars(
  preference: string,
  isDark: boolean
): Record<ManagedAccentCssVar, string> | null {
  const primary = resolveAccentHex(preference, isDark)
  if (!primary) return null

  const foreground = getContrastForeground(primary)
  const focusRing = hexToRgba(primary, isDark ? 0.45 : 0.35)!
  const activeBorder = hexToRgba(primary, isDark ? 0.42 : 0.32)!
  const glow = hexToRgba(primary, isDark ? 0.28 : 0.22)!
  const glowRing = hexToRgba(primary, isDark ? 0.18 : 0.14)!
  const glowHover = hexToRgba(primary, isDark ? 0.36 : 0.3)!
  const glowIntro = hexToRgba(primary, isDark ? 0.16 : 0.12)!

  return {
    '--primary': primary,
    '--primary-foreground': foreground,
    '--ring': primary,
    '--sidebar-primary': primary,
    '--sidebar-primary-foreground': foreground,
    '--sidebar-ring': primary,
    '--glass-sidebar-indicator': primary,
    '--glass-sidebar-active-border': activeBorder,
    '--cta-focus-ring': focusRing,
    '--cta-glow': `0 4px 14px ${glow}, 0 0 0 1px ${glowRing}`,
    '--cta-glow-hover': `0 8px 24px ${glowHover}, 0 0 0 1px ${glowRing}`,
    '--cta-glow-intro': `0 0 0 5px ${glowIntro}, 0 6px 20px ${glow}`,
  }
}

/**
 * Applies or clears accent CSS custom properties on a target HTMLElement
 * (normally `document.documentElement`).
 */
export function applyAccentToElement(
  el: HTMLElement,
  preference: string,
  isDark: boolean
): void {
  const normalized = normalizeAccentPreference(preference)
  const vars = buildAccentCssVars(normalized, isDark)

  if (!vars) {
    el.removeAttribute('data-accent')
    for (const key of MANAGED_ACCENT_CSS_VARS) {
      el.style.removeProperty(key)
    }
    return
  }

  el.setAttribute('data-accent', normalized)
  for (const [key, value] of Object.entries(vars)) {
    el.style.setProperty(key, value)
  }
}

/**
 * Generates a self-contained, CSP-safe inline script executed in `<head>`
 * before React hydration to prevent any monochrome flash on page reload.
 */
export function getAccentPreHydrationScript(): string {
  const presetsJson = JSON.stringify(
    ACCENT_PRESETS.reduce<Record<string, { light: string; dark: string }>>((acc, p) => {
      if (p.id !== DEFAULT_ACCENT_ID) {
        acc[p.id] = { light: p.light, dark: p.dark }
      }
      return acc
    }, {})
  )

  return `(function(){try{var k=${JSON.stringify(ACCENT_STORAGE_KEY)};var raw=localStorage.getItem(k);if(!raw)return;var v=raw.trim();var l=v.toLowerCase();var p=${presetsJson};var hexRe=/^#[0-9A-Fa-f]{6}$/;var el=document.documentElement;var isDark=el.classList.contains('dark');if(!isDark&&!el.classList.contains('light')){var t=localStorage.getItem('theme');isDark=t==='dark'||((!t||t==='system')&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);}if(l==='default')return;var primary=p[l]?(isDark?p[l].dark:p[l].light):(hexRe.test(v)?v.toUpperCase():null);if(!primary)return;var r=parseInt(primary.slice(1,3),16);var g=parseInt(primary.slice(3,5),16);var b=parseInt(primary.slice(5,7),16);var lin=function(c){var s=c/255;return s<=0.03928?s/12.92:Math.pow((s+0.055)/1.055,2.4);};var lum=0.2126*lin(r)+0.7152*lin(g)+0.0722*lin(b);var cDark=(Math.max(lum,0.0027)+0.05)/(Math.min(lum,0.0027)+0.05);var cWhite=(1.05)/(lum+0.05);var fg=cDark>=cWhite?'#09090B':'#FFFFFF';var rgba=function(a){return 'rgba('+r+','+g+','+b+','+a+')';};el.setAttribute('data-accent',p[l]?l:primary);el.style.setProperty('--primary',primary);el.style.setProperty('--primary-foreground',fg);el.style.setProperty('--ring',primary);el.style.setProperty('--sidebar-primary',primary);el.style.setProperty('--sidebar-primary-foreground',fg);el.style.setProperty('--sidebar-ring',primary);el.style.setProperty('--glass-sidebar-indicator',primary);el.style.setProperty('--glass-sidebar-active-border',rgba(isDark?0.42:0.32));el.style.setProperty('--cta-focus-ring',rgba(isDark?0.45:0.35));el.style.setProperty('--cta-glow','0 4px 14px '+rgba(isDark?0.28:0.22)+', 0 0 0 1px '+rgba(isDark?0.18:0.14));el.style.setProperty('--cta-glow-hover','0 8px 24px '+rgba(isDark?0.36:0.3)+', 0 0 0 1px '+rgba(isDark?0.18:0.14));el.style.setProperty('--cta-glow-intro','0 0 0 5px '+rgba(isDark?0.16:0.12)+', 0 6px 20px '+rgba(isDark?0.28:0.22));}catch(e){}})();`
}
