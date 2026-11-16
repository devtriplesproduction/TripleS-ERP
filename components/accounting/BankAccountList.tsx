'use client'

import { useState } from 'react'
import { BankAccount, BankAccountStatus } from '@/types/accounting'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { BankAccountModal } from './BankAccountModal'
import { AccountingNavTabs } from './AccountingNavTabs'
import { toggleBankAccountStatusAction, deleteBankAccountAction } from '@/lib/actions/accounting'
import { cn, formatCurrency } from '@/lib/utils'
import { toast } from 'sonner'
import {
  Building2,
  Plus,
  Edit2,
  Trash2,
  Power,
  Eye,
  EyeOff,
  CreditCard,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Copy,
} from 'lucide-react'

interface BankAccountListProps {
  initialAccounts: BankAccount[]
}

export function BankAccountList({ initialAccounts }: BankAccountListProps) {
  const [accounts, setAccounts] = useState<BankAccount[]>(initialAccounts)
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({})

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [accountToEdit, setAccountToEdit] = useState<BankAccount | null>(null)

  // Delete modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const totalBalance = accounts
    .filter((a) => a.status === 'Active')
    .reduce((sum, a) => sum + (a.current_balance || 0), 0)

  const activeAccountsCount = accounts.filter((a) => a.status === 'Active').length
  const totalAccountsCount = accounts.length
  const maskedAccountsCount = accounts.filter((a) => !revealedIds[a.id]).length
  const isAllRevealed = totalAccountsCount > 0 && maskedAccountsCount === 0

  const toggleRevealAll = () => {
    if (isAllRevealed) {
      setRevealedIds({})
      toast.info('All account numbers masked.')
    } else {
      const all: Record<string, boolean> = {}
      accounts.forEach((a) => {
        all[a.id] = true
      })
      setRevealedIds(all)
      toast.success('All account numbers revealed.')
    }
  }

  const toggleMask = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const maskAccountNumber = (accNum: string, isRevealed?: boolean) => {
    if (isRevealed) return accNum
    if (!accNum) return '••••'
    if (accNum.length <= 4) return accNum
    const last4 = accNum.slice(-4)
    return `•••• •••• •••• ${last4}`
  }

  const handleCopy = (accNum: string) => {
    navigator.clipboard.writeText(accNum)
    toast.success('Account number copied to clipboard.')
  }

  const handleOpenCreate = () => {
    setAccountToEdit(null)
    setIsModalOpen(true)
  }

  const handleOpenEdit = (acc: BankAccount) => {
    setAccountToEdit(acc)
    setIsModalOpen(true)
  }

  const handleToggleStatus = async (acc: BankAccount) => {
    const newStatus: BankAccountStatus = acc.status === 'Active' ? 'Inactive' : 'Active'
    try {
      const res = await toggleBankAccountStatusAction(acc.id, newStatus)
      if (res.success && res.data) {
        toast.success(`Account marked as ${newStatus}.`)
        setAccounts((prev) =>
          prev.map((a) => (a.id === acc.id ? { ...a, status: newStatus } : a))
        )
      } else {
        toast.error(res.error || 'Failed to update status.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error updating status.')
    }
  }

  const handleOpenDelete = (id: string) => {
    setDeletingId(id)
    setIsDeleteModalOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!deletingId) return
    setIsDeleting(true)
    try {
      const res = await deleteBankAccountAction(deletingId)
      if (res.success) {
        toast.success('Bank account deleted.')
        setAccounts((prev) => prev.filter((a) => a.id !== deletingId))
        setIsDeleteModalOpen(false)
        setDeletingId(null)
      } else {
        toast.error(res.error || 'Failed to delete account.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deleting account.')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <PageHeader
        title="Bank & Cash Accounts"
        subtitle="Manage corporate checking accounts, petty cash reserves, and banking integrations."
        icon={Building2}
        actions={
          <Button
            onClick={handleOpenCreate}
            className="rounded-md h-9 px-4 text-xs font-semibold"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Add Bank Account
          </Button>
        }
      />

      <AccountingNavTabs />

      {/* Overview Cards - Matching dashboard metric cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full">
        {/* TOTAL RESERVES */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all">
          <CardContent className="p-5 flex items-start justify-between">
            <div className="space-y-2 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Total Liquid Reserves
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-mono">
                {formatCurrency(totalBalance)}
              </h3>
              <p className="text-xs text-muted-foreground">
                Across all active accounts
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-primary/10 text-primary shrink-0 border border-primary/20">
              <Wallet className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        {/* ACTIVE ACCOUNTS */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all">
          <CardContent className="p-5 flex items-start justify-between">
            <div className="space-y-2 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Active Accounts
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400 font-mono">
                {activeAccountsCount} Accounts
              </h3>
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                Ready for posting
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-500 shrink-0 border border-emerald-500/20">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        {/* SECURITY PROTECTION */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all">
          <CardContent className="p-5 flex items-start justify-between">
            <div className="space-y-2 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Security Protection
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-mono">
                {isAllRevealed ? 'All Revealed' : `${maskedAccountsCount} / ${totalAccountsCount} Masked`}
              </h3>
              <p className="text-xs text-muted-foreground">
                {isAllRevealed ? 'Full numbers visible' : 'Protected by default (click 👁 to show)'}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleRevealAll}
              className="p-2.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 shrink-0 border border-primary/20 transition-colors cursor-pointer"
              title={isAllRevealed ? 'Mask all account numbers' : 'Reveal all account numbers'}
            >
              {isAllRevealed ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </CardContent>
        </Card>
      </div>

      {/* Account Cards Grid */}
      {accounts.length === 0 ? (
        <Card className="rounded-xl border border-border bg-card shadow-xs p-12 text-center">
          <Building2 className="w-10 h-10 text-muted-foreground/50 mx-auto mb-3" />
          <p className="text-base font-semibold text-foreground">No bank accounts registered</p>
          <p className="text-xs text-muted-foreground mt-1">
            Click &quot;Add Bank Account&quot; to add your first corporate bank or cash account.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {accounts.map((acc) => {
            const isRevealed = !!revealedIds[acc.id]

            return (
              <Card
                key={acc.id}
                className={cn(
                  "rounded-xl border bg-card shadow-xs hover:border-foreground/30 transition-all duration-200",
                  acc.status === 'Active'
                    ? 'border-border'
                    : 'border-border/40 opacity-75 bg-muted/20'
                )}
              >
                <CardHeader className="p-4 sm:p-5 pb-3 border-b border-border/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0",
                        acc.status === 'Active'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'border-border bg-muted/40 text-muted-foreground'
                      )}
                    >
                      {acc.status}
                    </Badge>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-foreground/80 shrink-0" />
                      <CardTitle className="text-sm sm:text-base font-bold text-foreground tracking-tight truncate">
                        {acc.account_name}
                      </CardTitle>
                    </div>
                    <CardDescription className="text-xs text-muted-foreground truncate mt-1">
                      {acc.bank_name}{acc.branch ? ` · ${acc.branch}` : ''}
                    </CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="p-4 sm:p-5 space-y-3.5">
                  {/* Account Number with Mask / Reveal */}
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-border/60 flex items-center justify-between">
                    <div className="min-w-0">
                      <p className="text-xs uppercase font-semibold text-muted-foreground tracking-wider">
                        Account Number
                      </p>
                      <p className="font-mono text-sm font-semibold text-foreground tracking-wide mt-0.5 truncate">
                        {maskAccountNumber(acc.account_number, isRevealed)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleMask(acc.id)}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                        title={isRevealed ? 'Mask number' : 'Reveal number'}
                      >
                        {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(acc.account_number)}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                        title="Copy account number"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Details Grid */}
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="min-w-0">
                      <span className="text-xs text-muted-foreground uppercase font-semibold tracking-wider block">Type</span>
                      <p className="font-medium text-foreground text-sm truncate mt-0.5">{acc.account_type}</p>
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs text-muted-foreground uppercase font-semibold tracking-wider block">IFSC / Code</span>
                      <p className="font-mono font-medium text-foreground text-sm truncate mt-0.5">{acc.ifsc_code || '—'}</p>
                    </div>
                  </div>

                  {/* Balance display */}
                  <div className="pt-3 border-t border-border/40 flex items-end justify-between">
                    <div>
                      <span className="text-xs text-muted-foreground uppercase font-semibold tracking-wider block">Current Balance</span>
                      <p className="text-lg sm:text-xl font-bold text-foreground tracking-tight font-mono mt-0.5">
                        {formatCurrency(acc.current_balance)}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-muted-foreground uppercase font-medium block">Opening</span>
                      <p className="text-xs font-medium font-mono text-muted-foreground mt-0.5">
                        {formatCurrency(acc.opening_balance)}
                      </p>
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div className="pt-3 border-t border-border/40 flex items-center justify-between gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleToggleStatus(acc)}
                      className="text-xs h-8 px-2.5 text-muted-foreground hover:text-foreground rounded-md"
                    >
                      <Power className={`w-3.5 h-3.5 mr-1.5 ${acc.status === 'Active' ? 'text-amber-500' : 'text-emerald-500'}`} />
                      {acc.status === 'Active' ? 'Deactivate' : 'Activate'}
                    </Button>

                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => handleOpenEdit(acc)}
                        className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                        title="Edit Account"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => handleOpenDelete(acc.id)}
                        className="h-8 w-8 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        title="Delete Account"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Bank Account Modal */}
      <BankAccountModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => window.location.reload()}
        accountToEdit={accountToEdit}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={isDeleteModalOpen}
        onOpenChange={(op) => !op && setIsDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Delete Bank Account"
        description="Are you sure you want to delete this bank account? All associated transaction histories and ledger records will be orphaned if deleted."
        confirmText="Delete Account"
        variant="destructive"
      />
    </div>
  )
}
