'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, ChevronRight, FileText, Calendar, IndianRupee, Trash2 } from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { ServiceCategorySelector } from './ServiceCategorySelector'
import { ClientDropdownSelector } from './ClientDropdownSelector'
import { CONTENT_SERVICES } from '@/lib/constants/project-services'
import {
  getRetainerContracts,
  createRetainerContractAction,
  deleteRetainerContractAction,
} from '@/lib/actions/accounting'
import type { RetainerContract } from '@/types/accounting'

interface LedgerlyRecurringIncomeViewProps {
  initialContracts: RetainerContract[]
  clients: Array<{ id: string; name: string }>
}

export function LedgerlyRecurringIncomeView({
  initialContracts,
  clients,
}: LedgerlyRecurringIncomeViewProps) {
  const router = useRouter()
  const [contracts, setContracts] = useState<RetainerContract[]>(initialContracts)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const [formData, setFormData] = useState({
    clientId: '',
    clientName: '',
    service: CONTENT_SERVICES[0] as string,
    name: '',
    monthlyPrice: '',
    startDate: format(new Date(), 'yyyy-MM-dd'),
  })

  const refreshContracts = async () => {
    const res = await getRetainerContracts()
    if (res.success && res.data) {
      setContracts(res.data)
    }
  }

  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.clientId || !formData.service || !formData.name.trim() || !formData.monthlyPrice) {
      toast.error('Please fill in all required fields.')
      return
    }

    const price = parseFloat(formData.monthlyPrice)
    if (isNaN(price) || price <= 0) {
      toast.error('Please enter a valid monthly price.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await createRetainerContractAction({
        contract_name: formData.name.trim(),
        client_id: formData.clientId,
        client_name: formData.clientName,
        service: formData.service,
        monthly_price: price,
        start_date: formData.startDate,
        status: 'Active',
      })

      if (!res.success) {
        toast.error(res.error || 'Error creating contract')
        return
      }

      toast.success('Retainer contract created')
      setIsAddOpen(false)
      setFormData({
        clientId: '',
        clientName: '',
        service: CONTENT_SERVICES[0] as string,
        name: '',
        monthlyPrice: '',
        startDate: format(new Date(), 'yyyy-MM-dd'),
      })
      await refreshContracts()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    setIsSubmitting(true)
    try {
      const res = await deleteRetainerContractAction(deleteId)
      if (!res.success) {
        toast.error(res.error || 'Error deleting contract')
        return
      }
      toast.success('Contract deleted')
      setDeleteId(null)
      await refreshContracts()
    } finally {
      setIsSubmitting(false)
    }
  }

  const activeContracts = contracts.filter((c) => c.status === 'Active')
  const totalMonthlyRecurring = activeContracts.reduce(
    (sum, c) => sum + Number(c.monthly_price || 0),
    0
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Retainer Contracts"
        subtitle="Manage long-term client engagements and billing versions."
        icon={Calendar}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3.5 shadow-xs">
              <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
                Monthly Total ({activeContracts.length} Active)
              </span>
              <span className="text-sm font-semibold text-emerald-500 tabular-nums whitespace-nowrap">
                ₹{totalMonthlyRecurring.toLocaleString('en-IN')}/mo
              </span>
            </div>
            <Button type="button" onClick={() => setIsAddOpen(true)}>
              <Plus className="h-4 w-4" />
              New Contract
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {contracts.map((contract) => (
          <Card
            key={contract.id}
            onClick={() => router.push(`/accounting/recurring/${contract.id}`)}
            className="bg-card border border-border rounded-xl hover:border-primary/40 transition-all group relative cursor-pointer shadow-xs py-0"
          >
            <CardContent className="p-4">
              <div className="absolute top-4 right-4">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={(e) => {
                    e.stopPropagation()
                    setDeleteId(contract.id)
                  }}
                >
                  <Trash2 size={14} />
                </Button>
              </div>

              <div className="mb-3 pr-8">
                <h3 className="font-semibold text-base text-foreground">{contract.contract_name}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">{contract.client_name}</p>
              </div>

              <div className="mb-4 flex items-center gap-2">
                <Badge
                  variant="outline"
                  className={cn(
                    'capitalize text-[10px] font-semibold',
                    contract.status === 'Active'
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                      : 'text-muted-foreground'
                  )}
                >
                  {contract.status}
                </Badge>
                <span className="text-xs font-mono text-primary font-semibold">
                  ₹{Number(contract.monthly_price || 0).toLocaleString('en-IN')}/mo
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center text-xs text-muted-foreground">
                  <FileText size={13} className="mr-2 opacity-70" />
                  <span>{contract.service || 'General Service'}</span>
                </div>
                <div className="flex items-center text-xs text-muted-foreground">
                  <Calendar size={13} className="mr-2 opacity-70" />
                  <span>
                    Starts{' '}
                    {contract.start_date && !isNaN(new Date(contract.start_date).getTime())
                      ? format(new Date(contract.start_date), 'MMM d, yyyy')
                      : contract.start_date ||
                        (isNaN(new Date(contract.created_at).getTime())
                          ? ''
                          : format(new Date(contract.created_at), 'MMM d, yyyy'))}
                  </span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-border flex justify-between items-center">
                <span className="text-[11px] text-muted-foreground font-semibold tracking-wide uppercase">
                  Manage
                </span>
                <ChevronRight size={15} className="text-muted-foreground group-hover:text-foreground transition-colors" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {contracts.length === 0 && (
        <div className="text-center py-16 text-muted-foreground bg-card rounded-xl border border-border border-dashed">
          <p className="text-sm">No active retainer contracts found.</p>
          <Button type="button" variant="link" onClick={() => setIsAddOpen(true)}>
            Create one now
          </Button>
        </div>
      )}

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-[460px] gap-2">
          <DialogHeader className="pb-2">
            <DialogTitle>Create Retainer Contract</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateContract} className="space-y-3.5">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Contract Name</Label>
              <Input
                placeholder="e.g. Monthly SEO Retainer"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
              />
            </div>

            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Client</Label>
              <ClientDropdownSelector
                clients={clients}
                value={formData.clientId}
                onChange={(id, name) =>
                  setFormData({ ...formData, clientId: id, clientName: name })
                }
              />
            </div>

            <ServiceCategorySelector
              value={formData.service}
              onChange={(val) => setFormData({ ...formData, service: val })}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Monthly Price</Label>
                <div className="relative">
                  <IndianRupee size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="number"
                    className="pl-9"
                    value={formData.monthlyPrice}
                    onChange={(e) => setFormData({ ...formData, monthlyPrice: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Start Date</Label>
                <DatePicker
                  value={formData.startDate}
                  onChange={(d) => d && setFormData({ ...formData, startDate: d })}
                  className="h-10"
                  contentClassName="z-[220]"
                />
              </div>
            </div>

            <div className="flex items-center justify-center gap-2.5 pt-4 mt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Creating...' : 'Create Contract'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmModal
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete Retainer Contract"
        description="Are you sure you want to delete this contract? This will remove all associated price versions and billing history."
        confirmText="Delete"
        onConfirm={handleDelete}
        isLoading={isSubmitting}
      />
    </div>
  )
}
