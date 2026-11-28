'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  X,
  ChevronLeft,
  ChevronRight,
  Monitor
} from 'lucide-react'
import type { ScreenshotItem } from '@/lib/actions/time-tracking'

interface ScreenshotLightboxModalProps {
  screenshots: ScreenshotItem[]
  initialIndex?: number
  employeeName?: string
  onClose: () => void
}

export function ScreenshotLightboxModal({
  screenshots,
  initialIndex = 0,
  onClose
}: ScreenshotLightboxModalProps) {
  const [currentIndex, setCurrentIndex] = useState<number>(initialIndex)
  const [zoomLevel, setZoomLevel] = useState<number>(1)
  const [imageError, setImageError] = useState<boolean>(false)

  // Ensure index remains in bounds
  const validIndex = Math.min(Math.max(0, currentIndex), Math.max(0, screenshots.length - 1))
  const current = screenshots[validIndex]

  // Reset zoom & error on index change
  useEffect(() => {
    setZoomLevel(1)
    setImageError(false)
  }, [validIndex])

  const handlePrev = useCallback(() => {
    setCurrentIndex(prev => (prev > 0 ? prev - 1 : screenshots.length - 1))
  }, [screenshots.length])

  const handleNext = useCallback(() => {
    setCurrentIndex(prev => (prev < screenshots.length - 1 ? prev + 1 : 0))
  }, [screenshots.length])

  const handleZoomIn = () => setZoomLevel(prev => Math.min(prev + 0.25, 3))
  const handleZoomOut = () => setZoomLevel(prev => Math.max(prev - 0.25, 0.5))
  const handleResetZoom = () => setZoomLevel(1)

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      } else if (e.key === 'ArrowLeft') {
        handlePrev()
      } else if (e.key === 'ArrowRight') {
        handleNext()
      } else if (e.key === '+' || e.key === '=') {
        handleZoomIn()
      } else if (e.key === '-') {
        handleZoomOut()
      } else if (e.key === '0') {
        handleResetZoom()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handlePrev, handleNext, onClose])

  // Prevent background scrolling while modal is open
  useEffect(() => {
    const origOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = origOverflow
    }
  }, [])

  if (!current) return null

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-background/95 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
    >
      {/* Floating Close Button */}
      <button
        onClick={onClose}
        className="absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-50 min-h-11 min-w-11 flex items-center justify-center p-2.5 rounded-full border border-border/80 bg-card/90 text-foreground hover:bg-muted hover:border-border transition-all shadow-lg backdrop-blur-sm cursor-pointer"
        title="Close Lightbox (Esc)"
        aria-label="Close Lightbox"
      >
        <X size={20} />
      </button>

      {/* Main Image Stage */}
      <div className="relative flex-1 flex items-center justify-center p-3 sm:p-4 overflow-hidden select-none">
        {/* Navigation Arrows */}
        {screenshots.length > 1 && (
          <>
            <button
              onClick={handlePrev}
              className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-10 min-h-11 min-w-11 flex items-center justify-center p-3 rounded-full border border-border/80 bg-card/90 text-foreground hover:bg-primary hover:text-primary-foreground hover:border-primary transition-all shadow-lg backdrop-blur-sm cursor-pointer"
              title="Previous Screenshot (Left Arrow)"
              aria-label="Previous Screenshot"
            >
              <ChevronLeft size={22} />
            </button>

            <button
              onClick={handleNext}
              className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-10 min-h-11 min-w-11 flex items-center justify-center p-3 rounded-full border border-border/80 bg-card/90 text-foreground hover:bg-primary hover:text-primary-foreground hover:border-primary transition-all shadow-lg backdrop-blur-sm cursor-pointer"
              title="Next Screenshot (Right Arrow)"
              aria-label="Next Screenshot"
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}

        {/* Scaled Image or Fallback */}
        <div
          className="relative max-w-full max-h-full flex items-center justify-center transition-transform duration-150 ease-out"
          style={{ transform: `scale(${zoomLevel})` }}
        >
          {!imageError && current.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.imageUrl}
              alt={current.windowTitle || `Screenshot taken at ${current.capturedAtFormatted}`}
              onError={() => setImageError(true)}
              className="max-h-[82dvh] sm:max-h-[88dvh] max-w-[92vw] object-contain rounded-xl border border-border shadow-2xl bg-black/40"
            />
          ) : (
            <div className="w-[90vw] max-w-2xl h-[55dvh] flex flex-col items-center justify-center rounded-2xl border border-border bg-card/90 p-6 sm:p-8 text-center space-y-4 shadow-2xl">
              <div className="w-16 h-16 rounded-2xl bg-muted/60 border border-border flex items-center justify-center text-muted-foreground">
                <Monitor size={36} className="opacity-60" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-foreground">Screen Capture Frame</h3>
                <p className="text-xs text-muted-foreground max-w-md">
                  Desktop telemetry frame captured on {current.sessionDate} at {current.capturedAtFormatted}.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-muted/30 border border-border text-xs text-left w-full max-w-md space-y-1.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Application:</span>
                  <span className="font-semibold text-foreground">{current.appName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Window Title:</span>
                  <span className="font-semibold text-foreground truncate max-w-[200px]" title={current.windowTitle}>
                    {current.windowTitle || '-'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Capture Time:</span>
                  <span className="text-foreground">{current.capturedAtFormatted}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
