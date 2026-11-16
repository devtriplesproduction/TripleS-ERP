'use client'

import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Loader2 } from 'lucide-react'

interface ConfirmModalProps {
  children?: React.ReactNode
  title: string
  description?: string
  message?: string
  onConfirm: () => Promise<void> | void
  confirmText?: string
  cancelText?: string
  variant?: 'default' | 'destructive' | 'danger'
  open?: boolean
  isOpen?: boolean
  onOpenChange?: (open: boolean) => void
  onCancel?: () => void
  onClose?: () => void
  isLoading?: boolean
}

export function ConfirmModal({
  children,
  title,
  description,
  message,
  onConfirm,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'destructive',
  open: controlledOpen,
  isOpen,
  onOpenChange: controlledOnOpenChange,
  onCancel,
  onClose,
  isLoading: externalLoading,
}: ConfirmModalProps) {
  const [internalOpen, setInternalOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const effectiveLoading = externalLoading !== undefined ? externalLoading : isLoading
  const effectiveOpenProp = isOpen !== undefined ? isOpen : controlledOpen
  const isControlled = effectiveOpenProp !== undefined
  const open = isControlled ? effectiveOpenProp : internalOpen

  const handleOpenChange = (val: boolean) => {
    if (!val) {
      if (onCancel) onCancel()
      if (onClose) onClose()
    }
    if (isControlled) {
      controlledOnOpenChange?.(val)
    } else {
      setInternalOpen(val)
    }
  }

  const handleConfirm = async () => {
    setIsLoading(true)
    try {
      await onConfirm()
      handleOpenChange(false)
    } finally {
      setIsLoading(false)
    }
  }

  const effectiveVariant = variant === 'danger' ? 'destructive' : variant
  const effectiveDescription = description || message || ''

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {children ? (
        <DialogTrigger render={React.isValidElement(children) ? (children as any) : <span />}>
          {React.isValidElement(children) ? undefined : children}
        </DialogTrigger>
      ) : null}
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {effectiveDescription && <DialogDescription>{effectiveDescription}</DialogDescription>}
        </DialogHeader>
        <DialogFooter className="m-0 sm:m-0 p-0 sm:p-0 bg-transparent border-t-0 static flex flex-row items-center justify-end gap-3 mt-6">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (onCancel) onCancel()
              handleOpenChange(false)
            }}
            disabled={effectiveLoading}
            className="h-9 px-4 text-xs font-semibold rounded-md"
          >
            {cancelText}
          </Button>
          <Button
            type="button"
            variant={effectiveVariant}
            onClick={handleConfirm}
            disabled={effectiveLoading}
            className="h-9 px-4 text-xs font-semibold rounded-md"
          >
            {effectiveLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
