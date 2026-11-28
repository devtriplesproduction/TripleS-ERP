'use client'

import { useState, useEffect } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RetainerMilestone, RetainerMilestoneStatus, RetainerContract } from '@/types/accounting'
import { updateRetainerMilestoneAction } from '@/lib/actions/accounting'
import { toast } from 'sonner'
import { Milestone, Calendar, DollarSign, Clock } from 'lucide-react'

interface EditMilestoneModalProps {
  contractId: string
  billingId: string
  milestone: RetainerMilestone | null
  isOpen: boolean
  onClose: () => void
  onSuccess: (updatedContract: RetainerContract) => void
}

export function EditMilestoneModal({
  contractId,
  billingId,
  milestone,
  isOpen,
  onClose,
  onSuccess,
}: EditMilestoneModalProps) {
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [status, setStatus] = useState<RetainerMilestoneStatus>('EXPECTED')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (milestone) {
      setLabel(milestone.milestone_label || '')
      setAmount(milestone.amount ? String(milestone.amount) : '')
      setDate(milestone.date ? milestone.date.slice(0, 10) : new Date().toISOString().slice(0, 10))
      setStatus(milestone.status || 'EXPECTED')
      setNotes(milestone.notes || '')
    }
  }, [milestone, isOpen])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!milestone) return

    const parsedAmount = parseFloat(amount)
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error('Please enter a valid milestone amount')
      return
    }

    if (!date) {
      toast.error('Please select an expected milestone date')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await updateRetainerMilestoneAction({
        contractId,
        billingId,
        milestoneId: milestone.id,
        milestone_label: label.trim() || undefined,
        amount: parsedAmount,
        date,
        status,
        notes: notes.trim() || undefined,
      })

      if (res.success && res.data) {
        toast.success(`Milestone '${label || milestone.milestone_label}' updated`)
        onSuccess(res.data)
        onClose()
      } else {
        toast.error(res.error || 'Failed to update milestone')
      }
    } catch (err: any) {
      toast.error(err.message || 'An unexpected error occurred')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!milestone) return null

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[460px] bg-card text-card-foreground border-border">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <Milestone className="w-4 h-4 text-primary" />
            <span>Edit Payment Milestone</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Update deliverable target, milestone settlement date, and realization status.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="msLabel" className="text-xs font-semibold">
              Milestone Name / Objective
            </Label>
            <Input
              id="msLabel"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Milestone 1 - Upfront 50%"
              disabled={isSubmitting}
              className="h-9 text-xs"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="msAmount" className="text-xs font-semibold">
                Amount (₹)
              </Label>
              <Input
                id="msAmount"
                type="number"
                step="0.01"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                disabled={isSubmitting}
                className="h-9 text-xs font-mono"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="msDate" className="text-xs font-semibold">
                Expected Date
              </Label>
              <Input
                id="msDate"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={isSubmitting}
                className="h-9 text-xs"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="msStatus" className="text-xs font-semibold">
              Milestone Status
            </Label>
            <select
              id="msStatus"
              value={status}
              onChange={(e) => setStatus(e.target.value as RetainerMilestoneStatus)}
              disabled={isSubmitting}
              className="w-full h-9 rounded-md border border-border bg-background px-3 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
            >
              <option value="EXPECTED">EXPECTED (Future / Deliverable Unbilled)</option>
              <option value="PENDING">PENDING (Invoiced / Awaiting Settlement)</option>
              <option value="PAID">PAID (Settled in Bank / Received)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="msNotes" className="text-xs font-semibold">
              Internal Notes (Optional)
            </Label>
            <Input
              id="msNotes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Dependent on client design approval..."
              disabled={isSubmitting}
              className="h-9 text-xs"
            />
          </div>

          <DialogFooter className="pt-2 border-t border-border flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
              className="h-8 text-xs font-semibold"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className="h-8 text-xs font-semibold px-4 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isSubmitting ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
