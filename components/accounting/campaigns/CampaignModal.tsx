'use client'

import { useState, useEffect } from 'react'
import { format } from 'date-fns'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import { Dropdown } from '@/components/ui/Dropdown'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { ClientDropdownSelector } from '@/components/accounting/ledgerly/ClientDropdownSelector'
import {
  createCampaignAction,
  updateCampaignAction,
  deleteCampaignAction,
} from '@/lib/actions/accounting-campaigns'
import type { CampaignStatus, CampaignWithStats } from '@/types/accounting-campaigns'

interface CampaignModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  clients: Array<{ id: string; name: string }>
  campaignToEdit?: CampaignWithStats | null
  onSuccess: () => void
  onDeleted?: () => void
}

export function CampaignModal({
  open,
  onOpenChange,
  clients,
  campaignToEdit,
  onSuccess,
  onDeleted,
}: CampaignModalProps) {
  const isEditing = Boolean(campaignToEdit)
  const today = format(new Date(), 'yyyy-MM-dd')

  const [name, setName] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientName, setClientName] = useState('')
  const [totalBudget, setTotalBudget] = useState('')
  const [startDate, setStartDate] = useState(today)
  const [endDate, setEndDate] = useState(today)
  const [status, setStatus] = useState<CampaignStatus>('ACTIVE')
  const [travelBudget, setTravelBudget] = useState('0')
  const [accommodationBudget, setAccommodationBudget] = useState('0')
  const [foodBudget, setFoodBudget] = useState('0')
  const [otherBudget, setOtherBudget] = useState('0')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    if (campaignToEdit) {
      setName(campaignToEdit.name)
      setClientId(campaignToEdit.client_id || '')
      setClientName(campaignToEdit.client_name || '')
      setTotalBudget(String(campaignToEdit.total_budget))
      setStartDate(campaignToEdit.start_date)
      setEndDate(campaignToEdit.end_date)
      setStatus(campaignToEdit.status)
      setTravelBudget(String(campaignToEdit.travel_budget || 0))
      setAccommodationBudget(String(campaignToEdit.accommodation_budget || 0))
      setFoodBudget(String(campaignToEdit.food_budget || 0))
      setOtherBudget(String(campaignToEdit.other_budget || 0))
    } else {
      setName('')
      setClientId('')
      setClientName('')
      setTotalBudget('')
      setStartDate(today)
      setEndDate(today)
      setStatus('ACTIVE')
      setTravelBudget('0')
      setAccommodationBudget('0')
      setFoodBudget('0')
      setOtherBudget('0')
    }
  }, [open, campaignToEdit, today])

  const clientOptions = [
    { id: '', name: 'None (Internal Campaign)' },
    ...clients,
  ]

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('Campaign name is required')
      return
    }
    const budgetVal = parseFloat(totalBudget)
    if (isNaN(budgetVal) || budgetVal < 0) {
      toast.error('Please enter a valid campaign budget')
      return
    }
    if (endDate < startDate) {
      toast.error('End date must be on or after start date')
      return
    }

    setIsSubmitting(true)
    try {
      const payload = {
        name: name.trim(),
        client_id: clientId || null,
        client_name: clientId ? clientName : null,
        total_budget: budgetVal,
        start_date: startDate,
        end_date: endDate,
        status,
        travel_budget: parseFloat(travelBudget) || 0,
        accommodation_budget: parseFloat(accommodationBudget) || 0,
        food_budget: parseFloat(foodBudget) || 0,
        other_budget: parseFloat(otherBudget) || 0,
      }

      const res = isEditing && campaignToEdit
        ? await updateCampaignAction(campaignToEdit.id, payload)
        : await createCampaignAction(payload)

      if (!res.success) {
        toast.error(res.error || 'Failed to save campaign')
        return
      }

      toast.success(isEditing ? 'Campaign updated' : 'Campaign created')
      onOpenChange(false)
      onSuccess()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!campaignToEdit) return
    setIsSubmitting(true)
    try {
      const res = await deleteCampaignAction(campaignToEdit.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete campaign')
        return
      }
      toast.success('Campaign deleted')
      setConfirmDeleteOpen(false)
      onOpenChange(false)
      if (onDeleted) {
        onDeleted()
      } else {
        onSuccess()
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[520px] bg-card border-border rounded-2xl gap-3">
          <DialogHeader className="!static !pb-2">
            <DialogTitle className="text-lg font-bold">
              {isEditing ? 'Edit Campaign' : 'Create New Campaign'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Campaign Name *</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Diwali Launch"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Client (Optional)</Label>
              <ClientDropdownSelector
                clients={clientOptions}
                value={clientId}
                onChange={(id, cName) => {
                  setClientId(id)
                  setClientName(id ? cName : '')
                }}
                placeholder="Select client (optional)"
              />
            </div>

            <div className={isEditing ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5' : 'space-y-1.5'}>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Campaign Budget (₹) *
                </Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                    ₹
                  </span>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    className="pl-7"
                    value={totalBudget}
                    onChange={(e) => setTotalBudget(e.target.value)}
                    placeholder="50000"
                    required
                  />
                </div>
              </div>

              {isEditing && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Status</Label>
                  <Dropdown
                    searchable={false}
                    value={status}
                    onChange={(val) => setStatus(val as CampaignStatus)}
                    options={[
                      { value: 'ACTIVE', label: 'Active' },
                      { value: 'PAUSED', label: 'Paused' },
                      { value: 'COMPLETED', label: 'Completed' },
                    ]}
                    contentClassName="z-[220]"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-medium text-muted-foreground">Start Date *</Label>
                <DatePicker
                  value={startDate}
                  displayFormat="DD MMM YYYY"
                  onChange={(val) => val && setStartDate(val)}
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Label className="text-xs font-medium text-muted-foreground">End Date *</Label>
                <DatePicker
                  value={endDate}
                  displayFormat="DD MMM YYYY"
                  onChange={(val) => val && setEndDate(val)}
                />
              </div>
            </div>

            <div className="pt-2 border-t border-border/60 space-y-3">
              <p className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                Allocate Budget (Optional)
              </p>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <div className="space-y-1 min-w-0">
                  <Label className="text-xs font-medium text-muted-foreground truncate block">
                    Travel Budget
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      ₹
                    </span>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      className="pl-7"
                      value={travelBudget}
                      onChange={(e) => setTravelBudget(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label className="text-xs font-medium text-muted-foreground truncate block">
                    Accommodation
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      ₹
                    </span>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      className="pl-7"
                      value={accommodationBudget}
                      onChange={(e) => setAccommodationBudget(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label className="text-xs font-medium text-muted-foreground truncate block">
                    Food Budget
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      ₹
                    </span>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      className="pl-7"
                      value={foodBudget}
                      onChange={(e) => setFoodBudget(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label className="text-xs font-medium text-muted-foreground truncate block">
                    Other Expense
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      ₹
                    </span>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      className="pl-7"
                      value={otherBudget}
                      onChange={(e) => setOtherBudget(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="!static !bg-transparent !backdrop-blur-none !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border grid grid-cols-2 gap-2.5 sm:flex sm:flex-row sm:justify-center">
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
              <Button type="submit" className="w-full sm:w-auto h-9" disabled={isSubmitting}>
                {isSubmitting
                  ? 'Saving...'
                  : isEditing
                    ? 'Save Changes'
                    : 'Create Campaign'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmModal
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete Campaign"
        description={`Are you sure you want to delete "${campaignToEdit?.name}"? All linked campaign expenses will also be permanently deleted.`}
        confirmText="Delete Campaign"
        variant="destructive"
        isLoading={isSubmitting}
        onConfirm={handleDelete}
      />
    </>
  )
}
