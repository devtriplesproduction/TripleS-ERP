'use client'

import { useState } from 'react'
import Link from 'next/link'
import { RetainerContract } from '@/types/accounting'
import { CreateRetainerModal } from './CreateRetainerModal'
import { deleteRetainerContractAction } from '@/lib/actions/accounting'
import { PageHeader } from '@/components/PageHeader'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { cn, formatCurrency, formatDateReadable } from '@/lib/utils'
import {
  Plus,
  Trash2,
  FileText,
  Calendar,
  ArrowRight,
  SlidersHorizontal,
} from 'lucide-react'
import { toast } from 'sonner'

interface RetainerContractsViewProps {
  initialRetainers: RetainerContract[]
  existingClients: { id: string; name: string }[]
  hidePageHeader?: boolean
  hideNavTabs?: boolean
}

export function RetainerContractsView({
  initialRetainers,
  existingClients,
  hidePageHeader = false,
  hideNavTabs = false,
}: RetainerContractsViewProps) {
  const [retainers, setRetainers] = useState<RetainerContract[]>(initialRetainers)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [editingContract, setEditingContract] = useState<RetainerContract | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const formatCreatedDate = (dateStr: string) => {
    if (!dateStr) return '-'
    return `Created ${formatDateReadable(dateStr)}`
  }

  const handleDeleteConfirm = async () => {
    if (!deletingId) return
    setIsDeleting(true)
    try {
      const res = await deleteRetainerContractAction(deletingId)
      if (res.success) {
        setRetainers((prev) => prev.filter((r) => r.id !== deletingId))
        toast.success('Retainer contract deleted successfully')
        setIsDeleteOpen(false)
        setDeletingId(null)
      } else {
        toast.error(res.error || 'Failed to delete contract')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deleting contract')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className={cn("max-w-7xl mx-auto", hidePageHeader ? "space-y-4" : "space-y-6 pb-12")}>
      {!hidePageHeader && (
        <PageHeader
          title="Recurring Income"
          subtitle="Manage long-term client engagements, recurring income streams, and billing."
          actions={
            <Button
              type="button"
              variant="default"
              onClick={() => {
                setEditingContract(null)
                setIsCreateOpen(true)
              }}
              className="rounded-md text-xs font-semibold h-9 px-4 shadow-xs"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              <span>New Recurring Income</span>
            </Button>
          }
        />
      )}

      {hidePageHeader && (
        <div className="flex items-center justify-between pb-1">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Fixed Recurring Contracts</h3>
            <p className="text-xs text-muted-foreground">Active recurring billing schedules and client agreements</p>
          </div>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => {
              setEditingContract(null)
              setIsCreateOpen(true)
            }}
            className="rounded-md text-xs font-semibold h-8 px-3 shadow-xs"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            <span>Add Recurring Contract</span>
          </Button>
        </div>
      )}

      {/* Retainer Contracts Grid (3 Columns) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {retainers.length === 0 ? (
          <div className="col-span-full py-16 text-center text-muted-foreground bg-card border border-border rounded-xl shadow-xs">
            <p className="text-base font-semibold text-foreground">No recurring income contracts recorded</p>
            <p className="text-xs text-muted-foreground mt-1">
              Click &quot;+ New Recurring Income&quot; to add recurring client revenue.
            </p>
          </div>
        ) : (
          retainers.map((contract) => (
            <Card
              key={contract.id}
              className="rounded-2xl border border-border/80 bg-card shadow-xs hover:border-foreground/30 transition-all flex flex-col justify-between"
            >
              <CardContent className="p-5 space-y-4">
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base sm:text-lg font-bold text-foreground truncate tracking-tight">
                      {contract.contract_name}
                    </h3>
                    <p className="text-xs sm:text-sm text-muted-foreground truncate mt-0.5">
                      {contract.client_name}
                    </p>
                  </div>
                </div>

                {/* Monthly Retainer Box */}
                <div className="p-3.5 rounded-xl bg-muted/20 border border-border/50 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground leading-tight">
                    MONTHLY<br />RECURRING
                  </div>
                  <div className="space-y-1.5">
                    <div className="font-mono text-xl sm:text-2xl font-bold text-foreground tracking-tight">
                      {formatCurrency(contract.monthly_price)}
                    </div>
                    <div>
                      <Badge variant="outline" className="rounded-full px-3 py-1 text-xs font-medium border-border/70 bg-card/60 text-foreground inline-flex">
                        {contract.service}
                      </Badge>
                    </div>
                  </div>
                </div>

                {/* Details & Created Date */}
                <div className="flex items-center gap-4 text-xs text-muted-foreground pt-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Calendar className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{formatCreatedDate(contract.start_date || contract.created_at)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileText className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{contract.service}</span>
                  </div>
                </div>

                {/* Card Footer: Action button "Manage" on the left corner */}
                <div className="pt-3 border-t border-border/40 flex items-center justify-start">
                  <Link href={`/accounting/retainers/${contract.id}`}>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 text-xs font-semibold px-4 rounded-xl gap-2 border-border/70 hover:bg-muted text-foreground"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>Manage</span>
                      <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Create / Edit Modal */}
      <CreateRetainerModal
        isOpen={isCreateOpen || !!editingContract}
        contractToEdit={editingContract}
        onClose={() => {
          setIsCreateOpen(false)
          setEditingContract(null)
        }}
        onSuccess={() => window.location.reload()}
        existingClients={existingClients}
      />

      {/* Delete Modal */}
      <ConfirmModal
        isOpen={isDeleteOpen}
        onCancel={() => {
          setIsDeleteOpen(false)
          setDeletingId(null)
        }}
        onConfirm={handleDeleteConfirm}
        title="Delete Recurring Contract"
        description="Are you sure you want to permanently delete this recurring contract? Active monthly automated billings will stop."
        confirmText={isDeleting ? 'Deleting...' : 'Delete'}
        variant="destructive"
      />
    </div>
  )
}
