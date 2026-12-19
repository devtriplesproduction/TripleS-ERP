'use client'

import React, { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import type { AuthUser } from '@/lib/auth'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { OnkiIcon } from './OnkiIcon'

const ErpAssistantDrawer = dynamic(
  () => import('./ErpAssistantDrawer').then((mod) => mod.ErpAssistantDrawer),
  { ssr: false }
)

interface ErpAssistantFloatingLauncherProps {
  user: AuthUser
}

export function ErpAssistantFloatingLauncher({ user }: ErpAssistantFloatingLauncherProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [hasOpened, setHasOpened] = useState(false)

  const openDrawer = () => {
    setHasOpened(true)
    setIsOpen(true)
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setHasOpened(true)
        setIsOpen((prev) => !prev)
        return
      }
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  return (
    <>
      {!isOpen && (
        <div className="fixed bottom-5 right-5 bottom-[calc(73px+env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] md:bottom-[max(1.25rem,env(safe-area-inset-bottom))] md:right-[max(1.25rem,env(safe-area-inset-right))] z-40">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={openDrawer}
                  aria-label="Open Onki AI"
                  aria-expanded={isOpen}
                  className="inline-flex items-center justify-center rounded-full h-12 w-12 md:h-11 md:w-auto md:px-4 gap-2 bg-card/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-border/80 text-foreground shadow-lg hover:shadow-xl hover:bg-accent/90 hover:-translate-y-0.5 transition-all active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                />
              }
            >
              <OnkiIcon className="h-4 w-4 shrink-0" />
              <span className="hidden md:inline text-xs font-semibold tracking-tight">Onki AI</span>
            </TooltipTrigger>
            <TooltipContent side="left">Onki AI (Ctrl+Shift+K)</TooltipContent>
          </Tooltip>
        </div>
      )}

      {hasOpened && (
        <ErpAssistantDrawer
          user={user}
          open={isOpen}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  )
}
