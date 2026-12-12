'use client'

import * as React from 'react'
import { toast } from 'sonner'
import { Palette, Check, RotateCcw, AlertTriangle, Sparkles, Save, LayoutDashboard } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { useAccentColor } from '@/components/theme/AccentColorProvider'
import { updateUserAccentPreferenceAction } from '@/lib/actions/preferences'
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT_ID,
  HEX_COLOR_REGEX,
  getContrastForeground,
  hexToRgba,
  isAccentPresetId,
  isExtremeAccentForMode,
  normalizeAccentPreference,
  resolveAccentHex,
} from '@/lib/theme/accent-colors'
import { cn } from '@/lib/utils'

interface AccentColorCardProps {
  /** Initial server-loaded accent preference for SSR/hydration stability */
  initialAccent?: string
}

export function AccentColorCard({ initialAccent }: AccentColorCardProps) {
  const { accent, isDark, setAccent, previewAccent } = useAccentColor()

  const startingAccent = normalizeAccentPreference(initialAccent ?? accent)
  const [selectedAccent, setSelectedAccent] = React.useState<string>(startingAccent)
  const [customHexInput, setCustomHexInput] = React.useState<string>(() =>
    HEX_COLOR_REGEX.test(startingAccent) ? startingAccent : '#2563EB'
  )
  const [hexError, setHexError] = React.useState<string | null>(null)
  const [isSaving, setIsSaving] = React.useState(false)
  const [previewToggle, setPreviewToggle] = React.useState(true)

  // Keep local selection aligned when context hydrates from server/other tabs
  React.useEffect(() => {
    const normalized = normalizeAccentPreference(accent)
    setSelectedAccent(normalized)
    if (HEX_COLOR_REGEX.test(normalized)) {
      setCustomHexInput(normalized)
    }
  }, [accent])

  // Clear temporary unsaved preview if user navigates away without saving
  React.useEffect(() => {
    return () => {
      previewAccent(null)
    }
  }, [previewAccent])

  const effectivePrimaryHex =
    resolveAccentHex(selectedAccent, isDark) ?? (isDark ? '#FFFFFF' : '#09090B')
  const effectiveForeground = getContrastForeground(effectivePrimaryHex)
  const isCustomActive = !isAccentPresetId(selectedAccent) && HEX_COLOR_REGEX.test(selectedAccent)
  const isDefaultActive = selectedAccent === DEFAULT_ACCENT_ID
  const showContrastWarning =
    !isDefaultActive && isExtremeAccentForMode(effectivePrimaryHex, isDark)

  const handleSelectPreset = (presetId: string) => {
    setHexError(null)
    setSelectedAccent(presetId)
    previewAccent(presetId)
  }

  const handleCustomHexChange = (raw: string) => {
    const trimmed = raw.trim()
    const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
    setCustomHexInput(withHash.toUpperCase())

    if (withHash === '#') {
      setHexError('Enter a 6-digit hex color like #2563EB')
      return
    }

    if (HEX_COLOR_REGEX.test(withHash)) {
      const upper = withHash.toUpperCase()
      setHexError(null)
      setSelectedAccent(upper)
      previewAccent(upper)
    } else {
      setHexError('Use strict #RRGGBB format (e.g., #2563EB)')
    }
  }

  const handleNativeColorPick = (value: string) => {
    const upper = value.toUpperCase()
    setHexError(null)
    setCustomHexInput(upper)
    setSelectedAccent(upper)
    previewAccent(upper)
  }

  const persistAccent = async (nextAccent: string, successMessage: string) => {
    const normalized = normalizeAccentPreference(nextAccent)
    setIsSaving(true)
    const previous = accent

    // Optimistic apply globally
    setAccent(normalized)

    try {
      const res = await updateUserAccentPreferenceAction(normalized)
      if (!res.success) {
        setAccent(previous)
        setSelectedAccent(previous)
        toast.error(res.error || 'Failed to save accent color')
        return
      }
      setAccent(res.accentColor)
      setSelectedAccent(res.accentColor)
      toast.success(successMessage)
    } catch {
      setAccent(previous)
      setSelectedAccent(previous)
      toast.error('Failed to save accent color')
    } finally {
      setIsSaving(false)
    }
  }

  const handleSave = () => {
    if (hexError) {
      toast.error(hexError)
      return
    }
    const message =
      selectedAccent === DEFAULT_ACCENT_ID
        ? 'Reset to default monochrome'
        : 'Accent color updated'
    void persistAccent(selectedAccent, message)
  }

  const handleReset = () => {
    setHexError(null)
    setSelectedAccent(DEFAULT_ACCENT_ID)
    void persistAccent(DEFAULT_ACCENT_ID, 'Reset to default monochrome')
  }

  const tintedBg = hexToRgba(effectivePrimaryHex, isDark ? 0.16 : 0.12) ?? undefined
  const tintedBorder = hexToRgba(effectivePrimaryHex, isDark ? 0.42 : 0.32) ?? undefined
  const focusRingShadow =
    hexToRgba(effectivePrimaryHex, isDark ? 0.4 : 0.28) ?? undefined

  const hasUnsavedChanges = selectedAccent !== normalizeAccentPreference(accent)

  return (
    <Card size="sm" className="shadow-sm border border-border/60">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-xl flex items-center gap-2">
              <Palette className="h-5 w-5 text-primary" />
              Appearance &amp; Accent Color
            </CardTitle>
            <CardDescription>
              Personalize buttons, active indicators, switches, focus rings, and highlights across Dark and Light modes.
            </CardDescription>
          </div>
          <Badge variant="outline" className="px-2.5 py-1 text-xs font-medium shrink-0">
            {isDefaultActive
              ? 'Monochrome'
              : isAccentPresetId(selectedAccent)
                ? ACCENT_PRESETS.find((p) => p.id === selectedAccent)?.label
                : `Custom ${selectedAccent}`}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Preset Color Swatches */}
        <div className="space-y-2.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Curated Presets
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {ACCENT_PRESETS.map((preset) => {
              const isSelected = selectedAccent === preset.id
              const dotColor = isDark ? preset.swatchDark : preset.swatchLight
              const checkColor = getContrastForeground(dotColor)

              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  aria-pressed={isSelected}
                  className={cn(
                    'group flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer min-w-0',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                    isSelected
                      ? 'border-primary bg-primary/10 ring-1 ring-primary/40'
                      : 'border-border/60 bg-muted/20 hover:bg-muted/40 hover:border-border'
                  )}
                >
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border/50 shadow-xs transition-transform group-hover:scale-105"
                    style={{ backgroundColor: dotColor }}
                  >
                    {isSelected && (
                      <Check
                        className="h-3.5 w-3.5 stroke-[3]"
                        style={{ color: checkColor }}
                      />
                    )}
                  </span>
                  <span className="truncate text-xs sm:text-sm font-medium text-foreground">
                    {preset.label}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Custom Hex Color Picker */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="custom-accent-hex-input"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Custom Hex Color
            </label>
            {showContrastWarning && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                Low surface contrast — button text auto-adjusted
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <div className="relative h-10 w-12 shrink-0 overflow-hidden rounded-lg border border-border/70 shadow-xs">
                <input
                  type="color"
                  aria-label="Pick custom accent color"
                  value={HEX_COLOR_REGEX.test(customHexInput) ? customHexInput : '#2563EB'}
                  onChange={(e) => handleNativeColorPick(e.target.value)}
                  className="absolute -inset-2 h-14 w-16 cursor-pointer border-0 bg-transparent p-0"
                />
              </div>
              <Input
                id="custom-accent-hex-input"
                type="text"
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                maxLength={7}
                value={customHexInput}
                onChange={(e) => handleCustomHexChange(e.target.value)}
                placeholder="#2563EB"
                aria-invalid={!!hexError}
                className={cn(
                  'h-10 font-mono text-sm uppercase tracking-wider',
                  isCustomActive && !hexError && 'border-primary ring-1 ring-primary/40'
                )}
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleReset}
                disabled={isSaving || (isDefaultActive && !hasUnsavedChanges)}
                className="h-10 flex-1 sm:flex-none"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset to Default
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSave}
                isLoading={isSaving}
                disabled={!!hexError || (!hasUnsavedChanges && !isCustomActive)}
                className="h-10 flex-1 sm:flex-none"
              >
                <Save className="h-3.5 w-3.5" />
                Save Accent
              </Button>
            </div>
          </div>

          {hexError && (
            <p className="text-xs text-destructive font-medium" role="alert">
              {hexError}
            </p>
          )}
        </div>

        {/* Live Mini Preview Strip */}
        <div className="rounded-xl border border-border/60 bg-muted/20 p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Live Preview
            </span>
            <span className="text-[11px] font-mono text-muted-foreground">
              {effectivePrimaryHex} • text {effectiveForeground}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Primary Button */}
            <button
              type="button"
              className="inline-flex h-9 items-center justify-center rounded-lg px-4 text-xs sm:text-sm font-medium shadow-xs transition-opacity hover:opacity-90"
              style={{
                backgroundColor: effectivePrimaryHex,
                color: effectiveForeground,
              }}
            >
              Save Changes
            </button>

            {/* Outline / Tinted Active Label */}
            <span
              className="inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium"
              style={{
                backgroundColor: tintedBg,
                borderColor: tintedBorder,
                color: isDefaultActive ? 'var(--foreground)' : effectivePrimaryHex,
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: effectivePrimaryHex }}
              />
              Active Label
            </span>

            {/* Toggle Switch */}
            <div className="inline-flex items-center gap-2 rounded-lg border border-border/50 bg-background/60 px-2.5 py-1.5">
              <Switch
                checked={previewToggle}
                onCheckedChange={setPreviewToggle}
                aria-label="Preview accent switch"
              />
              <span className="text-xs font-medium text-foreground">
                {previewToggle ? 'Enabled' : 'Disabled'}
              </span>
            </div>

            {/* Focus Input Ring Preview */}
            <div
              className="h-9 min-w-[140px] flex-1 sm:flex-none rounded-lg border bg-background px-3 flex items-center text-xs text-muted-foreground"
              style={{
                borderColor: effectivePrimaryHex,
                boxShadow: focusRingShadow ? `0 0 0 3px ${focusRingShadow}` : undefined,
              }}
            >
              Focused input...
            </div>

            {/* Active Nav Pill */}
            <div
              className="relative inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium text-foreground"
              style={{
                backgroundColor: tintedBg,
                borderColor: tintedBorder,
              }}
            >
              <span
                className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full"
                style={{ backgroundColor: effectivePrimaryHex }}
              />
              <LayoutDashboard
                className="h-3.5 w-3.5"
                style={{ color: isDefaultActive ? 'var(--foreground)' : effectivePrimaryHex }}
              />
              Dashboard
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
