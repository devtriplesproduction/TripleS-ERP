'use client'

import { useState } from 'react'
import Link from 'next/link'
import { RetainerContract } from '@/types/accounting'
import { AccountingNavTabs } from './AccountingNavTabs'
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
  Pencil,
  ArrowRight,
  Settings2,
} from 'lucide-react'
import { toast } from 'sonner'

interface RetainerContractsViewProps {
  initialRetainers: RetainerContract[]
  existingClients: { id: string; name: string }[]
}

export function RetainerContractsView({
  initialRetainers,
  existingClients,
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
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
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

      {/* Top Nav Tabs */}
      <AccountingNavTabs />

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
              className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all flex flex-col justify-between"
            >
              <CardContent className="p-4 sm:p-5 space-y-3">
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm sm:text-base font-semibold text-foreground truncate">
                      {contract.contract_name}
                    </h3>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {contract.client_name}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setEditingContract(contract)}
                      className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                      title="Edit contract"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => {
                        setDeletingId(contract.id)
                        setIsDeleteOpen(true)
                      }}
                      className="h-8 w-8 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      title="Delete contract"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Monthly Price & Service Tag */}
                <div className="p-2.5 rounded-lg bg-muted/30 border border-border/60 flex items-center justify-between">
                  <div className="min-w-0">
                    <span className="text-xs uppercase font-semibold text-muted-foreground tracking-wider block">
                      Monthly Retainer
                    </span>
                    <span className="font-mono text-base sm:text-lg font-bold text-foreground tracking-tight">
                      {formatCurrency(contract.monthly_price)}
                      <span className="text-xs font-normal text-muted-foreground"> / mo</span>
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <Badge variant="outline" className="text-xs font-medium px-2.5 py-0.5 rounded-md">
                      {contract.service}
                    </Badge>
                  </div>
                </div>

                {/* Details & Created Date */}
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-0.5">
                  <div className="flex items-center gap-1.5 truncate">
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{formatCreatedDate(contract.start_date || contract.created_at)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-[130px]">{contract.service}</span>
                  </div>
                </div>

                {/* Card Footer: Action button "Manage" */}
                <div className="pt-3 border-t border-border/40 flex items-center justify-end">
                  <Link href={`/accounting/retainers/${contract.id}`} className="w-full sm:w-auto">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full sm:w-auto h-8 text-xs font-semibold px-3 rounded-md gap-1.5 border-border hover:bg-muted"
                    >
                      <Settings2 className="w-3.5 h-3.5 text-muted-foreground" />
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
        title="Delete Retainer Contract"
        description="Are you sure you want to permanently delete this retainer contract? Active monthly automated billings will stop."
        confirmText={isDeleting ? 'Deleting...' : 'Delete'}
        variant="destructive"
      />
    </div>
  )
}
