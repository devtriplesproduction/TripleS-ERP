'use client'

import * as React from 'react'
import { CalendarClock, Palette, ShieldCheck, Smartphone } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  SETTINGS_TABS,
  type SettingsTabId,
  isValidSettingsTab,
  resolveInitialSettingsTab,
} from '@/lib/settings/tabs'

export { SETTINGS_TABS, type SettingsTabId, isValidSettingsTab, resolveInitialSettingsTab }

interface SettingsShellProps {
  initialTab?: SettingsTabId
  profileContent: React.ReactNode
  appsContent: React.ReactNode
  appearanceContent: React.ReactNode
  integrationsContent: React.ReactNode
}

export function SettingsShell({
  initialTab = 'profile',
  profileContent,
  appsContent,
  appearanceContent,
  integrationsContent,
}: SettingsShellProps) {
  const [activeTab, setActiveTab] = React.useState<SettingsTabId>(initialTab)

  React.useEffect(() => {
    setActiveTab(initialTab)
  }, [initialTab])

  React.useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const googleParam = params.get('google')
    const tabParam = params.get('tab')

    if (googleParam && googleParam.trim().length > 0) {
      setActiveTab('integrations')
    } else if (isValidSettingsTab(tabParam)) {
      setActiveTab(tabParam)
    }
  }, [])

  const handleTabChange = (nextValue: string) => {
    if (!isValidSettingsTab(nextValue)) return
    setActiveTab(nextValue)

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      if (nextValue === 'profile') {
        url.searchParams.delete('tab')
      } else {
        url.searchParams.set('tab', nextValue)
      }
      const nextPath = `${url.pathname}${url.search}${url.hash}`
      window.history.replaceState(null, '', nextPath)
    }
  }

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-5 min-w-0">
      <TabsList
        aria-label="Settings sections"
        className="w-full sm:w-fit justify-start overflow-x-auto no-scrollbar p-1 h-auto min-h-10 rounded-xl border border-border/60 bg-muted/30"
      >
        <TabsTrigger
          value="profile"
          className="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium shrink-0 gap-1.5 data-active:bg-background data-active:text-foreground data-active:shadow-xs data-active:border-border/60"
        >
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Profile &amp; Security</span>
        </TabsTrigger>
        <TabsTrigger
          value="apps"
          className="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium shrink-0 gap-1.5 data-active:bg-background data-active:text-foreground data-active:shadow-xs data-active:border-border/60"
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          <span>Apps &amp; Downloads</span>
        </TabsTrigger>
        <TabsTrigger
          value="appearance"
          className="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium shrink-0 gap-1.5 data-active:bg-background data-active:text-foreground data-active:shadow-xs data-active:border-border/60"
        >
          <Palette className="h-4 w-4 shrink-0" />
          <span>Appearance</span>
        </TabsTrigger>
        <TabsTrigger
          value="integrations"
          className="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium shrink-0 gap-1.5 data-active:bg-background data-active:text-foreground data-active:shadow-xs data-active:border-border/60"
        >
          <CalendarClock className="h-4 w-4 shrink-0" />
          <span>Integrations</span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="profile" className="mt-0">
        {profileContent}
      </TabsContent>

      <TabsContent value="apps" className="mt-0">
        {appsContent}
      </TabsContent>

      <TabsContent value="appearance" className="mt-0">
        {appearanceContent}
      </TabsContent>

      <TabsContent value="integrations" className="mt-0">
        {integrationsContent}
      </TabsContent>
    </Tabs>
  )
}
