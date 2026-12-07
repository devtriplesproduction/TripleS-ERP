'use client'

import { useState } from 'react'
import { ReceivableStatus } from '@/types/accounting'
import { createReceivableAction } from '@/lib/actions/accounting'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { getTodayIST } from '@/lib/utils/date'
import { toast } from 'sonner'

interface CreateReceivableModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
}

export function CreateReceivableModal({
  isOpen,
  onClose,
  onSuccess,
}: CreateReceivableModalProps) {
  const [clientName, setClientName] = useState('')
  const [projectPlan, setProjectPlan] = useState('')
  const [expectedDate, setExpectedDate] = useState(getTodayIST())
  const [amount, setAmount] = useState('')
  const [status, setStatus] = useState<ReceivableStatus>('Overdue')
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!clientName.trim()) {
      toast.error('Please enter a client name.')
      return
    }

    const parsedAmount = parseFloat(amount)
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error('Please enter a valid amount greater than 0.')
      return
    }

    if (!expectedDate) {
      toast.error('Please select an expected payment date.')
      return
    }

    setLoading(true)
    try {
      const res = await createReceivableAction({
        client_name: clientName.trim(),
        project_plan: projectPlan.trim() || 'Retainer',
        expected_date: expectedDate,
        amount: parsedAmount,
        status,
        notes: notes.trim() || undefined,
      })

      if (res.success) {
        toast.success('Receivable record created successfully!')
        onSuccess()
        onClose()
      } else {
        toast.error(res.error || 'Failed to create receivable.')
      }
    } catch {
      toast.error('An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-lg p-5 sm:p-7 rounded-2xl bg-card border border-border shadow-2xl">
        {/* Header */}
        <DialogHeader className="pb-4 border-b border-border bg-transparent">
          <DialogTitle className="text-lg font-bold text-foreground">Add Receivable</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground mt-0.5">
            Record an upcoming or overdue client payment for collection tracking.
          </DialogDescription>
        </DialogHeader>

        {/* Form */}
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">
              Client Name <span className="text-destructive">*</span>
            </Label>
            <Input
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="e.g. RX Hiring Agency, Bolbo Global"
              className="rounded-lg h-9 text-sm bg-background border-border dark:border-input dark:bg-input/30"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">
              Project / Plan <span className="text-muted-foreground font-normal">(Optional)</span>
            </Label>
            <Input
              value={projectPlan}
              onChange={(e) => setProjectPlan(e.target.value)}
              placeholder="e.g. Retainer, Digital Marketing, Milestone 2"
              className="rounded-lg h-9 text-sm bg-background border-border dark:border-input dark:bg-input/30"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                Amount (₹) <span className="text-destructive">*</span>
              </Label>
              <Input
                type="number"
                step="any"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="₹ 0.00"
                className="rounded-lg h-9 text-sm font-mono bg-background border-border dark:border-input dark:bg-input/30"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                Expected Date <span className="text-destructive">*</span>
              </Label>
              <DatePicker
                value={expectedDate}
                onChange={(d) => setExpectedDate(d || getTodayIST())}
                className="w-full h-9 text-sm bg-background border-border dark:border-input dark:bg-input/30"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">Collection Status</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={status === 'Overdue' ? 'default' : 'outline'}
                onClick={() => setStatus('Overdue')}
                className="py-2 px-3 text-xs font-semibold rounded-md text-center h-9"
              >
                Overdue
              </Button>
              <Button
                type="button"
                variant={status === 'On Hold' ? 'default' : 'outline'}
                onClick={() => setStatus('On Hold')}
                className="py-2 px-3 text-xs font-semibold rounded-md text-center h-9"
              >
                On Hold
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">
              Notes <span className="text-muted-foreground font-normal">(Optional)</span>
            </Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Promised payment after invoice revision"
              className="rounded-md h-9 text-sm bg-background border-border dark:border-input dark:bg-input/30"
            />
          </div>

          {/* Action Buttons - Aligned Bottom Right with System Theme Button */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border mt-5">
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
              className="rounded-lg px-7 py-2 text-xs sm:text-sm font-semibold shadow-sm cursor-pointer transition-all"
            >
              Save Receivable
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
