'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  Apple,
  Check,
  CheckCircle2,
  Copy,
  Download,
  PlusSquare,
  Share,
  Smartphone,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'
import {
  detectMobileOS,
  getConfiguredAndroidApkUrl,
  getDeferredInstallPrompt,
  initPwaInstallCapture,
  isIosSafariUserAgent,
  isStandaloneMode,
  subscribeDeferredInstallPrompt,
  triggerDeferredInstallPrompt,
} from '@/lib/pwa/install'

type GuidePlatform = 'android' | 'ios' | null

interface MobileOption {
  id: 'android' | 'ios'
  label: string
  subtitle: string
  icon: typeof Smartphone
  href?: string | null
  filename?: string
}

const emptySubscribe = () => () => {}

export function MobileAppDownloadButtons() {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
  const deferredPrompt = useSyncExternalStore(
    subscribeDeferredInstallPrompt,
    getDeferredInstallPrompt,
    () => null
  )
  const [installedNow, setInstalledNow] = useState(false)
  const [guideOpen, setGuideOpen] = useState<GuidePlatform>(null)
  const [copied, setCopied] = useState(false)

  const apkUrl = getConfiguredAndroidApkUrl()
  const detectedOS = isClient
    ? detectMobileOS(window.navigator.userAgent, window.navigator.maxTouchPoints || 0)
    : null
  const isIosSafari = isClient
    ? isIosSafariUserAgent(window.navigator.userAgent, window.navigator.maxTouchPoints || 0)
    : false
  const isStandalone = installedNow || (isClient ? isStandaloneMode(window) : false)
  const hasDeferredPrompt = deferredPrompt !== null

  useEffect(() => {
    if (typeof window === 'undefined') return

    initPwaInstallCapture()

    const handleAppInstalled = () => {
      setInstalledNow(true)
      setGuideOpen(null)
    }

    window.addEventListener('appinstalled', handleAppInstalled)
    return () => {
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  const options: MobileOption[] = [
    {
      id: 'android',
      label: 'Download for Android (.apk)',
      subtitle: 'Android Installer (.apk) • 1.2 MB',
      icon: Smartphone,
      href: apkUrl,
      filename: 'TripleS_ERP.apk',
    },
    {
      id: 'ios',
      label: 'Download for iOS (iPhone / iPad)',
      subtitle: 'iPhone & iPad • Safari Web App',
      icon: Apple,
    },
  ]

  const handleOptionClick = async (optionId: 'android' | 'ios') => {
    if (isStandalone) {
      toast.info('TripleS ERP is already installed on this device.')
      return
    }

    if (optionId === 'android') {
      if (hasDeferredPrompt) {
        const outcome = await triggerDeferredInstallPrompt()
        if (outcome === 'accepted') {
          toast.success('Installing TripleS ERP app...')
          return
        }
        if (outcome === 'dismissed') {
          return
        }
      }
      setGuideOpen('android')
      return
    }

    setGuideOpen('ios')
  }

  const handleCopyUrl = async () => {
    if (typeof window === 'undefined') return
    const appUrl = `${window.location.origin}/dashboard`
    try {
      await navigator.clipboard.writeText(appUrl)
      setCopied(true)
      toast.success('ERP link copied! Open it in your mobile browser.')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Unable to copy link automatically.')
    }
  }

  return (
    <>
      <div className="space-y-2.5">
        {options.map((option) => {
          const Icon = option.icon
          const isCurrentOS = detectedOS === option.id
          const isOtherOS = detectedOS !== null && detectedOS !== option.id
          const showInstalled = isStandalone && (isCurrentOS || detectedOS === null)

          const cardClassName = `w-full text-left flex items-center justify-between p-3 rounded-lg border transition-all group cursor-pointer ${
            isCurrentOS
              ? 'border-primary/50 bg-primary/10 hover:bg-primary/15 ring-1 ring-primary/20'
              : isOtherOS
                ? 'border-border/60 bg-muted/20 hover:bg-primary/5 hover:border-primary/30'
                : 'border-primary/30 bg-primary/5 hover:bg-primary/10'
          }`

          const innerContent = (
            <>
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
                    {showInstalled && (
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 font-medium text-emerald-400 border-emerald-500/40">
                        Installed
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">
                    {option.subtitle}
                  </p>
                </div>
              </div>
              {showInstalled ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 ml-2" />
              ) : (
                <Download className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0 ml-2" />
              )}
            </>
          )

          if (option.href && !isStandalone) {
            return (
              <a
                key={option.id}
                href={option.href}
                download={option.filename}
                className={cardClassName}
              >
                {innerContent}
              </a>
            )
          }

          return (
            <button
              key={option.id}
              type="button"
              onClick={() => handleOptionClick(option.id)}
              className={cardClassName}
            >
              {innerContent}
            </button>
          )
        })}
        <p className="text-[11px] text-muted-foreground/80 px-0.5 pt-0.5 leading-relaxed">
          Android: Open the downloaded <span className="font-medium text-foreground/80">.apk</span> file to install. iOS: Open in Safari → Share → Add to Home Screen.
        </p>
      </div>

      <Dialog open={guideOpen !== null} onOpenChange={(open) => !open && setGuideOpen(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {guideOpen === 'ios' ? (
                <Apple className="h-4 w-4 text-primary" />
              ) : (
                <Smartphone className="h-4 w-4 text-primary" />
              )}
              {guideOpen === 'ios'
                ? 'Install TripleS ERP on iPhone / iPad'
                : 'Install TripleS ERP on Android'}
            </DialogTitle>
            <DialogDescription>
              {guideOpen === 'ios'
                ? 'Apple requires installing web apps directly from Safari using Add to Home Screen.'
                : 'Install TripleS ERP directly to your Android home screen for full-screen mobile access.'}
            </DialogDescription>
          </DialogHeader>

          {guideOpen === 'ios' ? (
            <div className="space-y-3 text-xs sm:text-sm">
              {detectedOS === 'ios' && !isIosSafari && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-amber-200 text-xs">
                  You appear to be using Chrome or an in-app browser on iOS. Copy the link below and open it in <strong>Safari</strong> first.
                </div>
              )}
              <ol className="space-y-2.5 rounded-lg border border-border/60 bg-muted/20 p-3.5 text-foreground/90">
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-primary">1.</span>
                  <span>Open TripleS ERP in <strong>Safari</strong> on your iPhone or iPad.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-primary">2.</span>
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    Tap the <Share className="h-3.5 w-3.5 text-primary inline" /> <strong>Share</strong> icon in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-primary">3.</span>
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    Scroll down and tap <PlusSquare className="h-3.5 w-3.5 text-primary inline" /> <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                  </span>
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-3 text-xs sm:text-sm">
              <ol className="space-y-2.5 rounded-lg border border-border/60 bg-muted/20 p-3.5 text-foreground/90">
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-primary">1.</span>
                  <span>Open TripleS ERP in <strong>Google Chrome</strong> (or Edge) on your Android phone.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-primary">2.</span>
                  <span>Tap the <strong>⋮</strong> menu in the top-right corner of Chrome.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-primary">3.</span>
                  <span>Tap <strong>Install app</strong> (or <strong>Add to home screen</strong>) and confirm.</span>
                </li>
              </ol>
              <p className="text-[11px] text-muted-foreground">
                Note: Mobile install prompts require your live HTTPS ERP URL (not HTTP localhost).
              </p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={handleCopyUrl}>
              {copied ? (
                <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 mr-1.5" />
              )}
              {copied ? 'Link Copied' : 'Copy ERP Link'}
            </Button>
            <Button type="button" size="sm" onClick={() => setGuideOpen(null)}>
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
