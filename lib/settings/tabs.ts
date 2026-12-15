export type SettingsTabId = 'profile' | 'apps' | 'appearance' | 'integrations'

export const SETTINGS_TABS: ReadonlyArray<{
  id: SettingsTabId
  label: string
}> = [
  { id: 'profile', label: 'Profile & Security' },
  { id: 'apps', label: 'Apps & Downloads' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'integrations', label: 'Integrations' },
]

export function isValidSettingsTab(value: string | null | undefined): value is SettingsTabId {
  return (
    value === 'profile' ||
    value === 'apps' ||
    value === 'appearance' ||
    value === 'integrations'
  )
}

export function resolveInitialSettingsTab(
  tab?: string | null,
  google?: string | null
): SettingsTabId {
  if (google && google.trim().length > 0) {
    return 'integrations'
  }
  if (isValidSettingsTab(tab)) {
    return tab
  }
  return 'profile'
}
