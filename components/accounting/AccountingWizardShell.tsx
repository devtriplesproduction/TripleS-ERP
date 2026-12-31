'use client'

import React from 'react'
import { X, Check } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface WizardStepDef {
  num: 1 | 2
  label: string
}

interface AccountingWizardShellProps {
  isOpen: boolean
  onClose: () => void
  onSubmit: (e: React.FormEvent) => void
  icon: React.ReactNode
  title: string
  subtitle: string
  step: 1 | 2
  steps: [WizardStepDef, WizardStepDef]
  onStepClick?: (target: 1 | 2) => void
  children: React.ReactNode
  footer: React.ReactNode
}

/**
 * Shared 2-step modal shell for Create Quotation and Create Invoice wizards.
 * Uses theme-adaptive semantic tokens, fixed header/stepper, scrollable body, and pinned footer.
 */
export function AccountingWizardShell({
  isOpen,
  onClose,
  onSubmit,
  icon,
  title,
  subtitle,
  step,
  steps,
  onStepClick,
  children,
  footer,
}: AccountingWizardShellProps) {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-[95vw] max-w-5xl h-[90dvh] sm:h-[min(90dvh,680px)] flex flex-col overflow-hidden bg-popover/95 backdrop-blur-xl border border-border text-popover-foreground rounded-2xl shadow-2xl animate-in fade-in zoom-in-95 duration-150">
        {/* Fixed Header + Interactive 2-Step Stepper */}
        <div className="px-5 sm:px-6 pt-4 pb-3.5 border-b border-border/60 shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/25 text-primary flex items-center justify-center shrink-0 shadow-xs">
                {icon}
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground truncate">
                  {title}
                </h2>
                <p className="text-xs text-muted-foreground truncate">{subtitle}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 2-Step Pill Stepper */}
          <div className="grid grid-cols-2 gap-2">
            {steps.map((s) => {
              const isActive = step === s.num
              const isCompleted = step > s.num
              const isClickable = Boolean(onStepClick && isCompleted)

              return (
                <button
                  key={s.num}
                  type="button"
                  disabled={!isClickable}
                  onClick={() => isClickable && onStepClick?.(s.num)}
                  className={cn(
                    'flex items-center gap-2 sm:gap-2.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border text-left transition-all text-[11px] sm:text-xs font-medium min-w-0',
                    isActive
                      ? 'bg-primary/10 border-primary/40 text-foreground shadow-xs'
                      : isCompleted
                        ? 'bg-muted/30 border-border text-foreground hover:border-primary/40 cursor-pointer'
                        : 'bg-muted/15 border-border/60 text-muted-foreground cursor-default'
                  )}
                >
                  <span
                    className={cn(
                      'w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : isCompleted
                          ? 'bg-primary/20 text-primary'
                          : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {isCompleted ? <Check className="w-3 h-3" /> : s.num}
                  </span>
                  <span className="truncate">{s.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Form wraps Scrollable Body + Pinned Footer */}
        <form onSubmit={onSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
            {children}
          </div>

          <div className="px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/20 shrink-0">
            {footer}
          </div>
        </form>
      </div>
    </div>
  )
}
