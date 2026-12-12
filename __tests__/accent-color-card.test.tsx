import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AccentColorCard } from '@/components/settings/AccentColorCard'
import { ACCENT_PRESETS } from '@/lib/theme/accent-colors'

vi.mock('@/lib/actions/preferences', () => ({
  updateUserAccentPreferenceAction: vi.fn().mockResolvedValue({
    success: true,
    accentColor: 'blue',
  }),
  getUserAccentPreferenceAction: vi.fn().mockResolvedValue('default'),
}))

describe('AccentColorCard', () => {
  it('renders heading, all curated presets, custom hex picker, and live preview strip', () => {
    const html = renderToStaticMarkup(React.createElement(AccentColorCard, { initialAccent: 'blue' }))

    expect(html).toContain('Appearance &amp; Accent Color')
    expect(html).toContain('Curated Presets')

    for (const preset of ACCENT_PRESETS) {
      expect(html).toContain(preset.label)
    }

    // Custom Hex Picker
    expect(html).toContain('Custom Hex Color')
    expect(html).toContain('type="color"')
    expect(html).toContain('custom-accent-hex-input')

    // Live preview strip elements
    expect(html).toContain('Live Preview')
    expect(html).toContain('Save Changes')
    expect(html).toContain('Active Label')
    expect(html).toContain('Enabled')
    expect(html).toContain('Dashboard')

    // Actions
    expect(html).toContain('Reset to Default')
    expect(html).toContain('Save Accent')
  })

  it('displays custom hex badge when initialized with a custom hex color', () => {
    const html = renderToStaticMarkup(React.createElement(AccentColorCard, { initialAccent: '#14B8A6' }))
    expect(html).toContain('Custom #14B8A6')
    expect(html).toContain('#14B8A6')
  })
})
