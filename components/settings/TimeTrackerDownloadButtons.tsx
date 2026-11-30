'use client'

import { useEffect, useState } from 'react'
import { Download, Monitor, Apple } from 'lucide-react'
import { Badge } from '@/components/ui/badge'

type PlatformOS = 'windows' | 'macos' | null

interface DownloadOption {
  id: 'windows' | 'macos'
  label: string
  subtitle: string
  href: string
  filename: string
  icon: typeof Monitor
}

const DOWNLOAD_OPTIONS: DownloadOption[] = [
  {
    id: 'windows',
    label: 'Download for Windows (.exe)',
    subtitle: 'Windows 10/11 Installer • v1.0.2',
    href: 'https://github.com/devtriplesproduction/triples-time-tracker/releases/latest/download/TripleS-Time-Tracker-Setup-1.0.2.exe',
    filename: 'TripleS-Time-Tracker-Setup-1.0.2.exe',
    icon: Monitor,
  },
  {
    id: 'macos',
    label: 'Download for macOS (.dmg)',
    subtitle: 'Universal (Apple Silicon & Intel) • v1.0.2',
    href: 'https://github.com/devtriplesproduction/triples-time-tracker/releases/latest/download/TripleS-Time-Tracker-1.0.2-universal.dmg',
    filename: 'TripleS-Time-Tracker-1.0.2-universal.dmg',
    icon: Apple,
  },
]

function detectClientOS(): PlatformOS {
  if (typeof navigator === 'undefined') return null
  const ua = navigator.userAgent.toLowerCase()
  const platform = (navigator.platform || '').toLowerCase()

  if (platform.includes('mac') || (ua.includes('mac') && !ua.includes('iphone') && !ua.includes('ipad'))) {
    return 'macos'
  }
  if (platform.includes('win') || ua.includes('windows')) {
    return 'windows'
  }
  return null
}

export function TimeTrackerDownloadButtons() {
  const [detectedOS, setDetectedOS] = useState<PlatformOS>(null)

  useEffect(() => {
    setDetectedOS(detectClientOS())
  }, [])

  return (
    <div className="space-y-2.5">
      {DOWNLOAD_OPTIONS.map((option) => {
        const Icon = option.icon
        const isCurrentOS = detectedOS === option.id
        const isOtherOS = detectedOS !== null && detectedOS !== option.id

        return (
          <a
            key={option.id}
            href={option.href}
            download={option.filename}
            className={`flex items-center justify-between p-3 rounded-lg border transition-all group ${
              isCurrentOS
                ? 'border-primary/50 bg-primary/10 hover:bg-primary/15 ring-1 ring-primary/20'
                : isOtherOS
                  ? 'border-border/60 bg-muted/20 hover:bg-primary/5 hover:border-primary/30'
                  : 'border-primary/30 bg-primary/5 hover:bg-primary/10'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  isCurrentOS
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground'
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                    {option.label}
                  </p>
                  {isCurrentOS && (
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 font-medium">
                      Your OS
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground truncate">
                  {option.subtitle}
                </p>
              </div>
            </div>
            <Download className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0 ml-2" />
          </a>
        )
      })}
    </div>
  )
}
