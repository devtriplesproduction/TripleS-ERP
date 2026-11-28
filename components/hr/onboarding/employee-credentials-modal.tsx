'use client'

import React, { useState, useEffect, useRef } from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import Image from 'next/image'
import {
  CheckCircle2,
  Mail,
  Lock,
  User,
  Copy,
  Check,
  Eye,
  EyeOff,
} from 'lucide-react'
import { cn } from '@/lib/utils'

export interface GeneratedEmployeeCredentials {
  employee_id: string
  temp_password: string
  work_email: string
}

interface EmployeeCredentialsModalProps {
  credentials: GeneratedEmployeeCredentials
  onFinishClose: () => void
  onCopyToast?: (title: string, description: string) => void
}

type CopiedField = 'email' | 'password' | 'id' | 'all' | null

export function EmployeeCredentialsModal({
  credentials,
  onFinishClose,
  onCopyToast,
}: EmployeeCredentialsModalProps) {
  const [showPassword, setShowPassword] = useState(false)
  const [copiedField, setCopiedField] = useState<CopiedField>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Lock page scroll and prevent Esc from dismissing either this modal or parent modal
  useEffect(() => {
    const prevBodyOverflow = document.body.style.overflow
    const prevHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'

    const blockEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
      }
    }

    window.addEventListener('keydown', blockEscape, true)
    return () => {
      window.removeEventListener('keydown', blockEscape, true)
      document.body.style.overflow = prevBodyOverflow
      document.documentElement.style.overflow = prevHtmlOverflow
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const triggerCopy = async (field: Exclude<CopiedField, null>, value: string, toastTitle: string, toastDesc: string) => {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      // Clipboard fallback ignored cleanly if blocked
    }
    setCopiedField(field)
    onCopyToast?.(toastTitle, toastDesc)
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = setTimeout(() => {
      setCopiedField(null)
    }, 2000)
  }

  const formattedAllCredentials = `Email: ${credentials.work_email}\nPassword: ${credentials.temp_password}\nEmployee ID: ${credentials.employee_id}`

  return (
    <DialogPrimitive.Root
      open={true}
      modal={true}
      disablePointerDismissal={true}
      onOpenChange={() => {
        // Intentionally ignore outside clicks and Esc — only Finish & Close may close this modal
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          data-slot="credentials-dialog-overlay"
          className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-md animate-in fade-in-0 duration-150"
        />

        <DialogPrimitive.Popup
          data-slot="credentials-dialog-content"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
            }
          }}
          className={cn(
            'fixed top-1/2 left-1/2 z-[90] -translate-x-1/2 -translate-y-1/2 [translate:-50%_-50%]',
            'w-[92vw] max-w-md max-h-[90vh] overflow-y-auto custom-scrollbar',
            'rounded-2xl p-6 sm:p-7 outline-none',
            // Single clean glassmorphic surface tuned for light & dark contrast (WCAG AA)
            'bg-white/95 text-zinc-950 border border-black/10',
            'shadow-[0_24px_64px_rgba(9,9,11,0.22),inset_0_1px_0_rgba(255,255,255,0.85)]',
            'dark:bg-white/5 dark:text-white dark:backdrop-blur-xl dark:border-white/10',
            'dark:shadow-[0_24px_64px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)]',
            'backdrop-blur-xl animate-in fade-in-0 zoom-in-95 duration-150'
          )}
        >
          <div className="flex flex-col gap-6">
            {/* Header */}
            <div className="flex flex-col items-center text-center gap-2.5">
              <div className="h-14 w-14 flex items-center justify-center rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/10 dark:border-white/10 p-2">
                <Image
                  src="/logo.png"
                  alt="TripleS ERP"
                  width={44}
                  height={44}
                  className="h-10 w-10 object-contain"
                />
              </div>

              <DialogPrimitive.Title className="text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
                TripleS ERP
              </DialogPrimitive.Title>

              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/12 dark:bg-emerald-500/15 border border-emerald-600/25 dark:border-emerald-400/25 px-3 py-1">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Employee account created successfully
                </span>
              </div>

              <DialogPrimitive.Description className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed max-w-xs">
                Share these credentials securely. The password is shown only once.
              </DialogPrimitive.Description>
            </div>

            {/* Credential Rows */}
            <div className="flex flex-col gap-4 text-left">
              {/* Work Email Row */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  Work Email
                </span>
                <div className="h-11 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/10 dark:border-white/10 px-3 flex items-center gap-2.5 backdrop-blur-md">
                  <Mail className="h-4 w-4 text-zinc-500 dark:text-zinc-400 shrink-0" aria-hidden="true" />
                  <span
                    title={credentials.work_email}
                    className="flex-1 min-w-0 truncate text-xs sm:text-sm font-medium text-zinc-950 dark:text-zinc-100 select-all"
                  >
                    {credentials.work_email}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      triggerCopy(
                        'email',
                        credentials.work_email,
                        'Work Email Copied',
                        'Work email address copied to clipboard.'
                      )
                    }
                    aria-label="Copy work email"
                    title="Copy work email"
                    className={cn(
                      'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium shrink-0 transition-colors cursor-pointer',
                      'text-zinc-600 hover:text-zinc-950 hover:bg-black/5',
                      'dark:text-zinc-300 dark:hover:text-white dark:hover:bg-white/10',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 dark:focus-visible:ring-white/70'
                    )}
                  >
                    {copiedField === 'email' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-300">Copied</span>
                      </>
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Password Row */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  Password
                </span>
                <div className="h-11 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/10 dark:border-white/10 px-3 flex items-center gap-2.5 backdrop-blur-md">
                  <Lock className="h-4 w-4 text-zinc-500 dark:text-zinc-400 shrink-0" aria-hidden="true" />
                  <span
                    data-testid="credentials-password-value"
                    className={cn(
                      'flex-1 min-w-0 truncate font-mono text-xs sm:text-sm text-zinc-950 dark:text-zinc-100',
                      showPassword ? 'select-all' : 'tracking-widest select-none'
                    )}
                    title={showPassword ? credentials.temp_password : 'Password hidden'}
                  >
                    {showPassword ? credentials.temp_password : '••••••••••••'}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      className={cn(
                        'inline-flex items-center justify-center rounded-lg p-1.5 transition-colors cursor-pointer',
                        'text-zinc-600 hover:text-zinc-950 hover:bg-black/5',
                        'dark:text-zinc-300 dark:hover:text-white dark:hover:bg-white/10',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 dark:focus-visible:ring-white/70'
                      )}
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerCopy(
                          'password',
                          credentials.temp_password,
                          'Password Copied',
                          'Temporary password copied to clipboard.'
                        )
                      }
                      aria-label="Copy password"
                      title="Copy password"
                      className={cn(
                        'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors cursor-pointer',
                        'text-zinc-600 hover:text-zinc-950 hover:bg-black/5',
                        'dark:text-zinc-300 dark:hover:text-white dark:hover:bg-white/10',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 dark:focus-visible:ring-white/70'
                      )}
                    >
                      {copiedField === 'password' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-[11px] text-emerald-700 dark:text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Employee ID Row */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  Employee ID
                </span>
                <div className="h-11 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/10 dark:border-white/10 px-3 flex items-center gap-2.5 backdrop-blur-md">
                  <User className="h-4 w-4 text-zinc-500 dark:text-zinc-400 shrink-0" aria-hidden="true" />
                  <span
                    title={credentials.employee_id}
                    className="flex-1 min-w-0 truncate font-mono text-xs sm:text-sm font-medium text-zinc-950 dark:text-zinc-100 select-all"
                  >
                    {credentials.employee_id}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      triggerCopy(
                        'id',
                        credentials.employee_id,
                        'Employee ID Copied',
                        'Employee ID copied to clipboard.'
                      )
                    }
                    aria-label="Copy employee ID"
                    title="Copy employee ID"
                    className={cn(
                      'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium shrink-0 transition-colors cursor-pointer',
                      'text-zinc-600 hover:text-zinc-950 hover:bg-black/5',
                      'dark:text-zinc-300 dark:hover:text-white dark:hover:bg-white/10',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 dark:focus-visible:ring-white/70'
                    )}
                  >
                    {copiedField === 'id' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-300">Copied</span>
                      </>
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  triggerCopy(
                    'all',
                    formattedAllCredentials,
                    'Credentials Copied!',
                    'All login details copied to clipboard.'
                  )
                }
                className={cn(
                  'w-full h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all',
                  'btn-primary-glow bg-zinc-950 text-white hover:bg-zinc-800',
                  'dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-100',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-zinc-950 dark:focus-visible:ring-white dark:focus-visible:ring-offset-zinc-950'
                )}
              >
                {copiedField === 'all' ? (
                  <>
                    <Check className="h-4 w-4 shrink-0" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" />
                    <span>Copy Login Details</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onFinishClose}
                className={cn(
                  'w-full h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center cursor-pointer transition-all',
                  'bg-black/[0.04] hover:bg-black/[0.08] border border-black/15 text-zinc-950',
                  'dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/15 dark:text-white backdrop-blur-md',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-zinc-950 dark:focus-visible:ring-white/80 dark:focus-visible:ring-offset-zinc-950'
                )}
              >
                Finish &amp; Close
              </button>
            </div>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
