'use client'

import { useState, useEffect } from 'react'
import { Wallet, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dropdown } from '@/components/ui/Dropdown'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
  upsertPettyCashFundAction,
  deletePettyCashFundAction,
} from '@/lib/actions/accounting-petty-cash'
import type { PettyCashFundStatus, PettyCashFundWithStats } from '@/types/accounting-treasury'

interface PettyCashFundModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  custodians: Array<{ id: string; name: string }>
  fundToEdit?: PettyCashFundWithStats | null
  onSuccess: () => void
}

export function PettyCashFundModal({
  open,
  onOpenChange,
  custodians,
  fundToEdit,
  onSuccess,
}: PettyCashFundModalProps) {
  const isEditing = Boolean(fundToEdit)
  const [name, setName] = useState('')
  const [custodianId, setCustodianId] = useState('')
  const [openingBalance, setOpeningBalance] = useState('0')
  const [imprestLimit, setImprestLimit] = useState('0')
  const [status, setStatus] = useState<PettyCashFundStatus>('ACTIVE')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    if (fundToEdit) {
      setName(fundToEdit.name)
      setCustodianId(fundToEdit.custodian_id || '')
      setOpeningBalance(String(fundToEdit.opening_balance))
      setImprestLimit(String(fundToEdit.imprest_limit))
      setStatus(fundToEdit.status)
    } else {
      setName('')
      setCustodianId('')
      setOpeningBalance('0')
      setImprestLimit('10000')
      setStatus('ACTIVE')
    }
  }, [open, fundToEdit])

  const custodianOptions = [
    { value: '', label: 'Unassigned' },
    ...custodians.map((c) => ({ value: c.id, label: c.name })),
  ]

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('Cash box name is required')
      return
    }

    const selectedCustodian = custodians.find((c) => c.id === custodianId)
    setIsSubmitting(true)
    try {
      const res = await upsertPettyCashFundAction({
        id: fundToEdit?.id,
        name: name.trim(),
        custodian_id: custodianId || null,
        custodian_name: selectedCustodian?.name || null,
        opening_balance: parseFloat(openingBalance) || 0,
        imprest_limit: parseFloat(imprestLimit) || 0,
        status,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to save cash box')
        return
      }
      toast.success(isEditing ? 'Cash box updated' : 'Cash box created')
      onOpenChange(false)
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!fundToEdit) return
    setIsSubmitting(true)
    try {
      const res = await deletePettyCashFundAction(fundToEdit.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete cash box')
        return
      }
      toast.success('Cash box deleted')
      setConfirmDeleteOpen(false)
      onOpenChange(false)
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          overlayClassName="!backdrop-blur-none data-closed:!animate-none"
          className="max-w-lg sm:max-w-xl bg-card border-border text-foreground rounded-2xl !p-0 flex flex-col max-h-[88dvh] overflow-hidden shadow-2xl data-closed:!animate-none"
        >
          <DialogHeader className="!static shrink-0 px-5 sm:px-6 py-4 border-b border-border/60">
            <div className="flex items-center gap-3 pr-8">
              <div className="w-9 h-9 rounded-xl bg-muted/60 border border-border flex items-center justify-center shrink-0">
                <Wallet className="h-4 w-4 text-primary" />
              </div>
                <DialogTitle className="text-lg font-bold">
                  {isEditing ? 'Edit Cash Box' : 'New Petty Cash Box'}
                </DialogTitle>
            </div>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 custom-scrollbar">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Cash Box Name *</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Office Cash Box"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Custodian</Label>
                <Dropdown
                  searchable
                  searchPlaceholder="Search custodian..."
                  value={custodianId}
                  onChange={setCustodianId}
                  options={custodianOptions}
                  contentClassName="z-[220]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                <div className="space-y-1.5 min-w-0">
                  <Label className="text-xs font-medium text-muted-foreground truncate block">
                    Opening Balance (₹)
                  </Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <Label className="text-xs font-medium text-muted-foreground truncate block">
                    Imprest Limit (₹)
                  </Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={imprestLimit}
                    onChange={(e) => setImprestLimit(e.target.value)}
                  />
                </div>
              </div>

              {isEditing && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Status</Label>
                  <Dropdown
                    searchable={false}
                    value={status}
                    onChange={(v) => setStatus(v as PettyCashFundStatus)}
                    options={[
                      { value: 'ACTIVE', label: 'Active' },
                      { value: 'INACTIVE', label: 'Inactive' },
                    ]}
                    contentClassName="z-[220]"
                  />
                </div>
              )}
            </div>

            <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/20 grid grid-cols-2 sm:flex sm:items-center sm:justify-center gap-2.5">
              {isEditing && (
                <Button
                  type="button"
                  variant="destructive"
                  className="col-span-2 sm:col-span-1 w-full sm:w-auto h-9"
                  disabled={isSubmitting}
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto h-9"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" className="w-full sm:w-auto h-9 btn-primary-glow" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Cash Box'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmModal
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete Petty Cash Box"
        description={`Delete "${fundToEdit?.name}" and all its petty cash entries? This cannot be undone.`}
        confirmText="Delete"
        variant="destructive"
        isLoading={isSubmitting}
        onConfirm={handleDelete}
      />
    </>
  )
}
