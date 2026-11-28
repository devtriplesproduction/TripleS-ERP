'use client'

import { useState } from 'react'
import { ReceivableRecord } from '@/types/accounting'
import { extendReceivableDateAction } from '@/lib/actions/accounting'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { toast } from 'sonner'

interface ExtendReceivableModalProps {
  isOpen: boolean
  receivable: ReceivableRecord | null
  onClose: () => void
  onSuccess: () => void
}

export function ExtendReceivableModal({
  isOpen,
  receivable,
  onClose,
  onSuccess,
}: ExtendReceivableModalProps) {
  const [newDate, setNewDate] = useState(receivable?.expected_date || '')
  const [loading, setLoading] = useState(false)

  if (!receivable) return null

  const handleExtend = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!newDate) {
      toast.error('Please choose a valid extended date.')
      return
    }

    setLoading(true)
    try {
      const res = await extendReceivableDateAction(receivable.id, newDate)
      if (res.success) {
        toast.success(`Due date updated for ${receivable.client_name}`)
        onSuccess()
        onClose()
      } else {
        toast.error(res.error || 'Failed to update due date.')
      }
    } catch {
      toast.error('An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-md p-5 sm:p-6 rounded-2xl bg-card border border-border shadow-2xl">
        <DialogHeader className="pb-3 border-b border-border bg-transparent">
          <DialogTitle className="text-base font-bold text-foreground">Extend Due Date</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground mt-0.5">
            {receivable.client_name} · {receivable.project_plan}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleExtend} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">
              New Expected Payment Date
            </Label>
            <DatePicker
              value={newDate}
              onChange={(d) => setNewDate(d || '')}
              placeholder="Select date"
              className="w-full h-9 text-sm bg-background border-border dark:border-input dark:bg-input/30 justify-start"
            />
            <p className="text-[11px] text-muted-foreground">
              Current expected date was: {receivable.expected_date} ({receivable.overdue_days} days overdue)
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={loading}
              className="rounded-lg px-5 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={loading}
              isLoading={loading}
              className="rounded-lg px-6 py-2 text-xs sm:text-sm font-semibold shadow-sm cursor-pointer transition-all"
            >
              Update Date
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
