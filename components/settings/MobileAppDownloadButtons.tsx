'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  Apple,
  Check,
  CheckCircle2,
  Copy,
  Download,
  HelpCircle,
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
  DEFAULT_ANDROID_APK_URL,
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
  const [copiedUrl, setCopiedUrl] = useState<'app' | 'apk' | null>(null)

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

  const isAndroidOS = detectedOS === 'android'
  const isIosOS = detectedOS === 'ios'

  const getCardClassName = (isCurrentOS: boolean, isOtherOS: boolean) =>
    `w-full text-left flex items-center justify-between p-3 rounded-lg border transition-all group cursor-pointer min-w-0 ${
      isCurrentOS
        ? 'border-primary/50 bg-primary/10 hover:bg-primary/15 ring-1 ring-primary/20'
        : isOtherOS
          ? 'border-border/60 bg-muted/20 hover:bg-primary/5 hover:border-primary/30'
          : 'border-primary/30 bg-primary/5 hover:bg-primary/10'
    }`

  const handleAndroidDownloadClick = () => {
    toast.info(
      'Downloading TripleS_ERP.apk (1.2 MB) — open the file from Notifications/Downloads and tap Install.'
    )
  }

  const handleInstallPwaClick = async () => {
    const outcome = await triggerDeferredInstallPrompt()
    if (outcome === 'accepted') {
      toast.success('Installing TripleS ERP web app...')
      setGuideOpen(null)
    }
  }

  const handleCopyAppUrl = async () => {
    if (typeof window === 'undefined') return
    const appUrl = `${window.location.origin}/dashboard`
    try {
      await navigator.clipboard.writeText(appUrl)
      setCopiedUrl('app')
      toast.success('ERP App link copied! Open it in Safari.')
      setTimeout(() => setCopiedUrl(null), 2000)
    } catch {
      toast.error('Unable to copy link automatically.')
    }
  }

  const handleCopyApkUrl = async () => {
    if (typeof window === 'undefined') return
    const directApkUrl = apkUrl.startsWith('http')
      ? apkUrl
      : `${window.location.origin}${DEFAULT_ANDROID_APK_URL}`
    try {
      await navigator.clipboard.writeText(directApkUrl)
      setCopiedUrl('apk')
      toast.success('Direct APK link copied! Open it in Android Chrome.')
      setTimeout(() => setCopiedUrl(null), 2000)
    } catch {
      toast.error('Unable to copy link automatically.')
    }
  }

  return (
    <>
      <div className="flex flex-col justify-between gap-3 h-full min-w-0">
        <div className="space-y-2.5 min-w-0">
          {/* Android Direct APK Download (always downloadable even in standalone mode) */}
          <a
            href={apkUrl}
            download="TripleS_ERP.apk"
            onClick={handleAndroidDownloadClick}
            className={getCardClassName(isAndroidOS, detectedOS !== null && !isAndroidOS)}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  isAndroidOS
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground'
                }`}
              >
                <Smartphone className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                    Download for Android (.apk)
                  </p>
                  {isAndroidOS && (
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 font-medium">
                      Your OS
                    </Badge>
                  )}
                  {isStandalone && (isAndroidOS || detectedOS === null) && (
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 h-4 font-medium text-emerald-700 dark:text-emerald-400 border-emerald-500/40"
                    >
                      Installed
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Android Installer (.apk) • 1.2 MB
                </p>
              </div>
            </div>
            {isStandalone && (isAndroidOS || detectedOS === null) ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0 ml-2" />
            ) : (
              <Download className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0 ml-2" />
            )}
          </a>

          {/* iOS Safari Add to Home Screen */}
          <button
            type="button"
            onClick={() => setGuideOpen('ios')}
            className={getCardClassName(isIosOS, detectedOS !== null && !isIosOS)}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  isIosOS
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground'
                }`}
              >
                <Apple className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                    Install for iOS (iPhone / iPad)
                  </p>
                  {isIosOS && (
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 font-medium">
                      Your OS
                    </Badge>
                  )}
                  {isStandalone && isIosOS && (
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 h-4 font-medium text-emerald-700 dark:text-emerald-400 border-emerald-500/40"
                    >
                      Installed
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Safari Web App • Add to Home Screen
                </p>
              </div>
            </div>
            {isStandalone && isIosOS ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0 ml-2" />
            ) : (
              <Share className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0 ml-2" />
            )}
          </button>
        </div>

        {/* Compact Utility Footer Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleCopyApkUrl}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              {copiedUrl === 'apk' ? (
                <Check className="h-3.5 w-3.5 mr-1 text-emerald-700 dark:text-emerald-400 shrink-0" />
              ) : (
                <Copy className="h-3.5 w-3.5 mr-1 shrink-0" />
              )}
              {copiedUrl === 'apk' ? 'APK Link Copied' : 'Copy APK Link'}
            </Button>

            {hasDeferredPrompt && !isStandalone && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleInstallPwaClick}
                className="h-7 px-2 text-xs"
              >
                Install Web App (Chrome)
              </Button>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setGuideOpen(isIosOS ? 'ios' : 'android')}
            className="h-7 px-2.5 text-xs"
          >
            <HelpCircle className="h-3.5 w-3.5 mr-1 shrink-0" />
            Install Guide
          </Button>
        </div>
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
                : 'Install TripleS ERP APK on Android'}
            </DialogTitle>
            <DialogDescription>
              {guideOpen === 'ios'
                ? 'Apple blocks .apk files on iOS and requires installing web apps from Safari.'
                : 'Follow these steps after downloading TripleS_ERP.apk on your Android device.'}
            </DialogDescription>
          </DialogHeader>

          {guideOpen === 'ios' ? (
            <div className="space-y-3 text-xs sm:text-sm">
              {detectedOS === 'ios' && !isIosSafari && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-amber-800 dark:text-amber-200 text-xs">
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
                  <span>Tap <strong>Open</strong> on the downloaded <code className="font-mono text-xs">TripleS_ERP.apk</code> from Notifications or your Files/Downloads app.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-primary">2.</span>
                  <span>Allow <strong>&ldquo;Install unknown apps&rdquo;</strong> for Chrome if prompted by Android.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-primary">3.</span>
                  <span>Tap <strong>Install</strong> and open <strong>TripleS ERP</strong> from your app drawer.</span>
                </li>
              </ol>
              {hasDeferredPrompt && !isStandalone && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleInstallPwaClick}
                  className="w-full"
                >
                  Install Web App Instead (No APK)
                </Button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {guideOpen === 'ios' ? (
              <Button type="button" variant="outline" size="sm" onClick={handleCopyAppUrl}>
                {copiedUrl === 'app' ? (
                  <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5 mr-1.5" />
                )}
                {copiedUrl === 'app' ? 'Link Copied' : 'Copy ERP App Link'}
              </Button>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={handleCopyApkUrl}>
                {copiedUrl === 'apk' ? (
                  <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5 mr-1.5" />
                )}
                {copiedUrl === 'apk' ? 'APK Link Copied' : 'Copy Direct APK Link'}
              </Button>
            )}
            <Button type="button" size="sm" onClick={() => setGuideOpen(null)}>
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
